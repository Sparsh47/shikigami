import { Worker, DelayedError } from "bullmq";
import { PassThrough } from "stream";
import { redisConnection } from "@repo/redis";
import { createKanikoJob, readJob, deleteJob, streamJobLogs } from "@repo/k8s";
import { prisma } from "@repo/db";
import { publishEvent } from "./lib/utils.js";
import * as yaml from "js-yaml";

async function streamKanikoLogsToRedis(kanikoJobName: string, deploymentId: string) {
    const MAX_ATTEMPTS = 8;
    const RETRY_DELAY_MS = 2000;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            const passThrough = new PassThrough();
            let lineBuffer = "";

            passThrough.on("data", (chunk: Buffer) => {
                lineBuffer += chunk.toString();
                const lines = lineBuffer.split("\n");
                lineBuffer = lines.pop() ?? "";
                for (const line of lines) {
                    const trimmed = line.trim();
                    if (trimmed) {
                        publishEvent(deploymentId, "BUILD_LOG", trimmed, "build").catch(() => { });
                    }
                }
            });

            passThrough.on("end", () => {
                if (lineBuffer.trim()) {
                    publishEvent(deploymentId, "BUILD_LOG", lineBuffer.trim(), "build").catch(() => { });
                }
            });

            await streamJobLogs(kanikoJobName, passThrough);
        } catch (err: any) {
            const isNotFound = err?.message?.includes("No pods found") || err?.statusCode === 404 || err?.code === 404;
            if (isNotFound && attempt < MAX_ATTEMPTS) {
                await new Promise((res) => setTimeout(res, RETRY_DELAY_MS));
                continue;
            }
            console.warn(`[BUILD] Log streaming failed for ${kanikoJobName}:`, err?.message ?? err);
            return;
        }
    }
}

export const buildWorker = new Worker("build", async (job) => {
    const { deploymentId, gitContext, image, kanikoJobName, rootDir, dockerfilePath } = job.data;

    await prisma.deployment.update({
        where: { id: deploymentId },
        data: { status: "BUILDING", updatedAt: new Date() }
    });

    let jobAlreadyExisted = false;
    try {
        await createKanikoJob({
            jobName: kanikoJobName,
            gitContext,
            destination: image,
            contextSubPath: rootDir,
            pathOfDockerfile: dockerfilePath
        });
        await publishEvent(deploymentId, "BUILD_STARTED", "Triggered Kaniko build container in Kubernetes", "build");
    } catch (err: any) {
        if (err.code !== 409 && err.statusCode !== 409) {
            throw err;
        }
        jobAlreadyExisted = true;
    }

    if (!jobAlreadyExisted && job.attemptsMade === 0) {
        streamKanikoLogsToRedis(kanikoJobName, deploymentId).catch(() => { });
    }

    const k8sJob = await readJob(kanikoJobName);
    const conditions = k8sJob.status?.conditions ?? [];

    const succeeded = conditions.some((c) => c.type === "Complete" && c.status === "True");
    const failed = conditions.some((c) => c.type === "Failed" && c.status === "True");

    if (succeeded) {
        await deleteJob(kanikoJobName);
        await publishEvent(deploymentId, "BUILD_SUCCESS", "Kaniko build completed successfully", "build");
        const deployment = await prisma.deployment.findUnique({
            where: { id: deploymentId },
            include: {
                agent: true
            }
        });

        if (!deployment?.agent) {
            throw new Error("No agent found for deployment");
        }

        let capabilities = null;

        try {
            const rawUrl = `https://raw.githubusercontent.com/${deployment.agent.repoFullName}/${deployment.agent.branch}/agent.yaml`;
            const res = await fetch(rawUrl);
            if (res.ok) {
                const text = await res.text();
                capabilities = yaml.load(text) as any;
            }
        } catch (error) {
            console.warn("Could not fetch agent.yaml:", error);
        }

        if (capabilities?.capabilities) {
            await prisma.agent.update({
                where: { id: deployment.agent.id },
                data: {
                    chatEndpoint: capabilities.capabilities.chat.endpoint,
                    healthEndpoint: capabilities.capabilities.health.endpoint,
                    streamingProtocol: capabilities.capabilities.chat.protocol,
                    platformTier: "AGENT",
                    capabilityManifest: capabilities
                }
            })
        }
        return { success: true, image, deploymentId, jobName: kanikoJobName };
    } else if (failed) {
        await deleteJob(kanikoJobName);
        await publishEvent(deploymentId, "BUILD_FAILED", "Kaniko build failed", "build");
        throw new Error("Kaniko build job failed");
    } else {
        await publishEvent(deploymentId, "BUILD_POLLING", "Waiting for Kaniko build to complete...", "build");
        job.moveToDelayed(Date.now() + 5000);
        throw new DelayedError();
    }
}, {
    connection: redisConnection,
    concurrency: 3
});

buildWorker.on("completed", async (job, result) => {
    console.log(`[BUILD] Job ${job.id} completed. Flow will proceed.`, result);
});

buildWorker.on("failed", async (job, error) => {
    console.log(`[BUILD] Job ${job?.id} failed`, error);
    if (job?.data?.deploymentId) {
        await prisma.deployment.update({
            where: { id: job.data.deploymentId },
            data: { status: "FAILED", updatedAt: new Date() }
        });
    }
});

buildWorker.on("error", (error) => {
    console.error(`[BUILD] Worker Error: `, error);
});
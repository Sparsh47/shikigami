import type { AgentDeployment } from "@/types/repo";
import type { DeploymentListResponse, DeploymentResponse } from "./types";

export async function fetchDeployments(): Promise<AgentDeployment[]> {
    const response = await fetch("/api/deployments", { cache: "no-store" });

    if (!response.ok) {
        throw new Error(`API returned ${response.status}`);
    }

    const data: DeploymentListResponse = await response.json();
    return data.deployments ?? [];
}

export async function fetchDeployment(id: string): Promise<AgentDeployment | null> {
    const response = await fetch(`/api/deployments/${encodeURIComponent(id)}`, {
        cache: "no-store",
    });

    if (!response.ok) {
        return null;
    }

    const data: DeploymentResponse = await response.json();
    return data.deployment ?? null;
}

export async function redeployDeployment(id: string): Promise<string | null> {
    const response = await fetch(`/api/deployments/${encodeURIComponent(id)}/redeploy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
    });

    const data: { deploymentId?: string; error?: string } = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || "Failed to trigger redeployment");
    }

    return data.deploymentId ?? null;
}

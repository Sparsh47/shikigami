"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { GitHubUser } from "@/types/user";
import { fetchCurrentUser, fetchDockerUsername } from "@/features/auth/api";
import { PRESET_ENV_VARS, DEFAULT_CAPABILITIES } from "@/features/configure/constants";
import {
    ArrowLeft,
    ArrowRight,
    Lock,
    Globe,
    GitBranch,
    FolderGit2,
    FileCode,
    Terminal,
    Cpu,
    Database,
    Eye,
    EyeOff,
    Plus,
    Trash2,
    Loader2,
    Sliders,
    ChevronDown,
    ChevronUp,
    ExternalLink,
    Zap,
} from "lucide-react";

interface EnvVar {
    id: string;
    key: string;
    value: string;
    isSecret: boolean;
}

type StreamingProtocol = "http" | "sse" | "websocket";

const PROTOCOL_OPTIONS: { id: StreamingProtocol; label: string; description: string }[] = [
    { id: "http", label: "HTTP", description: "Standard request / response" },
    { id: "sse", label: "SSE", description: "Server-sent event streaming" },
    { id: "websocket", label: "WebSocket", description: "Full-duplex streaming" },
];

function ConfigureAgentContent() {
    const router = useRouter();
    const searchParams = useSearchParams();

    const repoParam = searchParams.get("repo") || "";
    const nameParam = searchParams.get("name") || "";
    const branchParam = searchParams.get("branch") || "main";
    const isPrivate = searchParams.get("private") === "1";
    const templateParam = searchParams.get("template") || "";
    const htmlUrlParam = searchParams.get("url") || "";

    const [user, setUser] = useState<GitHubUser | null>(null);
    const [dockerUsername, setDockerUsername] = useState<string | null>(null);

    // Project identity
    const [agentName, setAgentName] = useState(nameParam || "my-ai-agent");
    const [branch, setBranch] = useState(branchParam);
    const [rootDir, setRootDir] = useState("./");
    const [dockerfilePath, setDockerfilePath] = useState("Dockerfile");

    // Runtime settings
    const [showBuildSettings, setShowBuildSettings] = useState(false);
    const [overrideRun, setOverrideRun] = useState(false);
    const [customRunCmd, setCustomRunCmd] = useState("");
    const [port, setPort] = useState("8080");

    // Agent capabilities
    const [showCapabilities, setShowCapabilities] = useState(false);
    const [chatEndpoint, setChatEndpoint] = useState(DEFAULT_CAPABILITIES.chatEndpoint);
    const [healthEndpoint, setHealthEndpoint] = useState(DEFAULT_CAPABILITIES.healthEndpoint);
    const [streamingProtocol, setStreamingProtocol] = useState<StreamingProtocol>(DEFAULT_CAPABILITIES.streamingProtocol);

    // Environment Variables
    const [envVars, setEnvVars] = useState<EnvVar[]>([
        { id: "1", key: "ENVIRONMENT", value: "production", isSecret: false },
    ]);
    const [visibleSecretIds, setVisibleSecretIds] = useState<Record<string, boolean>>({});

    // Compute / Resources
    const [memory, setMemory] = useState<"512MB" | "1GB" | "2GB" | "4GB">("1GB");
    const [cpu, setCpu] = useState<"0.5 vCPU" | "1.0 vCPU" | "2.0 vCPU">("1.0 vCPU");
    const [scalingMode, setScalingMode] = useState<"serverless" | "dedicated">("serverless");

    // Deploy state
    const [isDeploying, setIsDeploying] = useState(false);
    const [deployStep, setDeployStep] = useState<string>("");
    const [deployError, setDeployError] = useState<string | null>(null);

    useEffect(() => {
        Promise.all([fetchCurrentUser(), fetchDockerUsername()])
            .then(([currentUser, username]) => {
                setUser(currentUser);
                setDockerUsername(username);
            })
            .catch((error) => {
                console.error("Failed to load user:", error);
            });
    }, []);

    const addEnvVar = (presetKey?: string) => {
        const newVar: EnvVar = {
            id: Date.now().toString(),
            key: presetKey || "",
            value: "",
            isSecret: presetKey ? presetKey.toLowerCase().includes("key") : false,
        };
        setEnvVars((prev) => [...prev, newVar]);
    };

    const removeEnvVar = (id: string) => {
        setEnvVars((prev) => prev.filter((v) => v.id !== id));
    };

    const updateEnvVar = (id: string, field: "key" | "value", val: string) => {
        setEnvVars((prev) =>
            prev.map((v) => {
                if (v.id !== id) return v;
                const isSecret =
                    field === "key"
                        ? val.toLowerCase().includes("key") || val.toLowerCase().includes("secret")
                        : v.isSecret;
                return { ...v, [field]: val, isSecret };
            })
        );
    };

    const toggleSecretVisibility = (id: string) => {
        setVisibleSecretIds((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const handleDeploy = async () => {
        if (!agentName.trim()) return;

        setIsDeploying(true);
        setDeployError(null);
        setDeployStep("Connecting to build cluster…");

        let cloneUrl = htmlUrlParam;
        if (!cloneUrl) {
            cloneUrl = `https://github.com/${repoParam}.git`;
        } else if (!cloneUrl.endsWith(".git")) {
            cloneUrl = `${cloneUrl}.git`;
        }

        const runCmd = overrideRun ? customRunCmd : "";
        const cpuValue = parseFloat(cpu.replace(/[^0-9.]/g, "")) || 1.0;

        const payload = {
            agentName: agentName.trim(),
            // "framework" is kept for API compatibility but is no longer user-facing.
            // Capability routing is now explicit via chatEndpoint / healthEndpoint / streamingProtocol.
            framework: "custom",
            repoFullName: repoParam || agentName.trim(),
            cloneUrl,
            branch: branch || "main",
            isPrivate: Boolean(isPrivate),
            rootDir: rootDir || "./",
            dockerfilePath: dockerfilePath || "Dockerfile",
            buildCommand: "",
            runCommand: runCmd,
            port: parseInt(port, 10) || 8080,
            memory,
            cpu: cpuValue,
            scalingMode,
            dockerUsername: dockerUsername ?? null,
            envVars: envVars
                .filter((v) => v.key.trim() !== "")
                .map((v) => ({
                    key: v.key.trim(),
                    value: v.value,
                    isSecret: v.isSecret,
                })),
        };

        try {
            setDeployStep("Triggering Kaniko container build…");

            const res = await fetch("/api/deployments/create", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                const errorData = await res.json().catch(() => ({}));
                throw new Error(errorData.message || errorData.error || "Failed to create deployment");
            }

            setDeployStep("Build job queued successfully in cluster!");
            setTimeout(() => router.push("/dashboard"), 1200);
        } catch (err: any) {
            console.error("Deployment request failed:", err);
            setIsDeploying(false);
            setDeployError(
                err.message || "Failed to create deployment. Is the backend running on port 8080?"
            );
        }
    };

    const displayRepoName = repoParam || nameParam || "custom-agent-repo";

    return (
        <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-heading)] flex flex-col">
            <Navbar user={user} />

            <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:px-8 space-y-8">

                {/* Back + Header */}
                <div>
                    <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)] mb-4">
                        <Link href="/dashboard" className="hover:text-[var(--text-heading)] transition-colors">
                            Deployments
                        </Link>
                        <span>/</span>
                        <Link href="/new" className="hover:text-[var(--text-heading)] transition-colors">
                            {displayRepoName.split("/")[1]}
                        </Link>
                        <span>/</span>
                        <span className="text-[var(--accent)]">Configure</span>
                    </div>

                    <Link
                        href="/new"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors mb-3"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back to repositories
                    </Link>

                    <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-heading)]">
                        Configure Agent Deployment
                    </h1>
                    <p className="mt-1 text-sm text-[var(--text-muted)]">
                        Set up your container build, runtime environment, and agent interface.
                    </p>
                </div>

                {/* Repository Identity Card */}
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-base)] text-[var(--accent)] border border-[var(--border)]">
                            <FolderGit2 className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-base font-semibold text-[var(--text-heading)] truncate">
                                    {displayRepoName}
                                </span>
                                {isPrivate ? (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--border)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                                        <Lock className="h-2.5 w-2.5" /> Private
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--border)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                                        <Globe className="h-2.5 w-2.5" /> Public
                                    </span>
                                )}
                                {templateParam && (
                                    <span className="rounded-md bg-[var(--accent)]/15 border border-[var(--accent)]/30 px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                                        Template: {templateParam}
                                    </span>
                                )}
                            </div>
                            <div className="mt-1 flex items-center gap-3 text-xs text-[var(--text-muted)]">
                                <span className="inline-flex items-center gap-1">
                                    <GitBranch className="h-3 w-3" />
                                    {branch}
                                </span>
                                {htmlUrlParam && (
                                    <a
                                        href={htmlUrlParam}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 hover:text-[var(--text-heading)] transition-colors"
                                    >
                                        GitHub <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                )}
                            </div>
                        </div>
                    </div>

                    <Link
                        href="/new"
                        className="self-start sm:self-auto rounded-lg border border-[var(--border)] bg-[var(--bg-base)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:border-[var(--text-muted)]/40 transition-colors shrink-0"
                    >
                        Change repository
                    </Link>
                </div>

                {/* Configuration Sections */}
                <div className="space-y-6">

                    {/* ── Section 1: Project Settings ── */}
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
                        <div className="border-b border-[var(--border)] px-6 py-4 flex items-center gap-2.5">
                            <Sliders className="h-4 w-4 text-[var(--accent)]" />
                            <h2 className="text-sm font-semibold text-[var(--text-heading)]">Project Settings</h2>
                        </div>

                        <div className="p-6 space-y-5">
                            {/* Row 1: Agent Name + Branch */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                        Agent Name
                                    </label>
                                    <input
                                        type="text"
                                        value={agentName}
                                        onChange={(e) => setAgentName(e.target.value)}
                                        placeholder="my-agent"
                                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-base)] px-3.5 py-2 text-sm text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors"
                                    />
                                    <p className="mt-1.5 text-[11px] text-[var(--text-muted)] font-mono">
                                        https://
                                        {agentName.trim().toLowerCase().replace(/[^a-z0-9-]/g, "") || "agent"}
                                        .shikigami.app
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                        Production Branch
                                    </label>
                                    <div className="relative">
                                        <GitBranch className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
                                        <input
                                            type="text"
                                            value={branch}
                                            onChange={(e) => setBranch(e.target.value)}
                                            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-base)] py-2 pl-9 pr-4 text-sm text-[var(--text-heading)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Row 2: Root Dir + Dockerfile Path */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-[var(--border)]/60">
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                        Root Directory
                                    </label>
                                    <div className="relative">
                                        <FolderGit2 className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
                                        <input
                                            type="text"
                                            value={rootDir}
                                            onChange={(e) => setRootDir(e.target.value)}
                                            placeholder="./"
                                            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-base)] py-2 pl-9 pr-4 text-sm text-[var(--text-heading)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors font-mono"
                                        />
                                    </div>
                                    <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                                        Build context root passed to Kaniko.
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                        Dockerfile Path
                                    </label>
                                    <div className="relative">
                                        <FileCode className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
                                        <input
                                            type="text"
                                            value={dockerfilePath}
                                            onChange={(e) => setDockerfilePath(e.target.value)}
                                            placeholder="Dockerfile"
                                            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-base)] py-2 pl-9 pr-4 text-sm text-[var(--text-heading)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors font-mono"
                                        />
                                    </div>
                                    <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                                        Relative to root — e.g.{" "}
                                        <span className="font-mono text-[var(--text-heading)]">Dockerfile</span> or{" "}
                                        <span className="font-mono text-[var(--text-heading)]">docker/Dockerfile</span>.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ── Section 2: Runtime Settings (collapsible) ── */}
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
                        <button
                            type="button"
                            onClick={() => setShowBuildSettings(!showBuildSettings)}
                            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[var(--bg-base)]/30 transition-colors"
                        >
                            <div className="flex items-center gap-2.5">
                                <Terminal className="h-4 w-4 text-[var(--accent)]" />
                                <div>
                                    <h2 className="text-sm font-semibold text-[var(--text-heading)]">
                                        Runtime Settings
                                    </h2>
                                    <p className="text-[11px] text-[var(--text-muted)]">
                                        Optional start command override and container port
                                    </p>
                                </div>
                            </div>
                            {showBuildSettings ? (
                                <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
                            ) : (
                                <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
                            )}
                        </button>

                        {showBuildSettings && (
                            <div className="p-6 border-t border-[var(--border)] space-y-5">
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label className="text-xs font-medium text-[var(--text-muted)]">
                                            Start Command
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() => setOverrideRun(!overrideRun)}
                                            className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                                        >
                                            {overrideRun ? "Use container entrypoint" : "Override"}
                                        </button>
                                    </div>
                                    <input
                                        type="text"
                                        disabled={!overrideRun}
                                        value={overrideRun ? customRunCmd : "Container ENTRYPOINT / CMD (from Dockerfile)"}
                                        onChange={(e) => setCustomRunCmd(e.target.value)}
                                        placeholder="e.g. python main.py"
                                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-base)] px-3.5 py-2 text-xs font-mono text-[var(--text-heading)] disabled:opacity-50 disabled:cursor-not-allowed focus:border-[var(--accent)]/50 focus:outline-none transition-colors"
                                    />
                                    <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                                        Defaults to your Dockerfile&apos;s{" "}
                                        <span className="font-mono text-[var(--text-heading)]">ENTRYPOINT</span> /{" "}
                                        <span className="font-mono text-[var(--text-heading)]">CMD</span>.
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                        Listening Port
                                    </label>
                                    <input
                                        type="text"
                                        value={port}
                                        onChange={(e) => setPort(e.target.value)}
                                        className="w-32 rounded-xl border border-[var(--border)] bg-[var(--bg-base)] px-3.5 py-2 text-xs font-mono text-[var(--text-heading)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* ── Section 3: Agent Interface (collapsible, NEW) ── */}
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
                        <button
                            type="button"
                            onClick={() => setShowCapabilities(!showCapabilities)}
                            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[var(--bg-base)]/30 transition-colors"
                        >
                            <div className="flex items-center gap-2.5">
                                <Zap className="h-4 w-4 text-[var(--accent)]" />
                                <div>
                                    <h2 className="text-sm font-semibold text-[var(--text-heading)]">
                                        Agent Interface
                                    </h2>
                                    <p className="text-[11px] text-[var(--text-muted)]">
                                        How Shikigami routes traffic to your agent — auto-detected from{" "}
                                        <span className="font-mono">agent.yaml</span> if present
                                    </p>
                                </div>
                            </div>
                            {showCapabilities ? (
                                <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
                            ) : (
                                <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
                            )}
                        </button>

                        {showCapabilities && (
                            <div className="p-6 border-t border-[var(--border)] space-y-5">
                                {/* Hint banner */}
                                <div className="rounded-xl border border-[var(--accent)]/20 bg-[var(--accent)]/5 px-4 py-3 text-[11px] text-[var(--text-muted)] leading-relaxed">
                                    <span className="text-[var(--accent)] font-medium">Optional.</span>{" "}
                                    If your repo has an{" "}
                                    <span className="font-mono text-[var(--text-heading)]">agent.yaml</span>{" "}
                                    at the root, these are auto-detected after the build. Otherwise the values
                                    below are used. Leaving them at their defaults works for most agents.
                                </div>

                                {/* Chat + Health endpoints */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                            Chat Endpoint
                                        </label>
                                        <div className="relative">
                                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] font-mono select-none">
                                                /
                                            </span>
                                            <input
                                                type="text"
                                                value={chatEndpoint.replace(/^\//, "")}
                                                onChange={(e) =>
                                                    setChatEndpoint(`/${e.target.value.replace(/^\//, "")}`)
                                                }
                                                placeholder="chat"
                                                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-base)] py-2 pl-6 pr-4 text-sm font-mono text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors"
                                            />
                                        </div>
                                        <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                                            POST endpoint for inference requests.
                                        </p>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                            Health Endpoint
                                        </label>
                                        <div className="relative">
                                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] font-mono select-none">
                                                /
                                            </span>
                                            <input
                                                type="text"
                                                value={healthEndpoint.replace(/^\//, "")}
                                                onChange={(e) =>
                                                    setHealthEndpoint(`/${e.target.value.replace(/^\//, "")}`)
                                                }
                                                placeholder="healthz"
                                                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-base)] py-2 pl-6 pr-4 text-sm font-mono text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors"
                                            />
                                        </div>
                                        <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                                            Used by Kubernetes readiness &amp; liveness probes.
                                        </p>
                                    </div>
                                </div>

                                {/* Streaming protocol selector */}
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-2">
                                        Streaming Protocol
                                    </label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {PROTOCOL_OPTIONS.map((proto) => (
                                            <button
                                                key={proto.id}
                                                type="button"
                                                onClick={() => setStreamingProtocol(proto.id)}
                                                className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${streamingProtocol === proto.id
                                                    ? "bg-[var(--accent)]/15 border-[var(--accent)]/40 text-[var(--accent)]"
                                                    : "bg-[var(--bg-base)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:border-[var(--text-muted)]/40"
                                                    }`}
                                            >
                                                <div className="text-xs font-semibold">{proto.label}</div>
                                                <div className="text-[10px] mt-0.5 opacity-70">{proto.description}</div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* ── Section 4: Environment Variables ── */}
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
                        <div className="border-b border-[var(--border)] px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <Database className="h-4 w-4 text-[var(--accent)]" />
                                <div>
                                    <h2 className="text-sm font-semibold text-[var(--text-heading)]">
                                        Environment Variables
                                    </h2>
                                    <p className="text-[11px] text-[var(--text-muted)]">
                                        API keys, secrets, and model configurations passed securely to your container
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => addEnvVar()}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-base)] px-3 py-1.5 text-xs font-medium text-[var(--text-body)] hover:text-white hover:border-[var(--accent)]/40 transition-colors self-start sm:self-auto cursor-pointer"
                            >
                                <Plus className="h-3 w-3" />
                                Add Variable
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            {/* Preset Quick Chips */}
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[11px] text-[var(--text-muted)]">Quick Add:</span>
                                {PRESET_ENV_VARS.map((key) => {
                                    const exists = envVars.some((v) => v.key === key);
                                    if (exists) return null;
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => addEnvVar(key)}
                                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-base)] px-2 py-0.5 text-[10px] font-mono text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)]/40 transition-colors cursor-pointer"
                                        >
                                            <Plus className="h-2.5 w-2.5" />
                                            {key}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Variable rows */}
                            {envVars.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--text-muted)]">
                                    No environment variables added. Add API keys like OPENAI_API_KEY if required.
                                </div>
                            ) : (
                                <div className="space-y-2.5">
                                    {envVars.map((v) => {
                                        const isVisible = visibleSecretIds[v.id];
                                        return (
                                            <div
                                                key={v.id}
                                                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-base)]/60"
                                            >
                                                <input
                                                    type="text"
                                                    value={v.key}
                                                    onChange={(e) => updateEnvVar(v.id, "key", e.target.value)}
                                                    placeholder="KEY (e.g. OPENAI_API_KEY)"
                                                    className="w-full sm:w-1/3 rounded-lg border border-[var(--border)] bg-[var(--bg-base)] px-3 py-1.5 text-xs font-mono text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors"
                                                />

                                                <div className="relative flex-1">
                                                    <input
                                                        type={v.isSecret && !isVisible ? "password" : "text"}
                                                        value={v.value}
                                                        onChange={(e) => updateEnvVar(v.id, "value", e.target.value)}
                                                        placeholder="Value"
                                                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-base)] py-1.5 pl-3 pr-8 text-xs font-mono text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]/50 focus:outline-none transition-colors"
                                                    />
                                                    {v.isSecret && (
                                                        <button
                                                            type="button"
                                                            onClick={() => toggleSecretVisibility(v.id)}
                                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors"
                                                        >
                                                            {isVisible ? (
                                                                <EyeOff className="h-3 w-3" />
                                                            ) : (
                                                                <Eye className="h-3 w-3" />
                                                            )}
                                                        </button>
                                                    )}
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => removeEnvVar(v.id)}
                                                    className="self-end sm:self-center p-1.5 text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* ── Section 5: Compute & Scaling ── */}
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
                        <div className="border-b border-[var(--border)] px-6 py-4 flex items-center gap-2.5">
                            <Cpu className="h-4 w-4 text-[var(--accent)]" />
                            <h2 className="text-sm font-semibold text-[var(--text-heading)]">
                                Compute &amp; Scaling Profile
                            </h2>
                        </div>

                        <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                    RAM Allocation
                                </label>
                                <div className="grid grid-cols-2 gap-1.5">
                                    {(["512MB", "1GB", "2GB", "4GB"] as const).map((m) => (
                                        <button
                                            key={m}
                                            type="button"
                                            onClick={() => setMemory(m)}
                                            className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer border ${memory === m
                                                ? "bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40"
                                                : "bg-[var(--bg-base)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                                                }`}
                                        >
                                            {m}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                    CPU Limit
                                </label>
                                <div className="grid grid-cols-3 gap-1.5">
                                    {(["0.5 vCPU", "1.0 vCPU", "2.0 vCPU"] as const).map((c) => (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => setCpu(c)}
                                            className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer border ${cpu === c
                                                ? "bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40"
                                                : "bg-[var(--bg-base)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                                                }`}
                                        >
                                            {c.replace(" vCPU", "")}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                                    Scaling Policy
                                </label>
                                <div className="grid grid-cols-2 gap-1.5">
                                    {[
                                        { id: "serverless", label: "Auto Zero" },
                                        { id: "dedicated", label: "Always On" },
                                    ].map((mode) => (
                                        <button
                                            key={mode.id}
                                            type="button"
                                            onClick={() => setScalingMode(mode.id as typeof scalingMode)}
                                            className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer border ${scalingMode === mode.id
                                                ? "bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40"
                                                : "bg-[var(--bg-base)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                                                }`}
                                        >
                                            {mode.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Deployment Progress Banner */}
                {isDeploying && (
                    <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--bg-surface)] p-6 shadow-xl">
                        <div className="flex items-center gap-3">
                            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                            <div className="flex-1">
                                <h4 className="text-sm font-semibold text-[var(--text-heading)]">
                                    Deploying Agent to Kubernetes…
                                </h4>
                                <p className="text-xs text-[var(--accent)] font-mono mt-0.5">{deployStep}</p>
                            </div>
                        </div>
                        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-base)]">
                            <div className="h-full bg-[var(--accent)] animate-pulse w-3/4 rounded-full" />
                        </div>
                    </div>
                )}

                {/* Error Banner */}
                {deployError && (
                    <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
                        {deployError}
                    </div>
                )}

                {/* Bottom Bar */}
                <div className="flex items-center justify-between pt-4 border-t border-[var(--border)]">
                    <Link
                        href="/new"
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--border)] hover:text-[var(--text-heading)] transition-colors"
                    >
                        Cancel
                    </Link>

                    <button
                        type="button"
                        onClick={handleDeploy}
                        disabled={isDeploying || !agentName.trim()}
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md shadow-[var(--accent)]/20 cursor-pointer"
                    >
                        {isDeploying ? (
                            <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Deploying…
                            </>
                        ) : (
                            <>
                                Deploy Agent
                                <ArrowRight className="h-4 w-4" />
                            </>
                        )}
                    </button>
                </div>
            </main>
        </div>
    );
}

export default function ConfigureAgentPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen bg-[var(--bg-base)] flex flex-col">
                    <Navbar />
                    <div className="flex-1 flex items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
                    </div>
                </div>
            }
        >
            <ConfigureAgentContent />
        </Suspense>
    );
}

import type { DeploymentStatus, DeploymentStatusPresentation } from "./types";

export function relativeTime(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const minutes = Math.floor(diff / 60_000);

    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    return `${Math.floor(hours / 24)}d ago`;
}

export function getStatusPresentation(status: DeploymentStatus): DeploymentStatusPresentation {
    switch (status) {
        case "ready":
            return {
                label: "Ready",
                dot: "bg-emerald-400",
                badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
            };
        case "building":
            return {
                label: "Building",
                dot: "bg-amber-400 animate-pulse",
                badge: "bg-amber-500/10 text-amber-400 border-amber-500/20",
            };
        case "failed":
            return {
                label: "Failed",
                dot: "bg-red-400",
                badge: "bg-red-500/10 text-red-400 border-red-500/20",
            };
        case "queued":
            return {
                label: "Queued",
                dot: "bg-[var(--text-muted)]",
                badge: "bg-[var(--border)] text-[var(--text-muted)] border-[#3e3730]",
            };
    }
}

export function getLogLevelColor(level: "info" | "warn" | "error" | "debug"): string {
    switch (level) {
        case "error": return "text-red-400";
        case "warn": return "text-amber-300";
        case "info": return "text-sky-400";
        case "debug": return "text-slate-400";
    }
}

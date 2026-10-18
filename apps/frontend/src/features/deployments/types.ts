export type DeploymentStatus = "ready" | "building" | "failed" | "queued";

export interface DeploymentLogLine {
    ts: string;
    level: "info" | "warn" | "error" | "debug";
    msg: string;
}

export interface DeploymentListResponse {
    deployments?: import("@/types/repo").AgentDeployment[];
}

export interface DeploymentResponse {
    deployment?: import("@/types/repo").AgentDeployment;
}

export interface DeploymentStatusPresentation {
    label: string;
    dot: string;
    badge: string;
}

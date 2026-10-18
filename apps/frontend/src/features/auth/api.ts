import type { GitHubUser } from "@/types/user";

export async function fetchCurrentUser(): Promise<GitHubUser | null> {
    const response = await fetch("/api/auth/github/me", { cache: "no-store" });

    if (!response.ok) {
        return null;
    }

    const data: { user?: GitHubUser } = await response.json();
    return data.user ?? null;
}

export async function fetchDockerUsername(): Promise<string | null> {
    const response = await fetch("/api/auth/docker/me", { cache: "no-store" });

    if (!response.ok) {
        return null;
    }

    const data: { user?: { username?: string } } = await response.json();
    return data.user?.username ?? null;
}

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { GitHubUser } from "@/types/user";
import { fetchCurrentUser } from "@/features/auth/api";

interface AccountSettingsState {
    user: GitHubUser | null;
    loading: boolean;
    isRevoking: boolean;
    showConfirmModal: boolean;
    setShowConfirmModal: (visible: boolean) => void;
    revokeAccess: () => Promise<void>;
    dockerUsername: string;
    dockerPat: string;
    showPat: boolean;
    isSavingPat: boolean;
    patError: string | null;
    patSuccess: boolean;
    connectedDockerUsername: string | null;
    showInstructions: boolean;
    isDisconnectingDocker: boolean;
    setDockerUsername: (value: string) => void;
    setDockerPat: (value: string) => void;
    setShowPat: (visible: boolean) => void;
    setShowInstructions: (visible: boolean) => void;
    saveDockerPat: (event: React.FormEvent) => Promise<void>;
    disconnectDocker: () => Promise<void>;
}

function getDockerUsernameCookie(): string | null {
    const cookie = document.cookie
        .split(";")
        .map((value) => value.trim().split("="))
        .find(([key]) => key === "docker_username");

    return cookie?.[1] ? decodeURIComponent(cookie[1]) : null;
}

export function useAccountSettings(): AccountSettingsState {
    const router = useRouter();
    const [user, setUser] = useState<GitHubUser | null>(null);
    const [loading, setLoading] = useState(true);
    const [isRevoking, setIsRevoking] = useState(false);
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [dockerUsername, setDockerUsernameState] = useState("");
    const [dockerPat, setDockerPatState] = useState("");
    const [showPat, setShowPat] = useState(false);
    const [isSavingPat, setIsSavingPat] = useState(false);
    const [patError, setPatError] = useState<string | null>(null);
    const [patSuccess, setPatSuccess] = useState(false);
    const [connectedDockerUsername, setConnectedDockerUsername] = useState<string | null>(null);
    const [showInstructions, setShowInstructions] = useState(false);
    const [isDisconnectingDocker, setIsDisconnectingDocker] = useState(false);

    useEffect(() => {
        void fetchCurrentUser()
            .then((currentUser) => {
                if (currentUser) {
                    setUser(currentUser);
                } else {
                    router.push("/");
                }
            })
            .catch((error) => console.error("Failed to load user in Settings:", error))
            .finally(() => setLoading(false));

        setConnectedDockerUsername(getDockerUsernameCookie());
    }, [router]);

    const revokeAccess = async () => {
        setIsRevoking(true);
        try {
            const response = await fetch("/api/auth/github/revoke", { method: "POST" });
            if (!response.ok) {
                throw new Error("Failed to revoke access. Please try again.");
            }
            router.push("/");
            router.refresh();
        } catch (error) {
            console.error("Revoke error:", error);
            alert(error instanceof Error ? error.message : "An error occurred while revoking access.");
            setIsRevoking(false);
        }
    };

    const saveDockerPat = async (event: React.FormEvent) => {
        event.preventDefault();
        setPatError(null);
        setPatSuccess(false);

        if (!dockerUsername.trim()) {
            setPatError("Docker Hub username is required.");
            return;
        }
        if (!dockerPat.trim()) {
            setPatError("Personal Access Token is required.");
            return;
        }

        setIsSavingPat(true);
        try {
            const response = await fetch("/api/auth/docker/pat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username: dockerUsername.trim(), token: dockerPat.trim() }),
            });
            const data: { username?: string; error?: string } = await response.json();

            if (!response.ok) {
                setPatError(data.error || "Failed to connect Docker Hub.");
                return;
            }

            setConnectedDockerUsername(data.username ?? dockerUsername.trim());
            setPatSuccess(true);
            setDockerUsernameState("");
            setDockerPatState("");
            window.setTimeout(() => setPatSuccess(false), 3_000);
        } catch (error) {
            console.error("Docker Hub connection failed:", error);
            setPatError("An unexpected error occurred. Please try again.");
        } finally {
            setIsSavingPat(false);
        }
    };

    const disconnectDocker = async () => {
        setIsDisconnectingDocker(true);
        try {
            const response = await fetch("/api/auth/docker/pat", { method: "DELETE" });
            if (!response.ok) {
                throw new Error("Failed to disconnect Docker Hub.");
            }
            setConnectedDockerUsername(null);
        } catch (error) {
            console.error("Docker Hub disconnect failed:", error);
        } finally {
            setIsDisconnectingDocker(false);
        }
    };

    return {
        user,
        loading,
        isRevoking,
        showConfirmModal,
        setShowConfirmModal,
        revokeAccess,
        dockerUsername,
        dockerPat,
        showPat,
        isSavingPat,
        patError,
        patSuccess,
        connectedDockerUsername,
        showInstructions,
        isDisconnectingDocker,
        setDockerUsername: (value) => {
            setDockerUsernameState(value);
            setPatError(null);
        },
        setDockerPat: (value) => {
            setDockerPatState(value);
            setPatError(null);
        },
        setShowPat,
        setShowInstructions,
        saveDockerPat,
        disconnectDocker,
    };
}

import { useCallback, useEffect, useState } from "react";
import type { AgentDeployment } from "@/types/repo";
import { fetchDeployments } from "../api";

interface UseDeploymentsResult {
    deployments: AgentDeployment[];
    isLoading: boolean;
    error: string | null;
    reload: () => Promise<void>;
}

export function useDeployments(enabled = true): UseDeploymentsResult {
    const [deployments, setDeployments] = useState<AgentDeployment[]>([]);
    const [isLoading, setIsLoading] = useState(enabled);
    const [error, setError] = useState<string | null>(null);

    const reload = useCallback(async () => {
        setIsLoading(true);
        setError(null);

        try {
            setDeployments(await fetchDeployments());
        } catch (cause) {
            console.warn("Failed to load deployments:", cause);
            setError("Could not reach backend — make sure the API is running.");
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        if (enabled) {
            void reload();
        }
    }, [enabled, reload]);

    return { deployments, isLoading, error, reload };
}

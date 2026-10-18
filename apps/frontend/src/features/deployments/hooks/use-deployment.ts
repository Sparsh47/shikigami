import { useCallback, useEffect, useState } from "react";
import type { AgentDeployment } from "@/types/repo";
import { fetchDeployment } from "../api";

interface UseDeploymentResult {
    deployment: AgentDeployment | null;
    isLoading: boolean;
    notFound: boolean;
    reload: () => Promise<void>;
}

export function useDeployment(id: string): UseDeploymentResult {
    const [deployment, setDeployment] = useState<AgentDeployment | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);

    const reload = useCallback(async () => {
        try {
            const nextDeployment = await fetchDeployment(id);

            if (!nextDeployment) {
                setNotFound(true);
                return;
            }

            setNotFound(false);
            setDeployment((previous) => {
                if (
                    previous?.id === nextDeployment.id &&
                    previous.status === nextDeployment.status &&
                    previous.updatedAt === nextDeployment.updatedAt &&
                    previous.url === nextDeployment.url
                ) {
                    return previous;
                }
                return nextDeployment;
            });
        } finally {
            setIsLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void reload();
        const interval = window.setInterval(() => void reload(), 3_000);
        return () => window.clearInterval(interval);
    }, [reload]);

    return { deployment, isLoading, notFound, reload };
}

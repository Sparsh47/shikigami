export const PRESET_ENV_VARS = [
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "TAVILY_API_KEY",
    "MODEL_NAME",
] as const;

export const DEFAULT_CAPABILITIES = {
    chatEndpoint: "/chat",
    healthEndpoint: "/healthz",
    streamingProtocol: "http" as "http" | "sse" | "websocket",
};

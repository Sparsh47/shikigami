export type CapabilityPreset = {
    chatEndpoint: string;
    healthEndpoint: string;
    streamingProtocol: "sse" | "websocket" | "http";
    platformTier: "agent" | "generic";
}
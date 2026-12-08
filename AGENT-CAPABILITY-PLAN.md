# Agent Capability Implementation Plan

## Your Current Stack (Relevant Parts)

```
build.worker.ts  → Kaniko builds image
deploy.worker.ts → deployApp() in k8s.ts creates Deployment + Service + Ingress
k8s.ts           → builds the K8s manifests manually in code
schema.prisma    → Agent has port, framework, runCommand — but no capability fields
```

---

## Step 1 — Add capability fields to the Prisma schema

**File:** `packages/db/prisma/schema.prisma`

Add these fields to the `Agent` model:

```prisma
// Capability declaration (from agent.yaml or framework preset)
chatEndpoint      String?   // e.g. "/generate", "/v1/chat", "/chat"
healthEndpoint    String?   // e.g. "/healthz", "/ping", "/health"
streamingProtocol String?   // "sse" | "websocket" | "http"
platformTier      String    @default("generic") // "generic" | "agent"
capabilityManifest Json?    // full parsed agent.yaml stored as JSON
```

Also extend the `DeploymentStatus` enum:

```prisma
enum DeploymentStatus {
  QUEUED
  BUILDING
  BUILD_FAILED
  DEPLOYING
  STARTING
  READY
  FAILED
}
```

Then run:
```bash
cd packages/db && npx prisma migrate dev --name add_agent_capabilities
```

**Why first?** Everything else (workers, sidecar injection, API) reads from these fields. DB is the foundation.

---

## Step 2 — Create framework presets

**New file:** `packages/k8s/src/presets.ts`

This is a simple lookup — no `agent.yaml` required for known frameworks:

```typescript
export interface CapabilityPreset {
  chatEndpoint: string;
  healthEndpoint: string;
  streamingProtocol: "sse" | "websocket" | "http";
  platformTier: "agent" | "generic";
}

export const FRAMEWORK_PRESETS: Record<string, CapabilityPreset> = {
  langgraph: {
    chatEndpoint: "/runs",
    healthEndpoint: "/ok",
    streamingProtocol: "sse",
    platformTier: "agent",
  },
  crewai: {
    chatEndpoint: "/kickoff",
    healthEndpoint: "/health",
    streamingProtocol: "http",
    platformTier: "agent",
  },
  fastapi: {
    chatEndpoint: "/chat",
    healthEndpoint: "/health",
    streamingProtocol: "http",
    platformTier: "agent",
  },
  autogen: {
    chatEndpoint: "/chat",
    healthEndpoint: "/healthz",
    streamingProtocol: "sse",
    platformTier: "agent",
  },
  // "custom" / unknown → generic, no sidecar
};

export function getPreset(framework: string): CapabilityPreset | null {
  return FRAMEWORK_PRESETS[framework.toLowerCase()] ?? null;
}
```

**Why second?** The build worker (Step 3) needs this to resolve capabilities before storing them.

---

## Step 3 — Parse `agent.yaml` (or fall back to preset) in build.worker.ts

**File:** `apps/worker/src/build.worker.ts`

After Kaniko succeeds, before returning — resolve and persist capability fields:

```typescript
// After build succeeds (after deleteJob):
import { getPreset } from "@repo/k8s";
import * as yaml from "js-yaml";

// Fetch agent to get framework
const deployment = await prisma.deployment.findUnique({
  where: { id: deploymentId },
  include: { agent: true }
});

let capabilities = null;

// 1. Try to read agent.yaml from the cloned repo
//    (you already have the git context — fetch it via raw GitHub API)
try {
  const rawUrl = `https://raw.githubusercontent.com/${deployment.agent.repoFullName}/${deployment.agent.branch}/agent.yaml`;
  const res = await fetch(rawUrl);
  if (res.ok) {
    const text = await res.text();
    capabilities = yaml.load(text) as any;
  }
} catch {}

// 2. Fall back to framework preset
if (!capabilities) {
  const preset = getPreset(deployment.agent.framework);
  if (preset) {
    capabilities = { capabilities: { chat: { endpoint: preset.chatEndpoint } } };
  }
}

// 3. Save to Agent
if (capabilities) {
  await prisma.agent.update({
    where: { id: deployment.agent.id },
    data: {
      chatEndpoint: capabilities?.capabilities?.chat?.endpoint ?? null,
      healthEndpoint: capabilities?.capabilities?.health?.endpoint ?? null,
      streamingProtocol: capabilities?.capabilities?.chat?.protocol ?? null,
      platformTier: "agent",
      capabilityManifest: capabilities,
    }
  });
}
```

**Why third?** This runs once per build. After this, `deploy.worker.ts` can read the fields.

---

## Step 4 — Build the sidecar container image

**New app:** `apps/sidecar/`

This is a tiny Fastify (or Express) app. It:
1. Reads env vars: `CHAT_ENDPOINT`, `HEALTH_ENDPOINT`, `TARGET_PORT`, `STREAMING_PROTOCOL`
2. Exposes a unified `/runs` POST endpoint
3. Proxies internally to `http://localhost:${TARGET_PORT}${CHAT_ENDPOINT}`

Minimal structure:
```
apps/sidecar/
  src/
    index.ts     ← main server
  Dockerfile
  package.json
```

```typescript
// apps/sidecar/src/index.ts
import Fastify from "fastify";

const app = Fastify();
const TARGET = `http://localhost:${process.env.TARGET_PORT}`;
const CHAT_ENDPOINT = process.env.CHAT_ENDPOINT ?? "/chat";

// Unified endpoint the outside world calls
app.post("/runs", async (req, reply) => {
  const upstream = await fetch(`${TARGET}${CHAT_ENDPOINT}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req.body),
  });
  reply.status(upstream.status);
  return upstream.json();
});

// Health passthrough
app.get("/healthz", async (req, reply) => {
  const HEALTH = process.env.HEALTH_ENDPOINT ?? "/healthz";
  try {
    const upstream = await fetch(`${TARGET}${HEALTH}`);
    reply.status(upstream.status).send({ ok: upstream.ok });
  } catch {
    reply.status(503).send({ ok: false });
  }
});

app.listen({ port: 9000, host: "0.0.0.0" });
```

Build and push the sidecar image to your registry. It's a one-time build — users never touch this.

**Why fourth?** The sidecar image must exist in your registry before Step 5 injects it.

---

## Step 5 — Inject sidecar into deployApp() in k8s.ts

**File:** `packages/k8s/src/k8s.ts`

Modify `DeployAppOptions` and `deployApp()`:

```typescript
export interface DeployAppOptions {
  appName: string;
  image: string;
  port: number;
  cpu: string;
  memory: string;
  runCommand?: string;
  imagePullSecret?: string;
  env?: Array<{ name: string; value: string }>;
  // NEW
  sidecar?: {
    chatEndpoint: string;
    healthEndpoint: string;
    streamingProtocol: string;
  };
}
```

In `deployApp()`, inside the `containers` array:

```typescript
containers: [
  {
    name: appName,
    image,
    ...(command && { command }),
    ports: [{ containerPort: port }],
    resources,
    env: finalEnv,
  },
  // Only inject sidecar if agent declared capabilities
  ...(opts.sidecar ? [{
    name: "shikigami-sidecar",
    image: "your-registry/shikigami-sidecar:latest",
    ports: [{ containerPort: 9000 }],
    env: [
      { name: "TARGET_PORT", value: String(port) },
      { name: "CHAT_ENDPOINT", value: opts.sidecar.chatEndpoint },
      { name: "HEALTH_ENDPOINT", value: opts.sidecar.healthEndpoint },
      { name: "STREAMING_PROTOCOL", value: opts.sidecar.streamingProtocol },
    ],
  }] : []),
],
```

Also update the Ingress to route to port `9000` (sidecar) when sidecar is present, or to `port` (user app) when it's not.

**Why fifth?** This is the actual injection point. You need the schema (Step 1), presets (Step 2), capability data (Step 3), and the sidecar image (Step 4) before this works.

---

## Step 6 — Pass capability to deploy.worker.ts

**File:** `apps/worker/src/deploy.worker.ts`

Currently it does:
```typescript
const appUrl = await deployApp({ appName, image, port, ... });
```

Update to pass sidecar config if the agent has capability data:

```typescript
const appUrl = await deployApp({
  appName,
  image,
  port: agent.port,
  cpu: String(agent.cpu),
  memory: agent.memory,
  ...(agent.runCommand && { runCommand: agent.runCommand }),
  env: agent.envVars.map((v) => ({ name: v.key, value: v.value })),
  // NEW — only set if agent declared capabilities
  ...(agent.chatEndpoint && {
    sidecar: {
      chatEndpoint: agent.chatEndpoint,
      healthEndpoint: agent.healthEndpoint ?? "/healthz",
      streamingProtocol: agent.streamingProtocol ?? "http",
    }
  }),
});
```

**No other change needed.** Generic agents (no `chatEndpoint`) get no sidecar injected — same as today.

---

## Summary: Execution Order

| # | What | File(s) | Touches existing code? |
|---|---|---|---|
| 1 | Prisma schema + migrate | `schema.prisma` | Yes (additive only) |
| 2 | Framework presets | `packages/k8s/src/presets.ts` | No (new file) |
| 3 | Parse agent.yaml in build worker | `build.worker.ts` | Yes (add after success) |
| 4 | Build sidecar image | `apps/sidecar/` (new app) | No (new app) |
| 5 | Inject sidecar in k8s.ts | `k8s.ts` | Yes (add containers array entry) |
| 6 | Pass sidecar opts in deploy worker | `deploy.worker.ts` | Yes (one extra spread) |

## What stays unchanged
- All existing deployments → `platformTier = "generic"` → no sidecar, no breaking change
- Kaniko build flow → untouched
- BullMQ flow → untouched
- Frontend → untouched (no UI changes needed yet)

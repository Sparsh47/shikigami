export interface FrameworkOption {
    id: string;
    name: string;
    lang: string;
    defaultBuild: string;
    defaultRun: string;
}

export const FRAMEWORK_OPTIONS: FrameworkOption[] = [
    {
        id: "langgraph",
        name: "LangGraph / LangChain",
        lang: "Python",
        defaultBuild: "pip install -r requirements.txt",
        defaultRun: "python -m src.agent",
    },
    {
        id: "crewai",
        name: "CrewAI Multi-Agent",
        lang: "Python",
        defaultBuild: "pip install -r requirements.txt",
        defaultRun: "python main.py",
    },
    {
        id: "fastapi",
        name: "FastAPI Agent Service",
        lang: "Python",
        defaultBuild: "pip install -r requirements.txt",
        defaultRun: "uvicorn app.main:app --host 0.0.0.0 --port 8080",
    },
    {
        id: "typescript",
        name: "TypeScript / Vercel AI SDK",
        lang: "TypeScript",
        defaultBuild: "npm install && npm run build",
        defaultRun: "npm start",
    },
    {
        id: "autogen",
        name: "AutoGen (Microsoft)",
        lang: "Python",
        defaultBuild: "pip install -r requirements.txt",
        defaultRun: "python -u agent.py",
    },
    {
        id: "dockerfile",
        name: "Custom Dockerfile (Kaniko)",
        lang: "Dockerfile",
        defaultBuild: "kaniko --dockerfile=Dockerfile",
        defaultRun: "container entrypoint",
    },
];

export const PRESET_ENV_VARS = [
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "TAVILY_API_KEY",
    "MODEL_NAME",
] as const;

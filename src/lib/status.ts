import "server-only";

export interface ServiceStatus {
  id: string;
  name: string;
  role: string;
  configured: boolean;
  note: string;
}

/** Reports which integrations are configured. Never returns secret values. */
export function getServiceStatus(): ServiceStatus[] {
  const has = (k: string) => Boolean(process.env[k]?.trim());
  return [
    {
      id: "openalex",
      name: "OpenAlex",
      role: "Scholarly metadata (CC0)",
      configured: has("OPENALEX_API_KEY"),
      note: has("OPENALEX_API_KEY") ? "Own free daily budget" : "Keyless: shared, very small daily budget",
    },
    {
      id: "arxiv",
      name: "arXiv API",
      role: "Preprint metadata and open PDFs",
      configured: true,
      note: "No key required; cached 1 h",
    },
    {
      id: "supabase",
      name: "Supabase",
      role: "Postgres, pgvector, auth, storage",
      configured: has("NEXT_PUBLIC_SUPABASE_URL") && has("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
      note: "Free plan",
    },
    {
      id: "llm",
      name: "LLM providers",
      role: "Grounded answers and synthesis",
      configured: has("GROQ_API_KEY") || has("GEMINI_API_KEY") || has("OPENROUTER_API_KEY"),
      note: "Free tiers only; features pause when the daily budget is used",
    },
  ];
}

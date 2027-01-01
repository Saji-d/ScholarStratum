// Embeds text with Supabase's built-in gte-small model (384 dimensions, mean pooled, L2 normalised).
// Callable only by the ScholarStratum server: requests must carry the shared EMBED_TOKEN.
// Text is processed inside Supabase; it is never sent to a third-party inference provider.

const MODEL = "gte-small";
// Measured hosted: ~285 ms per ~350-token passage (512-token passages cost more); 2 s CPU limit per request.
const MAX_INPUTS = 2; // 3 x 512-token inputs measured 1.86 s; 2 keeps a safe margin.
const MAX_CHARS = 4000;

// deno-lint-ignore no-explicit-any
const session = new (globalThis as any).Supabase.ai.Session(MODEL);

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const token = Deno.env.get("EMBED_TOKEN") ?? "";
  const given = req.headers.get("x-embed-token") ?? "";
  if (!token || !safeEqual(given, token)) return json({ error: "unauthorized" }, 401);

  let inputs: unknown;
  try {
    inputs = (await req.json())?.inputs;
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (
    !Array.isArray(inputs) ||
    inputs.length === 0 ||
    inputs.length > MAX_INPUTS ||
    !inputs.every((t) => typeof t === "string" && t.length > 0 && t.length <= MAX_CHARS)
  ) {
    return json({ error: "invalid_inputs", maxInputs: MAX_INPUTS, maxChars: MAX_CHARS }, 400);
  }

  const started = performance.now();
  const embeddings: number[][] = [];
  for (const text of inputs as string[]) {
    embeddings.push(Array.from((await session.run(text, { mean_pool: true, normalize: true })) as number[]));
  }
  return json({
    model: MODEL,
    dims: embeddings[0]?.length ?? 0,
    normalized: true,
    embeddings,
    ms: Math.round(performance.now() - started),
  });
});

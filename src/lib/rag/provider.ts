export interface GenerationOptions {
  signal?: AbortSignal;
  maxTokens: number;
}

export interface GenerationProvider {
  readonly id: string;
  readonly isLocal: true;
  generate(prompt: string, options: GenerationOptions): Promise<string>;
}

type LocalGenerator = GenerationProvider["generate"];

function localProvider(id: string, generate: LocalGenerator): GenerationProvider {
  return {
    id,
    isLocal: true,
    async generate(prompt, options) {
      options.signal?.throwIfAborted();
      const result = await generate(prompt, options);
      options.signal?.throwIfAborted();
      return result;
    },
  };
}

/** Supply an already loaded browser WebLLM engine wrapper. Loading belongs to the opt-in caller. */
export function createWebLlmProvider(generate: LocalGenerator) {
  return localProvider("webllm", generate);
}

/** Supply an already loaded Transformers.js pipeline wrapper running on-device. */
export function createTransformersProvider(generate: LocalGenerator) {
  return localProvider("transformers.js", generate);
}

export function createDeterministicProvider(generate: (prompt: string) => string) {
  return localProvider("deterministic", async (prompt) => generate(prompt));
}

export function createOllamaProvider(baseUrl: string, model: string): GenerationProvider {
  if (!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\/?$/i.test(baseUrl)) {
    throw new Error("Ollama requires a plain HTTP loopback origin.");
  }
  const endpoint = new URL("/api/generate", baseUrl);
  if (!model.trim() || /(?:[:@-]cloud)(?:$|[:@])/i.test(model))
    throw new Error("Choose an installed local Ollama model.");

  return localProvider("ollama", async (prompt, { signal, maxTokens }) => {
    // Disallow redirects, and verify the installed model advertises no remote backend
    // before including any document text in a request. Ollama must also run with cloud disabled.
    const options = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      credentials: "omit",
      signal,
    } as const;
    const details = await fetch(new URL("/api/show", endpoint), {
      ...options,
      body: JSON.stringify({ model }),
    });
    if (!details.ok) throw new Error("Ollama could not inspect the local model.");
    const info: { remote_host?: unknown; remote_model?: unknown; model_info?: unknown } = await details.json();
    if (info.remote_host || info.remote_model || !info.model_info || typeof info.model_info !== "object") {
      throw new Error("Ollama model is not available for local inference.");
    }
    const response = await fetch(endpoint, {
      ...options,
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        format: "json",
        options: { num_predict: maxTokens, temperature: 0 },
      }),
    });
    if (!response.ok) throw new Error(`Local Ollama request failed (${response.status}).`);
    const result: { response?: unknown } = await response.json();
    if (typeof result.response !== "string") throw new Error("Invalid Ollama response.");
    return result.response;
  });
}

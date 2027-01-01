# Local generation eval

From the repository root:

```sh
pnpm exec tsx --conditions=react-server eval/gen/run.ts
```

This runs the deterministic provider with 20 gold-passage cases and five held-out negatives from `eval/questions.json`, across the five CC BY 4.0 PDFs in the [corpus manifest](../corpus/MANIFEST.json). The model gets one distractor on every case. The default CI test uses the same harness without a model download.

To opt into the CPU Transformers.js run, download the SmolLM2-360M-Instruct artifact explicitly. The pinned Q4 weight file is 387,943,246 bytes before compact configuration and tokenizer files. The model and generated reports fit under the existing gitignored `eval/results/raw/` directory. Only static artifact URLs are fetched during this setup.

```sh
model_dir=eval/results/raw/models/HuggingFaceTB/SmolLM2-360M-Instruct
revision=a10cc1512eabd3dde888204e902eca88bddb4951
mkdir -p "$model_dir/onnx"
for file in config.json generation_config.json tokenizer.json tokenizer_config.json onnx/model_q4.onnx; do
  curl --fail --location --retry 2 --max-filesize 1000000000 \
    "https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/resolve/$revision/$file?download=true" \
    -o "$model_dir/$file" || break
done
RAG_EVAL_PROVIDER=transformers pnpm exec tsx --conditions=react-server eval/gen/run.ts
```

Transformers.js loads only local files during inference. If Ollama is already installed, start its daemon with cloud disabled and set the same flag in the eval environment. Use a local model that is already installed.

```sh
OLLAMA_NO_CLOUD=1 RAG_EVAL_PROVIDER=ollama RAG_OLLAMA_MODEL=your-local-model \
  pnpm exec tsx --conditions=react-server eval/gen/run.ts
```

Set `RAG_OLLAMA_URL` if the loopback daemon uses a port other than 11434.

- **Citation correctness** is the fraction of retained citations whose document and zero-based page match the gold reference.
- **Unsupported-claim rate** is the fraction of parsed proposed claims assessed as weak or unsupported. Invalid output counts separately. A zero denominator is reported as `null`.
- **Abstention** is the fraction of cases without a published claim. The report separates correct abstentions on negatives, false abstentions on answerable cases and invalid output.
- **Gold snippet matches** count answerable cases where at least one retained claim contains the annotated snippet after normalization.
- **Latency** includes local prompt generation and validation. The Transformers.js model load is timed separately.

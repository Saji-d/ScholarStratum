import Link from "next/link";
import { LAYERS, type LayerStatus } from "@/lib/roadmap";
import { SearchBox } from "@/components/search-box";

const STATUS_LABEL: Record<LayerStatus, string> = {
  live: "Live",
  building: "Building",
  planned: "Planned",
};

const STATUS_STYLE: Record<LayerStatus, string> = {
  live: "text-moss",
  building: "text-ochre",
  planned: "text-ink-faint",
};

const BAND_FILL = [
  "var(--stratum-1)",
  "var(--stratum-2)",
  "var(--stratum-3)",
  "var(--stratum-4)",
  "var(--stratum-5)",
  "var(--ink)",
];
const BAND_TEXT = ["text-ink", "text-ink", "text-ink", "text-paper", "text-paper", "text-paper"];

const PRINCIPLES = [
  {
    title: "Evidence before eloquence",
    body: "An answer is only shown with the passages that support it — paper, section and page. When the evidence is thin, ScholarStratum says so instead of guessing.",
  },
  {
    title: "Coverage you can see",
    body: "Every result states where it came from and what was not searched. A “research gap” is reported as a gap in this corpus, never as proof that no work exists.",
  },
  {
    title: "Useful without a model",
    body: "Discovery, collections and notes work even when free AI quotas run out. Generative features pause rather than silently moving to a paid provider.",
  },
  {
    title: "Open, measured, free",
    body: "MIT licensed, runs on free infrastructure, and publishes its retrieval benchmarks with the dataset and method, including the weak spots.",
  },
];

export default function Home() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl gap-12 px-5 pt-16 pb-20 md:grid-cols-[1.15fr_1fr] md:pt-24">
        <div className="flex flex-col justify-center">
          <p className="text-ink-faint mb-5 font-mono text-xs tracking-wide">Open-source research intelligence</p>
          <h1 className="font-serif text-[clamp(2.6rem,6vw,4.4rem)] leading-[1.02] font-medium tracking-[-0.02em] text-balance">
            Explore deeper.
            <br />
            <em className="text-ochre">Research smarter.</em>
          </h1>
          <p className="text-ink-soft mt-6 max-w-[34rem] text-lg leading-relaxed">
            ScholarStratum helps you find papers, read them closely and ask questions across them — with every answer
            tied to the passage it came from.
          </p>
          <div className="mt-9 max-w-xl">
            <SearchBox autoFocus={false} />
            <p className="text-ink-faint mt-3 text-sm">
              Try{" "}
              <Link
                className="decoration-rule hover:text-ink underline underline-offset-4"
                href="/search?q=retrieval+augmented+generation+evaluation"
              >
                retrieval-augmented generation evaluation
              </Link>{" "}
              or a DOI.
            </p>
          </div>
        </div>

        <figure aria-labelledby="strata-caption" className="relative">
          <ol className="flex flex-col gap-1.5">
            {LAYERS.map((layer, i) => (
              <li
                key={layer.id}
                className={`animate-settle rounded-lg px-4 py-3 ${BAND_TEXT[i]}`}
                style={{
                  background: BAND_FILL[i],
                  marginLeft: `${[0, 6, 2, 10, 4, 0][i]}%`,
                  marginRight: `${[4, 0, 8, 2, 6, 0][i]}%`,
                  animationDelay: `${i * 90}ms`,
                }}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-serif text-lg font-medium">{layer.name}</span>
                  <span
                    className={`font-mono text-[0.7rem] tracking-wide ${i < 3 ? STATUS_STYLE[layer.status] : "opacity-75"}`}
                  >
                    {STATUS_LABEL[layer.status]}
                  </span>
                </div>
                <p className="mt-0.5 text-sm leading-snug opacity-80">{layer.summary}</p>
              </li>
            ))}
          </ol>
          <figcaption id="strata-caption" className="text-ink-faint mt-3 text-sm">
            The stack, top to bottom. Each layer is marked with its real status and updated as it ships.
          </figcaption>
        </figure>
      </section>

      <section className="border-rule bg-paper-raised border-t">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="max-w-xl font-serif text-3xl font-medium tracking-[-0.01em]">How it is meant to behave</h2>
          <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {PRINCIPLES.map((p) => (
              <div key={p.title} className="border-ochre/60 border-l-2 pl-5">
                <dt className="font-medium">{p.title}</dt>
                <dd className="text-ink-soft mt-2 leading-relaxed">{p.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}

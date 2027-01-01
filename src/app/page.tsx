import Link from "next/link";
import { StrataMark } from "@/components/logo";
import { PaperCard } from "@/components/paper-card";
import { SearchBox } from "@/components/search-box";
import { Chip } from "@/components/ui/controls";
import type { Paper } from "@/lib/scholarly/types";

const RAGAS: Paper = {
  key: "doi:10.48550/arxiv.2309.15217",
  doi: "10.48550/arxiv.2309.15217",
  arxivId: "2309.15217",
  title: "Ragas: Automated Evaluation of Retrieval Augmented Generation",
  authors: ["Shahul Es", "Jithin James", "Luis Espinosa-Anke", "Steven Schockaert"].map((name) => ({ name })),
  year: 2023,
  venue: "arXiv",
  openAccess: {
    isOpen: true,
    landingUrl: "https://arxiv.org/abs/2309.15217",
    pdfUrl: "https://arxiv.org/pdf/2309.15217",
  },
  topics: [],
  sources: ["arxiv"],
  fullTextAvailable: true,
};

const PRINCIPLES = [
  [
    "Follow the source",
    "Every result names the index that returned it and links to the original record when available.",
  ],
  [
    "Make coverage visible",
    "See which sources responded, how the ranking was assembled, and where a PDF is available to open.",
  ],
  [
    "Keep your reading portable",
    "Save a reading list as you go and export citation metadata to your reference manager.",
  ],
  ["Stay open", "The workspace is MIT licensed and discovery runs on openly available scholarly metadata."],
];

export default function Home() {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="grid items-center gap-8 py-10 md:gap-10 md:py-16 lg:grid-cols-[1fr_1.07fr] lg:gap-14 lg:py-24">
          <div className="min-w-0">
            <p className="text-ochre-ink mb-3 font-mono text-xs">An open research workspace</p>
            <h1 className="font-serif text-[clamp(2.9rem,6.6vw,5rem)] leading-[0.97] font-medium tracking-[-0.045em]">
              Find your next <em className="text-ochre-ink block">paper.</em>
            </h1>
            <p className="text-ink-soft mt-5 max-w-lg text-base leading-relaxed sm:text-lg">
              Start with a topic or DOI. Compare records across OpenAlex and arXiv, save what matters, and take
              citations back to your writing.
            </p>
            <div className="mt-6 max-w-xl">
              <SearchBox />
            </div>
            <p className="text-ink-faint mt-3 text-sm">
              Try{" "}
              <Link className="text-slate underline underline-offset-4" href="/search?q=retrieval+augmented+generation">
                retrieval-augmented generation
              </Link>
            </p>
          </div>
          <section
            aria-label="Example paper"
            className="border-rule bg-paper-sunken min-w-0 rounded-2xl border p-2.5 sm:p-4"
          >
            <div className="text-ink-soft flex flex-wrap items-center justify-between gap-2 px-1 pb-2.5 font-mono text-xs sm:pb-3">
              <span>From the search workspace</span>
              <Link href="/search?q=10.48550%2FarXiv.2309.15217" className="text-slate underline underline-offset-4">
                Look up this DOI ↗
              </Link>
            </div>
            <PaperCard paper={RAGAS} preview />
          </section>
        </section>

        <section className="border-rule grid gap-4 border-y py-5 sm:grid-cols-[1fr_1fr_auto] sm:items-center sm:gap-5">
          <div className="flex items-start gap-3">
            <StrataMark className="size-7 shrink-0" />
            <div>
              <Chip tone="good">What’s live</Chip>
              <p className="text-ink-soft mt-1.5 text-sm">Discovery, reading lists and citation export</p>
            </div>
          </div>
          <div>
            <Chip>What’s next</Chip>
            <p className="text-ink-soft mt-1.5 text-sm">PDF ingestion and passage-level evidence</p>
          </div>
          <Link href="/roadmap" className="text-slate text-sm font-semibold underline underline-offset-4">
            View roadmap ↗
          </Link>
        </section>
      </div>

      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <h2 className="font-serif text-3xl tracking-tight">Research principles</h2>
        <dl className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PRINCIPLES.map(([title, body]) => (
            <div key={title} className="border-rule border-t pt-3">
              <dt className="font-serif text-xl">{title}</dt>
              <dd className="text-ink-soft mt-1.5 text-sm leading-relaxed">{body}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

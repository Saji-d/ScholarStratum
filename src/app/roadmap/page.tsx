import type { Metadata } from "next";
import Link from "next/link";
import { Chip } from "@/components/ui/controls";
import { LAYERS } from "@/lib/roadmap";

export const metadata: Metadata = { title: "Roadmap" };

export default function Roadmap() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
      <Link href="/" className="text-slate text-sm underline underline-offset-4">
        ← Home
      </Link>
      <h1 className="mt-4 font-serif text-5xl tracking-tight">Research roadmap</h1>
      <p className="text-ink-soft mt-3">
        The layers of the workspace, from paper discovery to passage-level synthesis.
      </p>
      <ol className="mt-8 space-y-2">
        {LAYERS.map((layer, index) => (
          <li
            key={layer.id}
            className="border-rule bg-paper-raised rounded-lg border border-l-4 p-4 sm:p-5"
            style={{ borderLeftColor: `var(--stratum-${Math.min(index + 1, 5)})` }}
          >
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-serif text-2xl">{layer.name}</h2>
              <Chip tone={layer.status === "live" ? "good" : "neutral"}>
                {layer.status === "live" ? "Live" : layer.status === "building" ? "Building" : "Planned"}
              </Chip>
            </div>
            <p className="text-ink-soft mt-2 text-sm leading-relaxed">{layer.summary}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

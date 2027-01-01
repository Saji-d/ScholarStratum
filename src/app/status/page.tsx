import type { Metadata } from "next";
import { getServiceStatus } from "@/lib/status";

export const metadata: Metadata = { title: "Status" };
export default function StatusPage() {
  const services = getServiceStatus();
  const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7);
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="font-serif text-3xl font-medium">System status</h1>
      <p className="text-ink-soft mt-3 leading-relaxed">
        ScholarStratum runs entirely on free tiers. This page shows which integrations this deployment has configured.
        It never displays keys.
      </p>
      <ul className="divide-rule border-rule bg-paper-raised mt-8 divide-y rounded-xl border">
        {services.map((s) => (
          <li key={s.id} className="flex items-start justify-between gap-4 px-5 py-4">
            <div>
              <p className="font-medium">{s.name}</p>
              <p className="text-ink-soft text-sm">{s.role}</p>
              <p className="text-ink-faint mt-1 text-xs">{s.note}</p>
            </div>
            <span
              className={`mt-0.5 shrink-0 rounded px-2 py-0.5 font-mono text-xs ${s.configured ? "bg-moss/12 text-moss" : "bg-paper-sunken text-ink-faint"}`}
            >
              {s.configured ? "configured" : "not configured"}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-ink-faint mt-6 font-mono text-xs">
        build {commit ?? "local"} · monthly infrastructure spend: $0
      </p>
    </div>
  );
}

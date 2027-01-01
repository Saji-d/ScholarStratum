import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchBox } from "@/components/search-box";
import { PaperCard } from "@/components/paper-card";
import { parseSearchParams, searchPapers } from "@/lib/scholarly/search";
import type { SearchQuery } from "@/lib/scholarly/types";

export const metadata: Metadata = { title: "Discover" };

const SOURCE_NAME = { openalex: "OpenAlex", arxiv: "arXiv" } as const;

async function Results({ query }: { query: SearchQuery }) {
  const res = await searchPapers(query);
  const failed = res.perSource.filter((s) => s.error);

  return (
    <div>
      <div className="border-rule text-ink-faint flex flex-wrap items-center gap-x-4 gap-y-1 border-b pb-3 text-sm">
        <span>
          <span className="text-ink font-medium">{res.papers.length}</span> results merged from{" "}
          {res.perSource.map((s, i) => (
            <span key={s.source}>
              {i > 0 && " + "}
              {SOURCE_NAME[s.source]}
              {!s.error && <span className="font-mono text-xs"> ({s.returned})</span>}
            </span>
          ))}
        </span>
        <span className="font-mono text-xs">metadata only · ranked by reciprocal rank fusion</span>
      </div>

      {failed.length > 0 && (
        <p role="status" className="border-clay/40 bg-clay/5 text-ink-soft mt-4 rounded-lg border px-4 py-3 text-sm">
          {failed.map((f) => `${SOURCE_NAME[f.source]} did not respond (${f.error}).`).join(" ")} Results below come
          from the remaining sources only.
        </p>
      )}

      {res.papers.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-serif text-2xl">Nothing in these sources matched.</p>
          <p className="text-ink-soft mt-2">Try broader terms, remove the year filter, or paste a DOI or arXiv ID.</p>
        </div>
      ) : (
        <ol className="divide-rule divide-y">
          {res.papers.map((p) => (
            <li key={p.key}>
              <PaperCard paper={p} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading results" className="space-y-6 pt-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="animate-pulse space-y-2">
          <div className="bg-paper-sunken h-5 w-3/4 rounded" />
          <div className="bg-paper-sunken h-3 w-1/3 rounded" />
          <div className="bg-paper-sunken h-3 w-full rounded" />
        </div>
      ))}
    </div>
  );
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-5 py-10">
          <SearchBox />
        </div>
      }
    >
      <SearchView searchParams={searchParams} />
    </Suspense>
  );
}

async function SearchView({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const query = parseSearchParams(await searchParams);

  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <SearchBox defaultValue={query.q} autoFocus={!query.q} />
      <form action="/search" className="text-ink-soft mt-3 flex flex-wrap items-center gap-3 text-sm">
        <input type="hidden" name="q" value={query.q} />
        <label className="flex items-center gap-2">
          From
          <input
            name="from"
            type="number"
            inputMode="numeric"
            min={1600}
            max={2100}
            defaultValue={query.fromYear}
            placeholder="year"
            className="border-rule bg-paper-raised w-20 rounded-md border px-2 py-1"
          />
        </label>
        <label className="flex items-center gap-2">
          to
          <input
            name="to"
            type="number"
            inputMode="numeric"
            min={1600}
            max={2100}
            defaultValue={query.toYear}
            placeholder="year"
            className="border-rule bg-paper-raised w-20 rounded-md border px-2 py-1"
          />
        </label>
        <label className="flex items-center gap-2">
          <input
            name="oa"
            type="checkbox"
            value="1"
            defaultChecked={query.openAccessOnly}
            className="accent-[var(--slate)]"
          />
          Open access only
        </label>
        <button type="submit" className="border-rule hover:bg-paper-sunken rounded-md border px-3 py-1">
          Apply
        </button>
      </form>

      <div className="mt-8">
        {query.q ? (
          <Suspense key={JSON.stringify(query)} fallback={<ResultsSkeleton />}>
            <Results query={query} />
          </Suspense>
        ) : (
          <div className="text-ink-soft py-12">
            <h1 className="text-ink font-serif text-3xl">Discover research</h1>
            <p className="mt-3 max-w-xl leading-relaxed">
              Search open scholarly metadata from OpenAlex and arXiv in one place. Results are deduplicated by DOI,
              arXiv ID and title, and every entry shows which source reported it.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

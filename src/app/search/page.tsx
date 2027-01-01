import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { WorkspaceCard, PaperWorkspace } from "@/components/paper-workspace";
import { SearchBox } from "@/components/search-box";
import { Button, Chip, Skeleton } from "@/components/ui/controls";
import { getSavedKeyMap } from "@/lib/library/queries";
import { searchArxiv } from "@/lib/scholarly/arxiv";
import { detectIdentifier } from "@/lib/scholarly/identifiers";
import { lookupIdentifier } from "@/lib/scholarly/lookup";
import { fuseRankedLists } from "@/lib/scholarly/merge";
import { searchOpenAlex } from "@/lib/scholarly/openalex";
import { allowPublicSearch, RATE_LIMITED_MESSAGE } from "@/lib/ratelimit";
import { parseSearchParams } from "@/lib/scholarly/search";
import type { Paper, SearchQuery, SourceResult } from "@/lib/scholarly/types";

export const metadata: Metadata = { title: "Discover" };

const SOURCES = { openalex: "OpenAlex", arxiv: "arXiv" };
type SavedMap = Awaited<ReturnType<typeof getSavedKeyMap>>;

function matchFilters(paper: Paper, query: SearchQuery) {
  return (
    (!query.openAccessOnly || paper.openAccess.isOpen) &&
    (!query.fromYear || (paper.year !== undefined && paper.year >= query.fromYear)) &&
    (!query.toYear || (paper.year !== undefined && paper.year <= query.toYear))
  );
}

function ResultList({ papers, saved }: { papers: Paper[]; saved: SavedMap }) {
  return (
    <ol className="space-y-3">
      {papers.map((paper) => (
        <li key={paper.key}>
          <WorkspaceCard paper={paper} saved={saved} />
        </li>
      ))}
    </ol>
  );
}

async function SourceStatus({ result }: { result: Promise<SourceResult> }) {
  const { source, papers, error, ms } = await result;
  const status = error
    ? /^Rate limited/.test(error)
      ? "rate limited"
      : /timed?\s*out|timeout/i.test(error)
        ? "timed out"
        : "failed"
    : `${papers.length} results`;
  return (
    <Chip tone={error ? "warn" : "good"}>
      {SOURCES[source]} · {status} · {ms} ms
    </Chip>
  );
}

async function Preview({ result, saved }: { result: Promise<SourceResult>; saved: Promise<SavedMap> }) {
  const [response, map] = await Promise.all([result, saved]);
  if (!response.papers.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-ink-soft text-sm">
        Showing {SOURCES[response.source]} results while the combined ranking loads.
      </h2>
      <ResultList papers={fuseRankedLists([response.papers])} saved={map} />
    </section>
  );
}

async function FinalResults({ results, saved }: { results: Promise<SourceResult>[]; saved: Promise<SavedMap> }) {
  const [sources, map] = await Promise.all([Promise.all(results), saved]);
  const papers = fuseRankedLists(sources.map((source) => source.papers)).slice(0, 30);
  const failed = sources.filter(({ error }) => error).length;
  return (
    <section data-final-results className="space-y-3">
      <div className="flex flex-wrap items-center gap-2" role="status">
        <Chip>{failed === 2 ? "Sources unavailable" : "Ranking final"}</Chip>
        <span className="text-ink-soft text-sm">
          {papers.length} {papers.length === 1 ? "result" : "results"}
          {failed === 1 ? " from the available source" : " after deduplication"}
        </span>
      </div>
      {papers.length ? (
        <ResultList papers={papers} saved={map} />
      ) : (
        <div className="border-rule bg-paper-raised rounded-xl border p-5">
          <h2 className="font-serif text-2xl">
            {failed === 2 ? "Couldn’t reach the search sources" : "No papers matched"}
          </h2>
          <p className="text-ink-soft mt-2 text-sm">
            {failed === 2 ? "Try searching again in a moment." : "Try broader keywords or remove a filter."}
          </p>
        </div>
      )}
    </section>
  );
}

async function ExactMatch({ q, saved }: { q: string; saved: Promise<SavedMap> }) {
  const identifier = detectIdentifier(q);
  const id = identifier?.kind === "doi" ? identifier.value : undefined;
  const arxivId = id?.match(/^10\.48550\/arxiv\.(.+)$/)?.[1];
  const preprint = arxivId ? await lookupIdentifier(`arXiv:${arxivId}`) : undefined;
  const result =
    id && preprint?.paper
      ? { ...preprint, source: "arxiv" as const, paper: { ...preprint.paper, key: `doi:${id}`, doi: id } }
      : await lookupIdentifier(q);
  return (
    <section
      aria-label="Exact identifier lookup"
      className="border-rule border-l-ochre mb-5 space-y-3 rounded-xl border-l-2 pl-3"
    >
      <h2 className="font-serif text-2xl">Exact match</h2>
      {result.paper ? (
        <WorkspaceCard paper={result.paper} saved={await saved} source={result.source} />
      ) : (
        <p role="status" className="text-ink-soft text-sm [overflow-wrap:anywhere]">
          {result.error && /HTTP (?!404)|timeout|timed out|fetch failed|abort/i.test(result.error)
            ? "Exact lookup could not be completed. Try the identifier again later."
            : result.kind === "doi"
              ? "No record found for this DOI in OpenAlex/Crossref."
              : "No record found for this identifier in arXiv."}
        </p>
      )}
    </section>
  );
}

function SearchResults({ query }: { query: SearchQuery }) {
  const filter = (result: SourceResult) => ({
    ...result,
    papers: result.papers.filter((paper) => matchFilters(paper, query)),
  });
  const allowed = allowPublicSearch();
  const limited = (source: SourceResult["source"]): SourceResult => ({
    source,
    papers: [],
    error: RATE_LIMITED_MESSAGE,
    ms: 0,
  });
  const openalex = allowed.then((ok) =>
    ok ? searchOpenAlex({ ...query, limit: 20 }).then(filter) : limited("openalex"),
  );
  const arxiv = allowed.then((ok) => (ok ? searchArxiv({ ...query, limit: 10 }).then(filter) : limited("arxiv")));
  const saved = getSavedKeyMap();
  return (
    <div className="mt-6">
      <div aria-live="polite" className="mb-4 flex flex-wrap gap-2">
        <Suspense fallback={<Chip>OpenAlex · loading</Chip>}>
          <SourceStatus result={openalex} />
        </Suspense>
        <Suspense fallback={<Chip>arXiv · loading</Chip>}>
          <SourceStatus result={arxiv} />
        </Suspense>
      </div>
      <PaperWorkspace>
        {detectIdentifier(query.q) && (
          <Suspense
            fallback={
              <p role="status" className="text-ink-soft mb-4 text-sm">
                Looking up the exact identifier…
              </p>
            }
          >
            <ExactMatch q={query.q} saved={saved} />
          </Suspense>
        )}
        <div className="search-streams">
          <div data-preview-results className="space-y-3">
            <Suspense fallback={null}>
              <Preview result={openalex} saved={saved} />
            </Suspense>
            <Suspense fallback={null}>
              <Preview result={arxiv} saved={saved} />
            </Suspense>
          </div>
          <Suspense
            fallback={
              <div data-rank-loading className="space-y-2">
                <p className="text-ink-soft text-sm" role="status">
                  Combining source rankings…
                </p>
                <Skeleton />
              </div>
            }
          >
            <FinalResults results={[openalex, arxiv]} saved={saved} />
          </Suspense>
        </div>
      </PaperWorkspace>
    </div>
  );
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="mb-4 font-serif text-4xl tracking-tight sm:text-5xl">Discover papers</h1>
      <Suspense
        fallback={
          <>
            <SearchBox />
            <div className="mt-6">
              <Skeleton />
            </div>
          </>
        }
      >
        <SearchView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SearchView({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const raw = await searchParams;
  await connection();
  const q = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const query = parseSearchParams({ ...raw, q: q?.slice(0, 300) });
  const scope = "Filters apply to search results. arXiv years are filtered within the fetched batch.";
  return (
    <>
      <SearchBox key={query.q} defaultValue={query.q} />
      {query.q ? (
        <>
          <form
            key={JSON.stringify(query)}
            action="/search"
            aria-label="Filter search results"
            className="border-rule text-ink-soft mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-b pb-4 text-sm"
          >
            <input type="hidden" name="q" value={query.q} />
            {(
              [
                ["from", "From", query.fromYear],
                ["to", "To", query.toYear],
              ] as const
            ).map(([name, label, value]) => (
              <label key={name} className="flex items-center gap-2">
                {label}
                <input
                  name={name}
                  aria-label={`${label} year`}
                  type="number"
                  inputMode="numeric"
                  min={1600}
                  max={2100}
                  placeholder="Year"
                  defaultValue={value}
                  className="bg-paper-raised border-rule h-9 w-19 rounded-md border px-2"
                />
              </label>
            ))}
            <label className="flex min-h-9 items-center gap-2">
              <input
                name="oa"
                type="checkbox"
                value="1"
                defaultChecked={query.openAccessOnly}
                className="accent-[var(--slate)]"
              />{" "}
              Open access only
            </label>
            <Button type="submit">Apply filters</Button>
            {(query.fromYear || query.toYear || query.openAccessOnly) && (
              <Link href={`/search?q=${encodeURIComponent(query.q)}`} className="underline underline-offset-3">
                Clear
              </Link>
            )}
            <p className="text-ink-faint w-full text-xs">
              {scope}
              {detectIdentifier(query.q) && " Exact lookup is separate."}
            </p>
          </form>
          <SearchResults key={JSON.stringify(query)} query={query} />
        </>
      ) : (
        <div className="border-rule bg-paper-raised mt-6 rounded-xl border p-5">
          <h2 className="font-serif text-2xl">Start with a topic or identifier</h2>
          <p className="text-ink-soft mt-2 text-sm">
            Search OpenAlex and arXiv together, or enter a DOI or arXiv ID to look up a specific paper.
          </p>
        </div>
      )}
    </>
  );
}

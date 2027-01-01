export function SearchBox({ defaultValue = "", autoFocus = false }: { defaultValue?: string; autoFocus?: boolean }) {
  return (
    <form action="/search" role="search" className="group relative">
      <label htmlFor="q" className="sr-only">
        Search papers
      </label>
      <svg
        viewBox="0 0 20 20"
        className="text-ink-faint pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 sm:left-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden
      >
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m13 13 4 4" strokeLinecap="round" />
      </svg>
      <input
        id="q"
        name="q"
        type="search"
        defaultValue={defaultValue}
        autoFocus={autoFocus}
        placeholder="Topic, author or DOI"
        autoComplete="off"
        maxLength={300}
        className="border-rule bg-paper-raised placeholder:text-ink-faint focus:border-slate h-13 w-full rounded-xl border pr-[5.2rem] pl-10 text-base shadow-[0_1px_0_var(--rule)] transition-colors outline-none sm:pr-28 sm:pl-12"
      />
      <button
        type="submit"
        className="bg-ink text-paper absolute top-1/2 right-1.5 -translate-y-1/2 rounded-lg px-3 py-2 text-sm font-medium transition-opacity hover:opacity-90 sm:px-4"
      >
        Search
      </button>
    </form>
  );
}

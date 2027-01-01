export function SiteFooter() {
  return (
    <footer className="border-rule border-t">
      <div className="text-ink-faint mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p>
          ScholarStratum · open source under MIT ·{" "}
          <a className="decoration-rule hover:text-ink underline underline-offset-4" href="/status">
            status
          </a>{" "}
          · built by{" "}
          <a className="decoration-rule hover:text-ink underline underline-offset-4" href="https://github.com/Saji-d">
            Sajidur Rahman Sajid
          </a>
        </p>
        <p>
          Metadata from{" "}
          <a className="decoration-rule hover:text-ink underline underline-offset-4" href="https://openalex.org">
            OpenAlex
          </a>{" "}
          (CC0) and{" "}
          <a className="decoration-rule hover:text-ink underline underline-offset-4" href="https://arxiv.org">
            arXiv
          </a>
          . Thank you to arXiv for use of its open access interoperability.
        </p>
      </div>
    </footer>
  );
}

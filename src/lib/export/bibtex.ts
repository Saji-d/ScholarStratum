import type { Paper } from "../scholarly/types";

function escapeLatex(value: string): string {
  return value.replace(
    /[&%$#_{}~^\\]/g,
    (char) =>
      ({
        "&": "\\&",
        "%": "\\%",
        $: "\\$",
        "#": "\\#",
        _: "\\_",
        "{": "\\{",
        "}": "\\}",
        "~": "\\textasciitilde{}",
        "^": "\\textasciicircum{}",
        "\\": "\\textbackslash{}",
      })[char]!,
  );
}

function ascii(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x00-\x7F]/g, "");
}

function citationBase(paper: Paper): string {
  const firstAuthor = paper.authors[0]?.name.trim();
  const family = firstAuthor ? firstAuthor.split(/\s+/).at(-1)! : "anon";
  const surname =
    ascii(family)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "anon";
  const year = paper.year === undefined ? "nd" : String(paper.year);
  const significant =
    paper.title.match(/[\p{L}\p{N}]+/gu)?.find((word) => !/^(the|a|an|of|and|or|for|to|in|on|with|by)$/i.test(word)) ??
    "paper";
  return `${surname}${year}${
    ascii(significant)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "paper"
  }`;
}

function journalLike(paper: Paper): boolean {
  return Boolean(paper.venue?.trim() && !/^arxiv(?:\s|$)/i.test(paper.venue.trim()));
}

export function toBibtex(papers: Paper[]): string {
  const counts = new Map<string, number>();
  return papers
    .map((paper) => {
      const base = citationBase(paper);
      const count = (counts.get(base) ?? 0) + 1;
      counts.set(base, count);
      const key = `${base}${count === 1 ? "" : String.fromCharCode(96 + count - 1)}`;
      const arxivOnly = Boolean(paper.arxivId && !paper.doi && !journalLike(paper));
      const type = journalLike(paper) ? "article" : "misc";
      const fields: [string, string | undefined][] = [
        ["author", paper.authors.length ? paper.authors.map((a) => a.name).join(" and ") : undefined],
        ["title", paper.title || undefined],
        ["journal", journalLike(paper) ? paper.venue : undefined],
        ["year", paper.year === undefined ? undefined : String(paper.year)],
        ["doi", paper.doi],
        ["eprint", arxivOnly ? paper.arxivId : undefined],
        ["archivePrefix", arxivOnly ? "arXiv" : undefined],
        ["url", paper.doi ? `https://doi.org/${paper.doi}` : paper.openAccess.landingUrl],
      ];
      const rendered = fields
        .filter((field): field is [string, string] => field[1] !== undefined && field[1] !== "")
        .map(([name, value]) => {
          // Identifiers and URLs are verbatim: escaping would corrupt DOIs such as 10.1000/a_b%20c.
          const verbatim = name === "doi" || name === "url" || name === "eprint";
          const body = verbatim ? value.replace(/[{}]/g, "") : escapeLatex(value);
          return `  ${name} = {${name === "title" ? `{${body}}` : body}}`;
        });
      return `@${type}{${key},\n${rendered.join(",\n")}\n}`;
    })
    .join("\n\n");
}

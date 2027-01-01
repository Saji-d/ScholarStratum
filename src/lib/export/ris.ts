import type { Paper } from "../scholarly/types";

/** arXiv records use GEN because RIS has no standard arXiv-specific type. */
export function toRis(papers: Paper[]): string {
  return papers
    .map((paper) => {
      const lines: string[] = [
        `TY  - ${paper.venue?.trim() && !/^arxiv(?:\s|$)/i.test(paper.venue.trim()) ? "JOUR" : "GEN"}`,
      ];
      for (const author of paper.authors) if (author.name) lines.push(`AU  - ${author.name}`);
      if (paper.title) lines.push(`TI  - ${paper.title}`);
      if (paper.venue) lines.push(`T2  - ${paper.venue}`, `JO  - ${paper.venue}`);
      if (paper.year !== undefined) lines.push(`PY  - ${paper.year}`);
      if (paper.doi) lines.push(`DO  - ${paper.doi}`);
      const url = paper.doi ? `https://doi.org/${paper.doi}` : paper.openAccess.landingUrl;
      if (url) lines.push(`UR  - ${url}`);
      if (paper.abstract) lines.push(`AB  - ${paper.abstract}`);
      lines.push("ER  - ");
      return lines.join("\r\n");
    })
    .join("\r\n");
}

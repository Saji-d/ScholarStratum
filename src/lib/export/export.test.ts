import { describe, expect, it } from "vitest";
import { toBibtex } from "./bibtex";
import { exportFilename, toRis } from "./index";
import type { Paper } from "../scholarly/types";

const paper = (over: Partial<Paper> = {}): Paper => ({
  key: "doi:10.1234/example",
  title: "A Study",
  authors: [{ name: "Ada Lovelace" }],
  year: 2024,
  venue: "Journal of Examples",
  openAccess: { isOpen: false },
  topics: [],
  sources: [],
  fullTextAvailable: false,
  ...over,
});

describe("citation exports", () => {
  it("escapes BibTeX specials and protects title capitalization", () => {
    const bib = toBibtex([paper({ title: "R&D 50% $x #1_a {B} ~ ^ \\" })]);
    expect(bib).toContain(
      "title = {{R\\&D 50\\% \\$x \\#1\\_a \\{B\\} \\textasciitilde{} \\textasciicircum{} \\textbackslash{}}}",
    );
  });

  it("omits missing fields", () => {
    const result = toBibtex([
      paper({
        authors: [],
        year: undefined,
        venue: undefined,
        doi: undefined,
        arxivId: undefined,
        openAccess: { isOpen: false },
      }),
    ]);
    expect(result).not.toContain("author =");
    expect(result).not.toContain("year =");
    expect(result).not.toContain("journal =");
    expect(result).not.toContain("doi =");
    expect(result).not.toContain("url =");
  });

  it("deduplicates citation keys with alphabetic suffixes", () => {
    const result = toBibtex([paper(), paper(), paper()]);
    expect(result.match(/@article\{lovelace2024study,/g)).toHaveLength(1);
    expect(result).toContain("@article{lovelace2024studya,");
    expect(result).toContain("@article{lovelace2024studyb,");
  });

  it("exports an arXiv-only record as misc with eprint metadata", () => {
    const result = toBibtex([paper({ venue: "arXiv", doi: undefined, arxivId: "2401.01234" })]);
    expect(result).toContain("@misc{lovelace2024study,");
    expect(result).toContain("eprint = {2401.01234}");
    expect(result).toContain("archivePrefix = {arXiv}");
  });

  it("exports multiple records and filenames", () => {
    expect(toBibtex([paper(), paper({ title: "Another Work" })]).split("@article{")).toHaveLength(3);
    expect(exportFilename("bibtex", 2)).toBe("scholarstratum-2.bib");
    expect(exportFilename("ris", 2)).toBe("scholarstratum-2.ris");
  });

  it("uses RIS CRLF records and closes each with ER", () => {
    const output = toRis([paper(), paper({ title: "Second", venue: "arXiv", arxivId: "2401.01234" })]);
    expect(output).toContain("\r\n");
    expect(output).not.toMatch(/(?<!\r)\n/);
    expect(output.match(/ER  - /g)).toHaveLength(2);
    expect(output).toContain("TY  - GEN");
  });

  it("keeps DOIs and URLs verbatim in BibTeX", () => {
    const out = toBibtex([
      {
        key: "doi:10.1000/a_b%c",
        title: "A_b",
        authors: [],
        doi: "10.1000/a_b%c",
        openAccess: { isOpen: false },
        topics: [],
        sources: ["openalex"],
        fullTextAvailable: false,
      },
    ]);
    expect(out).toContain("doi = {10.1000/a_b%c}");
    expect(out).toContain("url = {https://doi.org/10.1000/a_b%c}");
    expect(out).toContain("title = {{A\\_b}}");
  });
});

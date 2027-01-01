import { describe, expect, it } from "vitest";
import { mapCrossrefWork } from "./lookup";

describe("Crossref pure mapping", () => {
  it("maps the Crossref message into normalized Paper metadata without claiming a source", () => {
    const paper = mapCrossrefWork({
      message: {
        DOI: "https://doi.org/10.1234/ABC",
        title: ["A mapped title"],
        author: [{ given: "Ada", family: "Lovelace" }, { family: "Byron" }],
        "container-title": ["Journal of Tests"],
        published: { "date-parts": [[2023, 4, 2]] },
        abstract: "<jats:p>Useful abstract.</jats:p>",
      },
    });
    expect(paper).toMatchObject({
      key: "doi:10.1234/abc",
      doi: "10.1234/abc",
      title: "A mapped title",
      authors: [{ name: "Ada Lovelace" }, { name: "Byron" }],
      venue: "Journal of Tests",
      year: 2023,
      abstract: "Useful abstract.",
      sources: [],
      fullTextAvailable: false,
    });
  });

  it("rejects payloads without enough exact identity metadata", () => {
    expect(mapCrossrefWork({ DOI: "10.1/missing", title: [] })).toBeNull();
    expect(mapCrossrefWork({ title: ["No DOI"] })).toBeNull();
  });
});

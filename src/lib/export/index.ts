export { toBibtex } from "./bibtex";
export { toRis } from "./ris";

export function exportFilename(format: "bibtex" | "ris", count: number): string {
  return `scholarstratum-${count}.${format === "bibtex" ? "bib" : "ris"}`;
}

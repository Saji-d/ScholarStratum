import { writeFileSync } from "node:fs";

function write(name, data) {
  writeFileSync(new URL(name, import.meta.url), data);
}

function pdf(streams, { labeled = false } = {}) {
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${labeled ? "/PageLabels << /Nums [0 << /S /r /St 4 >> 1 << /S /D /St 10 >>] >>" : ""} >>`,
    `<< /Type /Pages /Count ${streams.length} /Kids [${streams.map((_, index) => `${5 + index * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Title (Synthetic PDF paper) /Author (Fixture Author) >>",
  ];
  for (const stream of streams) {
    const content = objects.length + 2;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${content} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    );
  }

  let output = "%PDF-1.4\n";
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(output));
    output += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(output);
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) output += `${String(offset).padStart(10, "0")} 00000 n \n`;
  return output + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

function draw(text, y, x = 72, size = 11) {
  const literal = text.replace(/[\\()]/g, "\\$&");
  return `BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm (${literal}) Tj ET\n`;
}

const header = draw("Synthetic Workshop Proceedings", 756);
const footer = draw("Fixture for extraction testing", 34);
const paper = [
  header +
    draw("Abstract", 685, 72, 14) +
    draw("The study evaluates deterministic page attribution.", 665) +
    draw("1 Introduction", 630, 72, 14) +
    draw("This synthetic study tracks page offsets and docu-", 610) +
    draw("ment boundaries. The first sample uses plain text.", 596) +
    draw("A second sample checks paragraph layout. A third sample checks hashing.", 565) +
    footer,
  header +
    draw("The introduction continues on a second physical page.", 700) +
    draw("2.3 Method", 665, 72, 14) +
    draw("We inspect left column text first.", 645) +
    draw("Each column contains a short note.", 631) +
    draw("This note sits in the right column.", 645, 340) +
    draw("Its order is best effort.", 631, 340) +
    footer,
  header +
    draw("Results", 685, 72, 14) +
    draw("The synthetic source includes several short sentences.", 665) +
    draw("References", 630, 72, 14) +
    draw("Fixture bibliography entry for exclusion testing.", 610) +
    footer,
];

write("paper.pdf", pdf(paper, { labeled: true }));
write("blank.pdf", pdf([""]));
write("corrupt.pdf", "%PDF-1.4\nThis fixture has no object table or page tree.\n");
write("renamed.pdf", "Plain text with a misleading filename.\n");

import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { outputDir, papers, readPaper } from "./corpus";
import { createEvalUser, evalUser, reportFailure, serializeVector, withLocalDb } from "./db";
import { loadEmbedder, model } from "./model";

export interface IngestTiming {
  document: string;
  id: string;
  pages: number;
  elapsedMs: number;
  passageMs: number[];
}

async function main() {
  const embedder = await loadEmbedder();
  try {
    await embedder.embed("Warm up the local retrieval model");
    await mkdir(outputDir, { recursive: true });
    await withLocalDb(async (db) => {
      await db.query("begin");
      try {
        await db.query("select pg_advisory_lock(hashtext($1))", [evalUser]);
        await createEvalUser(db);
        await db.query("delete from public.documents where user_id = $1", [evalUser]);
        const timings: IngestTiming[] = [];

        for (const paper of papers) {
          const started = performance.now();
          const { pdf, byteSize, passages } = await readPaper(paper);
          const {
            rows: [{ id }],
          } = await db.query<{ id: string }>(
            `insert into public.documents
              (user_id, title, filename, byte_size, page_count, sha256, storage_path, status,
               scanned, passage_count, embedded_count, index_version)
             values ($1, $2, $3, $4, $5, $6, $7, 'ready', false, $8, $8, $9) returning id`,
            [
              evalUser,
              paper.title,
              paper.file,
              byteSize,
              pdf.pageCount,
              pdf.fingerprint,
              `${evalUser}/${paper.file}`,
              passages.length,
              model.indexVersion,
            ],
          );
          const passageMs = [];
          for (const p of passages) {
            const passageStarted = performance.now();
            const vector = serializeVector(await embedder.embed(p.text));
            await db.query(
              `insert into public.passages
                (document_id, user_id, passage_key, ordinal, body, page_start, page_end, page_label,
                 section, char_start, char_end, token_estimate, content_hash, embedding, index_version)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
              [
                id,
                evalUser,
                p.id,
                p.ordinal,
                p.text,
                p.pageStart,
                p.pageEnd,
                p.pageLabelStart,
                p.section,
                p.charStart,
                p.charEnd,
                p.tokenEstimate,
                p.contentHash,
                vector,
                model.indexVersion,
              ],
            );
            passageMs.push(performance.now() - passageStarted);
          }
          const elapsedMs = performance.now() - started;
          timings.push({ document: paper.file, id, pages: pdf.pageCount, elapsedMs, passageMs });
          console.log(
            `${paper.file}: ${pdf.pageCount} pages / ${passages.length} passages / ${elapsedMs.toFixed(0)} ms`,
          );
        }

        const temp = join(outputDir, `ingestion.${process.pid}.tmp`);
        await writeFile(temp, JSON.stringify(timings, null, 2) + "\n");
        await db.query("commit");
        await rename(temp, join(outputDir, "ingestion.json"));
      } catch (error) {
        await db.query("rollback").catch(() => undefined);
        throw error;
      }
    });
  } finally {
    await embedder.dispose();
  }
}

main().catch(reportFailure);

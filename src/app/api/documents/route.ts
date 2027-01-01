import { NextResponse, type NextRequest } from "next/server";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { documentsEnabled, LIMITS } from "@/lib/ingest/config";
import { registerUpload } from "@/lib/ingest/pipeline";

const STATUS: Record<string, number> = {
  not_pdf: 415,
  too_large: 413,
  encrypted: 422,
  too_many_pages: 422,
  malformed: 422,
  quota_uploads: 429,
  quota_documents: 429,
  capacity: 503,
  unavailable: 503,
  storage: 500,
};

/** PDF upload. Accepts multipart form data with one `file` field. */
export async function POST(request: NextRequest) {
  await connection();
  if (!documentsEnabled()) return NextResponse.json({ error: "disabled" }, { status: 404 });
  const { user } = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });

  // Reject oversized bodies before reading them (multipart overhead allowance: 64 KB).
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > LIMITS.maxBytes + 65_536) return NextResponse.json({ error: "too_large" }, { status: 413 });

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  if (!(file instanceof File)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (file.size > LIMITS.maxBytes) return NextResponse.json({ error: "too_large" }, { status: 413 });

  const result = await registerUpload(user.id, file.name, new Uint8Array(await file.arrayBuffer()));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: STATUS[result.error] ?? 400 });
  return NextResponse.json({ documentId: result.documentId, duplicate: result.duplicate });
}

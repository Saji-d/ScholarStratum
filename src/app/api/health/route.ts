import { connection } from "next/server";
import { getServiceStatus } from "@/lib/status";

export async function GET() {
  await connection();
  return Response.json(
    {
      status: "ok",
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
      services: getServiceStatus().map(({ id, configured }) => ({ id, configured })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

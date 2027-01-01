import { Client } from "pg";

export const evalUser = "bee5fe0b-240c-4da7-889c-12a7c767474e";
const email = "retrieval-eval@scholarstratum.invalid";

export async function withLocalDb<T>(action: (db: Client) => Promise<T>) {
  // Explicit options and a connection string keep PG* environment defaults out.
  const db = new Client({
    connectionString: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
    ssl: false,
    connectionTimeoutMillis: 5000,
  });
  // pg emits an event if the socket dies between queries. The next query rejects.
  db.on("error", (error) => console.error(error.message));
  await db.connect();
  try {
    return await action(db);
  } finally {
    await db.end();
  }
}

export async function createEvalUser(db: Client) {
  await db.query(
    "insert into auth.users (id, aud, role, email) values ($1, 'authenticated', 'authenticated', $2) on conflict (id) do nothing",
    [evalUser, email],
  );
  const { rows } = await db.query("select email from auth.users where id = $1", [evalUser]);
  if (rows[0]?.email !== email) throw new Error("Dedicated eval user ID belongs to another account");
}

export async function authenticateEvalUser(db: Client) {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: evalUser, role: "authenticated" }),
  ]);
}

export const serializeVector = (values: number[]) => JSON.stringify(values);

export function reportFailure(error: unknown) {
  console.error(error instanceof Error ? error.message : "Evaluation failed");
  process.exitCode = 1;
}

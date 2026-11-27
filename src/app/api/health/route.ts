import Database from "better-sqlite3";

// Must run on Node (not Edge): better-sqlite3 is a native module.
export const runtime = "nodejs";

/**
 * Liveness check used by the Docker healthcheck. Opening an in-memory SQLite
 * database proves the native better-sqlite3 binary loads in this environment.
 */
export function GET() {
  let db: Database.Database | undefined;
  try {
    db = new Database(":memory:");
    const row = db.prepare("select sqlite_version() as v").get() as { v: string };
    return Response.json({ ok: true, sqlite: row.v });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 500 });
  } finally {
    db?.close();
  }
}

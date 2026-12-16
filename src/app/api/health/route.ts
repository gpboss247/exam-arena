import { connection } from "next/server";

import { checkDatabase } from "@/server/health";

/**
 * Keep-alive health endpoint for the scheduled request (see vercel.json).
 *
 * `await connection()` comes first so the handler runs at request time on every
 * call and is never prerendered or cached (Cache Components). The response
 * carries only the `ok` flag: no count, no error detail, no cookie and no
 * session information.
 */

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

/** A database error is reported only as "not ok", with no details. */
async function isHealthy(): Promise<boolean> {
  try {
    return await checkDatabase();
  } catch {
    return false;
  }
}

export async function GET(): Promise<Response> {
  await connection();

  const ok = await isHealthy();

  return Response.json({ ok }, { status: ok ? 200 : 503, headers: NO_STORE_HEADERS });
}

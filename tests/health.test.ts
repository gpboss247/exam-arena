import { afterAll, expect, test } from "vitest";

import { prisma } from "../src/server/db";
import { checkDatabase } from "../src/server/health";

/**
 * Health check against the TEST database.
 *
 * `tests/setup.ts` selects the test database before any Prisma client is
 * created, so this runs the real query there and nowhere else.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

test("checkDatabase resolves to true", async () => {
  await expect(checkDatabase()).resolves.toBe(true);
});

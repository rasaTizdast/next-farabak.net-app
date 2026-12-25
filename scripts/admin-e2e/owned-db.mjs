import { realpath } from "node:fs/promises";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

// Marker and directory checks supplement, but do not replace, independent provisioning ownership.
export async function openOwnedDatabase(
  settings,
  { createClient = (url) => new PrismaClient({ datasourceUrl: url }) } = {}
) {
  const fail = () => {
    throw new Error("Refusing unverified test database");
  };
  const { databaseUrl, port, runId, workerId, dataDirectory } = settings ?? {};
  if (
    !/^[a-z0-9]+$/.test(runId ?? "") ||
    !/^[a-z0-9]+$/.test(workerId ?? "") ||
    !/^[1-9]\d{0,4}$/.test(port ?? "") ||
    Number(port) > 65535 ||
    typeof dataDirectory !== "string" ||
    !path.isAbsolute(dataDirectory)
  )
    fail();
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    return fail();
  }
  const name = `farabak_app_test_admin_${runId}_${workerId}`;
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.hostname !== "127.0.0.1" ||
    url.port !== port ||
    url.pathname !== `/${name}` ||
    url.search ||
    url.hash
  )
    fail();
  const client = createClient(databaseUrl);
  try {
    const rows = await client.$queryRawUnsafe(
      "SELECT current_database() AS database, run_id, worker_id FROM public.admin_test_marker"
    );
    if (
      rows.length !== 1 ||
      rows[0].database !== name ||
      rows[0].run_id !== runId ||
      rows[0].worker_id !== workerId
    )
      fail();
    const result = await client.$queryRawUnsafe("SHOW data_directory");
    if (result.length !== 1 || typeof result[0].data_directory !== "string") fail();
    const actual = await realpath(result[0].data_directory);
    const expected = await realpath(dataDirectory);
    const normalize = (value) => (process.platform === "win32" ? value.toLowerCase() : value);
    if (normalize(actual) !== normalize(expected)) fail();
    return client;
  } catch {
    await client.$disconnect();
    return fail();
  }
}

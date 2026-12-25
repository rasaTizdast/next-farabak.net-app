import type { PrismaClient } from "@prisma/client";
export function openOwnedDatabase(settings: {
  databaseUrl: string;
  port: string;
  runId: string;
  workerId: string;
  dataDirectory: string;
}): Promise<PrismaClient>;

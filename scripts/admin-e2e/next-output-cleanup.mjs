import { readFile, realpath, rm, writeFile, lstat } from "node:fs/promises";
import path from "node:path";

const outputNamePattern = /^\.next-admin-e2e-[A-Za-z0-9]{6}$/;

export async function removeOwnedNextOutput({
  projectRoot,
  outputDir,
  manifestPath,
  runId,
  workerId,
}) {
  if (!/^[a-f0-9]{24}$/.test(runId ?? "") || !/^[a-z0-9]{1,12}$/.test(workerId ?? ""))
    throw new Error("Invalid Next output ownership identity");

  const [resolvedProject, resolvedOutput, outputInfo] = await Promise.all([
    realpath(projectRoot),
    realpath(outputDir),
    lstat(outputDir),
  ]);
  const name = path.basename(resolvedOutput);
  if (
    !outputInfo.isDirectory() ||
    outputInfo.isSymbolicLink() ||
    path.dirname(resolvedOutput) !== resolvedProject ||
    !outputNamePattern.test(name)
  ) {
    throw new Error("Next output directory path failed validation");
  }

  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (error) {
    throw new Error("Next output ownership manifest could not be verified", { cause: error });
  }
  if (manifest.runId !== runId || manifest.workerId !== workerId || manifest.outputName !== name)
    throw new Error("Next output ownership manifest did not match this run");

  const configPath = path.join(resolvedProject, "tsconfig.json");
  const original = await readFile(configPath, "utf8");
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  const lines = original.split(/\r?\n/);
  const includeStart = lines.findIndex((line) => /^\s*"include"\s*:\s*\[\s*$/.test(line));
  if (includeStart < 0) throw new Error("Could not find the tsconfig include array");
  const includeEnd = lines.findIndex(
    (line, index) => index > includeStart && /^\s*\]\s*,?\s*$/.test(line)
  );
  if (includeEnd < 0) throw new Error("Could not find the end of the tsconfig include array");

  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const generatedEntry = new RegExp(`^\\s*"${escapedName}/(?:dev/)?types/\\*\\*/\\*\\.ts",?\\s*$`);
  const filtered = lines.filter(
    (line, index) => index <= includeStart || index >= includeEnd || !generatedEntry.test(line)
  );
  const removedCount = lines.length - filtered.length;
  if (removedCount > 0) {
    const filteredEnd = includeEnd - removedCount;
    const previous = filtered[filteredEnd - 1];
    if (previous && /^\s*"[^"\r\n]+"\s*,\s*$/.test(previous))
      filtered[filteredEnd - 1] = previous.replace(/,\s*$/, "");
  }

  const updated = filtered.join(newline);
  try {
    JSON.parse(updated);
  } catch (error) {
    throw new Error("Refusing Next output cleanup because tsconfig would not remain valid JSON", {
      cause: error,
    });
  }
  if (removedCount > 0) await writeFile(configPath, updated);
  await rm(resolvedOutput, { recursive: true, force: false });
  return { removedReferences: removedCount };
}

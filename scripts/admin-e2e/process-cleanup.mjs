import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function isWindowsProcessRunning(pid) {
  const { stdout } = await exec("tasklist.exe", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], {
    windowsHide: true,
  });
  return stdout.split(/\r?\n/).some((line) => {
    const match = line.match(/^"[^"]+","(\d+)"(?:,|$)/);
    return match?.[1] === String(pid);
  });
}

export async function stopChildProcess(child, options = {}) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;

  const platform = options.platform ?? process.platform;
  const terminate =
    options.terminate ??
    (platform === "win32"
      ? () =>
          exec("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
            windowsHide: true,
          })
      : () => child.kill("SIGTERM"));
  const isRunning = options.isRunning ?? isWindowsProcessRunning;
  let resolveExit;
  const ended = new Promise((resolve) => {
    resolveExit = resolve;
  });
  const handleExit = (...args) => resolveExit(args);
  child.once("exit", handleExit);

  try {
    if (platform === "win32") {
      try {
        await terminate(child);
      } catch (terminationError) {
        let running;
        try {
          running = await isRunning(child.pid);
        } catch (probeError) {
          throw new AggregateError(
            [terminationError, probeError],
            "Windows process termination and status verification both failed"
          );
        }
        if (running) throw terminationError;
      }
    } else {
      await terminate(child);
    }

    if (child.exitCode === null && child.signalCode === null) await ended;
  } catch (error) {
    child.removeListener("exit", handleExit);
    throw error;
  }
  child.removeListener("exit", handleExit);
}

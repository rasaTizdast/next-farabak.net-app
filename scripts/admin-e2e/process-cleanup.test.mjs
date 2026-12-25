import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { stopChildProcess } from "./process-cleanup.mjs";

function createChild() {
  const child = new EventEmitter();
  child.pid = 4217;
  child.exitCode = null;
  child.signalCode = null;
  child.kill = () => true;
  return child;
}

test("accepts a taskkill error when the owned process has exited", async () => {
  const child = createChild();
  let processProbeCount = 0;

  await stopChildProcess(child, {
    platform: "win32",
    terminate: async () => {
      queueMicrotask(() => {
        child.exitCode = 1;
        child.emit("exit", 1, null);
      });
      throw new Error("taskkill reported a descendant error");
    },
    isRunning: async (pid) => {
      assert.equal(pid, child.pid);
      processProbeCount += 1;
      return false;
    },
  });

  assert.equal(processProbeCount, 1);
  assert.equal(child.exitCode, 1);
});

test("does not treat a failed termination as success while the process still runs", async () => {
  const child = createChild();
  const terminationError = new Error("taskkill failed");

  await assert.rejects(
    stopChildProcess(child, {
      platform: "win32",
      terminate: async () => {
        throw terminationError;
      },
      isRunning: async (pid) => {
        assert.equal(pid, child.pid);
        return true;
      },
    }),
    terminationError
  );
  assert.equal(child.listenerCount("exit"), 0);
});

test("does not retry termination for an already-exited child", async () => {
  const child = createChild();
  child.exitCode = 0;
  const terminate = async () => {
    throw new Error("should not run");
  };

  await stopChildProcess(child, { platform: "win32", terminate });
  assert.equal(child.listenerCount("exit"), 0);
});

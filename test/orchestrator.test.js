import assert from "node:assert/strict";
import test from "node:test";
import { OrchestrationError, Orchestrator } from "../src/orchestrator.js";

test("runs tasks in dependency order and shares results", async () => {
  const order = [];
  const orchestrator = new Orchestrator();

  orchestrator
    .task({
      id: "a",
      run() {
        order.push("a");
        return 1;
      }
    })
    .task({
      id: "b",
      dependsOn: ["a"],
      run({ results }) {
        order.push("b");
        return results.get("a") + 1;
      }
    });

  const results = await orchestrator.run();

  assert.deepEqual(order, ["a", "b"]);
  assert.equal(results.get("b"), 2);
});

test("retries failed tasks", async () => {
  let attempts = 0;
  const orchestrator = new Orchestrator({ defaultRetries: 1 });

  orchestrator.task({
    id: "flaky",
    run() {
      attempts += 1;

      if (attempts === 1) {
        throw new Error("temporary");
      }

      return "ok";
    }
  });

  const results = await orchestrator.run();

  assert.equal(results.get("flaky"), "ok");
  assert.equal(attempts, 2);
});

test("rejects circular dependencies", async () => {
  const orchestrator = new Orchestrator();

  orchestrator
    .task({ id: "a", dependsOn: ["b"], run: () => "a" })
    .task({ id: "b", dependsOn: ["a"], run: () => "b" });

  await assert.rejects(() => orchestrator.run(), {
    name: "OrchestrationError",
    taskId: "a"
  });
});

test("times out tasks", async () => {
  const orchestrator = new Orchestrator({ defaultTimeoutMs: 10 });

  orchestrator.task({
    id: "slow",
    run() {
      return new Promise((resolve) => {
        setTimeout(() => resolve("late"), 50);
      });
    }
  });

  await assert.rejects(() => orchestrator.run(), OrchestrationError);
});

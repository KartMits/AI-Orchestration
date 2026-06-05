import { Orchestrator } from "./orchestrator.js";

const orchestrator = new Orchestrator({
  defaultTimeoutMs: 10_000,
  defaultRetries: 1
});

orchestrator.on("task:start", ({ taskId, attempt }) => {
  console.log(`[start] ${taskId} attempt=${attempt + 1}`);
});

orchestrator.on("task:success", ({ taskId }) => {
  console.log(`[done]  ${taskId}`);
});

orchestrator.task({
  id: "load-user",
  async run({ input }) {
    return {
      id: input.userId,
      tier: "pro"
    };
  }
});

orchestrator.task({
  id: "load-orders",
  dependsOn: ["load-user"],
  async run({ results }) {
    const user = results.get("load-user");

    return [
      { id: "ord_001", userId: user.id, total: 42.5 },
      { id: "ord_002", userId: user.id, total: 19.99 }
    ];
  }
});

orchestrator.task({
  id: "summarize",
  dependsOn: ["load-user", "load-orders"],
  async run({ results }) {
    const user = results.get("load-user");
    const orders = results.get("load-orders");
    const totalSpend = orders.reduce((sum, order) => sum + order.total, 0).toFixed(2);

    return {
      userId: user.id,
      tier: user.tier,
      orderCount: orders.length,
      totalSpend: Number(totalSpend)
    };
  }
});

const results = await orchestrator.run({ userId: "usr_123" });

console.log("\nFinal result:");
console.log(JSON.stringify(Object.fromEntries(results), null, 2));

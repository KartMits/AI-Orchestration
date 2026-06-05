const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RETRIES = 0;

export class OrchestrationError extends Error {
  constructor(message, { cause, taskId } = {}) {
    super(message, { cause });
    this.name = "OrchestrationError";
    this.taskId = taskId;
  }
}

export class Orchestrator {
  #tasks = new Map();
  #listeners = new Map();

  /**
   * @param {object} [options]
   * @param {number} [options.defaultTimeoutMs]
   * @param {number} [options.defaultRetries]
   */
  constructor(options = {}) {
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.defaultRetries = options.defaultRetries ?? DEFAULT_RETRIES;
  }

  /**
   * Register a task.
   *
   * @param {object} task
   * @param {string} task.id
   * @param {string[]} [task.dependsOn]
   * @param {number} [task.timeoutMs]
   * @param {number} [task.retries]
   * @param {(context: { input: unknown, results: Map<string, unknown>, signal: AbortSignal }) => Promise<unknown> | unknown} task.run
   */
  task(task) {
    validateTask(task);

    if (this.#tasks.has(task.id)) {
      throw new OrchestrationError(`Task "${task.id}" is already registered.`, { taskId: task.id });
    }

    this.#tasks.set(task.id, {
      dependsOn: [],
      timeoutMs: this.defaultTimeoutMs,
      retries: this.defaultRetries,
      ...task
    });

    return this;
  }

  on(eventName, listener) {
    const listeners = this.#listeners.get(eventName) ?? new Set();
    listeners.add(listener);
    this.#listeners.set(eventName, listeners);

    return () => listeners.delete(listener);
  }

  async run(input = undefined) {
    const orderedTasks = this.#resolveExecutionOrder();
    const results = new Map();

    for (const task of orderedTasks) {
      const value = await this.#runTask(task, input, results);
      results.set(task.id, value);
    }

    return results;
  }

  #resolveExecutionOrder() {
    const visited = new Set();
    const visiting = new Set();
    const ordered = [];

    const visit = (taskId) => {
      const task = this.#tasks.get(taskId);

      if (!task) {
        throw new OrchestrationError(`Task "${taskId}" is referenced but not registered.`, { taskId });
      }

      if (visited.has(taskId)) {
        return;
      }

      if (visiting.has(taskId)) {
        throw new OrchestrationError(`Circular dependency detected at task "${taskId}".`, { taskId });
      }

      visiting.add(taskId);

      for (const dependencyId of task.dependsOn) {
        visit(dependencyId);
      }

      visiting.delete(taskId);
      visited.add(taskId);
      ordered.push(task);
    };

    for (const taskId of this.#tasks.keys()) {
      visit(taskId);
    }

    return ordered;
  }

  async #runTask(task, input, results) {
    let attempt = 0;

    while (attempt <= task.retries) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), task.timeoutMs);

      try {
        this.#emit("task:start", { taskId: task.id, attempt });

        const value = await withTimeout(
          task.run({
            input,
            results,
            signal: controller.signal
          }),
          task.timeoutMs,
          controller,
          task.id
        );

        this.#emit("task:success", { taskId: task.id, attempt, value });
        return value;
      } catch (error) {
        this.#emit("task:failure", { taskId: task.id, attempt, error });

        if (attempt >= task.retries) {
          throw new OrchestrationError(`Task "${task.id}" failed after ${attempt + 1} attempt(s).`, {
            cause: error,
            taskId: task.id
          });
        }

        attempt += 1;
      } finally {
        clearTimeout(timeout);
      }
    }

    throw new OrchestrationError(`Task "${task.id}" ended unexpectedly.`, { taskId: task.id });
  }

  #emit(eventName, payload) {
    for (const listener of this.#listeners.get(eventName) ?? []) {
      listener(payload);
    }
  }
}

async function withTimeout(valueOrPromise, timeoutMs, controller, taskId) {
  let timeout;

  const timeoutPromise = new Promise((_, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new OrchestrationError(`Task "${taskId}" timed out after ${timeoutMs}ms.`, { taskId }));
    }, timeoutMs);
  });

  try {
    return await Promise.race([Promise.resolve(valueOrPromise), timeoutPromise]);
  } finally {
    clearTimeout(timeout);
  }
}

function validateTask(task) {
  if (!task || typeof task !== "object") {
    throw new OrchestrationError("Task must be an object.");
  }

  if (!task.id || typeof task.id !== "string") {
    throw new OrchestrationError("Task must have a string id.");
  }

  if (task.dependsOn !== undefined && !Array.isArray(task.dependsOn)) {
    throw new OrchestrationError(`Task "${task.id}" dependsOn must be an array.`, { taskId: task.id });
  }

  if (typeof task.run !== "function") {
    throw new OrchestrationError(`Task "${task.id}" must provide a run function.`, { taskId: task.id });
  }
}

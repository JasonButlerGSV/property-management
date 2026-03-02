import { extractList, getAgentTasks } from "../services/api";
import { normalizeAgentTask, sortTasksByPriority } from "./taskUtils";

export const ACTIONABLE_STATUSES = ["pending", "awaiting_input", "approved", "executing"];

export const loadActionableTasks = async (options = {}) => {
  const pageSize = Number.isFinite(Number(options?.pageSize)) ? Number(options.pageSize) : 100;
  const settled = await Promise.allSettled(
    ACTIONABLE_STATUSES.map((status) =>
      getAgentTasks({
        status,
        page_size: pageSize,
      })
    )
  );

  const dedupe = new Map();
  let successfulCalls = 0;
  settled.forEach((result) => {
    if (result.status !== "fulfilled") return;
    successfulCalls += 1;
    const payload = extractList(result.value);
    if (!Array.isArray(payload)) return;
    payload.forEach((task) => {
      const normalizedTask = normalizeAgentTask(task, { includeTerminal: false });
      if (!normalizedTask) return;
      if (!dedupe.has(normalizedTask.id)) dedupe.set(normalizedTask.id, normalizedTask);
    });
  });

  if (!successfulCalls) {
    throw new Error("All actionable task requests failed.");
  }

  return sortTasksByPriority(Array.from(dedupe.values()));
};

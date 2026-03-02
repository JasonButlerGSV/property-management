import {
  canApproveTask,
  canDismissTask,
  canExecuteTask,
  matchesTriageFilter,
  normalizeAgentTask,
  normalizeTaskStatus,
  sortTasksForTriage,
} from "./taskUtils";

describe("taskUtils", () => {
  test("normalizes running status to executing", () => {
    expect(normalizeTaskStatus("running")).toBe("executing");
    expect(normalizeTaskStatus("needs_input")).toBe("awaiting_input");
  });

  test("normalizes task channel and actionability", () => {
    const task = normalizeAgentTask({
      id: 101,
      status: "pending",
      priority: "urgent",
      title: "Collect overdue rent",
      description: "Contact tenant and post notice",
      proposed_action: { label: "Send Notice", channel: "COL" },
    });

    expect(task).not.toBeNull();
    expect(task.channel_code).toBe("collections");
    expect(task.isActionable).toBe(true);
  });

  test("enforces approve/execute/dismiss eligibility", () => {
    const pending = normalizeAgentTask({ id: 1, status: "pending", title: "A" });
    const approved = normalizeAgentTask({ id: 2, status: "approved", title: "B" });
    const completed = normalizeAgentTask({ id: 3, status: "completed", title: "C" });

    expect(canApproveTask(pending)).toBe(true);
    expect(canApproveTask(approved)).toBe(false);

    expect(canExecuteTask(pending)).toBe(true);
    expect(canExecuteTask(approved)).toBe(true);
    expect(canExecuteTask(completed)).toBe(false);

    expect(canDismissTask(pending)).toBe(true);
    expect(canDismissTask(completed)).toBe(false);
  });

  test("sorts actionable tasks ahead of terminal tasks", () => {
    const pending = normalizeAgentTask({
      id: 11,
      status: "pending",
      priority: "high",
      title: "Pending item",
      created_at: "2026-02-01T00:00:00Z",
    });
    const completed = normalizeAgentTask({
      id: 12,
      status: "completed",
      priority: "urgent",
      title: "Completed item",
      created_at: "2026-02-02T00:00:00Z",
    });
    const sorted = sortTasksForTriage([completed, pending]);
    expect(sorted[0].id).toBe("11");
    expect(sorted[1].id).toBe("12");
  });

  test("matches triage filters", () => {
    const running = normalizeAgentTask({ id: 21, status: "executing", title: "Running item" });
    const terminal = normalizeAgentTask({ id: 22, status: "failed", title: "Failed item" });
    expect(matchesTriageFilter(running, "running")).toBe(true);
    expect(matchesTriageFilter(running, "terminal")).toBe(false);
    expect(matchesTriageFilter(terminal, "terminal")).toBe(true);
  });
});


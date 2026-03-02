const AGENT_CHANNEL_ALIASES = {
  marketing: "marketing",
  mkt: "marketing",
  sales: "leasing",
  sal: "leasing",
  operations: "maintenance",
  ops: "maintenance",
  maintenance: "maintenance",
  mnt: "maintenance",
  finance: "bookkeeping",
  fin: "bookkeeping",
  collections: "collections",
  collection: "collections",
  col: "collections",
  leasing: "leasing",
  lease: "leasing",
  lea: "leasing",
  bookkeeping: "bookkeeping",
  accounting: "bookkeeping",
  account: "bookkeeping",
  acc: "bookkeeping",
  hr: "compliance",
  human_resources: "compliance",
  compliance: "compliance",
  cmp: "compliance",
  itsm: "itsm",
  it: "itsm",
  custom: "custom",
};

export const PRIORITY_META = {
  urgent: { order: 0 },
  high: { order: 1 },
  medium: { order: 2 },
  low: { order: 3 },
};

export const ACTIONABLE_STATUSES = new Set(["pending", "awaiting_input", "approved", "executing"]);
export const TERMINAL_TASK_STATUSES = new Set(["completed", "dismissed", "failed", "auto_resolved"]);
export const ACTIVE_TASK_STATUSES = new Set([...ACTIONABLE_STATUSES, "running"]);

export const normalizeTaskStatus = (raw) => {
  const status = `${raw || ""}`.trim().toLowerCase();
  if (!status) return "pending";
  if (status === "needs_input") return "awaiting_input";
  if (status === "running") return "executing";
  return status;
};

export const statusToUi = (statusRaw) => {
  const normalized = normalizeTaskStatus(statusRaw);
  return normalized === "executing" ? "running" : normalized;
};

export const normalizePriority = (raw) => {
  const value = `${raw || "medium"}`.trim().toLowerCase();
  return PRIORITY_META[value] ? value : "medium";
};

export const normalizeDashboardChannelCode = (code) => {
  const normalized = `${code || ""}`.trim().toLowerCase();
  return AGENT_CHANNEL_ALIASES[normalized] || normalized || "custom";
};

export const parseTaskText = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return `${value}`.trim();
  if (typeof value === "number") return `${value}`;
  if (Array.isArray(value)) {
    return value.map((entry) => parseTaskText(entry)).filter(Boolean).join(" ");
  }
  if (typeof value === "object") {
    return parseTaskText(value.summary || value.message || value.text || "");
  }
  return "";
};

const inferTaskChannelFromText = (task) => {
  const text = `${task?.title || ""} ${task?.description || ""} ${task?.input_prompt || ""} ${task?.result?.summary || ""} ${task?.result?.message || ""}`.toLowerCase();
  if (!text) return "custom";
  if (/\b(compliance|compliant|audit|license|certificate)\b/.test(text)) return "compliance";
  if (/\b(human\s*resources|hr)\b/.test(text)) return "hr";
  if (/\b(collections?|collection|invoice|overdue|late|payment)\b/.test(text)) return "collections";
  if (/\b(leasing|lease|tenant|renewal|rent|eviction|move|vacancy)\b/.test(text)) return "leasing";
  if (/\b(maintenance|repair|work\s*order|dispatch|vendor|plumbing|hvac|issue)\b/.test(text)) return "maintenance";
  if (/\b(marketing|campaign|ads?|promotion|lead)\b/.test(text)) return "marketing";
  if (/\b(bookkeeping|accounting|financial|ledger|balance|expense|invoice)\b/.test(text)) return "bookkeeping";
  if (/\b(operations|ops|operational|scheduling|workflow)\b/.test(text)) return "operations";
  if (/\b(itsm|it\s*support|it)\b/.test(text)) return "itsm";
  return "custom";
};

const resolveCanonicalTaskChannel = (task) => {
  const candidates = [
    task?.channel_key,
    task?.task_channel_value,
    task?.task_channel_code,
    task?.channel,
    task?.channel_code,
    task?.channel_value,
    task?.task_channel,
    task?.task_icon_key,
    task?.skill_type,
    task?.skill?.skill_type,
  ].filter(Boolean);
  const detected = candidates.find((value) => normalizeDashboardChannelCode(value) !== "custom") || "";
  const normalized = normalizeDashboardChannelCode(detected);
  if (normalized === "custom") {
    return inferTaskChannelFromText(task);
  }
  return normalized;
};

const isTaskFromAi = (task) => {
  const source = `${task?.source || ""}`.toLowerCase();
  const metadata = task?.metadata;
  return (
    source === "ai" ||
    source === "gpt" ||
    source === "llm" ||
    (metadata && typeof metadata === "object" && (metadata.ai_generated || metadata.generated_by || metadata?.source === "ai"))
  );
};

const pickRecommendedAction = (task) => {
  if (Array.isArray(task?.suggested_actions) && task.suggested_actions.length > 0) {
    const firstAction = task.suggested_actions[0];
    const firstText = parseTaskText(firstAction?.description || firstAction?.label || firstAction?.text);
    if (firstText) return firstText;
  }
  return (
    parseTaskText(task?.proposed_action?.description) ||
    parseTaskText(task?.proposed_action?.summary) ||
    parseTaskText(task?.result?.summary) ||
    parseTaskText(task?.result?.message) ||
    parseTaskText(task?.description) ||
    ""
  );
};

const pickTaskActionLabel = (payload, fallback = "Execute") => {
  if (Array.isArray(payload) && payload.length > 0) return pickTaskActionLabel(payload[0], fallback);
  if (typeof payload === "string") return parseTaskText(payload) || fallback;
  if (!payload || typeof payload !== "object") return fallback;
  return parseTaskText(payload.label || payload.action_label || payload.title || payload.name || fallback) || fallback;
};

export const canApproveTask = (task) => {
  const status = normalizeTaskStatus(task?.statusRaw || task?.status);
  return status === "pending" || status === "awaiting_input";
};

export const canExecuteTask = (task) => {
  const status = normalizeTaskStatus(task?.statusRaw || task?.status);
  return status === "pending" || status === "awaiting_input" || status === "approved";
};

export const canDismissTask = (task) => {
  const status = normalizeTaskStatus(task?.statusRaw || task?.status);
  return ACTIONABLE_STATUSES.has(status);
};

export const isActionableTask = (task) => canApproveTask(task) || canExecuteTask(task) || canDismissTask(task);

export const normalizeAgentTask = (task, options = {}) => {
  if (!task || typeof task !== "object") return null;
  const statusRaw = normalizeTaskStatus(task.status);
  const includeTerminal = options.includeTerminal !== false;
  if (!includeTerminal && !ACTIONABLE_STATUSES.has(statusRaw)) return null;

  const parsedAgentProfileId = Number.parseInt(task?.agent_profile_id, 10);

  const normalizedTask = {
    id: `${task.id}`,
    statusRaw,
    statusUi: statusToUi(statusRaw),
    status: statusRaw,
    priority: normalizePriority(task.priority),
    channel: resolveCanonicalTaskChannel(task),
    channel_key: resolveCanonicalTaskChannel(task),
    channel_code: resolveCanonicalTaskChannel(task),
    title: parseTaskText(task.title) || "Untitled task",
    summary: parseTaskText(task.description || task.input_prompt),
    subtitle: parseTaskText(task.description || task.input_prompt),
    context: parseTaskText(task.result?.summary || task.result?.message || task.result) || parseTaskText(task.description || task.input_prompt),
    recommended_action: pickRecommendedAction(task),
    action_label: pickTaskActionLabel(task?.proposed_action, "Execute"),
    createdAt: task.created_at || task.createdAt || null,
    created_at: task.created_at || task.createdAt || null,
    agentProfileId:
      task?.agent_profile_id === null || task?.agent_profile_id === undefined || Number.isNaN(parsedAgentProfileId)
        ? null
        : parsedAgentProfileId,
    agentProfileName: parseTaskText(task?.agent_profile_name || task?.agent_profile?.name),
    suggestedActions: Array.isArray(task.suggested_actions) ? task.suggested_actions : [],
    ai_generated: isTaskFromAi(task),
    _raw: task,
  };

  return {
    ...normalizedTask,
    isActionable: isActionableTask(normalizedTask),
  };
};

export const sortTasksByPriority = (tasks) =>
  [...(Array.isArray(tasks) ? tasks : [])].sort(
    (left, right) => (PRIORITY_META[left?.priority]?.order ?? 99) - (PRIORITY_META[right?.priority]?.order ?? 99)
  );

export const sortTasksForTriage = (tasks) =>
  [...(Array.isArray(tasks) ? tasks : [])].sort((left, right) => {
    const leftActionable = isActionableTask(left) ? 0 : 1;
    const rightActionable = isActionableTask(right) ? 0 : 1;
    if (leftActionable !== rightActionable) return leftActionable - rightActionable;

    const leftPriority = PRIORITY_META[left?.priority]?.order ?? 99;
    const rightPriority = PRIORITY_META[right?.priority]?.order ?? 99;
    if (leftPriority !== rightPriority) return leftPriority - rightPriority;

    const leftTime = new Date(left?.createdAt || left?.created_at || 0).getTime();
    const rightTime = new Date(right?.createdAt || right?.created_at || 0).getTime();
    return rightTime - leftTime;
  });

export const matchesTriageFilter = (task, filterKey) => {
  const status = normalizeTaskStatus(task?.statusRaw || task?.status);
  if (filterKey === "all") return true;
  if (filterKey === "actionable") return ACTIONABLE_STATUSES.has(status);
  if (filterKey === "needs_input") return status === "awaiting_input";
  if (filterKey === "running") return status === "executing";
  if (filterKey === "terminal") return TERMINAL_TASK_STATUSES.has(status);
  return true;
};

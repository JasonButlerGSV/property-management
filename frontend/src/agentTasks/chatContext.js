const CONTEXT_MARKER = "[[ONYX_CONTEXT]]";
const CONTEXT_KEYS = [
  "application_id",
  "screening_id",
  "tenant_id",
  "lease_id",
  "task_id",
  "entity_id",
  "related_object_id",
];

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const toPositiveInt = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number.parseInt(`${value}`.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
};

const pickEntityInfo = (context) => {
  const normalized = { ...context };
  if (!normalized.entity_type || !normalized.entity_id) {
    if (normalized.screening_id) {
      normalized.entity_type = "screening";
      normalized.entity_id = normalized.screening_id;
    } else if (normalized.application_id) {
      normalized.entity_type = "application";
      normalized.entity_id = normalized.application_id;
    } else if (normalized.lease_id) {
      normalized.entity_type = "lease";
      normalized.entity_id = normalized.lease_id;
    } else if (normalized.tenant_id) {
      normalized.entity_type = "tenant";
      normalized.entity_id = normalized.tenant_id;
    }
  }
  return normalized;
};

export const normalizeChatContext = (rawContext) => {
  if (!isObject(rawContext)) return {};

  const next = {};
  CONTEXT_KEYS.forEach((key) => {
    const parsed = toPositiveInt(rawContext[key]);
    if (parsed) next[key] = parsed;
  });

  const relatedType = `${rawContext.related_object_type || ""}`.trim().toLowerCase();
  if (relatedType) next.related_object_type = relatedType;

  const entityType = `${rawContext.entity_type || ""}`.trim().toLowerCase();
  if (entityType) next.entity_type = entityType;

  const applicantName = `${rawContext.applicant_name || ""}`.trim();
  if (applicantName) next.applicant_name = applicantName;

  return pickEntityInfo(next);
};

const mergeContext = (base, incoming) => ({ ...base, ...normalizeChatContext(incoming) });

const extractContextFromObject = (value) => {
  if (!isObject(value)) return {};
  let merged = normalizeChatContext(value);

  if (Array.isArray(value.results) && value.results.length === 1 && isObject(value.results[0])) {
    merged = mergeContext(merged, value.results[0]);
  }
  if (Array.isArray(value.matches) && value.matches.length === 1 && isObject(value.matches[0])) {
    merged = mergeContext(merged, value.matches[0]);
  }
  if (isObject(value.result)) {
    merged = mergeContext(merged, value.result);
  }
  if (isObject(value.data)) {
    merged = mergeContext(merged, value.data);
  }

  return merged;
};

export const extractAssistantContext = (payload) => {
  if (!isObject(payload)) return {};
  let context = {};
  context = mergeContext(context, extractContextFromObject(payload));

  const toolResults = Array.isArray(payload.tool_results) ? payload.tool_results : [];
  toolResults.forEach((toolResult) => {
    context = mergeContext(context, extractContextFromObject(toolResult));
  });

  return pickEntityInfo(context);
};

const stringifyContext = (context) => {
  const normalized = normalizeChatContext(context);
  if (!Object.keys(normalized).length) return "";
  return JSON.stringify(normalized);
};

export const buildAssistantHistoryContent = (text, context) => {
  const base = `${text || ""}`.trim();
  const serialized = stringifyContext(context);
  if (!serialized) return base;
  if (!base) return `${CONTEXT_MARKER}${serialized}`;
  return `${base}\n\n${CONTEXT_MARKER}${serialized}`;
};

const contextFromSerializedContent = (content) => {
  const text = `${content || ""}`;
  const markerIndex = text.lastIndexOf(CONTEXT_MARKER);
  if (markerIndex < 0) return {};
  const raw = text.slice(markerIndex + CONTEXT_MARKER.length).trim();
  if (!raw) return {};
  try {
    return normalizeChatContext(JSON.parse(raw));
  } catch {
    return {};
  }
};

const toContentText = (entry) => {
  if (!entry) return "";
  if (entry.text !== undefined && entry.text !== null) return `${entry.text}`;
  if (entry.content !== undefined && entry.content !== null) return `${entry.content}`;
  if (entry.message !== undefined && entry.message !== null) return `${entry.message}`;
  return "";
};

export const historyEntryToChatMessage = (entry) => {
  if (!isObject(entry)) return null;
  const role = `${entry.role || ""}`.trim().toLowerCase();
  if (!["user", "assistant", "system"].includes(role)) return null;

  const rawText = toContentText(entry).trim();
  if (!rawText && role !== "assistant") return null;

  if (role === "assistant") {
    const serialized = buildAssistantHistoryContent(rawText, entry.context);
    if (!serialized.trim()) return null;
    return { role, content: serialized };
  }

  return { role, content: rawText };
};

export const buildRequestContextFromHistory = (history, extraContext = null) => {
  const entries = Array.isArray(history) ? history : [];
  let merged = {};

  entries.forEach((entry) => {
    if (!isObject(entry)) return;
    merged = mergeContext(merged, entry.context);
    merged = mergeContext(merged, contextFromSerializedContent(entry.content || entry.text || entry.message));
  });

  merged = mergeContext(merged, extraContext);
  merged = pickEntityInfo(merged);
  return Object.keys(merged).length ? merged : undefined;
};


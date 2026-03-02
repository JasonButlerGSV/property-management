
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import OnyxStone from "../components/OnyxStone";
import {
  agentChat,
  approveAgentTask,
  batchAgentTaskAction,
  dismissAgentTask,
  executeAgentTask,
  extractList,
  getAgentTasks,
} from "../services/api";
import {
  canApproveTask,
  canDismissTask,
  canExecuteTask,
  normalizeAgentTask,
  sortTasksForTriage,
} from "../agentTasks/taskUtils";
import {
  buildRequestContextFromHistory,
  extractAssistantContext,
  historyEntryToChatMessage,
  normalizeChatContext,
} from "../agentTasks/chatContext";
import "./TriageMode.css";

const CHANNEL_ORDER = ["collections", "leasing", "maintenance", "compliance", "marketing", "bookkeeping"];
const CHANNEL_LABELS = {
  collections: "Collections",
  leasing: "Leasing",
  maintenance: "Maintenance",
  compliance: "Compliance",
  marketing: "Marketing",
  bookkeeping: "Bookkeeping",
};
const STATUS_FILTERS = [
  { key: "actionable", label: "Actionable" },
  { key: "needs_input", label: "Needs Input" },
  { key: "in_progress", label: "In Progress" },
  { key: "all", label: "All" },
];
const SORT_OPTIONS = [
  { key: "priority", label: "Priority" },
  { key: "recent", label: "Recent" },
];
const PRIORITY_FILTERS = [
  { key: "all", label: "All Priorities" },
  { key: "urgent", label: "Urgent" },
  { key: "high", label: "High" },
  { key: "medium", label: "Medium" },
  { key: "low", label: "Low" },
];
const ACTIVE_FETCH_STATUSES = ["pending", "awaiting_input", "approved", "executing"];
const PRIORITY_ORDER = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};
const PRIORITY_CLASS = {
  urgent: "priority-urgent",
  high: "priority-high",
  medium: "priority-medium",
  low: "priority-low",
};
const POLL_MS = 30000;

const isInteractiveElement = (target) => {
  if (!target || !(target instanceof Element)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName ? target.tagName.toLowerCase() : "";
  return tag === "input" || tag === "textarea" || tag === "select";
};

const parseIds = (ids) =>
  Array.from(new Set((Array.isArray(ids) ? ids : []).map((id) => `${id}`.trim()).filter(Boolean)));

const summarizeBatchResult = (payload) => {
  const normalized = payload || {};
  const requestedCount = Number(normalized.requested_count || 0);
  const processedCount = Number(normalized.processed_count || 0);
  const skippedCount = Array.isArray(normalized.skipped) ? normalized.skipped.length : 0;
  const errorCount = Array.isArray(normalized.errors) ? normalized.errors.length : 0;
  return { requestedCount, processedCount, skippedCount, errorCount };
};

const normalizeChannel = (value) => `${value || "custom"}`.trim().toLowerCase() || "custom";
const normalizeStatus = (value) => `${value || ""}`.trim().toLowerCase();

const taskChatContext = (task) => {
  if (!task || typeof task !== "object") return {};
  const raw = task._raw && typeof task._raw === "object" ? task._raw : {};
  const proposedAction = raw.proposed_action && typeof raw.proposed_action === "object" ? raw.proposed_action : {};
  return normalizeChatContext({
    task_id: task.id,
    related_object_type: raw.related_object_type,
    related_object_id: raw.related_object_id,
    entity_type: raw.entity_type || raw.related_object_type,
    entity_id: raw.entity_id || raw.related_object_id,
    tenant_id: raw.tenant_id || proposedAction.tenant_id,
    lease_id: raw.lease_id || proposedAction.lease_id,
    application_id: raw.application_id || proposedAction.application_id,
    screening_id: raw.screening_id || proposedAction.screening_id,
  });
};

const matchesStatusFilter = (task, filter) => {
  if (filter === "all") return true;
  const status = normalizeStatus(task?.statusRaw || task?.status);
  if (filter === "actionable") return status === "pending" || status === "awaiting_input" || status === "approved" || status === "executing";
  if (filter === "needs_input") return status === "awaiting_input";
  if (filter === "in_progress") return status === "executing" || status === "approved";
  return true;
};

const getTaskTimestamp = (task) => {
  const value = task?.createdAt || task?.created_at || 0;
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
};

const formatTaskAge = (value) => {
  if (!value) return "";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "";
  const diffMs = Date.now() - time;
  if (diffMs < 0) return "now";
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 6) return `${weeks}w`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.floor(days / 365)}y`;
};

export default function TriageMode() {
  const [tasks, setTasks] = useState([]);
  const [focusedTaskId, setFocusedTaskId] = useState(null);
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [channelFilter, setChannelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("actionable");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sortMode, setSortMode] = useState("priority");
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [actionInFlight, setActionInFlight] = useState("");
  const [flashMessage, setFlashMessage] = useState(null);
  const [animatingOutIds, setAnimatingOutIds] = useState(() => new Set());
  const [chatMessages, setChatMessages] = useState([
    {
      role: "assistant",
      text: "I'm ready to help you work through your task queue. Select a task or ask me anything.",
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [showShortcutPulse, setShowShortcutPulse] = useState(false);
  const chatInputRef = useRef(null);
  const chatScrollRef = useRef(null);

  const loadTasks = useCallback(async () => {
    setIsLoading(true);
    setFetchError("");
    try {
      const requests = [
        ...ACTIVE_FETCH_STATUSES.map((status) => getAgentTasks({ status, page_size: 100 })),
        getAgentTasks({ page_size: 100 }),
      ];
      const settled = await Promise.allSettled(requests);
      const dedupe = new Map();
      let successfulCalls = 0;

      settled.forEach((result) => {
        if (result.status !== "fulfilled") return;
        successfulCalls += 1;
        const payload = extractList(result.value);
        if (!Array.isArray(payload)) return;
        payload.forEach((task) => {
          const normalizedTask = normalizeAgentTask(task, { includeTerminal: true });
          if (!normalizedTask) return;
          if (!dedupe.has(normalizedTask.id)) {
            dedupe.set(normalizedTask.id, normalizedTask);
          }
        });
      });

      if (successfulCalls === 0) {
        throw new Error("All task requests failed.");
      }

      const normalized = sortTasksForTriage(Array.from(dedupe.values()));
      setTasks(normalized);

      setFocusedTaskId((current) => {
        if (current && normalized.some((task) => task.id === current)) return current;
        return normalized.length ? normalized[0].id : null;
      });
      setExpandedTaskId((current) => {
        if (current && normalized.some((task) => task.id === current)) return current;
        return null;
      });
      setSelectedIds((current) => {
        const next = new Set();
        current.forEach((id) => {
          if (normalized.some((task) => task.id === id)) next.add(id);
        });
        return next;
      });
    } catch (error) {
      console.error("Failed to load triage tasks", error);
      setFetchError("Unable to load agent tasks right now.");
      setTasks([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
    const interval = setInterval(() => {
      void loadTasks();
    }, POLL_MS);
    return () => clearInterval(interval);
  }, [loadTasks]);

  useEffect(() => {
    if (!flashMessage) return undefined;
    const timer = setTimeout(() => setFlashMessage(null), 2000);
    return () => clearTimeout(timer);
  }, [flashMessage]);

  useEffect(() => {
    if (!showShortcutPulse) return undefined;
    const timer = setTimeout(() => setShowShortcutPulse(false), 1400);
    return () => clearTimeout(timer);
  }, [showShortcutPulse]);

  useEffect(() => {
    if (!chatScrollRef.current) return;
    chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [chatMessages, chatSending]);

  const channelCounts = useMemo(() => {
    const counts = {};
    tasks.forEach((task) => {
      const key = normalizeChannel(task.channel_code || task.channel);
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [tasks]);

  const channelOptions = useMemo(() => {
    const all = [{ key: "all", label: "All channels", count: tasks.length }];
    const known = CHANNEL_ORDER.map((key) => ({
      key,
      label: CHANNEL_LABELS[key] || key,
      count: channelCounts[key] || 0,
    }));
    const extras = Object.keys(channelCounts)
      .filter((key) => !CHANNEL_ORDER.includes(key))
      .sort((a, b) => a.localeCompare(b))
      .map((key) => ({
        key,
        label: key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()),
        count: channelCounts[key] || 0,
      }));
    return [...all, ...known, ...extras];
  }, [channelCounts, tasks.length]);

  useEffect(() => {
    if (channelOptions.some((entry) => entry.key === channelFilter)) return;
    setChannelFilter("all");
  }, [channelFilter, channelOptions]);

  const visibleTasks = useMemo(() => {
    const filtered = tasks.filter((task) => {
      const taskChannel = normalizeChannel(task.channel_code || task.channel);
      const channelMatch = channelFilter === "all" || taskChannel === channelFilter;
      const statusMatch = matchesStatusFilter(task, statusFilter);
      const taskPriority = `${task?.priority || ""}`.trim().toLowerCase();
      const priorityMatch = priorityFilter === "all" || taskPriority === priorityFilter;
      return channelMatch && statusMatch && priorityMatch;
    });

    const sorted = [...filtered];
    if (sortMode === "recent") {
      sorted.sort((left, right) => getTaskTimestamp(right) - getTaskTimestamp(left));
      return sorted;
    }

    sorted.sort((left, right) => {
      const leftPriority = PRIORITY_ORDER[left?.priority] ?? 99;
      const rightPriority = PRIORITY_ORDER[right?.priority] ?? 99;
      if (leftPriority !== rightPriority) return leftPriority - rightPriority;
      return getTaskTimestamp(right) - getTaskTimestamp(left);
    });
    return sorted;
  }, [channelFilter, priorityFilter, sortMode, statusFilter, tasks]);

  const focusedTask = useMemo(() => visibleTasks.find((task) => task.id === focusedTaskId) || null, [focusedTaskId, visibleTasks]);
  const expandedTask = useMemo(() => visibleTasks.find((task) => task.id === expandedTaskId) || null, [expandedTaskId, visibleTasks]);

  useEffect(() => {
    if (focusedTaskId && visibleTasks.some((task) => task.id === focusedTaskId)) return;
    setFocusedTaskId(visibleTasks.length ? visibleTasks[0].id : null);
  }, [focusedTaskId, visibleTasks]);

  useEffect(() => {
    if (expandedTaskId && visibleTasks.some((task) => task.id === expandedTaskId)) return;
    setExpandedTaskId(null);
  }, [expandedTaskId, visibleTasks]);

  const selectedCount = selectedIds.size;

  const buildChatMessages = useCallback(
    (nextUserMessage, contextTask = null) => {
      const history = chatMessages
        .map((entry) => historyEntryToChatMessage(entry))
        .filter(Boolean);

      if (contextTask) {
        const channel = normalizeChannel(contextTask.channel_code || contextTask.channel);
        history.push({
          role: "system",
          content: [
            `Focused task ID: ${contextTask.id}`,
            `Channel: ${channel}`,
            `Title: ${contextTask.title}`,
            `Context: ${contextTask.context || contextTask.summary || "No context provided."}`,
            `Recommended action: ${contextTask.recommended_action || "Not provided"}`,
          ].join("\n"),
        });
      }

      const next = `${nextUserMessage || ""}`.trim();
      if (!next) return history;
      return [...history, { role: "user", content: next }];
    },
    [chatMessages]
  );

  const handleChatSend = useCallback(async () => {
    const text = chatInput.trim();
    if (!text || chatSending) return;

    setChatMessages((prev) => [...prev, { role: "user", text }]);
    setChatInput("");
    setChatSending(true);
    try {
      const messages = buildChatMessages(text, expandedTask || null);
      const context = buildRequestContextFromHistory(chatMessages, taskChatContext(expandedTask || null));
      const response = await agentChat(text, { messages, context });
      const payload = response?.data || {};
      const reply = payload.response || payload.message || "I'll look into that.";
      const assistantContext = extractAssistantContext(payload);
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", text: reply, ...(Object.keys(assistantContext).length ? { context: assistantContext } : {}) },
      ]);
    } catch {
      setChatMessages((prev) => [...prev, { role: "assistant", text: "Sorry, I couldn't process that." }]);
    } finally {
      setChatSending(false);
    }
  }, [buildChatMessages, chatInput, chatMessages, chatSending, expandedTask]);

  const handleDiscussTask = useCallback(
    async (task) => {
      if (!task || chatSending) return;
      const prompt = "Please analyze this task and give the best next step with risk and rationale.";
      setChatMessages((prev) => [...prev, { role: "user", text: `Discuss: ${task.title}` }]);
      setChatSending(true);
      try {
        const messages = buildChatMessages(prompt, task);
        const context = buildRequestContextFromHistory(chatMessages, taskChatContext(task));
        const response = await agentChat(prompt, { messages, context });
        const payload = response?.data || {};
        const reply = payload.response || payload.message || "I'll look into that.";
        const assistantContext = extractAssistantContext(payload);
        setChatMessages((prev) => [
          ...prev,
          { role: "assistant", text: reply, ...(Object.keys(assistantContext).length ? { context: assistantContext } : {}) },
        ]);
      } catch {
        setChatMessages((prev) => [...prev, { role: "assistant", text: "Sorry, I couldn't process that." }]);
      } finally {
        setChatSending(false);
      }
    },
    [buildChatMessages, chatMessages, chatSending]
  );

  const toggleSelectionForTask = useCallback((taskId) => {
    if (!taskId) return;
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  }, []);

  const runAction = useCallback(
    async (action, options = {}) => {
      if (actionInFlight) return;

      const requestedIds = parseIds(
        options.taskIds || (selectedIds.size > 0 ? Array.from(selectedIds) : focusedTask?.id ? [focusedTask.id] : [])
      );
      if (!requestedIds.length) return;

      const taskMap = new Map(tasks.map((task) => [task.id, task]));
      const eligibility = {
        approve: canApproveTask,
        execute: canExecuteTask,
        dismiss: canDismissTask,
      };
      const canRun = eligibility[action];
      if (!canRun) return;

      const validIds = requestedIds.filter((id) => canRun(taskMap.get(id)));
      const rejectedCount = requestedIds.length - validIds.length;
      if (!validIds.length) {
        setFlashMessage({ type: "error", text: "No selected tasks are eligible for that action." });
        return;
      }

      let dismissReason = "";
      if (action === "dismiss") {
        dismissReason = window.prompt("Dismiss reason (optional):", "") || "";
      }

      let nextFocusCandidate = null;
      if (options.singleFlow && options.sourceTaskId) {
        const sourceIndex = visibleTasks.findIndex((task) => task.id === options.sourceTaskId);
        if (sourceIndex >= 0) {
          for (let i = sourceIndex + 1; i < visibleTasks.length; i += 1) {
            if (!validIds.includes(visibleTasks[i].id)) {
              nextFocusCandidate = visibleTasks[i].id;
              break;
            }
          }
          if (!nextFocusCandidate && sourceIndex > 0) {
            nextFocusCandidate = visibleTasks[sourceIndex - 1].id;
          }
        }
      }

      setActionInFlight(action);
      try {
        let resultPayload = null;
        if (validIds.length === 1) {
          const taskId = validIds[0];
          if (action === "approve") {
            await approveAgentTask(taskId);
          } else if (action === "execute") {
            await executeAgentTask(taskId);
          } else {
            await dismissAgentTask(taskId);
          }
          resultPayload = {
            requested_count: validIds.length,
            processed_count: 1,
            processed_ids: [Number(taskId)],
            skipped: [],
            errors: [],
          };
        } else {
          const response = await batchAgentTaskAction(validIds, action, { reason: dismissReason });
          resultPayload = response?.data || null;
        }

        const summary = summarizeBatchResult(resultPayload);
        const failedIds = parseIds(Array.isArray(resultPayload?.errors) ? resultPayload.errors.map((entry) => entry?.id) : []);
        const processedIds = parseIds(resultPayload?.processed_ids || []);

        if (processedIds.length && (action === "execute" || action === "dismiss")) {
          setAnimatingOutIds((current) => {
            const next = new Set(current);
            processedIds.forEach((id) => next.add(id));
            return next;
          });
          setExpandedTaskId((current) => (current && processedIds.includes(current) ? null : current));

          await new Promise((resolve) => setTimeout(resolve, 200));

          setTasks((current) => current.filter((task) => !processedIds.includes(task.id)));
          setAnimatingOutIds((current) => {
            const next = new Set(current);
            processedIds.forEach((id) => next.delete(id));
            return next;
          });

          if (options.singleFlow) {
            setFocusedTaskId(nextFocusCandidate || null);
          }
        }

        setSelectedIds(new Set(failedIds));

        if (action === "execute" && processedIds.length > 0) {
          setFlashMessage({ type: "success", text: "✓ Task executed" });
        } else if (action === "dismiss" && processedIds.length > 0) {
          setFlashMessage({ type: "success", text: "✓ Task dismissed" });
        } else {
          const failCount = summary.errorCount + rejectedCount;
          setFlashMessage({
            type: failCount > 0 ? "warning" : "success",
            text: `Processed ${summary.processedCount}/${summary.requestedCount}. ${summary.skippedCount} skipped, ${failCount} failed.`,
          });
        }

        await loadTasks();
      } catch (error) {
        console.error("Failed to run triage action", error);
        setFlashMessage({ type: "error", text: "Action failed. Please retry." });
      } finally {
        setActionInFlight("");
      }
    },
    [actionInFlight, focusedTask, loadTasks, selectedIds, tasks, visibleTasks]
  );

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = `${event.key || ""}`.toLowerCase();

      if (key === "/") {
        if (isInteractiveElement(event.target)) return;
        event.preventDefault();
        chatInputRef.current?.focus();
        return;
      }

      if (key === "escape") {
        if (document.activeElement === chatInputRef.current) {
          chatInputRef.current.blur();
          return;
        }
        if (expandedTaskId) {
          event.preventDefault();
          setExpandedTaskId(null);
          return;
        }
        if (selectedIds.size > 0) {
          event.preventDefault();
          setSelectedIds(new Set());
        }
        return;
      }

      if (isInteractiveElement(event.target)) return;
      if (!visibleTasks.length) return;

      const index = visibleTasks.findIndex((task) => task.id === focusedTaskId);
      if (key === "arrowdown") {
        event.preventDefault();
        const nextIndex = index < 0 ? 0 : Math.min(visibleTasks.length - 1, index + 1);
        setFocusedTaskId(visibleTasks[nextIndex].id);
        return;
      }
      if (key === "arrowup") {
        event.preventDefault();
        const nextIndex = index <= 0 ? 0 : index - 1;
        setFocusedTaskId(visibleTasks[nextIndex].id);
        return;
      }
      if (key === "enter") {
        event.preventDefault();
        if (focusedTaskId) {
          setExpandedTaskId((current) => (current === focusedTaskId ? null : focusedTaskId));
        }
        return;
      }
      if (key === "x") {
        event.preventDefault();
        if (!focusedTaskId) return;
        toggleSelectionForTask(focusedTaskId);
        return;
      }
      if (key === "a" && event.shiftKey) {
        event.preventDefault();
        void runAction("approve", { taskIds: visibleTasks.map((task) => task.id) });
        return;
      }
      if (key === "a") {
        event.preventDefault();
        const allVisibleSelected =
          visibleTasks.length > 0 && visibleTasks.every((task) => selectedIds.has(task.id));
        if (allVisibleSelected) {
          void runAction("approve", { taskIds: visibleTasks.map((task) => task.id) });
        } else {
          setSelectedIds(new Set(visibleTasks.map((task) => task.id)));
        }
        return;
      }
      if (key === "e" || key === "r") {
        event.preventDefault();
        if (selectedIds.size > 0) {
          void runAction("execute");
        } else if (focusedTaskId) {
          void runAction("execute", { taskIds: [focusedTaskId], sourceTaskId: focusedTaskId, singleFlow: true });
        }
        return;
      }
      if (key === "d") {
        event.preventDefault();
        if (selectedIds.size > 0) {
          void runAction("dismiss");
        } else if (focusedTaskId) {
          void runAction("dismiss", { taskIds: [focusedTaskId], sourceTaskId: focusedTaskId, singleFlow: true });
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expandedTaskId, focusedTaskId, runAction, selectedIds, toggleSelectionForTask, visibleTasks]);

  const emptyMessage = useMemo(() => {
    if (visibleTasks.length > 0) return null;
    if (channelFilter !== "all") {
      const channelEntry = channelOptions.find((entry) => entry.key === channelFilter);
      const channelLabel = channelEntry?.label || "selected";
      return {
        icon: "✓",
        title: `No ${channelLabel.toLowerCase()} tasks need attention`,
      };
    }
    if (statusFilter === "actionable") {
      return {
        icon: "✓",
        title: "All clear - no tasks to triage",
      };
    }
    return {
      icon: "○",
      title: "No tasks match the current filters",
    };
  }, [channelFilter, channelOptions, statusFilter, visibleTasks.length]);

  return (
    <div className="triage-page">
      <div className="triage-topbar">
        <div className="triage-topbar-left">
          <Link to="/dashboard" className="triage-back-link">
            <span className="triage-back-arrow" aria-hidden="true">
              ←
            </span>
            Dashboard
          </Link>
          <span className="triage-top-divider" />
          <div className="triage-title-wrap">
            <OnyxStone size={13} color="#7C3AED" title="Onyx" />
            <span className="triage-title-text">Triage Mode</span>
          </div>
        </div>
        <div className="triage-task-pill">{tasks.length} tasks</div>
        <button type="button" className="triage-shortcuts-btn" onClick={() => setShowShortcutPulse(true)}>
          ? Shortcuts
        </button>
      </div>

      <div className="triage-content">
        <div className="triage-left-panel">
          <div className="triage-filter-row" role="region" aria-label="Task filters">
            <div className="triage-filter-controls">
              <div className="triage-select-shell triage-filter-select--channel">
                <select
                  id="triage-channel"
                  className="triage-filter-select"
                  value={channelFilter}
                  onChange={(event) => setChannelFilter(event.target.value)}
                >
                  {channelOptions.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {`${entry.label} (${entry.count})`}
                    </option>
                  ))}
                </select>
                <span className="triage-filter-select-chevron" aria-hidden="true">
                  ▾
                </span>
              </div>

              <div className="triage-select-shell triage-filter-select--status">
                <select
                  id="triage-status"
                  className="triage-filter-select"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  {STATUS_FILTERS.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                    </option>
                  ))}
                </select>
                <span className="triage-filter-select-chevron" aria-hidden="true">
                  ▾
                </span>
              </div>

              <div className="triage-select-shell triage-filter-select--priority">
                <select
                  id="triage-priority"
                  className="triage-filter-select"
                  value={priorityFilter}
                  onChange={(event) => setPriorityFilter(event.target.value)}
                >
                  {PRIORITY_FILTERS.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                    </option>
                  ))}
                </select>
                <span className="triage-filter-select-chevron" aria-hidden="true">
                  ▾
                </span>
              </div>
            </div>

            <div className="triage-sort-pills" role="group" aria-label="Sort tasks">
              <span className="triage-sort-icon" aria-hidden="true">
                ↕
              </span>
              {SORT_OPTIONS.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className={`triage-sort-pill ${sortMode === entry.key ? "active" : ""}`}
                  onClick={() => setSortMode(entry.key)}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </div>

          {flashMessage ? <div className={`triage-inline-banner ${flashMessage.type}`}>{flashMessage.text}</div> : null}
          {fetchError ? (
            <div className="triage-inline-banner error">
              <span>{fetchError}</span>
              <button type="button" className="triage-inline-retry" onClick={() => void loadTasks()}>
                Retry
              </button>
            </div>
          ) : null}

          <div className="triage-task-list">
            {isLoading ? <div className="triage-empty">Loading tasks...</div> : null}
            {!isLoading && emptyMessage ? (
              <div className="triage-empty triage-empty-rich">
                <span className="triage-empty-icon" aria-hidden="true">
                  {emptyMessage.icon}
                </span>
                <span>{emptyMessage.title}</span>
              </div>
            ) : null}

            {!isLoading &&
              visibleTasks.map((task) => {
                const selected = selectedIds.has(task.id);
                const focused = focusedTaskId === task.id;
                const expanded = expandedTaskId === task.id;
                const urgent = task.priority === "urgent";
                const animatingOut = animatingOutIds.has(task.id);
                const channelCode = normalizeChannel(task.channel_code || task.channel).toUpperCase();

                return (
                  <div
                    key={task.id}
                    className={`triage-task-entry ${focused ? "focused" : ""} ${animatingOut ? "animating-out" : ""}`}
                  >
                    <div className="triage-task-row">
                      <button
                        type="button"
                        className={`triage-checkbox ${selected ? "checked" : ""}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleSelectionForTask(task.id);
                        }}
                        aria-label={`${selected ? "Deselect" : "Select"} task ${task.title}`}
                      >
                        {selected ? (
                          <svg className="triage-checkbox-icon" viewBox="0 0 12 12" aria-hidden="true">
                            <path d="M2.5 6.2 4.9 8.4 9.5 3.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        ) : null}
                      </button>

                      <div
                        className="triage-task-main"
                        role="button"
                        tabIndex={-1}
                        onClick={() => {
                          if (focused) {
                            setExpandedTaskId((current) => (current === task.id ? null : task.id));
                          } else {
                            setFocusedTaskId(task.id);
                          }
                        }}
                        aria-expanded={expanded}
                      >
                        <span className={`triage-priority-dot ${PRIORITY_CLASS[task.priority] || PRIORITY_CLASS.medium}`} aria-hidden="true" />
                        <span className="triage-task-channel">{channelCode}</span>
                        <span className={`triage-task-title ${urgent ? "urgent" : ""}`}>{task.title}</span>
                        <span className="triage-task-age">{formatTaskAge(task.createdAt || task.created_at)}</span>
                        <span className={`triage-chevron ${expanded ? "expanded" : ""}`} aria-hidden="true">
                          ▾
                        </span>
                      </div>
                    </div>

                    {expanded ? (
                      <div className="triage-briefing-card">
                        <div className="triage-briefing-label">CONTEXT</div>
                        <p className="triage-briefing-text">{task.context || task.summary || "No context provided for this task."}</p>

                        <div className="triage-briefing-label">
                          <span className="triage-briefing-sparkle">✦</span> RECOMMENDED ACTION
                        </div>
                        <div className="triage-recommended-box">
                          {task.recommended_action || "Review and take action based on current context."}
                        </div>

                        <div className="triage-briefing-actions">
                          <div className="triage-briefing-actions-left">
                            <button
                              type="button"
                              className="triage-briefing-btn execute"
                              disabled={actionInFlight === "execute" || !canExecuteTask(task)}
                              onClick={() =>
                                void runAction("execute", {
                                  taskIds: [task.id],
                                  sourceTaskId: task.id,
                                  singleFlow: true,
                                })
                              }
                            >
                              Execute <span className="triage-key-hint">E</span>
                            </button>
                            <button
                              type="button"
                              className="triage-briefing-btn dismiss"
                              disabled={actionInFlight === "dismiss" || !canDismissTask(task)}
                              onClick={() =>
                                void runAction("dismiss", {
                                  taskIds: [task.id],
                                  sourceTaskId: task.id,
                                  singleFlow: true,
                                })
                              }
                            >
                              Dismiss <span className="triage-key-hint">D</span>
                            </button>
                          </div>
                          <button type="button" className="triage-briefing-btn discuss" onClick={() => void handleDiscussTask(task)}>
                            ◆ Discuss <span className="triage-key-hint">/</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
          </div>
        </div>

        <div className="triage-chat-panel">
          <div className="triage-chat-header">
            <OnyxStone size={14} color="#7C3AED" title="Onyx" />
            <div className="triage-chat-title-wrap">
              <span className="triage-chat-title">Onyx</span>
              <span className="triage-chat-subtitle">AI Assistant</span>
            </div>
          </div>

          <div className="triage-chat-messages" ref={chatScrollRef}>
            {expandedTask ? <div className="triage-chat-context-hint">Ask me about this task, or click Discuss.</div> : null}
            {chatMessages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`triage-chat-row ${message.role === "user" ? "user" : "assistant"}`}>
                <div className={`triage-chat-bubble ${message.role === "user" ? "user" : "assistant"}`}>{message.text}</div>
              </div>
            ))}
            {chatSending ? (
              <div className="triage-chat-row assistant">
                <div className="triage-chat-bubble assistant">Onyx is thinking...</div>
              </div>
            ) : null}
          </div>

          <div className="triage-chat-input-wrap">
            <input
              ref={chatInputRef}
              type="text"
              value={chatInput}
              className="triage-chat-input"
              onChange={(event) => setChatInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void handleChatSend();
                }
              }}
              placeholder="Ask Onyx about this queue..."
            />
            <button
              type="button"
              className={`triage-chat-send ${chatInput.trim() && !chatSending ? "active" : ""}`}
              disabled={!chatInput.trim() || chatSending}
              onClick={() => void handleChatSend()}
              aria-label="Send chat message"
            >
              →
            </button>
          </div>
        </div>
      </div>

      {selectedCount > 0 ? (
        <div className="triage-batch-overlay">
          <div className="triage-batch-count">{selectedCount} selected</div>
          <button type="button" className="triage-batch-btn" onClick={() => void runAction("approve")}>
            Approve
          </button>
          <button type="button" className="triage-batch-btn" onClick={() => void runAction("execute")}>
            Execute
          </button>
          <button type="button" className="triage-batch-btn" onClick={() => void runAction("dismiss")}>
            Dismiss
          </button>
          <button
            type="button"
            className="triage-batch-btn"
            onClick={() => setFlashMessage({ type: "warning", text: "Snooze is not available yet for these task types." })}
          >
            Snooze
          </button>
          <button type="button" className="triage-batch-clear" onClick={() => setSelectedIds(new Set())}>
            ✕ Clear
          </button>
        </div>
      ) : null}

      <div className={`triage-shortcut-bar ${showShortcutPulse ? "highlight" : ""}`}>
        <div className="triage-shortcut-item">
          <kbd>↑/↓</kbd>
          <span>Navigate</span>
        </div>
        <div className="triage-shortcut-item">
          <kbd>Enter</kbd>
          <span>Expand</span>
        </div>
        <div className="triage-shortcut-item">
          <kbd>X</kbd>
          <span>Select</span>
        </div>
        <div className="triage-shortcut-item">
          <kbd>A</kbd>
          <span>Select all</span>
        </div>
        <div className="triage-shortcut-item">
          <kbd>E</kbd>
          <span>Execute</span>
        </div>
        <div className="triage-shortcut-item">
          <kbd>D</kbd>
          <span>Dismiss</span>
        </div>
        <div className="triage-shortcut-item">
          <kbd>/</kbd>
          <span>Chat</span>
        </div>
        <div className="triage-shortcut-item">
          <kbd>Esc</kbd>
          <span>Collapse / Clear</span>
        </div>
      </div>
    </div>
  );
}

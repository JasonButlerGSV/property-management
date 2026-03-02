import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import PendingActionsRoundedIcon from "@mui/icons-material/PendingActionsRounded";
import {
  Box,
  Button,
  CircularProgress,
  Collapse,
  Fade,
  Modal,
  TextField,
  Typography,
} from "@mui/material";
import {
  agentChat,
  approveAgentTask,
  dismissAgentTask,
  executeAgentTask,
  getAgentTasks,
  provideAgentTaskInput,
} from "../services/api";

/* ── Conditionally import getAgentTaskSummary (may not exist in all builds) ── */
let getAgentTaskSummary;
try {
  // eslint-disable-next-line global-require
  const api = require("../services/api");
  if (typeof api.getAgentTaskSummary === "function") {
    getAgentTaskSummary = api.getAgentTaskSummary;
  }
} catch {
  /* not available */
}

/* ─── Onyx Design System Tokens (neutral palette) ─── */
const ONYX = {
  black: "#111118",
  soft: "#1A1A24",
  light: {
    page: "#F5F5F8",
    surface: "#FFFFFF",
    surfaceHover: "#FAFAFE",
    surfaceActive: "#F3F3F8",
    muted: "#F0F0F5",
    border: "#E2E2EA",
    borderStrong: "#D4D4DC",
    borderSubtle: "#EDEDF3",
    textPrimary: "#111118",
    textSecondary: "#4B4B5F",
    textTertiary: "#7B7B90",
    textDisabled: "#A0A0B0",
    iconDefault: "#6B6B80",
    iconMuted: "#9B9BAE",
  },
  dark: {
    page: "#09090B",
    surface: "#111114",
    surfaceHover: "#18181D",
    surfaceActive: "#1E1E26",
    muted: "#0F0F13",
    border: "#222228",
    borderStrong: "#2E2E38",
    borderSubtle: "#1A1A20",
    textPrimary: "#E8E8EC",
    textSecondary: "#9B9BB0",
    textTertiary: "#6B6B80",
    textDisabled: "#4B4B60",
    iconDefault: "#8888A0",
    iconMuted: "#555568",
  },
  priority: {
    urgent: "#DC2626",
    high: "#EA580C",
    medium: "#CA8A04",
    low: "#6B7280",
  },
  status: {
    success: "#16A34A",
    warning: "#EA580C",
    error: "#DC2626",
    info: "#2563EB",
  },
};

const OVERLAY_Z_INDEX = 1400;
const PENDING_STATUSES = new Set(["pending", "awaiting_input", "executing"]);

const parseList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.results)) return payload.results;
  return [];
};

const normalizeStatus = (status) => {
  const normalized = `${status || ""}`.toLowerCase();
  if (normalized === "needs_input") return "awaiting_input";
  if (normalized === "running") return "executing";
  return normalized || "pending";
};

const isPendingStatus = (status) => PENDING_STATUSES.has(normalizeStatus(status));

const formatTaskDate = (value) => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

const normalizeTask = (task, index) => {
  const summary = `${task?.title || task?.description || task?.result?.message || "Pending task"}`.trim();
  const details = `${task?.description || task?.input_prompt || task?.result?.suggestion || ""}`.trim();
  return {
    id: task?.id ?? `task-${index}-${Date.now()}`,
    summary,
    details,
    status: normalizeStatus(task?.status),
    priority: `${task?.priority || "medium"}`.toLowerCase(),
    updatedAt: task?.updated_at || task?.created_at || new Date().toISOString(),
  };
};

const containsAny = (text, terms) => terms.some((term) => text.includes(term));

const buildQuickActions = (tasks) => {
  const monthName = new Date().toLocaleDateString("en-US", { month: "long" });
  const summaryBlob = tasks
    .map((task) => `${task.summary} ${task.details}`.toLowerCase())
    .join(" ");

  const hasOverdue = containsAny(summaryBlob, ["overdue", "late rent", "past due", "delinquent"]);
  const hasPendingApps = containsAny(summaryBlob, ["application", "applicant", "screening"]);
  const hasMaintenance = containsAny(summaryBlob, ["maintenance", "work order", "repair", "leak"]);
  const hasRentChargeTask = containsAny(summaryBlob, ["rent charge", "rent roll", "generate rent"]);

  const list = [
    "What's my vacancy rate?",
    "Revenue summary",
    hasOverdue ? "Show overdue tenants" : null,
    !hasRentChargeTask ? `Generate rent charges for ${monthName}` : null,
    hasPendingApps ? "Review pending applications" : null,
    hasMaintenance ? "Triage maintenance requests" : null,
  ].filter(Boolean);

  return [...new Set(list)].slice(0, 6);
};

const getEntryId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

const prettyLabel = (value) =>
  `${value || ""}`
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatResponse = (payload) => {
  const responseText = `${payload?.response || payload?.reply || payload?.message || ""}`.trim();
  const tasksCreated = Array.isArray(payload?.tasks_created) ? payload.tasks_created : [];
  const actionText =
    payload?.action_description ||
    payload?.action ||
    payload?.result?.action ||
    (tasksCreated.length > 0 ? `${tasksCreated.length} task${tasksCreated.length > 1 ? "s" : ""} queued.` : "");
  const responseData = payload?.data && typeof payload.data === "object" ? payload.data : null;

  if (responseData) {
    return { type: "data", title: payload?.title || "Result", data: responseData, text: responseText };
  }
  if (actionText && /done|completed|approved|execut|queued|updated|sent|created/i.test(actionText)) {
    return { type: "done", text: actionText };
  }
  if (actionText && tasksCreated.length > 0) {
    return { type: "done", text: actionText };
  }
  return { type: "text", text: responseText || "Request processed." };
};

/** Safely fetch total pending count from summary API, falling back to local count */
const fetchTotalPendingCount = async (fallbackCount) => {
  if (typeof getAgentTaskSummary !== "function") return fallbackCount;
  try {
    const response = await getAgentTaskSummary();
    const s = response?.data || {};
    const total = Number(s.pending || 0) + Number(s.awaiting_input || 0);
    return total > 0 ? total : fallbackCount;
  } catch {
    return fallbackCount;
  }
};

/* ─── Scrollbar mixin ─── */
const scrollbarSx = (theme) => ({
  scrollbarWidth: "thin",
  scrollbarColor:
    theme.palette.mode === "dark"
      ? `${ONYX.dark.borderStrong} transparent`
      : `${ONYX.light.borderStrong} transparent`,
  "&::-webkit-scrollbar": { width: 5 },
  "&::-webkit-scrollbar-track": { background: "transparent" },
  "&::-webkit-scrollbar-thumb": {
    background: theme.palette.mode === "dark" ? ONYX.dark.borderStrong : ONYX.light.borderStrong,
    borderRadius: 999,
  },
});

/* ─── Assistant bubble ─── */
function AssistantBubble({ entry }) {
  if (entry.type === "done") {
    return (
      <Box
        sx={{
          border: "1px solid rgba(22, 163, 74, 0.4)",
          backgroundColor: "rgba(22, 163, 74, 0.08)",
          color: (theme) => (theme.palette.mode === "dark" ? "#86efac" : ONYX.status.success),
          borderRadius: "10px 10px 10px 2px", px: 0.9, py: 0.65,
          display: "inline-flex", alignItems: "center", gap: 0.6,
          maxWidth: "100%", fontSize: 11.5,
        }}
      >
        <CheckCircleRoundedIcon sx={{ fontSize: 14 }} />
        <span>{`Done: ${entry.text}`}</span>
      </Box>
    );
  }

  if (entry.type === "data") {
    const objectRows = Object.entries(entry.data || {}).slice(0, 10);
    return (
      <Box
        sx={{
          border: "1px solid",
          borderColor: (theme) => (theme.palette.mode === "dark" ? ONYX.dark.borderStrong : ONYX.light.borderStrong),
          backgroundColor: (theme) => (theme.palette.mode === "dark" ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.02)"),
          borderRadius: "10px 10px 10px 2px", px: 0.9, py: 0.65,
          maxWidth: "100%", width: "100%",
        }}
      >
        <Typography sx={{ color: "text.primary", fontWeight: 600, fontSize: 11.5, mb: 0.5 }}>{entry.title}</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 0.6 }}>
          {objectRows.map(([key, value]) => (
            <Box key={key} sx={{ borderRadius: 0.8, border: "1px solid", borderColor: "divider", backgroundColor: (theme) => (theme.palette.mode === "dark" ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)"), px: 0.7, py: 0.5 }}>
              <Typography sx={{ color: "text.secondary", fontSize: 10 }}>{prettyLabel(key)}</Typography>
              <Typography sx={{ color: "text.primary", fontSize: 11.5, fontWeight: 500, mt: 0.1 }}>
                {typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? `${value}` : JSON.stringify(value)}
              </Typography>
            </Box>
          ))}
        </Box>
        {entry.text ? <Typography sx={{ color: "text.secondary", fontSize: 11.5, mt: 0.5 }}>{entry.text}</Typography> : null}
      </Box>
    );
  }

  if (entry.type === "error") {
    return (
      <Box
        sx={{
          border: "1px solid rgba(220, 38, 38, 0.35)",
          backgroundColor: "rgba(220, 38, 38, 0.08)",
          color: (theme) => (theme.palette.mode === "dark" ? "#fecaca" : ONYX.status.error),
          borderRadius: "10px 10px 10px 2px", px: 0.9, py: 0.65,
          display: "inline-flex", alignItems: "center", gap: 0.6,
          maxWidth: "100%", fontSize: 11.5,
        }}
      >
        <ErrorOutlineRoundedIcon sx={{ fontSize: 14 }} />
        <span>{entry.text}</span>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        border: "1px solid", borderColor: "divider",
        backgroundColor: (theme) => (theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)"),
        color: "text.primary", borderRadius: "10px 10px 10px 2px", px: 0.9, py: 0.65,
        maxWidth: "100%", fontSize: 12, whiteSpace: "pre-wrap",
      }}
    >
      {entry.text}
    </Box>
  );
}

/* ═══════════════════════════════════════════════════════
   CommandCenter
   ═══════════════════════════════════════════════════════ */
export default function CommandCenter({
  open,
  onClose,
  pendingTasks = [],
  commandHistory = [],
  setCommandHistory,
  queuedCommand = "",
  onConsumeQueuedCommand,
  onRefreshPendingTasks,
  onPendingTasksChange,
}) {
  const [inputValue, setInputValue] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [taskBusy, setTaskBusy] = useState({});
  const [expandedTasks, setExpandedTasks] = useState({});
  const [taskRows, setTaskRows] = useState([]);
  const [totalPendingCount, setTotalPendingCount] = useState(0);
  const [dismissingTaskId, setDismissingTaskId] = useState(null);
  const [tasksExpanded, setTasksExpanded] = useState(false);
  const inputRef = useRef(null);
  const messageListRef = useRef(null);

  /* ── Fresh state on every open ── */
  useEffect(() => {
    if (!open) return;
    if (typeof setCommandHistory === "function") {
      setCommandHistory([]);
    }
    setInputValue("");
    setIsProcessing(false);
    setTaskBusy({});
    setExpandedTasks({});
    setDismissingTaskId(null);
    setTasksExpanded(false);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open, setCommandHistory]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 70);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const normalized = parseList(pendingTasks).map(normalizeTask).filter((task) => isPendingStatus(task.status));
    setTaskRows(normalized);
  }, [open, pendingTasks]);

  /* ── Fetch real total pending count (safe — won't error if API doesn't exist) ── */
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchTotalPendingCount(taskRows.length).then((count) => {
      if (!cancelled) setTotalPendingCount(count);
    });
    return () => { cancelled = true; };
  }, [open, taskRows.length]);

  /* ── Auto-scroll chat to bottom on new messages ── */
  useEffect(() => {
    if (!open || !messageListRef.current) return;
    messageListRef.current.scrollTop = messageListRef.current.scrollHeight;
  }, [open, commandHistory, isProcessing]);

  const syncPendingTasks = useCallback(async () => {
    let loaded = [];
    if (typeof onRefreshPendingTasks === "function") {
      loaded = parseList(await onRefreshPendingTasks());
    } else {
      const response = await getAgentTasks({ status: "pending" });
      loaded = parseList(response?.data);
    }
    const normalized = loaded.map(normalizeTask).filter((task) => isPendingStatus(task.status));
    setTaskRows(normalized);
    if (typeof onPendingTasksChange === "function") onPendingTasksChange(loaded);

    const count = await fetchTotalPendingCount(normalized.length);
    setTotalPendingCount(count);

    return normalized;
  }, [onPendingTasksChange, onRefreshPendingTasks]);

  const appendHistory = useCallback(
    (entry) => {
      if (typeof setCommandHistory !== "function") return;
      setCommandHistory((prev) => [...(Array.isArray(prev) ? prev : []), entry]);
    },
    [setCommandHistory]
  );

  const buildChatMessages = useCallback(
    (nextUserMessage) => {
      const historyMessages = parseList(commandHistory)
        .map((entry) => {
          const role = `${entry?.role || ""}`.toLowerCase();
          if (!role || !["user", "assistant", "system"].includes(role)) return null;

          const rawText =
            entry?.text !== undefined && entry?.text !== null
              ? entry?.text
              : entry?.content !== undefined && entry?.content !== null
              ? entry?.content
              : entry?.message;
          if (rawText === undefined || rawText === null) return null;

          if (typeof rawText === "string") {
            return rawText.trim() ? { role, content: rawText } : null;
          }

          try {
            const serialized = JSON.stringify(rawText);
            return typeof serialized === "string" && serialized !== "undefined"
              ? { role, content: serialized }
              : { role, content: String(rawText) };
          } catch {
            return { role, content: String(rawText) };
          }
        })
        .filter(Boolean);

      const latestText = nextUserMessage === undefined || nextUserMessage === null ? "" : String(nextUserMessage).trim();
      if (!latestText) return historyMessages;

      return [...historyMessages, { role: "user", content: latestText }];
    },
    [commandHistory]
  );

  const setBusy = (taskId, busy) => {
    setTaskBusy((prev) => {
      if (busy) return { ...prev, [taskId]: true };
      const next = { ...prev };
      delete next[taskId];
      return next;
    });
  };

  const markTaskLocallyDone = (taskId) => {
    setTaskRows((prev) => prev.filter((t) => t.id !== taskId));
  };

  const handleTaskAction = useCallback(
    async (task, action) => {
      if (!task?.id) return;
      setBusy(task.id, true);
      try {
        if (action === "run") {
          await approveAgentTask(task.id);
          await executeAgentTask(task.id);
          appendHistory({ id: getEntryId("assistant"), role: "assistant", type: "done", text: task.summary, createdAt: new Date().toISOString() });
        } else if (action === "input") {
          await provideAgentTaskInput(task.id, { input: "Executed from command center overlay. Confirming completion." });
          await executeAgentTask(task.id);
          appendHistory({ id: getEntryId("assistant"), role: "assistant", type: "done", text: `${task.summary} (with input)`, createdAt: new Date().toISOString() });
        } else {
          setDismissingTaskId(task.id);
          await dismissAgentTask(task.id);
          await new Promise((r) => setTimeout(r, 400));
          appendHistory({ id: getEntryId("assistant"), role: "assistant", type: "done", text: `Dismissed: ${task.summary}`, createdAt: new Date().toISOString() });
          setDismissingTaskId(null);
        }
        markTaskLocallyDone(task.id);
        window.dispatchEvent(new Event("onyx-tasks-updated"));
        await syncPendingTasks();
      } catch (error) {
        appendHistory({ id: getEntryId("assistant"), role: "assistant", type: "error", text: error?.response?.data?.detail || "Could not apply that task action.", createdAt: new Date().toISOString() });
        await syncPendingTasks();
      } finally {
        if (action === "dismiss") setDismissingTaskId(null);
        setBusy(task.id, false);
      }
    },
    [appendHistory, syncPendingTasks]
  );

  const handleSend = useCallback(
    async (messageText) => {
      const trimmed = `${messageText ?? inputValue}`.trim();
      if (!trimmed || isProcessing) return;
      appendHistory({ id: getEntryId("user"), role: "user", type: "text", text: trimmed, createdAt: new Date().toISOString() });
      setInputValue("");
      setIsProcessing(true);
      try {
        const messages = buildChatMessages(trimmed);
        const response = await agentChat(trimmed, { messages });
        const payload = response?.data || {};
        const formatted = formatResponse(payload);
        appendHistory({ id: getEntryId("assistant"), role: "assistant", createdAt: new Date().toISOString(), ...formatted });
        if (Array.isArray(payload?.tasks_created) && payload.tasks_created.length > 0) {
          window.dispatchEvent(new Event("onyx-tasks-updated"));
        }
        await syncPendingTasks();
      } catch (error) {
        appendHistory({ id: getEntryId("assistant"), role: "assistant", type: "error", text: error?.response?.data?.detail || "Onyx could not process that command.", createdAt: new Date().toISOString() });
      } finally {
        setIsProcessing(false);
      }
    },
    [appendHistory, buildChatMessages, inputValue, isProcessing, syncPendingTasks]
  );

  useEffect(() => {
    if (!open || !queuedCommand || isProcessing) return;
    setInputValue(queuedCommand);
    const timer = setTimeout(() => {
      void (async () => {
        await handleSend(queuedCommand);
        if (typeof onConsumeQueuedCommand === "function") onConsumeQueuedCommand();
      })();
    }, 60);
    return () => clearTimeout(timer);
  }, [open, queuedCommand, isProcessing, handleSend, onConsumeQueuedCommand]);

  useEffect(() => {
    if (!open) { document.body.style.overflow = ""; document.body.style.paddingRight = ""; }
    return () => { document.body.style.overflow = ""; document.body.style.paddingRight = ""; };
  }, [open]);

  const handleCloseRequest = useCallback(
    (_event, reason) => {
      if (typeof onClose !== "function") return;
      if (!reason || reason === "backdropClick" || reason === "escapeKeyDown") {
        onClose();
      }
    },
    [onClose]
  );

  const handlePanelKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      handleCloseRequest(event, "escapeKeyDown");
      return;
    }
    event.stopPropagation();
  };

  const handlePanelKeyUp = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    event.stopPropagation();
  };

  const quickActions = useMemo(() => buildQuickActions(taskRows), [taskRows]);
  const hasConversation = Array.isArray(commandHistory) && commandHistory.length > 0;
  const isTyping = inputValue.trim().length > 0 && !hasConversation;

  /* ─── Render ─── */
  return (
    <Modal
      open={Boolean(open)}
      onClose={handleCloseRequest}
      closeAfterTransition
      disableAutoFocus
      disableScrollLock
      sx={{
        zIndex: OVERLAY_Z_INDEX,
        "@keyframes commandPanelIn": {
          "0%": { opacity: 0, transform: "scale(0.97) translateY(6px)" },
          "100%": { opacity: 1, transform: "scale(1) translateY(0)" },
        },
        "@keyframes commandPanelOut": {
          "0%": { opacity: 1, transform: "scale(1)" },
          "100%": { opacity: 0, transform: "scale(0.985)" },
        },
      }}
    >
      <Fade in={Boolean(open)} timeout={{ enter: 200, exit: 150 }}>
        {/* ── Backdrop — clicking here closes the modal ── */}
        <Box
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              handleCloseRequest(event, "backdropClick");
            }
          }}
          sx={{
            position: "fixed", inset: 0,
            display: "flex", alignItems: "flex-start", justifyContent: "center",
            px: { xs: 1.4, md: 2.4 }, py: { xs: 2.4, md: 4 },
            background: (theme) => theme.palette.mode === "dark" ? "rgba(9, 9, 11, 0.55)" : "rgba(17, 17, 24, 0.18)",
            backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)",
            overflowY: "auto",
          }}
        >
          {/* ── Panel — stop propagation so clicks and keys inside don't reach Dashboard ── */}
          <Box
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handlePanelKeyDown}
            onKeyUp={handlePanelKeyUp}
            sx={{
              position: "relative", width: "100%", maxWidth: 800,
              mt: { xs: "8vh", md: "12vh" }, mx: "auto",
              border: "1px solid",
              borderColor: (theme) => theme.palette.mode === "dark" ? ONYX.dark.border : ONYX.light.border,
              backgroundColor: (theme) => theme.palette.mode === "dark" ? "rgba(17, 17, 24, 0.92)" : ONYX.light.surface,
              borderRadius: 2.5,
              boxShadow: (theme) => theme.palette.mode === "dark"
                ? "0 24px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04)"
                : "0 24px 80px rgba(17,17,24,0.12), 0 0 0 1px rgba(17,17,24,0.04)",
              px: { xs: 1.2, md: 2 }, py: { xs: 1.4, md: 1.8 },
              animation: open ? "commandPanelIn 200ms ease-out" : "commandPanelOut 150ms ease-in",
              transition: "min-height 250ms ease",
              minHeight: hasConversation ? { xs: 340, md: 400 } : "auto",
              maxHeight: { xs: "82vh", md: "75vh" },
              overflow: "hidden",
              display: "flex", flexDirection: "column",
            }}
          >
            {/* ── Header (no logo, just text) ── */}
            <Typography
              sx={{
                color: "text.primary",
                fontSize: { xs: 13, md: 14 },
                fontWeight: 600,
                letterSpacing: "0.01em",
                mb: 1,
                flexShrink: 0,
              }}
            >
              Command Center
            </Typography>

            {/* ══════════════════════════════════════
               CONVERSATION — scrollable, newest at bottom
               ══════════════════════════════════════ */}
            {hasConversation ? (
              <Box
                ref={messageListRef}
                sx={(theme) => ({
                  flex: "1 1 auto",
                  minHeight: 60,
                  display: "flex",
                  flexDirection: "column",
                  gap: 0.7,
                  overflowY: "auto",
                  maxHeight: { xs: "42vh", md: "38vh" },
                  py: 0.8,
                  px: 0.4,
                  pr: 1.2,
                  mb: 0.8,
                  ...scrollbarSx(theme),
                })}
              >
                {/* Spacer pushes messages to bottom when few, disappears when many */}
                <Box sx={{ flex: "1 1 auto" }} />
                {commandHistory.map((entry) => (
                  <Box
                    key={entry.id || getEntryId("row")}
                    sx={{
                      display: "flex",
                      justifyContent: entry.role === "user" ? "flex-end" : "flex-start",
                      flexShrink: 0,
                    }}
                  >
                    {entry.role === "user" ? (
                      <Box sx={{ borderRadius: "10px 10px 2px 10px", backgroundColor: ONYX.black, border: `1px solid ${ONYX.soft}`, color: "#EEEEF2", px: 0.9, py: 0.65, fontSize: 12, maxWidth: "88%", whiteSpace: "pre-wrap" }}>
                        {entry.text}
                      </Box>
                    ) : (
                      <Box sx={{ width: "100%", maxWidth: "90%", flexShrink: 0 }}>
                        <AssistantBubble entry={entry} />
                      </Box>
                    )}
                  </Box>
                ))}
              </Box>
            ) : null}

            {/* ── Thinking indicator ── */}
            {isProcessing ? (
              <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, color: "text.secondary", fontSize: 11.5, mb: 1.2, flexShrink: 0 }}>
                <CircularProgress size={13} sx={{ color: ONYX.light.iconDefault }} />
                <span>Onyx is thinking...</span>
              </Box>
            ) : null}

            {/* ══════════════════════════════════════
               INPUT — anchored at bottom
               ══════════════════════════════════════ */}
            <Box sx={{ borderRadius: 1.4, border: "1px solid", borderColor: "divider", backgroundColor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.04)" : ONYX.light.muted, flexShrink: 0, transition: "border-color 180ms ease, box-shadow 180ms ease", "&:focus-within": { borderColor: (theme) => theme.palette.mode === "dark" ? ONYX.dark.textTertiary : ONYX.light.borderStrong, boxShadow: (theme) => theme.palette.mode === "dark" ? `0 0 0 2px rgba(136,136,160,0.15)` : `0 0 0 2px rgba(17,17,24,0.06)` } }}>
              <TextField
                inputRef={inputRef} fullWidth value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); } }}
                placeholder={hasConversation ? "Follow up..." : "Ask Onyx anything or give a command..."}
                autoComplete="off" variant="standard"
                InputProps={{
                  disableUnderline: true,
                  startAdornment: (
                    <Box sx={{ display: "flex", alignItems: "center", mr: 1.2, flexShrink: 0 }}>
                      <Box sx={{ width: 16, height: 16, backgroundColor: ONYX.black, transform: "rotate(45deg)", borderRadius: "3px", opacity: 0.85 }} />
                    </Box>
                  ),
                  sx: {
                    px: 1.4, py: 1, color: "text.primary", fontSize: { xs: 13, md: 15 },
                    "& .MuiInputBase-input::placeholder": { color: "text.tertiary", opacity: 1 },
                  },
                }}
              />
            </Box>

            {/* ══════════════════════════════════════
               QUICK ACTIONS — below input, hidden once conversation starts
               ══════════════════════════════════════ */}
            {!hasConversation ? (
              <Box
                sx={{
                  opacity: isTyping ? 0.25 : 1,
                  transform: isTyping ? "translateY(-3px)" : "translateY(0)",
                  transition: "opacity 180ms ease, transform 180ms ease",
                  mt: 0.8,
                  flexShrink: 0,
                }}
              >
                <Typography sx={{ color: "text.secondary", fontSize: 11, mb: 0.5, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Quick actions
                </Typography>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                  {quickActions.map((suggestion) => (
                    <Button
                      key={suggestion}
                      onClick={() => { setInputValue(suggestion); void handleSend(suggestion); }}
                      variant="outlined" size="small"
                      sx={{
                        color: "text.primary",
                        borderColor: (theme) => theme.palette.mode === "dark" ? ONYX.dark.borderStrong : ONYX.light.borderStrong,
                        backgroundColor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.03)",
                        textTransform: "none", fontSize: 11.5, fontWeight: 500,
                        py: 0.35, px: 1, minHeight: 0, lineHeight: 1.4,
                        "&:hover": { borderColor: ONYX.black, backgroundColor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.1)" : "rgba(17,17,24,0.06)" },
                      }}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </Box>
              </Box>
            ) : null}

            {/* ══════════════════════════════════════
               RECENT TASKS — collapsed by default
               ══════════════════════════════════════ */}
            <Box sx={{ borderTop: "1px solid", borderColor: "divider", mt: 1, pt: 0.6, flexShrink: 0 }}>
              <Box
                onClick={() => setTasksExpanded((prev) => !prev)}
                sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer", userSelect: "none", py: 0.3, "&:hover": { opacity: 0.8 } }}
              >
                <Typography sx={{ color: "text.secondary", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 0.5, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  <PendingActionsRoundedIcon sx={{ fontSize: 12 }} />
                  Recent tasks
                </Typography>
                <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
                  <Typography sx={{
                    color: (theme) => totalPendingCount > 0
                      ? (theme.palette.mode === "dark" ? ONYX.dark.textPrimary : ONYX.light.textSecondary)
                      : "text.tertiary",
                    fontWeight: 600, fontSize: 11,
                  }}>
                    {`${totalPendingCount} pending`}
                  </Typography>
                  <ExpandMoreRoundedIcon sx={{ fontSize: 16, color: "text.tertiary", transition: "transform 200ms ease", transform: tasksExpanded ? "rotate(180deg)" : "rotate(0deg)" }} />
                </Box>
              </Box>

              <Collapse in={tasksExpanded} timeout={250}>
                <Box sx={(theme) => ({ overflowY: "auto", maxHeight: { xs: "24vh", md: "20vh" }, mt: 0.5, pr: 0.5, ...scrollbarSx(theme) })}>
                  {taskRows.length === 0 ? (
                    <Typography sx={{ color: "text.secondary", fontSize: 11.5, py: 0.75 }}>No pending tasks right now.</Typography>
                  ) : (
                    taskRows.map((task) => {
                      const isBusy = Boolean(taskBusy[task.id]);
                      const isUrgent = task.priority === "high" || /overdue|urgent|leak/i.test(`${task.summary} ${task.details}`);
                      const showDetails = Boolean(expandedTasks[task.id]);
                      const isTaskDismissing = dismissingTaskId === task.id;

                      return (
                        <Box key={task.id} sx={{
                          borderRadius: 1.3, border: "1px solid", borderColor: "divider",
                          backgroundColor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)",
                          px: 0.85, py: 0.6, mb: 0.5, transition: "all 0.2s ease",
                          "&:hover": { backgroundColor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)" },
                          ...(isTaskDismissing && {
                            animation: "taskDismissCC 0.4s ease-out forwards",
                            "@keyframes taskDismissCC": {
                              "0%": { opacity: 1, transform: "translateX(0)", background: "transparent" },
                              "25%": { background: "rgba(220, 38, 38, 0.06)" },
                              "100%": { opacity: 0, transform: "translateX(-50px)", maxHeight: 0 },
                            },
                          }),
                        }}>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.6 }}>
                            <Box sx={{ width: 7, height: 7, borderRadius: "50%", backgroundColor: isUrgent ? ONYX.priority.urgent : ONYX.priority.medium, flexShrink: 0 }} />
                            <Typography sx={{ color: "text.primary", fontSize: 12, fontWeight: 500, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={task.summary}>
                              {task.summary}
                            </Typography>
                            <Typography sx={{ color: "text.tertiary", fontSize: 10.5, flexShrink: 0 }}>{formatTaskDate(task.updatedAt)}</Typography>
                          </Box>
                          {task.details ? (
                            <Typography onClick={() => setExpandedTasks((prev) => ({ ...prev, [task.id]: !prev[task.id] }))} sx={{ color: "text.secondary", fontSize: 11, mt: 0.3, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: showDetails ? "unset" : 1 }}>
                              {task.details}
                            </Typography>
                          ) : null}

                          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
                            <Button disabled={isBusy} onClick={() => void handleTaskAction(task, "run")} size="small" sx={{
                              color: (theme) => theme.palette.mode === "dark" ? "#d1fae5" : ONYX.status.success,
                              borderColor: (theme) => theme.palette.mode === "dark" ? "rgba(22,163,74,0.4)" : "rgba(22,163,74,0.3)",
                              border: "1px solid", backgroundColor: (theme) => theme.palette.mode === "dark" ? "transparent" : "rgba(22,163,74,0.08)",
                              textTransform: "none", minWidth: 0, minHeight: 0, px: 0.9, py: 0.2, fontWeight: 600, fontSize: 11, lineHeight: 1.5,
                              "&:hover": { borderColor: ONYX.status.success, backgroundColor: "rgba(22,163,74,0.12)" },
                            }}>Run</Button>
                            <Button disabled={isBusy} onClick={() => void handleTaskAction(task, "input")} size="small" sx={{
                              color: (theme) => theme.palette.mode === "dark" ? ONYX.dark.textSecondary : ONYX.light.textSecondary,
                              borderColor: (theme) => theme.palette.mode === "dark" ? ONYX.dark.borderStrong : ONYX.light.borderStrong,
                              border: "1px solid", backgroundColor: "transparent",
                              textTransform: "none", minWidth: 0, minHeight: 0, px: 0.9, py: 0.2, fontWeight: 500, fontSize: 11, lineHeight: 1.5,
                              "&:hover": { borderColor: ONYX.black, backgroundColor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(17,17,24,0.06)" },
                            }}>Add Input</Button>
                            <Button disabled={isBusy} onClick={() => void handleTaskAction(task, "dismiss")} size="small" sx={{
                              color: (theme) => theme.palette.mode === "dark" ? "#fca5a5" : ONYX.status.error,
                              borderColor: (theme) => theme.palette.mode === "dark" ? "rgba(220,38,38,0.35)" : "rgba(220,38,38,0.25)",
                              border: "1px solid", backgroundColor: (theme) => theme.palette.mode === "dark" ? "transparent" : "rgba(220,38,38,0.06)",
                              textTransform: "none", minWidth: 0, minHeight: 0, px: 0.9, py: 0.2, fontWeight: 500, fontSize: 11, lineHeight: 1.5,
                              "&:hover": { borderColor: ONYX.status.error, backgroundColor: "rgba(220,38,38,0.1)" },
                            }}>Dismiss</Button>
                            {isBusy ? <CircularProgress size={13} sx={{ color: ONYX.light.iconDefault, ml: 0.25, alignSelf: "center" }} /> : null}
                          </Box>
                        </Box>
                      );
                    })
                  )}
                </Box>
              </Collapse>
            </Box>

            {/* ── Footer hint (hidden once chatting) ── */}
            {!hasConversation ? (
              <Typography sx={{ color: "text.tertiary", fontSize: 10.5, textAlign: "center", pt: 0.5, flexShrink: 0 }}>
                Press ESC to close &nbsp;|&nbsp; / to toggle
              </Typography>
            ) : null}
          </Box>
        </Box>
      </Fade>
    </Modal>
  );
}

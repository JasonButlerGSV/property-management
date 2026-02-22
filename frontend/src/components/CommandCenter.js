import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import KeyboardRoundedIcon from "@mui/icons-material/KeyboardRounded";
import PendingActionsRoundedIcon from "@mui/icons-material/PendingActionsRounded";
import {
  Box,
  Button,
  CircularProgress,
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
import OnyxLogo from "./OnyxLogo";

const OVERLAY_Z_INDEX = 1400;
const PENDING_STATUSES = new Set(["pending", "awaiting_input", "running"]);

const parseList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.results)) return payload.results;
  return [];
};

const normalizeStatus = (status) => {
  const normalized = `${status || ""}`.toLowerCase();
  if (normalized === "needs_input") return "awaiting_input";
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
    return {
      type: "data",
      title: payload?.title || "Result",
      data: responseData,
      text: responseText,
    };
  }

  if (actionText && /done|completed|approved|execut|queued|updated|sent|created/i.test(actionText)) {
    return {
      type: "done",
      text: actionText,
    };
  }

  if (actionText && tasksCreated.length > 0) {
    return {
      type: "done",
      text: actionText,
    };
  }

  return {
    type: "text",
    text: responseText || "Request processed.",
  };
};

function AssistantBubble({ entry }) {
  if (entry.type === "done") {
    return (
      <Box
        sx={{
          border: "1px solid rgba(16, 185, 129, 0.45)",
          backgroundColor: "rgba(16, 185, 129, 0.12)",
          color: "#86efac",
          borderRadius: 1.5,
          px: 1.2,
          py: 1,
          display: "inline-flex",
          alignItems: "center",
          gap: 0.75,
          maxWidth: "100%",
          fontSize: 13,
        }}
      >
        <CheckCircleRoundedIcon sx={{ fontSize: 16 }} />
        <span>{`Done: ${entry.text}`}</span>
      </Box>
    );
  }

  if (entry.type === "data") {
    const objectRows = Object.entries(entry.data || {}).slice(0, 10);
    return (
      <Box
        sx={{
          border: "1px solid rgba(124, 58, 237, 0.35)",
          backgroundColor: "rgba(124, 58, 237, 0.09)",
          borderRadius: 1.5,
          px: 1.2,
          py: 1,
          maxWidth: "100%",
          width: "100%",
        }}
      >
        <Typography sx={{ color: "#c4b5fd", fontWeight: 600, fontSize: 12.5, mb: 0.7 }}>{entry.title}</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 0.75 }}>
          {objectRows.map(([key, value]) => (
            <Box
              key={key}
              sx={{
                borderRadius: 1,
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: (theme) =>
                  theme.palette.mode === "dark" ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)",
                px: 0.9,
                py: 0.7,
              }}
            >
              <Typography sx={{ color: "text.secondary", fontSize: 11 }}>{prettyLabel(key)}</Typography>
              <Typography sx={{ color: "text.primary", fontSize: 12.5, fontWeight: 500, mt: 0.15 }}>
                {typeof value === "string" || typeof value === "number" || typeof value === "boolean"
                  ? `${value}`
                  : JSON.stringify(value)}
              </Typography>
            </Box>
          ))}
        </Box>
        {entry.text ? <Typography sx={{ color: "#ddd6fe", fontSize: 12.5, mt: 0.75 }}>{entry.text}</Typography> : null}
      </Box>
    );
  }

  if (entry.type === "error") {
    return (
      <Box
        sx={{
          border: "1px solid rgba(239, 68, 68, 0.4)",
          backgroundColor: "rgba(239, 68, 68, 0.14)",
          color: "#fecaca",
          borderRadius: 1.5,
          px: 1.2,
          py: 1,
          display: "inline-flex",
          alignItems: "center",
          gap: 0.75,
          maxWidth: "100%",
          fontSize: 13,
        }}
      >
        <ErrorOutlineRoundedIcon sx={{ fontSize: 16 }} />
        <span>{entry.text}</span>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: "divider",
        backgroundColor: (theme) => (theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)"),
        color: "text.primary",
        borderRadius: 1.5,
        px: 1.2,
        py: 1,
        maxWidth: "100%",
        fontSize: 13,
        whiteSpace: "pre-wrap",
      }}
    >
      {entry.text}
    </Box>
  );
}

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
  const [dismissingTaskId, setDismissingTaskId] = useState(null);
  const inputRef = useRef(null);
  const messageListRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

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
    if (typeof onPendingTasksChange === "function") {
      onPendingTasksChange(loaded);
    }
    return normalized;
  }, [onPendingTasksChange, onRefreshPendingTasks]);

  const appendHistory = useCallback(
    (entry) => {
      if (typeof setCommandHistory !== "function") return;
      setCommandHistory((previous) => [...(Array.isArray(previous) ? previous : []), entry]);
    },
    [setCommandHistory]
  );

  const setBusy = (taskId, busy) => {
    setTaskBusy((previous) => {
      if (busy) return { ...previous, [taskId]: true };
      const next = { ...previous };
      delete next[taskId];
      return next;
    });
  };

  const markTaskLocallyDone = (taskId) => {
    setTaskRows((previous) => previous.filter((task) => task.id !== taskId));
  };

  const handleTaskAction = useCallback(
    async (task, action) => {
      if (!task?.id) return;
      setBusy(task.id, true);

      try {
        if (action === "run") {
          await approveAgentTask(task.id);
          await executeAgentTask(task.id);
          appendHistory({
            id: getEntryId("assistant"),
            role: "assistant",
            type: "done",
            text: task.summary,
            createdAt: new Date().toISOString(),
          });
        } else if (action === "input") {
          await provideAgentTaskInput(task.id, {
            input: "Executed from command center overlay. Confirming completion.",
          });
          await executeAgentTask(task.id);
          appendHistory({
            id: getEntryId("assistant"),
            role: "assistant",
            type: "done",
            text: `${task.summary} (with input)`,
            createdAt: new Date().toISOString(),
          });
        } else {
          setDismissingTaskId(task.id);
          await dismissAgentTask(task.id);
          await new Promise((resolve) => setTimeout(resolve, 400));
          appendHistory({
            id: getEntryId("assistant"),
            role: "assistant",
            type: "done",
            text: `Dismissed: ${task.summary}`,
            createdAt: new Date().toISOString(),
          });
          setDismissingTaskId(null);
        }
        markTaskLocallyDone(task.id);
        window.dispatchEvent(new Event("onyx-tasks-updated"));
        await syncPendingTasks();
      } catch (error) {
        appendHistory({
          id: getEntryId("assistant"),
          role: "assistant",
          type: "error",
          text: error?.response?.data?.detail || "Could not apply that task action.",
          createdAt: new Date().toISOString(),
        });
        await syncPendingTasks();
      } finally {
        if (action === "dismiss") {
          setDismissingTaskId(null);
        }
        setBusy(task.id, false);
      }
    },
    [appendHistory, syncPendingTasks]
  );

  const handleSend = useCallback(
    async (messageText) => {
      const trimmed = `${messageText ?? inputValue}`.trim();
      if (!trimmed || isProcessing) return;

      appendHistory({
        id: getEntryId("user"),
        role: "user",
        type: "text",
        text: trimmed,
        createdAt: new Date().toISOString(),
      });
      setInputValue("");
      setIsProcessing(true);

      try {
        const response = await agentChat(trimmed);
        const payload = response?.data || {};
        const formatted = formatResponse(payload);
        appendHistory({
          id: getEntryId("assistant"),
          role: "assistant",
          createdAt: new Date().toISOString(),
          ...formatted,
        });

        if (Array.isArray(payload?.tasks_created) && payload.tasks_created.length > 0) {
          window.dispatchEvent(new Event("onyx-tasks-updated"));
        }
        await syncPendingTasks();
      } catch (error) {
        appendHistory({
          id: getEntryId("assistant"),
          role: "assistant",
          type: "error",
          text: error?.response?.data?.detail || "Onyx could not process that command.",
          createdAt: new Date().toISOString(),
        });
      } finally {
        setIsProcessing(false);
      }
    },
    [appendHistory, inputValue, isProcessing, syncPendingTasks]
  );

  useEffect(() => {
    if (!open || !queuedCommand || isProcessing) return;
    setInputValue(queuedCommand);
    const timer = setTimeout(() => {
      void (async () => {
        await handleSend(queuedCommand);
        if (typeof onConsumeQueuedCommand === "function") {
          onConsumeQueuedCommand();
        }
      })();
    }, 60);
    return () => clearTimeout(timer);
  }, [open, queuedCommand, isProcessing, handleSend, onConsumeQueuedCommand]);

  useEffect(() => {
    if (!open) {
      // MUI Modal sometimes fails to restore body scroll
      document.body.style.overflow = "";
      document.body.style.paddingRight = "";
    }
    return () => {
      document.body.style.overflow = "";
      document.body.style.paddingRight = "";
    };
  }, [open]);

  const quickActions = useMemo(() => buildQuickActions(taskRows), [taskRows]);
  const pendingCount = taskRows.length;
  const hasConversation = Array.isArray(commandHistory) && commandHistory.length > 0;
  const isTyping = inputValue.trim().length > 0 && !hasConversation;

  return (
    <Modal
      open={Boolean(open)}
      onClose={onClose}
      closeAfterTransition
      disableAutoFocus
      disableScrollLock
      sx={{
        zIndex: OVERLAY_Z_INDEX,
        "@keyframes commandAmbientDrift": {
          "0%": { transform: "translate3d(-2%, -1%, 0) scale(1)" },
          "50%": { transform: "translate3d(1%, 2%, 0) scale(1.03)" },
          "100%": { transform: "translate3d(-1%, 1%, 0) scale(1.01)" },
        },
        "@keyframes commandPanelIn": {
          "0%": { opacity: 0, transform: "scale(0.97)" },
          "100%": { opacity: 1, transform: "scale(1)" },
        },
        "@keyframes commandPanelOut": {
          "0%": { opacity: 1, transform: "scale(1)" },
          "100%": { opacity: 0, transform: "scale(0.985)" },
        },
      }}
    >
      <Fade in={Boolean(open)} timeout={{ enter: 200, exit: 150 }}>
        <Box
          sx={{
            position: "fixed",
            inset: 0,
            px: { xs: 1.4, md: 2.4 },
            py: { xs: 2.4, md: 4 },
            background: (theme) => (theme.palette.mode === "dark" ? "rgba(0,0,0,0.7)" : "rgba(0,0,0,0.3)"),
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            overflowY: "auto",
          }}
        >
          <Box
            aria-hidden="true"
            sx={{
              position: "fixed",
              inset: 0,
              pointerEvents: "none",
              opacity: 0.35,
              background:
                "radial-gradient(400px 280px at 20% 20%, rgba(124,58,237,0.08), transparent 70%), radial-gradient(360px 240px at 85% 70%, rgba(124,58,237,0.06), transparent 72%)",
              animation: "commandAmbientDrift 18s ease-in-out infinite alternate",
            }}
          />
          <Box
            onClick={(event) => event.stopPropagation()}
            sx={{
              position: "relative",
              width: "100%",
              maxWidth: 800,
              mt: { xs: "8vh", md: "20vh" },
              mx: "auto",
              border: "1px solid",
              borderColor: "divider",
              backgroundColor: (theme) => (theme.palette.mode === "dark" ? "rgba(14, 14, 24, 0.78)" : "#ffffff"),
              borderRadius: 2.2,
              boxShadow: "0 0 100px rgba(124, 58, 237, 0.15)",
              px: { xs: 1.4, md: 2.2 },
              py: { xs: 1.5, md: 2.1 },
              transform: "scale(1)",
              transition: "transform 200ms ease, opacity 200ms ease",
              animation: open ? "commandPanelIn 200ms ease-out" : "commandPanelOut 150ms ease-in",
              maxHeight: { xs: "82vh", md: "75vh" },
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              gap: 1.25,
            }}
          >
            <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
              <OnyxLogo variant="baseline" size="small" showLabel={false} title="Onyx" />
              <Typography
                sx={{
                  color: "text.primary",
                  fontSize: { xs: 14, md: 16 },
                  fontWeight: 600,
                  letterSpacing: "0.01em",
                }}
              >
                Command Center
              </Typography>
            </Box>

            <Box
              sx={{
                borderRadius: 1.4,
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: (theme) =>
                  theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
              }}
            >
              <TextField
                inputRef={inputRef}
                fullWidth
                value={inputValue}
                onChange={(event) => setInputValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Ask Onyx anything or give a command..."
                autoComplete="off"
                variant="standard"
                InputProps={{
                  disableUnderline: true,
                  sx: {
                    px: 1.6,
                    py: 1.35,
                    color: "text.primary",
                    fontSize: { xs: 14, md: 17 },
                    borderBottom: "1px solid rgba(124,58,237,0.25)",
                    transition: "border-color 180ms ease, box-shadow 180ms ease",
                    "&.Mui-focused": {
                      borderBottomColor: "rgba(124,58,237,0.75)",
                      boxShadow: "inset 0 -2px 0 rgba(124,58,237,0.45)",
                    },
                    "& .MuiInputBase-input::placeholder": {
                      color: "text.secondary",
                      opacity: 1,
                    },
                  },
                }}
              />
            </Box>

            {isProcessing ? (
              <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1, color: "text.secondary", fontSize: 12.5 }}>
                <CircularProgress size={15} sx={{ color: "#7c3aed" }} />
                <span>Onyx is thinking...</span>
              </Box>
            ) : null}

            {hasConversation ? (
              <Box
                ref={messageListRef}
                sx={{
                  borderTop: "1px solid",
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  py: 1.1,
                  display: "flex",
                  flexDirection: "column",
                  gap: 0.95,
                  overflowY: "auto",
                  maxHeight: { xs: "28vh", md: "24vh" },
                }}
              >
                {commandHistory.map((entry) => (
                  <Box
                    key={entry.id || getEntryId("row")}
                    sx={{
                      display: "flex",
                      justifyContent: entry.role === "user" ? "flex-end" : "flex-start",
                    }}
                  >
                    {entry.role === "user" ? (
                      <Box
                        sx={{
                          borderRadius: "12px 12px 2px 12px",
                          backgroundColor: "rgba(124, 58, 237, 0.4)",
                          border: "1px solid rgba(124, 58, 237, 0.5)",
                          color: "#f5f3ff",
                          px: 1.1,
                          py: 0.9,
                          fontSize: 13,
                          maxWidth: "92%",
                          whiteSpace: "pre-wrap",
                        }}
                      >
                        {entry.text}
                      </Box>
                    ) : (
                      <Box sx={{ width: "100%", maxWidth: "94%" }}>
                        <AssistantBubble entry={entry} />
                      </Box>
                    )}
                  </Box>
                ))}
              </Box>
            ) : null}

            {!hasConversation ? (
              <Box
                sx={{
                  opacity: isTyping ? 0.25 : 1,
                  transform: isTyping ? "translateY(-3px)" : "translateY(0)",
                  transition: "opacity 180ms ease, transform 180ms ease",
                }}
              >
                <Typography sx={{ color: "text.secondary", fontSize: 12.5, mb: 0.75 }}>Quick actions</Typography>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                  {quickActions.map((suggestion) => (
                    <Button
                      key={suggestion}
                      onClick={() => {
                        setInputValue(suggestion);
                        void handleSend(suggestion);
                      }}
                      variant="outlined"
                      size="small"
                      startIcon={<KeyboardRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{
                        color: "text.primary",
                        borderColor: "rgba(124,58,237,0.45)",
                        backgroundColor: (theme) =>
                          theme.palette.mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(124,58,237,0.08)",
                        textTransform: "none",
                        "&:hover": {
                          borderColor: "rgba(124,58,237,0.75)",
                          backgroundColor: "rgba(124,58,237,0.16)",
                        },
                      }}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </Box>
              </Box>
            ) : null}

            <Box
              sx={{
                borderTop: "1px solid",
                borderColor: "divider",
                pt: 1.05,
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                overflow: "hidden",
                gap: 0.85,
              }}
            >
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
                <Typography sx={{ color: "text.secondary", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 0.6 }}>
                  <PendingActionsRoundedIcon sx={{ fontSize: 14 }} />
                  Recent tasks
                </Typography>
                <Typography sx={{ color: "#c4b5fd", fontWeight: 600, fontSize: 12 }}>{`${pendingCount} pending`}</Typography>
              </Box>

                        <Box sx={{ overflowY: "auto", maxHeight: { xs: "26vh", md: "24vh" }, pr: 0.3 }}>
                {taskRows.length === 0 ? (
                  <Typography sx={{ color: "text.secondary", fontSize: 12.5, py: 1 }}>No pending tasks right now.</Typography>
                ) : (
                  taskRows.map((task) => {
                    const isBusy = Boolean(taskBusy[task.id]);
                    const isUrgent = task.priority === "high" || /overdue|urgent|leak/i.test(`${task.summary} ${task.details}`);
                    const showDetails = Boolean(expandedTasks[task.id]);
                    const isTaskDismissing = dismissingTaskId === task.id;
                    const taskCardStyles = {
                      borderRadius: 1.3,
                      border: "1px solid",
                      borderColor: "divider",
                      backgroundColor: (theme) =>
                        theme.palette.mode === "dark" ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)",
                      px: 1,
                      py: 0.8,
                      mb: 0.75,
                    };
                    return (
                    <Box
                      key={task.id}
                      sx={{
                        ...taskCardStyles,
                        ...(isTaskDismissing && {
                          animation: "taskDismissCC 0.4s ease-out forwards",
                          "@keyframes taskDismissCC": {
                            "0%": { opacity: 1, transform: "translateX(0)", background: "transparent" },
                            "25%": { background: "rgba(239, 68, 68, 0.1)" },
                            "100%": { opacity: 0, transform: "translateX(-50px)", maxHeight: 0 },
                          },
                        }),
                      }}
                    >
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
                          <Box sx={{ width: 9, height: 9, borderRadius: "50%", backgroundColor: isUrgent ? "#ef4444" : "#f59e0b" }} />
                          <Typography sx={{ color: "text.primary", fontSize: 12.8, fontWeight: 500, flex: 1 }} title={task.summary}>
                            {task.summary}
                          </Typography>
                          <Typography sx={{ color: "text.secondary", fontSize: 11 }}>{formatTaskDate(task.updatedAt)}</Typography>
                        </Box>
                        {task.details ? (
                          <Typography
                            onClick={() => setExpandedTasks((previous) => ({ ...previous, [task.id]: !previous[task.id] }))}
                            sx={{
                              color: "text.secondary",
                              fontSize: 12,
                              mt: 0.45,
                              cursor: "pointer",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              display: "-webkit-box",
                              WebkitBoxOrient: "vertical",
                              WebkitLineClamp: showDetails ? "unset" : 1,
                            }}
                          >
                            {task.details}
                          </Typography>
                        ) : null}
                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6, mt: 0.75 }}>
                          <Button
                            disabled={isBusy}
                            onClick={() => void handleTaskAction(task, "run")}
                            size="small"
                            sx={(theme) =>
                              theme.palette.mode === "dark"
                                ? {
                                    color: "#d1fae5",
                                    borderColor: "rgba(16,185,129,0.5)",
                                    border: "1px solid",
                                    textTransform: "none",
                                    minWidth: 0,
                                    px: 1.1,
                                    "&:hover": { borderColor: "#10b981", backgroundColor: "rgba(16,185,129,0.12)" },
                                  }
                                : {
                                    backgroundColor: "rgba(34, 197, 94, 0.15)",
                                    color: "#16a34a",
                                    border: "1px solid rgba(34, 197, 94, 0.3)",
                                    textTransform: "none",
                                    minWidth: 0,
                                    px: 1.1,
                                    "&:hover": { borderColor: "#10b981", backgroundColor: "rgba(16,185,129,0.12)" },
                                  }
                            }
                          >
                            Run
                          </Button>
                          <Button
                            disabled={isBusy}
                            onClick={() => void handleTaskAction(task, "input")}
                            size="small"
                            sx={(theme) =>
                              theme.palette.mode === "dark"
                                ? {
                                    color: "#e9d5ff",
                                    borderColor: "rgba(124,58,237,0.45)",
                                    border: "1px solid",
                                    textTransform: "none",
                                    minWidth: 0,
                                    px: 1.1,
                                    "&:hover": { borderColor: "#7c3aed", backgroundColor: "rgba(124,58,237,0.12)" },
                                  }
                                : {
                                    backgroundColor: "rgba(124, 58, 237, 0.12)",
                                    color: "#7c3aed",
                                    border: "1px solid rgba(124, 58, 237, 0.3)",
                                    textTransform: "none",
                                    minWidth: 0,
                                    px: 1.1,
                                    "&:hover": { borderColor: "#7c3aed", backgroundColor: "rgba(124,58,237,0.12)" },
                                  }
                            }
                          >
                            Add Input
                          </Button>
                          <Button
                            disabled={isBusy}
                            onClick={() => void handleTaskAction(task, "dismiss")}
                            size="small"
                            sx={(theme) =>
                              theme.palette.mode === "dark"
                                ? {
                                    color: "#fca5a5",
                                    borderColor: "rgba(239,68,68,0.45)",
                                    border: "1px solid",
                                    textTransform: "none",
                                    minWidth: 0,
                                    px: 1.1,
                                    "&:hover": { borderColor: "#ef4444", backgroundColor: "rgba(239,68,68,0.12)" },
                                  }
                                : {
                                    backgroundColor: "rgba(239, 68, 68, 0.12)",
                                    color: "#dc2626",
                                    border: "1px solid rgba(239, 68, 68, 0.3)",
                                    textTransform: "none",
                                    minWidth: 0,
                                    px: 1.1,
                                    "&:hover": { borderColor: "#ef4444", backgroundColor: "rgba(239,68,68,0.12)" },
                                  }
                            }
                          >
                            Dismiss
                          </Button>
                          {isBusy ? <CircularProgress size={13} sx={{ color: "#c4b5fd", ml: 0.25, alignSelf: "center" }} /> : null}
                        </Box>
                      </Box>
                    );
                  })
                )}
              </Box>
            </Box>

            <Typography sx={{ color: "text.secondary", fontSize: 11.5, textAlign: "center" }}>
              Press ESC to close | / to toggle
            </Typography>
          </Box>
        </Box>
      </Fade>
    </Modal>
  );
}

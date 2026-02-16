import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  CircularProgress,
  Divider,
  Snackbar,
  Typography,
} from "@mui/material";
import { keyframes } from "@mui/system";
import {
  BarChart,
  Build,
  Check,
  CreditCard,
  HomeWork,
  PersonAdd,
  PlayArrow,
  Receipt,
  Replay,
} from "@mui/icons-material";
import { Navigate, useNavigate } from "react-router-dom";
import {
  approveAgentTask,
  dismissAgentTask,
  executeAgentTask,
  getAgentSkills,
  getAgentTaskSummary,
  getAgentTasks,
  getNotifications,
  provideAgentTaskInput,
  runAgentSkill,
} from "../services/api";
import { useUser } from "../services/userContext";

const C = {
  bg: "#09090b",
  surface: "#111113",
  surfaceHover: "#1c1c1f",
  border: "#222225",
  borderSubtle: "#1a1a1d",
  purple: "#8b5cf6",
  purpleDim: "rgba(139, 92, 246, 0.08)",
  purpleBorder: "rgba(139, 92, 246, 0.15)",
  green: "#4ade80",
  greenDim: "rgba(74, 222, 128, 0.08)",
  greenBorder: "rgba(74, 222, 128, 0.15)",
  amber: "#fbbf24",
  amberDim: "rgba(251, 191, 36, 0.08)",
  amberBorder: "rgba(251, 191, 36, 0.15)",
  red: "#f87171",
  blue: "#60a5fa",
  white: "#e4e4e7",
  text: "#e4e4e7",
  textSub: "#71717a",
  textFaint: "#3f3f46",
};

const DOT_PULSE = keyframes`
  0%, 100% { transform: scale(1); opacity: 0.25; }
  50% { transform: scale(1.8); opacity: 0; }
`;

function timeAgo(dateString) {
  const now = new Date();
  const date = new Date(dateString);
  const seconds = Math.floor((now - date) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
}

function parseList(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.results)) return payload.results;
  return [];
}

function normalizeTaskStatus(raw) {
  const status = `${raw || ""}`.toLowerCase();
  if (status === "awaiting_input" || status === "needs_input") return "needs_input";
  if (status === "executing" || status === "approved") return "running";
  if (status === "dismissed") return "completed";
  return status || "pending";
}

function normalizeTaskSkill(name, type) {
  const raw = `${type || name || ""}`.toLowerCase();
  if (raw.includes("leasing") || raw.includes("compliance")) return "LEA";
  if (raw.includes("maintenance")) return "MNT";
  if (raw.includes("bookkeeping") || raw.includes("accounting") || raw.includes("collections")) return "ACC";
  if (raw.includes("lea")) return "LEA";
  if (raw.includes("mnt")) return "MNT";
  if (raw.includes("acc")) return "ACC";
  return "ACC";
}

function getSkillBadge(code) {
  if (code === "LEA") {
    return {
      label: "LEA",
      color: C.blue,
      bg: "rgba(96,165,250,0.1)",
      border: "rgba(96,165,250,0.15)",
    };
  }
  if (code === "MNT") {
    return {
      label: "MNT",
      color: C.green,
      bg: "rgba(74,222,128,0.1)",
      border: "rgba(74,222,128,0.15)",
    };
  }
  return {
    label: "ACC",
    color: C.purple,
    bg: "rgba(139,92,246,0.1)",
    border: "rgba(139,92,246,0.15)",
  };
}

function taskRowVisual(status) {
  if (status === "running") {
    return {
      dot: C.green,
      pulse: true,
      opacity: 1,
      rowHover: C.surfaceHover,
      titleColor: C.text,
      strike: false,
    };
  }
  if (status === "needs_input") {
    return {
      dot: C.amber,
      pulse: true,
      opacity: 1,
      rowHover: C.surfaceHover,
      titleColor: C.text,
      strike: false,
    };
  }
  if (status === "completed") {
    return {
      dot: C.white,
      pulse: false,
      opacity: 0.35,
      rowHover: "transparent",
      titleColor: C.textFaint,
      strike: true,
    };
  }
  if (status === "failed") {
    return {
      dot: C.red,
      pulse: false,
      opacity: 0.55,
      rowHover: C.surfaceHover,
      titleColor: C.red,
      strike: false,
    };
  }
  return {
    dot: C.textFaint,
    pulse: false,
    opacity: 1,
    rowHover: C.surfaceHover,
    titleColor: C.text,
    strike: false,
  };
}

const STATUS_ORDER = {
  running: 0,
  executing: 0,
  needs_input: 1,
  awaiting_input: 1,
  pending: 2,
  failed: 3,
  completed: 4,
  dismissed: 5,
};

function Dashboard() {
  const navigate = useNavigate();
  const { isLandlord, isTenant, role, loading: userLoading } = useUser();

  const [tasks, setTasks] = useState([]);
  const [skills, setSkills] = useState([]);
  const [activities, setActivities] = useState([]);
  const [taskLoading, setTaskLoading] = useState(true);
  const [activityLoading, setActivityLoading] = useState(true);
  const [taskFilter, setTaskFilter] = useState("all");
  const [rowBusy, setRowBusy] = useState({});
  const [runAllLoading, setRunAllLoading] = useState(false);
  const [lastScanAt, setLastScanAt] = useState(null);
  const [toastMessage, setToastMessage] = useState("");

  useEffect(() => {
    if (document.getElementById("onyx-dashboard-fonts")) return;
    const link = document.createElement("link");
    link.id = "onyx-dashboard-fonts";
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap";
    document.head.appendChild(link);
  }, []);

  const normalizeTask = useCallback((task) => {
    const normalizedStatus = normalizeTaskStatus(task?.status);
    const skillCode = normalizeTaskSkill(task?.skill_name, task?.skill_type);
  return {
    ...task,
    status: normalizedStatus,
    skillCode,
    title: task?.title || task?.description || "Unnamed task",
    createdAt: task?.created_at || task?.updated_at || new Date().toISOString(),
    prompt: task?.input_prompt || task?.proposed_action?.input_prompt || "",
    promptTask: normalizedStatus === "needs_input",
  };
}, []);

  const loadTasks = useCallback(async () => {
    try {
      const tasksResponse = await getAgentTasks();
      await getAgentTaskSummary();
      const list = parseList(tasksResponse.data).map((task) => normalizeTask(task));
      setTasks(list);
    } catch (error) {
      console.error("Failed to load tasks", error);
      setTasks([]);
    } finally {
      setTaskLoading(false);
    }
  }, [normalizeTask]);

  const loadNotifications = useCallback(async () => {
    try {
      const response = await getNotifications();
      const list = parseList(response.data).slice(0, 12);
      setActivities(list);
    } catch (error) {
      console.error("Failed to load notifications", error);
      setActivities([]);
    } finally {
      setActivityLoading(false);
    }
  }, []);

  const loadSkills = useCallback(async () => {
    try {
      const response = await getAgentSkills();
      const list = parseList(response.data);
      setSkills(list);
      return list;
    } catch (error) {
      console.error("Failed to load skills", error);
      return [];
    }
  }, []);

  const loadDashboardData = useCallback(async () => {
    setTaskLoading(true);
    setActivityLoading(true);
    await Promise.all([loadTasks(), loadNotifications(), loadSkills()]);
  }, [loadTasks, loadNotifications, loadSkills]);

  useEffect(() => {
    if (!isLandlord) return;
    loadDashboardData();
  }, [isLandlord, loadDashboardData]);

  useEffect(() => {
    if (!isLandlord) return;
    const timer = setInterval(() => {
      loadTasks();
    }, 30000);
    return () => clearInterval(timer);
  }, [isLandlord, loadTasks]);

  useEffect(() => {
    if (!isLandlord) return;
    const onTasksUpdated = () => {
      loadTasks();
    };
    window.addEventListener("onyx-tasks-updated", onTasksUpdated);
    return () => window.removeEventListener("onyx-tasks-updated", onTasksUpdated);
  }, [isLandlord, loadTasks]);

  const setTaskBusy = (id, busy) => {
    setRowBusy((prev) => {
      if (busy) {
        return { ...prev, [id]: true };
      }
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const filteredTasks = useMemo(() => {
    if (taskFilter === "all") return tasks;
    if (taskFilter === "active") {
      return tasks.filter((task) => task.status !== "completed" && task.status !== "failed");
    }
    return tasks.filter((task) => task.skillCode === taskFilter);
  }, [tasks, taskFilter]);

  const sortedTasks = useMemo(() => {
    return [...filteredTasks].sort((a, b) => {
      const orderA = STATUS_ORDER[a.status] ?? 3;
      const orderB = STATUS_ORDER[b.status] ?? 3;
      if (orderA !== orderB) return orderA - orderB;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }, [filteredTasks]);

  const counts = useMemo(() => {
    const pending = tasks.filter((task) => task.status === "pending").length;
    const running = tasks.filter((task) => task.status === "running").length;
    const completed = tasks.filter((task) => task.status === "completed").length;
    const failed = tasks.filter((task) => task.status === "failed").length;
    return { pending, running, completed, failed };
  }, [tasks]);

  const lastScanLabel = lastScanAt ? `Last scan: ${timeAgo(lastScanAt.toISOString())}` : "Last scan: --";
  const runTask = async (id) => {
    setTaskBusy(id, true);
    try {
      setTasks((previous) =>
        previous.map((task) => (task.id === id ? { ...task, status: "executing" } : task))
      );
      await approveAgentTask(id);
      const response = await executeAgentTask(id);
      const resultMessage = response?.data?.result?.message || response?.data?.message;
      if (resultMessage) {
        setToastMessage(resultMessage);
      }
      await loadTasks();
    } catch (error) {
      console.error("Failed to run task", error);
      await loadTasks();
      setToastMessage("Could not run that task.");
    } finally {
      setTaskBusy(id, false);
    }
  };

  const dismissTask = async (id) => {
    setTaskBusy(id, true);
    try {
      await dismissAgentTask(id);
      setTasks((prev) => prev.filter((task) => task.id !== id));
    } catch (error) {
      console.error("Failed to dismiss task", error);
      await loadTasks();
    } finally {
      setTaskBusy(id, false);
    }
  };

  const respondTask = async (id, response) => {
    setTaskBusy(id, true);
    try {
      await provideAgentTaskInput(id, { input: response });
      if (response === "yes") {
        const executeResponse = await executeAgentTask(id);
        const resultMessage = executeResponse?.data?.result?.message || executeResponse?.data?.message;
        if (resultMessage) {
          setToastMessage(resultMessage);
        }
      }
      await loadTasks();
    } catch (error) {
      console.error("Failed to respond to task", error);
      await loadTasks();
    } finally {
      setTaskBusy(id, false);
    }
  };

  const retryTask = async (id) => {
    setTaskBusy(id, true);
    try {
      setTasks((previous) =>
        previous.map((task) => (task.id === id ? { ...task, status: "executing" } : task))
      );
      let response = null;
      try {
        response = await executeAgentTask(id);
      } catch {
        await approveAgentTask(id);
        response = await executeAgentTask(id);
      }
      const resultMessage = response?.data?.result?.message || response?.data?.message;
      if (resultMessage) {
        setToastMessage(resultMessage);
      }
      await loadTasks();
    } catch (error) {
      console.error("Failed to retry task", error);
      await loadTasks();
      setToastMessage("Could not retry that task.");
    } finally {
      setTaskBusy(id, false);
    }
  };

  const runAll = async () => {
    if (runAllLoading) return;
    const runOrder = ["LEA", "MNT", "ACC"];
    let totalNewTasks = 0;
    const failedScans = [];

    setRunAllLoading(true);
    try {
      setToastMessage("");
      const loadedSkills = skills.length ? skills : await loadSkills();
      const skillByCode = {};
      parseList(loadedSkills).forEach((skill) => {
        const code = normalizeTaskSkill(skill?.name, skill?.skill_type);
        if (!skillByCode[code]) {
          skillByCode[code] = skill;
        }
      });

      for (const code of runOrder) {
        const skill = skillByCode[code];
        if (skill?.id) {
          try {
            const response = await runAgentSkill(skill.id);
            const scanResult = parseList(response?.data?.tasks_created);
            const createdCount =
              Number.isInteger(response?.data?.tasks_created_count) && response.data.tasks_created_count >= 0
                ? response.data.tasks_created_count
                : scanResult.length;
            totalNewTasks += createdCount;
          } catch (error) {
            console.error(`Failed to run ${code} scan`, error);
            failedScans.push(code);
          } finally {
            await loadTasks();
          }
        } else {
          failedScans.push(code);
        }
      }

      setLastScanAt(new Date());
      const failNote = failedScans.length ? ` Errors: ${failedScans.join(", ")}` : "";
      if (failedScans.length > 0) {
        setToastMessage(`Scan completed with errors.${failNote} ${totalNewTasks} new tasks found`);
      } else {
        setToastMessage(`Scan complete - ${totalNewTasks} new tasks found`);
      }
    } catch (error) {
      console.error("Failed to run all skills", error);
      setToastMessage("Scan failed. Please try again.");
    } finally {
      setRunAllLoading(false);
    }
  };

  const handleQuickAction = (action) => {
    if (action === "payment") {
      navigate("/payments/new");
      return;
    }
    if (action === "bill") {
      navigate("/accounting/expenses/new");
      return;
    }
    if (action === "tenant") {
      navigate("/tenants/new");
      return;
    }
    if (action === "request") {
      navigate("/maintenance/new");
      return;
    }
    if (action === "reports") {
      navigate("/accounting/reports");
      return;
    }
    if (action === "properties") {
      navigate("/properties");
    }
  };

  const openOnyxChat = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("onyx-open-chat"));
    }
  };

  const notifDotColor = (notification) => {
    const type = `${notification?.notification_type || notification?.type || ""}`.toLowerCase();
    const search = `${notification?.title || ""} ${notification?.message || ""}`.toLowerCase();
    if (type === "rent_due") return C.green;
    if (type === "rent_overdue") return C.red;
    if (type === "lease_expiring") return C.purple;
    if (type === "maintenance_update") return C.amber;
    if (search.includes("application") || search.includes("lease") || search.includes("tenant")) return C.blue;
    if (search.includes("maintenance")) return C.amber;
    if (search.includes("late") || search.includes("overdue")) return C.red;
    if (search.includes("payment") || search.includes("invoice")) return C.green;
    return C.textSub;
  };

  if (userLoading) {
    return (
      <Box
        sx={{
          minHeight: 500,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: C.text,
          fontFamily: "Inter, sans-serif",
        }}
      >
        <CircularProgress size={22} sx={{ color: C.purple }} />
      </Box>
    );
  }

  if (!isLandlord && (isTenant || role === "tenant")) {
    return <Navigate to="/my-lease" replace />;
  }

  const quickActions = [
    { label: "Record Payment", icon: <CreditCard />, action: "payment" },
    { label: "New Bill", icon: <Receipt />, action: "bill" },
    { label: "Add Tenant", icon: <PersonAdd />, action: "tenant" },
    { label: "New Request", icon: <Build />, action: "request" },
    { label: "Reports", icon: <BarChart />, action: "reports" },
    { label: "View Properties", icon: <HomeWork />, action: "properties" },
  ];

  const tabs = [
    { key: "all", label: "All" },
    { key: "active", label: "Active" },
    { key: "LEA", label: "LEA" },
    { key: "MNT", label: "MNT" },
    { key: "ACC", label: "ACC" },
  ];

  return (
    <Box
      sx={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 2,
        p: { xs: 2, md: 2.5 },
        backgroundColor: "transparent",
        color: C.text,
        fontFamily: "Inter, sans-serif",
      }}
    >
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(6, 1fr)",
          gap: 1,
          backgroundColor: C.surface,
          border: `1px solid ${C.borderSubtle}`,
          borderRadius: "12px",
          p: 1,
        }}
      >
        {quickActions.map((action) => (
          <Button
            key={action.label}
            onClick={() => handleQuickAction(action.action)}
            startIcon={action.icon}
            sx={{
              minHeight: 48,
              justifyContent: "flex-start",
              alignItems: "center",
              gap: 1,
              textAlign: "left",
              textTransform: "none",
              fontFamily: "Inter, sans-serif",
              fontSize: "11px",
              fontWeight: 500,
              color: C.text,
              borderRadius: "10px",
              border: `1px solid ${C.borderSubtle}`,
              backgroundColor: C.surface,
              wordBreak: "break-word",
              px: 1,
              paddingRight: 1,
              "& .MuiButton-startIcon": {
                margin: 0,
                minWidth: 22,
                width: 22,
                justifyContent: "center",
              },
              "&:hover": {
                backgroundColor: C.surfaceHover,
                borderColor: C.border,
                color: C.text,
              },
            }}
          >
            {action.label}
          </Button>
        ))}
      </Box>

      <Box
        sx={{
          backgroundColor: C.surface,
          border: `1px solid ${C.borderSubtle}`,
          borderRadius: "12px",
          overflow: "hidden",
        }}
      >
        <Box sx={{ p: 1.2, px: 1.4 }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              mb: 1,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, flexWrap: "wrap" }}>
              <Typography
                sx={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: C.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Tasks
              </Typography>
              {tabs.map((tab) => {
                const isActive = taskFilter === tab.key;
                const isGlobal = tab.key === "all" || tab.key === "active";
                const color =
                  tab.key === "LEA" ? C.blue : tab.key === "MNT" ? C.green : tab.key === "ACC" ? C.purple : C.text;
                const bg =
                  tab.key === "LEA"
                    ? "rgba(96,165,250,0.1)"
                    : tab.key === "MNT"
                    ? "rgba(74,222,128,0.1)"
                    : tab.key === "ACC"
                    ? "rgba(139,92,246,0.1)"
                    : "rgba(228,228,231,0.05)";
                const globalText = C.bg;
                const globalBg = C.text;

                return (
                  <Button
                    key={tab.key}
                    size="small"
                    onClick={() => setTaskFilter(tab.key)}
                    sx={{
                      minWidth: "auto",
                      px: "8px",
                      py: "3px",
                      borderRadius: "6px",
                      border: isActive ? `1px solid ${isGlobal ? globalText : color}` : "1px solid transparent",
                      backgroundColor: isActive ? (isGlobal ? globalBg : bg) : "transparent",
                      color: isActive ? (isGlobal ? globalText : color) : C.textFaint,
                      fontSize: "10px",
                      fontFamily: "JetBrains Mono, monospace",
                      fontWeight: isActive ? 700 : 500,
                      textTransform: "none",
                    }}
                  >
                    {tab.label}
                  </Button>
                );
              })}
            </Box>

            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              {counts.running > 0 ? (
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  <Box
                    sx={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      backgroundColor: C.green,
                      boxShadow: `0 0 0 3px ${C.greenDim}`,
                      animation: `${DOT_PULSE} 2.1s ease-out infinite`,
                    }}
                  />
                  <Typography
                    sx={{
                      color: C.green,
                      fontSize: "11px",
                      fontFamily: "JetBrains Mono, monospace",
                    }}
                  >
                    {counts.running} running
                  </Typography>
                </Box>
              ) : null}
              <Button
                size="small"
                onClick={openOnyxChat}
                sx={{
                  px: 1,
                  py: 0.4,
                  borderRadius: "6px",
                  border: `1px solid ${C.purpleBorder}`,
                  backgroundColor: C.purpleDim,
                  color: C.purple,
                  minWidth: 0,
                  textTransform: "none",
                  fontFamily: "Inter, sans-serif",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 0.6,
                }}
              >
                ✦ Ask Onyx
              </Button>
              <Button
                size="small"
                onClick={runAll}
                disabled={runAllLoading || taskLoading}
                sx={{
                  px: 1,
                  py: 0.4,
                  borderRadius: "6px",
                  border: `1px solid ${C.purpleBorder}`,
                  backgroundColor: C.purpleDim,
                  color: C.purple,
                  minWidth: 0,
                  textTransform: "none",
                  fontFamily: "Inter, sans-serif",
                  fontSize: "11px",
                fontWeight: 600,
              }}
            >
                {runAllLoading ? (
                  <>
                    <CircularProgress size={13} sx={{ color: C.purple, mr: 0.4 }} />
                    Scanning...
                  </>
                ) : (
                  <>
                    <PlayArrow sx={{ fontSize: 13, mr: 0.4 }} />
                    ▶ Run All
                  </>
                )}
              </Button>
            </Box>
          </Box>

          <Divider sx={{ borderColor: C.borderSubtle }} />

          <Box
            sx={{
              maxHeight: 400,
              overflowY: "auto",
              mt: 0.8,
              pb: 0.4,
              pr: 0.6,
              "&::-webkit-scrollbar": { width: "5px" },
              "&::-webkit-scrollbar-track": { backgroundColor: "transparent" },
              "&::-webkit-scrollbar-thumb": {
                backgroundColor: C.border,
                borderRadius: "6px",
                border: `1px solid ${C.borderSubtle}`,
              },
            }}
          >
            {sortedTasks.length === 0 ? (
              <Box
                sx={{
                  minHeight: 150,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "column",
                  gap: 1,
                  color: C.textSub,
                }}
              >
                <Typography
                  sx={{
                    textAlign: "center",
                    fontSize: 13,
                    color: C.textSub,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {tasks.length === 0
                    ? "No tasks — run a scan to get started"
                    : "No tasks match this filter"}
                </Typography>
                {tasks.length === 0 ? (
                  <Button
                    size="small"
                    onClick={runAll}
                    startIcon={<Replay sx={{ fontSize: 13 }} />}
                    sx={{
                      color: C.purple,
                      border: `1px solid ${C.purpleBorder}`,
                      backgroundColor: C.purpleDim,
                      fontFamily: "JetBrains Mono, monospace",
                      fontSize: "10px",
                      borderRadius: "6px",
                      minWidth: "auto",
                      px: 1,
                    }}
                    >
                    Scan Now
                  </Button>
                ) : null}
              </Box>
            ) : (
              sortedTasks.map((task, index) => {
                const visual = taskRowVisual(task.status);
                const badge = getSkillBadge(task.skillCode);
                const busy = Boolean(rowBusy[task.id]);

                return (
                  <Box
                    key={task.id}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "12px auto 1fr auto auto",
                      alignItems: "center",
                      gap: 1,
                      py: 0.8,
                      px: 1,
                      minWidth: 0,
                      opacity: visual.opacity,
                      borderTop: index ? `1px solid ${C.borderSubtle}` : "none",
                      "&:hover .task-actions": {
                        opacity: task.status === "completed" ? 0 : 1,
                        visibility: task.status === "completed" ? "hidden" : "visible",
                      },
                      "&:hover": {
                        backgroundColor: task.status === "completed" ? "transparent" : visual.rowHover,
                      },
                    }}
                  >
                    <Box
                      sx={{
                        position: "relative",
                        width: 12,
                        height: 12,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {visual.pulse ? (
                        <Box
                          sx={{
                            position: "absolute",
                            inset: -3,
                            borderRadius: "50%",
                            backgroundColor: `${visual.dot}1f`,
                            animation: `${DOT_PULSE} 2.1s ease-out infinite`,
                          }}
                        />
                      ) : null}
                      <Box
                        sx={{
                          width: 9,
                          height: 9,
                          borderRadius: "50%",
                          backgroundColor: visual.dot,
                          zIndex: 1,
                        }}
                      />
                    </Box>

                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 0.5,
                        flexWrap: "wrap",
                        flexShrink: 0,
                        minWidth: 0,
                      }}
                    >
                      <Box
                        sx={{
                          fontSize: "9px",
                          fontWeight: 700,
                          fontFamily: "JetBrains Mono, monospace",
                          px: "5px",
                          py: "1px",
                          borderRadius: "4px",
                          color: badge.color,
                          backgroundColor: badge.bg,
                          border: `1px solid ${badge.border}`,
                        }}
                      >
                        {badge.label}
                      </Box>
                      {task.status === "needs_input" ? (
                        <Box
                          sx={{
                            fontSize: "9px",
                            fontWeight: 700,
                            fontFamily: "JetBrains Mono, monospace",
                            px: "5px",
                            py: "1px",
                            borderRadius: "4px",
                            color: C.amber,
                            backgroundColor: C.amberDim,
                            border: `1px solid ${C.amberBorder}`,
                          }}
                        >
                          INPUT
                        </Box>
                      ) : null}
                      {task.status === "failed" ? (
                        <Box
                          sx={{
                            fontSize: "9px",
                            fontWeight: 700,
                            fontFamily: "JetBrains Mono, monospace",
                            px: "5px",
                            py: "1px",
                            borderRadius: "4px",
                            color: C.red,
                            backgroundColor: "rgba(248,113,113,0.1)",
                            border: "1px solid rgba(248,113,113,0.25)",
                          }}
                        >
                          FAILED
                        </Box>
                      ) : null}
                    </Box>

                    <Typography
                      sx={{
                        minWidth: 0,
                        fontSize: 13,
                        color: visual.titleColor,
                        fontFamily: "Inter, sans-serif",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        textDecoration: visual.strike ? "line-through" : "none",
                        lineHeight: 1.25,
                      }}
                      title={task.title}
                    >
                      {task.title}
                      {task.promptTask && task.prompt ? (
                        <Box
                          component="span"
                          sx={{
                            ml: 0.5,
                            color: C.textSub,
                            fontSize: 12,
                            fontWeight: 400,
                            fontFamily: "Inter, sans-serif",
                          }}
                        >
                          — {task.prompt}
                        </Box>
                      ) : null}
                    </Typography>

                    <Typography
                      sx={{
                        flexShrink: 0,
                        fontSize: 11,
                        color: C.textFaint,
                        fontFamily: "JetBrains Mono, monospace",
                      }}
                    >
                      {timeAgo(task.createdAt)}
                    </Typography>

                    <Box
                      className="task-actions"
                      sx={{
                        display: "flex",
                        justifyContent: "flex-end",
                        alignItems: "center",
                        gap: 0.5,
                        minWidth: 80,
                        flexShrink: 0,
                        visibility: "hidden",
                        opacity: 0,
                        transition: "opacity 0.15s ease",
                      }}
                    >
                      {task.status === "pending" ? (
                        <>
                          <Button
                            size="small"
                            onClick={() => runTask(task.id)}
                            disabled={busy}
                            startIcon={<Check sx={{ fontSize: 12 }} />}
                            sx={{
                              px: "10px",
                              py: "3px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: 600,
                              fontFamily: "Inter, sans-serif",
                              color: C.green,
                              border: `1px solid ${C.greenBorder}`,
                              backgroundColor: C.greenDim,
                              minWidth: 0,
                            }}
                          >
                            Run
                          </Button>
                          <Button
                            size="small"
                            onClick={() => dismissTask(task.id)}
                            disabled={busy}
                            sx={{
                              px: "10px",
                              py: "3px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: 600,
                              fontFamily: "Inter, sans-serif",
                              color: C.textFaint,
                              border: `1px solid ${C.border}`,
                              backgroundColor: "transparent",
                              minWidth: 0,
                            }}
                            >
                              {String.fromCharCode(0x2715)}
                            </Button>
                        </>
                      ) : task.status === "needs_input" ? (
                        <>
                          <Button
                            size="small"
                            onClick={() => respondTask(task.id, "yes")}
                            disabled={busy}
                            sx={{
                              px: "10px",
                              py: "3px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: 600,
                              fontFamily: "Inter, sans-serif",
                              color: C.amber,
                              border: `1px solid ${C.amberBorder}`,
                              backgroundColor: C.amberDim,
                              minWidth: 0,
                            }}
                          >
                            Yes
                          </Button>
                          <Button
                            size="small"
                            onClick={() => dismissTask(task.id)}
                            disabled={busy}
                            sx={{
                              px: "10px",
                              py: "3px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: 600,
                              fontFamily: "Inter, sans-serif",
                              color: C.textFaint,
                              border: `1px solid ${C.border}`,
                              backgroundColor: "transparent",
                              minWidth: 0,
                            }}
                          >
                            {String.fromCharCode(0x2715)}
                          </Button>
                        </>
                      ) : task.status === "failed" ? (
                        <Button
                          size="small"
                          onClick={() => retryTask(task.id)}
                          disabled={busy}
                          startIcon={<Replay sx={{ fontSize: 12 }} />}
                          sx={{
                            px: "10px",
                            py: "3px",
                            borderRadius: "6px",
                            fontSize: "11px",
                            fontWeight: 600,
                            fontFamily: "Inter, sans-serif",
                            color: C.red,
                            border: "1px solid rgba(248,113,113,0.35)",
                            backgroundColor: "rgba(248,113,113,0.1)",
                            minWidth: 0,
                          }}
                        >
                          Retry
                        </Button>
                      ) : null}
                    </Box>
                  </Box>
                );
              })
            )}
          </Box>

          <Divider sx={{ borderColor: C.borderSubtle }} />
          <Box
            sx={{
              p: 0.7,
              px: 1,
              display: "flex",
              justifyContent: "space-between",
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 10,
              color: C.textFaint,
            }}
          >
            <Box>
              {counts.pending} pending · {counts.running} running · {counts.completed} done
              {counts.failed ? ` · ${counts.failed} failed` : ""}
            </Box>
            <Box>{lastScanLabel}</Box>
          </Box>
        </Box>
      </Box>

      <Box
        sx={{
          backgroundColor: C.surface,
          border: `1px solid ${C.borderSubtle}`,
          borderRadius: "12px",
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            p: 1.1,
            px: 1.4,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Typography
            sx={{
              fontSize: 13,
              fontWeight: 700,
              color: C.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Recent Activity
          </Typography>
          <Button
            size="small"
            onClick={() => navigate("/messages")}
            sx={{
              minWidth: "auto",
              p: 0,
              fontSize: 10,
              color: C.textFaint,
              fontFamily: "JetBrains Mono, monospace",
              textTransform: "none",
            }}
          >
            {`View all \u2192`}
          </Button>
        </Box>
        <Divider sx={{ borderColor: C.borderSubtle }} />
        <Box
          sx={{
            maxHeight: 340,
            overflowY: "auto",
            pr: 0.5,
            "&::-webkit-scrollbar": { width: "5px" },
            "&::-webkit-scrollbar-track": { backgroundColor: "transparent" },
            "&::-webkit-scrollbar-thumb": {
              backgroundColor: C.border,
              borderRadius: "6px",
              border: `1px solid ${C.borderSubtle}`,
            },
          }}
        >
          {activityLoading ? (
            <Box sx={{ py: 3, display: "flex", justifyContent: "center" }}>
              <CircularProgress size={18} sx={{ color: C.purple }} />
            </Box>
          ) : activities.length === 0 ? (
            <Box
              sx={{
                minHeight: 140,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: C.textSub,
              }}
            >
              No recent activity
            </Box>
          ) : (
            activities.map((activity) => (
              <Box
                key={activity.id}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.5,
                  px: 1.1,
                  py: 1,
                  borderBottom: `1px solid ${C.borderSubtle}`,
                  minHeight: 44,
                  "&:hover": {
                    backgroundColor: C.surfaceHover,
                  },
                  "&:last-of-type": {
                    borderBottom: "none",
                  },
                }}
              >
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    flexShrink: 0,
                    backgroundColor: notifDotColor(activity),
                  }}
                />
                <Typography
                  sx={{
                    minWidth: 0,
                    flex: 1,
                    fontSize: 13,
                    color: C.text,
                    fontFamily: "Inter, sans-serif",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title={activity.message || activity.title || ""}
                >
                  {activity.message || activity.title || "Notification"}
                </Typography>
                <Typography
                  sx={{
                    flexShrink: 0,
                    fontSize: 11,
                    color: C.textFaint,
                    fontFamily: "JetBrains Mono, monospace",
                  }}
                >
                  {timeAgo(activity.created_at || "")}
                </Typography>
              </Box>
            ))
          )}
        </Box>
      </Box>

      <Snackbar
        open={Boolean(toastMessage)}
        message={toastMessage}
        autoHideDuration={2200}
        onClose={() => setToastMessage("")}
      />
    </Box>
  );
}

export default Dashboard;



import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  FormControlLabel,
  IconButton,
  List,
  ListItemIcon,
  ListItemButton,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import CloseIcon from "@mui/icons-material/Close";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import CenterFocusWeakIcon from "@mui/icons-material/CenterFocusWeak";
import PlaylistPlayIcon from "@mui/icons-material/PlaylistPlay";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import {
  ReactFlow,
  Background,
  Controls,
  addEdge,
  MarkerType,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import dagre from "dagre";
import "@xyflow/react/dist/style.css";
import {
  createWorkflow,
  deleteWorkflow,
  extractList,
  getWorkflow,
  getWorkflowRuns,
  getWorkflowTriggerOptions,
  getWorkflows,
  runWorkflow,
  updateWorkflow,
} from "../services/api";
import "./Workflows.css";

const TRIGGER_NODE_ID = "trigger";
const DRAFT_WORKFLOW_KEY = "__draft__";
const DEFAULT_VIEWPORT = { x: 0, y: 0, zoom: 1 };
const DEFAULT_STEP_WIDTH = 220;
const DEFAULT_STEP_HEIGHT = 84;
const TRIGGER_NODE_WIDTH = 182;
const TRIGGER_NODE_HEIGHT = 60;
const DEFAULT_FIT_VIEW_OPTIONS = {
  padding: 0.22,
  minZoom: 0.35,
  maxZoom: 0.9,
  duration: 250,
};
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const STEP_TYPE_OPTIONS = [
  { value: "action", label: "Action" },
  { value: "condition", label: "Condition" },
  { value: "delay", label: "Delay" },
  { value: "approval", label: "Approval" },
  { value: "notification", label: "Notification" },
];

const CONDITION_OPERATOR_OPTIONS = [
  { value: "equals", label: "Equals" },
  { value: "not_equals", label: "Not Equals" },
  { value: "contains", label: "Contains" },
  { value: "gt", label: "Greater Than" },
  { value: "gte", label: "Greater Than or Equal" },
  { value: "lt", label: "Less Than" },
  { value: "lte", label: "Less Than or Equal" },
];

const ON_FAILURE_OPTIONS = [
  { value: "notify", label: "Notify and Continue" },
  { value: "stop", label: "Stop Workflow" },
  { value: "skip", label: "Skip Step" },
  { value: "retry_once", label: "Retry Once" },
];

const TRIGGER_OPTIONS = [
  { value: "manual", label: "Manual" },
  { value: "event", label: "Event" },
  { value: "scheduled", label: "Scheduled" },
];

const defaultWorkflowDraft = () => ({
  id: null,
  name: "Untitled Workflow",
  description: "",
  channel: "",
  trigger_type: "manual",
  trigger_event_type: "",
  is_active: true,
});

const normalizeObject = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const isUuid = (value) => UUID_PATTERN.test(String(value || ""));
const createTempNodeId = () => `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const humanizeEventKey = (eventType) => {
  const text = String(eventType || "").trim();
  if (!text) return "Unknown Event";
  const trimmed = text.includes(".") ? text.split(".").slice(1).join(".") : text;
  return trimmed
    .replace(/[._-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const normalizeTriggerOptionsPayload = (payload) => {
  const curatedRaw = Array.isArray(payload?.curated) ? payload.curated : [];
  const allRaw = Array.isArray(payload?.all) ? payload.all : [];
  const curated = curatedRaw
    .filter((entry) => entry && typeof entry === "object" && entry.event_type)
    .map((entry) => ({
      event_type: String(entry.event_type),
      label: String(entry.label || humanizeEventKey(entry.event_type)),
      description: String(entry.description || ""),
      channel: String(entry.channel || ""),
    }));
  const all = allRaw
    .filter((entry) => entry && typeof entry === "object" && entry.event_type)
    .map((entry) => ({
      event_type: String(entry.event_type),
      channel: String(entry.channel || ""),
    }));
  return { curated, all };
};

const mapEventTypeToChannel = (triggerOptions) => {
  const result = {};
  triggerOptions.all.forEach((item) => {
    result[item.event_type] = item.channel;
  });
  triggerOptions.curated.forEach((item) => {
    if (!result[item.event_type]) result[item.event_type] = item.channel;
  });
  return result;
};

const mapEventTypeToLabel = (triggerOptions) => {
  const result = {};
  triggerOptions.curated.forEach((item) => {
    result[item.event_type] = item.label;
  });
  triggerOptions.all.forEach((item) => {
    if (!result[item.event_type]) {
      result[item.event_type] = humanizeEventKey(item.event_type);
    }
  });
  return result;
};

const createTriggerNode = (triggerLabel) => ({
  id: TRIGGER_NODE_ID,
  type: "input",
  position: { x: -240, y: 40 },
  draggable: false,
  selectable: false,
  data: { label: triggerLabel },
  style: {
    background: "#1f2937",
    color: "#f9fafb",
    border: "1px solid #111827",
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 600,
    width: TRIGGER_NODE_WIDTH,
    textAlign: "center",
    padding: "10px 8px",
  },
});

const createStepData = (raw = {}) => ({
  order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : null,
  name: raw.name || "Untitled step",
  description: raw.description || "",
  step_type: raw.step_type || "action",
  skill_key: raw.skill_key || "",
  parameters: normalizeObject(raw.parameters),
  condition: normalizeObject(raw.condition),
  delay_hours: Number.isFinite(Number(raw.delay_hours)) ? Number(raw.delay_hours) : 0,
  delay_minutes: Number.isFinite(Number(raw.delay_minutes)) ? Number(raw.delay_minutes) : 0,
  on_failure: raw.on_failure || "notify",
  requires_approval: Boolean(raw.requires_approval),
  label: raw.name || "Untitled step",
});

const createStepNode = ({ id, x, y, data = {} }) => ({
  id: String(id),
  type: "default",
  position: {
    x: Number.isFinite(Number(x)) ? Number(x) : 0,
    y: Number.isFinite(Number(y)) ? Number(y) : 0,
  },
  data: createStepData(data),
  style: {
    borderRadius: 10,
    border: "1px solid #d1d5db",
    fontSize: 12,
    width: DEFAULT_STEP_WIDTH,
    background: "#ffffff",
    boxShadow: "0 6px 18px rgba(17,24,39,0.08)",
  },
});
const normalizeConditionForUi = (conditionPayload, orderToIdMap) => {
  const condition = normalizeObject(conditionPayload);
  const next = { ...condition };

  ["on_true", "on_false"].forEach((branchKey) => {
    const branchValue = next[branchKey];
    if (branchValue === null || branchValue === undefined || branchValue === "") return;
    const asNumber = Number(branchValue);
    if (Number.isInteger(asNumber) && orderToIdMap.has(asNumber)) {
      next[branchKey] = orderToIdMap.get(asNumber);
      return;
    }
    next[branchKey] = String(branchValue);
  });

  return next;
};

const getConditionForSave = (conditionPayload, nodeOrderById) => {
  const condition = normalizeObject(conditionPayload);
  const next = { ...condition };

  ["on_true", "on_false"].forEach((branchKey) => {
    const branchValue = next[branchKey];
    if (branchValue === null || branchValue === undefined || branchValue === "") {
      delete next[branchKey];
      return;
    }

    const branchText = String(branchValue);
    if (nodeOrderById.has(branchText)) {
      next[branchKey] = nodeOrderById.get(branchText);
      return;
    }

    const asNumber = Number(branchValue);
    if (Number.isInteger(asNumber) && asNumber > 0) {
      next[branchKey] = asNumber;
      return;
    }

    delete next[branchKey];
  });

  return next;
};

const deriveConnectedStepOrder = (nodes, edges) => {
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  const safeEdges = Array.isArray(edges) ? edges : [];
  const nodeIds = new Set(safeNodes.map((node) => node.id));
  const stepIds = new Set(safeNodes.filter((node) => node.id !== TRIGGER_NODE_ID).map((node) => node.id));
  const adjacency = new Map();

  safeEdges.forEach((edge) => {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return;
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, []);
    adjacency.get(edge.source).push(edge.target);
  });

  adjacency.forEach((targets, source) => {
    adjacency.set(source, [...targets].sort((a, b) => String(a).localeCompare(String(b))));
  });

  const visited = new Set();
  const orderedIds = [];

  const dfs = (nodeId) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    if (stepIds.has(nodeId)) orderedIds.push(nodeId);
    const targets = adjacency.get(nodeId) || [];
    targets.forEach((targetId) => dfs(targetId));
  };

  dfs(TRIGGER_NODE_ID);

  return {
    orderedIds,
    connectedSet: new Set(orderedIds),
  };
};

const buildEdge = ({ id, source, target, label = "" }) => ({
  id,
  source,
  target,
  type: "default",
  style: { stroke: "#334155", strokeWidth: 1.8 },
  markerEnd: { type: MarkerType.ArrowClosed },
  ...(label
    ? {
        label,
        labelShowBg: true,
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 6,
        labelStyle: { fontSize: 11, fontWeight: 600, fill: "#334155" },
      }
    : {}),
});

const normalizeLoadedEdges = (edgesPayload, validNodeIds) => {
  const edges = [];
  const seenKeys = new Set();
  const seenIds = new Set();
  (Array.isArray(edgesPayload) ? edgesPayload : []).forEach((edge, index) => {
    if (!edge || typeof edge !== "object") return;
    const source = String(edge.source || "");
    const target = String(edge.target || "");
    if (!source || !target || source === target) return;
    if (!validNodeIds.has(source) || !validNodeIds.has(target)) return;
    const label = edge.label === undefined || edge.label === null ? "" : String(edge.label);
    const key = `${source}=>${target}=>${label}`;
    if (seenKeys.has(key)) return;

    const baseId = edge.id ? String(edge.id) : `edge-${index}-${source}-${target}`;
    let safeId = baseId;
    let suffix = 1;
    while (seenIds.has(safeId)) {
      safeId = `${baseId}-${suffix}`;
      suffix += 1;
    }

    seenKeys.add(key);
    seenIds.add(safeId);
    edges.push(
      buildEdge({
        id: safeId,
        source,
        target,
        label,
      })
    );
  });
  return edges;
};

const deriveEdgesFromStepsByOrder = (stepNodes) => {
  const stepsByOrder = [...stepNodes]
    .filter((node) => Number.isFinite(Number(node?.data?.order)))
    .sort((left, right) => Number(left.data.order) - Number(right.data.order));

  const edges = [];
  const keySet = new Set();

  const pushEdge = (source, target, label = "") => {
    if (!source || !target || source === target) return;
    const key = `${source}=>${target}=>${label}`;
    if (keySet.has(key)) return;
    keySet.add(key);
    edges.push(
      buildEdge({
        id: `edge-${source}-${target}-${label || "seq"}`,
        source,
        target,
        label,
      })
    );
  };

  if (stepsByOrder.length) {
    pushEdge(TRIGGER_NODE_ID, stepsByOrder[0].id);
  }

  for (let index = 0; index < stepsByOrder.length - 1; index += 1) {
    pushEdge(stepsByOrder[index].id, stepsByOrder[index + 1].id);
  }

  const stepIdSet = new Set(stepsByOrder.map((step) => step.id));
  stepsByOrder.forEach((stepNode) => {
    if (stepNode?.data?.step_type !== "condition") return;
    const condition = normalizeObject(stepNode?.data?.condition);
    const onTrueTarget = condition.on_true ? String(condition.on_true) : "";
    const onFalseTarget = condition.on_false ? String(condition.on_false) : "";
    if (onTrueTarget && stepIdSet.has(onTrueTarget)) {
      pushEdge(stepNode.id, onTrueTarget, "TRUE");
    }
    if (onFalseTarget && stepIdSet.has(onFalseTarget)) {
      pushEdge(stepNode.id, onFalseTarget, "FALSE");
    }
  });

  return edges;
};

const dedupeEdges = (edges) => {
  const deduped = [];
  const keys = new Set();
  edges.forEach((edge) => {
    if (!edge?.source || !edge?.target) return;
    const key = `${edge.source}=>${edge.target}=>${edge.label || ""}`;
    if (keys.has(key)) return;
    keys.add(key);
    deduped.push(edge);
  });
  return deduped;
};

const fallbackLayoutNodes = (nodes) => {
  if (!Array.isArray(nodes) || !nodes.length) return [];
  const triggerNode = nodes.find((node) => node.id === TRIGGER_NODE_ID);
  const stepNodes = nodes
    .filter((node) => node.id !== TRIGGER_NODE_ID)
    .sort((a, b) => Number(a?.data?.order || 0) - Number(b?.data?.order || 0));

  const layoutById = {};
  if (triggerNode) {
    layoutById[triggerNode.id] = { x: -240, y: 40 };
  }
  stepNodes.forEach((node, index) => {
    layoutById[node.id] = {
      x: 80 + index * 280,
      y: 40,
    };
  });

  return nodes.map((node) => {
    const position = layoutById[node.id] || { x: Number(node?.position?.x) || 0, y: Number(node?.position?.y) || 0 };
    return { ...node, position };
  });
};

const autoLayoutNodes = ({ nodes, edges }) => {
  if (!nodes.length) return nodes;

  try {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const connectedStepInfo = deriveConnectedStepOrder(nodes, edges);
    const connectedSet = connectedStepInfo.connectedSet;
    const layoutNodeIds = new Set([TRIGGER_NODE_ID, ...connectedSet]);

    const dagreGraph = new dagre.graphlib.Graph();
    dagreGraph.setGraph({
      rankdir: "LR",
      ranksep: 120,
      nodesep: 70,
      marginx: 20,
      marginy: 20,
    });
    dagreGraph.setDefaultEdgeLabel(() => ({}));

    layoutNodeIds.forEach((nodeId) => {
      const node = nodeById.get(nodeId);
      if (!node) return;
      const width = nodeId === TRIGGER_NODE_ID ? TRIGGER_NODE_WIDTH : DEFAULT_STEP_WIDTH;
      const height = nodeId === TRIGGER_NODE_ID ? TRIGGER_NODE_HEIGHT : DEFAULT_STEP_HEIGHT;
      dagreGraph.setNode(nodeId, { width, height });
    });

    (Array.isArray(edges) ? edges : []).forEach((edge) => {
      if (!edge?.source || !edge?.target) return;
      if (!layoutNodeIds.has(edge.source) || !layoutNodeIds.has(edge.target)) return;
      if (edge.source === edge.target) return;
      dagreGraph.setEdge(edge.source, edge.target);
    });

    dagre.layout(dagreGraph);

    const connectedPositions = {};
    let maxConnectedX = -200;
    layoutNodeIds.forEach((nodeId) => {
      const nodeLayout = dagreGraph.node(nodeId);
      if (!nodeLayout) return;
      const width = nodeId === TRIGGER_NODE_ID ? TRIGGER_NODE_WIDTH : DEFAULT_STEP_WIDTH;
      const height = nodeId === TRIGGER_NODE_ID ? TRIGGER_NODE_HEIGHT : DEFAULT_STEP_HEIGHT;
      const x = nodeLayout.x - width / 2;
      const y = nodeLayout.y - height / 2;
      connectedPositions[nodeId] = { x, y };
      if (nodeId !== TRIGGER_NODE_ID) {
        maxConnectedX = Math.max(maxConnectedX, x);
      }
    });

    const orphanNodes = nodes.filter((node) => node.id !== TRIGGER_NODE_ID && !connectedSet.has(node.id));

    return nodes.map((node) => {
      if (connectedPositions[node.id]) {
        return { ...node, position: connectedPositions[node.id] };
      }

      if (node.id !== TRIGGER_NODE_ID && orphanNodes.length) {
        const orphanIndex = orphanNodes.findIndex((entry) => entry.id === node.id);
        if (orphanIndex >= 0) {
          return {
            ...node,
            position: {
              x: maxConnectedX + 320,
              y: 40 + orphanIndex * 140,
            },
          };
        }
      }

      return {
        ...node,
        position: {
          x: Number(node?.position?.x) || 0,
          y: Number(node?.position?.y) || 0,
        },
      };
    });
  } catch (error) {
    // Keep canvas usable even if layout input is malformed.
    return fallbackLayoutNodes(nodes);
  }
};

const serializeStepNode = (node, order, nodeOrderById) => ({
  ...(isUuid(node.id) ? { id: node.id } : {}),
  ...(typeof order === "number" ? { order } : {}),
  name: node?.data?.name || "Untitled step",
  description: node?.data?.description || "",
  skill_key: node?.data?.skill_key || "",
  step_type: node?.data?.step_type || "action",
  parameters: normalizeObject(node?.data?.parameters),
  condition: getConditionForSave(node?.data?.condition, nodeOrderById || new Map()),
  delay_hours: Number.isFinite(Number(node?.data?.delay_hours)) ? Number(node.data.delay_hours) : 0,
  delay_minutes: Number.isFinite(Number(node?.data?.delay_minutes)) ? Number(node.data.delay_minutes) : 0,
  on_failure: node?.data?.on_failure || "notify",
  requires_approval: Boolean(node?.data?.requires_approval),
  canvas_x: Number(node?.position?.x || 0),
  canvas_y: Number(node?.position?.y || 0),
});

const buildWorkflowPayload = (workflowState, nodes, edges, viewport) => {
  const stepNodes = nodes.filter((node) => node.id !== TRIGGER_NODE_ID);
  const nodeById = new Map(stepNodes.map((node) => [node.id, node]));
  const { orderedIds, connectedSet } = deriveConnectedStepOrder(nodes, edges);
  const nodeOrderById = new Map(orderedIds.map((nodeId, index) => [String(nodeId), index + 1]));

  const steps = orderedIds
    .map((nodeId, index) => {
      const node = nodeById.get(nodeId);
      if (!node) return null;
      return serializeStepNode(node, index + 1, nodeOrderById);
    })
    .filter(Boolean);

  const canvas_orphans = stepNodes
    .filter((node) => !connectedSet.has(node.id))
    .map((node) => {
      const payload = serializeStepNode(node, null, new Map());
      if (!payload.id) payload.temp_id = node.id;
      return payload;
    });

  const validNodeIds = new Set(nodes.map((node) => node.id));
  const canvas_edges = edges
    .filter((edge) => validNodeIds.has(edge.source) && validNodeIds.has(edge.target))
    .map((edge, index) => ({
      id: edge.id || `edge-${index}-${edge.source}-${edge.target}`,
      source: edge.source,
      target: edge.target,
      type: edge.type || "default",
      ...(edge.label ? { label: String(edge.label) } : {}),
    }));

  return {
    name: workflowState.name || "Untitled Workflow",
    description: workflowState.description || "",
    channel: workflowState.channel || "",
    trigger_type: workflowState.trigger_type || "manual",
    trigger_event_type: workflowState.trigger_event_type || "",
    is_active: Boolean(workflowState.is_active),
    steps,
    canvas_edges,
    canvas_viewport: viewport || DEFAULT_VIEWPORT,
    canvas_orphans,
  };
};

function Workflows() {
  const [workflows, setWorkflows] = useState([]);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(null);
  const [workflowState, setWorkflowState] = useState(defaultWorkflowDraft());
  const [runs, setRuns] = useState([]);
  const [triggerOptions, setTriggerOptions] = useState({ curated: [], all: [] });
  const [useCustomEventKey, setUseCustomEventKey] = useState(false);
  const [customEventTouched, setCustomEventTouched] = useState(false);
  const [showAdvancedTrigger, setShowAdvancedTrigger] = useState(false);
  const [showAdvancedStep, setShowAdvancedStep] = useState(false);
  const [editorDrawerOpen, setEditorDrawerOpen] = useState(false);
  const [editorTab, setEditorTab] = useState("step");
  const [reactFlowInstance, setReactFlowInstance] = useState(null);
  const [hasUserMovedViewport, setHasUserMovedViewport] = useState(false);
  const [pendingFitRequest, setPendingFitRequest] = useState(null);
  const [isTriggerPanelOpen, setIsTriggerPanelOpen] = useState(true);
  const isCompactLayout = useMediaQuery("(max-width: 1280px)");
  const [isWorkflowListOpen, setIsWorkflowListOpen] = useState(!isCompactLayout);
  const [actionMenuAnchorEl, setActionMenuAnchorEl] = useState(null);

  const [nodes, setNodes, onNodesChange] = useNodesState([createTriggerNode("Start: Manual")]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [canvasViewport, setCanvasViewport] = useState(DEFAULT_VIEWPORT);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState(null);
  const [jsonError, setJsonError] = useState("");
  const [parametersDraft, setParametersDraft] = useState("{}");
  const [conditionDraft, setConditionDraft] = useState("{}");
  const initialFitAppliedForWorkflowId = useRef(new Set());
  const isProgrammaticViewportChangeRef = useRef(false);
  const isActionMenuOpen = Boolean(actionMenuAnchorEl);

  const eventLabelMap = useMemo(() => mapEventTypeToLabel(triggerOptions), [triggerOptions]);
  const eventChannelMap = useMemo(() => mapEventTypeToChannel(triggerOptions), [triggerOptions]);

  const selectedStepNode = useMemo(
    () => nodes.find((node) => node.id === selectedNodeId && node.id !== TRIGGER_NODE_ID) || null,
    [nodes, selectedNodeId]
  );

  const stepOptionsForConditionTargets = useMemo(
    () =>
      nodes
        .filter((node) => node.id !== TRIGGER_NODE_ID && node.id !== selectedNodeId)
        .map((node) => ({ value: node.id, label: node?.data?.name || node.id })),
    [nodes, selectedNodeId]
  );
  const selectedEventPreset = useMemo(() => {
    if (!workflowState.trigger_event_type) return null;
    return (
      triggerOptions.curated.find((item) => item.event_type === workflowState.trigger_event_type) ||
      triggerOptions.all.find((item) => item.event_type === workflowState.trigger_event_type) ||
      null
    );
  }, [triggerOptions, workflowState.trigger_event_type]);

  const triggerNodeLabel = useMemo(() => {
    if (workflowState.trigger_type === "event") {
      const label = eventLabelMap[workflowState.trigger_event_type] || humanizeEventKey(workflowState.trigger_event_type);
      return `Start: Event - ${label}`;
    }
    if (workflowState.trigger_type === "scheduled") {
      return "Start: Scheduled";
    }
    return "Start: Manual";
  }, [eventLabelMap, workflowState.trigger_event_type, workflowState.trigger_type]);

  const triggerHelpText = useMemo(() => {
    if (workflowState.trigger_type === "event") {
      return "Runs automatically when the selected event is emitted.";
    }
    if (workflowState.trigger_type === "scheduled") {
      return "Runs on configured schedule (coming next).";
    }
    return "Runs only when you click Run.";
  }, [workflowState.trigger_type]);

  const connectedStepCount = useMemo(() => {
    const { connectedSet } = deriveConnectedStepOrder(nodes, edges);
    return nodes.filter((node) => node.id !== TRIGGER_NODE_ID && connectedSet.has(node.id)).length;
  }, [nodes, edges]);

  const isRunnable = Boolean(workflowState.id && workflowState.is_active && connectedStepCount > 0);

  const channelMismatchMessage = useMemo(() => {
    if (workflowState.trigger_type !== "event" || !useCustomEventKey || !workflowState.trigger_event_type) {
      return "";
    }
    const expectedChannel = eventChannelMap[workflowState.trigger_event_type];
    if (!expectedChannel || !workflowState.channel) return "";
    if (expectedChannel === workflowState.channel) return "";
    return `Channel mismatch: '${workflowState.trigger_event_type}' normally maps to '${expectedChannel}'.`;
  }, [eventChannelMap, useCustomEventKey, workflowState.channel, workflowState.trigger_event_type, workflowState.trigger_type]);

  const requestCanvasFit = useCallback((reason, workflowKey = workflowState.id || DRAFT_WORKFLOW_KEY) => {
    setPendingFitRequest({
      reason,
      workflowKey,
      token: Date.now(),
    });
  }, [workflowState.id]);

  const executeCanvasFit = useCallback(() => {
    if (!reactFlowInstance?.fitView) return;
    isProgrammaticViewportChangeRef.current = true;
    reactFlowInstance.fitView(DEFAULT_FIT_VIEW_OPTIONS);
    window.setTimeout(() => {
      isProgrammaticViewportChangeRef.current = false;
    }, DEFAULT_FIT_VIEW_OPTIONS.duration + 100);
  }, [reactFlowInstance]);

  const openRunsDrawer = useCallback(() => {
    setEditorTab("runs");
    setEditorDrawerOpen(true);
  }, []);

  const openActionMenu = (event) => {
    setActionMenuAnchorEl(event.currentTarget);
  };

  const closeActionMenu = () => {
    setActionMenuAnchorEl(null);
  };

  const closeEditorDrawer = useCallback(() => {
    setEditorDrawerOpen(false);
  }, []);

  useEffect(() => {
    setParametersDraft(JSON.stringify(selectedStepNode?.data?.parameters || {}, null, 2));
    setConditionDraft(JSON.stringify(selectedStepNode?.data?.condition || {}, null, 2));
    setJsonError("");
  }, [selectedStepNode]);

  useEffect(() => {
    if (!pendingFitRequest || !reactFlowInstance || !nodes.length) return;
    if (pendingFitRequest.reason === "initial" && hasUserMovedViewport) {
      setPendingFitRequest(null);
      return;
    }

    let frameId = null;
    frameId = window.requestAnimationFrame(() => {
      executeCanvasFit();
      if (pendingFitRequest.reason === "initial") {
        initialFitAppliedForWorkflowId.current.add(pendingFitRequest.workflowKey);
      }
      setPendingFitRequest(null);
    });

    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [executeCanvasFit, hasUserMovedViewport, nodes.length, pendingFitRequest, reactFlowInstance]);

  useEffect(() => {
    setIsWorkflowListOpen(!isCompactLayout);
  }, [isCompactLayout]);

  useEffect(() => {
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === TRIGGER_NODE_ID
          ? {
              ...node,
              data: { ...node.data, label: triggerNodeLabel },
            }
          : node
      )
    );
  }, [setNodes, triggerNodeLabel]);

  useEffect(() => {
    if (workflowState.trigger_type !== "event") {
      setUseCustomEventKey(false);
      setShowAdvancedTrigger(false);
      return;
    }
    if (customEventTouched) return;
    if (!workflowState.trigger_event_type) {
      setUseCustomEventKey(false);
      return;
    }
    const knownEvent = Boolean(eventLabelMap[workflowState.trigger_event_type]);
    setUseCustomEventKey(!knownEvent);
  }, [customEventTouched, eventLabelMap, workflowState.trigger_event_type, workflowState.trigger_type]);

  const loadTriggerOptions = useCallback(async () => {
    try {
      const response = await getWorkflowTriggerOptions();
      setTriggerOptions(normalizeTriggerOptionsPayload(response?.data));
    } catch {
      setTriggerOptions({ curated: [], all: [] });
    }
  }, []);

  const hydrateWorkflow = useCallback(
    (workflowPayload) => {
      const nextWorkflow = {
        id: workflowPayload?.id || null,
        name: workflowPayload?.name || "Untitled Workflow",
        description: workflowPayload?.description || "",
        channel: workflowPayload?.channel || "",
        trigger_type: workflowPayload?.trigger_type || "manual",
        trigger_event_type: workflowPayload?.trigger_event_type || "",
        is_active: Boolean(workflowPayload?.is_active),
      };

      const rawSteps = Array.isArray(workflowPayload?.steps) ? workflowPayload.steps : [];
      const orderToIdMap = new Map();
      rawSteps.forEach((step) => {
        if (Number.isFinite(Number(step?.order)) && step?.id) {
          orderToIdMap.set(Number(step.order), String(step.id));
        }
      });

      const stepNodes = rawSteps.map((step) =>
        createStepNode({
          id: step.id,
          x: step.canvas_x,
          y: step.canvas_y,
          data: {
            ...step,
            condition: normalizeConditionForUi(step.condition, orderToIdMap),
          },
        })
      );

      const orphanNodes = (Array.isArray(workflowPayload?.canvas_orphans) ? workflowPayload.canvas_orphans : []).map(
        (orphan, index) =>
          createStepNode({
            id: orphan.id || orphan.temp_id || createTempNodeId(),
            x: orphan.canvas_x,
            y: orphan.canvas_y,
            data: {
              ...orphan,
              name: orphan.name || `Orphan ${index + 1}`,
              condition: normalizeConditionForUi(orphan.condition, orderToIdMap),
            },
          })
      );

      const triggerNode = createTriggerNode(
        nextWorkflow.trigger_type === "event"
          ? `Start: Event - ${humanizeEventKey(nextWorkflow.trigger_event_type)}`
          : nextWorkflow.trigger_type === "scheduled"
          ? "Start: Scheduled"
          : "Start: Manual"
      );

      const uniqueNodeMap = new Map();
      [triggerNode, ...stepNodes, ...orphanNodes].forEach((node) => {
        if (!uniqueNodeMap.has(node.id)) {
          uniqueNodeMap.set(node.id, node);
        }
      });
      const allNodes = Array.from(uniqueNodeMap.values());
      const validNodeIds = new Set(allNodes.map((node) => node.id));

      const workflowNodes = allNodes.filter((node) => node.id !== TRIGGER_NODE_ID);
      const loadedEdges = normalizeLoadedEdges(workflowPayload?.canvas_edges, validNodeIds);
      const derivedEdges = deriveEdgesFromStepsByOrder(workflowNodes);
      const loadedConnectedSet = deriveConnectedStepOrder(allNodes, loadedEdges).connectedSet;
      const loadedConnectedNodeCount = workflowNodes.filter((node) => loadedConnectedSet.has(node.id)).length;
      const shouldFallbackToDerived = loadedEdges.length === 0 || loadedConnectedNodeCount < workflowNodes.length;
      let defaultEdges = shouldFallbackToDerived ? derivedEdges : loadedEdges;
      if (!shouldFallbackToDerived && workflowNodes.length > 1) {
        const stepIdSet = new Set(workflowNodes.map((node) => node.id));
        const hasTriggerConnection = loadedEdges.some(
          (edge) => edge.source === TRIGGER_NODE_ID && stepIdSet.has(edge.target)
        );
        const stepToStepEdgeCount = loadedEdges.filter(
          (edge) => stepIdSet.has(edge.source) && stepIdSet.has(edge.target)
        ).length;
        if (!hasTriggerConnection || stepToStepEdgeCount === 0) {
          defaultEdges = dedupeEdges([...loadedEdges, ...derivedEdges]);
        }
      }

      const layoutedNodes = autoLayoutNodes({ nodes: allNodes, edges: defaultEdges });

      const viewport = normalizeObject(workflowPayload?.canvas_viewport);

      setWorkflowState(nextWorkflow);
      setNodes(layoutedNodes);
      setEdges(defaultEdges);
      setRuns([]);
      setSelectedNodeId(null);
      setEditorDrawerOpen(false);
      setEditorTab("step");
      setCanvasViewport({
        x: Number.isFinite(Number(viewport.x)) ? Number(viewport.x) : DEFAULT_VIEWPORT.x,
        y: Number.isFinite(Number(viewport.y)) ? Number(viewport.y) : DEFAULT_VIEWPORT.y,
        zoom: Number.isFinite(Number(viewport.zoom)) ? Number(viewport.zoom) : DEFAULT_VIEWPORT.zoom,
      });
      setHasUserMovedViewport(false);
      setCustomEventTouched(false);
      setUseCustomEventKey(false);
      const workflowKey = nextWorkflow.id || DRAFT_WORKFLOW_KEY;
      if (!initialFitAppliedForWorkflowId.current.has(workflowKey)) {
        setPendingFitRequest({
          reason: "initial",
          workflowKey,
          token: Date.now(),
        });
      }
    },
    [setEdges, setNodes]
  );

  const loadWorkflowRuns = useCallback(async (workflowId) => {
    if (!workflowId) {
      setRuns([]);
      return;
    }
    try {
      const response = await getWorkflowRuns(workflowId);
      setRuns(extractList(response).slice(0, 12));
    } catch {
      setRuns([]);
    }
  }, []);

  const loadWorkflows = useCallback(
    async (preferredWorkflowId = null) => {
      const response = await getWorkflows();
      const list = extractList(response);
      setWorkflows(list);

      const targetId = preferredWorkflowId || selectedWorkflowId || list[0]?.id || null;
      if (!targetId) {
        hydrateWorkflow(defaultWorkflowDraft());
        setSelectedWorkflowId(null);
        return;
      }
      if (targetId !== selectedWorkflowId) {
        setSelectedWorkflowId(targetId);
      }
    },
    [hydrateWorkflow, selectedWorkflowId]
  );

  useEffect(() => {
    setLoading(true);
    Promise.all([loadTriggerOptions(), loadWorkflows()])
      .catch(() => setNotice({ type: "error", message: "Failed to load workflows." }))
      .finally(() => setLoading(false));
    // Intentionally run once on mount to avoid callback-identity reload loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedWorkflowId) return;
    setLoading(true);
    getWorkflow(selectedWorkflowId)
      .then((response) => hydrateWorkflow(response.data))
      .then(() => loadWorkflowRuns(selectedWorkflowId))
      .catch(() => setNotice({ type: "error", message: "Failed to load workflow details." }))
      .finally(() => setLoading(false));
  }, [hydrateWorkflow, loadWorkflowRuns, selectedWorkflowId]);
  const onConnect = useCallback(
    (connection) => {
      if (!connection?.source || !connection?.target || connection.source === connection.target) return;
      setEdges((currentEdges) =>
        addEdge(
          buildEdge({
            id: `edge-${connection.source}-${connection.target}-${Date.now()}`,
            source: connection.source,
            target: connection.target,
          }),
          currentEdges
        )
      );
    },
    [setEdges]
  );

  const createDraftWorkflow = () => {
    initialFitAppliedForWorkflowId.current.delete(DRAFT_WORKFLOW_KEY);
    setSelectedWorkflowId(null);
    hydrateWorkflow(defaultWorkflowDraft());
    setNotice(null);
  };

  const addStepNode = () => {
    const count = nodes.filter((node) => node.id !== TRIGGER_NODE_ID).length;
    const newNode = createStepNode({
      id: createTempNodeId(),
      x: 300 + (count % 3) * 260,
      y: 40 + Math.floor(count / 3) * 140,
      data: { name: `Step ${count + 1}`, order: count + 1 },
    });

    const nextNodes = [...nodes, newNode];
    const connectedOrder = deriveConnectedStepOrder(nodes, edges).orderedIds;
    const sourceId = connectedOrder.length ? connectedOrder[connectedOrder.length - 1] : TRIGGER_NODE_ID;
    const nextEdges = dedupeEdges([
      ...edges,
      buildEdge({ id: `edge-${sourceId}-${newNode.id}`, source: sourceId, target: newNode.id }),
    ]);

    const layoutedNodes = autoLayoutNodes({ nodes: nextNodes, edges: nextEdges });
    setNodes(layoutedNodes);
    setEdges(nextEdges);
    setSelectedNodeId(newNode.id);
    setEditorTab("step");
    setEditorDrawerOpen(true);
  };

  const applyAutoArrange = () => {
    if (!nodes.length) return;
    const layoutedNodes = autoLayoutNodes({ nodes, edges });
    setNodes(layoutedNodes);
    setHasUserMovedViewport(false);
    requestCanvasFit("auto_arrange");
  };

  const resetCanvasView = () => {
    setHasUserMovedViewport(false);
    requestCanvasFit("reset_view");
  };

  const deleteSelectedNode = () => {
    if (!selectedStepNode) return;
    setNodes((currentNodes) => currentNodes.filter((node) => node.id !== selectedStepNode.id));
    setEdges((currentEdges) =>
      currentEdges.filter((edge) => edge.source !== selectedStepNode.id && edge.target !== selectedStepNode.id)
    );
    setSelectedNodeId(null);
    setEditorTab("runs");
    setEditorDrawerOpen(true);
  };

  const updateSelectedNodeData = (patch) => {
    if (!selectedStepNode) return;
    setNodes((currentNodes) =>
      currentNodes.map((node) => {
        if (node.id !== selectedStepNode.id) return node;
        const nextData = { ...node.data, ...patch };
        if (patch.name !== undefined) {
          nextData.label = patch.name || "Untitled step";
        }
        return { ...node, data: nextData };
      })
    );
  };

  const updateSelectedConditionField = (key, value) => {
    if (!selectedStepNode) return;
    const currentCondition = normalizeObject(selectedStepNode?.data?.condition);
    updateSelectedNodeData({ condition: { ...currentCondition, [key]: value } });
  };

  const updateNotificationMessage = (value) => {
    if (!selectedStepNode) return;
    const currentParameters = normalizeObject(selectedStepNode?.data?.parameters);
    updateSelectedNodeData({ parameters: { ...currentParameters, message: value } });
  };

  const getPreparedNodes = () => {
    if (!selectedStepNode) return nodes;
    try {
      const parsedParameters = JSON.parse(parametersDraft || "{}");
      const parsedCondition = JSON.parse(conditionDraft || "{}");
      if (!parsedParameters || typeof parsedParameters !== "object" || Array.isArray(parsedParameters)) {
        setJsonError("Parameters JSON must be an object.");
        return null;
      }
      if (!parsedCondition || typeof parsedCondition !== "object" || Array.isArray(parsedCondition)) {
        setJsonError("Condition JSON must be an object.");
        return null;
      }
      const updatedNodes = nodes.map((node) =>
        node.id === selectedStepNode.id
          ? {
              ...node,
              data: {
                ...node.data,
                parameters: parsedParameters,
                condition: parsedCondition,
              },
            }
          : node
      );
      setNodes(updatedNodes);
      setJsonError("");
      return updatedNodes;
    } catch (error) {
      setJsonError(`Invalid JSON: ${error.message}`);
      return null;
    }
  };

  const saveWorkflow = async () => {
    const preparedNodes = getPreparedNodes();
    if (!preparedNodes) return;

    setSaving(true);
    setNotice(null);
    try {
      const payload = buildWorkflowPayload(workflowState, preparedNodes, edges, canvasViewport);
      const response = workflowState.id
        ? await updateWorkflow(workflowState.id, payload)
        : await createWorkflow(payload);

      const savedWorkflow = response.data;
      setSelectedWorkflowId(savedWorkflow.id);
      hydrateWorkflow(savedWorkflow);
      await loadWorkflows(savedWorkflow.id);
      await loadWorkflowRuns(savedWorkflow.id);
      setNotice({ type: "success", message: "Workflow saved." });
    } catch (error) {
      const message = error?.response?.data?.detail || "Failed to save workflow.";
      setNotice({ type: "error", message });
    } finally {
      setSaving(false);
    }
  };

  const runSelectedWorkflow = async () => {
    if (!workflowState.id) return;
    setRunning(true);
    setNotice(null);
    try {
      const response = await runWorkflow(workflowState.id, {});
      setNotice({ type: "success", message: `Workflow run started (${response?.data?.id || "new run"}).` });
      await loadWorkflowRuns(workflowState.id);
    } catch (error) {
      const message = error?.response?.data?.detail || "Failed to run workflow.";
      setNotice({ type: "error", message });
    } finally {
      setRunning(false);
    }
  };

  const deleteSelectedWorkflow = async () => {
    if (!workflowState.id) return;
    if (!window.confirm("Delete this workflow? This cannot be undone.")) return;
    try {
      await deleteWorkflow(workflowState.id);
      setNotice({ type: "success", message: "Workflow deleted." });
      await loadWorkflows();
    } catch {
      setNotice({ type: "error", message: "Failed to delete workflow." });
    }
  };

  const runSecondaryAction = (action) => {
    closeActionMenu();
    if (action === "add_step") {
      addStepNode();
      return;
    }
    if (action === "auto_arrange") {
      applyAutoArrange();
      return;
    }
    if (action === "reset_view") {
      resetCanvasView();
      return;
    }
    if (action === "runs") {
      openRunsDrawer();
      return;
    }
    if (action === "delete") {
      void deleteSelectedWorkflow();
    }
  };

  const handlePresetSelect = (eventType) => {
    const eventTypeText = String(eventType || "");
    const preset =
      triggerOptions.curated.find((item) => item.event_type === eventTypeText) ||
      triggerOptions.all.find((item) => item.event_type === eventTypeText);
    setWorkflowState((current) => ({
      ...current,
      trigger_event_type: eventTypeText,
      channel: preset?.channel || current.channel,
    }));
    setUseCustomEventKey(false);
    setCustomEventTouched(true);
  };

  const renderRunsContent = () => (
    <List dense className="workflows-runs">
      {runs.map((run) => (
        <ListItemText
          key={run.id}
          primary={`${run.status || "unknown"} | step ${run.current_step_order || 0}`}
          secondary={new Date(run.started_at).toLocaleString()}
        />
      ))}
      {!runs.length && (
        <Typography variant="body2" color="text.secondary">
          No runs yet. Run this workflow to see execution history.
        </Typography>
      )}
    </List>
  );

  const renderStepEditorContent = () => {
    if (!selectedStepNode) {
      return (
        <Typography variant="body2" color="text.secondary">
          Select a step node to edit settings.
        </Typography>
      );
    }

    return (
      <Stack spacing={1.25}>
        <TextField size="small" label="Step Name" value={selectedStepNode.data.name || ""} onChange={(event) => updateSelectedNodeData({ name: event.target.value })} />
        <TextField size="small" select label="Step Type" value={selectedStepNode.data.step_type || "action"} onChange={(event) => updateSelectedNodeData({ step_type: event.target.value })}>
          {STEP_TYPE_OPTIONS.map((option) => (
            <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
          ))}
        </TextField>
        <TextField size="small" label="Description" multiline minRows={2} value={selectedStepNode.data.description || ""} onChange={(event) => updateSelectedNodeData({ description: event.target.value })} />

        {selectedStepNode.data.step_type === "action" && (
          <>
            <TextField size="small" label="Skill Key" value={selectedStepNode.data.skill_key || ""} onChange={(event) => updateSelectedNodeData({ skill_key: event.target.value })} />
            <TextField size="small" select label="On Failure" value={selectedStepNode.data.on_failure || "notify"} onChange={(event) => updateSelectedNodeData({ on_failure: event.target.value })}>
              {ON_FAILURE_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
              ))}
            </TextField>
            <FormControlLabel
              control={<Switch checked={Boolean(selectedStepNode.data.requires_approval)} onChange={(event) => updateSelectedNodeData({ requires_approval: event.target.checked })} />}
              label="Requires Approval"
            />
          </>
        )}

        {selectedStepNode.data.step_type === "delay" && (
          <Stack direction="row" spacing={1}>
            <TextField size="small" type="number" label="Delay Hours" inputProps={{ min: 0 }} value={selectedStepNode.data.delay_hours ?? 0} onChange={(event) => updateSelectedNodeData({ delay_hours: Math.max(0, Number(event.target.value || 0)) })} />
            <TextField size="small" type="number" label="Delay Minutes" inputProps={{ min: 0 }} value={selectedStepNode.data.delay_minutes ?? 0} onChange={(event) => updateSelectedNodeData({ delay_minutes: Math.max(0, Number(event.target.value || 0)) })} />
          </Stack>
        )}

        {selectedStepNode.data.step_type === "condition" && (
          <>
            <TextField size="small" label="Condition Field" value={selectedStepNode?.data?.condition?.field || ""} onChange={(event) => updateSelectedConditionField("field", event.target.value)} />
            <TextField size="small" select label="Operator" value={selectedStepNode?.data?.condition?.operator || "equals"} onChange={(event) => updateSelectedConditionField("operator", event.target.value)}>
              {CONDITION_OPERATOR_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Comparison Value" value={selectedStepNode?.data?.condition?.value || ""} onChange={(event) => updateSelectedConditionField("value", event.target.value)} />
            <TextField size="small" select label="If TRUE go to" value={selectedStepNode?.data?.condition?.on_true || ""} onChange={(event) => updateSelectedConditionField("on_true", event.target.value)}>
              <MenuItem value="">No jump</MenuItem>
              {stepOptionsForConditionTargets.map((option) => (
                <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
              ))}
            </TextField>
            <TextField size="small" select label="If FALSE go to" value={selectedStepNode?.data?.condition?.on_false || ""} onChange={(event) => updateSelectedConditionField("on_false", event.target.value)}>
              <MenuItem value="">No jump</MenuItem>
              {stepOptionsForConditionTargets.map((option) => (
                <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
              ))}
            </TextField>
          </>
        )}

        {selectedStepNode.data.step_type === "notification" && (
          <TextField size="small" label="Message Template" multiline minRows={2} value={selectedStepNode?.data?.parameters?.message || ""} onChange={(event) => updateNotificationMessage(event.target.value)} />
        )}

        <Accordion expanded={showAdvancedStep} onChange={(_, expanded) => setShowAdvancedStep(expanded)} disableGutters className="workflows-advanced">
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Typography variant="body2">Advanced JSON</Typography>
          </AccordionSummary>
          <AccordionDetails>
            <Stack spacing={1}>
              <TextField label="Parameters JSON" multiline minRows={4} value={parametersDraft} onChange={(event) => setParametersDraft(event.target.value)} />
              <TextField label="Condition JSON" multiline minRows={4} value={conditionDraft} onChange={(event) => setConditionDraft(event.target.value)} />
            </Stack>
          </AccordionDetails>
        </Accordion>

        {jsonError && <Alert severity="error">{jsonError}</Alert>}

        <Stack direction="row" spacing={1}>
          <Button size="small" variant="outlined" onClick={deleteSelectedNode} color="error">Remove Step</Button>
        </Stack>
      </Stack>
    );
  };

  return (
    <Box className={`workflows-page ${isWorkflowListOpen ? "" : "workflows-page-list-closed"}`}>
      {isWorkflowListOpen && (
        <Paper className="workflows-sidebar" elevation={0}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="h6">Workflows</Typography>
            <Button className="workflows-btn-secondary" variant="outlined" size="small" onClick={createDraftWorkflow}>
              New
            </Button>
          </Stack>
          <List dense className="workflows-list">
            {workflows.map((workflow) => (
              <ListItemButton
                key={workflow.id}
                selected={selectedWorkflowId === workflow.id}
                onClick={() => setSelectedWorkflowId(workflow.id)}
              >
                <ListItemText
                  primary={workflow.name}
                  secondary={`${workflow.trigger_type || "manual"}${workflow.is_active ? "" : " - inactive"}`}
                />
              </ListItemButton>
            ))}
          </List>
        </Paper>
      )}

      <Box className="workflows-main">
        <Paper className="workflows-stage" elevation={0}>
          <Box className="workflows-canvas-layer">
            <ReactFlow
              style={{ width: "100%", height: "100%" }}
              nodes={nodes}
              edges={edges}
              onInit={setReactFlowInstance}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, node) => {
                if (node.id === TRIGGER_NODE_ID) return;
                setSelectedNodeId(node.id);
                setEditorTab("step");
                setEditorDrawerOpen(true);
              }}
              onMoveEnd={(_, viewport) => {
                setCanvasViewport(viewport || DEFAULT_VIEWPORT);
                if (!isProgrammaticViewportChangeRef.current) {
                  setHasUserMovedViewport(true);
                }
              }}
              defaultViewport={canvasViewport}
            >
              <Controls />
              <Background />
            </ReactFlow>
          </Box>

          <Box className="workflows-overlays">
            <Paper className="workflows-overlay-card workflows-overlay-top" elevation={0}>
              <Box className="workflows-command-row">
                {isCompactLayout && (
                  <Button
                    variant="outlined"
                    size="small"
                    className="workflows-btn-secondary"
                    onClick={() => setIsWorkflowListOpen((current) => !current)}
                  >
                    {isWorkflowListOpen ? "Hide Workflows" : "Show Workflows"}
                  </Button>
                )}
                <TextField
                  size="small"
                  label="Name"
                  value={workflowState.name}
                  onChange={(event) => setWorkflowState((current) => ({ ...current, name: event.target.value }))}
                  className="workflows-name-field"
                />
                <FormControlLabel
                  className="workflows-active-toggle"
                  control={
                    <Switch
                      checked={Boolean(workflowState.is_active)}
                      onChange={(event) =>
                        setWorkflowState((current) => ({ ...current, is_active: event.target.checked }))
                      }
                      sx={{
                        "& .MuiSwitch-switchBase.Mui-checked": {
                          color: "#111827",
                        },
                        "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                          backgroundColor: "#6b7280",
                        },
                      }}
                    />
                  }
                  label="Active"
                />
                <Box className="workflows-command-spacer" />
                <Button className="workflows-btn-run" variant="contained" disabled={!isRunnable || running} onClick={runSelectedWorkflow}>
                  Run
                </Button>
                <Button className="workflows-btn-save" variant="contained" disabled={saving || loading} onClick={saveWorkflow}>
                  Save
                </Button>
                <IconButton
                  className="workflows-overflow-trigger"
                  onClick={openActionMenu}
                  aria-label="Open workflow actions"
                  aria-controls={isActionMenuOpen ? "workflow-action-menu" : undefined}
                  aria-expanded={isActionMenuOpen ? "true" : undefined}
                  aria-haspopup="menu"
                >
                  <MoreVertIcon />
                </IconButton>
              </Box>
            </Paper>

            <Paper className="workflows-overlay-card workflows-overlay-trigger" elevation={0}>
              <Box className="workflows-trigger-title-row">
                <Typography variant="subtitle2">Trigger Settings</Typography>
                <IconButton
                  size="small"
                  className={`workflows-trigger-collapse ${isTriggerPanelOpen ? "open" : ""}`}
                  onClick={() => setIsTriggerPanelOpen((current) => !current)}
                  aria-label={isTriggerPanelOpen ? "Collapse trigger settings" : "Expand trigger settings"}
                >
                  <ExpandMoreIcon fontSize="small" />
                </IconButton>
              </Box>

              {isTriggerPanelOpen && (
                <>
                  <Box className="workflows-trigger-grid">
                    <Box className="workflows-trigger-field">
                      <Typography className="workflows-field-label">Trigger Type</Typography>
                      <TextField
                        select
                        size="small"
                        value={workflowState.trigger_type}
                        onChange={(event) => {
                          const triggerType = event.target.value;
                          setWorkflowState((current) => ({
                            ...current,
                            trigger_type: triggerType,
                            ...(triggerType !== "event" ? { trigger_event_type: "" } : {}),
                          }));
                          setCustomEventTouched(false);
                        }}
                        fullWidth
                      >
                        {TRIGGER_OPTIONS.map((option) => (
                          <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
                        ))}
                      </TextField>
                    </Box>

                    {workflowState.trigger_type === "event" && !useCustomEventKey && (
                      <Box className="workflows-trigger-field">
                        <Typography className="workflows-field-label">Event Preset</Typography>
                        <TextField
                          select
                          size="small"
                          value={workflowState.trigger_event_type || ""}
                          onChange={(event) => handlePresetSelect(event.target.value)}
                          fullWidth
                        >
                          {triggerOptions.curated.map((preset) => (
                            <MenuItem key={preset.event_type} value={preset.event_type}>{preset.label}</MenuItem>
                          ))}
                        </TextField>
                      </Box>
                    )}

                    {workflowState.trigger_type !== "event" && (
                      <Box className="workflows-trigger-field">
                        <Typography className="workflows-field-label">Channel</Typography>
                        <TextField
                          size="small"
                          value={workflowState.channel}
                          onChange={(event) => setWorkflowState((current) => ({ ...current, channel: event.target.value }))}
                          fullWidth
                        />
                      </Box>
                    )}
                  </Box>

                  {workflowState.trigger_type === "event" && !useCustomEventKey && selectedEventPreset && (
                    <Box className="workflows-trigger-row">
                      <Chip color="default" variant="outlined" label={`Channel: ${selectedEventPreset.channel || "n/a"}`} />
                      <Typography variant="caption" color="text.secondary">
                        Channel is auto-matched to this event preset.
                      </Typography>
                    </Box>
                  )}

                  {workflowState.trigger_type === "event" && selectedEventPreset?.description && !useCustomEventKey && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      {selectedEventPreset.description}
                    </Typography>
                  )}

                  {workflowState.trigger_type === "event" && (
                    <Accordion
                      expanded={showAdvancedTrigger}
                      onChange={(_, expanded) => setShowAdvancedTrigger(expanded)}
                      disableGutters
                      className="workflows-advanced"
                    >
                      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                        <Typography variant="body2">Advanced Trigger Settings</Typography>
                      </AccordionSummary>
                      <AccordionDetails>
                        <FormControlLabel
                          control={
                            <Switch
                              checked={useCustomEventKey}
                              onChange={(event) => {
                                setUseCustomEventKey(event.target.checked);
                                setCustomEventTouched(true);
                              }}
                              sx={{
                                "& .MuiSwitch-switchBase.Mui-checked": {
                                  color: "#111827",
                                },
                                "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                                  backgroundColor: "#6b7280",
                                },
                              }}
                            />
                          }
                          label="Use custom event key"
                        />

                        {useCustomEventKey && (
                          <Stack spacing={1} mt={1}>
                            <TextField
                              size="small"
                              label="Event Key"
                              value={workflowState.trigger_event_type}
                              onChange={(event) => setWorkflowState((current) => ({ ...current, trigger_event_type: event.target.value }))}
                            />
                            <TextField
                              size="small"
                              label="Channel"
                              value={workflowState.channel}
                              onChange={(event) => setWorkflowState((current) => ({ ...current, channel: event.target.value }))}
                            />
                            {channelMismatchMessage && <Alert severity="warning">{channelMismatchMessage}</Alert>}
                          </Stack>
                        )}
                      </AccordionDetails>
                    </Accordion>
                  )}
                </>
              )}
            </Paper>

            <Paper className="workflows-overlay-card workflows-overlay-status" elevation={0}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                <Chip size="small" label={`Connected steps: ${connectedStepCount}`} />
                <Chip size="small" color={isRunnable ? "success" : "default"} label={isRunnable ? "Runnable" : "Not Runnable"} />
                <Typography className="workflows-status-help">{triggerHelpText}</Typography>
              </Stack>
              {notice && (
                <Alert sx={{ mt: 1 }} severity={notice.type}>{notice.message}</Alert>
              )}
            </Paper>
          </Box>
        </Paper>

        <Menu
          id="workflow-action-menu"
          anchorEl={actionMenuAnchorEl}
          open={isActionMenuOpen}
          onClose={closeActionMenu}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
          transformOrigin={{ vertical: "top", horizontal: "right" }}
        >
          <MenuItem onClick={() => runSecondaryAction("add_step")}>
            <ListItemIcon>
              <AddCircleOutlineIcon fontSize="small" />
            </ListItemIcon>
            Add Step
          </MenuItem>
          <MenuItem onClick={() => runSecondaryAction("auto_arrange")}>
            <ListItemIcon>
              <AccountTreeOutlinedIcon fontSize="small" />
            </ListItemIcon>
            Auto Arrange
          </MenuItem>
          <MenuItem onClick={() => runSecondaryAction("reset_view")}>
            <ListItemIcon>
              <CenterFocusWeakIcon fontSize="small" />
            </ListItemIcon>
            Reset View
          </MenuItem>
          <MenuItem onClick={() => runSecondaryAction("runs")}>
            <ListItemIcon>
              <PlaylistPlayIcon fontSize="small" />
            </ListItemIcon>
            Open Runs ({runs.length})
          </MenuItem>
          <Divider />
          <MenuItem onClick={() => runSecondaryAction("delete")} disabled={!workflowState.id} className="workflows-danger-item">
            <ListItemIcon>
              <DeleteOutlineIcon fontSize="small" />
            </ListItemIcon>
            Delete Workflow
          </MenuItem>
        </Menu>

        <Drawer
          anchor="right"
          open={editorDrawerOpen}
          onClose={closeEditorDrawer}
          className="workflows-drawer"
          PaperProps={{ className: "workflows-drawer-paper" }}
        >
          <Box className="workflows-drawer-header">
            <Typography variant="subtitle1">{editorTab === "step" ? "Step Editor" : "Recent Runs"}</Typography>
            <IconButton size="small" onClick={closeEditorDrawer} aria-label="Close editor drawer">
              <CloseIcon fontSize="small" />
            </IconButton>
          </Box>
          <Tabs
            value={editorTab}
            onChange={(_, value) => setEditorTab(value)}
            className="workflows-drawer-tabs"
            variant="fullWidth"
          >
            <Tab value="step" label={selectedStepNode ? "Step" : "Step (Select Node)"} />
            <Tab value="runs" label={`Runs (${runs.length})`} />
          </Tabs>
          <Divider />
          <Box className="workflows-drawer-body">
            {editorTab === "step" ? renderStepEditorContent() : renderRunsContent()}
          </Box>
          <Divider />
          <Stack direction="row" spacing={1} className="workflows-drawer-footer">
            <Button size="small" variant="outlined" onClick={closeEditorDrawer}>Close</Button>
            <Button
              size="small"
              variant="outlined"
              onClick={() => {
                setSelectedNodeId(null);
                setEditorDrawerOpen(false);
              }}
              disabled={!selectedStepNode}
            >
              Close + Clear
            </Button>
          </Stack>
        </Drawer>
      </Box>
    </Box>
  );
}

export default Workflows;

import React, { useEffect, useState } from "react";
import ApartmentIcon from "@mui/icons-material/Apartment";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import AssignmentTurnedInIcon from "@mui/icons-material/AssignmentTurnedIn";
import AssessmentIcon from "@mui/icons-material/Assessment";
import AttachMoneyIcon from "@mui/icons-material/AttachMoney";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import BuildIcon from "@mui/icons-material/Build";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import CreditCardIcon from "@mui/icons-material/CreditCard";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import PaymentIcon from "@mui/icons-material/Payment";
import PeopleIcon from "@mui/icons-material/People";
import PeopleOutlineIcon from "@mui/icons-material/PeopleOutline";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import ReceiptIcon from "@mui/icons-material/Receipt";
import RefreshIcon from "@mui/icons-material/Refresh";
import SendIcon from "@mui/icons-material/Send";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  IconButton,
  Paper,
  Snackbar,
  TextField,
  Typography,
} from "@mui/material";
import { useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { Link } from "react-router-dom";
import {
  Area,
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  agentChat,
  getApplications,
  getAgentSkills,
  getAgentTaskSummary,
  getAgentTasks,
  getPayments,
  getProperties,
  getScreenings,
  getTenants,
  getUnits,
  runAgentSkill,
  executeAgentTask,
  dismissAgentTask,
  provideAgentTaskInput,
  getLeases,
  getMaintenanceRequests,
  getBills,
} from "../services/api";
import { useUser } from "../services/userContext";

const parseList = (payload) => {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (Array.isArray(payload?.results)) {
    return payload.results;
  }
  if (Array.isArray(payload?.rows)) {
    return payload.rows;
  }
  if (Array.isArray(payload?.data)) {
    return payload.data;
  }
  return [];
};

const toDate = (value) => {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const toDateOnly = (value) => {
  const parsed = toDate(value);
  if (!parsed) {
    return null;
  }
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

const parseMoney = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
};

export const getRelativeTime = (date) => {
  const now = new Date();
  const d = new Date(date);
  const diff = Math.floor((now - d) / 1000);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hours ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)} days ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

const getTenantName = (leaseOrRecord) => {
  const tenant = leaseOrRecord?.tenant_detail || leaseOrRecord?.tenant || {};
  const full = `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim();
  return full || tenant.name || "Unknown Tenant";
};

const getLeaseLocation = (lease) => {
  const unitNumber =
    lease?.unit_detail?.unit_number ||
    lease?.unit?.unit_number ||
    lease?.unit_number ||
    "";
  const propertyName =
    lease?.property_name ||
    lease?.property?.name ||
    lease?.unit_detail?.property_name ||
    lease?.unit_detail?.property?.name ||
    "";
  if (propertyName && unitNumber) {
    return `${propertyName} - ${unitNumber}`;
  }
  return propertyName || unitNumber || "";
};

const getDaysUntil = (value) => {
  const target = toDate(value);
  if (!target) {
    return null;
  }
  const today = toDateOnly(new Date());
  if (!today) {
    return null;
  }
  return Math.floor((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

const billAmount = (bill) =>
  parseMoney(
    bill.total_amount ||
      bill.amount_total ||
      bill.total ||
      bill.amount ||
      bill.amount_due ||
      bill.balance_due ||
      0
  );

const billPaid = (bill) => parseMoney(bill.paid_amount || bill.amount_paid || bill.paid || 0);

const billBalance = (bill) => {
  if (bill.balance_due !== undefined && bill.balance_due !== null) {
    return Math.max(parseMoney(bill.balance_due), 0);
  }
  return Math.max(billAmount(bill) - billPaid(bill), 0);
};

const billDueDate = (bill) => toDate(bill.due_date || bill.dueDate || bill.due_on);

const isUnpaidBill = (bill) => {
  const status = String(bill.status || bill.payment_status || "").toLowerCase();
  if (["paid", "cancelled", "void", "completed"].includes(status)) {
    return false;
  }
  return billBalance(bill) > 0;
};

const getBillVendorName = (bill) => {
  const vendor = bill.vendor_detail || bill.vendor || {};
  return vendor.name || bill.vendor_name || bill.vendor?.name || "Unknown Vendor";
};

const getBillDescription = (bill) => bill.description || bill.note || bill.notes || bill.title || "-";

const isLeaseActive = (lease) => {
  if (Object.prototype.hasOwnProperty.call(lease, "is_active")) {
    return Boolean(lease.is_active);
  }
  return String(lease.status || lease.state || "").toLowerCase() === "active";
};

const getPaymentTenant = (payment) => {
  const tenant = payment?.lease_detail?.tenant_detail || payment?.tenant_detail || payment?.tenant || {};
  const full = `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim();
  return full || tenant.name || "Unknown Tenant";
};

const getPaymentAmount = (payment) => parseMoney(payment.amount || payment.total || payment.total_amount || 0);

const getPaymentDate = (payment) =>
  toDate(payment.payment_date || payment.created_at || payment.date);

const getMaintenanceIssue = (request) =>
  request.title || request.issue || request.description || request.subject || "Maintenance request";

const getMaintenanceUnit = (request) => {
  const unitNumber = request?.unit_detail?.unit_number || request?.unit_number || request?.unit || "";
  if (unitNumber) {
    return `Unit ${String(unitNumber).replace(/^unit\s+/i, "")}`;
  }
  return request.unit_detail?.unit_name || request.unit_label || "";
};

const getMaintenanceDate = (request) =>
  toDate(request.updated_at || request.created_at || request.submitted_at || request.date);

const getApplicationApplicant = (application) => {
  const full = `${application?.first_name || ""} ${application?.last_name || ""}`.trim();
  return (
    full ||
    application?.full_name ||
    application?.applicant_name ||
    application?.email ||
    `Applicant #${application?.id}`
  );
};

const getApplicationUnit = (application) => {
  const unitDetail = application?.unit_detail || application?.unit || {};
  const propertyName =
    unitDetail?.property_name ||
    unitDetail?.property?.name ||
    application?.property_name ||
    application?.property?.name ||
    application?.listing?.property_name ||
    "";
  const unitNumber =
    unitDetail?.unit_number ||
    unitDetail?.unit?.unit_number ||
    application?.unit_number ||
    application?.unit?.unit_number ||
    "";
  if (propertyName && unitNumber) {
    return `${propertyName} - Unit ${unitNumber}`;
  }
  if (unitNumber) {
    return `Unit ${unitNumber}`;
  }
  return propertyName || "";
};

const getApplicationDate = (application) => toDate(application.created_at || application.submitted_at || application.date);

const makeCardStyle = (overrides = {}) => ({
  backgroundColor: "rgba(255,255,255,0.03)",
  border: "1px solid rgba(255,255,255,0.06)",
  borderRadius: "16px",
  ...overrides,
});

const AGENT_SKILL_CONFIG = {
  collections: { icon: <AttachMoneyIcon />, color: "#9C27B0", label: "Collections" },
  leasing: { icon: <PeopleOutlineIcon />, color: "#2196F3", label: "Leasing" },
  maintenance: { icon: <BuildIcon />, color: "#4CAF50", label: "Maintenance" },
  bookkeeping: { icon: <AccountBalanceIcon />, color: "#FF9800", label: "Bookkeeping" },
  compliance: { icon: <VerifiedUserIcon />, color: "#F44336", label: "Compliance" },
};
const AGENT_SKILL_FILTER_OPTIONS = ["All", "Collections", "Leasing", "Maintenance", "Bookkeeping", "Compliance"];
const AGENT_SKILL_DISPLAY_ORDER = ["bookkeeping", "collections", "compliance", "leasing", "maintenance"];

const AGENT_PRIORITY_COLORS = {
  high: "#f44336",
  medium: "#ff9800",
  low: "#4caf50",
  urgent: "#f44336",
};

const AGENT_STATUS_CONFIG = {
  pending: { label: "Pending", color: "warning" },
  awaiting_input: { label: "Awaiting Input", color: "info" },
  completed: { label: "Completed", color: "success" },
  dismissed: { label: "Dismissed", color: "default" },
  failed: { label: "Failed", color: "error" },
  approved: { label: "Pending", color: "warning" },
  executing: { label: "Pending", color: "warning" },
};

const AGENT_TASK_STATUS_ORDER = {
  awaiting_input: 0,
  pending: 1,
  approved: 1,
  executing: 1,
  completed: 2,
  dismissed: 3,
  failed: 4,
  default: 99,
};

const hasResultPayload = (value) =>
  Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length > 0);

const formatResultValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "";
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }

  if (Array.isArray(value)) {
    const values = value
      .map((entry) => formatResultValue(entry))
      .filter((entry) => Boolean(entry))
      .map((entry) => `- ${entry}`);
    return values.length ? values.join(" ; ") : "";
  }

  if (typeof value === "object") {
    const rows = Object.entries(value)
      .map(([subKey, subValue]) => {
        const rendered = formatResultValue(subValue);
        if (!rendered) {
          return "";
        }
        return `${subKey}: ${rendered}`;
      })
      .filter(Boolean);

    return rows.length ? rows.join(" | ") : "";
  }

  return "";
};

const normalizeResultRows = (result) => {
  if (!hasResultPayload(result)) {
    return [];
  }

  const rows = [];
  const seen = new Set();

  const message = typeof result.message === "string" ? result.message.trim() : "";
  const error = typeof result.error === "string" ? result.error.trim() : "";

  if (message) {
    rows.push({ key: "message", label: "Message", value: message });
    seen.add("message");
  }
  if (error) {
    rows.push({ key: "error", label: "Error", value: error });
    seen.add("error");
  }

  Object.entries(result).forEach(([key, value]) => {
    if (seen.has(key)) {
      return;
    }
    if (value === undefined || value === null || value === "") {
      return;
    }
    const renderedValue = formatResultValue(value);
    if (!renderedValue) {
      return;
    }
    rows.push({
      key,
      label: key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()),
      value: renderedValue,
    });
  });

  return rows;
};

const parseRecommendation = (task) => {
  if (!task?.recommended_action) {
    return null;
  }
  try {
    const parsed = typeof task.recommended_action === "object" ? task.recommended_action : JSON.parse(task.recommended_action);
    if (typeof parsed === "object" && parsed !== null) {
      return parsed;
    }
  } catch {
    // Not JSON, return as plain text
  }
  return { text: task.recommended_action };
};

const getAgentSkillInfo = (skillType) => AGENT_SKILL_CONFIG[skillType] || {
  icon: <AutoAwesomeIcon />,
  color: "#7C5CFC",
  label: skillType || "Agent",
};

const formatAgentTimestamp = (value) => {
  const parsed = toDate(value);
  if (!parsed) {
    return "Never";
  }
  return `${parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} ${parsed.toLocaleTimeString(
    "en-US",
    { hour: "numeric", minute: "2-digit" }
  )}`;
};

const AgentSkillCard = ({ skill, onToggle }) => {
  const skillConfig = getAgentSkillInfo(skill.skill_type);
  return (
    <Box
      sx={{
        minWidth: 160,
        p: 2,
        borderRadius: "12px",
        backgroundColor: skill.status === "active" ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.01)",
        border: `1px solid ${skill.status === "active" ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.03)"}`,
        opacity: skill.status === "active" ? 1 : 0.5,
        cursor: "pointer",
        "&:hover": { border: `1px solid ${skillConfig.color}30` },
        transition: "all 0.2s",
      }}
      onClick={() => onToggle(skill.id)}
    >
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1.5 }}>
        <Box sx={{ color: skillConfig.color, display: "flex" }}>
          {React.cloneElement(skillConfig.icon, { fontSize: "small" })}
        </Box>
        <Box
          sx={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            backgroundColor: skill.status === "active" ? "#27ca40" : "#9ca3af",
            boxShadow: skill.status === "active" ? "0 0 6px rgba(39,202,64,0.5)" : "none",
          }}
        />
      </Box>
      <Typography variant="caption" sx={{ fontWeight: 600, color: "#fff", display: "block" }}>
        {skillConfig.label}
      </Typography>
      <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.3)", fontSize: "0.65rem" }}>
        {skill.tasks_pending > 0 ? `${skill.tasks_pending} pending` : "All clear"}
      </Typography>
    </Box>
  );
};

function Dashboard() {
  const { role, user } = useUser();
  const theme = useTheme();
  const [counts, setCounts] = useState({
    properties: 0,
    units: 0,
    tenants: 0,
    activeLeases: 0,
    openMaintenance: 0,
    myPayments: 0,
    myMaintenance: 0,
    myLeaseInfo: 0,
    pendingConsentScreening: null,
  });
  const [revenueData, setRevenueData] = useState([]);
  const [occupancyData, setOccupancyData] = useState([
    { name: "Occupied", value: 0 },
    { name: "Vacant", value: 0 },
  ]);
  const [maintenanceStatusData, setMaintenanceStatusData] = useState([]);
  const [tenantAmountDue, setTenantAmountDue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [upcomingExpirations, setUpcomingExpirations] = useState([]);
  const [outstandingBills, setOutstandingBills] = useState([]);
  const [isBillsAvailable, setIsBillsAvailable] = useState(true);
  const [recentActivity, setRecentActivity] = useState([]);
  const [agentSkills, setAgentSkills] = useState([]);
  const [pendingTasks, setPendingTasks] = useState([]);
  const [taskSummary, setTaskSummary] = useState({});
  const [isAgentAvailable, setIsAgentAvailable] = useState(true);
  const [agentsRunning, setAgentsRunning] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });
  const [agentSkillFilter, setAgentSkillFilter] = useState("All");
  const [agentInput, setAgentInput] = useState("");
  const [runningSkillIds, setRunningSkillIds] = useState({});
  const [runAllProgress, setRunAllProgress] = useState("");
  const [agentTaskInput, setAgentTaskInput] = useState({});
  const [agentTaskBusy, setAgentTaskBusy] = useState({});
  const [agentPromptBusy, setAgentPromptBusy] = useState(false);

  const getAgentRequestParams = () => {
    const params = {};
    if (agentSkillFilter !== "All") {
      params.skill_type = agentSkillFilter.toLowerCase();
    }
    return params;
  };

  const fetchAgentData = async (options = {}) => {
    try {
      const params = options.params || getAgentRequestParams();
      const [skillsRes, feedRes, summaryRes] = await Promise.all([
        getAgentSkills(),
        getAgentTasks(params),
        getAgentTaskSummary(),
      ]);
      const normalizedSkills = parseList(skillsRes?.data);
      const normalizedTasks = parseList(feedRes?.data?.results || feedRes?.data);
      setAgentSkills(normalizedSkills);
      setPendingTasks(normalizedTasks);
      setTaskSummary(summaryRes?.data || {});
      setIsAgentAvailable(true);
    } catch (err) {
      if ([403, 404].includes(err?.response?.status)) {
        setIsAgentAvailable(false);
        setTaskSummary({
          pending: 0,
          awaiting_input: 0,
          completed_today: 0,
          total_active: 0,
          by_skill: {},
        });
        setAgentSkills([]);
        setPendingTasks([]);
      } else {
        setTaskSummary({
          pending: 0,
          awaiting_input: 0,
          completed_today: 0,
          total_active: 0,
          by_skill: {},
        });
        setAgentSkills([]);
        setPendingTasks([]);
        console.error("Agent data fetch error:", err);
      }
    }
  };

  useEffect(() => {
    const loadDashboard = async () => {
      setLoading(true);
      setError("");
      setUpcomingExpirations([]);
      setOutstandingBills([]);
      setRecentActivity([]);
      setIsBillsAvailable(true);

      let leaseItems = [];
      let paymentItems = [];
      let maintenanceItems = [];
      let applicationItems = [];

      try {
        if (role === "tenant") {
          const tenantId = user?.tenant_id;
          const [paymentsRes, maintenanceRes, leasesRes, screeningsRes] = await Promise.all([
            getPayments(),
            getMaintenanceRequests(),
            getLeases(),
            getScreenings(),
          ]);

          paymentItems = parseList(paymentsRes.data).filter(
            (item) =>
              !tenantId ||
              item.lease_detail?.tenant === tenantId ||
              item.lease_detail?.tenant_detail?.id === tenantId
          );
          maintenanceItems = parseList(maintenanceRes.data).filter(
            (item) =>
              !tenantId ||
              item.tenant_detail?.id === tenantId ||
              item.tenant === tenantId
          );
          leaseItems = parseList(leasesRes.data).filter(
            (item) =>
              !tenantId ||
              item.tenant_detail?.id === tenantId ||
              item.tenant === tenantId
          );

          const activeLease = leaseItems
            .filter((item) => item.is_active)
            .sort((a, b) => new Date(b.start_date) - new Date(a.start_date))[0];
          const pendingConsentScreening = parseList(screeningsRes.data).find(
            (screening) => screening.consent_status === "pending"
          );

          setCounts((prev) => ({
            ...prev,
            myPayments: paymentItems.length,
            myMaintenance: maintenanceItems.length,
            myLeaseInfo: leaseItems.filter((item) => item.is_active).length,
            pendingConsentScreening,
          }));
          setTenantAmountDue(activeLease ? Number(activeLease.monthly_rent || 0) : null);
        } else {
          const [propertiesRes, unitsRes, leasesRes, maintenanceRes, paymentsRes, tenantsRes] = await Promise.all([
            getProperties(),
            getUnits(),
            getLeases(),
            getMaintenanceRequests(),
            getPayments(),
            getTenants(),
          ]);
          leaseItems = parseList(leasesRes.data);
          maintenanceItems = parseList(maintenanceRes.data);
          paymentItems = parseList(paymentsRes.data);
          const units = parseList(unitsRes.data);
          const openMaintenance = maintenanceItems.filter(
            (item) => item.status !== "completed" && item.status !== "cancelled"
          ).length;
          const activeLeases = leaseItems.filter((item) => item.is_active).length;

          setCounts({
            properties: parseList(propertiesRes.data).length,
            units: units.length,
            tenants: parseList(tenantsRes.data).length,
            activeLeases,
            openMaintenance,
            myPayments: 0,
            myMaintenance: 0,
            myLeaseInfo: 0,
          });

          const occupiedUnits = units.filter((item) => !item.is_available).length;
          const vacantUnits = Math.max(units.length - occupiedUnits, 0);
          setOccupancyData([
            { name: "Occupied", value: occupiedUnits },
            { name: "Vacant", value: vacantUnits },
          ]);

          const statusCounts = {
            submitted: 0,
            in_progress: 0,
            completed: 0,
            cancelled: 0,
          };
          maintenanceItems.forEach((item) => {
            if (statusCounts[item.status] !== undefined) {
              statusCounts[item.status] += 1;
            }
          });
          setMaintenanceStatusData([
            { status: "Submitted", count: statusCounts.submitted },
            { status: "In Progress", count: statusCounts.in_progress },
            { status: "Completed", count: statusCounts.completed },
            { status: "Cancelled", count: statusCounts.cancelled },
          ]);

          const monthBuckets = new Map();
          const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "short" });
          const fullMonthFormatter = new Intl.DateTimeFormat("en-US", {
            month: "short",
            year: "numeric",
          });
          const now = new Date();
          const months = [];
          for (let i = 11; i >= 0; i -= 1) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            months.push({
              key,
              label: monthFormatter.format(d),
              fullLabel: fullMonthFormatter.format(d),
            });
            monthBuckets.set(key, 0);
          }

          paymentItems.forEach((payment) => {
            if (!payment.payment_date) {
              return;
            }
            const d = new Date(`${payment.payment_date}T00:00:00`);
            if (Number.isNaN(d.getTime())) {
              return;
            }
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            if (!monthBuckets.has(key)) {
              return;
            }
            const next = Number(monthBuckets.get(key) || 0) + Number(payment.amount || 0);
            monthBuckets.set(key, next);
          });

          setRevenueData(
            months.map((month) => ({
              month: month.label,
              fullMonth: month.fullLabel,
              total: Number(monthBuckets.get(month.key) || 0),
            }))
          );
          setTenantAmountDue(null);
        }
      } catch (err) {
        setError("Unable to load dashboard data.");
      }

      try {
        const applicationsRes = await getApplications();
        applicationItems = parseList(applicationsRes.data);
      } catch {
        applicationItems = [];
      }

      const nextSixtyDays = new Date();
      nextSixtyDays.setHours(0, 0, 0, 0);
      nextSixtyDays.setDate(nextSixtyDays.getDate() + 60);
      const expirations = leaseItems
        .filter((lease) => {
          if (!isLeaseActive(lease)) {
            return false;
          }
          const endDate = toDate(lease.end_date);
          const today = toDateOnly(new Date());
          if (!endDate || !today) {
            return false;
          }
          return endDate >= today && endDate <= nextSixtyDays;
        })
        .map((lease) => ({
          id: lease.id,
          tenantName: getTenantName(lease),
          location: getLeaseLocation(lease),
          daysRemaining: getDaysUntil(lease.end_date),
        }))
        .filter((entry) => entry.daysRemaining !== null)
        .sort((a, b) => a.daysRemaining - b.daysRemaining)
        .slice(0, 5);
      setUpcomingExpirations(expirations);

      try {
        const billsRes = await getBills();
        const bills = parseList(billsRes.data)
          .filter(isUnpaidBill)
          .map((bill) => {
            const dueDate = billDueDate(bill);
            return {
              id: bill.id,
              vendorName: getBillVendorName(bill),
              description: getBillDescription(bill),
              amountDue: billBalance(bill),
              dueDateText: dueDate
                ? dueDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })
                : "-",
              isOverdue: dueDate && dueDate.getTime() < Date.now(),
              dueDateValue: dueDate ? dueDate.getTime() : Number.MAX_SAFE_INTEGER,
            };
          })
          .filter((bill) => bill.amountDue > 0)
          .sort((a, b) => {
            if (a.dueDateValue === Number.MAX_SAFE_INTEGER && b.dueDateValue === Number.MAX_SAFE_INTEGER) {
              return 0;
            }
            if (a.dueDateValue === Number.MAX_SAFE_INTEGER) return 1;
            if (b.dueDateValue === Number.MAX_SAFE_INTEGER) return -1;
            return a.dueDateValue - b.dueDateValue;
          });
        setOutstandingBills(bills.slice(0, 5));
        setIsBillsAvailable(true);
      } catch (billError) {
        setOutstandingBills([]);
        setIsBillsAvailable(false);
      }

      const paymentActivity = parseList(paymentItems)
        .map((payment) => {
          const date = getPaymentDate(payment);
          if (!date) {
            return null;
          }
          return {
            id: `payment-${payment.id}`,
            date,
            dotColor: "#22c55e",
            text: `Payment of ${getPaymentAmount(payment).toLocaleString("en-US", {
              style: "currency",
              currency: "USD",
            })} received from ${getPaymentTenant(payment)}`,
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.date - a.date)
        .slice(0, 4);

      const maintenanceActivity = parseList(maintenanceItems)
        .map((request) => {
          const date = getMaintenanceDate(request);
          if (!date) {
            return null;
          }
          const issue = getMaintenanceIssue(request);
          const unit = getMaintenanceUnit(request);
          return {
            id: `maintenance-${request.id}`,
            date,
            dotColor: "#f59e0b",
            text: `Maintenance request: ${issue}${unit ? ` (${unit})` : ""}`,
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.date - a.date)
        .slice(0, 3);

      const applicationActivity = parseList(applicationItems)
        .map((application) => {
          const date = getApplicationDate(application);
          if (!date) {
            return null;
          }
          const unit = getApplicationUnit(application);
          return {
            id: `application-${application.id}`,
            date,
            dotColor: "#3b82f6",
            text: `New application from ${getApplicationApplicant(application)}${unit ? ` for ${unit}` : ""}`,
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.date - a.date)
        .slice(0, 3);

      setRecentActivity(
        [...paymentActivity, ...maintenanceActivity, ...applicationActivity]
          .sort((a, b) => b.date - a.date)
          .slice(0, 8)
      );

      setLoading(false);
    };

      loadDashboard();
    }, [role, user?.tenant_id, user?.id]);

  useEffect(() => {
    if (!isAgentAvailable) {
      return;
    }
    fetchAgentData();
    const intervalId = setInterval(() => {
      fetchAgentData();
    }, 30000);
    return () => clearInterval(intervalId);
  }, [agentSkillFilter, isAgentAvailable, role, user?.tenant_id, user?.id]);

  const totalUnits = occupancyData.reduce((sum, item) => sum + item.value, 0);
  const occupiedUnits = occupancyData.find((item) => item.name === "Occupied")?.value || 0;
  const occupancyRate = totalUnits ? Math.round((occupiedUnits / totalUnits) * 100) : 0;
  const occupancySeries = occupancyData.map((entry) => ({
    ...entry,
    color:
      entry.name === "Occupied"
        ? theme.palette.primary.main
        : alpha(theme.palette.text.secondary, theme.palette.mode === "light" ? 0.22 : 0.2),
  }));
  const statusColorByLabel = {
    Submitted: theme.palette.info.main,
    "In Progress": theme.palette.warning.main,
    Completed: theme.palette.success.main,
    Cancelled: theme.palette.error.main,
  };
  const maintenanceSeries = maintenanceStatusData.map((entry) => ({
    ...entry,
    color: statusColorByLabel[entry.status] || theme.palette.text.secondary,
  }));

  const cards =
    role === "tenant"
      ? [
          {
            title: "My Payments",
            value: counts.myPayments,
            path: "/pay-rent",
            icon: <PaymentIcon sx={{ color: theme.palette.primary.main, opacity: 0.7, fontSize: 18 }} />,
          },
          {
            title: "My Maintenance Requests",
            value: counts.myMaintenance,
            path: "/my-maintenance",
            icon: <BuildIcon sx={{ color: theme.palette.warning.main, opacity: 0.7, fontSize: 18 }} />,
          },
          {
            title: "My Lease Info",
            value: counts.myLeaseInfo,
            path: "/my-lease",
            icon: <AssignmentTurnedInIcon sx={{ color: theme.palette.success.main, opacity: 0.7, fontSize: 18 }} />,
          },
        ]
      : [
          {
            title: "Total Properties",
            value: counts.properties,
            icon: (
              <ApartmentIcon
                sx={{ color: theme.palette.primary.main, opacity: 0.7, fontSize: 18 }}
              />
            ),
          },
          {
            title: "Total Units",
            value: counts.units,
            icon: (
              <HomeWorkIcon sx={{ color: theme.palette.info.main, opacity: 0.7, fontSize: 18 }} />
            ),
          },
          {
            title: "Total Tenants",
            value: counts.tenants,
            icon: <PeopleIcon sx={{ color: theme.palette.primary.light, opacity: 0.7, fontSize: 18 }} />,
          },
          {
            title: "Active Leases",
            value: counts.activeLeases,
            icon: <AssignmentTurnedInIcon sx={{ color: theme.palette.success.main, opacity: 0.7, fontSize: 18 }} />,
          },
          {
            title: "Open Requests",
            value: counts.openMaintenance,
            icon: <BuildIcon sx={{ color: theme.palette.warning.main, opacity: 0.7, fontSize: 18 }} />,
          },
        ];
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const normalizeAgentStatus = (status) => {
    const normalized = String(status || "pending").toLowerCase();
    return normalized === "approved" || normalized === "executing" ? "pending" : normalized;
  };
  const summaryBySkill = (taskSummary?.by_skill && typeof taskSummary.by_skill === "object" ? taskSummary.by_skill : {});
  const hasSummaryBySkill =
    summaryBySkill &&
    Object.prototype.hasOwnProperty.call(taskSummary || {}, "by_skill");
  const hasSummaryData =
    hasSummaryBySkill || Object.prototype.hasOwnProperty.call(taskSummary || {}, "pending");

  const isActiveTask = (task) => {
    const statusValue = (task && typeof task === "object" && "status" in task) ? task.status : task;
    const status = normalizeAgentStatus(statusValue);
    return status === "pending" || status === "awaiting_input";
  };

  const summaryFallbackCount = (getter, fallbackValue = 0) => {
    if (!hasSummaryData) {
      return fallbackValue;
    }
    return Number(getter()) || 0;
  };

  const pendingCount = summaryFallbackCount(() => taskSummary?.pending, 0);
  const awaitingInputCount = summaryFallbackCount(() => taskSummary?.awaiting_input, 0);
  const completedTodayCount = summaryFallbackCount(() => taskSummary?.completed_today, 0);
  const fallbackActiveCount = pendingTasks.filter((task) => isActiveTask(task)).length;
  const summaryActiveBySkill = Object.values(summaryBySkill || {}).reduce(
    (sum, entry) =>
      sum +
      Number(
        entry?.active ??
          (Number(entry?.pending || 0) +
            Number(entry?.awaiting_input || 0) +
            Number(entry?.approved || 0) +
            Number(entry?.executing || 0))
      ),
    0
  );
  const totalActiveCount = summaryFallbackCount(
    () => Number(taskSummary?.total_active || 0) || Number(summaryBySkill?.total_active || 0) || summaryActiveBySkill,
    fallbackActiveCount
  );

  const getSkillActiveCount = (skillType = "all") => {
    if (!skillType || String(skillType).toLowerCase() === "all") {
      return totalActiveCount;
    }
    const normalized = String(skillType).toLowerCase();
    const summaryEntry = summaryBySkill[normalized] || {};
    const hasSummaryEntry = Object.prototype.hasOwnProperty.call(summaryBySkill, normalized);
    const activeCount =
      summaryEntry.active ??
      (Number(summaryEntry.pending || 0) +
        Number(summaryEntry.awaiting_input || 0) +
        Number(summaryEntry.approved || 0) +
        Number(summaryEntry.executing || 0));
    if (hasSummaryEntry) {
      return Number(activeCount) > 0 ? Number(activeCount) : 0;
    }
    return pendingTasks.filter((task) => {
      if (String(task?.skill_type || "").toLowerCase() !== normalized) {
        return false;
      }
      const taskStatus = String(task?.status || "pending").toLowerCase();
      return isActiveTask(taskStatus);
    }).length;
  };
  const getSkillFilterLabel = (filter) => {
    const normalized = String(filter || "").toLowerCase();
    if (normalized === "all") {
      return `All (${totalActiveCount})`;
    }
    return `${filter} (${getSkillActiveCount(normalized)})`;
  };
  const lastScanTime = "Live";
  const filteredTasks = pendingTasks.filter((task) => {
      if (agentSkillFilter !== "All" && (task.skill_type || "").toLowerCase() !== agentSkillFilter.toLowerCase()) {
        return false;
      }
      return true;
    }).sort((left, right) => {
      const normalizedLeftStatus = normalizeAgentStatus(left?.status);
      const normalizedRightStatus = normalizeAgentStatus(right?.status);
      const leftOrder =
        AGENT_TASK_STATUS_ORDER[normalizedLeftStatus] ?? AGENT_TASK_STATUS_ORDER.default;
      const rightOrder =
        AGENT_TASK_STATUS_ORDER[normalizedRightStatus] ?? AGENT_TASK_STATUS_ORDER.default;

    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }

      const leftTime = toDate(left?.created_at);
      const rightTime = toDate(right?.created_at);
      if (leftTime && rightTime) {
        return rightTime.getTime() - leftTime.getTime();
      }
      if (leftTime) {
        return -1;
    }
    if (rightTime) {
      return 1;
    }
    return 0;
  });

  const orderedAgentSkills = [...agentSkills]
    .filter((skill) => skill?.is_active !== false)
    .sort((left, right) => {
      const leftIndex = AGENT_SKILL_DISPLAY_ORDER.indexOf((left?.skill_type || "").toLowerCase());
      const rightIndex = AGENT_SKILL_DISPLAY_ORDER.indexOf((right?.skill_type || "").toLowerCase());
      const l = leftIndex === -1 ? AGENT_SKILL_DISPLAY_ORDER.length : leftIndex;
      const r = rightIndex === -1 ? AGENT_SKILL_DISPLAY_ORDER.length : rightIndex;
      if (l === r) {
        return String(left?.name || "").localeCompare(String(right?.name || ""));
      }
      return l - r;
    });

  const AgentMessage = ({
    task,
    isLast,
    onApproveAndRun,
    onDismiss,
    onSubmitInput,
    inputValue,
    onInputChange,
    actionBusy,
  }) => {
    const taskStatus = String(task?.status || "pending");
    const lowerStatus = taskStatus.toLowerCase();
    const normalizedStatus =
      lowerStatus === "approved" || lowerStatus === "executing" ? "pending" : lowerStatus;
    const statusConfig = AGENT_STATUS_CONFIG[normalizedStatus] || {
      label: taskStatus,
      color: "default",
    };
    const skillConfig = getAgentSkillInfo(task?.skill_type);
    const priority = task?.priority || "low";
    const priorityColor = AGENT_PRIORITY_COLORS[priority] || AGENT_PRIORITY_COLORS.medium;
    const isBusy = Boolean(actionBusy?.[task?.id]);
    const [descriptionExpanded, setDescriptionExpanded] = useState(false);
    const [localInput, setLocalInput] = useState(inputValue || "");
    const description = task?.description || "No description provided.";
    const shortDescription =
      description.length > 170 && !descriptionExpanded ? `${description.slice(0, 170)}...` : description;
    const resultRows = normalizeResultRows(task?.result);
    const showResult =
      (normalizedStatus === "completed" || normalizedStatus === "failed") &&
      resultRows.length > 0;

    const handleSubmitInput = () => {
      if (!localInput.trim() || isBusy) {
        return;
      }
      onSubmitInput?.(task.id, localInput);
    };

    const statusChip =
      normalizedStatus === "completed" ? (
        <Chip
          label="Completed"
          size="small"
          icon={<CheckCircleIcon sx={{ fontSize: 12 }} />}
          variant="outlined"
          color="success"
          sx={{ height: 22, borderColor: "rgba(76,175,80,0.6)" }}
        />
      ) : normalizedStatus === "dismissed" ? (
        <Chip
          label="Dismissed"
          size="small"
          icon={<CloseIcon sx={{ fontSize: 12 }} />}
          variant="outlined"
          color="default"
          sx={{ height: 22, opacity: 0.85 }}
        />
      ) : normalizedStatus === "failed" ? (
        <Chip
          label="Failed"
          size="small"
          icon={<ErrorOutlineIcon sx={{ fontSize: 12 }} />}
          variant="outlined"
          color="error"
          sx={{ height: 22 }}
        />
      ) : (
        <Chip
          label={statusConfig.label}
          size="small"
          variant="outlined"
          color={statusConfig.color}
          sx={{ height: 22 }}
        />
      );

    const cardStyles =
      normalizedStatus === "completed"
        ? {
            backgroundColor: "rgba(46,125,50,0.12)",
            borderColor: "rgba(76,175,80,0.28)",
            borderLeft: "4px solid rgba(76,175,80,0.8)",
            opacity: 1,
          }
        : normalizedStatus === "dismissed"
          ? {
              backgroundColor: "rgba(0,0,0,0.24)",
              borderColor: "rgba(255,255,255,0.14)",
              borderLeft: "4px solid rgba(156,163,175,0.5)",
              opacity: 0.72,
            }
          : normalizedStatus === "failed"
            ? {
                backgroundColor: "rgba(244,67,54,0.1)",
                borderColor: "rgba(244,67,54,0.22)",
                borderLeft: "4px solid rgba(244,67,54,0.7)",
                opacity: 1,
              }
            : {
                backgroundColor: "rgba(255,255,255,0.02)",
                borderColor: "rgba(255,255,255,0.06)",
                opacity: 1,
              };

    return (
      <Box
        sx={{
          p: 2,
          mb: isLast ? 0 : 1,
          borderRadius: 2,
          border: `1px solid ${cardStyles.borderColor}`,
          backgroundColor: cardStyles.backgroundColor,
          opacity: cardStyles.opacity,
          animation: "agentTaskFade 0.2s ease",
          "@keyframes agentTaskFade": {
            from: { opacity: 0, transform: "translateY(6px)" },
            to: { opacity: 1, transform: "translateY(0)" },
          },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
          <Chip
            label={skillConfig.label}
            size="small"
            variant="filled"
            sx={{
              backgroundColor: `${skillConfig.color}20`,
              color: skillConfig.color,
              borderRadius: "999px",
              fontWeight: 600,
            }}
          />
          {statusChip}
          <Typography variant="caption" sx={{ marginLeft: "auto", color: "rgba(255,255,255,0.35)" }}>
            {getRelativeTime(task?.updated_at || task?.created_at)}
          </Typography>
        </Box>

        <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "#fff", mb: 0.6 }}>
          {task?.title || "Untitled task"}
        </Typography>
        <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)", lineHeight: 1.5 }}>
          {shortDescription}
        </Typography>
        {description.length > 170 ? (
          <Button
            size="small"
            onClick={() => setDescriptionExpanded((prev) => !prev)}
            sx={{ mt: 0.5, minWidth: "unset", p: 0, fontSize: "0.72rem" }}
          >
            {descriptionExpanded ? "Show less" : "Show more"}
          </Button>
        ) : null}

        <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, mt: 1 }}>
          <Box sx={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: priorityColor }} />
          <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.6)" }}>
            {priority}
          </Typography>
        </Box>

        {lowerStatus === "awaiting_input" ? (
          <Box sx={{ mt: 1.2 }}>
            <Box
              sx={{
                mb: 0.8,
                borderRadius: "8px",
                p: 1,
                backgroundColor: "rgba(124,181,255,0.1)",
                border: "1px solid rgba(124,181,255,0.22)",
              }}
            >
              <Typography variant="caption" sx={{ color: "rgba(124,181,255,0.95)", display: "block" }}>
                <InfoOutlinedIcon sx={{ fontSize: 12, mr: 0.5, verticalAlign: "middle" }} />
                {task?.input_prompt || "Input needed to continue"}
              </Typography>
            </Box>
            <TextField
              size="small"
              fullWidth
              value={localInput}
              onChange={(event) => {
                setLocalInput(event.target.value);
                onInputChange?.(task.id, event.target.value);
              }}
              sx={{
                "& .MuiOutlinedInput-root": {
                  color: "#fff",
                  backgroundColor: "rgba(255,255,255,0.03)",
                },
                "& .MuiInputBase-input": { color: "#fff" },
              }}
            />
            <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
              <Button
                size="small"
                onClick={handleSubmitInput}
                disabled={isBusy || !localInput.trim()}
                variant="contained"
                startIcon={isBusy ? <CircularProgress size={14} /> : null}
                sx={{ borderRadius: "999px", minWidth: 112 }}
              >
                {isBusy ? "Submitting..." : "Submit"}
              </Button>
            </Box>
          </Box>
        ) : null}

        {showResult ? (
          <Collapse in={showResult} sx={{ mt: 1 }}>
            <Box
              sx={{
                p: 1.1,
                borderRadius: "8px",
                border: `1px solid ${
                  normalizedStatus === "failed" ? "rgba(244,67,54,0.28)" : "rgba(76,175,80,0.28)"
                }`,
                backgroundColor:
                  normalizedStatus === "failed" ? "rgba(244,67,54,0.04)" : "rgba(46,125,50,0.08)",
                borderLeft:
                  normalizedStatus === "failed"
                    ? "3px solid rgba(244,67,54,0.45)"
                    : "3px solid rgba(76,175,80,0.45)",
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.4,
                  color: normalizedStatus === "failed" ? "#ef5350" : "#8fff9a",
                  fontWeight: 600,
                  mb: 0.4,
                }}
              >
                {normalizedStatus === "failed" ? (
                  <ErrorOutlineIcon sx={{ fontSize: 13 }} />
                ) : (
                  <CheckCircleIcon sx={{ fontSize: 13 }} />
                )}
                {normalizedStatus === "failed" ? "Error" : "Result"}
              </Typography>
              {resultRows.map((entry) => (
                <Typography
                  key={entry.key}
                  variant="caption"
                  sx={{
                    display: "block",
                    color: normalizedStatus === "failed" ? "#ff9e9e" : "rgba(200,255,210,0.95)",
                    lineHeight: 1.45,
                  }}
                >
                  <strong>{entry.label}:</strong> {entry.value}
                </Typography>
              ))}
            </Box>
          </Collapse>
        ) : null}

      <Box sx={{ mt: 1.2, display: "flex", gap: 0.8, flexWrap: "wrap" }}>
          {normalizedStatus === "pending" ? (
            <>
              <Button
                size="small"
                variant="contained"
                onClick={() => onApproveAndRun?.(task.id)}
                disabled={isBusy}
                sx={{ fontSize: "0.72rem", py: 0.4, px: 1.1, backgroundColor: "#2e7d32", minWidth: 0 }}
                startIcon={isBusy ? <CircularProgress size={12} /> : <CheckIcon />}
              >
                Approve & Run
              </Button>
              <Button
                size="small"
                onClick={() => onDismiss?.(task.id)}
                disabled={isBusy}
                variant="outlined"
                startIcon={isBusy ? <CircularProgress size={12} /> : <CloseIcon />}
                sx={{
                  fontSize: "0.72rem",
                  py: 0.4,
                  px: 1.1,
                  borderColor: "rgba(255,255,255,0.2)",
                  color: "rgba(255,255,255,0.7)",
                }}
              >
                Dismiss
              </Button>
            </>
          ) : null}
        </Box>
      </Box>
    );
  };
  const setTaskBusy = (taskId, busy) => {
    setAgentTaskBusy((prev) => ({
      ...prev,
      [taskId]: busy,
    }));
  };

  const handleAgentCommand = async () => {
    const command = agentInput.trim();
    if (!command || agentPromptBusy) {
      return;
    }
    setAgentInput("");
    setAgentPromptBusy(true);
    try {
      const response = await agentChat(command);
      setSnackbar({
        open: true,
        message: response?.data?.reply || "Onyx did not return a response.",
        severity: "success",
      });
      await fetchAgentData();
    } catch (err) {
      setSnackbar({
        open: true,
        message: err?.response?.data?.detail || "Unable to send that message. Please try again.",
        severity: "error",
      });
    } finally {
      setAgentPromptBusy(false);
    }
  };

  const handleApproveAndRunTask = async (taskId) => {
    setTaskBusy(taskId, true);
    try {
      await executeAgentTask(taskId);
      setSnackbar({ open: true, message: "Task executed successfully.", severity: "success" });
    } catch (err) {
      setSnackbar({
        open: true,
        message: err?.response?.data?.detail || "Failed to execute task.",
        severity: "error",
      });
    } finally {
      setTaskBusy(taskId, false);
      await fetchAgentData();
    }
  };

  const handleDismissTask = async (taskId) => {
    setTaskBusy(taskId, true);
    try {
      await dismissAgentTask(taskId);
      await fetchAgentData();
      setSnackbar({ open: true, message: "Task dismissed.", severity: "success" });
    } catch (err) {
      setSnackbar({
        open: true,
        message: err?.response?.data?.detail || "Failed to dismiss task.",
        severity: "error",
      });
    } finally {
      setTaskBusy(taskId, false);
    }
  };

  const handleTaskInputChange = (taskId, value) => {
    setAgentTaskInput((prev) => ({ ...prev, [taskId]: value }));
  };

  const handleTaskInputSubmit = async (taskId, value) => {
    if (!value || agentTaskBusy[taskId]) {
      return;
    }
    setTaskBusy(taskId, true);
    try {
      await provideAgentTaskInput(taskId, value);
      setAgentTaskInput((prev) => ({ ...prev, [taskId]: "" }));
      await fetchAgentData();
      setSnackbar({ open: true, message: "Input submitted.", severity: "success" });
    } catch (err) {
      setSnackbar({
        open: true,
        message: err?.response?.data?.detail || "Failed to submit task input.",
        severity: "error",
      });
    } finally {
      setTaskBusy(taskId, false);
    }
  };

  const handleRunSingleSkill = async (skill) => {
    if (!skill?.id) {
      return 0;
    }
    setRunningSkillIds((prev) => ({ ...prev, [skill.id]: true }));
    try {
      const response = await runAgentSkill(skill.id);
      const created = parseList(response?.data?.tasks_created);
      setSnackbar({
        open: true,
        message: `Scan complete for ${skill.name}. Found ${created.length} task${created.length === 1 ? "" : "s"}.`,
        severity: "success",
      });
      await fetchAgentData();
      return created.length;
    } catch (err) {
      setSnackbar({
        open: true,
        message: err?.response?.data?.detail || `Failed to run ${skill.name}.`,
        severity: "error",
      });
      return 0;
    } finally {
      setRunningSkillIds((prev) => ({ ...prev, [skill.id]: false }));
    }
  };

  const handleRunAllAgents = async () => {
    if (agentsRunning) {
      return;
    }
    setAgentsRunning(true);
    setRunAllProgress("Running scans...");
    try {
      let totalTasks = 0;
      for (const skill of orderedAgentSkills) {
        setRunAllProgress(`Running ${skill.name}...`);
        totalTasks += await handleRunSingleSkill(skill);
      }
      setRunAllProgress(`Run complete - ${totalTasks} task${totalTasks === 1 ? "" : "s"} found`);
      await fetchAgentData();
      setSnackbar({ open: true, message: `Run all scans complete - ${totalTasks} task${totalTasks === 1 ? "" : "s"} found`, severity: "success" });
    } catch {
      setSnackbar({ open: true, message: "Run all scans failed.", severity: "error" });
    } finally {
      setAgentsRunning(false);
      setRunAllProgress("");
    }
  };

  const handleCloseSnackbar = (event, reason) => {
    if (reason === "clickaway") {
      return;
    }
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  return (
    <Box
      sx={{
        "@keyframes dashboardFadeIn": {
          from: { opacity: 0, transform: "translateY(8px)" },
          to: { opacity: 1, transform: "translateY(0)" },
        },
        animation: "dashboardFadeIn 0.35s ease",
      }}
    >
      <Snackbar
        open={snackbar.open}
        autoHideDuration={5000}
        onClose={handleCloseSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert severity={snackbar.severity} onClose={handleCloseSnackbar} variant="filled" sx={{ width: "100%" }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
      <Typography sx={{ fontSize: 20, fontWeight: 600, color: "text.primary", letterSpacing: "-0.01em" }}>
        Welcome back, {user?.first_name || user?.username || "User"}
      </Typography>
      <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
        {user?.organization?.name || "No workspace"}
      </Typography>
      <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 2 }}>
        {today}
      </Typography>
      {role === "tenant" && counts.pendingConsentScreening?.id ? (
        <Paper
          sx={{
            mb: 1.5,
            p: 1.1,
            border: `1px solid ${theme.palette.warning.main}`,
            backgroundColor: `${theme.palette.warning.main}12`,
          }}
        >
          <Typography sx={{ fontSize: 13, color: "text.primary", mb: 0.2 }}>
            You have a pending screening request.
          </Typography>
          <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
            <Link to={`/screening/consent/${counts.pendingConsentScreening.consent_token}`}>
              Review and authorize
            </Link>
          </Typography>
        </Paper>
      ) : null}
      {loading ? <Typography sx={{ mb: 2 }}>Loading...</Typography> : null}
      {error ? (
        <Typography sx={{ mb: 2, color: "error.main" }}>{error}</Typography>
      ) : null}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 1.5,
        }}
      >
        {role === "tenant" ? (
          <Card
            component={Link}
            to="/pay-rent"
            sx={{
              gridColumn: { xs: "1 / -1", md: "1 / -1" },
              bgcolor: alpha(theme.palette.success.main, theme.palette.mode === "dark" ? 0.05 : 0.07),
              borderColor: alpha(theme.palette.success.main, theme.palette.mode === "dark" ? 0.28 : 0.33),
              textDecoration: "none",
              "&:hover": {
                borderColor: alpha(theme.palette.success.main, 0.55),
                backgroundColor: alpha(theme.palette.success.main, theme.palette.mode === "dark" ? 0.1 : 0.12),
              },
            }}
          >
            <CardContent sx={{ p: 1.8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
              <Box>
                <Typography
                  sx={{
                    fontSize: 12,
                    color: "text.secondary",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                  }}
                >
                  Pay Rent
                </Typography>
                <Typography sx={{ fontSize: 20, lineHeight: 1.2, fontWeight: 600, color: "text.primary" }}>
                  {tenantAmountDue !== null
                    ? Number(tenantAmountDue).toLocaleString("en-US", {
                        style: "currency",
                        currency: "USD",
                      })
                    : "No amount due"}
                </Typography>
                <Typography sx={{ mt: 0.2, fontSize: 12, color: "text.secondary" }}>
                  Pay securely online with card
                </Typography>
              </Box>
              <CreditCardIcon sx={{ color: theme.palette.success.main, fontSize: 22 }} />
            </CardContent>
          </Card>
        ) : null}
        {cards.map((card) => (
          <Card
            key={card.title}
            component={card.path ? Link : "div"}
            to={card.path || undefined}
            sx={{
              bgcolor: "background.paper",
              textDecoration: "none",
              cursor: card.path ? "pointer" : "default",
              "&:hover": card.path
                ? { borderColor: "primary.main", backgroundColor: "action.hover" }
                : undefined,
            }}
          >
            <CardContent sx={{ p: 1.8 }}>
              <Box sx={{ mb: 1 }}>{card.icon}</Box>
              <Typography sx={{ fontSize: 24, lineHeight: 1.1, fontWeight: 600, color: "text.primary" }}>
                {card.value}
              </Typography>
              <Typography sx={{ mt: 0.6, fontSize: 12, color: "text.secondary" }}>
                {card.title}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Box>
      {role === "landlord" ? (
        <>
          <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 3 }}>
            <Button
              component={Link}
              to="/payments"
              size="small"
              variant="outlined"
              startIcon={<AttachMoneyIcon sx={{ fontSize: 18 }} />}
              sx={{
                borderRadius: "8px",
                textTransform: "none",
                borderColor: "rgba(255,255,255,0.1)",
                color: "rgba(255,255,255,0.6)",
                "&:hover": {
                  borderColor: "rgba(124,92,252,0.3)",
                  color: "#7C5CFC",
                },
              }}
            >
              Record Payment
            </Button>
            <Button
              component={Link}
              to="/bills"
              size="small"
              variant="outlined"
              startIcon={<ReceiptIcon sx={{ fontSize: 18 }} />}
              sx={{
                borderRadius: "8px",
                textTransform: "none",
                borderColor: "rgba(255,255,255,0.1)",
                color: "rgba(255,255,255,0.6)",
                "&:hover": {
                  borderColor: "rgba(124,92,252,0.3)",
                  color: "#7C5CFC",
                },
              }}
            >
              New Bill
            </Button>
            <Button
              component={Link}
              to="/tenants"
              size="small"
              variant="outlined"
              startIcon={<PersonAddIcon sx={{ fontSize: 18 }} />}
              sx={{
                borderRadius: "8px",
                textTransform: "none",
                borderColor: "rgba(255,255,255,0.1)",
                color: "rgba(255,255,255,0.6)",
                "&:hover": {
                  borderColor: "rgba(124,92,252,0.3)",
                  color: "#7C5CFC",
                },
              }}
            >
              Add Tenant
            </Button>
            <Button
              component={Link}
              to="/maintenance"
              size="small"
              variant="outlined"
              startIcon={<BuildIcon sx={{ fontSize: 18 }} />}
              sx={{
                borderRadius: "8px",
                textTransform: "none",
                borderColor: "rgba(255,255,255,0.1)",
                color: "rgba(255,255,255,0.6)",
                "&:hover": {
                  borderColor: "rgba(124,92,252,0.3)",
                  color: "#7C5CFC",
                },
              }}
            >
              New Maintenance Request
            </Button>
            <Button
              component={Link}
              to="/accounting"
              size="small"
              variant="outlined"
              startIcon={<AssessmentIcon sx={{ fontSize: 18 }} />}
              sx={{
                borderRadius: "8px",
                textTransform: "none",
                borderColor: "rgba(255,255,255,0.1)",
                color: "rgba(255,255,255,0.6)",
                "&:hover": {
                  borderColor: "rgba(124,92,252,0.3)",
                  color: "#7C5CFC",
                },
              }}
            >
              View Reports
            </Button>
          </Box>
          {isAgentAvailable ? (
            <Box
              sx={{
                backgroundColor: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.06)",
                borderRadius: "16px",
                overflow: "hidden",
                mb: 3,
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  flexDirection: { xs: "column", sm: "row" },
                  justifyContent: "space-between",
                  alignItems: { xs: "flex-start", sm: "center" },
                  px: 3,
                  py: 2,
                  borderBottom: "1px solid rgba(255,255,255,0.06)",
                  gap: 1.5,
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: "12px",
                      background: "linear-gradient(135deg, #7C5CFC 0%, #6B4FD8 100%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <AutoAwesomeIcon sx={{ color: "#fff", fontSize: 24 }} />
                  </Box>
                  <Box>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "#fff" }}>
                      AI Agent Command Center
                    </Typography>
                    <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.4)" }}>
                      Last scan: {lastScanTime}
                    </Typography>
                  </Box>
                </Box>
                <Button
                  variant="contained"
                  size="small"
                  startIcon={agentsRunning ? <CircularProgress size={14} color="inherit" /> : <RefreshIcon />}
                  onClick={handleRunAllAgents}
                  disabled={agentsRunning || !agentSkills.length}
                  sx={{
                    textTransform: "none",
                    borderRadius: "8px",
                    minWidth: 170,
                    backgroundColor: "#7C5CFC",
                    color: "#fff",
                    "&:hover": { backgroundColor: "#6B4FD8" },
                  }}
                >
                  {agentsRunning ? "Running..." : "Run All Agents"}
                </Button>
              </Box>
              <Box sx={{ px: 3, pt: 2 }}>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" },
                    gap: 1.2,
                  }}
                >
                  <Paper sx={{ ...makeCardStyle(), p: 1.6 }}>
                    <Typography sx={{ color: "rgba(255,255,255,0.6)", fontSize: 12 }}>Pending Tasks</Typography>
                    <Typography sx={{ fontSize: 20, color: "#fff", fontWeight: 700 }}>{pendingCount}</Typography>
                  </Paper>
                  <Paper sx={{ ...makeCardStyle(), p: 1.6 }}>
                    <Typography sx={{ color: "rgba(255,255,255,0.6)", fontSize: 12 }}>Awaiting Input</Typography>
                    <Typography sx={{ fontSize: 20, color: "#fff", fontWeight: 700 }}>{awaitingInputCount}</Typography>
                  </Paper>
                  <Paper sx={{ ...makeCardStyle(), p: 1.6 }}>
                    <Typography sx={{ color: "rgba(255,255,255,0.6)", fontSize: 12 }}>Completed Today</Typography>
                    <Typography sx={{ fontSize: 20, color: "#fff", fontWeight: 700 }}>{completedTodayCount}</Typography>
                  </Paper>
                </Box>
                <Typography sx={{ color: "rgba(255,255,255,0.45)", mt: 1.2, fontSize: 12 }}>
                  Total active: {totalActiveCount}
                </Typography>
                {runAllProgress ? (
                  <Typography sx={{ mt: 1, color: "#7C5CFC", fontSize: 12, fontWeight: 600 }}>
                    {runAllProgress}
                  </Typography>
                ) : null}
              </Box>
              <Box
                sx={{
                  px: 3,
                  py: 2,
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 1,
                }}
              >
                {orderedAgentSkills.map((skill) => (
                  <Button
                    key={skill.id}
                    size="small"
                    variant="outlined"
                    startIcon={
                      runningSkillIds[skill.id] ? (
                        <CircularProgress size={14} color="inherit" />
                      ) : (
                        <AutoAwesomeIcon sx={{ fontSize: 16 }} />
                      )
                    }
                    onClick={() => handleRunSingleSkill(skill)}
                    disabled={runningSkillIds[skill.id] || agentsRunning}
                    sx={{
                      textTransform: "none",
                      borderColor: `${getAgentSkillInfo(skill.skill_type).color}88`,
                      color: getAgentSkillInfo(skill.skill_type).color,
                      borderRadius: "999px",
                    }}
                  >
                     {getAgentSkillInfo(skill.skill_type).label}
                  </Button>
                ))}
              </Box>
            </Box>
          ) : null}
          {isAgentAvailable ? (
            <Box
              sx={{
                backgroundColor: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.06)",
                borderRadius: "16px",
                overflow: "hidden",
                mb: 3,
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  px: 3,
                  py: 2,
                  borderBottom: "1px solid rgba(255,255,255,0.06)",
                  flexDirection: { xs: "column", sm: "row" },
                  gap: 1.5,
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600, color: "#fff" }}>
                    Agent Feed
                  </Typography>
                  <Chip
                    label={`${filteredTasks.length} task${filteredTasks.length === 1 ? "" : "s"}`}
                    size="small"
                    sx={{
                      backgroundColor: "rgba(124,92,252,0.15)",
                      color: "#7C5CFC",
                      fontWeight: 600,
                      height: 22,
                    }}
                  />
                </Box>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.8 }}>
                  {AGENT_SKILL_FILTER_OPTIONS.map((filter) => (
                    <Chip
                      key={filter}
                      label={getSkillFilterLabel(filter)}
                      size="small"
                      onClick={() => setAgentSkillFilter(filter)}
                      sx={{
                        backgroundColor: agentSkillFilter === filter ? "rgba(124,92,252,0.15)" : "transparent",
                        color: agentSkillFilter === filter ? "#7C5CFC" : "rgba(255,255,255,0.3)",
                        border: `1px solid ${
                          agentSkillFilter === filter ? "rgba(124,92,252,0.3)" : "rgba(255,255,255,0.06)"
                        }`,
                        cursor: "pointer",
                        fontWeight: 600,
                        fontSize: "0.7rem",
                        height: 24,
                        "&:hover": { backgroundColor: "rgba(124,92,252,0.1)" },
                    }}
                  />
                  ))}
                </Box>
              </Box>
              <Box sx={{ maxHeight: 500, overflowY: "auto", px: 3, py: 2 }}>
                {filteredTasks.length === 0 ? (
                  <Box sx={{ textAlign: "center", py: 6 }}>
                    <AutoAwesomeIcon sx={{ fontSize: 40, color: "rgba(255,255,255,0.06)", mb: 1 }} />
                    <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.2)" }}>
                      All clear - no items need your attention
                    </Typography>
                    <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.1)" }}>
                      Agents will post here when they find something
                    </Typography>
                  </Box>
                ) : (
                  filteredTasks.map((task, index) => (
                    <AgentMessage
                      key={task.id || index}
                      task={task}
                      isLast={index === filteredTasks.length - 1}
                      onApproveAndRun={handleApproveAndRunTask}
                      onDismiss={handleDismissTask}
                      onSubmitInput={handleTaskInputSubmit}
                      inputValue={agentTaskInput[task.id] || task.user_input || ""}
                      onInputChange={handleTaskInputChange}
                      actionBusy={agentTaskBusy}
                    />
                  ))
                )}
              </Box>
              <Box
                sx={{
                  px: 3,
                  py: 2,
                  borderTop: "1px solid rgba(255,255,255,0.06)",
                  display: "flex",
                  gap: 1.5,
                  alignItems: "center",
                }}
              >
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Ask your agents anything... (e.g. 'scan for overdue rent', 'check expiring leases')"
                  value={agentInput}
                  onChange={(e) => setAgentInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleAgentCommand();
                    }
                  }}
                  sx={{
                    "& .MuiOutlinedInput-root": {
                      borderRadius: "10px",
                      backgroundColor: "rgba(255,255,255,0.03)",
                      "& fieldset": { borderColor: "rgba(255,255,255,0.06)" },
                      "&:hover fieldset": { borderColor: "rgba(255,255,255,0.1)" },
                      "&.Mui-focused fieldset": { borderColor: "rgba(124,92,252,0.3)" },
                    },
                    "& .MuiInputBase-input": { color: "#fff", fontSize: "0.85rem" },
                    "& .MuiInputBase-input::placeholder": { color: "rgba(255,255,255,0.2)" },
                  }}
                  InputProps={{
                    startAdornment: <AutoAwesomeIcon sx={{ color: "rgba(124,92,252,0.4)", fontSize: 18, mr: 1 }} />,
                  }}
                />
                <IconButton
                  onClick={handleAgentCommand}
                  disabled={!agentInput.trim() || agentPromptBusy}
                  sx={{
                    backgroundColor: agentInput.trim() ? "#7C5CFC" : "rgba(255,255,255,0.05)",
                    color: agentInput.trim() ? "#fff" : "rgba(255,255,255,0.2)",
                    borderRadius: "10px",
                    width: 40,
                    height: 40,
                    "&:hover": { backgroundColor: agentInput.trim() ? "#6B4FD8" : "rgba(255,255,255,0.08)" },
                  }}
                >
                  {agentPromptBusy ? <CircularProgress size={14} color="inherit" /> : <SendIcon sx={{ fontSize: 18 }} />}
                </IconButton>
              </Box>
            </Box>
          ) : null}
          <Paper sx={makeCardStyle({ p: 2 })}>
            <Typography sx={{ fontSize: 14, fontWeight: 600, color: "text.primary", mb: 0.3 }}>
              Revenue Overview
            </Typography>
            <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 1.5 }}>
              Monthly payment totals for the last 12 months
            </Typography>
            {revenueData.some((item) => item.total > 0) ? (
              <Box sx={{ width: "100%", height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={revenueData}>
                    <defs>
                      <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={theme.palette.primary.main} stopOpacity={0.28} />
                        <stop offset="100%" stopColor={theme.palette.primary.main} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="month"
                      tick={{ fill: theme.palette.text.secondary, fontSize: 11 }}
                      axisLine={{ stroke: theme.palette.divider }}
                      tickLine={false}
                    />
                    <CartesianGrid
                      stroke={theme.palette.divider}
                      strokeOpacity={theme.palette.mode === "light" ? 0.5 : 0.25}
                      vertical={false}
                    />
                    <YAxis
                      tick={{ fill: theme.palette.text.secondary, fontSize: 11 }}
                      axisLine={{ stroke: theme.palette.divider }}
                      tickLine={false}
                      width={60}
                      tickFormatter={(value) => `$${Number(value).toLocaleString()}`}
                    />
                    <Tooltip
                      contentStyle={{
                        background: theme.palette.background.paper,
                        border: `1px solid ${theme.palette.divider}`,
                        borderRadius: 8,
                        color: "text.primary",
                        fontSize: 12,
                      }}
                      formatter={(value) => [
                        Number(value || 0).toLocaleString("en-US", {
                          style: "currency",
                          currency: "USD",
                        }),
                        "Revenue",
                      ]}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.fullMonth || ""}
                    />
                    <Area type="monotone" dataKey="total" stroke="none" fill="url(#revenueFill)" />
                    <Line
                      type="monotone"
                      dataKey="total"
                      stroke={theme.palette.primary.main}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </Box>
            ) : (
              <Typography sx={{ fontSize: 12, color: "text.secondary", py: 4 }}>
                No payment data available yet.
              </Typography>
            )}
          </Paper>

          <Box sx={{ display: "flex", gap: 3, mb: 3, flexDirection: { xs: "column", md: "row" } }}>
            <Box sx={makeCardStyle({ p: 3, flex: 1 })}>
              <Typography sx={{ fontSize: "1.05rem", color: "#fff", fontWeight: 600 }}>
                Upcoming Expirations
              </Typography>
              <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.6)", mt: 0.6, mb: 1.5 }}>
                Leases expiring in the next 60 days
              </Typography>
              {upcomingExpirations.length ? (
                <>
                  {upcomingExpirations.map((lease) => (
                    <Box
                      key={lease.id}
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        py: 1.5,
                        borderBottom: "1px solid rgba(255,255,255,0.04)",
                      }}
                    >
                      <Box>
                        <Typography sx={{ fontWeight: 600, color: "#fff" }}>{lease.tenantName}</Typography>
                        <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.6)" }}>
                          {lease.location}
                        </Typography>
                      </Box>
                      <Typography
                        sx={{
                          color: lease.daysRemaining < 30 ? "#ef4444" : "#f59e0b",
                          fontSize: 12,
                          fontWeight: 600,
                          whiteSpace: "nowrap",
                        }}
                      >
                        Expires in {lease.daysRemaining} days
                      </Typography>
                    </Box>
                  ))}
                </>
              ) : (
                <Typography
                  sx={{ display: "flex", alignItems: "center", gap: 1, color: "rgba(255,255,255,0.6)" }}
                >
                  <CheckCircleIcon sx={{ color: "#22c55e", fontSize: 18 }} />
                  No leases expiring soon
                </Typography>
              )}
              <Typography
                component={Link}
                to="/leases"
                variant="caption"
                sx={{ mt: 1.5, display: "inline-flex", color: "#7C5CFC", textDecoration: "none" }}
              >
                                View All Leases >
              </Typography>
            </Box>

            <Box sx={makeCardStyle({ p: 3, flex: 1 })}>
              <Typography sx={{ fontSize: "1.05rem", color: "#fff", fontWeight: 600 }}>
                Outstanding Bills
              </Typography>
              <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.6)", mt: 0.6, mb: 1.5 }}>
                Unpaid vendor bills
              </Typography>
              {isBillsAvailable ? (
                <>
                  {outstandingBills.length ? (
                    <>
                      {outstandingBills.map((bill) => (
                        <Box
                          key={bill.id}
                          sx={{
                            display: "flex",
                            justifyContent: "space-between",
                            py: 1.5,
                            borderBottom: "1px solid rgba(255,255,255,0.04)",
                          }}
                        >
                          <Box>
                            <Typography sx={{ fontWeight: 600, color: "#fff" }}>{bill.vendorName}</Typography>
                            <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.6)" }}>
                              {bill.description}
                            </Typography>
                          </Box>
                          <Box sx={{ textAlign: "right" }}>
                            <Typography sx={{ fontSize: 13, color: "#ef4444", fontWeight: 600 }}>
                              {bill.amountDue.toLocaleString("en-US", {
                                style: "currency",
                                currency: "USD",
                              })}
                            </Typography>
                            <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,0.6)", mt: 0.2 }}>
                              Due {bill.dueDateText}
                            </Typography>
                            {bill.isOverdue ? (
                              <Chip
                                size="small"
                                label="Overdue"
                                sx={{
                                  mt: 0.6,
                                  backgroundColor: "rgba(239,68,68,0.16)",
                                  color: "#ef4444",
                                  border: "1px solid rgba(239,68,68,0.38)",
                                  height: 20,
                                }}
                              />
                            ) : null}
                          </Box>
                        </Box>
                      ))}
                    </>
                  ) : (
                    <Typography
                      sx={{ display: "flex", alignItems: "center", gap: 1, color: "rgba(255,255,255,0.6)" }}
                    >
                      <CheckCircleIcon sx={{ color: "#22c55e", fontSize: 18 }} />
                      All bills paid
                    </Typography>
                  )}
                </>
              ) : (
                <Typography sx={{ color: "rgba(255,255,255,0.6)" }}>Bills module coming soon</Typography>
              )}
              <Typography
                component={Link}
                to="/bills"
                variant="caption"
                sx={{ mt: 1.5, display: "inline-flex", color: "#7C5CFC", textDecoration: "none" }}
              >
                View All Bills >
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: "flex", gap: 3, flexDirection: { xs: "column", md: "row" } }}>
            <Paper sx={makeCardStyle({ p: 2, flex: 1 })}>
              <Typography sx={{ fontSize: 14, fontWeight: 600, color: "text.primary", mb: 0.3 }}>
                Occupancy Rate
              </Typography>
              <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 1.5 }}>
                Occupied vs vacant units
              </Typography>
              <Box sx={{ width: "100%", height: 240, position: "relative" }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={occupancySeries}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={62}
                      outerRadius={88}
                      stroke="none"
                      paddingAngle={2}
                    >
                      {occupancySeries.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: theme.palette.background.paper,
                        border: `1px solid ${theme.palette.divider}`,
                        borderRadius: 8,
                        color: "text.primary",
                        fontSize: 12,
                      }}
                      formatter={(value) => [value, "Units"]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <Box
                  sx={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexDirection: "column",
                    pointerEvents: "none",
                  }}
                >
                  <Typography sx={{ fontSize: 24, fontWeight: 600, color: "text.primary" }}>
                    {occupancyRate}%
                  </Typography>
                  <Typography sx={{ fontSize: 11, color: "text.secondary" }}>
                    Occupied
                  </Typography>
                </Box>
              </Box>
            </Paper>

            <Paper sx={makeCardStyle({ p: 2, flex: 1 })}>
              <Typography sx={{ fontSize: 14, fontWeight: 600, color: "text.primary", mb: 0.3 }}>
                Maintenance Overview
              </Typography>
              <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 1.5 }}>
                Request volume by status
              </Typography>
              <Box sx={{ width: "100%", height: 240 }}>
                <ResponsiveContainer>
                  <BarChart data={maintenanceStatusData} layout="vertical">
                    <XAxis
                      type="number"
                      tick={{ fill: theme.palette.text.secondary, fontSize: 11 }}
                      axisLine={{ stroke: theme.palette.divider }}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="status"
                      tick={{ fill: theme.palette.text.secondary, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={80}
                    />
                    <CartesianGrid
                      stroke={theme.palette.divider}
                      strokeOpacity={theme.palette.mode === "light" ? 0.4 : 0.25}
                      horizontal={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: theme.palette.background.paper,
                        border: `1px solid ${theme.palette.divider}`,
                        borderRadius: 8,
                        color: "text.primary",
                        fontSize: 12,
                      }}
                      formatter={(value) => [value, "Requests"]}
                    />
                    <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                      {maintenanceSeries.map((entry) => (
                        <Cell key={entry.status} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Paper>
          </Box>
        </>
      ) : null}

      <Paper sx={makeCardStyle({ p: 3, mt: 3 })}>
        <Typography sx={{ fontSize: 17, fontWeight: 600, mb: 1.2 }} variant="subtitle1">
          Recent Activity
        </Typography>
        {recentActivity.length ? (
          <>
            {recentActivity.map((activity) => (
              <Box
                key={activity.id}
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 2,
                  py: 1.5,
                  borderBottom: "1px solid rgba(255,255,255,0.04)",
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.2 }}>
                  <Box
                    sx={{
                      width: 9,
                      height: 9,
                      borderRadius: "50%",
                      backgroundColor: activity.dotColor,
                      flexShrink: 0,
                    }}
                  />
                  <Typography sx={{ color: "#fff", fontSize: 13 }}>{activity.text}</Typography>
                </Box>
                <Typography sx={{ color: "rgba(255,255,255,0.55)", fontSize: 12, whiteSpace: "nowrap" }}>
                  {getRelativeTime(activity.date)}
                </Typography>
              </Box>
            ))}
          </>
        ) : (
          <Typography sx={{ color: "rgba(255,255,255,0.55)", fontSize: 13 }}>
            No recent activity
          </Typography>
        )}
      </Paper>
    </Box>
  );
}

export default Dashboard;


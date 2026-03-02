import {
  Alert,
  Menu,
  Box,
  Grid,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  LinearProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  InputAdornment,
  Link,
  MenuItem,
  Paper,
  Select,
  Step,
  StepLabel,
  Stepper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Tabs,
  Tab,
  TextField,
  FormHelperText,
  Typography,
} from "@mui/material";
import {
  Add,
  ChevronRight,
  ExpandLess,
  ExpandMore,
  Edit,
  Delete,
  Print,
  PostAdd,
  Upload,
  SwapHoriz,
  Remove,
  Assessment,
  MenuBook,
  MoreVert,
  Refresh,
  CheckCircle,
  Rule,
} from "@mui/icons-material";
import { useMediaQuery, useTheme } from "@mui/material";
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { useLocation, useNavigate } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import {
  createAccountingCategory,
  createJournalEntry,
  createRecurringTransaction,
  bulkApproveTransactions,
  bulkApplyLateFees,
  bookImport,
  getAccountingCashflow,
  getAccountingCategories,
  getAccountingCategoryLedger,
  getTransactionImport,
  createTransactionImport,
  generateAccountingCharges,
  getClassificationRules,
  createClassificationRule,
  updateClassificationRule,
  deleteClassificationRule,
  updateImportedTransaction,
  confirmImportMapping,
  getAccountingPeriods,
  getAccountingRentRoll,
  getAccountingDashboard,
  deleteAccountingCategory,
  getAccountingTaxReport,
  getBalanceSheetReport,
  getGeneralLedgerReport,
  getJournalEntries,
  getAccountingOwnerStatements,
  getAccountingPnL,
  downloadPnLPdfReport,
  downloadTrialBalancePdfReport,
  downloadBalanceSheetPdfReport,
  downloadGeneralLedgerPdfReport,
  downloadRentRollPdfReport,
  downloadTaxReportPdf,
  downloadOwnerStatementsPdfReport,
  getProperties,
  getRecurringTransactions,
  deleteRecurringTransaction,
  getTrialBalanceReport,
  getAccountingPnLComparative,
  getAccounting1099Summary,
  getAccountingBudgets,
  getAccountingBudgetVsActual,
  recordExpense,
  recordIncome,
  recordDistribution,
  recordTransfer,
  getJournalEntryTemplates,
  createJournalEntryTemplate,
  postJournalEntry,
  reverseJournalEntry,
  previewRecurringTransaction,
  runRecurringTransaction,
  updateAccountingCategory,
  createReconciliation,
  getReconciliation,
  closeReconciliation,
  autoMatchReconciliation,
  addReconciliationMatch,
  removeReconciliationMatch,
  excludeReconciliationItem,
  updateRecurringTransaction,
  runAllRecurring,
  createAccountingBudget,
  updateAccountingBudget,
  deleteAccountingBudget,
  getBudgetVsActualReport,
  voidJournalEntry,
} from "../services/api";
import { useUser } from "../services/userContext";
import EmptyState from "../components/EmptyState";
import { getNeutral, product, neutral, status } from "../onyx-tokens";

const n = neutral.light;
const PRODUCT = product.pm;
const STATUS = status;
const accent = PRODUCT.hex;
const debitColor = STATUS.success.color;
const creditColor = STATUS.error.color;
const onyxAccountingDashboardColors = {
  pageBg: "#F5F5F8",
  cardBg: "#FFFFFF",
  cardBorder: "#E2E2EA",
  textPrimary: "#111118",
  textSecondary: "#4B4B5F",
  textTertiary: "#7B7B90",
  mutedBg: "#F0F0F5",
  rowSeparator: "#EDEDF3",
  rowHover: "#FAFAFE",
  productAccent: "#111118",
  successBadgeText: "#16A34A",
  successBadgeBg: "#F0FDF4",
  errorBadgeText: "#DC2626",
  errorBadgeBg: "#FEF2F2",
};

const money = (value) => Number(value || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
const toDateStr = (value) => {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const formatTransactionDate = (value) => {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
};
const formatDisplayDate = (value) => {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }).format(date);
};
const formatMoneyWithSign = (value) => {
  const amount = parseNumber(value);
  const abs = Math.abs(amount).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return amount < 0 ? `(${abs})` : abs;
};

const parseList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.results)) return payload.results;
  if (Array.isArray(payload.rows)) return payload.rows;
  if (Array.isArray(payload.data)) return payload.data;
  return [];
};

const extractApiErrorMessage = (error, fallback = "Request failed.") => {
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  const payload = error?.response?.data;
  if (typeof payload === "string" || typeof payload === "number") return String(payload);
  if (payload && typeof payload === "object") {
    if (typeof payload.message === "string") return payload.message;
    if (typeof payload.error === "string") return payload.error;
  }
  return fallback;
};

const extractApiErrorMessageAsync = async (error, fallback = "Request failed.") => {
  const fallbackMessage = extractApiErrorMessage(error, fallback);
  const payload = error?.response?.data;
  if (!payload || typeof Blob === "undefined" || !(payload instanceof Blob)) {
    return fallbackMessage;
  }
  try {
    const text = await payload.text();
    if (!text) return fallbackMessage;
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed?.detail === "string" && parsed.detail.trim()) return parsed.detail;
      if (typeof parsed?.message === "string" && parsed.message.trim()) return parsed.message;
      if (typeof parsed?.error === "string" && parsed.error.trim()) return parsed.error;
    } catch {
      if (text.trim()) return text.trim();
    }
  } catch {
    return fallbackMessage;
  }
  return fallbackMessage;
};

const formatSignedMoney = (value) => {
  const amount = Number(value || 0);
  const abs = Math.abs(amount).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return amount < 0 ? `(${abs})` : abs;
};

const parseNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const roundToCents = (value) => {
  const amount = parseNumber(value);
  return Math.round(amount * 100) / 100;
};

const resolveRows = (...candidates) => {
  for (const candidate of candidates) {
    const rows = parseList(candidate);
    if (rows.length) return rows;
  }
  return [];
};

const PNL_SECTION_ORDER = [
  "revenue",
  "operating_expense",
  "non_operating_income",
  "non_operating_expense",
];
const PNL_SECTION_LABELS = {
  revenue: "Revenue",
  operating_expense: "Operating Expenses",
  non_operating_income: "Other Income",
  non_operating_expense: "Other Expenses",
};

const resolveNumber = (obj, keys = []) => {
  if (!obj || typeof obj !== "object") return 0;
  for (const key of keys) {
    if (!(key in obj)) continue;
    const value = obj[key];
    if (value === "" || value === null || value === undefined) continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const toBooleanFlag = (value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return ["1", "true", "yes", "y", "required", "needed", "required true"].includes(normalized);
  }
  return false;
};

const escapeCsvValue = (value) => {
  const text = value === null || value === undefined ? "" : String(value);
  if (text.includes('"') || text.includes(",") || text.includes("\n")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

const createDownloadUrl = (text, fileName, mimeType = "text/plain;charset=utf-8;") => {
  if (typeof document === "undefined") return null;
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
  return true;
};

const filenameFromDisposition = (contentDisposition, fallbackName) => {
  const header = String(contentDisposition || "");
  const quotedMatch = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
  if (quotedMatch?.[1]) {
    try {
      return decodeURIComponent(quotedMatch[1]);
    } catch {
      return quotedMatch[1];
    }
  }
  return fallbackName;
};

const downloadBlob = (blobData, fileName) => {
  if (typeof document === "undefined" || !blobData) return;
  const blob = blobData instanceof Blob ? blobData : new Blob([blobData]);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

const formatPercentValue = (value) => {
  if (!Number.isFinite(value)) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
};

const headerCellStyle = {
  textTransform: "uppercase",
  color: n.textTertiary,
  letterSpacing: "0.06em",
  fontSize: 11,
  fontWeight: 600,
  backgroundColor: n.muted,
  borderBottom: "1px solid",
  borderColor: n.borderSubtle,
};

const primaryButtonSx = {
  backgroundColor: "#111118",
  color: "#fff",
  textTransform: "none",
  borderRadius: "8px",
  "&:hover": { backgroundColor: "#1A1A24" },
  "&:active": { backgroundColor: "#0A0A10" },
};

const secondaryButtonSx = {
  textTransform: "none",
  borderRadius: "8px",
  borderColor: n.borderSubtle,
  color: n.textSecondary,
  "&:hover": {
    borderColor: n.textSecondary,
    backgroundColor: "transparent",
  },
};

const statusBadgeSx = {
  textTransform: "capitalize",
  borderRadius: "999px",
                              fontSize: 9,
  fontWeight: 600,
  px: 0,
  height: "auto",
  "& .MuiChip-label": {
    px: "8px",
    py: "2px",
  },
};
const dashboardCardTitleSx = {
  fontSize: 13,
  fontWeight: 600,
  color: "#0F0F18",
  letterSpacing: "-0.01em",
};

const monthBounds = () => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { start: toDateStr(start), end: toDateStr(end), today: toDateStr(now) };
};
const monthInputValue = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}`;
};

const parseRent = (payload = {}) => {
  if (Array.isArray(payload)) return { rows: payload, summary: {} };
  const rows = parseList(payload);
  return { rows, summary: payload.summary || {} };
};

const resolveParentId = (account = {}) => {
  const rawParent = account.parent !== undefined ? account.parent : account.parent_account;
  if (!rawParent) return null;
  if (typeof rawParent === "object") return rawParent.id || rawParent.account_id || null;
  return rawParent;
};

const compareAccountCodes = (a, b) => {
  const aCode = String(a.account_code || a.code || "").trim();
  const bCode = String(b.account_code || b.code || "").trim();
  const aMissing = aCode ? 0 : 1;
  const bMissing = bCode ? 0 : 1;
  if (aMissing !== bMissing) return aMissing - bMissing;
  const byCode = aCode.localeCompare(bCode, "en-US", {
    numeric: true,
    sensitivity: "base",
  });
  if (byCode !== 0) return byCode;
  return String(a.name || "").localeCompare(String(b.name || ""), "en-US", {
    sensitivity: "base",
  });
};

const asTree = (raw) => {
  const items = parseList(raw).map((item) => ({
    ...item,
    parent_account: resolveParentId(item),
    children: [],
  }));
  const sortedItems = [...items].sort(compareAccountCodes);
  const hasParentReferences = sortedItems.some(
    (item) =>
      item.parent_account || item.parent_account_id || item.parent || item.parent_id
  );
  if (!hasParentReferences) {
    const withChildren = sortedItems.some((i) => Array.isArray(i.sub_accounts) && i.sub_accounts.length > 0);
    if (withChildren) {
      const build = (node) => ({
        ...node,
        children: Array.isArray(node.sub_accounts)
          ? [...node.sub_accounts].sort(compareAccountCodes).map((c) => build(c))
          : [],
      });
      return [...sortedItems].map(build);
    }
  }
  const map = {};
  const roots = [];
  sortedItems.forEach((i) => {
    map[i.id] = { ...i, children: [] };
  });
  sortedItems.forEach((i) => {
    const p = i.parent_account || i.parent_account_id;
    if (p && map[p]) map[p].children.push(map[i.id]);
    else roots.push(map[i.id]);
  });
  roots.forEach((node) => {
    if (Array.isArray(node.children) && node.children.length > 1) {
      node.children = node.children.sort(compareAccountCodes);
    }
  });
  return roots.sort(compareAccountCodes);
};

const flattenTree = (nodes, output = []) => {
  nodes.forEach((node) => {
    output.push(node);
    if (Array.isArray(node.children) && node.children.length > 0) flattenTree(node.children, output);
  });
  return output;
};

const clean = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v !== "" && v !== null && v !== undefined));
const coaSeparator = String.fromCharCode(183);
const formatAccountWithCode = (account) => {
  if (!account) return "-";
  const code = account.account_code ? `${account.account_code}` : "";
  return code ? `${code} ${coaSeparator} ${account.name}` : account.name;
};

const recurringDateValue = (value) => String(value || "").split("T")[0];
const recurringIsDue = (value, now) => recurringDateValue(value) <= recurringDateValue(now);
const recurringIsOverdue = (value, now) => recurringDateValue(value) < recurringDateValue(now);
const budgetLineAnnualTotal = (line = {}) =>
  budgetMonthKeys.reduce((total, month) => total + parseNumber(line?.[month]), 0);
const budgetTotal = (budget = {}) =>
  parseList(budget?.lines).reduce((sum, line) => sum + budgetLineAnnualTotal(line), 0);
const recurringPreviewLineValue = (line = {}, key, fallback = "") => {
  if (line == null) return fallback;
  return line[key] !== undefined && line[key] !== null ? line[key] : fallback;
};

const statusColor = (status = "") => {
  switch (String(status).toLowerCase()) {
    case "posted":
      return { ...statusBadgeSx, backgroundColor: STATUS.success.bg, color: STATUS.success.color, border: `1px solid ${STATUS.success.color}32` };
    case "draft":
      return { ...statusBadgeSx, backgroundColor: STATUS.info.bg, color: STATUS.info.color, border: `1px solid ${STATUS.info.color}32` };
    case "reconciled":
      return { ...statusBadgeSx, backgroundColor: STATUS.success.bg, color: STATUS.success.color, border: `1px solid ${STATUS.success.color}32` };
    case "overdue":
      return { ...statusBadgeSx, backgroundColor: STATUS.error.bg, color: STATUS.error.color, border: `1px solid ${STATUS.error.color}32` };
    case "pending":
      return { ...statusBadgeSx, backgroundColor: STATUS.warning.bg, color: STATUS.warning.color, border: `1px solid ${STATUS.warning.color}32` };
    case "reversed":
      return { ...statusBadgeSx, backgroundColor: STATUS.warning.bg, color: STATUS.warning.color, border: `1px solid ${STATUS.warning.color}32` };
    case "voided":
      return { ...statusBadgeSx, backgroundColor: STATUS.error.bg, color: STATUS.error.color, border: `1px solid ${STATUS.error.color}32` };
    default:
      return { ...statusBadgeSx, backgroundColor: n.muted, color: n.textTertiary, border: `1px solid ${n.borderSubtle}` };
  }
};

const rentStatus = (daysSince, balanceDue = 0, monthlyRent = 0) => {
  const due = parseNumber(balanceDue);
  const rent = parseNumber(monthlyRent);
  if ((daysSince !== null && daysSince > 30) || (due > 0 && rent > 0 && due > rent)) {
    return { label: "Overdue", color: STATUS.error.color, backgroundColor: STATUS.error.bg };
  }
  if (daysSince > 0) return { label: "Late 1-30", color: STATUS.warning.color, backgroundColor: STATUS.warning.bg };
  return { label: "Current", color: n.textSecondary, backgroundColor: n.muted };
};

const reportTabByKey = {
  dashboard: 0,
  transactions: 1,
  chart: 2,
  reports: 3,
  "rent-roll": 4,
  budgets: 5,
};

const buildDefaultReportFilters = (bounds) => ({
  pnl: { date_from: bounds.start, date_to: bounds.end, property_id: "" },
  balance: { as_of: bounds.today, property_id: "" },
  cashflow: { date_from: bounds.start, date_to: bounds.end, property_id: "" },
  trial: { as_of: bounds.today, property_id: "" },
  gl: { date_from: bounds.start, date_to: bounds.end, property_id: "", account_id: "" },
  rent: { property_id: "", month: monthInputValue(new Date()) },
  tax: { year: String(new Date().getFullYear()), property_id: "" },
  owner: { date_from: bounds.start, date_to: bounds.end, property_id: "" },
  pnlComparative: {
    date_from: bounds.start,
    date_to: bounds.end,
    compare_date_from: bounds.start,
    compare_date_to: bounds.end,
    property_id: "",
  },
  vendor1099: { tax_year: String(new Date().getFullYear()) },
  budgetActual: { date_from: bounds.start, date_to: bounds.end, property_id: "", budget_id: "" },
});

const formatReportFilterSummary = (activeReport, reportFilters) => {
  const filters = reportFilters?.[activeReport] || {};
  const pick = (key) => String(filters?.[key] || "").trim();
  switch (activeReport) {
    case "pnl":
    case "cashflow":
    case "gl":
    case "owner":
    case "budgetActual":
      return `Range ${pick("date_from") || "not set"} to ${pick("date_to") || "not set"}${pick("property_id") ? ` · Property ${pick("property_id")}` : ""}`;
    case "pnlComparative":
      return `Current ${pick("date_from") || "not set"} to ${pick("date_to") || "not set"} · Compare ${pick("compare_date_from") || "not set"} to ${pick("compare_date_to") || "not set"}${pick("property_id") ? ` · Property ${pick("property_id")}` : ""}`;
    case "trial":
    case "balance":
      return `As of ${pick("as_of") || "not set"}${pick("property_id") ? ` · Property ${pick("property_id")}` : ""}`;
    case "rent":
      return `Month ${pick("month") || "not set"}${pick("property_id") ? ` · Property ${pick("property_id")}` : ""}`;
    case "tax":
      return `Tax year ${pick("year") || "not set"}${pick("property_id") ? ` · Property ${pick("property_id")}` : ""}`;
    case "vendor1099":
      return `Tax year ${pick("tax_year") || "not set"}`;
    default:
      return "Selected filters have no matching posted data.";
  }
};

const reportPrintButtonSx = (neutralPalette) => ({
  textTransform: "none",
  borderColor: neutralPalette.borderSubtle,
  color: neutralPalette.textSecondary,
});

const monthAbbrev = (date) => new Intl.DateTimeFormat("en-US", { month: "short" }).format(date);
const monthKey = (value) => {
  if (!value && value !== 0) return "";
  if (typeof value === "string") {
    const normalized = value.trim();
    if (/^\d{4}-\d{2}$/.test(normalized)) return normalized;
    if (/^\d{4}-\d{2}-\d{2}/.test(normalized)) return normalized.slice(0, 7);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}`;
};

const monthWindowBounds = (offsetMonths = 0, date = new Date()) => {
  const start = new Date(date.getFullYear(), date.getMonth() + offsetMonths, 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  return {
    start: toDateStr(start),
    end: toDateStr(end),
  };
};

const normalizedAccountCode = (value) => String(value || "").replace(/\D/g, "");
const trialBalanceBucket = (rows) => {
  const totals = { cash: 0, ar: 0, ap: 0 };
  parseList(rows).forEach((row) => {
    const code = normalizedAccountCode(row.account_code || row.account?.account_code);
    if (!code) return;
    const amount = parseNumber(row.net_balance ?? row.balance ?? parseNumber(row.total_debits) - parseNumber(row.total_credits));
    const codeNum = parseInt(code.slice(0, 4), 10);
    if (code.startsWith("1010") || code.startsWith("1020")) totals.cash += amount;
    if (code.startsWith("1100")) totals.ar += amount;
    const rowAccountType = String(row.account_type || row.account?.account_type).toLowerCase();
    if ((rowAccountType === "liability" || (Number.isFinite(codeNum) && codeNum >= 2000 && codeNum < 3000)) && Number.isFinite(codeNum)) totals.ap += amount;
  });
  return totals;
};

const incomeFormInitial = { amount: "", revenue_account_id: "", date: toDateStr(new Date()), property_id: "", deposit_to_account_id: "1020", description: "" };
const expenseFormInitial = { amount: "", expense_account_id: "", date: toDateStr(new Date()), property_id: "", paid_from_account_id: "1020", vendor: "", description: "" };
const distributionFormInitial = { amount: "", date: toDateStr(new Date()), property_id: "", description: "" };
const transferFormInitial = { amount: "", from_account_id: "", to_account_id: "", date: toDateStr(new Date()), description: "", property_id: "" };
const journalLineInitial = { account_id: "", debit_amount: "", credit_amount: "", description: "" };
const journalFormInitial = { memo: "", entry_date: toDateStr(new Date()), source_type: "manual", lines: [journalLineInitial, journalLineInitial] };
const addAccountInitial = { account_code: "", name: "", account_type: "expense", normal_balance: "debit", parent_account: "", is_header: false, description: "" };
const incomeFormErrorsInitial = { amount: "", revenue_account_id: "", deposit_to_account_id: "", date: "" };
const expenseFormErrorsInitial = { amount: "", expense_account_id: "", paid_from_account_id: "", date: "" };
const distributionFormErrorsInitial = { amount: "", date: "" };
const transferFormErrorsInitial = { amount: "", from_account_id: "", to_account_id: "", date: "" };
const recurringFormInitial = {
  name: "",
  description: "",
  frequency: "monthly",
  amount: "",
  debit_account: "",
  credit_account: "",
  property: "",
  start_date: toDateStr(new Date()),
  next_run_date: toDateStr(new Date()),
  end_date: "",
  is_active: true,
};
const recurringFrequencyLabels = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  annually: "Annually",
  weekly: "Weekly",
};
const recurringQuickPresets = [
  {
    label: "Monthly mortgage payment",
    frequency: "monthly",
    description: "Monthly mortgage payment",
    debit_account_name: "5010 Mortgage Interest",
    credit_account_name: "1020 Cash in Bank",
  },
  {
    label: "Monthly insurance",
    frequency: "monthly",
    description: "Monthly insurance",
    debit_account_name: "5040 Insurance",
    credit_account_name: "1020 Cash in Bank",
  },
  {
    label: "Monthly rent charge",
    frequency: "monthly",
    description: "Monthly rent charge",
    debit_account_name: "1100 Accounts Receivable",
    credit_account_name: "4100 Rental Income",
  },
];
const budgetMonthKeys = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const budgetMonthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const budgetLineInitial = {
  account: "",
  jan: "",
  feb: "",
  mar: "",
  apr: "",
  may: "",
  jun: "",
  jul: "",
  aug: "",
  sep: "",
  oct: "",
  nov: "",
  dec: "",
};
const budgetFormInitial = {
  name: "",
  fiscal_year: new Date().getFullYear(),
  property: "",
  is_active: true,
  lines: [budgetLineInitial],
};
const accountTypeOrder = ["asset", "liability", "equity", "revenue", "expense"];
const classificationRuleInitial = {
  match_field: "description",
  match_type: "contains",
  match_value: "",
  category: "",
  property_link: "",
  priority: 0,
  is_active: true,
};
const accountTypeLabel = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expenses",
};
const accountTypeChipStyle = (type = "expense") => {
  switch (String(type).toLowerCase()) {
    case "asset":
      return { backgroundColor: n.muted, color: n.textTertiary };
    case "liability":
      return { backgroundColor: n.muted, color: n.textTertiary };
    case "equity":
      return { backgroundColor: n.muted, color: n.textTertiary };
    case "revenue":
      return { backgroundColor: n.muted, color: n.textTertiary };
    default:
      return { backgroundColor: n.muted, color: n.textTertiary };
  }
};
const ruleMatchFieldLabel = {
  description: "Description",
  reference: "Reference",
};
const ruleMatchTypeLabel = {
  contains: "Contains",
  starts_with: "Starts With",
  exact: "Exact Match",
};
const importSteps = ["Upload CSV", "Map Columns", "Review & Classify"];
const normalizeHeader = (value) => String(value || "").trim().toLowerCase();

const detectImportMapping = (headers = []) => {
  const normalized = headers.map((h) => ({
    raw: h,
    key: normalizeHeader(h),
  }));
  const find = (checkers) =>
    normalized.find((entry) => checkers.some((checker) => checker(entry.key)) )?.raw || "";

  const dateColumn = find([(v) => v.includes("date")]);
  const descriptionColumn = find([(v) => v.includes("description"), (v) => v.includes("memo"), (v) => v.includes("details")]);
  const amountColumn = find([(v) => v.includes("amount"), (v) => v.includes("total"), (v) => v.includes("debit"), (v) => v.includes("credit"), (v) => v.includes("value")]);
  const referenceColumn = find([(v) => v.includes("reference"), (v) => v.includes("ref"), (v) => v.includes("check"), (v) => v.includes("txn"), (v) => v.includes("transaction")]);

  return {
    date_column: dateColumn || "",
    description_column: descriptionColumn || "",
    amount_column: amountColumn || "",
    reference_column: referenceColumn || "",
  };
};

function Accounting() {
  const { role, loading: userLoading } = useUser();
  const canAccessAccounting = role === "admin" || role === "manager" || role === "accountant";
  const theme = useTheme();
  const N = getNeutral(theme.palette.mode);
  const isDialogMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const navigate = useNavigate();
  const location = useLocation();
  const bounds = useMemo(() => monthBounds(), []);
  const defaultReportFilters = useMemo(() => buildDefaultReportFilters(bounds), [bounds]);

  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [properties, setProperties] = useState([]);
  const [categoryTree, setCategoryTree] = useState([]);
  const [categoryFlat, setCategoryFlat] = useState([]);
  const [expandedNodes, setExpandedNodes] = useState({});
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [selectedAccountLedger, setSelectedAccountLedger] = useState([]);
  const [selectedAccountFilters, setSelectedAccountFilters] = useState({ date_from: "", date_to: "", property_id: "" });
  const [showInactiveAccounts, setShowInactiveAccounts] = useState(false);

  const [dashboardPnL, setDashboardPnL] = useState(null);
  const [dashboardCashflow, setDashboardCashflow] = useState([]);
  const [rentRoll, setRentRoll] = useState({ rows: [], summary: {} });
  const [accountBalances, setAccountBalances] = useState([]);
  const [, setDashboardPrevCashPosition] = useState(0);
  const [journalEntries, setJournalEntries] = useState([]);
  const [journalBusy, setJournalBusy] = useState({});
  const [expandedJournal, setExpandedJournal] = useState({});
  const [txFilters, setTxFilters] = useState({ status: "", source_type: "", property_id: "", date_from: "", date_to: "" });

  const [activeReport, setActiveReport] = useState("pnl");
  const [accountingScopePropertyId, setAccountingScopePropertyId] = useState("");
  const [reportFilters, setReportFilters] = useState(defaultReportFilters);

  const [reportData, setReportData] = useState({
    pnl: null,
    balance: null,
    cashflow: [],
    trial: null,
    gl: null,
    rent: null,
    tax: null,
    owner: [],
    pnlComparative: null,
    vendor1099: [],
    budgetActual: null,
  });
  const [showGenerateChargesDialog, setShowGenerateChargesDialog] = useState(false);
  const [generateChargesMonth, setGenerateChargesMonth] = useState(monthInputValue(new Date()));
  const [generateChargesBusy, setGenerateChargesBusy] = useState(false);
  const [generateChargesError, setGenerateChargesError] = useState("");
  const [generateChargesPreview, setGenerateChargesPreview] = useState(null);
  const [generateChargesResult, setGenerateChargesResult] = useState(null);
  const [showLateFeesDialog, setShowLateFeesDialog] = useState(false);
  const [lateFeesMonth, setLateFeesMonth] = useState(monthInputValue(new Date()));
  const [lateFeesBusy, setLateFeesBusy] = useState(false);
  const [lateFeesError, setLateFeesError] = useState("");
  const [lateFeesPreview, setLateFeesPreview] = useState(null);
  const [lateFeesResult, setLateFeesResult] = useState(null);

  const [showIncome, setShowIncome] = useState(false);
  const [showExpense, setShowExpense] = useState(false);
  const [showDistribution, setShowDistribution] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [showJournal, setShowJournal] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showJournalActionConfirm, setShowJournalActionConfirm] = useState(null);
  const [incomeSubmitting, setIncomeSubmitting] = useState(false);
  const [incomeSubmitError, setIncomeSubmitError] = useState("");
  const [expenseSubmitting, setExpenseSubmitting] = useState(false);
  const [expenseSubmitError, setExpenseSubmitError] = useState("");
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferSubmitError, setTransferSubmitError] = useState("");
  const [distributionSubmitting, setDistributionSubmitting] = useState(false);
  const [distributionSubmitError, setDistributionSubmitError] = useState("");
  const [journalSubmitLoading, setJournalSubmitLoading] = useState(false);
  const [journalSubmitError, setJournalSubmitError] = useState("");
  const [journalTemplateId, setJournalTemplateId] = useState("");
  const [journalTemplateName, setJournalTemplateName] = useState("");
  const [showJournalTemplateNameInput, setShowJournalTemplateNameInput] = useState(false);
  const [journalTemplateSaving, setJournalTemplateSaving] = useState(false);
  const [journalTemplateError, setJournalTemplateError] = useState("");
  const [accountSaveLoading, setAccountSaveLoading] = useState(false);
  const [accountSaveError, setAccountSaveError] = useState("");
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [showRuleManager, setShowRuleManager] = useState(false);
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState("");
  const [classificationRules, setClassificationRules] = useState([]);
  const [ruleForm, setRuleForm] = useState(classificationRuleInitial);
  const [ruleLoading, setRuleLoading] = useState(false);
  const [ruleError, setRuleError] = useState("");
  const [ruleManagementLoading, setRuleManagementLoading] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState("");
  const [coaMenuAnchor, setCoaMenuAnchor] = useState(null);
  const [coaMenuAccount, setCoaMenuAccount] = useState(null);
  const [moreMenuAnchor, setMoreMenuAnchor] = useState(null);

  const [incomeForm, setIncomeForm] = useState(incomeFormInitial);
  const [expenseForm, setExpenseForm] = useState(expenseFormInitial);
  const [distributionForm, setDistributionForm] = useState(distributionFormInitial);
  const [transferForm, setTransferForm] = useState(transferFormInitial);
  const [journalForm, setJournalForm] = useState(journalFormInitial);
  const [addAccountForm, setAddAccountForm] = useState(addAccountInitial);
  const [incomeFormErrors, setIncomeFormErrors] = useState(incomeFormErrorsInitial);
  const [expenseFormErrors, setExpenseFormErrors] = useState(expenseFormErrorsInitial);
  const [distributionFormErrors, setDistributionFormErrors] = useState(distributionFormErrorsInitial);
  const [transferFormErrors, setTransferFormErrors] = useState(transferFormErrorsInitial);
  const [importUploadFile, setImportUploadFile] = useState(null);
  const [importStep, setImportStep] = useState(0);
  const [importDetectedHeaders, setImportDetectedHeaders] = useState([]);
  const [activeImport, setActiveImport] = useState(null);
  const [importRows, setImportRows] = useState([]);
  const [importError, setImportError] = useState("");
  const [importMapping, setImportMapping] = useState({
    date_column: "",
    description_column: "",
    amount_column: "",
    reference_column: "",
  });
  const [importSummary, setImportSummary] = useState({ created: 0, skipped: 0, duplicates: 0, auto_classified: 0, auto_classified_ids: [] });
  const [importSelectedRows, setImportSelectedRows] = useState([]);
  const [importBulkCategory, setImportBulkCategory] = useState("");
  const [importBookingSummary, setImportBookingSummary] = useState(null);
  const [importLoading, setImportLoading] = useState(false);
  const [showReconcileStart, setShowReconcileStart] = useState(false);
  const [showReconciliationWorkspace, setShowReconciliationWorkspace] = useState(false);
  const [reconciliationLoading, setReconciliationLoading] = useState(false);
  const [reconciliationError, setReconciliationError] = useState("");
  const [reconciliationForm, setReconciliationForm] = useState({
    account_id: "",
    start_date: bounds.start,
    end_date: bounds.end,
    statement_ending_balance: "0",
  });
  const [activeReconciliation, setActiveReconciliation] = useState(null);
  const [reconBankSelection, setReconBankSelection] = useState([]);
  const [reconBookSelection, setReconBookSelection] = useState([]);

  const applyScopeToAllReportFilters = (filters, propertyId) => {
    const scopedPropertyId = String(propertyId || "");
    const next = { ...filters };
    ["pnl", "balance", "cashflow", "trial", "gl", "rent", "tax", "owner", "pnlComparative", "budgetActual"].forEach((key) => {
      if (!next[key]) return;
      next[key] = { ...next[key], property_id: scopedPropertyId };
    });
    return next;
  };

  const withScopedPropertyFilter = (filters, propertyId) => {
    if (!filters || typeof filters !== "object") return {};
    if (!Object.prototype.hasOwnProperty.call(filters, "property_id")) return { ...filters };
    return { ...filters, property_id: String(propertyId || "") };
  };

  const reportPropertySelect = (reportKey) => (
    <FormControl size="small" sx={{ minWidth: 220 }}>
      <InputLabel>Property</InputLabel>
      <Select
        value={String(accountingScopePropertyId || "")}
        label="Property"
        onChange={(e) => handleAccountingScopeChange(e.target.value)}
      >
        <MenuItem value="">All Properties</MenuItem>
        {properties.map((property) => (
          <MenuItem key={property.id} value={String(property.id)}>
            {property.name}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );

  const [, setPeriods] = useState([]);
  const [budgetPlans, setBudgetPlans] = useState([]);
  const [, setPeriodsLoading] = useState(false);
  const [recurringTemplates, setRecurringTemplates] = useState([]);
  const [journalTemplates, setJournalTemplates] = useState([]);
  const [showRecurringManager, setShowRecurringManager] = useState(false);
  const [showRecurringForm, setShowRecurringForm] = useState(false);
  const [editingRecurringId, setEditingRecurringId] = useState("");
  const [recurringForm, setRecurringForm] = useState(recurringFormInitial);
  const [recurringLoading, setRecurringLoading] = useState(false);
  const [recurringDeleteId, setRecurringDeleteId] = useState("");
  const [showRecurringDeleteDialog, setShowRecurringDeleteDialog] = useState(false);
  const [recurringDeleteName, setRecurringDeleteName] = useState("");
  const [recurringMessage, setRecurringMessage] = useState("");
  const [recurringFormError, setRecurringFormError] = useState("");
  const [showRecurringSection, setShowRecurringSection] = useState(false);
  const [recurringPreview, setRecurringPreview] = useState(null);
  const [showRecurringPreviewDialog, setShowRecurringPreviewDialog] = useState(false);
  const [recurringPreviewName, setRecurringPreviewName] = useState("");
  const [recurringPreviewLoading, setRecurringPreviewLoading] = useState(false);
  const [budgets, setBudgets] = useState([]);
  const [showBudgetDialog, setShowBudgetDialog] = useState(false);
  const [showBudgetReportDialog, setShowBudgetReportDialog] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState("");
  const [budgetForm, setBudgetForm] = useState(budgetFormInitial);
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [, setBudgetMessage] = useState("");
  const [budgetFormError, setBudgetFormError] = useState("");
  const [budgetDeleteId, setBudgetDeleteId] = useState("");
  const [showBudgetDeleteDialog, setShowBudgetDeleteDialog] = useState(false);
  const [budgetDeleteName, setBudgetDeleteName] = useState("");
  const [budgetReport, setBudgetReport] = useState(null);
  const [budgetReportRows, setBudgetReportRows] = useState([]);
  const [, setBudgetReportTotals] = useState({});
  const [budgetReportRange, setBudgetReportRange] = useState({
    date_from: `${new Date().getFullYear()}-01-01`,
    date_to: `${new Date().getFullYear()}-12-31`,
  });
  const [budgetReportLoading, setBudgetReportLoading] = useState(false);
  const [budgetReportError, setBudgetReportError] = useState("");

  const accountById = useMemo(() => Object.fromEntries(categoryFlat.map((a) => [String(a.id), a])), [categoryFlat]);
  const propertyById = useMemo(
    () => Object.fromEntries(properties.map((property) => [String(property.id), property.name])),
    [properties]
  );
const nonHeaderCategoryAccounts = useMemo(
  () => categoryFlat.filter((account) => account.is_header !== true),
  [categoryFlat]
);
  const recurringAccountLabel = (accountId) => {
  if (!accountId) return "-";
  if (typeof accountId === "object") {
    return formatAccountWithCode(accountId);
  }
  const account = accountById[String(accountId)];
  if (!account) return "-";
  return formatAccountWithCode(account);
};
  const recurringToday = recurringDateValue(new Date());
  const autoClassifiedIds = useMemo(
    () => new Set((activeImport?.column_mapping?.auto_classified_ids || importSummary.auto_classified_ids || []).map((id) => String(id))),
    [activeImport?.column_mapping?.auto_classified_ids, importSummary.auto_classified_ids]
  );
  const reconciliationAccounts = useMemo(
    () => categoryFlat.filter((account) => account.is_active !== false && account.account_type === "asset" && !account.is_header),
    [categoryFlat]
  );
  const reconciliationMatches = parseList(activeReconciliation?.matches);
  const reconMatchByBank = useMemo(
    () =>
      Object.fromEntries(
        parseList(reconciliationMatches)
          .filter((match) => match?.imported_transaction || match?.imported_transaction_id)
          .map((match) => [String(match.imported_transaction || match.imported_transaction_id), match])
      ),
    [reconciliationMatches]
  );
  const reconMatchByBookLine = useMemo(
    () =>
      Object.fromEntries(
        parseList(reconciliationMatches)
          .filter((match) => match?.journal_entry_line || match?.journal_entry_line_id)
          .map((match) => [String(match.journal_entry_line || match.journal_entry_line_id), match])
      ),
    [reconciliationMatches]
  );
  const reconciliationUnmatchedBank = useMemo(() => parseList(activeReconciliation?.unmatched_bank_transactions), [activeReconciliation]);
  const reconciliationUnmatchedBook = useMemo(() => parseList(activeReconciliation?.unmatched_book_entries), [activeReconciliation]);
  const reconciliationMatchedItems = useMemo(() => parseList(activeReconciliation?.matches), [activeReconciliation]);
  const reconciledBankRows = useMemo(
    () =>
      reconciliationMatchedItems
        .map((match) => {
          const detail = match.imported_transaction_detail || match.imported_transaction || {};
          if (!detail || !detail.id) return null;
          return {
            ...detail,
            _matchedMatchId: match.id || null,
            _source: "matched",
          };
        })
        .filter(Boolean),
    [reconciliationMatchedItems]
  );
  const reconciledBookRows = useMemo(
    () =>
      reconciliationMatchedItems
        .map((match) => {
          const detail = match.journal_entry_line_detail || match.journal_entry_line || {};
          if (!detail || !detail.id) return null;
          return {
            ...detail,
            _matchedMatchId: match.id || null,
            _source: "matched",
          };
        })
        .filter(Boolean),
    [reconciliationMatchedItems]
  );
  const reconciliationBankRows = useMemo(() => {
    const merged = [...reconciliationUnmatchedBank, ...reconciledBankRows];
    const seen = new Set();
    return merged.filter((row) => {
      const id = String(row.id || row.imported_transaction || "");
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [reconciliationUnmatchedBank, reconciledBankRows]);
  const reconciliationBookRows = useMemo(() => {
    const merged = [...reconciliationUnmatchedBook, ...reconciledBookRows];
    const seen = new Set();
    return merged.filter((row) => {
      const id = String(row.id || row.journal_entry_line || "");
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [reconciliationUnmatchedBook, reconciledBookRows]);
  const reconciliationSummary = useMemo(() => {
    const statementBalance = roundToCents(activeReconciliation?.statement_ending_balance);
    const bookBalance = roundToCents(activeReconciliation?.book_balance);
    const difference = roundToCents(statementBalance - bookBalance);
    return {
      matchedCount: parseNumber(activeReconciliation?.matched_count || reconciliationMatches.length),
      unmatchedBankCount: parseNumber(activeReconciliation?.unmatched_bank_count || reconciliationUnmatchedBank.length),
      unmatchedBookCount: parseNumber(activeReconciliation?.unmatched_book_count || reconciliationUnmatchedBook.length),
      statementBalance,
      bookBalance,
      difference,
      isBalanced: difference === 0,
    };
  }, [activeReconciliation, reconciliationMatches, reconciliationUnmatchedBank.length, reconciliationUnmatchedBook.length]);

  const visibleCategoryTree = useMemo(() => {
    if (showInactiveAccounts) return categoryTree;
    const pruneInactive = (nodes = []) =>
      nodes
        .map((node) => ({
          ...node,
          children: pruneInactive(node.children || []),
        }))
        .filter((node) => node.is_active !== false);
    return pruneInactive(categoryTree);
  }, [categoryTree, showInactiveAccounts]);

  const orderedVisibleAccountTypeSections = useMemo(() => {
    const sortByHeaderThenCode = (left, right) => {
      const leftIsHeader = left.is_header === true;
      const rightIsHeader = right.is_header === true;
      if (leftIsHeader !== rightIsHeader) {
        return leftIsHeader ? -1 : 1;
      }
      return compareAccountCodes(left, right);
    };

    const sections = [];
    accountTypeOrder.forEach((accountType) => {
      const rows = visibleCategoryTree
        .filter((account) => String(account.account_type || "expense") === accountType)
        .slice()
        .sort(sortByHeaderThenCode);
      sections.push({ type: accountType, label: accountTypeLabel[accountType], rows });
    });
    return sections;
  }, [visibleCategoryTree]);

  const accountBalanceById = useMemo(() => {
    const map = {};
    accountBalances.forEach((line) => {
      const id = String(line.account_id || line.account?.id || "");
      const code = String(line.account_code || line.account?.account_code || "");
      const debit = parseNumber(line.total_debits);
      const credit = parseNumber(line.total_credits);
      const net = parseNumber(line.net_balance ?? line.balance ?? debit - credit);
      if (id) map[id] = net;
      if (code) map[code] = net;
    });
    return map;
  }, [accountBalances]);

  const revenueAccounts = useMemo(
    () => categoryFlat.filter((acc) => acc.account_type === "revenue" && !acc.is_header),
    [categoryFlat]
  );
  const expenseAccounts = useMemo(
    () => categoryFlat.filter((acc) => acc.account_type === "expense" && !acc.is_header),
    [categoryFlat]
  );
  const assetAccounts = useMemo(() => categoryFlat.filter((acc) => acc.account_type === "asset" && !acc.is_header), [categoryFlat]);
  const allPostingAccounts = useMemo(
    () => categoryFlat.filter((acc) => !acc.is_header && acc.is_active !== false && acc.account_type),
    [categoryFlat]
  );
  const recurringPostingAccounts = useMemo(
    () => allPostingAccounts.filter((account) => account.account_type),
    [allPostingAccounts]
  );

  const loadAccounts = async () => {
    const response = await getAccountingCategories();
    const tree = asTree(response.data);
    setCategoryTree(tree);
    setCategoryFlat(flattenTree(tree, []));
    return { tree, flat: flattenTree(tree, []) };
  };

  const loadDashboardData = async (scopePropertyId = accountingScopePropertyId) => {
    const scopedPropertyId = String(scopePropertyId || "");
    const scopedPropertyParams = scopedPropertyId ? { property_id: scopedPropertyId } : {};
    const sixMonthWindow = monthWindowBounds(-5);
    const prevMonthWindow = monthWindowBounds(-1);
    const [dashboardRes, cashflowRes, rentRes, trialRes, priorTrialRes] = await Promise.all([
      getAccountingDashboard(scopedPropertyParams),
      getAccountingCashflow({ ...scopedPropertyParams, date_from: sixMonthWindow.start, date_to: sixMonthWindow.end }),
      getAccountingRentRoll(scopedPropertyParams),
      getTrialBalanceReport({ ...scopedPropertyParams, as_of: bounds.today }),
      getTrialBalanceReport({ ...scopedPropertyParams, as_of: prevMonthWindow.end }),
    ]);
    const dashboardPayload = dashboardRes.data || null;
    setDashboardPnL(dashboardPayload);
    setDashboardCashflow(parseList(cashflowRes.data?.cashflow || cashflowRes.data));
    setRentRoll(parseRent(rentRes.data || {}));
    setAccountBalances(parseList(trialRes.data));
    const priorTrialTotals = trialBalanceBucket(parseList(priorTrialRes?.data));
    setDashboardPrevCashPosition(parseNumber(priorTrialTotals.cash));
    const recommendedPnlFilters = {
      date_from: dashboardPayload?.latest_activity_start || bounds.start,
      date_to: dashboardPayload?.latest_activity_end || bounds.end,
      property_id: scopedPropertyId,
    };
    return { dashboardPayload, recommendedPnlFilters };
  };

  const loadClassificationRules = async () => {
    const rulesRes = await getClassificationRules();
    setClassificationRules(parseList(rulesRes.data));
  };

  const loadTransactions = async () => {
    const response = await getJournalEntries(clean(txFilters));
    setJournalEntries(parseList(response.data));
  };

  const handleMoreMenu = (event) => {
    setMoreMenuAnchor(event.currentTarget);
  };

  const closeMoreMenu = () => {
    setMoreMenuAnchor(null);
  };

  const handleManageRules = () => {
    closeMoreMenu();
    openRuleManager();
  };

  const handleRecurring = () => {
    closeMoreMenu();
    openRecurringManager();
  };

  const handleReconcile = () => {
    closeMoreMenu();
    openReconcileStart();
  };

  const loadAll = async () => {
    try {
      setLoading(true);
      setError("");
      const propertiesRes = await getProperties();
      setProperties(parseList(propertiesRes.data));
      await loadAccounts();
      const dashboardState = await loadDashboardData(accountingScopePropertyId);
      const scopedReportFilters = applyScopeToAllReportFilters(reportFilters, accountingScopePropertyId);
      const nextPnlFilters = {
        ...scopedReportFilters.pnl,
        ...(dashboardState?.recommendedPnlFilters || {}),
      };
      const nextReportFilters = {
        ...scopedReportFilters,
        pnl: nextPnlFilters,
      };
      setReportFilters(nextReportFilters);
      await loadTransactions();
      await loadReports("pnl", { pnl: nextPnlFilters });
      const [pRes, budgetRes] = await Promise.all([getAccountingPeriods(), getAccountingBudgets()]);
      await loadClassificationRules();
      setPeriods(parseList(pRes.data));
      const budgetPlanRows = parseList(budgetRes.data);
      setBudgetPlans(budgetPlanRows);
      setBudgets(budgetPlanRows);
      if (!reportFilters.budgetActual?.budget_id && budgetPlanRows.length > 0) {
        setReportFilters((prev) => ({
          ...prev,
          budgetActual: {
            ...prev.budgetActual,
            budget_id: String(budgetPlanRows[0].id || budgetPlanRows[0].budget_id || ""),
          },
        }));
      }
      await refreshRecurringTemplates();
      await loadJournalTemplates();
    } catch (err) {
      const data = err?.response?.data || {};
      const detailError = data?.error || data?.detail || data?.message;
      setError(detailError || "Unable to load accounting dashboard.");
    } finally {
      setLoading(false);
    }
  };

  const loadLedger = async (accountId, filters = selectedAccountFilters) => {
    if (!accountId) return;
    const response = await getAccountingCategoryLedger(accountId, clean(filters));
    if (response?.data?.entries) {
      setSelectedAccountLedger(parseList(response.data.entries));
    } else {
      setSelectedAccountLedger(parseList(response.data));
    }
  };

  const refreshRecurringTemplates = async () => {
    const response = await getRecurringTransactions();
    setRecurringTemplates(parseList(response.data));
  };

  const loadJournalTemplates = async () => {
    try {
      const response = await getJournalEntryTemplates();
      setJournalTemplates(parseList(response.data));
    } catch {
      setJournalTemplates([]);
    }
  };

  const refreshBudgets = async () => {
    const response = await getAccountingBudgets();
    setBudgets(parseList(response.data));
  };

  const openBudgetCreateDialog = () => {
    setBudgetForm({
      ...budgetFormInitial,
      fiscal_year: new Date().getFullYear(),
      lines: [budgetLineInitial],
    });
    setEditingBudgetId("");
    setBudgetFormError("");
    setBudgetMessage("");
    setShowBudgetDialog(true);
  };

  const openBudgetEditDialog = (budget) => {
    const lines = parseList(budget?.lines).map((line) => {
      const normalized = {
        account: String(line.account || line.account_id || ""),
      };
      budgetMonthKeys.forEach((month) => {
        normalized[month] = line[month] === 0 || line[month] === "0" ? "0" : String(line[month] || "");
      });
      return normalized;
    });
    if (lines.length === 0) {
      lines.push({ ...budgetLineInitial });
    }
    setBudgetForm({
      name: budget?.name || "",
      fiscal_year: parseNumber(budget?.fiscal_year) || new Date().getFullYear(),
      property: String(budget?.property?.id || budget?.property || ""),
      is_active: budget?.is_active !== false,
      lines,
    });
    setEditingBudgetId(String(budget?.id || ""));
    setBudgetFormError("");
    setBudgetMessage("");
    setShowBudgetDialog(true);
  };

  const openRecurringManager = async () => {
    setRecurringMessage("");
    setRecurringFormError("");
    setShowRecurringForm(false);
    setShowRecurringDeleteDialog(false);
    setRecurringDeleteId("");
    setRecurringDeleteName("");
    setEditingRecurringId("");
    setShowRecurringManager(true);
    setRecurringForm(recurringFormInitial);
    await refreshRecurringTemplates();
  };

  const closeRecurringManager = () => {
    setShowRecurringManager(false);
    setShowRecurringForm(false);
    setShowRecurringDeleteDialog(false);
    setRecurringDeleteId("");
    setRecurringDeleteName("");
    setEditingRecurringId("");
    setRecurringForm(recurringFormInitial);
    setRecurringFormError("");
  };

  const openRecurringCreateForm = () => {
    setShowRecurringManager(true);
    setRecurringForm(recurringFormInitial);
    setEditingRecurringId("");
    setRecurringFormError("");
    setRecurringMessage("");
    setShowRecurringForm(true);
  };

  const openRecurringEditForm = (template) => {
    if (!template) return;
    setShowRecurringManager(true);
    setEditingRecurringId(String(template.id));
    setRecurringForm({
      name: template.name || template.description || "",
      description: template.description || template.name || "",
      frequency: template.frequency || "monthly",
      amount: String(template.amount || ""),
      debit_account: String(template.debit_account?.id || template.debit_account || ""),
      credit_account: String(template.credit_account?.id || template.credit_account || ""),
      property: String(template.property?.id || template.property || ""),
      start_date: recurringDateValue(template.start_date),
      end_date: recurringDateValue(template.end_date),
      next_run_date: recurringDateValue(template.next_run_date || template.start_date),
      is_active: template.is_active !== false,
    });
    setRecurringFormError("");
    setRecurringMessage("");
    setShowRecurringForm(true);
  };

  const closeBudgetDialog = () => {
    setShowBudgetDialog(false);
    setEditingBudgetId("");
    setBudgetForm(budgetFormInitial);
    setBudgetFormError("");
    setBudgetMessage("");
  };

  const addBudgetLine = () => {
    setBudgetForm((prev) => ({
      ...prev,
      lines: [...parseList(prev.lines), { ...budgetLineInitial }],
    }));
  };

  const removeBudgetLine = (index) => {
    setBudgetForm((prev) => {
      const lines = [...parseList(prev.lines)];
      lines.splice(index, 1);
      return { ...prev, lines: lines.length ? lines : [{ ...budgetLineInitial }] };
    });
  };

  const updateBudgetLine = (index, field, value) => {
    setBudgetForm((prev) => {
      const lines = [...parseList(prev.lines)];
      if (!lines[index]) {
        lines[index] = { ...budgetLineInitial };
      }
      lines[index] = { ...lines[index], [field]: value };
      return { ...prev, lines };
    });
  };

  const closeBudgetReportDialog = () => {
    setShowBudgetReportDialog(false);
    setBudgetReport(null);
    setBudgetReportRows([]);
    setBudgetReportTotals({});
    setBudgetReportError("");
    setBudgetReportLoading(false);
  };

  const saveBudget = async () => {
    setBudgetLoading(true);
    setBudgetFormError("");
    setBudgetMessage("");
    const cleanedLines = parseList(budgetForm.lines)
      .map((line) => {
        const accountId = parseNumber(line.account);
        if (!accountId) return null;
        const values = budgetMonthKeys.reduce(
          (acc, month) => ({
            ...acc,
            [month]: parseNumber(line?.[month]),
          }),
          {}
        );
        return { account: accountId, ...values };
      })
      .filter(Boolean);

    if (!(budgetForm.name || "").trim()) {
      setBudgetFormError("Name is required.");
      setBudgetLoading(false);
      return;
    }
    if (!budgetForm.fiscal_year || Number(budgetForm.fiscal_year) <= 0) {
      setBudgetFormError("Fiscal year is required.");
      setBudgetLoading(false);
      return;
    }
    if (cleanedLines.length === 0) {
      setBudgetFormError("At least one budget line with an account is required.");
      setBudgetLoading(false);
      return;
    }

    const payload = {
      name: (budgetForm.name || "").trim(),
      fiscal_year: parseNumber(budgetForm.fiscal_year),
      property: budgetForm.property || null,
      is_active: Boolean(budgetForm.is_active),
      lines: cleanedLines,
    };

    try {
      if (editingBudgetId) {
        await updateAccountingBudget(editingBudgetId, payload);
        setBudgetMessage("Budget updated.");
      } else {
        await createAccountingBudget(payload);
        setBudgetMessage("Budget created.");
      }
      await refreshBudgets();
      closeBudgetDialog();
    } catch {
      setBudgetFormError("Unable to save budget.");
    } finally {
      setBudgetLoading(false);
    }
  };

  const openBudgetReport = async (budget) => {
    if (!budget?.id) return;
    setBudgetReport(budget);
    setBudgetReportError("");
    setBudgetReportRows([]);
    setBudgetReportTotals({});
    setBudgetReportRange({
      date_from: `${budget?.fiscal_year || new Date().getFullYear()}-01-01`,
      date_to: `${budget?.fiscal_year || new Date().getFullYear()}-12-31`,
    });
    setShowBudgetReportDialog(true);
    await loadBudgetReportRows(
      budget,
      {
        date_from: `${budget?.fiscal_year || new Date().getFullYear()}-01-01`,
        date_to: `${budget?.fiscal_year || new Date().getFullYear()}-12-31`,
      }
    );
  };

  const loadBudgetReportRows = async (budget = budgetReport, range = budgetReportRange) => {
    if (!budget?.id) return;
    setBudgetReportLoading(true);
    setBudgetReportError("");
    try {
      const params = {
        budget_id: Number(budget.id),
        property_id: budget.property?.id || budget.property || null,
      };
      if (range.date_from) params.date_from = range.date_from;
      if (range.date_to) params.date_to = range.date_to;
      const response = await getBudgetVsActualReport(clean(params));
      setBudgetReportRows(parseList(response?.data?.rows));
      setBudgetReportTotals(response?.data?.totals || {});
    } catch {
      setBudgetReportError("Unable to load budget vs actual report.");
      setBudgetReportRows([]);
      setBudgetReportTotals({});
    } finally {
      setBudgetReportLoading(false);
    }
  };

  const closeBudgetDeleteDialog = () => {
    setShowBudgetDeleteDialog(false);
    setBudgetDeleteId("");
    setBudgetDeleteName("");
  };

  const openBudgetDeleteDialog = (budget) => {
    setBudgetDeleteId(String(budget?.id || ""));
    setBudgetDeleteName(budget?.name || "this budget");
    setShowBudgetDeleteDialog(true);
  };

  const confirmDeleteBudget = async () => {
    if (!budgetDeleteId) return;
    setBudgetLoading(true);
    setBudgetMessage("");
    try {
      await deleteAccountingBudget(budgetDeleteId);
      await refreshBudgets();
      closeBudgetDeleteDialog();
      setBudgetMessage("Budget deleted.");
    } catch {
      setBudgetMessage("Unable to delete budget.");
    } finally {
      setBudgetLoading(false);
    }
  };

  const runRecurringPreview = async (template) => {
    if (!template?.id) return;
    setRecurringPreviewLoading(true);
    setRecurringMessage("");
    setRecurringPreviewName(template.name || template.description || "Recurring transaction");
    try {
      const response = await previewRecurringTransaction(template.id);
      setRecurringPreview(response?.data || null);
      setShowRecurringPreviewDialog(true);
    } catch {
      setRecurringMessage("Unable to preview recurring transaction.");
    } finally {
      setRecurringPreviewLoading(false);
    }
  };

  const closeRecurringPreview = () => {
    setShowRecurringPreviewDialog(false);
    setRecurringPreview(null);
    setRecurringPreviewName("");
  };

  const saveRecurringTransaction = async () => {
    setRecurringLoading(true);
    setRecurringFormError("");
    setRecurringMessage("");
    const amountValue = parseNumber(recurringForm.amount);
    if (!(recurringForm.name || "").trim()) {
      setRecurringFormError("Name is required.");
      setRecurringLoading(false);
      return;
    }
    if (!recurringForm.frequency) {
      setRecurringFormError("Frequency is required.");
      setRecurringLoading(false);
      return;
    }
    if (!amountValue || amountValue <= 0) {
      setRecurringFormError("Amount must be greater than 0.");
      setRecurringLoading(false);
      return;
    }
    if (!recurringForm.debit_account) {
      setRecurringFormError("Debit account is required.");
      setRecurringLoading(false);
      return;
    }
    if (!recurringForm.credit_account) {
      setRecurringFormError("Credit account is required.");
      setRecurringLoading(false);
      return;
    }
    if (recurringForm.debit_account === recurringForm.credit_account) {
      setRecurringFormError("Debit and credit accounts must be different.");
      setRecurringLoading(false);
      return;
    }
    if (!recurringForm.start_date) {
      setRecurringFormError("Start date is required.");
      setRecurringLoading(false);
      return;
    }

    const payload = {
      name: (recurringForm.name || "").trim(),
      description: (recurringForm.description || "").trim(),
      frequency: recurringForm.frequency,
      amount: amountValue,
      debit_account: Number(recurringForm.debit_account),
      credit_account: Number(recurringForm.credit_account),
      property: recurringForm.property || null,
      start_date: recurringForm.start_date,
      end_date: recurringForm.end_date || null,
      next_run_date: recurringForm.next_run_date || recurringForm.start_date,
      is_active: Boolean(recurringForm.is_active),
    };

    try {
      if (editingRecurringId) {
        await updateRecurringTransaction(editingRecurringId, payload);
      } else {
        await createRecurringTransaction(payload);
      }
      await refreshRecurringTemplates();
      setRecurringMessage(
        editingRecurringId
          ? "Recurring transaction updated."
          : "Recurring transaction created."
      );
      setShowRecurringForm(false);
      setEditingRecurringId("");
      setRecurringForm(recurringFormInitial);
    } catch {
      setRecurringFormError("Unable to save recurring transaction.");
    } finally {
      setRecurringLoading(false);
    }
  };

  const runRecurringNow = async (template) => {
    if (!template?.id) return;
    setRecurringLoading(true);
    setRecurringMessage("");
    setRecurringFormError("");
    try {
      await runRecurringTransaction(template.id);
      await refreshRecurringTemplates();
      await loadTransactions();
      setRecurringMessage("Recurring transaction run and posted.");
    } catch {
      setRecurringMessage("Unable to run recurring transaction.");
    } finally {
      setRecurringLoading(false);
    }
  };

  const runAllDueRecurring = async () => {
    setRecurringLoading(true);
    setRecurringMessage("");
    setRecurringFormError("");
    try {
      const response = await runAllRecurring();
      const created = parseNumber(
        response?.data?.count ??
          response?.data?.created ??
          response?.data?.entries_created ??
          response?.data?.processed ??
          0
      );
      await refreshRecurringTemplates();
      await loadTransactions();
      setRecurringMessage(`${created} recurring entr${created === 1 ? "y" : "ies"} created.`);
    } catch {
      setRecurringMessage("Unable to run all recurring transactions.");
    } finally {
      setRecurringLoading(false);
    }
  };

  const toggleRecurringActive = async (template) => {
    if (!template?.id) return;
    setRecurringLoading(true);
    setRecurringMessage("");
    setRecurringFormError("");
    try {
      await updateRecurringTransaction(template.id, { is_active: template.is_active === false });
      await refreshRecurringTemplates();
      setRecurringMessage(
        template.is_active ? "Recurring transaction paused." : "Recurring transaction resumed."
      );
    } catch {
      setRecurringMessage("Unable to update recurring transaction.");
    } finally {
      setRecurringLoading(false);
    }
  };

  const openRecurringDeleteConfirm = (template) => {
    if (!template?.id) return;
    setRecurringDeleteId(String(template.id));
    setRecurringDeleteName(template.name || template.description || "this recurring transaction");
    setShowRecurringDeleteDialog(true);
  };

  const closeRecurringDeleteConfirm = () => {
    setShowRecurringDeleteDialog(false);
    setRecurringDeleteId("");
    setRecurringDeleteName("");
  };

  const confirmDeleteRecurring = async () => {
    if (!recurringDeleteId) return;
    setRecurringLoading(true);
    setRecurringMessage("");
    try {
      await deleteRecurringTransaction(recurringDeleteId);
      await refreshRecurringTemplates();
      setRecurringMessage("Recurring transaction deleted.");
      closeRecurringDeleteConfirm();
    } catch {
      setRecurringMessage("Unable to delete recurring transaction.");
    } finally {
      setRecurringLoading(false);
    }
  };

  const loadReconciliation = async (id) => {
    if (!id) return null;
    const response = await getReconciliation(id);
    const payload = response.data || null;
    setActiveReconciliation(payload);
    return payload;
  };

  const openReconcileStart = () => {
    const defaults = reconciliationAccounts;
    const defaultAccount = defaults.find((account) => account.account_code === "1020") || defaults[0] || {};
    setReconciliationForm({
      account_id: String(defaultAccount.id || ""),
      start_date: bounds.start,
      end_date: bounds.end,
      statement_ending_balance: "0",
    });
    setReconciliationError("");
    setShowReconcileStart(true);
  };

  const closeReconcileStart = () => {
    setShowReconcileStart(false);
    setReconciliationError("");
    setReconciliationForm((prev) => ({
      ...prev,
      start_date: prev.start_date || bounds.start,
      end_date: prev.end_date || bounds.end,
    }));
  };

  const closeReconciliationWorkspace = () => {
    setShowReconciliationWorkspace(false);
    setActiveReconciliation(null);
    setReconBankSelection([]);
    setReconBookSelection([]);
  };

  const startReconciliation = async () => {
    setReconciliationLoading(true);
    setReconciliationError("");
    try {
      const account = parseNumber(reconciliationForm.account_id);
      if (!account) {
        setReconciliationError("Select an asset account.");
        return;
      }
      if (reconciliationForm.end_date && reconciliationForm.start_date && reconciliationForm.end_date < reconciliationForm.start_date) {
        setReconciliationError("End date must be on or after start date.");
        return;
      }
      const response = await createReconciliation({
        account,
        start_date: reconciliationForm.start_date,
        end_date: reconciliationForm.end_date,
        statement_ending_balance: parseNumber(reconciliationForm.statement_ending_balance),
      });
      const payload = response.data || null;
      if (payload?.id) {
        await loadReconciliation(payload.id);
        setReconBankSelection([]);
        setReconBookSelection([]);
        setShowReconcileStart(false);
        setShowReconciliationWorkspace(true);
      } else {
        setReconciliationError("Unable to start reconciliation.");
      }
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setReconciliationError(typeof detail === "string" ? detail : "Unable to start reconciliation.");
    } finally {
      setReconciliationLoading(false);
    }
  };

  const reloadActiveReconciliation = async () => {
    if (!activeReconciliation?.id) return;
    await loadReconciliation(activeReconciliation.id);
  };

  const toggleReconBankSelection = (id) => {
    const value = String(id);
    setReconBankSelection([value]);
  };

  const toggleReconBookSelection = (id) => {
    const value = String(id);
    setReconBookSelection([value]);
  };

  const handleReconcileMatch = async () => {
    if (!activeReconciliation?.id) return;
    const importedTransactionId = reconBankSelection[0];
    const journalEntryLineId = reconBookSelection[0];
    if (!importedTransactionId || !journalEntryLineId) return;
    setReconciliationLoading(true);
    setReconciliationError("");
    try {
      await addReconciliationMatch(activeReconciliation.id, {
        imported_transaction_id: Number(importedTransactionId),
        journal_entry_line_id: Number(journalEntryLineId),
      });
      setReconBankSelection([]);
      setReconBookSelection([]);
      await reloadActiveReconciliation();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setReconciliationError(typeof detail === "string" ? detail : "Unable to match transactions.");
    } finally {
      setReconciliationLoading(false);
    }
  };

  const handleReconcileAutoMatch = async () => {
    if (!activeReconciliation?.id) return;
    setReconciliationLoading(true);
    setReconciliationError("");
    try {
      await autoMatchReconciliation(activeReconciliation.id);
      await reloadActiveReconciliation();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setReconciliationError(typeof detail === "string" ? detail : "Unable to auto-match transactions.");
    } finally {
      setReconciliationLoading(false);
    }
  };

  const handleReconcileExclude = async () => {
    if (!activeReconciliation?.id) return;
    const importedTransactionId = reconBankSelection[0];
    if (!importedTransactionId) return;
    if (reconMatchByBank[String(importedTransactionId)]) return;
    setReconciliationLoading(true);
    setReconciliationError("");
    try {
      await excludeReconciliationItem(activeReconciliation.id, {
        imported_transaction_id: Number(importedTransactionId),
      });
      setReconBankSelection([]);
      await reloadActiveReconciliation();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setReconciliationError(typeof detail === "string" ? detail : "Unable to exclude bank row.");
    } finally {
      setReconciliationLoading(false);
    }
  };

  const handleReconcileUnmatch = async (matchId) => {
    if (!activeReconciliation?.id || !matchId) return;
    setReconciliationLoading(true);
    setReconciliationError("");
    try {
      await removeReconciliationMatch(activeReconciliation.id, { match_id: Number(matchId) });
      await reloadActiveReconciliation();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setReconciliationError(typeof detail === "string" ? detail : "Unable to remove match.");
    } finally {
      setReconciliationLoading(false);
    }
  };

  const handleReconcileComplete = async () => {
    if (!activeReconciliation?.id) return;
    if (!reconciliationSummary.isBalanced) return;
    setReconciliationLoading(true);
    setReconciliationError("");
    try {
      await closeReconciliation(activeReconciliation.id);
      await reloadActiveReconciliation();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setReconciliationError(typeof detail === "string" ? detail : "Reconciliation could not be completed.");
    } finally {
      setReconciliationLoading(false);
    }
  };

  const loadReports = async (type, overrides = {}, scopePropertyId = accountingScopePropertyId) => {
    const scopedFiltersFor = (reportKey) =>
      clean(
        withScopedPropertyFilter(
          {
            ...(reportFilters[reportKey] || {}),
            ...(overrides[reportKey] || {}),
          },
          scopePropertyId
        )
      );
    if (type === "pnl") {
      const res = await getAccountingPnL(scopedFiltersFor("pnl"));
      setReportData((prev) => ({ ...prev, pnl: res.data || null }));
    }
    if (type === "balance") {
      const res = await getBalanceSheetReport(scopedFiltersFor("balance"));
      setReportData((prev) => ({ ...prev, balance: res.data || null }));
    }
    if (type === "cashflow") {
      const res = await getAccountingCashflow(scopedFiltersFor("cashflow"));
      setReportData((prev) => ({
        ...prev,
        cashflow: parseList(res.data?.cashflow || res.data),
      }));
    }
    if (type === "trial") {
      const res = await getTrialBalanceReport(scopedFiltersFor("trial"));
      setReportData((prev) => ({ ...prev, trial: res.data || null }));
    }
    if (type === "gl") {
      const res = await getGeneralLedgerReport(scopedFiltersFor("gl"));
      setReportData((prev) => ({ ...prev, gl: res.data || null }));
    }
    if (type === "tax") {
      const res = await getAccountingTaxReport(scopedFiltersFor("tax"));
      setReportData((prev) => ({ ...prev, tax: res.data || null }));
    }
    if (type === "pnlComparative") {
      const res = await getAccountingPnLComparative(scopedFiltersFor("pnlComparative"));
      setReportData((prev) => ({ ...prev, pnlComparative: res.data || null }));
    }
    if (type === "vendor1099") {
      const res = await getAccounting1099Summary(clean({ ...(reportFilters.vendor1099 || {}), ...(overrides.vendor1099 || {}) }));
      setReportData((prev) => ({ ...prev, vendor1099: parseList(res.data?.vendors || res.data) }));
    }
    if (type === "budgetActual") {
      let availableBudgets = budgetPlans;
      if (budgetPlans.length === 0) {
        const budgetRes = await getAccountingBudgets();
        availableBudgets = parseList(budgetRes.data);
        setBudgetPlans(availableBudgets);
      }
      const budgetActualBaseFilters = {
        ...(reportFilters.budgetActual || {}),
        ...(overrides.budgetActual || {}),
      };
      const fallbackBudgetId = String(
        budgetActualBaseFilters?.budget_id || availableBudgets[0]?.id || availableBudgets[0]?.budget_id || ""
      );
      const budgetActualFilters = {
        ...withScopedPropertyFilter(budgetActualBaseFilters, scopePropertyId),
        budget_id: fallbackBudgetId,
      };
      if (budgetActualBaseFilters?.budget_id !== fallbackBudgetId) {
        setReportFilters((prev) => ({
          ...prev,
          budgetActual: { ...prev.budgetActual, budget_id: fallbackBudgetId },
        }));
      }
      const res = await getAccountingBudgetVsActual(clean(budgetActualFilters));
      setReportData((prev) => ({ ...prev, budgetActual: res.data || null }));
    }
    if (type === "owner") {
      const res = await getAccountingOwnerStatements(scopedFiltersFor("owner"));
      setReportData((prev) => ({ ...prev, owner: parseList(res.data) }));
    }
    if (type === "rent") {
      const res = await getAccountingRentRoll(scopedFiltersFor("rent"));
      setRentRoll(parseRent(res.data));
      setReportData((prev) => ({ ...prev, rent: parseRent(res.data) }));
    }
    if (type === "periods") {
      setPeriodsLoading(true);
      const res = await getAccountingPeriods();
      setPeriods(parseList(res.data));
      setPeriodsLoading(false);
    }
    if (type === "recurring") {
      const res = await getRecurringTransactions();
      setRecurringTemplates(parseList(res.data));
    }
  };

  const handleAccountingScopeChange = async (nextScopePropertyId) => {
    const scopedPropertyId = String(nextScopePropertyId || "");
    setAccountingScopePropertyId(scopedPropertyId);
    const scopedReportFilters = applyScopeToAllReportFilters(reportFilters, scopedPropertyId);
    try {
      const dashboardState = await loadDashboardData(scopedPropertyId);
      const nextPnlFilters = {
        ...scopedReportFilters.pnl,
        ...(dashboardState?.recommendedPnlFilters || {}),
      };
      const nextReportFilters = {
        ...scopedReportFilters,
        pnl: nextPnlFilters,
      };
      setReportFilters(nextReportFilters);
      if (activeReport === "pnl") {
        await loadReports("pnl", { pnl: nextPnlFilters }, scopedPropertyId);
      } else {
        await loadReports(activeReport, { [activeReport]: nextReportFilters[activeReport] }, scopedPropertyId);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, "Unable to refresh accounting scope."));
    }
  };

  const openGenerateRentChargesDialog = () => {
    setGenerateChargesMonth(monthInputValue(new Date()));
    setGenerateChargesError("");
    setGenerateChargesPreview(null);
    setGenerateChargesResult(null);
    setShowGenerateChargesDialog(true);
  };

  const closeGenerateRentChargesDialog = () => {
    setShowGenerateChargesDialog(false);
    setGenerateChargesError("");
    setGenerateChargesBusy(false);
  };

  const runGenerateRentCharges = async (dryRun) => {
    if (!generateChargesMonth) {
      setGenerateChargesError("Month is required.");
      return;
    }
    setGenerateChargesBusy(true);
    setGenerateChargesError("");
    try {
      const response = await generateAccountingCharges({
        month: generateChargesMonth,
        dry_run: Boolean(dryRun),
      });
      const payload = response?.data || {};
      if (dryRun) {
        setGenerateChargesPreview(payload);
      } else {
        setGenerateChargesResult(payload);
        setGenerateChargesPreview(payload);
        await loadDashboardData();
        await loadReports("rent");
        await loadTransactions();
      }
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const message = typeof detail === "string" ? detail : "Unable to generate rent charges.";
      setGenerateChargesError(message);
    } finally {
      setGenerateChargesBusy(false);
    }
  };

  const closeLateFeesDialog = () => {
    setShowLateFeesDialog(false);
    setLateFeesError("");
    setLateFeesBusy(false);
  };

  const runLateFees = async (dryRun) => {
    if (!lateFeesMonth) {
      setLateFeesError("Month is required.");
      return;
    }
    setLateFeesBusy(true);
    setLateFeesError("");
    try {
      const response = await bulkApplyLateFees({
        month: lateFeesMonth,
        dry_run: Boolean(dryRun),
      });
      const payload = response?.data || {};
      if (dryRun) {
        setLateFeesPreview(payload);
      } else {
        setLateFeesResult(payload);
        setLateFeesPreview(payload);
        await loadDashboardData();
        await loadReports("rent");
        await loadTransactions();
      }
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const message = typeof detail === "string" ? detail : "Unable to apply late fees.";
      setLateFeesError(message);
    } finally {
      setLateFeesBusy(false);
    }
  };

  const toggleNode = (id) => setExpandedNodes((prev) => ({ ...prev, [id]: !prev[id] }));

  const setSelectedAccount = async (id) => {
    setSelectedAccountId(id);
    await loadLedger(id);
  };

  const resetAndReload = async () => {
    await loadDashboardData();
    await loadTransactions();
  };

  const resetIncomeErrors = () => {
    setIncomeFormErrors(incomeFormErrorsInitial);
    setIncomeSubmitError("");
    setIncomeSubmitting(false);
  };

  const resetExpenseErrors = () => {
    setExpenseFormErrors(expenseFormErrorsInitial);
    setExpenseSubmitError("");
    setExpenseSubmitting(false);
  };

  const resetTransferErrors = () => {
    setTransferFormErrors(transferFormErrorsInitial);
    setTransferSubmitError("");
    setTransferSubmitting(false);
  };

  const resetDistributionErrors = () => {
    setDistributionFormErrors(distributionFormErrorsInitial);
    setDistributionSubmitError("");
    setDistributionSubmitting(false);
  };

  const resetJournalSubmitState = () => {
    setJournalSubmitLoading(false);
    setJournalSubmitError("");
  };

  const resetJournalTemplateState = () => {
    setJournalTemplateId("");
    setJournalTemplateName("");
    setShowJournalTemplateNameInput(false);
    setJournalTemplateError("");
    setJournalTemplateSaving(false);
  };

  const openIncomeDialog = () => {
    setIncomeForm(incomeFormInitial);
    setShowIncome(true);
    resetIncomeErrors();
  };

  const closeIncomeDialog = () => {
    setShowIncome(false);
    resetIncomeErrors();
  };

  const openExpenseDialog = () => {
    setExpenseForm(expenseFormInitial);
    setShowExpense(true);
    resetExpenseErrors();
  };

  const openDistributionDialog = () => {
    setDistributionForm(distributionFormInitial);
    setShowDistribution(true);
    resetDistributionErrors();
  };

  const closeDistributionDialog = () => {
    setShowDistribution(false);
    resetDistributionErrors();
  };

  const closeExpenseDialog = () => {
    setShowExpense(false);
    resetExpenseErrors();
  };

  const openTransferDialog = () => {
    setTransferForm(transferFormInitial);
    setShowTransfer(true);
    resetTransferErrors();
  };

  const closeTransferDialog = () => {
    setShowTransfer(false);
    resetTransferErrors();
  };

  const openJournalDialog = () => {
    setShowJournal(true);
    resetJournalSubmitState();
    resetJournalTemplateState();
    loadJournalTemplates();
    setJournalForm(journalFormInitial);
  };

  const closeJournalDialog = () => {
    setShowJournal(false);
    setJournalSubmitLoading(false);
    setJournalSubmitError("");
    resetJournalTemplateState();
    setJournalTemplateId("");
  };

  const journalActions = async (id, action) => {
    setJournalBusy((prev) => ({ ...prev, [id]: true }));
    try {
      if (action === "post") await postJournalEntry(id);
      if (action === "reverse") await reverseJournalEntry(id);
      if (action === "void") await voidJournalEntry(id);
      await loadTransactions();
      await loadDashboardData();
    } catch {
      setError(`Unable to ${action} journal entry.`);
    } finally {
      setJournalBusy((prev) => ({ ...prev, [id]: false }));
    }
  };

  const promptJournalAction = (id, action) => {
    if (action === "post") {
      journalActions(id, action);
      return;
    }
    setShowJournalActionConfirm({ id, action });
  };

  const closeJournalActionConfirm = () => {
    setShowJournalActionConfirm(null);
  };

  const runJournalActionConfirm = async () => {
    if (!showJournalActionConfirm) return;
    try {
      await journalActions(showJournalActionConfirm.id, showJournalActionConfirm.action);
    } finally {
      closeJournalActionConfirm();
    }
  };

  const addJournalLine = () => setJournalForm((prev) => ({ ...prev, lines: [...prev.lines, journalLineInitial] }));
  const removeJournalLine = (index) =>
    setJournalForm((prev) => {
      const lines = [...prev.lines];
      if (lines.length > 1) lines.splice(index, 1);
      return { ...prev, lines };
    });
  const updateJournalLine = (index, field, value) =>
    setJournalForm((prev) => {
      const lines = [...prev.lines];
      lines[index] = { ...lines[index], [field]: value };
      if (field === "debit_amount") lines[index].credit_amount = "";
      if (field === "credit_amount") lines[index].debit_amount = "";
      return { ...prev, lines };
    });

  const journalTemplateAmount = (value) => {
    if (value === null || value === undefined || value === "") return "";
    const text = String(value).trim();
    if (!text) return "";
    if (text === "-") return "";
    const parsed = parseNumber(text);
    if (!Number.isFinite(parsed)) return "";
    return String(parsed);
  };

  const loadJournalTemplate = (templateId) => {
    const template = parseList(journalTemplates).find((item) => String(item.id) === String(templateId));
    setJournalTemplateId(String(templateId || ""));
    if (!template) {
      return;
    }

    const lines = parseList(template.lines_template)
      .filter(
        (line) =>
          String(line.account_id || line.account || "").trim() ||
          journalTemplateAmount(line.debit_amount) !== "" ||
          journalTemplateAmount(line.credit_amount) !== "" ||
          String(line.description || "").trim()
      )
      .map((line) => ({
        account_id: String(line.account_id || line.account || ""),
        debit_amount: journalTemplateAmount(line.debit_amount),
        credit_amount: journalTemplateAmount(line.credit_amount),
        description: line.description || "",
      }));

    setJournalForm((prev) => ({
      ...prev,
      lines: lines.length ? lines : [journalLineInitial, journalLineInitial],
    }));
  };

  const handleCreateJournalTemplate = async () => {
    const lines = journalForm.lines
      .filter((line) => line.account_id || line.debit_amount || line.credit_amount)
      .map((line) => ({
        account_id: String(line.account_id || "").trim() ? Number(line.account_id) : 0,
        debit_amount: parseNumber(line.debit_amount),
        credit_amount: parseNumber(line.credit_amount),
        description: line.description || "",
      }))
      .filter((line) => Number.isFinite(line.account_id) && line.account_id > 0);

    const templateName = journalTemplateName.trim();
    if (!templateName) {
      setJournalTemplateError("Template name is required.");
      return;
    }
    if (!lines.length) {
      setJournalTemplateError("Add at least one journal line to save a template.");
      return;
    }

    setJournalTemplateSaving(true);
    setJournalTemplateError("");
    try {
      await createJournalEntryTemplate({
        name: templateName,
        description: journalForm.memo || "",
        lines_template: lines,
      });
      setJournalTemplateName("");
      setShowJournalTemplateNameInput(false);
      setJournalTemplateError("");
      await loadJournalTemplates();
    } catch (err) {
      setJournalTemplateError(extractApiErrorMessage(err, "Unable to save journal template."));
    } finally {
      setJournalTemplateSaving(false);
    }
  };

  const openJournalTemplateNameInput = () => {
    setJournalTemplateName(journalForm.memo || "");
    setJournalTemplateError("");
    setShowJournalTemplateNameInput(true);
  };

  const closeJournalTemplateNameInput = () => {
    setJournalTemplateName("");
    setJournalTemplateError("");
    setShowJournalTemplateNameInput(false);
  };

  const maybeStartJournalTemplateName = () => {
    if (showJournalTemplateNameInput) {
      return;
    }
    openJournalTemplateNameInput();
  };

  const jeTotals = useMemo(() => {
    const totals = journalForm.lines.reduce(
      (acc, line) => {
        acc.debits += parseNumber(line.debit_amount);
        acc.credits += parseNumber(line.credit_amount);
        return acc;
      },
      { debits: 0, credits: 0 }
    );
    return totals;
  }, [journalForm.lines]);

  const jeBalanced = jeTotals.debits > 0 && jeTotals.credits > 0 && jeTotals.debits === jeTotals.credits;

  const handleCreateIncome = async () => {
    const amountValue = parseNumber(incomeForm.amount);
    const errors = {
      amount: "",
      revenue_account_id: "",
      deposit_to_account_id: "",
      date: "",
    };
    if (amountValue <= 0) errors.amount = "Amount must be greater than 0";
    if (!incomeForm.revenue_account_id) errors.revenue_account_id = "Required";
    if (!incomeForm.deposit_to_account_id) errors.deposit_to_account_id = "Required";
    if (!incomeForm.date) errors.date = "Required";
    if (errors.amount || errors.revenue_account_id || errors.deposit_to_account_id || errors.date) {
      setIncomeFormErrors(errors);
      return;
    }

    setIncomeSubmitting(true);
    setIncomeSubmitError("");
    try {
      await recordIncome({
      amount: parseNumber(incomeForm.amount),
      date: incomeForm.date,
      revenue_account_id: Number(incomeForm.revenue_account_id),
      property_id: incomeForm.property_id ? Number(incomeForm.property_id) : undefined,
      deposit_to_account_id: Number(incomeForm.deposit_to_account_id || 0),
      description: incomeForm.description,
    });
      setIncomeForm(incomeFormInitial);
      setShowIncome(false);
      await resetAndReload();
    } catch (err) {
      setIncomeSubmitError(extractApiErrorMessage(err, "Unable to save income entry."));
    } finally {
      setIncomeSubmitting(false);
    }
  };

  const handleCreateExpense = async () => {
    const amountValue = parseNumber(expenseForm.amount);
    const errors = {
      amount: "",
      expense_account_id: "",
      paid_from_account_id: "",
      date: "",
    };
    if (amountValue <= 0) errors.amount = "Amount must be greater than 0";
    if (!expenseForm.expense_account_id) errors.expense_account_id = "Required";
    if (!expenseForm.paid_from_account_id) errors.paid_from_account_id = "Required";
    if (!expenseForm.date) errors.date = "Required";
    if (errors.amount || errors.expense_account_id || errors.paid_from_account_id || errors.date) {
      setExpenseFormErrors(errors);
      return;
    }

    setExpenseSubmitting(true);
    setExpenseSubmitError("");
    try {
      await recordExpense({
      amount: parseNumber(expenseForm.amount),
      date: expenseForm.date,
      expense_account_id: Number(expenseForm.expense_account_id),
      paid_from_account_id: Number(expenseForm.paid_from_account_id || 0),
      property_id: expenseForm.property_id ? Number(expenseForm.property_id) : undefined,
      vendor: expenseForm.vendor,
      description: expenseForm.description,
    });
      setExpenseForm(expenseFormInitial);
      setShowExpense(false);
      await resetAndReload();
    } catch (err) {
      setExpenseSubmitError(extractApiErrorMessage(err, "Unable to save expense entry."));
    } finally {
      setExpenseSubmitting(false);
    }
  };

  const handleCreateTransfer = async () => {
    const amountValue = parseNumber(transferForm.amount);
    const errors = {
      amount: "",
      from_account_id: "",
      to_account_id: "",
      date: "",
    };
    if (amountValue <= 0) errors.amount = "Amount must be greater than 0";
    if (!transferForm.from_account_id) errors.from_account_id = "Required";
    if (!transferForm.to_account_id) errors.to_account_id = "Required";
    if (!transferForm.date) errors.date = "Required";
    if (errors.amount || errors.from_account_id || errors.to_account_id || errors.date) {
      setTransferFormErrors(errors);
      return;
    }

    setTransferSubmitting(true);
    setTransferSubmitError("");
    try {
      await recordTransfer({
      amount: parseNumber(transferForm.amount),
      date: transferForm.date,
      from_account_id: Number(transferForm.from_account_id),
      to_account_id: Number(transferForm.to_account_id),
      property_id: transferForm.property_id ? Number(transferForm.property_id) : undefined,
      description: transferForm.description,
    });
      setTransferForm(transferFormInitial);
      setShowTransfer(false);
      await resetAndReload();
    } catch (err) {
      setTransferSubmitError(extractApiErrorMessage(err, "Unable to save transfer."));
    } finally {
      setTransferSubmitting(false);
    }
  };

  const handleCreateDistribution = async () => {
    const amountValue = parseNumber(distributionForm.amount);
    const errors = {
      amount: "",
      date: "",
    };
    if (amountValue <= 0) errors.amount = "Amount must be greater than 0";
    if (!distributionForm.date) errors.date = "Required";

    if (errors.amount || errors.date) {
      setDistributionFormErrors(errors);
      return;
    }

    setDistributionSubmitting(true);
    setDistributionSubmitError("");
    try {
      await recordDistribution({
        amount: amountValue,
        date: distributionForm.date,
        property_id: distributionForm.property_id ? Number(distributionForm.property_id) : undefined,
        description: distributionForm.description,
      });
      setDistributionForm(distributionFormInitial);
      setShowDistribution(false);
      await resetAndReload();
    } catch (err) {
      setDistributionSubmitError(extractApiErrorMessage(err, "Unable to save distribution."));
    } finally {
      setDistributionSubmitting(false);
    }
  };

  const handleCreateManualJE = async () => {
    const lines = journalForm.lines
      .filter((l) => l.account_id)
      .map((line) => ({
        account_id: Number(line.account_id),
        debit_amount: parseNumber(line.debit_amount),
        credit_amount: parseNumber(line.credit_amount),
        description: line.description || "",
      }));
    setJournalSubmitLoading(true);
    setJournalSubmitError("");
    try {
      await createJournalEntry({ memo: journalForm.memo, entry_date: journalForm.entry_date, source_type: journalForm.source_type, lines });
      setJournalForm(journalFormInitial);
      setShowJournal(false);
      await resetAndReload();
    } catch (err) {
      setJournalSubmitError(extractApiErrorMessage(err, "Unable to save journal entry."));
    } finally {
      setJournalSubmitLoading(false);
    }
  };

  const resetImportFlow = () => {
    setImportUploadFile(null);
    setImportStep(0);
    setImportDetectedHeaders([]);
    setActiveImport(null);
    setImportRows([]);
    setImportMapping({
      date_column: "",
      description_column: "",
      amount_column: "",
      reference_column: "",
    });
    setImportSummary({ created: 0, skipped: 0, duplicates: 0, auto_classified: 0, auto_classified_ids: [] });
    setImportSelectedRows([]);
    setImportBulkCategory("");
    setImportBookingSummary(null);
  };

  const startImportDialog = () => {
    resetImportFlow();
    setShowImportDialog(true);
  };

  const closeImportDialog = () => {
    setShowImportDialog(false);
    setImportLoading(false);
    setImportError("");
  };

  const setDefaultImportMapping = (headers = []) => {
    const mapping = detectImportMapping(headers);
    setImportMapping(mapping);
  };

  const loadCurrentImportRows = async (importRecord) => {
    const target = importRecord || activeImport;
    if (!target?.id) return [];
    const response = await getTransactionImport(target.id);
    const rows = parseList(response.data?.transactions || response.data);
    setImportRows(rows);
    if (response.data?.import) {
      setActiveImport(response.data.import);
    }
    return rows;
  };

  const openRuleManager = async () => {
    setRuleError("");
    setShowRuleManager(true);
    setRuleManagementLoading(true);
    try {
      await loadClassificationRules();
    } catch {
      setRuleError("Unable to load classification rules.");
    } finally {
      setRuleManagementLoading(false);
    }
  };

  const closeRuleManager = () => {
    setShowRuleManager(false);
  };

  const resetRuleForm = () => {
    setEditingRuleId("");
    setRuleForm(classificationRuleInitial);
    setRuleError("");
  };

  const openRuleFormForCreate = (prefill = {}) => {
    setRuleError("");
    setShowRuleForm(true);
    setEditingRuleId("");
    setRuleForm({
      ...classificationRuleInitial,
      ...prefill,
      property_link: prefill.property_link || "",
      category: prefill.category || "",
      priority: prefill.priority ?? 0,
      is_active: prefill.is_active ?? true,
    });
  };

  const openRuleFormForEdit = (rule) => {
    if (!rule) return;
    setRuleError("");
    setEditingRuleId(String(rule.id));
    setRuleForm({
      match_field: rule.match_field || "description",
      match_type: rule.match_type || "contains",
      match_value: rule.match_value || "",
      category: String(rule.category?.id || rule.category || ""),
      property_link: String(rule.property_link?.id || rule.property_link || ""),
      priority: rule.priority ?? 0,
      is_active: rule.is_active !== false,
    });
    setShowRuleForm(true);
  };

  const closeRuleForm = () => {
    setShowRuleForm(false);
    resetRuleForm();
  };

  const createRuleFromRow = (row) => {
    openRuleFormForCreate({
      match_field: "description",
      match_type: "contains",
      match_value: String(row?.description || "").trim(),
      category: String(row?.category || ""),
      property_link: String(row?.property_link || ""),
      priority: 0,
    });
  };

  const saveRule = async () => {
    setRuleLoading(true);
    setRuleError("");
    try {
      const payload = {
        match_field: ruleForm.match_field,
        match_type: ruleForm.match_type,
        match_value: (ruleForm.match_value || "").trim(),
        category: ruleForm.category || null,
        property_link: ruleForm.property_link || null,
        priority: Number(ruleForm.priority || 0),
        is_active: Boolean(ruleForm.is_active),
      };
      if (!payload.match_value) {
        setRuleError("Match value is required.");
        setRuleLoading(false);
        return;
      }
      if (!payload.category) {
        setRuleError("Category is required.");
        setRuleLoading(false);
        return;
      }

      if (editingRuleId) {
        await updateClassificationRule(editingRuleId, payload);
      } else {
        await createClassificationRule(payload);
      }
      await loadClassificationRules();
      setShowRuleForm(false);
      resetRuleForm();
    } catch {
      setRuleError("Unable to save rule.");
    } finally {
      setRuleLoading(false);
    }
  };

  const removeRule = async (id) => {
    setRuleManagementLoading(true);
    setRuleError("");
    try {
      await deleteClassificationRule(id);
      await loadClassificationRules();
    } catch {
      setRuleError("Unable to delete rule.");
    } finally {
      setRuleManagementLoading(false);
    }
  };

  const handleUploadImport = async () => {
    if (!importUploadFile) return;
    setImportLoading(true);
    setImportError("");
    try {
      const formData = new FormData();
      formData.append("file", importUploadFile);
      const response = await createTransactionImport(formData);
      const createdImport = response.data?.import || response.data;
      const headers = parseList(response.data?.detected_headers || createdImport?.column_mapping?.headers || []);
      setActiveImport(createdImport);
      setImportDetectedHeaders(headers);
      setDefaultImportMapping(headers);
      setImportSummary({ created: 0, skipped: 0, duplicates: 0, auto_classified: 0, auto_classified_ids: [] });
      setImportRows([]);
      setImportSelectedRows([]);
      setImportStep(1);
    } catch {
      setImportError("Unable to upload CSV.");
      setError("Unable to upload CSV.");
    } finally {
      setImportLoading(false);
    }
  };

  const handleConfirmImportMapping = async () => {
    if (!activeImport?.id) return;
    if (!importMapping.date_column || !importMapping.description_column || !importMapping.amount_column) {
      setImportError("Please map date, description, and amount columns.");
      return;
    }
    setImportLoading(true);
    setImportError("");
    try {
      const response = await confirmImportMapping(activeImport.id, {
        date_column: importMapping.date_column,
        description_column: importMapping.description_column,
        amount_column: importMapping.amount_column,
        reference_column: importMapping.reference_column || "",
      });
      if (response.data?.import) {
        setActiveImport(response.data.import);
      }
      const rows = await loadCurrentImportRows(response.data?.import || activeImport);
      setImportRows(rows);
      const parsedCount = parseNumber(
        response.data?.parsed !== undefined ? response.data.parsed : response.data?.created
      );
      setImportSummary({
        created: parsedCount,
        skipped: parseNumber(response.data?.skipped),
        duplicates: parseNumber(response.data?.duplicates),
        auto_classified: parseNumber(response.data?.auto_classified),
        auto_classified_ids: parseList(response.data?.auto_classified_ids).map((id) => String(id)),
      });
      setImportStep(2);
    } catch {
      setImportError("Unable to map columns.");
      setError("Unable to map columns.");
    } finally {
      setImportLoading(false);
    }
  };

  const updateImportRow = async (rowId, payload) => {
    const response = await updateImportedTransaction(rowId, payload);
    const updated = response.data || {};
    setImportRows((previous) => previous.map((row) => (row.id === rowId ? { ...row, ...updated } : row)));
    return response.data || {};
  };

  const setImportRowCategory = async (rowId, categoryId) => {
    await updateImportRow(rowId, { category: categoryId || null });
  };

  const setImportRowProperty = async (rowId, propertyId) => {
    await updateImportRow(rowId, { property_link: propertyId || null });
  };

  const setImportRowStatus = async (rowId, status) => {
    await updateImportRow(rowId, { status });
    await loadCurrentImportRows();
  };

  const toggleImportRowSelection = (rowId) => {
    const nextId = String(rowId);
    setImportSelectedRows((prev) =>
      prev.includes(nextId) ? prev.filter((value) => value !== nextId) : [...prev, nextId]
    );
  };

  const toggleAllImportRows = () => {
    const selectable = parseList(importRows).map((row) => String(row.id));
    const allSelected = selectable.length > 0 && selectable.every((id) => importSelectedRows.includes(id));
    if (allSelected) {
      setImportSelectedRows([]);
      return;
    }
    setImportSelectedRows(selectable);
  };

  const handleBulkApprove = async () => {
    if (!activeImport?.id || importSelectedRows.length === 0) return;
    setImportLoading(true);
    setImportError("");
    try {
      await bulkApproveTransactions({
        ids: importSelectedRows,
        category: importBulkCategory || undefined,
      });
      await loadCurrentImportRows();
      setImportSelectedRows([]);
    } catch {
      setImportError("Unable to bulk approve rows.");
      setError("Unable to bulk approve rows.");
    } finally {
      setImportLoading(false);
    }
  };

  const handleBookImport = async () => {
    if (!activeImport?.id) return;
    setImportLoading(true);
    setImportError("");
    try {
      const response = await bookImport(activeImport.id);
      setImportBookingSummary(response.data || null);
      await loadCurrentImportRows();
      await loadTransactions();
      await loadDashboardData();
    } catch {
      setImportError("Unable to book import.");
      setError("Unable to book import.");
    } finally {
      setImportLoading(false);
    }
  };

  const closeCoaMenu = () => {
    setCoaMenuAnchor(null);
    setCoaMenuAccount(null);
  };

  const openCoaMenu = (event, account) => {
    event.stopPropagation();
    setCoaMenuAnchor(event.currentTarget);
    setCoaMenuAccount(account);
  };

  const openAccountDialog = (account = null) => {
    setAccountSaveError("");
    setAccountSaveLoading(false);
    if (account) {
      setEditingAccountId(String(account.id));
      setAddAccountForm({
        account_code: account.account_code || "",
        name: account.name || "",
        account_type: account.account_type || "expense",
        normal_balance: account.normal_balance || "debit",
        parent_account: account.parent || account.parent_account || "",
        is_header: !!account.is_header,
        description: account.description || "",
      });
    } else {
      setEditingAccountId("");
      setAddAccountForm(addAccountInitial);
    }
    setShowAccount(true);
  };

  const saveAccount = async () => {
    setAccountSaveLoading(true);
    setAccountSaveError("");
    const payload = {
      account_code: addAccountForm.account_code,
      name: addAccountForm.name,
      account_type: addAccountForm.account_type,
      normal_balance: addAccountForm.normal_balance,
      parent_account: addAccountForm.parent_account || null,
      category_type: addAccountForm.account_type === "revenue" ? "income" : "expense",
      is_header: addAccountForm.is_header,
      description: addAccountForm.description || "",
    };
    try {
      if (editingAccountId) {
        await updateAccountingCategory(editingAccountId, payload);
      } else {
        await createAccountingCategory({
          ...payload,
          is_active: true,
        });
      }
      closeAccountDialog();
      await loadAccounts();
    } catch (err) {
      setAccountSaveError(extractApiErrorMessage(err, "Unable to save account."));
    } finally {
      setAccountSaveLoading(false);
    }
  };

  const closeAccountDialog = () => {
    setShowAccount(false);
    setAddAccountForm(addAccountInitial);
    setEditingAccountId("");
    setAccountSaveError("");
    setAccountSaveLoading(false);
  };

  const startEditAccount = (account) => {
    openAccountDialog(account);
  };

  const toggleAccountActive = async (account) => {
    if (!account) return;
    await updateAccountingCategory(account.id, { is_active: account.is_active === false });
    await loadAccounts();
  };

  const deleteSelectedAccount = async () => {
    if (!coaMenuAccount) return;
    await deleteAccountingCategory(coaMenuAccount.id);
    closeCoaMenu();
    await loadAccounts();
  };

  const toFiniteNumberOrNull = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const sumCategoryTotals = (rows) => {
    return Array.isArray(rows)
      ? rows.reduce((sum, item) => sum + parseNumber(item?.total ?? item?.amount ?? 0), 0)
      : null;
  };
  const summaryIncome =
    toFiniteNumberOrNull(dashboardPnL?.kpi_income) ??
    toFiniteNumberOrNull(dashboardPnL?.total_income_current_month) ??
    toFiniteNumberOrNull(dashboardPnL?.total_income) ??
    sumCategoryTotals(dashboardPnL?.income) ??
    parseNumber(dashboardPnL?.income_current_month) ??
    parseNumber(dashboardPnL?.income) ??
    parseNumber(dashboardPnL?.total_income);
  const summaryExpense =
    toFiniteNumberOrNull(dashboardPnL?.kpi_expenses) ??
    toFiniteNumberOrNull(dashboardPnL?.total_expenses_current_month) ??
    toFiniteNumberOrNull(dashboardPnL?.total_expenses) ??
    sumCategoryTotals(dashboardPnL?.expenses) ??
    parseNumber(dashboardPnL?.expense_current_month) ??
    parseNumber(dashboardPnL?.expense) ??
    parseNumber(dashboardPnL?.total_expenses);
  const summaryNet = toFiniteNumberOrNull(dashboardPnL?.kpi_noi) ?? (summaryIncome - summaryExpense);
  const summaryCollectionRate = (() => {
    const summary = rentRoll?.summary || dashboardPnL?.summary || {};
    const collected = parseNumber(
      dashboardPnL?.paid_this_month ||
        summary.total_collected_rent ||
        summary.collected_rent ||
        summary.total_collected
    );
    const expected = parseNumber(
      dashboardPnL?.expected_monthly_rent ||
        summary.expected_monthly_rent ||
        summary.total_expected_rent
    );
    const explicit = parseNumber(dashboardPnL?.rent_collection_rate || summary.rent_collection_rate);
    if (explicit) return explicit;
    if (!expected) return 0;
    return (collected / expected) * 100;
  })();
  const kpiPeriodStart = dashboardPnL?.kpi_period_start;
  const kpiPeriodEnd = dashboardPnL?.kpi_period_end;
  const kpiPeriodLabel =
    kpiPeriodStart && kpiPeriodEnd
      ? `${formatDisplayDate(kpiPeriodStart)} - ${formatDisplayDate(kpiPeriodEnd)}`
      : "Current month";
  const kpiSubtitle = dashboardPnL?.kpi_is_fallback
    ? `${kpiPeriodLabel} (latest activity)`
    : kpiPeriodLabel;
  const generateChargesPayload = generateChargesResult || generateChargesPreview;
  const generateChargeRows = parseList(generateChargesPayload?.charges);
  const generateLateFeeRows = parseList(generateChargesPayload?.late_fees);
  const lateFeesPayload = lateFeesResult || lateFeesPreview;
  const lateFeeRows = Array.isArray(lateFeesPayload?.details) ? lateFeesPayload.details : [];

  const cashflowByMonth = useMemo(() => {
    const rows = {};
    parseList(dashboardCashflow).forEach((row) => {
      const key = monthKey(row.month || row.period || row.date);
      if (!key) return;
      const target = rows[key] || { income: 0, expenses: 0 };
      target.income += parseNumber(row.income || row.total_income || row.revenue || row.total_revenue);
      target.expenses += parseNumber(row.expenses || row.total_expenses || row.expense || row.total_expense);
      rows[key] = target;
    });
    return rows;
  }, [dashboardCashflow]);

  const dashboardCashflowSeries = useMemo(() => {
    const now = new Date();
    const rows = [];
    let hasData = parseList(dashboardCashflow).length > 0;
    for (let i = 5; i >= 0; i--) {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, "0")}`;
      const entry = cashflowByMonth[key] || {};
      const income = parseNumber(entry.income);
      const expenses = parseNumber(entry.expenses);
      if (income || expenses) hasData = true;
      rows.push({
        key,
        month: monthAbbrev(monthDate),
        income,
        expenses,
        netIncome: income - expenses,
      });
    }
    return { rows, hasData };
  }, [cashflowByMonth, dashboardCashflow]);

  const dashboardTransactionRows = parseList(dashboardPnL?.recent_transactions);
  const dashboardHasTransactionPayload = Array.isArray(dashboardPnL?.recent_transactions);
  const recentDashboardTransactions = useMemo(
    () =>
      (dashboardHasTransactionPayload ? dashboardTransactionRows : parseList(journalEntries))
        .map((entry) => ({
          id: entry.id || `${entry.entry_date || entry.date || ""}-${entry.amount || entry.total_debits || 0}`,
          date: formatTransactionDate(entry.entry_date || entry.date || entry.transaction_date),
          memo: entry.memo || entry.description || entry.reference || "-",
          amount: parseNumber(
            entry.total_debits ||
              entry.total_credits ||
              entry.amount ||
              parseNumber(entry.debits) -
                parseNumber(entry.credits)
          ),
          status: String(entry.status || "draft").toLowerCase(),
          sortValue: new Date(entry.entry_date || entry.date || entry.transaction_date || 0).getTime(),
        }))
        .sort((a, b) => b.sortValue - a.sortValue)
        .slice(0, 10),
    [dashboardHasTransactionPayload, dashboardTransactionRows, journalEntries]
  );
  const dashboardHasTransactions = recentDashboardTransactions.length > 0;
  const topAccountBalances = useMemo(
    () =>
      (parseList(dashboardPnL?.account_balances).length ? parseList(dashboardPnL.account_balances) : parseList(accountBalances))
        .map((line) => {
          const account = accountById[String(line.account_id || line.account?.id)] || {};
          if (account.is_header || line.is_header) return null;
          const balance = parseNumber(line.net_balance ?? line.balance ?? parseNumber(line.total_debits) - parseNumber(line.total_credits));
          const code = line.account_code || account.account_code || "";
          const name = line.account_name || account.name || line.account?.name || line.name || "-";
          if (name === "-") return null;
          return {
            id: String(line.account_id || line.account?.id || line.id || name),
            code,
            name,
            type: account.account_type || line.account_type || line.type || "expense",
            balance,
          };
        })
        .filter(Boolean)
        .filter((row) => row.balance !== 0)
        .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
        .slice(0, 10),
    [accountBalances, accountById, dashboardPnL?.account_balances]
  );

  const pnlRevenueRows = parseList(
    reportData.pnl?.income || reportData.pnl?.revenue_accounts || reportData.pnl?.revenue
  );
  const pnlExpenseRows = parseList(
    reportData.pnl?.expenses || reportData.pnl?.expense_accounts || reportData.pnl?.expense
  );
  const pnlStatement = reportData.pnl?.statement && typeof reportData.pnl.statement === "object"
    ? reportData.pnl.statement
    : null;
  const pnlStatementSections = useMemo(() => {
    const rawSections = Array.isArray(pnlStatement?.sections) ? pnlStatement.sections : [];
    if (!rawSections.length) return [];
    const normalizeSection = (section) => {
      const sectionKey = String(section?.section || "").trim();
      const sectionLabel = section?.label || PNL_SECTION_LABELS[sectionKey] || "Section";
      const rows = parseList(section?.rows).map((row) => {
        const amountSigned = parseNumber(row.amount_signed ?? row.total ?? row.amount ?? 0);
        const amountDisplay = parseNumber(row.amount_display ?? Math.abs(amountSigned));
        return {
          id: row.account_id || row.id || `${row.account_code || ""}-${row.account_name || row.name || "row"}`,
          accountId: row.account_id || row.id || null,
          accountCode: row.account_code || "",
          accountName: row.account_name || row.category || row.name || "Line Item",
          amountSigned,
          amountDisplay,
          includeInNoi: Boolean(row.include_in_noi),
        };
      });
      const subtotalSigned = parseNumber(section?.subtotal_signed ?? rows.reduce((sum, row) => sum + row.amountSigned, 0));
      const subtotalDisplay = parseNumber(section?.subtotal_display ?? Math.abs(subtotalSigned));
      return {
        section: sectionKey,
        label: sectionLabel,
        rows,
        subtotalSigned,
        subtotalDisplay,
      };
    };

    const bySection = {};
    rawSections.forEach((section) => {
      const normalized = normalizeSection(section);
      if (!normalized.section) return;
      bySection[normalized.section] = normalized;
    });

    const ordered = [];
    PNL_SECTION_ORDER.forEach((sectionKey) => {
      if (bySection[sectionKey]) ordered.push(bySection[sectionKey]);
    });
    rawSections.forEach((section) => {
      const sectionKey = String(section?.section || "").trim();
      if (!sectionKey || PNL_SECTION_ORDER.includes(sectionKey)) return;
      ordered.push(normalizeSection(section));
    });
    return ordered;
  }, [pnlStatement]);
  const pnlStatementTotals = pnlStatement?.totals || {};
  const pnlHasStructuredRows = pnlStatementSections.some((section) => section.rows.length > 0);
  const pnlRenderSections = useMemo(() => {
    if (pnlHasStructuredRows) return pnlStatementSections;
    const revenueRows = pnlRevenueRows.map((row) => {
      const amountSigned = parseNumber(row.total ?? row.amount ?? 0);
      return {
        id: row.account_id || row.id || row.category || row.account_name || row.name || "income-row",
        accountCode: row.account_code || "",
        accountName: row.category || row.account_name || row.name || "Income",
        amountSigned,
        amountDisplay: Math.abs(amountSigned),
      };
    });
    const expenseRows = pnlExpenseRows.map((row) => {
      const amountSigned = parseNumber(row.total ?? row.amount ?? 0);
      return {
        id: row.account_id || row.id || row.category || row.account_name || row.name || "expense-row",
        accountCode: row.account_code || "",
        accountName: row.category || row.account_name || row.name || "Expense",
        amountSigned,
        amountDisplay: Math.abs(amountSigned),
      };
    });
    return [
      {
        section: "revenue",
        label: PNL_SECTION_LABELS.revenue,
        rows: revenueRows,
        subtotalSigned: revenueRows.reduce((sum, row) => sum + row.amountSigned, 0),
        subtotalDisplay: revenueRows.reduce((sum, row) => sum + row.amountDisplay, 0),
      },
      {
        section: "operating_expense",
        label: PNL_SECTION_LABELS.operating_expense,
        rows: expenseRows,
        subtotalSigned: expenseRows.reduce((sum, row) => sum + row.amountSigned, 0),
        subtotalDisplay: expenseRows.reduce((sum, row) => sum + row.amountDisplay, 0),
      },
    ];
  }, [pnlExpenseRows, pnlHasStructuredRows, pnlRevenueRows, pnlStatementSections]);
  const pnlNetIncomeTotal = parseNumber(
    pnlStatementTotals.net_income ?? reportData.pnl?.net_income ?? reportData.pnl?.noi
  );
  const pnlNoiTotal = parseNumber(
    pnlStatementTotals.noi ?? reportData.pnl?.noi ?? reportData.pnl?.net_income
  );
  const comparisonSource = reportData.pnlComparative || {};
  const buildComparativeRows = (sources, defaultLabel = "Line Item") => {
    const rows = resolveRows(...sources);
    return rows.map((row) => {
      const current = resolveNumber(row, [
        "current",
        "current_amount",
        "current_total",
        "current_value",
        "current_amounts",
        "currentPeriod",
        "current_period",
        "currentValue",
      ]);
      const compare = resolveNumber(row, [
        "compare",
        "compare_amount",
        "compare_total",
        "compare_value",
        "compare_amounts",
        "comparePeriod",
        "compare_period",
        "compareValue",
      ]);
      const change = current - compare;
      const comparePercent = compare === 0 ? 0 : (change / Math.abs(compare)) * 100;
      return {
        label: row.category || row.account_name || row.name || row.account || defaultLabel,
        current,
        compare,
        change,
        changePercent: comparePercent,
      };
    });
  };
  const comparisonTotals = comparisonSource.totals || comparisonSource.summary || {};
  const comparativeIncomeRows = buildComparativeRows(
    [
      comparisonSource?.income,
      comparisonSource?.current?.income,
      comparisonSource?.current_period?.income,
      comparisonSource?.currentPeriod?.income,
      comparisonSource?.data?.income,
      comparisonSource?.rows?.income,
    ],
    "Income"
  );
  const comparativeExpenseRows = buildComparativeRows(
    [
      comparisonSource?.expenses,
      comparisonSource?.current?.expenses,
      comparisonSource?.current_period?.expenses,
      comparisonSource?.currentPeriod?.expenses,
      comparisonSource?.data?.expenses,
      comparisonSource?.rows?.expenses,
    ],
    "Expense"
  );
  const comparativeCurrentIncomeTotal = resolveNumber(comparisonTotals, [
    "current_income",
    "current_income_total",
    "income_current",
    "currentTotalIncome",
    "currentPeriodIncome",
  ]) || comparativeIncomeRows.reduce((sum, row) => sum + row.current, 0);
  const comparativeCompareIncomeTotal = resolveNumber(comparisonTotals, [
    "compare_income",
    "compare_income_total",
    "income_compare",
    "compareTotalIncome",
    "comparePeriodIncome",
  ]) || comparativeIncomeRows.reduce((sum, row) => sum + row.compare, 0);
  const comparativeCurrentExpenseTotal = resolveNumber(comparisonTotals, [
    "current_expense",
    "current_expense_total",
    "expense_current",
    "currentTotalExpense",
    "currentPeriodExpense",
  ]) || comparativeExpenseRows.reduce((sum, row) => sum + row.current, 0);
  const comparativeCompareExpenseTotal = resolveNumber(comparisonTotals, [
    "compare_expense",
    "compare_expense_total",
    "expense_compare",
    "compareTotalExpense",
    "comparePeriodExpense",
  ]) || comparativeExpenseRows.reduce((sum, row) => sum + row.compare, 0);
  const comparativeCurrentNet = resolveNumber(comparisonTotals, ["current_net_income", "current_net", "net_income_current", "netIncomeCurrent"]) ||
    (comparativeCurrentIncomeTotal - comparativeCurrentExpenseTotal);
  const comparativeCompareNet = resolveNumber(comparisonTotals, ["compare_net_income", "compare_net", "net_income_compare", "netIncomeCompare"]) ||
    (comparativeCompareIncomeTotal - comparativeCompareExpenseTotal);
  const comparativeNetChange = comparativeCurrentNet - comparativeCompareNet;
  const comparativeNetPercent = comparativeCompareNet === 0 ? 0 : (comparativeNetChange / Math.abs(comparativeCompareNet)) * 100;
  const comparativeSummaryRow = {
    label: "Net Income",
    current: comparativeCurrentNet,
    compare: comparativeCompareNet,
    change: comparativeNetChange,
    changePercent: comparativeNetPercent,
  };

  const rawVendor1099Rows = resolveRows(
    reportData.vendor1099?.vendors,
    reportData.vendor1099?.rows,
    reportData.vendor1099?.data,
    reportData.vendor1099
  );
  const vendor1099Rows = rawVendor1099Rows
    .map((row) => {
      const vendorName = row.vendor_name || row.vendor || row.name || row.vendor_name || (row.vendor && row.vendor.name) || "-";
      const totalPaid = parseNumber(row.total_paid || row.total_amount || row.amount || 0);
      const paymentCount = parseNumber(row.payment_count || row.count || row.total_payments || 0);
      const requires1099 = toBooleanFlag(
        row.requires_1099 ??
          row.requires1099 ??
          row.needs_1099 ??
          row.needs1099 ??
          row.requires_1099_vendor ??
          row.requires1099_vendor ??
          false
      );
      return {
        id: row.id || row.vendor_id || row.vendor?.id || vendorName,
        vendor: vendorName,
        totalPaid,
        paymentCount,
        requires1099,
      };
    })
    .filter((row) => row.totalPaid > 0);
  const vendor1099Count = vendor1099Rows.filter((row) => row.requires1099).length;
  const vendor1099Amount = vendor1099Rows.filter((row) => row.requires1099).reduce((sum, row) => sum + row.totalPaid, 0);

  const rawBudgetRows = resolveRows(
    reportData.budgetActual?.accounts,
    reportData.budgetActual?.rows,
    reportData.budgetActual?.data,
    reportData.budgetActual?.items,
    reportData.budgetActual
  );
  const budgetActualRows = rawBudgetRows.map((row) => {
    const budget = resolveNumber(row, ["budget", "budget_amount", "budget_total", "allocated", "planned", "planned_amount", "budgeted"]);
    const actual = resolveNumber(row, ["actual", "actual_amount", "actual_total", "spent", "spent_amount"]);
    const variance = actual - budget;
    const variancePercent = budget === 0 ? 0 : (variance / Math.abs(budget)) * 100;
    const progress = budget === 0 ? 0 : Math.min(Math.abs((actual / budget) * 100), 100);
    return {
      id: row.id || row.account_id || row.account?.id,
      account: row.account_name || row.account?.name || row.account || row.name || row.accountName || "Account",
      budget,
      actual,
      variance,
      variancePercent,
      progress,
    };
  });
  const budgetActualTotals = budgetActualRows.reduce(
    (acc, row) => ({
      budget: acc.budget + row.budget,
      actual: acc.actual + row.actual,
      variance: acc.variance + row.variance,
    }),
    { budget: 0, actual: 0, variance: 0 }
  );
  const budgetActualTotalsPercent = budgetActualTotals.budget === 0 ? 0 : (budgetActualTotals.variance / Math.abs(budgetActualTotals.budget)) * 100;
  const balanceAssetRows = parseList(reportData.balance?.assets);
  const balanceLiabilityRows = parseList(reportData.balance?.liabilities);
  const balanceEquityRows = parseList(reportData.balance?.equity);
  const cashflowRows = parseList(reportData.cashflow);
  const trialRows = parseList(reportData.trial?.rows || reportData.trial);
  const glRows = parseList(reportData.gl?.rows || reportData.gl?.accounts);
  const rentRows = parseList(reportData.rent?.rows || reportData.rent?.data);
  const taxRows = parseList(
    reportData.tax?.expenses_by_category ||
      reportData.tax?.by_tax_category ||
      reportData.tax?.rows ||
      reportData.tax
  );
  const ownerRows = parseList(reportData.owner);
  const reportHasData = {
    pnl: !!reportData.pnl && (pnlHasStructuredRows || pnlRevenueRows.length > 0 || pnlExpenseRows.length > 0),
    pnlComparative: comparativeIncomeRows.length > 0 || comparativeExpenseRows.length > 0 || !!reportData.pnlComparative,
    vendor1099: vendor1099Rows.length > 0,
    budgetActual: budgetActualRows.length > 0,
    balance: !!reportData.balance && (balanceAssetRows.length > 0 || balanceLiabilityRows.length > 0 || balanceEquityRows.length > 0),
    cashflow: cashflowRows.length > 0,
    trial: !!reportData.trial && trialRows.length > 0,
    gl: glRows.length > 0,
    rent: rentRows.length > 0,
    tax: taxRows.length > 0,
    owner: ownerRows.length > 0,
  };

  const reportEmptyState = () => (
    (() => {
      const scopedPropertyName = accountingScopePropertyId
        ? propertyById[String(accountingScopePropertyId)] || `Property ${accountingScopePropertyId}`
        : "All Properties";
      const defaultDescription = `No posted data matches current filters. ${formatReportFilterSummary(activeReport, reportFilters)} · Scope ${scopedPropertyName}`;
      if (activeReport !== "pnl") {
        return (
          <EmptyState
            icon={<Assessment />}
            title="No data for this period"
            description={defaultDescription}
            actionLabel="Reset Filters"
            onAction={() => {
              const reset = defaultReportFilters[activeReport];
              if (!reset) return;
              const resetWithScope = withScopedPropertyFilter(reset, accountingScopePropertyId);
              setReportFilters((prev) => ({ ...prev, [activeReport]: { ...resetWithScope } }));
            }}
            secondaryActionLabel="Refresh"
            onSecondaryAction={() => loadReports(activeReport)}
            minHeight={220}
          />
        );
      }

      const pnlMeta = reportData.pnl?.meta || {};
      const hasLatestActivityRange = Boolean(
        pnlMeta.latest_activity_start && pnlMeta.latest_activity_end
      );
      const latestActivityDescription = hasLatestActivityRange
        ? `Latest activity: ${formatDisplayDate(pnlMeta.latest_activity_start)} - ${formatDisplayDate(pnlMeta.latest_activity_end)}`
        : "No posted accrual activity found for this scope.";

      return (
        <EmptyState
          icon={<Assessment />}
          title="No data for this period"
          description={`${defaultDescription}. ${latestActivityDescription}`}
          actionLabel={hasLatestActivityRange ? "Use latest activity month" : "Reset Filters"}
          onAction={() => {
            if (hasLatestActivityRange) {
              const nextPnlFilters = withScopedPropertyFilter(
                {
                  ...reportFilters.pnl,
                  date_from: pnlMeta.latest_activity_start,
                  date_to: pnlMeta.latest_activity_end,
                },
                accountingScopePropertyId
              );
              setReportFilters((prev) => ({ ...prev, pnl: nextPnlFilters }));
              loadReports("pnl", { pnl: nextPnlFilters }, accountingScopePropertyId);
              return;
            }
            const reset = withScopedPropertyFilter(defaultReportFilters.pnl, accountingScopePropertyId);
            setReportFilters((prev) => ({ ...prev, pnl: { ...reset } }));
          }}
          secondaryActionLabel={accountingScopePropertyId ? "Clear Property Scope" : "Refresh"}
          onSecondaryAction={() => {
            if (accountingScopePropertyId) {
              handleAccountingScopeChange("");
              return;
            }
            loadReports("pnl");
          }}
          minHeight={220}
        />
      );
    })()
  );

  const buildCsvConfig = (reportType = activeReport) => {
    if (reportType === "pnl") {
      const rows = [];
      pnlRenderSections.forEach((section) => {
        rows.push([section.label, "", ""]);
        section.rows.forEach((row) => {
          const accountLabel = row.accountCode ? `${row.accountCode} - ${row.accountName}` : row.accountName;
          rows.push([section.label, accountLabel, row.amountDisplay]);
        });
        rows.push([section.label, `Total ${section.label}`, section.subtotalDisplay]);
      });
      if (pnlHasStructuredRows) {
        rows.push(["Summary", "Net Operating Income", pnlNoiTotal]);
      }
      rows.push(["Summary", "Net Income", pnlNetIncomeTotal]);
      return {
        fileName: `pnl-${reportFilters.pnl.date_from || "from"}-${reportFilters.pnl.date_to || "to"}.csv`,
        headers: ["Section", "Category", "Amount"],
        rows,
      };
    }
    if (reportType === "pnlComparative") {
      return {
        fileName: `pnl-comparative-${reportFilters.pnlComparative.date_from || "from"}-${reportFilters.pnlComparative.date_to || "to"}.csv`,
        headers: ["Section", "Category", "Current", "Compare", "Change", "Change (%)"],
        rows: [
          ...comparativeIncomeRows.map((row) => ["Income", row.label, row.current, row.compare, row.change, row.changePercent]),
          ...comparativeExpenseRows.map((row) => ["Expense", row.label, row.current, row.compare, row.change, row.changePercent]),
          ["Summary", "Net Income", comparativeSummaryRow.current, comparativeSummaryRow.compare, comparativeSummaryRow.change, comparativeSummaryRow.changePercent],
        ],
      };
    }
    if (reportType === "balance") {
      return {
        fileName: `balance-sheet-${reportFilters.balance.as_of || "as-of"}.csv`,
        headers: ["Section", "Account", "Balance"],
        rows: [
          ...balanceAssetRows.map((row) => ["Assets", row.account_name || row.name || "-", row.balance || row.total || 0]),
          ...balanceLiabilityRows.map((row) => ["Liabilities", row.account_name || row.name || "-", row.balance || row.total || 0]),
          ...balanceEquityRows.map((row) => ["Equity", row.account_name || row.name || "-", row.balance || row.total || 0]),
        ],
      };
    }
    if (reportType === "cashflow") {
      return {
        fileName: `cash-flow-${reportFilters.cashflow.date_from || "from"}-${reportFilters.cashflow.date_to || "to"}.csv`,
        headers: ["Month", "Income", "Expenses", "Net"],
        rows: cashflowRows.map((row) => [row.month || row.label || "-", row.income || 0, row.expenses || 0, parseNumber(row.income) - parseNumber(row.expenses)]),
      };
    }
    if (reportType === "trial") {
      return {
        fileName: `trial-balance-${reportFilters.trial.as_of || "as-of"}.csv`,
        headers: ["Account", "Debit", "Credit", "Net"],
        rows: trialRows.map((line) => [
          line.account_name || line.account?.name || "-",
          parseNumber(line.total_debits || line.debit_total),
          parseNumber(line.total_credits || line.credit_total),
          parseNumber(line.net_balance ?? line.balance ?? parseNumber(line.total_debits) - parseNumber(line.total_credits)),
        ]),
      };
    }
    if (reportType === "gl") {
      return {
        fileName: `general-ledger-${reportFilters.gl.date_from || "from"}-${reportFilters.gl.date_to || "to"}.csv`,
        headers: ["Account", "Date", "Memo", "Debit", "Credit"],
        rows: glRows.flatMap((section) =>
          parseList(section.lines).map((line) => [
            section.account_name || section.account?.name || "-",
            toDateStr(line.entry_date),
            line.memo || "-",
            parseNumber(line.debit_amount),
            parseNumber(line.credit_amount),
          ])
        ),
      };
    }
    if (reportType === "rent") {
      return {
        fileName: `rent-roll-${reportFilters.rent.month || "month"}.csv`,
        headers: ["Property", "Unit", "Tenant", "Monthly Rent", "Charge Generated", "Charge Paid", "Outstanding Balance", "Last Payment Date", "Days Since Payment", "Balance Due", "Status"],
        rows: rentRows.map((row) => {
          const last = row.last_payment_date || row.last_payment || "";
          const daysSince = last ? Math.max(0, Math.floor((Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24))) : "";
          const balanceDue = row.balance_due === null || row.balance_due === undefined || String(row.balance_due).trim() === "" || String(row.balance_due).trim() === "-" ? "" : parseNumber(row.balance_due);
          const status = rentStatus(daysSince === "" ? null : daysSince, balanceDue || 0, row.monthly_rent);
          return [
            row.property_name || row.property?.name || row.property || "-",
            row.unit_number || row.unit_name || row.unit || row.unit?.unit_number || "-",
            row.tenant_name || row.tenant || "-",
            parseNumber(row.monthly_rent),
            Boolean(row.charge_generated) ? "Generated" : "Not Generated",
            Boolean(row.charge_generated) ? (Boolean(row.charge_paid) ? "Paid" : "Unpaid") : "-",
            parseNumber(row.outstanding_balance),
            last ? toDateStr(last) : "No payments",
            daysSince === "" ? "No payments" : daysSince,
            balanceDue === "" ? "-" : balanceDue,
            status.label,
          ];
        }),
      };
    }
    if (reportType === "tax") {
      return {
        fileName: `tax-summary-${reportFilters.tax.year || "year"}.csv`,
        headers: ["Category", "Amount"],
        rows: taxRows.map((row) => [row.tax_category || row.category || "-", parseNumber(row.total || row.amount)]),
      };
    }
    if (reportType === "owner") {
      return {
        fileName: `owner-statements-${reportFilters.owner.date_from || "from"}-${reportFilters.owner.date_to || "to"}.csv`,
        headers: ["Property", "Income", "Expenses", "Net"],
        rows: ownerRows.map((statement) => [
          statement.property_name || statement.property || "-",
          parseNumber(statement.total_income || statement.income || 0),
          parseNumber(statement.total_expense || statement.expenses || 0),
          parseNumber(statement.net_income || statement.net || parseNumber(statement.total_income) - parseNumber(statement.total_expense)),
        ]),
      };
    }
    if (reportType === "vendor1099") {
      return {
        fileName: `1099-summary-${reportFilters.vendor1099.tax_year || "year"}.csv`,
        headers: ["Vendor", "Total Paid", "Payment Count", "1099 Required"],
        rows: [
          ...vendor1099Rows.map((row) => [row.vendor, row.totalPaid, row.paymentCount, row.requires1099 ? "yes" : "no"]),
          ["Summary", `Total 1099 Vendors: ${vendor1099Count}`, `Total 1099 Amount: ${vendor1099Amount.toFixed(2)}`, ""],
        ],
      };
    }
    if (reportType === "budgetActual") {
      return {
        fileName: `budget-vs-actual-${reportFilters.budgetActual.date_from || "from"}-${reportFilters.budgetActual.date_to || "to"}.csv`,
        headers: ["Account", "Budget", "Actual", "Variance", "Variance (%)"],
        rows: [
          ...budgetActualRows.map((row) => [row.account, row.budget, row.actual, row.variance, row.variancePercent]),
          ["Totals", budgetActualTotals.budget, budgetActualTotals.actual, budgetActualTotals.variance, budgetActualTotalsPercent],
        ],
      };
    }
    return null;
  };

  const handleExportActiveCsv = (reportType = activeReport) => {
    const config = buildCsvConfig(reportType);
    if (!config || typeof document === "undefined") return;
    const lines = [config.headers.map(escapeCsvValue).join(",")];
    config.rows.forEach((row) => lines.push(row.map(escapeCsvValue).join(",")));
    createDownloadUrl(lines.join("\n"), config.fileName, "text/csv;charset=utf-8;");
  };

  const reportPdfExporters = {
    pnl: () => downloadPnLPdfReport(clean(reportFilters.pnl)),
    trial: () => downloadTrialBalancePdfReport(clean(reportFilters.trial)),
    balance: () => downloadBalanceSheetPdfReport(clean(reportFilters.balance)),
    gl: () => downloadGeneralLedgerPdfReport(clean(reportFilters.gl)),
    rent: () => downloadRentRollPdfReport(clean(reportFilters.rent)),
    tax: () => downloadTaxReportPdf(clean(reportFilters.tax)),
    owner: () => downloadOwnerStatementsPdfReport(clean(reportFilters.owner)),
  };
  const canExportActivePdf = Boolean(reportPdfExporters[activeReport]);

  const handleExportActivePdf = async () => {
    const exporter = reportPdfExporters[activeReport];
    if (!exporter) return;
    try {
      const response = await exporter();
      const fileName = filenameFromDisposition(
        response?.headers?.["content-disposition"],
        `${activeReport}-report.pdf`
      );
      downloadBlob(response?.data, fileName);
    } catch (err) {
      const detail = await extractApiErrorMessageAsync(err, "Unable to export PDF report.");
      const filterSummary = formatReportFilterSummary(activeReport, reportFilters);
      setError(`Unable to export ${activeReport} PDF. ${detail} Filters: ${filterSummary}`);
    }
  };

  const handleExport1099Summary = () => handleExportActiveCsv("vendor1099");
  const formattedRentRollRows = useMemo(
    () =>
      parseList(rentRoll.rows).map((row) => {
        const last = row.last_payment_date || row.last_payment;
        const hasLastPayment = !!last;
        let daysSince = null;
        if (hasLastPayment) {
          daysSince = Math.max(0, Math.floor((Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24)));
        }
        const balanceDueRaw = row.balance_due;
        const hasBalanceDue = balanceDueRaw !== null && balanceDueRaw !== undefined && String(balanceDueRaw).trim() !== "" && String(balanceDueRaw).trim() !== "-";
        const balanceDue = hasBalanceDue ? parseNumber(balanceDueRaw) : 0;
        const outstandingBalance = parseNumber(row.outstanding_balance);
        const chargeGenerated = Boolean(row.charge_generated);
        const chargePaid = Boolean(row.charge_paid);
        return {
          id: row.id || row.lease_id || row.lease,
          propertyName: row.property_name || row.property || row.property?.name || "-",
          unit: row.unit_number || row.unit_name || row.unit || row.unit?.unit_number || "-",
          tenant: row.tenant_name || "-",
          monthlyRent: parseNumber(row.monthly_rent),
          daysSince,
          lastDateText: hasLastPayment ? toDateStr(last) : "",
          status: rentStatus(daysSince, balanceDue, row.monthly_rent),
          hasBalanceDue,
          balanceDue,
          hasNoPayments: !hasLastPayment,
          leaseId: row.lease_id || row.lease,
          hasBalanceStyle: hasBalanceDue ? (balanceDue > 0 ? "error.main" : "success.main") : "text.disabled",
          balanceDisplay: hasBalanceDue ? money(balanceDue) : "-",
          chargeGenerated,
          chargePaid,
          outstandingBalance,
          propertyId: row.property,
          unitId: row.unit || row.unit_id,
          tenantId: row.tenant_id || row.tenantId || "",
        };
      }),
    [rentRoll.rows]
  );

  const dashboardBankAccounts = [];
  const dashboardHasBankAccounts = dashboardBankAccounts.length > 0;

  const dashboardPriorMonthComparison = useMemo(() => {
    const rows = parseList(dashboardCashflowSeries.rows);
    const now = new Date();
    const priorMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const priorMonthKey = `${priorMonth.getFullYear()}-${String(priorMonth.getMonth() + 1).padStart(2, "0")}`;
    const priorMonthName = monthAbbrev(priorMonth);
    const priorRow = rows.find((row) => row.key === priorMonthKey);
    const priorIncome = parseNumber(priorRow?.income);
    const priorExpense = parseNumber(priorRow?.expenses);
    const priorNet = parseNumber(priorRow?.netIncome);
    const computeTrend = (current, previous) => {
      const currentValue = parseNumber(current);
      const previousValue = parseNumber(previous);
      if (!Number.isFinite(currentValue) || !Number.isFinite(previousValue) || previousValue === 0) return null;
      const pct = ((currentValue - previousValue) / Math.abs(previousValue)) * 100;
      return {
        arrow: pct >= 0 ? "?" : "?",
        pct: Number.isFinite(pct) ? Math.abs(pct) : 0,
        color: pct >= 0 ? "success.main" : "error.main",
      };
    };
    return {
      incomeTrend: computeTrend(summaryIncome, priorIncome),
      expenseTrend: computeTrend(summaryExpense, priorExpense),
      netTrend: computeTrend(summaryNet, priorNet),
      priorMonthName,
      priorNet,
    };
  }, [dashboardCashflowSeries.rows, summaryIncome, summaryExpense, summaryNet]);

  const dashboardMetricCards = useMemo(
    () => [
      { label: "Income", subtitle: kpiSubtitle, value: summaryIncome, trend: dashboardPriorMonthComparison.incomeTrend },
      { label: "Expenses", subtitle: kpiSubtitle, value: summaryExpense, trend: dashboardPriorMonthComparison.expenseTrend },
      { label: "Net Operating Income", subtitle: kpiSubtitle, value: summaryNet, trend: dashboardPriorMonthComparison.netTrend },
    ],
    [
      dashboardPriorMonthComparison.expenseTrend,
      dashboardPriorMonthComparison.incomeTrend,
      dashboardPriorMonthComparison.netTrend,
      kpiSubtitle,
      summaryIncome,
      summaryExpense,
      summaryNet,
    ]
  );

  const recurringPreviewRows = parseList(
    recurringPreview?.lines ||
      recurringPreview?.entries ||
      recurringPreview?.journal_lines ||
      recurringPreview?.transactions
  );
  const budgetReportRowsComputed = parseList(budgetReportRows).map((row) => {
    const budgetAmount = resolveNumber(row, [
      "budget",
      "budget_amount",
      "budget_total",
      "planned",
      "planned_amount",
      "budgeted",
    ]);
    const actualAmount = resolveNumber(row, [
      "actual",
      "actual_amount",
      "actual_total",
      "spent",
      "spent_amount",
      "value",
    ]);
    const account =
      row.account_name ||
      row.account?.name ||
      accountById[String(row.account_id)]?.name ||
      row.account ||
      row.accountId ||
      "Account";
    return {
      ...row,
      account,
      budgetAmount,
      actualAmount,
      variance: actualAmount - budgetAmount,
      variancePercent: budgetAmount === 0 ? 0 : ((actualAmount - budgetAmount) / Math.abs(budgetAmount)) * 100,
    };
  });
  const budgetReportTotalsComputed = useMemo(
    () =>
      budgetReportRowsComputed.reduce(
        (acc, row) => ({
          budget: acc.budget + row.budgetAmount,
          actual: acc.actual + row.actualAmount,
          variance: acc.variance + row.variance,
        }),
        { budget: 0, actual: 0, variance: 0 }
      ),
    [budgetReportRowsComputed]
  );

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const requestedTab = String(params.get("tab") || "").trim().toLowerCase();
    const nextTab = reportTabByKey[requestedTab];
    if (Number.isInteger(nextTab)) {
      setTab(nextTab);
    }
  }, [location.search]);

  useEffect(() => {
    if (userLoading) return;
    if (canAccessAccounting) {
      loadAll();
    }
    // intentionally runs on access transition after user context resolves
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAccessAccounting, userLoading]);

  useEffect(() => {
    if (canAccessAccounting) {
      loadTransactions();
    }
    // intentionally driven by access + filter changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAccessAccounting, txFilters]);

  const renderAccountRows = (nodes, depth = 0) => {
    return nodes.flatMap((account) => {
      const children = Array.isArray(account.children) ? account.children : [];
      const hasChildren = children.length > 0;
      const isExpanded = expandedNodes[account.id] ?? hasChildren;
      const rowBalance = parseNumber(account.balance ?? accountBalanceById[String(account.id)]);
      const accountCode = account.account_code || account.code || "";
      const isHeader = account.is_header === true;
      const rowStyle = isHeader ? { fontWeight: 700, fontSize: "0.95rem" } : {};
      const isInactive = account.is_active === false;
      const balanceIsZero = rowBalance === 0;
      const balanceColor = rowBalance > 0 ? STATUS.success.color : rowBalance < 0 ? STATUS.error.color : "text.secondary";
      const typeStyle = accountTypeChipStyle(account.account_type);
      const rowIndent = 16 + depth * 18;
      const row = (
        <TableRow
          key={account.id}
          hover
          sx={{
            "& td": { fontSize: 12, fontFamily: "monospace" },
            "& .coa-row-menu": { opacity: 0, visibility: "hidden" },
            "&:hover .coa-row-menu": { opacity: 1, visibility: "visible" },
            bgcolor: isHeader
              ? (theme) => (n.surfaceHover)
              : "transparent",
            cursor: isHeader && hasChildren ? "pointer" : "pointer",
            fontStyle: isInactive ? "italic" : "normal",
            opacity: isInactive && !showInactiveAccounts ? 0.5 : 1,
            color: isInactive && showInactiveAccounts ? "text.secondary" : undefined,
          }}
          onClick={() => {
            if (isHeader) {
              if (hasChildren) {
                toggleNode(account.id);
              }
              return;
            }
            if (!isHeader) setSelectedAccount(account.id);
          }}
        >
          <TableCell sx={{ pl: 2 + depth * 3, display: { xs: "none", md: "table-cell" } }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              {hasChildren ? (
                <IconButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleNode(account.id);
                  }}
                  className="coa-row-menu"
                >
                  {isExpanded ? <ExpandMore /> : <ChevronRight />}
                </IconButton>
              ) : (
                <Box sx={{ width: 32 }} />
              )}
              <Typography sx={rowStyle}>{accountCode || ""}</Typography>
            </Box>
          </TableCell>
          <TableCell sx={{ pl: `${rowIndent}px` }}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
              <Typography sx={rowStyle}>
                {`${accountCode ? `${accountCode} ${coaSeparator} ` : ""}${account.name || ""}`}
              </Typography>
              <IconButton
                size="small"
                className="coa-row-menu"
                onClick={(e) => openCoaMenu(e, account)}
                sx={{ ml: 1 }}
              >
                <MoreVert fontSize="small" />
              </IconButton>
            </Box>
          </TableCell>
          <TableCell>
            <Chip
              label={account.account_type || "expense"}
              size="small"
              sx={{ textTransform: "uppercase", fontSize: 11, ...typeStyle }}
            />
          </TableCell>
          <TableCell align="right" sx={{ fontFamily: "monospace" }}>
            {isHeader ? "" : (
              <Typography
                sx={{
                  color: balanceIsZero ? "text.secondary" : balanceColor,
                  fontStyle: isInactive ? "italic" : "normal",
                  fontFamily: "monospace",
                }}
              >
                {balanceIsZero ? "$0.00" : money(rowBalance)}
              </Typography>
            )}
          </TableCell>
        </TableRow>
      );
      const nextRows = hasChildren && isExpanded ? renderAccountRows(children, depth + 1) : [];
      return [row, ...nextRows];
    });
  };
  const renderReconAmount = (value) => {
    const normalized = parseNumber(value);
    return (
      <Typography
        variant="body2"
        sx={{
          color: normalized < 0 ? "error.main" : normalized > 0 ? "success.main" : "text.secondary",
          fontFamily: "monospace",
          fontSize: 13,
        }}
      >
        {formatMoneyWithSign(normalized)}
      </Typography>
    );
  };
  const reconciliationBankRowsCount = reconciliationBankRows.length;
  const reconciliationBookRowsCount = reconciliationBookRows.length;
  const reconciliationHasData = Boolean(activeReconciliation);
  const reconciliationIsCompleted = activeReconciliation?.status === "completed";
  const canMatchSelection = reconBankSelection.length === 1 && reconBookSelection.length === 1;
  const canExcludeSelection = reconBankSelection.length === 1 && !reconMatchByBank[String(reconBankSelection[0])];
  const canAutoMatch =
    reconciliationBankRowsCount > 0 &&
    reconciliationBookRowsCount > 0 &&
    !reconciliationLoading &&
    !reconciliationIsCompleted;

  if (!canAccessAccounting) {
    return (
      <Paper sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Accounting is available to admin, manager, and accountant accounts only.
        </Typography>
      </Paper>
    );
  }

  return (
      <Box
        sx={{
          maxWidth: 1320,
          mx: "auto",
          px: { xs: 2, md: 3 },
          pt: 3,
          pb: 3,
          color: N.textPrimary,
          backgroundColor: N.page,
          "& .MuiTableCell-head": headerCellStyle,
          "& .MuiTableBody .MuiTableRow-root:hover": {
            backgroundColor: N.surfaceHover,
          },
          "& .MuiTableBody .MuiTableRow-root .MuiTableCell-root": {
            borderBottom: "1px solid",
            borderColor: N.borderSubtle,
          },
          "& .MuiPaper-root": {
            backgroundColor: N.surface,
            borderColor: N.border,
          },
          "& .MuiDialog-paper": {
            backgroundColor: N.surface,
            border: `1px solid ${N.border}`,
            boxShadow: theme.shadows[8],
          },
          "& .MuiOutlinedInput-root": {
            backgroundColor: N.muted,
          },
          "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": {
            borderColor: "#111118",
          },
          "& .MuiInputLabel-root": {
            color: N.textSecondary,
          },
          "& .MuiTextField-root .MuiInputLabel-root.Mui-focused": {
            color: "#111118",
          },
        }}
      >
        <PageHeader title="Accounting" subtitle="Double-entry workspace" />

      {error ? (
        <Alert
          severity="error"
          sx={{
            mb: 1,
            backgroundColor: onyxAccountingDashboardColors.errorBadgeBg,
            border: `1px solid ${onyxAccountingDashboardColors.errorBadgeText}`,
            color: onyxAccountingDashboardColors.errorBadgeText,
            "& .MuiAlert-icon": { color: onyxAccountingDashboardColors.errorBadgeText },
            "& .MuiAlert-message": { color: onyxAccountingDashboardColors.errorBadgeText },
          }}
        >
          {error}
        </Alert>
      ) : null}

      <Box sx={{ borderBottom: "1px solid", borderColor: "divider", mb: 1.5 }}>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{
            "& .MuiTab-root": {
              textTransform: "none",
              fontWeight: 600,
              fontSize: "0.85rem",
              color: "text.secondary",
              minHeight: 40,
            },
            "& .Mui-selected": {
              color: "text.primary",
            },
          }}
          TabIndicatorProps={{ sx: { backgroundColor: "#111118" } }}
        >
          <Tab label="Dashboard" />
          <Tab label="Transactions" />
          <Tab label="Chart of Accounts" />
          <Tab label="Reports" />
          <Tab label="Rent Roll" />
          <Tab label="Budgets" />
        </Tabs>
      </Box>

      <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1, gap: 1 }}>
        <FormControl size="small" sx={{ minWidth: 260 }}>
          <InputLabel>Accounting Scope</InputLabel>
          <Select
            value={String(accountingScopePropertyId || "")}
            label="Accounting Scope"
            onChange={(e) => handleAccountingScopeChange(e.target.value)}
          >
            <MenuItem value="">All Properties</MenuItem>
            {properties.map((property) => (
              <MenuItem key={property.id} value={String(property.id)}>
                {property.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>

      {loading ? (
        <Paper sx={{ p: 1.5, bgcolor: N.surface, border: "1px solid", borderColor: N.borderSubtle }}>
          <Typography>Loading...</Typography>
        </Paper>
      ) : null}

      {!loading && tab === 0 ? (
        <Box sx={{ display: "grid", gap: "8px", backgroundColor: onyxAccountingDashboardColors.pageBg }}>
            {!dashboardHasTransactions ? (
            <Paper
              sx={{
                border: "1px solid",
                borderColor: onyxAccountingDashboardColors.cardBorder,
                p: { xs: 4, md: 6 },
                textAlign: "center",
                borderRadius: "12px",
                bgcolor: onyxAccountingDashboardColors.cardBg,
              }}
            >
              <Typography sx={{ fontSize: 24, fontWeight: 700, mb: 1 }}>Set up your books</Typography>
              <Typography sx={{ color: onyxAccountingDashboardColors.textSecondary, mb: 2 }}>
                Record your first transaction to start tracking your finances
              </Typography>
              <Box sx={{ display: "inline-flex", gap: 1, mb: 2 }}>
                <Button
                  variant="contained"
                  sx={{ ...primaryButtonSx, bgcolor: "#111118", "&:hover": { bgcolor: "#1A1A24" } }}
                  onClick={openIncomeDialog}
                >
                  Record Income
                </Button>
                <Button
                  variant="outlined"
                  sx={{
                    borderColor: onyxAccountingDashboardColors.cardBorder,
                    color: onyxAccountingDashboardColors.textSecondary,
                    "&:hover": { borderColor: onyxAccountingDashboardColors.textSecondary },
                  }}
                  onClick={openExpenseDialog}
                >
                  Record Expense
                </Button>
                <Button
                  variant="outlined"
                  sx={{
                    borderColor: onyxAccountingDashboardColors.cardBorder,
                    color: onyxAccountingDashboardColors.textSecondary,
                    "&:hover": { borderColor: onyxAccountingDashboardColors.textSecondary },
                  }}
                  onClick={openDistributionDialog}
                >
                  Record Distribution
                </Button>
              </Box>
              <Typography sx={{ color: onyxAccountingDashboardColors.textSecondary }}>
                Or import transactions from a bank statement{" "}
                  <Link component="button" onClick={() => setShowImportDialog(true)} sx={{ color: onyxAccountingDashboardColors.textPrimary }}>
                    Import
                  </Link>
                </Typography>
              </Paper>
          ) : (
            <>
              <Box sx={{ display: "grid", gap: "8px", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, mb: "10px" }}>
            {dashboardMetricCards.map((card) => (
              <Paper
                key={card.label}
                sx={{
                  border: "1px solid",
                  borderColor: "#E4E4EC",
                  borderRadius: "10px",
                  bgcolor: "#FFFFFF",
                  p: "12px 14px 10px",
                  overflow: "hidden",
                }}
              >
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: "6px" }}>
                  <Typography
                    sx={{
                      fontSize: 11,
                          fontWeight: 500,
                          color: "#8C8CA1",
                          letterSpacing: "0.01em",
                          textTransform: "uppercase",
                        }}
                      >
                        {card.label}
                      </Typography>
                      {card.trend ? (
                        <Box
                          sx={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                            px: "8px",
                            py: "2px",
                            borderRadius: "6px",
                            fontSize: 11,
                            fontWeight: 600,
                            lineHeight: "16px",
                            color:
                              card.trend.color === "success.main" || card.trend.color === "#16A34A"
                                ? "#16A34A"
                                : card.trend.color === "error.main" || card.trend.color === "#DC2626"
                                ? "#DC2626"
                                : "#8C8CA1",
                            bgcolor:
                              card.trend.color === "success.main" || card.trend.color === "#16A34A"
                                ? "#F0FDF4"
                                : card.trend.color === "error.main" || card.trend.color === "#DC2626"
                                ? "#FEF2F2"
                                : "#FAFAFC",
                          }}
                        >
                          {card.trend.arrow} {card.trend.pct.toFixed(1)}%
                        </Box>
                      ) : null}
                    </Box>
                    <Typography
                      sx={{
                        fontSize: 22,
                        fontWeight: 700,
                        letterSpacing: "-0.03em",
                        fontVariantNumeric: "tabular-nums",
                        color: "#0F0F18",
                        lineHeight: 1.15,
                      }}
                    >
                      {money(card.value)}
                    </Typography>
                    <Typography sx={{ fontSize: 10, color: "#8C8CA1", mt: "4px" }}>{card.subtitle}</Typography>
                  </Paper>
                ))}
              </Box>
              <Box sx={{ mb: "8px" }}>
                <Tooltip title="Accrual basis: KPI values are derived from posted income and expense journal lines, not raw payment transaction volume.">
                  <Typography sx={{ fontSize: 11, color: "#8C8CA1" }}>Accrual basis</Typography>
                </Tooltip>
              </Box>

              <Box sx={{ display: "flex", gap: "6px", mb: "10px", alignItems: "center", flexWrap: "wrap" }}>
                <Button
                  variant="contained"
                  size="small"
                  onClick={openIncomeDialog}
                  sx={{
                    bgcolor: "#0F0F18",
                    color: "#fff",
                    textTransform: "none",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: "6px",
                    px: "12px",
                    py: "5px",
                    letterSpacing: "-0.01em",
                    "&:hover": { bgcolor: "#2A2A3C" },
                  }}
                >
                  Record Income
                </Button>
                <Button
                  variant="outlined"
                  size="small"
                  onClick={openExpenseDialog}
                  sx={{
                    borderColor: "#E4E4EC",
                    color: "#52526B",
                    textTransform: "none",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: "6px",
                    px: "10px",
                    py: "5px",
                    letterSpacing: "-0.01em",
                  }}
                >
                  Record Expense
                </Button>
                <Button
                  variant="outlined"
                  size="small"
                  onClick={openJournalDialog}
                  sx={{
                    borderColor: "#E4E4EC",
                    color: "#52526B",
                    textTransform: "none",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: "6px",
                    px: "10px",
                    py: "5px",
                    letterSpacing: "-0.01em",
                  }}
                >
                  Journal Entry
                </Button>
                <Button
                  variant="outlined"
                  size="small"
                  onClick={openTransferDialog}
                  sx={{
                    borderColor: "#E4E4EC",
                    color: "#52526B",
                    textTransform: "none",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: "6px",
                    px: "10px",
                    py: "5px",
                    letterSpacing: "-0.01em",
                  }}
                >
                  Transfer
                </Button>
                <IconButton
                  size="small"
                  onClick={handleMoreMenu}
                  sx={{
                    border: "1px solid #E4E4EC",
                    borderRadius: "6px",
                    width: 30,
                    height: 30,
                    color: "#52526B",
                  }}
                >
                  <MoreVert fontSize="small" />
                </IconButton>
              </Box>

               <Menu
                 anchorEl={moreMenuAnchor}
                 open={Boolean(moreMenuAnchor)}
                 onClose={closeMoreMenu}
               >
                 <MenuItem
                   onClick={() => {
                     closeMoreMenu();
                     openDistributionDialog();
                   }}
                 >
                   Record Distribution
                 </MenuItem>
                 <MenuItem
                   onClick={() => {
                     closeMoreMenu();
                     startImportDialog();
                   }}
                 >
                   Import Transactions
                 </MenuItem>
                 <MenuItem
                   onClick={() => {
                     closeMoreMenu();
                     openRecurringManager();
                   }}
                 >
                   Recurring Transactions
                 </MenuItem>
                 <MenuItem
                   onClick={() => {
                     closeMoreMenu();
                     openReconcileStart();
                   }}
                 >
                   Reconcile
                 </MenuItem>
                 <MenuItem
                   onClick={() => {
                     closeMoreMenu();
                     openGenerateRentChargesDialog();
                   }}
                 >
                   Generate Rent Charges
                 </MenuItem>
               </Menu>

               <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 280px" }, gap: "10px", alignItems: "start" }}>
                <Paper
                  sx={{
                    border: "1px solid",
                    borderColor: "#E4E4EC",
                    borderRadius: "12px",
                    bgcolor: "#FFFFFF",
                    overflow: "hidden",
                  }}
                >
                  <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", px: "14px", pt: "10px", pb: "6px" }}>
                    <Typography sx={dashboardCardTitleSx}>
                      Recent Transactions
                    </Typography>
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => setTab(1)}
                      sx={{
                        textTransform: "none",
                        color: "#8C8CA1",
                        fontSize: 11,
                        fontWeight: 500,
                        p: 0,
                        minWidth: "auto",
                        "&:hover": { textDecoration: "underline" },
                      }}
                    >
                      View All →
                    </Button>
                  </Box>
                  <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: "80px minmax(0, 1fr) 108px 86px",
                        columnGap: 10,
                        px: "14px",
                        borderBottom: "1px solid #EDEDF3",
                        bgcolor: "#FAFAFC",
                      }}
                    >
                    {["DATE", "DESCRIPTION", "AMOUNT", "STATUS"].map((h) => (
                      <Typography
                        key={h}
                          sx={{
                              fontSize: 9.5,
                              fontWeight: 600,
                              color: "#8C8CA1",
                          letterSpacing: "0.06em",
                          py: "5px",
                          textAlign: h === "AMOUNT" ? "right" : "left",
                        }}
                      >
                        {h}
                      </Typography>
                    ))}
                  </Box>
                  {recentDashboardTransactions.map((entry) => {
                    const statusLower = String(entry.status || "draft").toLowerCase();
                    const amount = parseNumber(entry.amount);
                    const isPositive = amount >= 0;
                    const statusStyle =
                      statusLower === "posted"
                        ? { bg: "#F0FDF4", color: "#16A34A", border: "1px solid #DCFCE7" }
                        : statusLower === "voided"
                        ? { bg: "#FEF2F2", color: "#DC2626", border: "1px solid #FECACA" }
                        : statusLower === "reversed"
                        ? { bg: "#FFFBEB", color: "#D97706", border: "1px solid #FDE68A" }
                        : { bg: "#FAFAFC", color: "#8C8CA1", border: "1px solid #EDEDF3" };
                    return (
                          <Box
                            key={entry.id}
                            sx={{
                              display: "grid",
                              gridTemplateColumns: "80px minmax(0, 1fr) 108px 86px",
                              columnGap: 10,
                              px: "14px",
                              alignItems: "center",
                              minHeight: 34,
                          borderBottom: "1px solid #EDEDF3",
                          "&:hover": { bgcolor: "#FAFAFC" },
                          cursor: "pointer",
                          transition: "background 0.1s",
                        }}
                        >
                        <Typography sx={{ fontSize: 11, color: "#8C8CA1", fontVariantNumeric: "tabular-nums" }}>
                          {entry.date}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: 12,
                            color: "#0F0F18",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            pr: "8px",
                          }}
                          title={entry.memo}
                        >
                          {entry.memo || "-"}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: 12,
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                            textAlign: "right",
                            color: isPositive ? "#16A34A" : "#0F0F18",
                            letterSpacing: "-0.01em",
                          }}
                        >
                          {isPositive ? "+" : "−"}
                          {money(Math.abs(amount))}
                        </Typography>
                        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                          <Chip
                            size="small"
                            label={statusLower}
                            sx={{
                              backgroundColor: statusStyle.bg,
                              color: statusStyle.color,
                              border: statusStyle.border,
                              borderRadius: "999px",
                              fontSize: 10,
                              fontWeight: 600,
                              textTransform: "capitalize",
                              height: "auto",
                              "& .MuiChip-label": {
                                px: "7px",
                                py: "1px",
                              },
                            }}
                          />
                        </Box>
                      </Box>
                    );
                  })}
                </Paper>

                <Box sx={{ display: "flex", flexDirection: "column", gap: "10px" }}>

                  <Paper sx={{ border: "1px solid", borderColor: "#E4E4EC", borderRadius: "10px", bgcolor: "#FFFFFF", p: "12px 14px" }}>
                    <Typography sx={{ ...dashboardCardTitleSx, mb: 0.75 }}>Bank Accounts</Typography>
                    {/* TODO: Wire bank account rows from dashboard payload when available. */}
                    {!dashboardHasBankAccounts ? (
                      <>
                        <Typography sx={{ color: "#8C8CA1", fontSize: 11, mb: 1, textAlign: "center" }}>
                          Connect a bank account to import transactions and reconcile your books.
                        </Typography>
                        <Button
                          variant="contained"
                          size="small"
                          onClick={() => navigate("/banking")}
                          sx={{
                            display: "block",
                            width: "100%",
                            textTransform: "none",
                            bgcolor: "#0F0F18",
                            color: "#fff",
                            borderRadius: "6px",
                            fontSize: 12,
                            fontWeight: 600,
                            py: "7px",
                            "&:hover": { bgcolor: "#2A2A3C" },
                          }}
                        >
                          Connect Bank Account
                        </Button>
                      </>
                    ) : (
                      <>
                        {dashboardBankAccounts.map((account) => (
                          <Box
                            key={account.id || account.name || account.account_id}
                            sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}
                          >
                            <Box>
                               <Typography sx={{ fontSize: 11, fontWeight: 500, color: "#0F0F18" }}>
                                {account.name}
                              </Typography>
                               <Typography sx={{ fontSize: 10, color: "#8C8CA1" }}>
                                ••••{account.mask ? account.mask.slice(-4) : ""}
                              </Typography>
                               <Typography sx={{ fontSize: 10, color: "#8C8CA1" }}>
                                Last synced {account.lastSync || account.last_synced || "—"}
                              </Typography>
                            </Box>
                             <Typography sx={{ fontSize: 11, fontWeight: 600, color: "#0F0F18", fontVariantNumeric: "tabular-nums" }}>
                              {money(
                                account.balance ??
                                  account.current_balance ??
                                  account.current_balance_amount ??
                                  account.balance_display ??
                                  account.available_balance ??
                                  0
                              )}
                            </Typography>
                            <Chip
                              size="small"
                              label={`${account.reviewCount || 0} to review`}
                              sx={{
                                backgroundColor: "#FAFAFC",
                                color: "#8C8CA1",
                                borderRadius: "999px",
                                fontSize: 10,
                                fontWeight: 600,
                                px: 0,
                                "& .MuiChip-label": { px: "8px", py: "2px" },
                              }}
                            />
                          </Box>
                        ))}
                        <Box sx={{ mt: 2 }}>
                          <Button
                            size="small"
                            onClick={() => navigate("/banking")}
                            sx={{
                              textTransform: "none",
                              color: "#8C8CA1",
                               fontSize: 11,
                              fontWeight: 500,
                              p: 0,
                              minWidth: "auto",
                              textDecoration: "none",
                            }}
                          >
                            Go to Banking →
                          </Button>
                        </Box>
                      </>
                    )}
                  </Paper>

                  <Paper sx={{ border: "1px solid", borderColor: "#E4E4EC", borderRadius: "10px", bgcolor: "#FFFFFF", p: "12px 14px" }}>
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: "8px" }}>
                       <Typography sx={dashboardCardTitleSx}>
                         Top Balances
                       </Typography>
                      <Button
                        size="small"
                        variant="text"
                        onClick={() => setTab(2)}
                        sx={{ textTransform: "none", color: "#8C8CA1", fontSize: 10, fontWeight: 500, p: 0, minWidth: "auto" }}
                      >
                        Chart of Accounts →
                      </Button>
                    </Box>
                    {topAccountBalances.slice(0, 7).map((acct, i) => (
                      <Box
                        key={acct.id}
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          py: "4px",
                          borderBottom:
                            i < Math.min(topAccountBalances.length, 7) - 1 ? "1px solid #EDEDF3" : "none",
                        }}
                      >
                          <Typography sx={{ fontSize: 11, color: "#52526B", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "65%" }}>
                          {acct.code ? `${acct.code} · ${acct.name}` : acct.name}
                        </Typography>
                        <Typography
                           sx={{
                             fontSize: 11,
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                            color: acct.balance >= 0 ? "#0F0F18" : "#DC2626",
                            letterSpacing: "-0.01em",
                          }}
                        >
                          {money(acct.balance)}
                        </Typography>
                      </Box>
                    ))}
                  </Paper>
                </Box>
               </Box>
            </>
          )}
        </Box>
      ) : null}

      {!loading && tab === 1 ? (
        <Box>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              mb: 1.5,
              flexWrap: "wrap",
              gap: 1.5,
            }}
          >
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              <Button
                variant="contained"
                size="small"
                startIcon={<Add />}
                onClick={openIncomeDialog}
                sx={{
                  backgroundColor: "#111118",
                  textTransform: "none",
                  borderRadius: "8px",
                  fontSize: 12,
                  fontWeight: 600,
                  "&:hover": { backgroundColor: "#1A1A24" },
                }}
              >
                Record Income
              </Button>
              <Button
                variant="outlined"
                size="small"
                startIcon={<Remove />}
                onClick={openExpenseDialog}
                sx={{
                  textTransform: "none",
                  borderRadius: "8px",
                  borderColor: N.borderSubtle,
                  color: "text.secondary",
                  fontSize: 12,
                  fontWeight: 500,
                  "&:hover": { borderColor: "text.secondary" },
                }}
              >
                Record Expense
              </Button>
              <Button
                variant="outlined"
                size="small"
                onClick={openTransferDialog}
                startIcon={<SwapHoriz />}
                sx={{
                  textTransform: "none",
                  borderRadius: "8px",
                  borderColor: N.borderSubtle,
                  color: "text.secondary",
                  fontSize: 12,
                  fontWeight: 500,
                  "&:hover": { borderColor: "text.secondary" },
                }}
              >
                Transfer
              </Button>
            </Box>
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<Upload />}
                onClick={startImportDialog}
                sx={{
                  textTransform: "none",
                  borderRadius: "8px",
                  borderColor: N.borderSubtle,
                  color: "text.secondary",
                  fontSize: 12,
                  fontWeight: 500,
                  "&:hover": { borderColor: "text.secondary" },
                }}
              >
                <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                  Import
                </Box>
              </Button>
              <Button
                variant="outlined"
                size="small"
                startIcon={<PostAdd />}
                sx={{
                  textTransform: "none",
                  borderRadius: "8px",
                  borderColor: N.borderSubtle,
                  color: "text.secondary",
                  fontSize: 12,
                  fontWeight: 500,
                  "&:hover": { borderColor: "text.secondary" },
                }}
                onClick={openJournalDialog}
              >
                Journal Entry
              </Button>
              <IconButton size="small" onClick={handleMoreMenu} sx={{ color: "text.secondary" }}>
                <MoreVert />
              </IconButton>
            </Box>
          </Box>
          <Menu anchorEl={moreMenuAnchor} open={Boolean(moreMenuAnchor)} onClose={closeMoreMenu}>
            <MenuItem onClick={handleManageRules}>Manage Rules</MenuItem>
            <MenuItem onClick={handleRecurring}>Recurring Transactions</MenuItem>
            <MenuItem onClick={handleReconcile}>Reconcile</MenuItem>
          </Menu>
          <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: "repeat(5, 1fr)", mb: 1.5 }}>
            <FormControl size="small" sx={{ minWidth: 140 }}>
              <InputLabel>Source</InputLabel>
              <Select
                value={txFilters.source_type}
                label="Source"
                onChange={(e) => setTxFilters((prev) => ({ ...prev, source_type: e.target.value }))}
              >
                <MenuItem value="">All</MenuItem>
                <MenuItem value="manual">manual</MenuItem>
                <MenuItem value="rent_payment">rent_payment</MenuItem>
                <MenuItem value="expense">expense</MenuItem>
                <MenuItem value="late_fee">late_fee</MenuItem>
                <MenuItem value="import">import</MenuItem>
                <MenuItem value="recurring">recurring</MenuItem>
                <MenuItem value="transfer">transfer</MenuItem>
                <MenuItem value="deposit">deposit</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 140 }}>
              <InputLabel>Property</InputLabel>
              <Select
                value={txFilters.property_id}
                label="Property"
                onChange={(e) => setTxFilters((prev) => ({ ...prev, property_id: e.target.value }))}
              >
                <MenuItem value="">All</MenuItem>
                {properties.map((property) => (
                  <MenuItem key={property.id} value={String(property.id)}>
                    {property.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              size="small"
              type="date"
              label="From"
              value={txFilters.date_from}
              onChange={(e) => setTxFilters((prev) => ({ ...prev, date_from: e.target.value }))}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              size="small"
              type="date"
              label="To"
              value={txFilters.date_to}
              onChange={(e) => setTxFilters((prev) => ({ ...prev, date_to: e.target.value }))}
              InputLabelProps={{ shrink: true }}
            />
            <FormControl size="small" sx={{ minWidth: 140 }}>
              <InputLabel>Status</InputLabel>
              <Select
                value={txFilters.status}
                label="Status"
                onChange={(e) => setTxFilters((prev) => ({ ...prev, status: e.target.value }))}
              >
                <MenuItem value="">All</MenuItem>
                <MenuItem value="draft">Draft</MenuItem>
                <MenuItem value="posted">Posted</MenuItem>
                <MenuItem value="reversed">Reversed</MenuItem>
                <MenuItem value="voided">Voided</MenuItem>
              </Select>
            </FormControl>
          </Box>

          <Box sx={{ display: "flex", flexDirection: "column" }}>
            <Paper sx={{ mb: 2, overflowX: "auto" }}>
            <TableContainer sx={{ overflowX: "auto" }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={headerCellStyle} />
                    <TableCell sx={{ ...headerCellStyle, display: { xs: "none", md: "table-cell" } }}>Date</TableCell>
                    <TableCell sx={headerCellStyle}>Memo</TableCell>
                    <TableCell sx={{ ...headerCellStyle, display: { xs: "none", md: "table-cell" } }}>Source</TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Total
                    </TableCell>
                    <TableCell sx={headerCellStyle}>Status</TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Actions
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {journalEntries.map((entry) => {
                    const lines = parseList(entry.lines);
                    const status = String(entry.status || "draft").toLowerCase();
                    const isExpanded = expandedJournal[entry.id];
                    const isBusy = !!journalBusy[entry.id];
                    const total = parseNumber(entry.total_debits || entry.total_credits);
                    return (
                      <>
                        <TableRow key={entry.id}>
                          <TableCell>
                            <IconButton
                              size="small"
                              onClick={() =>
                                setExpandedJournal((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                              }
                            >
                              {isExpanded ? <ExpandLess /> : <ExpandMore />}
                            </IconButton>
                          </TableCell>
                          <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
                            {formatTransactionDate(entry.entry_date || entry.date)}
                          </TableCell>
                          <TableCell sx={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {entry.memo || "-"}
                          </TableCell>
                          <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>{entry.source_type || "-"}</TableCell>
                          <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                            {money(total)}
                          </TableCell>
                          <TableCell>
                            <Chip size="small" label={status} sx={statusColor(status)} />
                          </TableCell>
                          <TableCell align="right">
                            <Box sx={{ display: "inline-flex", gap: 0.25, whiteSpace: "nowrap" }}>
                              {status === "draft" ? (
                              <Tooltip title="Post">
                                   <IconButton
                                     size="small"
                                     onClick={() => journalActions(entry.id, "post")}
                                     disabled={isBusy}
                                   sx={{ color: "#111118" }}
                                 aria-label={`Post journal entry ${entry.id}`}
                               >
                                 <PostAdd fontSize="small" />
                               </IconButton>
                             </Tooltip>
                              ) : null}
                               {status === "posted" ? (
                                 <Tooltip title="Reverse">
                                   <IconButton
                                     size="small"
                                     onClick={() => promptJournalAction(entry.id, "reverse")}
                                     disabled={isBusy}
                                     sx={{ color: STATUS.warning.color }}
                                     aria-label={`Reverse journal entry ${entry.id}`}
                                   >
                                     <SwapHoriz fontSize="small" />
                                   </IconButton>
                               </Tooltip>
                              ) : null}
                               {status === "draft" ? (
                                 <Tooltip title="Void">
                                   <IconButton
                                     size="small"
                                     onClick={() => promptJournalAction(entry.id, "void")}
                                     disabled={isBusy}
                                     sx={{ color: STATUS.error.color }}
                                     aria-label={`Void journal entry ${entry.id}`}
                                   >
                                     <Remove fontSize="small" />
                                 </IconButton>
                                </Tooltip>
                              ) : null}
                            </Box>
                            </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell colSpan={7} sx={{ p: 0 }}>
                            <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                              <Box sx={{ p: 1 }}>
                                <Table size="small">
                                  <TableHead>
                                    <TableRow>
                                      <TableCell sx={headerCellStyle}>Account</TableCell>
                                      <TableCell sx={headerCellStyle}>Description</TableCell>
                                      <TableCell sx={headerCellStyle} align="right">
                                        Debit
                                      </TableCell>
                                      <TableCell sx={headerCellStyle} align="right">
                                        Credit
                                      </TableCell>
                                    </TableRow>
                                  </TableHead>
                                  <TableBody>
                                    {lines.map((line) => (
                                      <TableRow key={line.id || `${entry.id}-${line.account_id}`}>
                                        <TableCell sx={{ fontFamily: "monospace", fontSize: 12 }}>
                                          {line.account_name || line.account?.name || line.account_id}
                                        </TableCell>
                                        <TableCell sx={{ fontSize: 12 }}>{line.description || "-"}</TableCell>
                                        <TableCell sx={{ color: debitColor, textAlign: "right", fontFamily: "monospace" }}>
                                          {money(line.debit_amount)}
                                        </TableCell>
                                        <TableCell sx={{ color: creditColor, textAlign: "right", fontFamily: "monospace" }}>
                                          {money(line.credit_amount)}
                                        </TableCell>
                                      </TableRow>
                                    ))}
                                  </TableBody>
                                </Table>
                              </Box>
                            </Collapse>
                          </TableCell>
                        </TableRow>
                      </>
                    );
                  })}
                  {journalEntries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7}>
                        <EmptyState
                          icon={<MenuBook />}
                          title="No transactions recorded"
                          description="Record your first income, expense, or transfer to start building your financial records."
                          actionLabel="Record Income"
                          onAction={openIncomeDialog}
                          actionVariant="contained"
                          actionSx={primaryButtonSx}
                          secondaryActionLabel="Record Expense"
                          onSecondaryAction={openExpenseDialog}
                          secondaryActionVariant="contained"
                          secondaryActionSx={secondaryButtonSx}
                          minHeight={240}
                        />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
          <Box>
            <Box
              onClick={() => setShowRecurringSection((prev) => !prev)}
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                p: "8px 16px",
                cursor: "pointer",
                borderRadius: "8px",
                bgcolor: (theme) => (n.surfaceHover),
                border: "1px solid",
                borderColor: N.borderSubtle,
                "&:hover": {
                  bgcolor: (theme) => (n.surfaceHover),
                },
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                {showRecurringSection ? <ExpandMore /> : <ChevronRight />}
                <Typography sx={{ fontWeight: 700 }}>Recurring Transactions</Typography>
                <Chip size="small" label={parseList(recurringTemplates).length} sx={{ height: 20, fontSize: 11 }} />
              </Box>
              <Box sx={{ display: "flex", gap: 1 }} onClick={(event) => event.stopPropagation()}>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<Add />}
                  onClick={openRecurringCreateForm}
                  sx={{
                    textTransform: "none",
                    borderRadius: "8px",
                    borderColor: N.borderSubtle,
                    color: "text.secondary",
                    fontSize: 12,
                    fontWeight: 500,
                    "&:hover": { borderColor: "text.secondary" },
                  }}
                >
                  + New Recurring
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={runAllDueRecurring}
                  disabled={recurringLoading}
                  sx={{
                    textTransform: "none",
                    borderRadius: "8px",
                    borderColor: N.borderSubtle,
                    color: "text.secondary",
                    fontSize: 12,
                    fontWeight: 500,
                    "&:hover": { borderColor: "text.secondary" },
                  }}
                >
                  Run All Due
                </Button>
              </Box>
            </Box>
            <Collapse in={showRecurringSection} timeout="auto">
              <Paper variant="outlined" sx={{ overflowX: "auto", mt: 1 }}>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={headerCellStyle}>Name</TableCell>
                        <TableCell sx={headerCellStyle}>Amount</TableCell>
                        <TableCell sx={headerCellStyle}>Frequency</TableCell>
                        <TableCell sx={headerCellStyle}>Account</TableCell>
                        <TableCell sx={headerCellStyle}>Next Run Date</TableCell>
                        <TableCell sx={headerCellStyle}>Last Run</TableCell>
                        <TableCell sx={headerCellStyle}>Status</TableCell>
                        <TableCell sx={headerCellStyle} align="right">
                          Actions
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {parseList(recurringTemplates).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} sx={{ textAlign: "center", color: "text.secondary" }}>
                            No recurring transactions configured.
                          </TableCell>
                        </TableRow>
                      ) : null}
                      {parseList(recurringTemplates).map((template) => {
                        const debitLabel = recurringAccountLabel(template.debit_account?.id || template.debit_account);
                        const creditLabel = recurringAccountLabel(template.credit_account?.id || template.credit_account);
                        return (
                          <TableRow key={template.id} hover>
                            <TableCell>{template.name || template.description || "-"}</TableCell>
                            <TableCell align="right">{money(template.amount)}</TableCell>
                            <TableCell>{recurringFrequencyLabels[template.frequency] || template.frequency || "-"}</TableCell>
                            <TableCell>
                              {debitLabel === "-" ? (creditLabel === "-" ? "-" : creditLabel) : `${debitLabel} / ${creditLabel}`}
                            </TableCell>
                            <TableCell sx={{ color: template.next_run_date ? "text.primary" : "text.secondary" }}>
                              {template.next_run_date ? formatDisplayDate(template.next_run_date) : "-"}
                            </TableCell>
                            <TableCell sx={{ color: template.last_run_date ? "text.primary" : "text.secondary" }}>
                              {template.last_run_date ? formatDisplayDate(template.last_run_date) : "-"}
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={template.is_active ? "Active" : "Inactive"}
                                color={template.is_active ? "success" : "default"}
                              />
                            </TableCell>
                            <TableCell align="right">
                              <Button
                                size="small"
                                onClick={() => runRecurringNow(template)}
                                disabled={recurringLoading}
                                sx={{ fontSize: 11, textTransform: "none" }}
                              >
                                Run Now
                              </Button>
                              <Button
                                size="small"
                                onClick={() => runRecurringPreview(template)}
                                disabled={recurringLoading}
                                sx={{ fontSize: 11, textTransform: "none" }}
                              >
                                Preview
                              </Button>
                              <Button
                                size="small"
                                onClick={() => openRecurringEditForm(template)}
                                disabled={recurringLoading}
                                sx={{ fontSize: 11, textTransform: "none" }}
                              >
                                Edit
                              </Button>
                              <Button
                                size="small"
                                color="error"
                                onClick={() => openRecurringDeleteConfirm(template)}
                                disabled={recurringLoading}
                                sx={{ fontSize: 11, textTransform: "none" }}
                              >
                                Delete
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Collapse>
         </Box>
        </Box>
      </Box>
      ) : null}

      {!loading && tab === 2 ? (
        <Box>
          <Box sx={{ display: "flex", justifyContent: "space-between", mb: 1, alignItems: "center", gap: 1, flexWrap: "wrap" }}>
            <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={showInactiveAccounts}
                    onChange={(e) => setShowInactiveAccounts(e.target.checked)}
                  />
                }
                label="Show inactive accounts"
              />
              <Button
                variant="contained"
                sx={primaryButtonSx}
                onClick={openAccountDialog}
                startIcon={<Add />}
              >
                Add Account
              </Button>
              {selectedAccountId ? (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setSelectedAccountId("");
                    setSelectedAccountLedger([]);
                  }}
                >
                  Back to Tree
                </Button>
              ) : null}
            </Box>
          </Box>

          {selectedAccountId ? (
            <Paper sx={{ p: 1, mb: 1.5 }}>
              <Typography sx={{ fontSize: 16, mb: 1, fontWeight: 700 }}>
                {accountById[selectedAccountId]?.name}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                <TextField
                  size="small"
                  type="date"
                  label="From"
                  value={selectedAccountFilters.date_from}
                  onChange={(e) => setSelectedAccountFilters((prev) => ({ ...prev, date_from: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                />
                <TextField
                  size="small"
                  type="date"
                  label="To"
                  value={selectedAccountFilters.date_to}
                  onChange={(e) => setSelectedAccountFilters((prev) => ({ ...prev, date_to: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                />
                <FormControl size="small" sx={{ minWidth: 220 }}>
                  <InputLabel>Property</InputLabel>
                  <Select
                    value={selectedAccountFilters.property_id}
                    label="Property"
                    onChange={(e) => setSelectedAccountFilters((prev) => ({ ...prev, property_id: e.target.value }))}
                  >
                    <MenuItem value="">All</MenuItem>
                    {properties.map((property) => (
                      <MenuItem key={property.id} value={String(property.id)}>
                        {property.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Button onClick={() => loadLedger(selectedAccountId)} variant="contained" sx={primaryButtonSx}>
                  Apply
                </Button>
              </Box>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={headerCellStyle}>Date</TableCell>
                      <TableCell sx={headerCellStyle}>Description</TableCell>
                      <TableCell sx={headerCellStyle} align="right">Debit</TableCell>
                      <TableCell sx={headerCellStyle} align="right">Credit</TableCell>
                      <TableCell sx={headerCellStyle}>Running Balance</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {selectedAccountLedger.reduce((rows, line, index) => {
                      const prev = rows[index - 1]?.running || 0;
                      const debit = parseNumber(line.debit_amount);
                      const credit = parseNumber(line.credit_amount);
                      const running = prev + debit - credit;
                      rows.push({ ...line, running });
                      return rows;
                    }, []).map((line) => (
                      <TableRow key={line.id || `${selectedAccountId}-${line.account_id}`}>
                        <TableCell>{toDateStr(line.entry_date || line.date)}</TableCell>
                        <TableCell>{line.memo || line.reference || "-"}</TableCell>
                        <TableCell align="right" sx={{ color: debitColor, fontFamily: "monospace" }}>
                          {money(line.debit_amount)}
                        </TableCell>
                        <TableCell align="right" sx={{ color: creditColor, fontFamily: "monospace" }}>
                          {money(line.credit_amount)}
                        </TableCell>
                        <TableCell sx={{ fontFamily: "monospace" }}>{money(line.running)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          ) : null}

          <Paper>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ ...headerCellStyle, display: { xs: "none", md: "table-cell" } }}>Code</TableCell>
                    <TableCell sx={headerCellStyle}>Account</TableCell>
                    <TableCell sx={headerCellStyle}>Type</TableCell>
                    <TableCell sx={headerCellStyle} align="right">Balance</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {orderedVisibleAccountTypeSections.every((section) => section.rows.length === 0) ? (
                    <TableRow>
                      <TableCell colSpan={4} sx={{ textAlign: "center", py: 2, color: "text.secondary" }}>
                        No accounts yet. Click &quot;Add Account&quot; to get started, or accounts will be seeded automatically.
                      </TableCell>
                    </TableRow>
                  ) : null}
                  {orderedVisibleAccountTypeSections.flatMap((section, sectionIndex) => {
                    if (!section.rows.length) return [];
                    const rows = renderAccountRows(section.rows);
                    if (!rows.length) return [];
                    const sectionHeader = (
                      <TableRow key={`${section.type}-header`}>
                        <TableCell
                          colSpan={4}
                          sx={{
                            borderBottom: "2px solid",
                            borderColor: N.borderSubtle,
                            py: 0.5,
                            px: 0.8,
                            fontWeight: 700,
                            color: "text.secondary",
                            fontSize: 12,
                            backgroundColor: (theme) =>
                              n.surfaceHover,
                          }}
                        >
                          {accountTypeLabel[section.type]}
                        </TableCell>
                      </TableRow>
                    );
                    return [sectionHeader, ...rows];
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
          <Menu anchorEl={coaMenuAnchor} open={Boolean(coaMenuAnchor)} onClose={closeCoaMenu}>
            <MenuItem
              onClick={() => {
                if (coaMenuAccount) {
                  startEditAccount(coaMenuAccount);
                }
                closeCoaMenu();
              }}
            >
              Edit
            </MenuItem>
            <MenuItem
              onClick={async () => {
                if (!coaMenuAccount) return;
                await toggleAccountActive(coaMenuAccount);
                closeCoaMenu();
              }}
            >
              {coaMenuAccount?.is_active === false ? "Activate" : "Deactivate"}
            </MenuItem>
            <MenuItem
              disabled={
                !coaMenuAccount ||
                parseNumber(coaMenuAccount?.children_count) > 0 ||
                parseNumber(coaMenuAccount?.journal_lines_count) > 0
              }
              onClick={async () => {
                await deleteSelectedAccount();
              }}
            >
              Delete
            </MenuItem>
          </Menu>
        </Box>
      ) : null}

      {!loading && tab === 3 ? (
        <Box>
          <Box
            sx={{
              display: "grid",
              gap: 1,
              gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(4, 1fr)" },
              mb: 1,
            }}
          >
            {[
              { id: "pnl", label: "Profit & Loss", desc: "Income and expense statement" },
              { id: "pnlComparative", label: "Comparative P&L", desc: "Period-over-period comparison" },
              { id: "balance", label: "Balance Sheet", desc: "Assets, liabilities, equity" },
              { id: "cashflow", label: "Cash Flow", desc: "Income vs expense trend" },
              { id: "trial", label: "Trial Balance", desc: "Posted account totals" },
              { id: "gl", label: "General Ledger", desc: "Transaction lines by account" },
              { id: "vendor1099", label: "1099 Summary", desc: "Vendor payment tracking" },
              { id: "budgetActual", label: "Budget vs Actual", desc: "Track spending against budget" },
              { id: "rent", label: "Rent Roll", desc: "Per-lease rent status" },
              { id: "tax", label: "Tax Summary", desc: "Schedule E by tax category" },
              { id: "owner", label: "Owner Statements", desc: "Property statements" },
            ].map((card) => (
              <Card
                key={card.id}
                variant="outlined"
                sx={{
                  cursor: "pointer",
                  borderColor: activeReport === card.id ? accent : N.borderSubtle,
                  backgroundColor: activeReport === card.id ? "rgba(124,92,252,0.08)" : "inherit",
                }}
                onClick={() => {
                  setActiveReport(card.id);
                  loadReports(card.id);
                }}
              >
                <CardContent>
                  <Typography sx={{ fontWeight: 700 }}>{card.label}</Typography>
                  <Typography sx={{ fontSize: 12, color: "text.secondary" }}>{card.desc}</Typography>
                </CardContent>
              </Card>
            ))}
          </Box>

              <Paper sx={{ p: 1 }}>
                <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1, mb: 1, flexWrap: "wrap" }}>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleExportActiveCsv()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Export CSV
                  </Button>
                  {canExportActivePdf ? (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={handleExportActivePdf}
                      sx={reportPrintButtonSx(N)}
                    >
                      Download PDF
                    </Button>
                  ) : null}
                </Box>
            {activeReport === "pnl" ? (
                <Box>
                  <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                  <TextField
                    size="small"
                    label="From"
                    type="date"
                    value={reportFilters.pnl.date_from}
                    onChange={(e) =>
                      setReportFilters((prev) => ({ ...prev, pnl: { ...prev.pnl, date_from: e.target.value } }))
                    }
                    InputLabelProps={{ shrink: true }}
                  />
                  <TextField
                    size="small"
                    label="To"
                    type="date"
                    value={reportFilters.pnl.date_to}
                    onChange={(e) =>
                      setReportFilters((prev) => ({ ...prev, pnl: { ...prev.pnl, date_to: e.target.value } }))
                    }
                    InputLabelProps={{ shrink: true }}
                  />
                  {reportPropertySelect("pnl")}
                  <Button size="small" variant="contained" sx={primaryButtonSx} onClick={() => loadReports("pnl")}>
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Print />}
                    onClick={() => window.print()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Print Report
                  </Button>
                  </Box>
                  <Box sx={{ mb: 1 }}>
                    <Tooltip title="P&L is accrual-based. Payment transaction counts can differ from posted income/expense lines for the selected period and property scope.">
                      <Typography sx={{ fontSize: 11, color: "text.secondary" }}>
                        Accrual basis report
                      </Typography>
                    </Tooltip>
                  </Box>
                  {reportHasData.pnl ? (
                    <TableContainer>
                      <Table size="small">
                        <TableBody>
                          {pnlRenderSections.map((section) => {
                            const isExpenseSection =
                              section.section === "operating_expense" || section.section === "non_operating_expense";
                            const amountColor = isExpenseSection ? "error.main" : "success.main";
                            return (
                              <Fragment key={`pnl-${section.section || section.label}`}>
                                <TableRow>
                                  <TableCell
                                    colSpan={2}
                                    sx={{
                                      borderBottom: "1px solid",
                                      borderColor: N.borderSubtle,
                                      backgroundColor: (theme) => n.surfaceHover,
                                      fontWeight: 700,
                                      fontSize: 12,
                                      color: "text.secondary",
                                    }}
                                  >
                                    {section.label}
                                  </TableCell>
                                </TableRow>
                                {section.rows.map((row) => {
                                  const rowLabel = row.accountCode
                                    ? `${row.accountCode} - ${row.accountName}`
                                    : row.accountName;
                                  return (
                                    <TableRow key={`pnl-row-${section.section}-${row.id || rowLabel}`}>
                                      <TableCell>{rowLabel}</TableCell>
                                      <TableCell align="right" sx={{ fontFamily: "monospace", color: amountColor }}>
                                        {money(row.amountDisplay)}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                                <TableRow>
                                  <TableCell sx={{ fontWeight: 700 }}>Total {section.label}</TableCell>
                                  <TableCell align="right" sx={{ fontFamily: "monospace", fontWeight: 700, color: amountColor }}>
                                    {money(section.subtotalDisplay)}
                                  </TableCell>
                                </TableRow>
                                {section.section === "operating_expense" && pnlHasStructuredRows ? (
                                  <TableRow>
                                    <TableCell sx={{ fontWeight: 700 }}>Net Operating Income</TableCell>
                                    <TableCell
                                      align="right"
                                      sx={{
                                        fontFamily: "monospace",
                                        fontWeight: 700,
                                        color: pnlNoiTotal >= 0 ? "success.main" : "error.main",
                                      }}
                                    >
                                      {money(pnlNoiTotal)}
                                    </TableCell>
                                  </TableRow>
                                ) : null}
                              </Fragment>
                            );
                          })}
                          <TableRow>
                            <TableCell sx={{ fontWeight: 700 }}>Net Income</TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                fontFamily: "monospace",
                                fontWeight: 700,
                                color: pnlNetIncomeTotal >= 0 ? "success.main" : "error.main",
                              }}
                            >
                              {money(pnlNetIncomeTotal)}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    reportEmptyState()
                  )}
                </Box>
              ) : null}
              {activeReport === "pnlComparative" ? (
                <Box>
                  <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                    <TextField
                      size="small"
                      label="Current Period From"
                      type="date"
                      value={reportFilters.pnlComparative.date_from}
                      onChange={(e) =>
                        setReportFilters((prev) => ({
                          ...prev,
                          pnlComparative: { ...prev.pnlComparative, date_from: e.target.value },
                        }))
                      }
                      InputLabelProps={{ shrink: true }}
                    />
                    <TextField
                      size="small"
                      label="Current Period To"
                      type="date"
                      value={reportFilters.pnlComparative.date_to}
                      onChange={(e) =>
                        setReportFilters((prev) => ({ ...prev, pnlComparative: { ...prev.pnlComparative, date_to: e.target.value } }))
                      }
                      InputLabelProps={{ shrink: true }}
                    />
                    <TextField
                      size="small"
                      label="Compare Period From"
                      type="date"
                      value={reportFilters.pnlComparative.compare_date_from}
                      onChange={(e) =>
                        setReportFilters((prev) => ({
                          ...prev,
                          pnlComparative: { ...prev.pnlComparative, compare_date_from: e.target.value },
                        }))
                      }
                      InputLabelProps={{ shrink: true }}
                    />
                    <TextField
                      size="small"
                      label="Compare Period To"
                      type="date"
                      value={reportFilters.pnlComparative.compare_date_to}
                      onChange={(e) =>
                        setReportFilters((prev) => ({
                          ...prev,
                          pnlComparative: { ...prev.pnlComparative, compare_date_to: e.target.value },
                        }))
                      }
                      InputLabelProps={{ shrink: true }}
                    />
                    {reportPropertySelect("pnlComparative")}
                    <Button
                      size="small"
                      variant="contained"
                      sx={primaryButtonSx}
                      onClick={() => loadReports("pnlComparative")}
                    >
                      Refresh
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<Print />}
                      onClick={() => window.print()}
                      sx={reportPrintButtonSx(N)}
                    >
                      Print Report
                    </Button>
                  </Box>
                  {reportHasData.pnlComparative ? (
                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={headerCellStyle}>Category</TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Current Period
                            </TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Compare Period
                            </TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Change ($)
                            </TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Change (%)
                            </TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          <TableRow>
                            <TableCell
                              colSpan={5}
                              sx={{
                                borderBottom: "1px solid",
                                borderColor: N.borderSubtle,
                                backgroundColor: (theme) =>
                                  n.surfaceHover,
                                fontWeight: 700,
                                fontSize: 12,
                                color: "text.secondary",
                              }}
                            >
                              Income
                            </TableCell>
                          </TableRow>
                          {comparativeIncomeRows.map((row) => {
                            const rowColor = row.change >= 0 ? "success.main" : "error.main";
                            return (
                              <TableRow key={`comp-income-${row.id || row.label}`}>
                                <TableCell>{row.label || "Income"}</TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                  {money(row.current)}
                                </TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                  {money(row.compare)}
                                </TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace", color: rowColor }}>
                                  {money(row.change)}
                                </TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace", color: rowColor }}>
                                  {formatPercentValue(row.changePercent)}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                          <TableRow>
                            <TableCell
                              colSpan={5}
                              sx={{
                                borderBottom: "1px solid",
                                borderColor: N.borderSubtle,
                                backgroundColor: (theme) =>
                                  n.surfaceHover,
                                fontWeight: 700,
                                fontSize: 12,
                                color: "text.secondary",
                              }}
                            >
                              Expenses
                            </TableCell>
                          </TableRow>
                          {comparativeExpenseRows.map((row) => {
                            const rowColor = row.change >= 0 ? "success.main" : "error.main";
                            return (
                              <TableRow key={`comp-expense-${row.id || row.label}`}>
                                <TableCell>{row.label || "Expense"}</TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                  {money(row.current)}
                                </TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                  {money(row.compare)}
                                </TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace", color: rowColor }}>
                                  {money(row.change)}
                                </TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace", color: rowColor }}>
                                  {formatPercentValue(row.changePercent)}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                          <TableRow>
                            <TableCell sx={{ fontWeight: 700 }}>Net Income</TableCell>
                            <TableCell align="right" sx={{ fontFamily: "monospace", fontWeight: 700 }}>
                              {money(comparativeSummaryRow.current)}
                            </TableCell>
                            <TableCell align="right" sx={{ fontFamily: "monospace", fontWeight: 700 }}>
                              {money(comparativeSummaryRow.compare)}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                fontFamily: "monospace",
                                fontWeight: 700,
                                color: comparativeSummaryRow.change >= 0 ? "success.main" : "error.main",
                              }}
                            >
                              {money(comparativeSummaryRow.change)}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                fontFamily: "monospace",
                                fontWeight: 700,
                                color: comparativeSummaryRow.change >= 0 ? "success.main" : "error.main",
                              }}
                            >
                              {formatPercentValue(comparativeSummaryRow.changePercent)}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    reportEmptyState()
                  )}
                </Box>
              ) : null}
              {activeReport === "vendor1099" ? (
                <Box>
                  <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                    <TextField
                      size="small"
                      label="Tax Year"
                      type="number"
                      value={reportFilters.vendor1099.tax_year}
                      onChange={(e) =>
                        setReportFilters((prev) => ({
                          ...prev,
                          vendor1099: { ...prev.vendor1099, tax_year: e.target.value },
                        }))
                      }
                      InputLabelProps={{ shrink: true }}
                      InputProps={{ inputProps: { min: 2000, max: new Date().getFullYear() + 1 } }}
                      sx={{ maxWidth: 150 }}
                    />
                    <Button size="small" variant="contained" sx={primaryButtonSx} onClick={() => loadReports("vendor1099")}>
                      Refresh
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<Print />}
                      onClick={() => window.print()}
                      sx={reportPrintButtonSx(N)}
                    >
                      Print Report
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={handleExport1099Summary}
                      sx={reportPrintButtonSx(N)}
                    >
                      Export
                    </Button>
                  </Box>
                  {reportHasData.vendor1099 ? (
                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={headerCellStyle}>Vendor</TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Total Paid
                            </TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Payment Count
                            </TableCell>
                            <TableCell sx={headerCellStyle}>1099 Required</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {vendor1099Rows.map((row) => (
                            <TableRow
                              key={row.id}
                              sx={row.requires1099 ? { backgroundColor: "rgba(239,68,68,0.08)" } : undefined}
                            >
                              <TableCell>{row.vendor}</TableCell>
                              <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                {money(row.totalPaid)}
                              </TableCell>
                              <TableCell align="right">{row.paymentCount}</TableCell>
                              <TableCell>
                                <Chip
                                  size="small"
                                  label={row.requires1099 ? "yes" : "no"}
                                  sx={{
                                    fontWeight: 700,
                                    color: row.requires1099 ? STATUS.error.color : STATUS.success.color,
                                    backgroundColor: row.requires1099 ? STATUS.error.bg : STATUS.success.bg,
                                  }}
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow sx={{ backgroundColor: STATUS.info.bg }}>
                            <TableCell sx={{ fontWeight: 700 }}>
                              <Typography sx={{ fontSize: 13 }}>Summary</Typography>
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                              <Typography sx={{ color: "text.secondary", fontSize: 11 }}>Total 1099 Amount</Typography>
                              {money(vendor1099Amount)}
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                              <Typography sx={{ color: "text.secondary", fontSize: 11 }}>Total 1099 Vendors</Typography>
                              {vendor1099Count}
                            </TableCell>
                            <TableCell sx={{ color: "text.secondary", fontSize: 11 }}>—</TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    reportEmptyState()
                  )}
                </Box>
              ) : null}
              {activeReport === "budgetActual" ? (
                <Box>
                  <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                    <FormControl size="small" sx={{ minWidth: 260 }}>
                      <InputLabel>Budget</InputLabel>
                      <Select
                        value={String(reportFilters.budgetActual?.budget_id || "")}
                        label="Budget"
                        onChange={(e) =>
                          setReportFilters((prev) => ({
                            ...prev,
                            budgetActual: { ...prev.budgetActual, budget_id: e.target.value },
                          }))
                        }
                      >
                        {budgetPlans.length === 0 ? (
                          <MenuItem value="" disabled>
                            No budgets available
                          </MenuItem>
                        ) : (
                          budgetPlans.map((budget) => (
                            <MenuItem key={budget.id} value={String(budget.id)}>
                              {budget.name || budget.title || budget.label || `Budget ${budget.id}`}
                            </MenuItem>
                          ))
                        )}
                      </Select>
                    </FormControl>
                    <TextField
                      size="small"
                      label="From"
                      type="date"
                      value={reportFilters.budgetActual.date_from}
                      onChange={(e) =>
                        setReportFilters((prev) => ({
                          ...prev,
                          budgetActual: { ...prev.budgetActual, date_from: e.target.value },
                        }))
                      }
                      InputLabelProps={{ shrink: true }}
                    />
                    <TextField
                      size="small"
                      label="To"
                      type="date"
                      value={reportFilters.budgetActual.date_to}
                      onChange={(e) =>
                        setReportFilters((prev) => ({
                          ...prev,
                          budgetActual: { ...prev.budgetActual, date_to: e.target.value },
                        }))
                      }
                      InputLabelProps={{ shrink: true }}
                    />
                    {reportPropertySelect("budgetActual")}
                    <Button size="small" variant="contained" sx={primaryButtonSx} onClick={() => loadReports("budgetActual")}>
                      Refresh
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<Print />}
                      onClick={() => window.print()}
                      sx={reportPrintButtonSx(N)}
                    >
                      Print Report
                    </Button>
                  </Box>
                  {reportHasData.budgetActual ? (
                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={headerCellStyle}>Account</TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Budget
                            </TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Actual
                            </TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Variance ($)
                            </TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Variance (%)
                            </TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {budgetActualRows.map((row) => {
                            const varianceColor = row.variance >= 0 ? "error.main" : "success.main";
                            const progressPercent = Math.max(0, Math.min(100, row.progress || 0));
                            return (
                              <TableRow
                                key={row.id || row.account}
                                sx={{
                                  backgroundColor: varianceColor === "error.main" ? "rgba(239,68,68,0.06)" : "rgba(34,197,94,0.06)",
                                }}
                              >
                                <TableCell>{row.account}</TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                  {money(row.budget)}
                                </TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                  {money(row.actual)}
                                </TableCell>
                                <TableCell align="right" sx={{ fontFamily: "monospace", color: varianceColor }}>
                                  {money(row.variance)}
                                </TableCell>
                                <TableCell align="right">
                                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                    <LinearProgress
                                      variant="determinate"
                                      value={progressPercent}
                                      sx={{
                                        flex: 1,
                                        height: 8,
                                        borderRadius: 4,
                                        backgroundColor: n.borderSubtle,
                                        "& .MuiLinearProgress-bar": { backgroundColor: varianceColor },
                                      }}
                                    />
                                    <Typography
                                      sx={{ fontFamily: "monospace", fontSize: 12, color: varianceColor, minWidth: 54, textAlign: "right" }}
                                    >
                                      {formatPercentValue(row.variancePercent)}
                                    </Typography>
                                  </Box>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                            <TableRow>
                              <TableCell sx={{ fontWeight: 700 }}>Totals</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700, fontFamily: "monospace" }}>
                              {money(budgetActualTotals.budget)}
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700, fontFamily: "monospace" }}>
                              {money(budgetActualTotals.actual)}
                            </TableCell>
                              <TableCell
                                align="right"
                                sx={{ fontWeight: 700, fontFamily: "monospace", color: budgetActualTotals.variance >= 0 ? "error.main" : "success.main" }}
                              >
                                {money(budgetActualTotals.variance)}
                              </TableCell>
                              <TableCell align="right" sx={{ fontWeight: 700, fontFamily: "monospace" }}>
                                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                  <Typography
                                    sx={{
                                      fontFamily: "monospace",
                                      color: budgetActualTotals.variance >= 0 ? "error.main" : "success.main",
                                      minWidth: 54,
                                      textAlign: "right",
                                    }}
                                  >
                                    {formatPercentValue(budgetActualTotalsPercent)}
                                  </Typography>
                                  <LinearProgress
                                    variant="determinate"
                                    value={Math.max(
                                      0,
                                      Math.min(
                                        100,
                                        Math.abs(
                                          budgetActualTotals.budget
                                            ? (budgetActualTotals.actual / Math.abs(budgetActualTotals.budget)) * 100
                                            : 0
                                        )
                                      )
                                    )}
                                    sx={{
                                      flex: 1,
                                      height: 8,
                                      borderRadius: 4,
                                      backgroundColor: n.borderSubtle,
                                      "& .MuiLinearProgress-bar": {
                                        backgroundColor: budgetActualTotals.variance >= 0 ? "error.main" : "success.main",
                                      },
                                    }}
                                  />
                                </Box>
                              </TableCell>
                            </TableRow>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    reportEmptyState()
                  )}
                </Box>
              ) : null}
            {activeReport === "balance" ? (
              <Box>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                  <TextField
                    size="small"
                    label="As Of"
                    type="date"
                    value={reportFilters.balance.as_of}
                    onChange={(e) =>
                      setReportFilters((prev) => ({
                        ...prev,
                        balance: { ...prev.balance, as_of: e.target.value },
                      }))
                    }
                    InputLabelProps={{ shrink: true }}
                  />
                  {reportPropertySelect("balance")}
                  <Button size="small" variant="contained" sx={primaryButtonSx} onClick={() => loadReports("balance")}>
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Print />}
                    onClick={() => window.print()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Print Report
                  </Button>
                </Box>
                {reportHasData.balance ? (
                  <>
                    <Typography sx={{ mt: 1, fontWeight: 700 }}>Assets</Typography>
                    <TableContainer>
                      <Table size="small">
                        <TableBody>
                          {balanceAssetRows.map((line) => (
                            <TableRow key={line.account_id || line.id}>
                              <TableCell>{line.account_name || line.name}</TableCell>
                              <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                {money(line.balance || line.total || 0)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </>
                ) : (
                  reportEmptyState()
                )}
              </Box>
            ) : null}
            {activeReport === "cashflow" ? (
              <Box>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                  {reportPropertySelect("cashflow")}
                  <Button size="small" variant="contained" sx={primaryButtonSx} onClick={() => loadReports("cashflow")}>
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Print />}
                    onClick={() => window.print()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Print Report
                  </Button>
                </Box>
                {reportHasData.cashflow ? (
                  <Box sx={{ height: 240, mt: 1 }}>
                    <ResponsiveContainer>
                      <LineChart data={cashflowRows}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" />
                        <YAxis tickFormatter={(value) => `$${value.toLocaleString()}`} />
                        <RechartsTooltip />
                        <Line dataKey="income" stroke={debitColor} />
                        <Line dataKey="expenses" stroke={creditColor} />
                      </LineChart>
                    </ResponsiveContainer>
                  </Box>
                ) : (
                  reportEmptyState()
                )}
              </Box>
            ) : null}
            {activeReport === "trial" ? (
              <Box>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                  <TextField
                    size="small"
                    label="As Of"
                    type="date"
                    value={reportFilters.trial.as_of}
                    onChange={(e) =>
                      setReportFilters((prev) => ({
                        ...prev,
                        trial: { ...prev.trial, as_of: e.target.value },
                      }))
                    }
                    InputLabelProps={{ shrink: true }}
                  />
                  {reportPropertySelect("trial")}
                  <Button size="small" variant="contained" sx={primaryButtonSx} onClick={() => loadReports("trial")}>
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Print />}
                    onClick={() => window.print()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Print Report
                  </Button>
                </Box>
                {reportHasData.trial ? (
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell sx={headerCellStyle}>Account</TableCell>
                          <TableCell sx={headerCellStyle}>Debit</TableCell>
                          <TableCell sx={headerCellStyle}>Credit</TableCell>
                          <TableCell sx={headerCellStyle}>Net</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {trialRows.map((line) => {
                          const debit = parseNumber(line.total_debits ?? line.debit_total);
                          const credit = parseNumber(line.total_credits ?? line.credit_total);
                          const net = parseNumber(line.net_balance ?? line.balance ?? debit - credit);
                          return (
                            <TableRow key={line.account_id || line.id}>
                              <TableCell>{line.account_name || line.account?.name || "-"}</TableCell>
                              <TableCell align="right">{money(debit)}</TableCell>
                              <TableCell align="right">{money(credit)}</TableCell>
                              <TableCell align="right">{money(net)}</TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </TableContainer>
                ) : (
                  reportEmptyState()
                )}
              </Box>
            ) : null}
            {activeReport === "gl" ? (
              <Box>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                  {reportPropertySelect("gl")}
                  <Button size="small" onClick={() => loadReports("gl")} variant="contained" sx={primaryButtonSx}>
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Print />}
                    onClick={() => window.print()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Print Report
                  </Button>
                </Box>
                {reportHasData.gl ? (
                  <Box sx={{ mt: 1 }}>
                    {(glRows || []).map((section) => (
                      <Paper sx={{ mb: 1, p: 1 }} key={section.account_id || section.id}>
                        <Typography sx={{ fontWeight: 700, mb: 1 }}>
                          {section.account_name || section.account?.name}
                        </Typography>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell sx={headerCellStyle}>Date</TableCell>
                              <TableCell sx={headerCellStyle}>Memo</TableCell>
                              <TableCell sx={headerCellStyle} align="right">Debit</TableCell>
                              <TableCell sx={headerCellStyle} align="right">Credit</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {parseList(section.lines).map((line) => (
                              <TableRow key={line.id}>
                                <TableCell>{toDateStr(line.entry_date)}</TableCell>
                                <TableCell>{line.memo || "-"}</TableCell>
                                <TableCell align="right" sx={{ color: debitColor }}>
                                  {money(line.debit_amount)}
                                </TableCell>
                                <TableCell align="right" sx={{ color: creditColor }}>
                                  {money(line.credit_amount)}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </Paper>
                    ))}
                  </Box>
                ) : (
                  reportEmptyState()
                )}
              </Box>
            ) : null}
            {activeReport === "rent" ? (
              <Box>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                  {reportPropertySelect("rent")}
                  <TextField
                    size="small"
                    label="Month"
                    type="month"
                    value={reportFilters.rent?.month || ""}
                    onChange={(e) =>
                      setReportFilters((prev) => ({
                        ...prev,
                        rent: { ...prev.rent, month: e.target.value },
                      }))
                    }
                    InputLabelProps={{ shrink: true }}
                  />
                  <Button onClick={() => loadReports("rent")} size="small" variant="contained" sx={primaryButtonSx}>
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Print />}
                    onClick={() => window.print()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Print Report
                  </Button>
                </Box>
                {reportHasData.rent ? (
                  <TableContainer>
                    <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={headerCellStyle}>Property</TableCell>
                            <TableCell sx={headerCellStyle}>Unit</TableCell>
                            <TableCell sx={headerCellStyle}>Tenant</TableCell>
                            <TableCell sx={headerCellStyle}>Monthly Rent</TableCell>
                            <TableCell sx={headerCellStyle}>Charge Generated</TableCell>
                            <TableCell sx={headerCellStyle}>Charge Paid</TableCell>
                            <TableCell sx={headerCellStyle}>Outstanding Balance</TableCell>
                            <TableCell sx={headerCellStyle}>Last Payment Date</TableCell>
                            <TableCell sx={headerCellStyle}>Days Since Payment</TableCell>
                            <TableCell sx={headerCellStyle}>Balance Due</TableCell>
                            <TableCell sx={headerCellStyle}>Status</TableCell>
                          </TableRow>
                      </TableHead>
                      <TableBody>
                        {rentRows.map((row) => {
                          const last = row.last_payment_date || row.last_payment;
                          const hasLast = !!last;
                          const daysSince = hasLast
                            ? Math.max(0, Math.floor((Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24)))
                            : null;
                          const hasBalanceDue = row.balance_due !== null && row.balance_due !== undefined && String(row.balance_due).trim() !== "" && String(row.balance_due).trim() !== "-";
                          const balanceDue = hasBalanceDue ? parseNumber(row.balance_due) : null;
                          const chargeGenerated = Boolean(row.charge_generated);
                          const chargePaid = Boolean(row.charge_paid);
                          const outstandingBalance = parseNumber(row.outstanding_balance);
                          const status = rentStatus(daysSince, hasBalanceDue ? balanceDue : 0, row.monthly_rent);

                          return (
                            <TableRow key={row.id || row.lease_id || row.lease}>
                               <TableCell>{row.property_name || row.property?.name || row.property || "-"}</TableCell>
                              <TableCell>{row.unit_number || row.unit_name || row.unit || row.unit?.unit_number || "-"}</TableCell>
                              <TableCell>{row.tenant_name || row.tenant || "-"}</TableCell>
                              <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                                {money(row.monthly_rent)}
                              </TableCell>
                              <TableCell>
                                <Chip
                                  size="small"
                                  label={chargeGenerated ? "Generated" : "Not Generated"}
                                  sx={{
                                    backgroundColor: chargeGenerated ? STATUS.success.bg : n.muted,
                                    color: chargeGenerated ? STATUS.success.color : n.textTertiary,
                                  }}
                                />
                              </TableCell>
                              <TableCell>
                                <Chip
                                  size="small"
                                  label={chargeGenerated ? (chargePaid ? "Paid" : "Unpaid") : "-"}
                                  sx={{
                                    backgroundColor: chargeGenerated
                                      ? (chargePaid ? STATUS.success.bg : STATUS.error.bg)
                                      : n.muted,
                                    color: chargeGenerated ? (chargePaid ? STATUS.success.color : STATUS.error.color) : n.textTertiary,
                                  }}
                                />
                              </TableCell>
                              <TableCell
                                align="right"
                                sx={{
                                  fontFamily: "monospace",
                                  color: outstandingBalance > 0 ? STATUS.error.color : STATUS.success.color,
                                }}
                              >
                                {money(outstandingBalance)}
                              </TableCell>
                              <TableCell>
                                {hasLast ? (
                                  toDateStr(last)
                                ) : (
                                  <Typography sx={{ color: "text.secondary", fontStyle: "italic" }}>No payments</Typography>
                                )}
                              </TableCell>
                              <TableCell>
                                {daysSince === null ? <Typography sx={{ color: "text.secondary", fontStyle: "italic" }}>No payments</Typography> : daysSince}
                              </TableCell>
                              <TableCell
                                align="right"
                                sx={{
                                  fontFamily: "monospace",
                                  color: hasBalanceDue ? (balanceDue > 0 ? STATUS.error.color : STATUS.success.color) : "text.secondary",
                                }}
                              >
                                {hasBalanceDue ? money(balanceDue) : "-"}
                              </TableCell>
                              <TableCell>
                                <Chip size="small" label={status.label} sx={{ backgroundColor: status.backgroundColor, color: status.color }} />
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </TableContainer>
                ) : (
                  reportEmptyState()
                )}
              </Box>
            ) : null}
            {activeReport === "tax" ? (
              <Box>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                  <TextField
                    size="small"
                    label="Year"
                    type="number"
                    value={reportFilters.tax.year}
                    onChange={(e) =>
                      setReportFilters((prev) => ({ ...prev, tax: { ...prev.tax, year: e.target.value } }))
                    }
                    InputLabelProps={{ shrink: true }}
                    InputProps={{ inputProps: { min: 2000, max: 9999 } }}
                    sx={{ maxWidth: 140 }}
                  />
                  {reportPropertySelect("tax")}
                  <Button onClick={() => loadReports("tax")} size="small" variant="contained" sx={primaryButtonSx}>
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Print />}
                    onClick={() => window.print()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Print Report
                  </Button>
                </Box>
                {reportHasData.tax ? (
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell sx={headerCellStyle}>Category</TableCell>
                          <TableCell sx={headerCellStyle} align="right">Amount</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {taxRows.map((row) => (
                          <TableRow key={row.tax_category || row.id || row.category}>
                            <TableCell>{row.tax_category || row.category}</TableCell>
                            <TableCell align="right">{money(row.total || row.amount)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                ) : (
                  reportEmptyState()
                )}
              </Box>
            ) : null}
            {activeReport === "owner" ? (
              <Box>
                <Box sx={{ display: "flex", gap: 1, mb: 1, flexWrap: "wrap" }}>
                  <TextField
                    size="small"
                    type="date"
                    label="From"
                    value={reportFilters.owner.date_from}
                    onChange={(e) =>
                      setReportFilters((prev) => ({ ...prev, owner: { ...prev.owner, date_from: e.target.value } }))
                    }
                    InputLabelProps={{ shrink: true }}
                  />
                  <TextField
                    size="small"
                    type="date"
                    label="To"
                    value={reportFilters.owner.date_to}
                    onChange={(e) => setReportFilters((prev) => ({ ...prev, owner: { ...prev.owner, date_to: e.target.value } }))
                    }
                    InputLabelProps={{ shrink: true }}
                  />
                  {reportPropertySelect("owner")}
                  <Button size="small" variant="contained" sx={primaryButtonSx} onClick={() => loadReports("owner")}>
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Print />}
                    onClick={() => window.print()}
                    sx={reportPrintButtonSx(N)}
                  >
                    Print Report
                  </Button>
                </Box>
                {reportHasData.owner ? (
                  <TableContainer>
                    <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={headerCellStyle}>Property</TableCell>
                          <TableCell sx={headerCellStyle} align="right">Income</TableCell>
                          <TableCell sx={headerCellStyle} align="right">Expense</TableCell>
                          <TableCell sx={headerCellStyle} align="right">Net</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {ownerRows.map((statement) => {
                          const net =
                            parseNumber(statement.net_income || statement.net || 0) ||
                            (parseNumber(statement.total_income || 0) - parseNumber(statement.total_expense || 0));
                          return (
                            <TableRow key={statement.id || statement.property_id}>
                              <TableCell>{statement.property_name || statement.property || "-"}</TableCell>
                              <TableCell align="right">{money(statement.total_income || statement.income || 0)}</TableCell>
                              <TableCell align="right">{money(statement.total_expense || statement.expenses || 0)}</TableCell>
                              <TableCell align="right">{money(net)}</TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </TableContainer>
                ) : (
                  reportEmptyState()
                )}
              </Box>
            ) : null}
          </Paper>
        </Box>
      ) : null}

      {!loading && tab === 4 ? (
        <Paper>
          <TableContainer>
            <Table size="small">
                <TableHead>
                <TableRow>
                  <TableCell sx={headerCellStyle}>Property</TableCell>
                  <TableCell sx={headerCellStyle}>Unit</TableCell>
                  <TableCell sx={headerCellStyle}>Tenant</TableCell>
                  <TableCell sx={headerCellStyle}>Monthly Rent</TableCell>
                  <TableCell sx={headerCellStyle}>Charge Generated</TableCell>
                  <TableCell sx={headerCellStyle}>Charge Paid</TableCell>
                  <TableCell sx={headerCellStyle}>Outstanding Balance</TableCell>
                  <TableCell sx={headerCellStyle}>Last Payment Date</TableCell>
                  <TableCell sx={headerCellStyle}>Days Since Payment</TableCell>
                  <TableCell sx={headerCellStyle}>Balance Due</TableCell>
                    <TableCell sx={headerCellStyle}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {formattedRentRollRows.map((row) => (
                    <TableRow
                      key={row.id}
                      hover
                      sx={{
                        "& td": { fontFamily: "monospace", fontSize: 12 },
                        cursor: row.leaseId ? "pointer" : "default",
                      }}
                      onClick={() => {
                        if (row.leaseId) navigate(`/accounting/ledger/${row.leaseId}`);
                      }}
                    >
                      <TableCell>{row.propertyName}</TableCell>
                      <TableCell>{row.unit}</TableCell>
                      <TableCell>{row.tenant}</TableCell>
                      <TableCell>{money(row.monthlyRent)}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={row.chargeGenerated ? "Generated" : "Not Generated"}
                          sx={{
                            backgroundColor: row.chargeGenerated ? STATUS.success.bg : n.muted,
                            color: row.chargeGenerated ? STATUS.success.color : n.textTertiary,
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={row.chargeGenerated ? (row.chargePaid ? "Paid" : "Unpaid") : "-"}
                          sx={{
                            backgroundColor: row.chargeGenerated
                              ? (row.chargePaid ? STATUS.success.bg : STATUS.error.bg)
                              : n.muted,
                            color: row.chargeGenerated ? (row.chargePaid ? STATUS.success.color : STATUS.error.color) : n.textTertiary,
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ color: row.outstandingBalance > 0 ? "error.main" : "success.main" }}>
                        {money(row.outstandingBalance)}
                      </TableCell>
                      <TableCell>
                        {row.lastDateText ? row.lastDateText : <Typography sx={{ color: "text.secondary", fontStyle: "italic" }}>No payments</Typography>}
                      </TableCell>
                      <TableCell>
                        {row.daysSince === null ? <Typography sx={{ color: "text.secondary", fontStyle: "italic" }}>No payments</Typography> : row.daysSince}
                      </TableCell>
                      <TableCell sx={{ color: row.hasBalanceStyle }}>{row.balanceDisplay}</TableCell>
                      <TableCell>
                        <Chip size="small" label={row.status.label} sx={{ backgroundColor: row.status.backgroundColor, color: row.status.color }} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
            </Table>
          </TableContainer>
          <Divider />
          <Box sx={{ p: 1, display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", md: "repeat(4, 1fr)" } }}>
            <Card>
              <CardContent>
                <Typography variant="body2">Expected Rent</Typography>
                <Typography sx={{ fontWeight: 700 }}>{money(rentRoll.summary.total_expected_rent)}</Typography>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <Typography variant="body2">Collected Rent</Typography>
                <Typography sx={{ fontWeight: 700, color: "success.main" }}>{money(rentRoll.summary.total_collected_rent || rentRoll.summary.total_collected)}</Typography>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <Typography variant="body2">Outstanding</Typography>
                <Typography sx={{ fontWeight: 700, color: "error.main" }}>
                  {money(rentRoll.summary.total_outstanding_rent || rentRoll.summary.total_outstanding)}
                </Typography>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <Typography variant="body2">Collection Rate</Typography>
                <Typography sx={{ fontWeight: 700 }}>{summaryCollectionRate.toFixed(1)}%</Typography>
              </CardContent>
            </Card>
          </Box>
        </Paper>
      ) : null}

      {!loading && tab === 5 ? (
        <Paper sx={{ border: "1px solid", borderColor: N.borderSubtle, p: 1.5, borderRadius: "16px", bgcolor: N.surface }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1, gap: 1, flexWrap: "wrap" }}>
            <Button
              size="small"
              variant="contained"
              startIcon={<Add />}
              sx={primaryButtonSx}
              onClick={openBudgetCreateDialog}
            >
              + Create Budget
            </Button>
          </Box>
          <Paper variant="outlined" sx={{ overflowX: "auto" }}>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={headerCellStyle}>Name</TableCell>
                    <TableCell sx={headerCellStyle}>Fiscal Year</TableCell>
                    <TableCell sx={headerCellStyle}>Property</TableCell>
                    <TableCell sx={headerCellStyle}>Status</TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Annual Total
                    </TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Actions
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parseList(budgets).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} sx={{ textAlign: "center", color: "text.secondary" }}>
                        No budgets found.
                      </TableCell>
                    </TableRow>
                  ) : null}
                  {parseList(budgets).map((budget) => {
                    const propertyValue = budget.property || budget.property_id || budget.property_name;
                    return (
                      <TableRow key={budget.id} hover>
                        <TableCell>{budget.name || "-"}</TableCell>
                        <TableCell>{budget.fiscal_year || "-"}</TableCell>
                        <TableCell>
                          {propertyValue
                            ? propertyById[String(propertyValue)] || budget.property?.name || budget.property_name || "Property"
                            : "All Properties"}
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={budget.is_active ? "Active" : "Inactive"}
                            color={budget.is_active ? "success" : "default"}
                          />
                        </TableCell>
                        <TableCell align="right">{money(budgetTotal(budget))}</TableCell>
                        <TableCell align="right">
                          <Button size="small" onClick={() => openBudgetReport(budget)}>
                            Budget vs Actual
                          </Button>
                          <Button size="small" onClick={() => openBudgetEditDialog(budget)}>
                            Edit
                          </Button>
                          <Button size="small" color="error" onClick={() => openBudgetDeleteDialog(budget)}>
                            Delete
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Paper>
      ) : null}

      <Dialog
        fullScreen={isDialogMobile}
        open={showGenerateChargesDialog}
        onClose={closeGenerateRentChargesDialog}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>Generate Rent Charges</DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.2 }}>
          {generateChargesError ? <Alert severity="error">{generateChargesError}</Alert> : null}
          <TextField
            label="Month"
            type="month"
            size="small"
            value={generateChargesMonth}
            onChange={(e) => setGenerateChargesMonth(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ maxWidth: 220 }}
          />
          {generateChargesPayload ? (
            <Alert severity={generateChargesPayload.dry_run ? "info" : "success"}>
              Generated {parseNumber(generateChargesPayload.generated)} charges totaling {money(generateChargesPayload.total_amount)}.
              {parseNumber(generateChargesPayload.skipped) ? ` Skipped ${parseNumber(generateChargesPayload.skipped)}.` : ""}
              {parseNumber(generateChargesPayload.late_fees_created)
                ? ` Late fees created: ${parseNumber(generateChargesPayload.late_fees_created)} totaling ${money(generateChargesPayload.late_fees_total)}.`
                : ""}
            </Alert>
          ) : null}
          {generateChargeRows.length > 0 ? (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={headerCellStyle}>Property</TableCell>
                    <TableCell sx={headerCellStyle}>Unit</TableCell>
                    <TableCell sx={headerCellStyle}>Tenant</TableCell>
                    <TableCell sx={headerCellStyle} align="right">Amount</TableCell>
                    <TableCell sx={headerCellStyle}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {generateChargeRows.map((row) => (
                    <TableRow key={`${row.lease_id}-${row.charge_key}`}>
                      <TableCell>{row.property || "-"}</TableCell>
                      <TableCell>{row.unit || "-"}</TableCell>
                      <TableCell>{row.tenant_name || "-"}</TableCell>
                      <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                        {money(row.amount)}
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={row.status || "-"} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <Typography sx={{ color: "text.secondary" }}>
              Preview to see charges for the selected month.
            </Typography>
          )}
          {generateLateFeeRows.length > 0 ? (
            <Box sx={{ display: "grid", gap: 0.8 }}>
              <Typography sx={{ fontWeight: 700 }}>Late Fees</Typography>
              {generateLateFeeRows.map((row) => (
                <Typography key={`${row.lease_id}-${row.late_fee_key}`} sx={{ fontSize: 12, color: "text.secondary" }}>
                  {row.property} Unit {row.unit} - {row.tenant_name}: {money(row.late_fee_amount)} ({row.status})
                </Typography>
              ))}
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeGenerateRentChargesDialog}>Close</Button>
          <Button
            variant="outlined"
            onClick={() => runGenerateRentCharges(true)}
            disabled={generateChargesBusy}
          >
            {generateChargesBusy ? "Working..." : "Preview"}
          </Button>
          <Button
            variant="contained"
            sx={primaryButtonSx}
            onClick={() => runGenerateRentCharges(false)}
            disabled={generateChargesBusy}
          >
            {generateChargesBusy ? "Working..." : "Generate"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        fullScreen={isDialogMobile}
        open={showLateFeesDialog}
        onClose={closeLateFeesDialog}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>Apply Late Fees</DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.2 }}>
          {lateFeesError ? <Alert severity="error">{lateFeesError}</Alert> : null}
          <TextField
            label="Month"
            type="month"
            size="small"
            value={lateFeesMonth}
            onChange={(e) => setLateFeesMonth(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ maxWidth: 220 }}
          />
          {lateFeesPayload ? (
            <Alert severity={lateFeesPayload.dry_run ? "info" : "success"}>
              {lateFeesPayload.dry_run
                ? `Preview: ${parseNumber(lateFeesPayload.applied)} leases would be charged ${money(lateFeesPayload.total_fees)} in late fees.`
                : `Applied ${money(lateFeesPayload.total_fees)} in late fees to ${parseNumber(lateFeesPayload.applied)} leases.`}
              {parseNumber(lateFeesPayload.skipped_paid)
                ? ` Skipped paid leases: ${parseNumber(lateFeesPayload.skipped_paid)}.`
                : ""}
            </Alert>
          ) : null}
          {lateFeeRows.length > 0 ? (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={headerCellStyle}>Property</TableCell>
                    <TableCell sx={headerCellStyle}>Unit</TableCell>
                    <TableCell sx={headerCellStyle}>Tenant</TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Rent
                    </TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Paid
                    </TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Late Fee
                    </TableCell>
                    <TableCell sx={headerCellStyle}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {lateFeeRows.map((row, index) => (
                    <TableRow key={`${row.lease_id || "lease"}-${index}`}>
                      <TableCell>{row.property || "-"}</TableCell>
                      <TableCell>{row.unit || "-"}</TableCell>
                      <TableCell>{row.tenant_name || "-"}</TableCell>
                      <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                        {money(row.rent)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                        {money(row.paid)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                        {row.fee_amount !== undefined ? money(row.fee_amount) : "-"}
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={row.status || "-"} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <Typography sx={{ color: "text.secondary" }}>
              Preview to see which leases would receive late fees.
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeLateFeesDialog}>Close</Button>
          <Button variant="outlined" onClick={() => runLateFees(true)} disabled={lateFeesBusy}>
            {lateFeesBusy ? "Working..." : "Preview"}
          </Button>
          <Button
            variant="contained"
            sx={primaryButtonSx}
            onClick={() => runLateFees(false)}
            disabled={lateFeesBusy}
          >
            {lateFeesBusy ? "Working..." : "Apply Late Fees"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showReconcileStart} onClose={closeReconcileStart} fullWidth maxWidth="sm">
        <DialogTitle>Start Reconciliation</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1, pt: 1 }}>
          {reconciliationError ? <Alert severity="error">{reconciliationError}</Alert> : null}
          {reconciliationAccounts.length === 0 ? (
            <Alert severity="warning">
              No eligible asset accounts are available. Create or reopen an asset account in Chart of Accounts before reconciling.
            </Alert>
          ) : null}
          <FormControl fullWidth size="small">
            <InputLabel>Bank Account</InputLabel>
            <Select
              value={reconciliationForm.account_id}
              label="Bank Account"
              onChange={(e) =>
                setReconciliationForm((prev) => ({ ...prev, account_id: e.target.value }))
              }
            >
              {reconciliationAccounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.account_code ? `${account.account_code} ${coaSeparator} ` : ""}
                  {account.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            size="small"
            type="date"
            label="Start Date"
            value={reconciliationForm.start_date}
            onChange={(e) =>
              setReconciliationForm((prev) => ({ ...prev, start_date: e.target.value }))
            }
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            size="small"
            type="date"
            label="End Date"
            value={reconciliationForm.end_date}
            onChange={(e) => setReconciliationForm((prev) => ({ ...prev, end_date: e.target.value }))}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            size="small"
            type="number"
            label="Statement Ending Balance"
            value={reconciliationForm.statement_ending_balance}
            onChange={(e) =>
              setReconciliationForm((prev) => ({ ...prev, statement_ending_balance: e.target.value }))
            }
            InputProps={{
              startAdornment: <InputAdornment position="start">$</InputAdornment>,
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeReconcileStart}>Cancel</Button>
          <Button
            variant="contained"
            sx={primaryButtonSx}
            onClick={startReconciliation}
            disabled={reconciliationLoading || reconciliationAccounts.length === 0}
          >
            {reconciliationLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            Start Reconciliation
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile}
        open={showReconciliationWorkspace}
        onClose={closeReconciliationWorkspace}
        fullWidth
        maxWidth="xl"
        PaperProps={{ sx: { maxHeight: "94vh" } }}
      >
        <DialogTitle>Reconciliation Workspace</DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.5 }}>
          {reconciliationError ? <Alert severity="error">{reconciliationError}</Alert> : null}
          {!reconciliationHasData ? (
            <Alert severity="info">No reconciliation loaded.</Alert>
          ) : null}
            {reconciliationHasData ? (
              <>
                <Paper variant="outlined" sx={{ p: 1.2, display: "grid", gap: 0.8 }}>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    Reconciliation #{activeReconciliation.id} · {activeReconciliation.status}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    Statement Balance: {money(reconciliationSummary.statementBalance)} | Book Balance:{" "}
                    {money(reconciliationSummary.bookBalance)}
                  </Typography>
                <Typography
                  sx={{
                    fontWeight: 700,
                    color: reconciliationSummary.isBalanced ? "success.main" : "error.main",
                    fontFamily: "monospace",
                  }}
                >
                  Difference: {formatMoneyWithSign(reconciliationSummary.difference)}
                </Typography>
                  <Typography variant="body2">
                    Matched: {reconciliationSummary.matchedCount} | Bank Unmatched:{" "}
                    {reconciliationSummary.unmatchedBankCount} | Book Unmatched:{" "}
                    {reconciliationSummary.unmatchedBookCount}
                  </Typography>
                  {activeReconciliation?.notes ? (
                    <Typography
                      variant="body2"
                      sx={{ color: "text.secondary", fontFamily: "monospace", whiteSpace: "pre-wrap" }}
                    >
                      Notes: {activeReconciliation.notes}
                    </Typography>
                  ) : null}
                  <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                  <Button
                    size="small"
                    variant="contained"
                    sx={primaryButtonSx}
                    onClick={reloadActiveReconciliation}
                    disabled={reconciliationLoading}
                  >
                    {reconciliationLoading ? <CircularProgress size={14} sx={{ mr: 1 }} /> : <Refresh fontSize="small" />}
                    Refresh
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    sx={{ bgcolor: "primary.main" }}
                    onClick={handleReconcileAutoMatch}
                    disabled={!canAutoMatch || reconciliationLoading}
                  >
                    {reconciliationLoading ? <CircularProgress size={14} sx={{ mr: 1 }} /> : null}
                    Auto-Match
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    sx={{ bgcolor: reconciliationSummary.isBalanced ? "success.main" : "text.disabled" }}
                    color={reconciliationSummary.isBalanced ? "success" : "inherit"}
                    disabled={!reconciliationSummary.isBalanced || reconciliationLoading || reconciliationIsCompleted}
                    onClick={handleReconcileComplete}
                  >
                    {reconciliationLoading ? <CircularProgress size={14} sx={{ mr: 1 }} /> : null}
                    Complete
                  </Button>
                </Box>
              </Paper>

              <Paper variant="outlined" sx={{ p: 1 }}>
                <Typography sx={{ fontWeight: 700, mb: 1 }}>Matching Actions</Typography>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                    <Button
                      size="small"
                      variant="contained"
                      sx={{ bgcolor: "success.main" }}
                      disabled={!canMatchSelection || reconciliationLoading || reconciliationIsCompleted}
                      onClick={handleReconcileMatch}
                    >
                      {reconciliationLoading ? <CircularProgress size={14} sx={{ mr: 1 }} /> : null}
                      Match Selected
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      sx={{ bgcolor: "warning.main" }}
                      disabled={!canExcludeSelection || reconciliationLoading || reconciliationIsCompleted}
                      onClick={handleReconcileExclude}
                    >
                      {reconciliationLoading ? <CircularProgress size={14} sx={{ mr: 1 }} /> : null}
                      Exclude
                    </Button>
                </Box>
              </Paper>

              <Grid container spacing={1.5}>
                <Grid item xs={12} md={6}>
                  <Paper variant="outlined" sx={{ p: 1 }}>
                    <Typography sx={{ mb: 1, fontWeight: 700 }}>
                      Bank Transactions ({reconciliationSummary.unmatchedBankCount} unmatched)
                    </Typography>
                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={headerCellStyle}></TableCell>
                            <TableCell sx={headerCellStyle}>Date</TableCell>
                            <TableCell sx={headerCellStyle}>Description</TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Amount
                            </TableCell>
                            <TableCell sx={headerCellStyle}>Status</TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Actions
                            </TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                            {reconciliationBankRowsCount === 0 ? (
                              <TableRow>
                                <TableCell colSpan={5} sx={{ textAlign: "center", color: "text.secondary" }}>
                                  No bank rows to reconcile for this date range.
                                </TableCell>
                              </TableRow>
                            ) : null}
                          {reconciliationBankRows.map((row) => {
                            const rowId = String(row.id || row.imported_transaction || "");
                            const rowMatch = reconMatchByBank[rowId];
                            const isMatched = Boolean(rowMatch);
                            const isExcluded = rowMatch?.match_type === "excluded";
                            return (
                              <TableRow key={rowId} sx={{ opacity: isMatched ? 0.8 : 1 }}>
                                <TableCell>
                                  <Checkbox
                                    checked={reconBankSelection.includes(rowId)}
                                    disabled={isMatched}
                                    onChange={() => {
                                      if (isMatched) return;
                                      toggleReconBankSelection(rowId);
                                    }}
                                  />
                                  {isMatched ? <CheckCircle color="success" fontSize="small" sx={{ ml: 0.4 }} /> : null}
                                </TableCell>
                                <TableCell>{toDateStr(row.date || row.entry_date || row.transaction_date)}</TableCell>
                                <TableCell>{row.description || row.memo || "-"}</TableCell>
                                <TableCell align="right">{renderReconAmount(parseNumber(row.amount || 0))}</TableCell>
                                <TableCell>
                                  {isMatched ? (
                                    <Chip
                                      size="small"
                                      color={isExcluded ? "default" : "success"}
                                      label={isExcluded ? "Excluded" : "Matched"}
                                    />
                                  ) : (
                                    <Chip size="small" label="Unmatched" />
                                  )}
                                </TableCell>
                                <TableCell align="right">
                                  {isMatched ? (
                                    <Button
                                      size="small"
                                      onClick={() => handleReconcileUnmatch(rowMatch.id)}
                                      disabled={reconciliationLoading || reconciliationIsCompleted}
                                    >
                                      Unmatch
                                    </Button>
                                  ) : null}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Paper>
                </Grid>
                <Grid item xs={12} md={6}>
                  <Paper variant="outlined" sx={{ p: 1 }}>
                    <Typography sx={{ mb: 1, fontWeight: 700 }}>
                      Book Entries ({reconciliationSummary.unmatchedBookCount} unmatched)
                    </Typography>
                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={headerCellStyle}></TableCell>
                            <TableCell sx={headerCellStyle}>Date</TableCell>
                            <TableCell sx={headerCellStyle}>Memo</TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Amount
                            </TableCell>
                            <TableCell sx={headerCellStyle} align="right">
                              Actions
                            </TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                            {reconciliationBookRowsCount === 0 ? (
                              <TableRow>
                                <TableCell colSpan={5} sx={{ textAlign: "center", color: "text.secondary" }}>
                                  No book lines to reconcile for this date range.
                                </TableCell>
                              </TableRow>
                            ) : null}
                          {reconciliationBookRows.map((line) => {
                            const rowId = String(line.id || line.journal_entry_line || "");
                            const rowMatch = reconMatchByBookLine[rowId];
                            const isMatched = Boolean(rowMatch);
                            const amount = parseNumber(line.debit_amount) - parseNumber(line.credit_amount);
                            return (
                              <TableRow key={rowId} sx={{ opacity: isMatched ? 0.8 : 1 }}>
                                <TableCell>
                                  <Checkbox
                                    checked={reconBookSelection.includes(rowId)}
                                    disabled={isMatched}
                                    onChange={() => {
                                      if (isMatched) return;
                                      toggleReconBookSelection(rowId);
                                    }}
                                  />
                                  {isMatched ? <CheckCircle color="success" fontSize="small" sx={{ ml: 0.4 }} /> : null}
                                </TableCell>
                                <TableCell>{toDateStr(line.entry_date || line.date || line.transaction_date)}</TableCell>
                                <TableCell>{line.memo || line.description || line.journal_entry?.memo || "-"}</TableCell>
                                <TableCell align="right">{renderReconAmount(amount)}</TableCell>
                                <TableCell align="right">
                                  {isMatched ? (
                                    <Button
                                      size="small"
                                      onClick={() => handleReconcileUnmatch(rowMatch.id)}
                                      disabled={reconciliationLoading || reconciliationIsCompleted}
                                    >
                                      Unmatch
                                    </Button>
                                  ) : null}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Paper>
                </Grid>
              </Grid>
            </>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeReconciliationWorkspace}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showImportDialog} onClose={closeImportDialog} fullWidth maxWidth="md">
        <DialogTitle>Import Transactions</DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.4 }}>
          <Stepper activeStep={importStep} alternativeLabel>
            {importSteps.map((label) => (
              <Step key={label}>
                <StepLabel>{label}</StepLabel>
              </Step>
            ))}
          </Stepper>
          {importError ? <Alert severity="error">{importError}</Alert> : null}

          {importStep === 0 ? (
            <Box sx={{ display: "grid", gap: 1 }}>
              <Typography variant="body2" color="text.secondary">
                Upload a CSV bank statement to begin.
              </Typography>
              <Button component="label" variant="outlined" color="inherit">
                Choose CSV File
                <input
                  type="file"
                  accept=".csv,text/csv"
                  hidden
                  onChange={(e) => setImportUploadFile((e.target.files || [])[0] || null)}
                />
              </Button>
              {importUploadFile ? (
                <Typography variant="body2" sx={{ fontFamily: "monospace" }}>
                  {importUploadFile.name}
                </Typography>
              ) : null}
              <Button
                size="small"
                variant="contained"
                sx={primaryButtonSx}
                disabled={!importUploadFile || importLoading}
                onClick={handleUploadImport}
              >
                {importLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
                Upload &amp; Continue
              </Button>
            </Box>
          ) : null}

          {importStep === 1 ? (
            <Box sx={{ display: "grid", gap: 1 }}>
              <Alert severity="info">
                Detected columns: {importDetectedHeaders.length ? importDetectedHeaders.join(", ") : "No headers detected"}
              </Alert>
              <FormControl size="small">
                <InputLabel>Date column</InputLabel>
                <Select
                  value={importMapping.date_column}
                  label="Date column"
                  onChange={(e) => setImportMapping((prev) => ({ ...prev, date_column: e.target.value }))}
                >
                  <MenuItem value="">Select</MenuItem>
                  {importDetectedHeaders.map((header) => (
                    <MenuItem key={header} value={header}>
                      {header}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small">
                <InputLabel>Description column</InputLabel>
                <Select
                  value={importMapping.description_column}
                  label="Description column"
                  onChange={(e) => setImportMapping((prev) => ({ ...prev, description_column: e.target.value }))}
                >
                  <MenuItem value="">Select</MenuItem>
                  {importDetectedHeaders.map((header) => (
                    <MenuItem key={header} value={header}>
                      {header}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small">
                <InputLabel>Amount column</InputLabel>
                <Select
                  value={importMapping.amount_column}
                  label="Amount column"
                  onChange={(e) => setImportMapping((prev) => ({ ...prev, amount_column: e.target.value }))}
                >
                  <MenuItem value="">Select</MenuItem>
                  {importDetectedHeaders.map((header) => (
                    <MenuItem key={header} value={header}>
                      {header}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small">
                <InputLabel>Reference column</InputLabel>
                <Select
                  value={importMapping.reference_column}
                  label="Reference column"
                  onChange={(e) => setImportMapping((prev) => ({ ...prev, reference_column: e.target.value }))}
                >
                  <MenuItem value="">None</MenuItem>
                  {importDetectedHeaders.map((header) => (
                    <MenuItem key={header} value={header}>
                      {header}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Box sx={{ display: "flex", gap: 1 }}>
                <Button
                  size="small"
                  onClick={() => setImportStep(0)}
                  disabled={importLoading}
                >
                  Back
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  sx={primaryButtonSx}
                  disabled={
                    importLoading ||
                    !importMapping.date_column ||
                    !importMapping.description_column ||
                    !importMapping.amount_column
                  }
                  onClick={handleConfirmImportMapping}
                >
                  {importLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
                  Confirm Mapping
                </Button>
              </Box>
            </Box>
          ) : null}

          {importStep === 2 ? (
            <Box sx={{ display: "grid", gap: 1 }}>
                <Alert severity="info">
                  Parsed {importSummary.created} rows, skipped {importSummary.skipped}, duplicates {importSummary.duplicates}
                  {importSummary.auto_classified ? `, auto-classified ${importSummary.auto_classified}` : ", auto-classified 0"}
                </Alert>
              {importBookingSummary ? (
                <Alert severity="success">
                  Booked {importBookingSummary.booked} rows for {formatSignedMoney(importBookingSummary.total || 0)}
                </Alert>
              ) : null}

              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Review and classify each row, then approve and post into journal entries.
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={
                        parseList(importRows).length > 0 &&
                        parseList(importRows).every((row) => importSelectedRows.includes(String(row.id)))
                      }
                      onChange={toggleAllImportRows}
                    />
                  }
                    label="Select all"
                />
                <FormControl size="small" sx={{ minWidth: 240 }}>
                  <InputLabel>Default category</InputLabel>
                  <Select
                    value={importBulkCategory}
                    label="Default category"
                    onChange={(e) => setImportBulkCategory(e.target.value)}
                  >
                    <MenuItem value="">No category</MenuItem>
                    {allPostingAccounts.map((account) => (
                      <MenuItem key={account.id} value={String(account.id)}>
                        {account.account_code ? `${account.account_code} ` : ""}
                        {account.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Button
                  size="small"
                  variant="contained"
                  sx={primaryButtonSx}
                  disabled={importLoading || importSelectedRows.length === 0}
                  onClick={handleBulkApprove}
                >
                  {importLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
                  Approve Selected
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  sx={{ bgcolor: "success.main" }}
                  disabled={importLoading || !parseList(importRows).some((row) => row.status === "approved")}
                  onClick={handleBookImport}
                >
                  {importLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
                  Book All Approved
                </Button>
              </Box>
              {importRows.length === 0 ? (
                <Typography>No rows to review yet.</Typography>
              ) : (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={headerCellStyle}>Select</TableCell>
                        <TableCell sx={headerCellStyle}>Date</TableCell>
                        <TableCell sx={headerCellStyle}>Description</TableCell>
                        <TableCell sx={headerCellStyle} align="right">
                          Amount
                        </TableCell>
                           <TableCell sx={headerCellStyle}>Category</TableCell>
                            <TableCell sx={headerCellStyle}>Property</TableCell>
                            <TableCell sx={headerCellStyle}>Status</TableCell>
                            <TableCell sx={headerCellStyle}>Actions</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {parseList(importRows).map((row) => (
                        <TableRow
                          key={row.id}
                          sx={row.is_duplicate ? { bgcolor: STATUS.warning.bg } : undefined}
                        >
                          <TableCell>
                            <Checkbox
                              checked={importSelectedRows.includes(String(row.id))}
                              onChange={() => toggleImportRowSelection(row.id)}
                              disabled={row.status === "booked"}
                            />
                          </TableCell>
                          <TableCell>{toDateStr(row.date)}</TableCell>
                          <TableCell>{row.description || "-"}</TableCell>
                          <TableCell align="right" sx={{ color: parseNumber(row.amount) < 0 ? "error.main" : "success.main", fontFamily: "monospace" }}>
                            {formatSignedMoney(row.amount)}
                          </TableCell>
                          <TableCell>
                            <FormControl size="small" fullWidth>
                              <InputLabel>Category</InputLabel>
                              <Select
                                value={String(row.category || "")}
                                label="Category"
                                onChange={(e) => setImportRowCategory(row.id, e.target.value)}
                                disabled={row.status === "booked"}
                              >
                                <MenuItem value="">None</MenuItem>
                                {allPostingAccounts.map((account) => (
                                  <MenuItem key={account.id} value={String(account.id)}>
                                    {account.account_code ? `${account.account_code} ` : ""}
                                    {account.name}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                            {autoClassifiedIds.has(String(row.id)) ? (
                              <Chip size="small" label="Auto" color="primary" variant="outlined" sx={{ mt: 0.5, fontSize: 11 }} />
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <FormControl size="small" fullWidth>
                              <InputLabel>Property</InputLabel>
                              <Select
                                value={String(row.property_link || "")}
                                label="Property"
                                onChange={(e) => setImportRowProperty(row.id, e.target.value)}
                                disabled={row.status === "booked"}
                              >
                                <MenuItem value="">None</MenuItem>
                                {properties.map((property) => (
                                  <MenuItem key={property.id} value={String(property.id)}>
                                    {property.name}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={row.status || "pending"}
                              color={
                                row.status === "booked"
                                  ? "success"
                                  : row.status === "approved"
                                    ? "info"
                                    : "default"
                              }
                              size="small"
                            />
                            {row.is_duplicate ? (
                              <Chip
                                size="small"
                                label="Possible duplicate"
                                color="warning"
                                sx={{ ml: 0.6, mt: 0.6 }}
                              />
                            ) : null}
                          </TableCell>
                            <TableCell>
                              <Tooltip title="Create Rule">
                                <IconButton size="small" onClick={() => createRuleFromRow(row)}>
                                  <Rule fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Button
                                size="small"
                                onClick={() => setImportRowStatus(row.id, "approved")}
                              disabled={row.status === "approved" || row.status === "booked"}
                            >
                              Approve
                            </Button>
                              <Button
                                size="small"
                                color="warning"
                                onClick={() => setImportRowStatus(row.id, "skipped")}
                              disabled={row.status === "booked"}
                            >
                              Skip
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeImportDialog}>Close</Button>
          {importStep === 2 ? (
            <Button onClick={() => setImportStep(1)} disabled={importLoading}>
              Back
            </Button>
          ) : null}
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showRuleManager} onClose={closeRuleManager} fullWidth maxWidth="lg">
        <DialogTitle>Classification Rules</DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.2 }}>
          {ruleError ? <Alert severity="error">{ruleError}</Alert> : null}
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Typography variant="body2" color="text.secondary">
              Create, update, and test classification rules for imported transactions.
            </Typography>
            <Button size="small" variant="contained" onClick={() => openRuleFormForCreate()} sx={primaryButtonSx}>
              Add Rule
            </Button>
          </Box>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={headerCellStyle}>Match Field</TableCell>
                  <TableCell sx={headerCellStyle}>Match Type</TableCell>
                  <TableCell sx={headerCellStyle}>Pattern</TableCell>
                  <TableCell sx={headerCellStyle}>Category</TableCell>
                  <TableCell sx={headerCellStyle}>Property</TableCell>
                  <TableCell sx={headerCellStyle} align="right">
                    Priority
                  </TableCell>
                  <TableCell sx={headerCellStyle}>Active</TableCell>
                  <TableCell sx={headerCellStyle} align="right">
                    Actions
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {parseList(classificationRules).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} sx={{ color: "text.secondary", textAlign: "center" }}>
                      No rules yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  parseList(classificationRules).map((rule) => (
                    <TableRow key={rule.id} hover>
                      <TableCell>{ruleMatchFieldLabel[rule.match_field] || rule.match_field}</TableCell>
                      <TableCell>{ruleMatchTypeLabel[rule.match_type] || rule.match_type}</TableCell>
                      <TableCell>{rule.match_value}</TableCell>
                      <TableCell>{rule.category_name || rule.category || "-"}</TableCell>
                      <TableCell>{rule.property_name || "-"}</TableCell>
                      <TableCell align="right">{rule.priority}</TableCell>
                      <TableCell>{rule.is_active ? "Active" : "Inactive"}</TableCell>
                      <TableCell align="right">
                        <IconButton size="small" onClick={() => openRuleFormForEdit(rule)}>
                          <Edit fontSize="small" />
                        </IconButton>
                        <IconButton size="small" color="error" onClick={() => removeRule(rule.id)} disabled={ruleManagementLoading}>
                          <Delete fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRuleManager}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showRuleForm} onClose={closeRuleForm} fullWidth maxWidth="sm">
        <DialogTitle>{editingRuleId ? "Edit Rule" : "Create Rule"}</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, mt: 0.5 }}>
          {ruleError ? <Alert severity="error">{ruleError}</Alert> : null}
          <FormControl size="small">
            <InputLabel>Match Field</InputLabel>
            <Select
              value={ruleForm.match_field}
              label="Match Field"
              onChange={(e) => setRuleForm((prev) => ({ ...prev, match_field: e.target.value }))}
            >
              <MenuItem value="description">Description</MenuItem>
              <MenuItem value="reference">Reference</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel>Match Type</InputLabel>
            <Select
              value={ruleForm.match_type}
              label="Match Type"
              onChange={(e) => setRuleForm((prev) => ({ ...prev, match_type: e.target.value }))}
            >
              <MenuItem value="contains">Contains</MenuItem>
              <MenuItem value="starts_with">Starts With</MenuItem>
              <MenuItem value="exact">Exact Match</MenuItem>
            </Select>
          </FormControl>
          <TextField
            label="Pattern"
            size="small"
            value={ruleForm.match_value}
            onChange={(e) => setRuleForm((prev) => ({ ...prev, match_value: e.target.value }))}
          />
          <FormControl size="small">
            <InputLabel>Category</InputLabel>
            <Select
              value={ruleForm.category}
              label="Category"
              onChange={(e) => setRuleForm((prev) => ({ ...prev, category: e.target.value }))}
            >
              <MenuItem value="">Select category</MenuItem>
              {allPostingAccounts
                .filter((account) => account.account_type && !account.is_header)
                .map((account) => (
                  <MenuItem key={account.id} value={String(account.id)}>
                    {account.account_code ? `${account.account_code} ` : ""}
                    {account.name}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel>Property</InputLabel>
            <Select
              value={ruleForm.property_link}
              label="Property"
              onChange={(e) => setRuleForm((prev) => ({ ...prev, property_link: e.target.value }))}
            >
              <MenuItem value="">No property</MenuItem>
              {properties.map((property) => (
                <MenuItem key={property.id} value={String(property.id)}>
                  {property.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Priority"
            type="number"
            size="small"
            value={ruleForm.priority}
            onChange={(e) =>
              setRuleForm((prev) => ({ ...prev, priority: Number(e.target.value === "" ? 0 : e.target.value) }))
            }
          />
          <FormControlLabel
            control={
              <Switch checked={Boolean(ruleForm.is_active)} onChange={(e) => setRuleForm((prev) => ({ ...prev, is_active: e.target.checked }))} />
            }
            label="Active"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRuleForm}>Cancel</Button>
          <Button variant="contained" sx={primaryButtonSx} onClick={saveRule} disabled={ruleLoading}>
            {ruleLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showRecurringManager} onClose={closeRecurringManager} fullWidth maxWidth="lg">
        <DialogTitle>{showRecurringForm ? (editingRecurringId ? "Edit Recurring Transaction" : "Create Recurring Transaction") : "Recurring Transactions"}</DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.2 }}>
          {recurringMessage ? <Alert severity="success">{recurringMessage}</Alert> : null}
          {showRecurringForm ? (
            <>
              <Typography variant="body2" color="text.secondary">
                Quick setup ideas:
              </Typography>
              <Box sx={{ display: "grid", gap: 0.5, mb: 0.5 }}>
                {recurringQuickPresets.map((preset) => (
                  <Typography key={preset.label} variant="body2" sx={{ color: "text.secondary" }}>
                    {`${preset.label}: ${preset.debit_account_name} ? ${preset.credit_account_name}`}
                  </Typography>
                ))}
              </Box>
              {recurringFormError ? <Alert severity="error">{recurringFormError}</Alert> : null}
              <TextField
                label="Name"
                size="small"
                value={recurringForm.name}
                onChange={(e) => setRecurringForm((prev) => ({ ...prev, name: e.target.value }))}
              />
              <TextField
                label="Description"
                size="small"
                value={recurringForm.description}
                onChange={(e) => setRecurringForm((prev) => ({ ...prev, description: e.target.value }))}
              />
              <FormControl size="small">
                <InputLabel>Frequency</InputLabel>
                <Select
                  value={recurringForm.frequency}
                  label="Frequency"
                  onChange={(e) => setRecurringForm((prev) => ({ ...prev, frequency: e.target.value }))}
                >
                  {Object.entries(recurringFrequencyLabels).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      {label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                label="Amount"
                size="small"
                type="number"
                value={recurringForm.amount}
                onChange={(e) => setRecurringForm((prev) => ({ ...prev, amount: e.target.value }))}
                InputProps={{
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                }}
              />
              <FormControl size="small">
                <InputLabel>Debit Account</InputLabel>
                <Select
                  value={recurringForm.debit_account}
                  label="Debit Account"
                  onChange={(e) => setRecurringForm((prev) => ({ ...prev, debit_account: e.target.value }))}
                >
                  <MenuItem value="">Select account</MenuItem>
                  {recurringPostingAccounts.map((account) => (
                    <MenuItem key={account.id} value={String(account.id)}>
                      {formatAccountWithCode(account)}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small">
                <InputLabel>Credit Account</InputLabel>
                <Select
                  value={recurringForm.credit_account}
                  label="Credit Account"
                  onChange={(e) => setRecurringForm((prev) => ({ ...prev, credit_account: e.target.value }))}
                >
                  <MenuItem value="">Select account</MenuItem>
                  {recurringPostingAccounts.map((account) => (
                    <MenuItem key={account.id} value={String(account.id)}>
                      {formatAccountWithCode(account)}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small">
                <InputLabel>Property</InputLabel>
                <Select
                  value={recurringForm.property}
                  label="Property"
                  onChange={(e) => setRecurringForm((prev) => ({ ...prev, property: e.target.value }))}
                >
                  <MenuItem value="">None</MenuItem>
                  {properties.map((property) => (
                    <MenuItem key={property.id} value={String(property.id)}>
                      {property.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                label="Start Date"
                type="date"
                size="small"
                value={recurringForm.start_date}
                onChange={(e) => setRecurringForm((prev) => ({ ...prev, start_date: e.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                label="End Date"
                type="date"
                size="small"
                value={recurringForm.end_date}
                onChange={(e) => setRecurringForm((prev) => ({ ...prev, end_date: e.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                label="Next Run Date"
                type="date"
                size="small"
                value={recurringForm.next_run_date}
                onChange={(e) => setRecurringForm((prev) => ({ ...prev, next_run_date: e.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(recurringForm.is_active)}
                    onChange={(e) => setRecurringForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                  />
                }
                label="Active"
              />
            </>
          ) : (
            <>
              <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    Monthly recurring entries for your organization.
                  </Typography>
                  <Paper variant="outlined" sx={{ p: 1, mt: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
                      Common recurring transaction presets
                    </Typography>
                    <Box component="ul" sx={{ margin: 0, pl: 2, color: "text.secondary" }}>
                      {recurringQuickPresets.map((preset) => (
                        <li key={preset.label}>
                          <Typography variant="body2">
                            {preset.label} ({preset.frequency}): {preset.debit_account_name} ? {preset.credit_account_name}
                          </Typography>
                        </li>
                      ))}
                    </Box>
                  </Paper>
                </Box>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <Button size="small" variant="outlined" onClick={runAllDueRecurring} disabled={recurringLoading}>
                    {recurringLoading ? <CircularProgress size={14} sx={{ mr: 1 }} /> : null}
                    Run All Due
                  </Button>
                  <Button size="small" variant="contained" sx={primaryButtonSx} onClick={openRecurringCreateForm} startIcon={<Add />}>
                    + New Recurring
                  </Button>
                </Box>
              </Box>

              <Paper variant="outlined" sx={{ overflowX: "auto" }}>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={headerCellStyle}>Name</TableCell>
                        <TableCell sx={headerCellStyle}>Frequency</TableCell>
                        <TableCell sx={headerCellStyle} align="right">
                          Amount
                        </TableCell>
                        <TableCell sx={headerCellStyle}>Debit Account</TableCell>
                        <TableCell sx={headerCellStyle}>Credit Account</TableCell>
                        <TableCell sx={headerCellStyle}>Next Run</TableCell>
                        <TableCell sx={headerCellStyle}>Status</TableCell>
                        <TableCell sx={headerCellStyle} align="right">
                          Actions
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {parseList(recurringTemplates).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} sx={{ textAlign: "center", color: "text.secondary" }}>
                            No recurring transactions found.
                          </TableCell>
                        </TableRow>
                      ) : null}
                      {parseList(recurringTemplates).map((template) => {
                        const isDue = recurringIsDue(template.next_run_date, recurringToday);
                        const isOverdue = recurringIsOverdue(template.next_run_date, recurringToday);
                        return (
                          <TableRow key={template.id} hover>
                            <TableCell>{template.name || template.description || "-"}</TableCell>
                            <TableCell>{recurringFrequencyLabels[template.frequency] || template.frequency || "-"}</TableCell>
                            <TableCell align="right">{money(template.amount)}</TableCell>
                            <TableCell>{recurringAccountLabel(template.debit_account)}</TableCell>
                            <TableCell>{recurringAccountLabel(template.credit_account)}</TableCell>
                            <TableCell sx={{ color: isOverdue ? "error.main" : "text.primary", fontWeight: isOverdue ? 700 : 400 }}>
                              {template.next_run_date ? formatDisplayDate(template.next_run_date) : "-"}
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={template.is_active ? "Active" : "Paused"}
                                color={template.is_active ? "success" : "default"}
                              />
                            </TableCell>
                            <TableCell align="right">
                              <Button
                                size="small"
                                onClick={() => runRecurringNow(template)}
                                disabled={!template.is_active || !isDue || recurringLoading}
                              >
                                Run Now
                              </Button>
                              <Button size="small" onClick={() => openRecurringEditForm(template)} disabled={recurringLoading}>
                                Edit
                              </Button>
                              <Button size="small" onClick={() => toggleRecurringActive(template)} disabled={recurringLoading}>
                                {template.is_active ? "Pause" : "Resume"}
                              </Button>
                              <Button
                                size="small"
                                color="error"
                                onClick={() => openRecurringDeleteConfirm(template)}
                                disabled={recurringLoading}
                              >
                                Delete
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            </>
          )}
        </DialogContent>
        <DialogActions>
          {showRecurringForm ? (
            <>
              <Button onClick={() => setShowRecurringForm(false)}>Back</Button>
              <Button variant="contained" sx={primaryButtonSx} onClick={saveRecurringTransaction} disabled={recurringLoading}>
                {recurringLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
                Save
              </Button>
            </>
          ) : (
            <Button onClick={closeRecurringManager}>Close</Button>
          )}
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showRecurringDeleteDialog} onClose={closeRecurringDeleteConfirm} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Recurring Transaction</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete <strong>{recurringDeleteName}</strong>? This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRecurringDeleteConfirm}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={confirmDeleteRecurring}
            disabled={recurringLoading}
          >
            {recurringLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        fullScreen={isDialogMobile}
        open={showRecurringPreviewDialog}
        onClose={closeRecurringPreview}
        fullWidth
        maxWidth="lg"
      >
        <DialogTitle>Recurring Preview - {recurringPreviewName}</DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.2 }}>
          {recurringPreviewLoading ? <CircularProgress size={16} /> : null}
          {recurringMessage ? <Alert severity="error">{recurringMessage}</Alert> : null}
          {!recurringPreview ? (
            !recurringPreviewLoading ? <Typography sx={{ color: "text.secondary" }}>No preview loaded.</Typography> : null
          ) : null}
          {recurringPreview ? (
            <>
              <Box sx={{ display: "grid", gap: 0.8 }}>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {recurringPreview?.description || recurringPreview?.note || recurringPreview?.template_name || recurringPreviewName}
                </Typography>
                {recurringPreview?.amount ? (
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    Amount: {money(recurringPreview.amount)}
                  </Typography>
                ) : null}
              </Box>
              <Paper variant="outlined" sx={{ overflowX: "auto" }}>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={headerCellStyle}>Account</TableCell>
                        <TableCell sx={headerCellStyle} align="right">
                          Debit
                        </TableCell>
                        <TableCell sx={headerCellStyle} align="right">
                          Credit
                        </TableCell>
                        <TableCell sx={headerCellStyle}>Description</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {recurringPreviewRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} sx={{ textAlign: "center", color: "text.secondary" }}>
                            No preview lines available.
                          </TableCell>
                        </TableRow>
                      ) : null}
                      {recurringPreviewRows.map((line, index) => {
                        const accountName =
                          recurringPreviewLineValue(line, "account_name") ||
                          recurringPreviewLineValue(line, "account") ||
                          recurringAccountLabel(line.account_id || line.account);
                        const debit = parseNumber(line.debit_amount || line.debit || 0);
                        const credit = parseNumber(line.credit_amount || line.credit || 0);
                        return (
                          <TableRow key={line.id || `${index}-${accountName}`}>
                            <TableCell>{accountName || "-"}</TableCell>
                            <TableCell align="right" sx={{ color: debitColor, fontFamily: "monospace" }}>
                              {money(debit)}
                            </TableCell>
                            <TableCell align="right" sx={{ color: creditColor, fontFamily: "monospace" }}>
                              {money(credit)}
                            </TableCell>
                            <TableCell>{line.description || "-"}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            </>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRecurringPreview}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showBudgetDialog} onClose={closeBudgetDialog} fullWidth maxWidth="lg">
        <DialogTitle>{editingBudgetId ? "Edit Budget" : "Create Budget"}</DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.2 }}>
          {budgetFormError ? <Alert severity="error">{budgetFormError}</Alert> : null}
          <TextField
            label="Name"
            size="small"
            value={budgetForm.name}
            onChange={(e) => setBudgetForm((prev) => ({ ...prev, name: e.target.value }))}
          />
          <TextField
            label="Fiscal Year"
            size="small"
            type="number"
            value={budgetForm.fiscal_year}
            onChange={(e) => setBudgetForm((prev) => ({ ...prev, fiscal_year: parseNumber(e.target.value) }))}
          />
          <FormControl size="small">
            <InputLabel>Property (Optional)</InputLabel>
            <Select
              value={budgetForm.property}
              label="Property (Optional)"
              onChange={(e) => setBudgetForm((prev) => ({ ...prev, property: e.target.value }))}
            >
              <MenuItem value="">All Properties</MenuItem>
              {properties.map((property) => (
                <MenuItem key={property.id} value={String(property.id)}>
                  {property.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControlLabel
            control={
              <Switch
                checked={Boolean(budgetForm.is_active)}
                onChange={(e) => setBudgetForm((prev) => ({ ...prev, is_active: e.target.checked }))}
              />
            }
            label="Active"
          />
          <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, alignItems: "center" }}>
            <Typography sx={{ fontWeight: 700 }}>Budget Lines</Typography>
            <Button size="small" variant="outlined" onClick={addBudgetLine} startIcon={<Add />} disabled={budgetLoading}>
              + Add Line
            </Button>
          </Box>
          <Paper variant="outlined" sx={{ overflowX: "auto" }}>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={headerCellStyle}>Account</TableCell>
                    {budgetMonthLabels.map((label) => (
                      <TableCell key={label} sx={headerCellStyle} align="right">
                        {label}
                      </TableCell>
                    ))}
                    <TableCell sx={headerCellStyle} align="right">
                      Annual Total
                    </TableCell>
                    <TableCell sx={headerCellStyle} />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parseList(budgetForm.lines).map((line, lineIndex) => {
                    return (
                      <TableRow key={lineIndex}>
                        <TableCell>
                          <FormControl size="small" fullWidth>
                            <InputLabel>Account</InputLabel>
                            <Select
                              value={line.account}
                              label="Account"
                              onChange={(e) => updateBudgetLine(lineIndex, "account", e.target.value)}
                            >
                              <MenuItem value="">Select account</MenuItem>
                              {nonHeaderCategoryAccounts.map((account) => (
                                <MenuItem key={account.id} value={String(account.id)}>
                                  {formatAccountWithCode(account)}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                        </TableCell>
                        {budgetMonthKeys.map((month) => (
                          <TableCell key={month} align="right">
                            <TextField
                              size="small"
                              type="number"
                              value={line[month]}
                              onChange={(e) => updateBudgetLine(lineIndex, month, e.target.value)}
                              InputProps={{ inputProps: { min: 0, step: "0.01" } }}
                              InputLabelProps={{ shrink: true }}
                            />
                          </TableCell>
                        ))}
                        <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                          {money(budgetLineAnnualTotal(line))}
                        </TableCell>
                        <TableCell>
                          <IconButton
                            size="small"
                            onClick={() => removeBudgetLine(lineIndex)}
                            sx={{ color: STATUS.error.color }}
                            disabled={budgetLoading}
                          >
                            <Delete fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeBudgetDialog}>Cancel</Button>
          <Button variant="contained" sx={primaryButtonSx} onClick={saveBudget} disabled={budgetLoading}>
            {budgetLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showBudgetReportDialog} onClose={closeBudgetReportDialog} fullWidth maxWidth="lg">
        <DialogTitle>
          {`Budget vs Actual${budgetReport?.name ? ` - ${budgetReport.name}` : ""}`}
        </DialogTitle>
        <DialogContent dividers sx={{ display: "grid", gap: 1.2 }}>
          {budgetReportError ? <Alert severity="error">{budgetReportError}</Alert> : null}
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "flex-end" }}>
            <TextField
              size="small"
              sx={{ minWidth: 140 }}
              type="date"
              label="From"
              value={budgetReportRange.date_from}
              onChange={(e) => setBudgetReportRange((prev) => ({ ...prev, date_from: e.target.value }))}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              size="small"
              sx={{ minWidth: 140 }}
              type="date"
              label="To"
              value={budgetReportRange.date_to}
              onChange={(e) => setBudgetReportRange((prev) => ({ ...prev, date_to: e.target.value }))}
              InputLabelProps={{ shrink: true }}
            />
            <Button
              size="small"
              variant="contained"
              sx={primaryButtonSx}
              onClick={() => loadBudgetReportRows(budgetReport, budgetReportRange)}
              disabled={budgetReportLoading}
            >
              Refresh
            </Button>
          </Box>
          {budgetReportLoading ? <CircularProgress size={16} /> : null}
          <Paper variant="outlined" sx={{ overflowX: "auto" }}>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={headerCellStyle}>Account</TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Budget Amount
                    </TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Actual Amount
                    </TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Variance
                    </TableCell>
                    <TableCell sx={headerCellStyle} align="right">
                      Variance %
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {budgetReportRowsComputed.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} sx={{ textAlign: "center", color: "text.secondary" }}>
                        No results for selected date range.
                      </TableCell>
                    </TableRow>
                  ) : null}
                  {budgetReportRowsComputed.map((row, index) => {
                    const varianceColor = row.variance > 0 ? "error.main" : "success.main";
                    return (
                      <TableRow key={`${row.account}-${index}`}>
                        <TableCell>{row.account}</TableCell>
                        <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                          {money(row.budgetAmount)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontFamily: "monospace" }}>
                          {money(row.actualAmount)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontFamily: "monospace", color: varianceColor }}>
                          {money(row.variance)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontFamily: "monospace", color: varianceColor }}>
                          {formatPercentValue(row.variancePercent)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
          {budgetReportRowsComputed.length > 0 ? (
            <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
              <Table>
                <TableBody>
                  <TableRow>
                    <TableCell sx={{ border: "none", pr: 2 }} />
                    <TableCell sx={{ border: "none", fontWeight: 700, textAlign: "right" }}>
                      {money(budgetReportTotalsComputed.budget)}
                    </TableCell>
                    <TableCell sx={{ border: "none", fontWeight: 700, textAlign: "right" }}>
                      {money(budgetReportTotalsComputed.actual)}
                    </TableCell>
                    <TableCell sx={{ border: "none", fontWeight: 700, textAlign: "right", color: budgetReportTotalsComputed.variance > 0 ? "error.main" : "success.main" }}>
                      {money(budgetReportTotalsComputed.variance)}
                    </TableCell>
                    <TableCell sx={{ border: "none", fontWeight: 700, textAlign: "right" }}>
                      {formatPercentValue(
                        budgetReportTotalsComputed.budget === 0
                          ? 0
                          : (budgetReportTotalsComputed.variance / Math.abs(budgetReportTotalsComputed.budget)) * 100
                      )}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeBudgetReportDialog}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showBudgetDeleteDialog} onClose={closeBudgetDeleteDialog} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Budget</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete <strong>{budgetDeleteName}</strong>? This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeBudgetDeleteDialog}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={confirmDeleteBudget}
            disabled={budgetLoading}
          >
            {budgetLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={Boolean(showJournalActionConfirm)} onClose={closeJournalActionConfirm} maxWidth="xs" fullWidth>
        <DialogTitle>Are you sure?</DialogTitle>
        <DialogContent>
          <Typography>
            {showJournalActionConfirm?.action === "void"
              ? "This will void the draft entry. This cannot be undone."
              : "This will create a reversing entry and mark the original as reversed."}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeJournalActionConfirm}>Cancel</Button>
          <Button
            color={showJournalActionConfirm?.action === "void" ? "error" : "warning"}
            variant="contained"
            onClick={runJournalActionConfirm}
            disabled={!showJournalActionConfirm || !!journalBusy[showJournalActionConfirm?.id]}
          >
            {showJournalActionConfirm ? (
              journalBusy[showJournalActionConfirm.id] ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null
            ) : null}
            {showJournalActionConfirm?.action === "void" ? "Void Entry" : "Create Reversing Entry"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showIncome} onClose={closeIncomeDialog} fullWidth maxWidth="sm">
        <DialogTitle>Record Income</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, mt: 0.5 }}>
          <TextField
            label="Amount"
            type="number"
            size="small"
            value={incomeForm.amount}
            error={Boolean(incomeFormErrors.amount)}
            helperText={incomeFormErrors.amount}
            onChange={(e) => {
              setIncomeForm((prev) => ({ ...prev, amount: e.target.value }));
              setIncomeFormErrors((prev) => ({ ...prev, amount: "" }));
            }}
          />
          <FormControl size="small" error={Boolean(incomeFormErrors.revenue_account_id)}>
            <InputLabel>Revenue Account</InputLabel>
            <Select
              value={incomeForm.revenue_account_id}
              label="Revenue Account"
              onChange={(e) => {
                setIncomeForm((prev) => ({ ...prev, revenue_account_id: e.target.value }));
                setIncomeFormErrors((prev) => ({ ...prev, revenue_account_id: "" }));
              }}
            >
              {revenueAccounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.account_code ? `${account.account_code} ` : ""}
                  {account.name}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>{incomeFormErrors.revenue_account_id}</FormHelperText>
          </FormControl>
          <FormControl size="small" error={Boolean(incomeFormErrors.deposit_to_account_id)}>
            <InputLabel>Deposit To</InputLabel>
            <Select
              value={incomeForm.deposit_to_account_id}
              label="Deposit To"
              onChange={(e) => {
                setIncomeForm((prev) => ({ ...prev, deposit_to_account_id: e.target.value }));
                setIncomeFormErrors((prev) => ({ ...prev, deposit_to_account_id: "" }));
              }}
            >
              {assetAccounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.account_code ? `${account.account_code} ` : ""}
                  {account.name}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>{incomeFormErrors.deposit_to_account_id}</FormHelperText>
          </FormControl>
          <TextField
            label="Date"
            type="date"
            size="small"
            value={incomeForm.date}
            error={Boolean(incomeFormErrors.date)}
            helperText={incomeFormErrors.date}
            onChange={(e) => {
              setIncomeForm((prev) => ({ ...prev, date: e.target.value }));
              setIncomeFormErrors((prev) => ({ ...prev, date: "" }));
            }}
            InputLabelProps={{ shrink: true }}
          />
          <FormControl size="small">
            <InputLabel>Property</InputLabel>
            <Select
              value={incomeForm.property_id}
              label="Property"
              onChange={(e) => setIncomeForm((prev) => ({ ...prev, property_id: e.target.value }))}
            >
              <MenuItem value="">Unspecified</MenuItem>
              {properties.map((property) => (
                <MenuItem key={property.id} value={String(property.id)}>
                  {property.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Description"
            size="small"
            multiline
            rows={2}
            value={incomeForm.description}
            onChange={(e) => setIncomeForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          {incomeSubmitError ? <Alert severity="error">{incomeSubmitError}</Alert> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeIncomeDialog}>Cancel</Button>
          <Button variant="contained" sx={primaryButtonSx} onClick={handleCreateIncome} disabled={incomeSubmitting}>
            {incomeSubmitting ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {incomeSubmitting ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showExpense} onClose={closeExpenseDialog} fullWidth maxWidth="sm">
        <DialogTitle>Record Expense</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, mt: 0.5 }}>
          <TextField
            label="Amount"
            type="number"
            size="small"
            value={expenseForm.amount}
            error={Boolean(expenseFormErrors.amount)}
            helperText={expenseFormErrors.amount}
            onChange={(e) => {
              setExpenseForm((prev) => ({ ...prev, amount: e.target.value }));
              setExpenseFormErrors((prev) => ({ ...prev, amount: "" }));
            }}
          />
          <FormControl size="small" error={Boolean(expenseFormErrors.expense_account_id)}>
            <InputLabel>Expense Account</InputLabel>
            <Select
              value={expenseForm.expense_account_id}
              label="Expense Account"
              onChange={(e) => {
                setExpenseForm((prev) => ({ ...prev, expense_account_id: e.target.value }));
                setExpenseFormErrors((prev) => ({ ...prev, expense_account_id: "" }));
              }}
            >
              {expenseAccounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.account_code ? `${account.account_code} ` : ""}
                  {account.name}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>{expenseFormErrors.expense_account_id}</FormHelperText>
          </FormControl>
          <FormControl size="small" error={Boolean(expenseFormErrors.paid_from_account_id)}>
            <InputLabel>Paid From</InputLabel>
            <Select
              value={expenseForm.paid_from_account_id}
              label="Paid From"
              onChange={(e) => {
                setExpenseForm((prev) => ({ ...prev, paid_from_account_id: e.target.value }));
                setExpenseFormErrors((prev) => ({ ...prev, paid_from_account_id: "" }));
              }}
            >
              {assetAccounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.account_code ? `${account.account_code} ` : ""}
                  {account.name}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>{expenseFormErrors.paid_from_account_id}</FormHelperText>
          </FormControl>
          <TextField
            label="Vendor"
            size="small"
            value={expenseForm.vendor}
            onChange={(e) => setExpenseForm((prev) => ({ ...prev, vendor: e.target.value }))}
          />
          <TextField
            label="Date"
            type="date"
            size="small"
            value={expenseForm.date}
            error={Boolean(expenseFormErrors.date)}
            helperText={expenseFormErrors.date}
            onChange={(e) => {
              setExpenseForm((prev) => ({ ...prev, date: e.target.value }));
              setExpenseFormErrors((prev) => ({ ...prev, date: "" }));
            }}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            label="Description"
            size="small"
            multiline
            rows={2}
            value={expenseForm.description}
            onChange={(e) => setExpenseForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          {expenseSubmitError ? <Alert severity="error">{expenseSubmitError}</Alert> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeExpenseDialog}>Cancel</Button>
          <Button variant="contained" sx={primaryButtonSx} onClick={handleCreateExpense} disabled={expenseSubmitting}>
            {expenseSubmitting ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {expenseSubmitting ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showDistribution} onClose={closeDistributionDialog} fullWidth maxWidth="sm">
        <DialogTitle>Record Distribution</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, mt: 0.5 }}>
          <TextField
            label="Amount"
            type="number"
            size="small"
            value={distributionForm.amount}
            error={Boolean(distributionFormErrors.amount)}
            helperText={distributionFormErrors.amount}
            onChange={(e) => {
              setDistributionForm((prev) => ({ ...prev, amount: e.target.value }));
              setDistributionFormErrors((prev) => ({ ...prev, amount: "" }));
            }}
          />
          <TextField
            label="Date"
            type="date"
            size="small"
            value={distributionForm.date}
            error={Boolean(distributionFormErrors.date)}
            helperText={distributionFormErrors.date}
            onChange={(e) => {
              setDistributionForm((prev) => ({ ...prev, date: e.target.value }));
              setDistributionFormErrors((prev) => ({ ...prev, date: "" }));
            }}
            InputLabelProps={{ shrink: true }}
          />
          <FormControl size="small">
            <InputLabel>Property</InputLabel>
            <Select
              value={distributionForm.property_id}
              label="Property"
              onChange={(e) => setDistributionForm((prev) => ({ ...prev, property_id: e.target.value }))}
            >
              <MenuItem value="">Unspecified</MenuItem>
              {properties.map((property) => (
                <MenuItem key={property.id} value={String(property.id)}>
                  {property.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Description"
            size="small"
            multiline
            rows={2}
            value={distributionForm.description}
            onChange={(e) => setDistributionForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          {distributionSubmitError ? <Alert severity="error">{distributionSubmitError}</Alert> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDistributionDialog}>Cancel</Button>
          <Button
            variant="contained"
            sx={primaryButtonSx}
            onClick={handleCreateDistribution}
            disabled={distributionSubmitting}
          >
            {distributionSubmitting ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {distributionSubmitting ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showTransfer} onClose={closeTransferDialog} fullWidth maxWidth="sm">
        <DialogTitle>Record Transfer</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, mt: 0.5 }}>
          <TextField
            label="Amount"
            type="number"
            size="small"
            value={transferForm.amount}
            error={Boolean(transferFormErrors.amount)}
            helperText={transferFormErrors.amount}
            onChange={(e) => {
              setTransferForm((prev) => ({ ...prev, amount: e.target.value }));
              setTransferFormErrors((prev) => ({ ...prev, amount: "" }));
            }}
          />
          <FormControl size="small" error={Boolean(transferFormErrors.from_account_id)}>
            <InputLabel>From Account</InputLabel>
            <Select
              value={transferForm.from_account_id}
              label="From Account"
              onChange={(e) => {
                setTransferForm((prev) => ({ ...prev, from_account_id: e.target.value }));
                setTransferFormErrors((prev) => ({ ...prev, from_account_id: "" }));
              }}
            >
              {allPostingAccounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.account_code ? `${account.account_code} ` : ""}
                  {account.name}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>{transferFormErrors.from_account_id}</FormHelperText>
          </FormControl>
          <FormControl size="small" error={Boolean(transferFormErrors.to_account_id)}>
            <InputLabel>To Account</InputLabel>
            <Select
              value={transferForm.to_account_id}
              label="To Account"
              onChange={(e) => {
                setTransferForm((prev) => ({ ...prev, to_account_id: e.target.value }));
                setTransferFormErrors((prev) => ({ ...prev, to_account_id: "" }));
              }}
            >
              {allPostingAccounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.account_code ? `${account.account_code} ` : ""}
                  {account.name}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>{transferFormErrors.to_account_id}</FormHelperText>
          </FormControl>
          <TextField
            label="Date"
            type="date"
            size="small"
            value={transferForm.date}
            error={Boolean(transferFormErrors.date)}
            helperText={transferFormErrors.date}
            onChange={(e) => {
              setTransferForm((prev) => ({ ...prev, date: e.target.value }));
              setTransferFormErrors((prev) => ({ ...prev, date: "" }));
            }}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            label="Description"
            size="small"
            multiline
            rows={2}
            value={transferForm.description}
            onChange={(e) => setTransferForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          {transferSubmitError ? <Alert severity="error">{transferSubmitError}</Alert> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeTransferDialog}>Cancel</Button>
          <Button variant="contained" sx={primaryButtonSx} onClick={handleCreateTransfer} disabled={transferSubmitting}>
            {transferSubmitting ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {transferSubmitting ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog fullScreen={isDialogMobile} open={showJournal} onClose={closeJournalDialog} fullWidth maxWidth="md">
        <DialogTitle>Journal Entry</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, mt: 0.5 }}>
          <FormControl size="small">
            <InputLabel>Load Template</InputLabel>
            <Select
              value={journalTemplateId}
              label="Load Template"
              onChange={(e) => loadJournalTemplate(e.target.value)}
            >
              <MenuItem value="">None</MenuItem>
              {journalTemplates.map((template) => (
                <MenuItem key={template.id} value={String(template.id)}>
                  {template.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Memo"
            size="small"
            value={journalForm.memo}
            onChange={(e) => setJournalForm((prev) => ({ ...prev, memo: e.target.value }))}
          />
          <TextField
            label="Entry Date"
            type="date"
            size="small"
            value={journalForm.entry_date}
            onChange={(e) => setJournalForm((prev) => ({ ...prev, entry_date: e.target.value }))}
            InputLabelProps={{ shrink: true }}
          />
          <FormControl size="small">
            <InputLabel>Source</InputLabel>
            <Select
              value={journalForm.source_type}
              label="Source"
              onChange={(e) => setJournalForm((prev) => ({ ...prev, source_type: e.target.value }))}
            >
              <MenuItem value="manual">manual</MenuItem>
              <MenuItem value="rent_payment">rent_payment</MenuItem>
              <MenuItem value="expense">expense</MenuItem>
              <MenuItem value="late_fee">late_fee</MenuItem>
              <MenuItem value="import">import</MenuItem>
              <MenuItem value="recurring">recurring</MenuItem>
              <MenuItem value="transfer">transfer</MenuItem>
              <MenuItem value="deposit">deposit</MenuItem>
            </Select>
          </FormControl>
          <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
            <Button size="small" variant="outlined" onClick={maybeStartJournalTemplateName} disabled={journalTemplateSaving}>
              Save as Template
            </Button>
            {showJournalTemplateNameInput ? (
              <>
                <TextField
                  size="small"
                  label="Template Name"
                  value={journalTemplateName}
                  onChange={(e) => setJournalTemplateName(e.target.value)}
                />
                <Button
                  size="small"
                  variant="contained"
                  sx={primaryButtonSx}
                  onClick={handleCreateJournalTemplate}
                  disabled={journalTemplateSaving}
                >
                  {journalTemplateSaving ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
                  {journalTemplateSaving ? "Saving..." : "Save Template"}
                </Button>
                <Button size="small" onClick={closeJournalTemplateNameInput} disabled={journalTemplateSaving}>
                  Cancel
                </Button>
              </>
            ) : null}
          </Box>
          {journalTemplateError ? <Alert severity="error">{journalTemplateError}</Alert> : null}

          <Paper variant="outlined" sx={{ p: 1.2 }}>
            <Typography sx={{ mb: 1, fontWeight: 700 }}>Lines</Typography>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={headerCellStyle}>Account</TableCell>
                    <TableCell sx={headerCellStyle}>Debit</TableCell>
                    <TableCell sx={headerCellStyle}>Credit</TableCell>
                    <TableCell sx={headerCellStyle}>Description</TableCell>
                    <TableCell sx={headerCellStyle}></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {journalForm.lines.map((line, idx) => (
                    <TableRow key={`${idx}-${line.account_id || "new"}`}>
                      <TableCell sx={{ minWidth: 260 }}>
                        <FormControl fullWidth size="small">
                          <InputLabel>Account</InputLabel>
                          <Select
                            value={line.account_id}
                            label="Account"
                            onChange={(e) => updateJournalLine(idx, "account_id", e.target.value)}
                          >
                            {allPostingAccounts.map((account) => (
                              <MenuItem key={account.id} value={String(account.id)}>
                                {account.account_code ? `${account.account_code} ` : ""}
                                {account.name}
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                      </TableCell>
                      <TableCell sx={{ width: 150 }}>
                        <TextField
                          size="small"
                          type="number"
                          value={line.debit_amount}
                          onChange={(e) => updateJournalLine(idx, "debit_amount", e.target.value)}
                        />
                      </TableCell>
                      <TableCell sx={{ width: 150 }}>
                        <TextField
                          size="small"
                          type="number"
                          value={line.credit_amount}
                          onChange={(e) => updateJournalLine(idx, "credit_amount", e.target.value)}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          value={line.description}
                          onChange={(e) => updateJournalLine(idx, "description", e.target.value)}
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          size="small"
                          color="error"
                          onClick={() => removeJournalLine(idx)}
                          disabled={journalForm.lines.length <= 1}
                        >
                          Remove
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Button size="small" onClick={addJournalLine} sx={{ mt: 1 }}>
              Add Line
            </Button>
            <Divider sx={{ my: 1 }} />
            <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
              <Typography sx={{ fontSize: 13 }}>
                Debits: {money(jeTotals.debits)} | Credits: {money(jeTotals.credits)}
              </Typography>
              <Typography color={jeBalanced ? "success.main" : "error.main"} sx={{ fontWeight: 700 }}>
                {jeBalanced ? "Balanced" : "Balanced totals required"}
              </Typography>
            </Box>
            </Paper>
          {journalSubmitError ? <Alert severity="error">{journalSubmitError}</Alert> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeJournalDialog}>Cancel</Button>
          <Button
            variant="contained"
            sx={primaryButtonSx}
            onClick={handleCreateManualJE}
            disabled={!jeBalanced || journalSubmitLoading}
          >
            {journalSubmitLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {journalSubmitLoading ? "Saving..." : "Save Journal Entry"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog fullScreen={isDialogMobile} open={showAccount} onClose={closeAccountDialog} fullWidth maxWidth="sm">
        <DialogTitle>{editingAccountId ? "Edit Account" : "Add Account"}</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, mt: 0.5 }}>
          <TextField
            label="Account Code"
            size="small"
            value={addAccountForm.account_code}
            onChange={(e) => setAddAccountForm((prev) => ({ ...prev, account_code: e.target.value }))}
          />
          <TextField
            label="Name"
            size="small"
            value={addAccountForm.name}
            onChange={(e) => setAddAccountForm((prev) => ({ ...prev, name: e.target.value }))}
          />
          <FormControl size="small">
            <InputLabel>Account Type</InputLabel>
            <Select
              value={addAccountForm.account_type}
              label="Account Type"
              onChange={(e) => setAddAccountForm((prev) => ({ ...prev, account_type: e.target.value }))}
            >
              <MenuItem value="asset">Asset</MenuItem>
              <MenuItem value="liability">Liability</MenuItem>
              <MenuItem value="equity">Equity</MenuItem>
              <MenuItem value="revenue">Revenue</MenuItem>
              <MenuItem value="expense">Expense</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel>Normal Balance</InputLabel>
            <Select
              value={addAccountForm.normal_balance}
              label="Normal Balance"
              onChange={(e) => setAddAccountForm((prev) => ({ ...prev, normal_balance: e.target.value }))}
            >
              <MenuItem value="debit">Debit</MenuItem>
              <MenuItem value="credit">Credit</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel>Parent Account</InputLabel>
            <Select
              value={addAccountForm.parent_account}
              label="Parent Account"
              onChange={(e) => setAddAccountForm((prev) => ({ ...prev, parent_account: e.target.value }))}
            >
              <MenuItem value="">None</MenuItem>
              {categoryFlat
                .filter((account) => account.is_header)
                .map((account) => (
                  <MenuItem key={account.id} value={String(account.id)}>
                    {account.account_code ? `${account.account_code} ` : ""}
                    {account.name}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel>Account Role</InputLabel>
            <Select
              value={addAccountForm.is_header ? "header" : "standard"}
              label="Account Role"
              onChange={(e) => setAddAccountForm((prev) => ({ ...prev, is_header: e.target.value === "header" }))}
            >
              <MenuItem value="standard">Standard</MenuItem>
              <MenuItem value="header">Header</MenuItem>
            </Select>
          </FormControl>
          <TextField
            label="Description"
            size="small"
            value={addAccountForm.description}
            onChange={(e) => setAddAccountForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          {accountSaveError ? <Alert severity="error">{accountSaveError}</Alert> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeAccountDialog}>Cancel</Button>
          <Button
            variant="contained"
            sx={primaryButtonSx}
            onClick={saveAccount}
            disabled={!addAccountForm.account_code || !addAccountForm.name || accountSaveLoading}
          >
            {accountSaveLoading ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {accountSaveLoading ? "Saving..." : editingAccountId ? "Save Changes" : "Add Account"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default Accounting;


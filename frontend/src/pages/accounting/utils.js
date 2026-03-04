// Shared utility functions, constants, and form initial states for the Accounting page.
// Extracted from the monolithic Accounting.js to improve code organization.
import { neutral, product, status as statusTokens } from "../../onyx-tokens";

export const n = neutral.light;
export const PRODUCT = product.pm;
export const STATUS = statusTokens;
export const accent = PRODUCT.hex;
export const debitColor = STATUS.success.color;
export const creditColor = STATUS.error.color;
export const onyxAccountingDashboardColors = {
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

export const money = (value) => Number(value || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
export const toDateStr = (value) => {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const formatTransactionDate = (value) => {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
};
export const formatDisplayDate = (value) => {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }).format(date);
};
export const formatMoneyWithSign = (value) => {
  const amount = parseNumber(value);
  const abs = Math.abs(amount).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return amount < 0 ? `(${abs})` : abs;
};

export const parseList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.results)) return payload.results;
  if (Array.isArray(payload.rows)) return payload.rows;
  if (Array.isArray(payload.data)) return payload.data;
  return [];
};

export const extractApiErrorMessage = (error, fallback = "Request failed.") => {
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

export const extractApiErrorMessageAsync = async (error, fallback = "Request failed.") => {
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

export const formatSignedMoney = (value) => {
  const amount = Number(value || 0);
  const abs = Math.abs(amount).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return amount < 0 ? `(${abs})` : abs;
};

export const parseNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export const roundToCents = (value) => {
  const amount = parseNumber(value);
  return Math.round(amount * 100) / 100;
};

export const resolveRows = (...candidates) => {
  for (const candidate of candidates) {
    const rows = parseList(candidate);
    if (rows.length) return rows;
  }
  return [];
};

export const PNL_SECTION_ORDER = [
  "revenue",
  "operating_expense",
  "non_operating_income",
  "non_operating_expense",
];
export const PNL_SECTION_LABELS = {
  revenue: "Revenue",
  operating_expense: "Operating Expenses",
  non_operating_income: "Other Income",
  non_operating_expense: "Other Expenses",
};

export const resolveNumber = (obj, keys = []) => {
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

export const toBooleanFlag = (value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return ["1", "true", "yes", "y", "required", "needed", "required true"].includes(normalized);
  }
  return false;
};

export const escapeCsvValue = (value) => {
  const text = value === null || value === undefined ? "" : String(value);
  if (text.includes('"') || text.includes(",") || text.includes("\n")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

export const createDownloadUrl = (text, fileName, mimeType = "text/plain;charset=utf-8;") => {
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

export const filenameFromDisposition = (contentDisposition, fallbackName) => {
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

export const downloadBlob = (blobData, fileName) => {
  if (typeof document === "undefined" || !blobData) return;
  const blob = blobData instanceof Blob ? blobData : new Blob([blobData]);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

export const formatPercentValue = (value) => {
  if (!Number.isFinite(value)) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
};

export const headerCellStyle = {
  textTransform: "uppercase",
  color: n.textTertiary,
  letterSpacing: "0.06em",
  fontSize: 11,
  fontWeight: 600,
  backgroundColor: n.muted,
  borderBottom: "1px solid",
  borderColor: n.borderSubtle,
};

export const primaryButtonSx = {
  backgroundColor: "#111118",
  color: "#fff",
  textTransform: "none",
  borderRadius: "8px",
  "&:hover": { backgroundColor: "#1A1A24" },
  "&:active": { backgroundColor: "#0A0A10" },
};

export const secondaryButtonSx = {
  textTransform: "none",
  borderRadius: "8px",
  borderColor: n.borderSubtle,
  color: n.textSecondary,
  "&:hover": {
    borderColor: n.textSecondary,
    backgroundColor: "transparent",
  },
};

export const statusBadgeSx = {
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
export const dashboardCardTitleSx = {
  fontSize: 13,
  fontWeight: 600,
  color: "#0F0F18",
  letterSpacing: "-0.01em",
};

export const monthBounds = () => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { start: toDateStr(start), end: toDateStr(end), today: toDateStr(now) };
};
export const monthInputValue = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}`;
};

export const parseRent = (payload = {}) => {
  if (Array.isArray(payload)) return { rows: payload, summary: {} };
  const rows = parseList(payload);
  return { rows, summary: payload.summary || {} };
};

export const resolveParentId = (account = {}) => {
  const rawParent = account.parent !== undefined ? account.parent : account.parent_account;
  if (!rawParent) return null;
  if (typeof rawParent === "object") return rawParent.id || rawParent.account_id || null;
  return rawParent;
};

export const compareAccountCodes = (a, b) => {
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

export const asTree = (raw) => {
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

export const flattenTree = (nodes, output = []) => {
  nodes.forEach((node) => {
    output.push(node);
    if (Array.isArray(node.children) && node.children.length > 0) flattenTree(node.children, output);
  });
  return output;
};

export const clean = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v !== "" && v !== null && v !== undefined));
export const coaSeparator = String.fromCharCode(183);
export const formatAccountWithCode = (account) => {
  if (!account) return "-";
  const code = account.account_code ? `${account.account_code}` : "";
  return code ? `${code} ${coaSeparator} ${account.name}` : account.name;
};

export const recurringDateValue = (value) => String(value || "").split("T")[0];
export const recurringIsDue = (value, now) => recurringDateValue(value) <= recurringDateValue(now);
export const recurringIsOverdue = (value, now) => recurringDateValue(value) < recurringDateValue(now);
export const budgetLineAnnualTotal = (line = {}) =>
  budgetMonthKeys.reduce((total, month) => total + parseNumber(line?.[month]), 0);
export const budgetTotal = (budget = {}) =>
  parseList(budget?.lines).reduce((sum, line) => sum + budgetLineAnnualTotal(line), 0);
export const recurringPreviewLineValue = (line = {}, key, fallback = "") => {
  if (line == null) return fallback;
  return line[key] !== undefined && line[key] !== null ? line[key] : fallback;
};

export const statusColor = (status = "") => {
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

export const rentStatus = (daysSince, balanceDue = 0, monthlyRent = 0) => {
  const due = parseNumber(balanceDue);
  const rent = parseNumber(monthlyRent);
  if ((daysSince !== null && daysSince > 30) || (due > 0 && rent > 0 && due > rent)) {
    return { label: "Overdue", color: STATUS.error.color, backgroundColor: STATUS.error.bg };
  }
  if (daysSince > 0) return { label: "Late 1-30", color: STATUS.warning.color, backgroundColor: STATUS.warning.bg };
  return { label: "Current", color: n.textSecondary, backgroundColor: n.muted };
};

export const reportTabByKey = {
  dashboard: 0,
  transactions: 1,
  chart: 2,
  reports: 3,
  "rent-roll": 4,
  budgets: 5,
};

export const buildDefaultReportFilters = (bounds) => ({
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

export const formatReportFilterSummary = (activeReport, reportFilters) => {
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

export const reportPrintButtonSx = (neutralPalette) => ({
  textTransform: "none",
  borderColor: neutralPalette.borderSubtle,
  color: neutralPalette.textSecondary,
});

export const monthAbbrev = (date) => new Intl.DateTimeFormat("en-US", { month: "short" }).format(date);
export const monthKey = (value) => {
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

export const monthWindowBounds = (offsetMonths = 0, date = new Date()) => {
  const start = new Date(date.getFullYear(), date.getMonth() + offsetMonths, 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  return {
    start: toDateStr(start),
    end: toDateStr(end),
  };
};

export const normalizedAccountCode = (value) => String(value || "").replace(/\D/g, "");
export const trialBalanceBucket = (rows) => {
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

export const incomeFormInitial = { amount: "", revenue_account_id: "", date: toDateStr(new Date()), property_id: "", deposit_to_account_id: "1020", description: "" };
export const expenseFormInitial = { amount: "", expense_account_id: "", date: toDateStr(new Date()), property_id: "", paid_from_account_id: "1020", vendor: "", description: "" };
export const distributionFormInitial = { amount: "", date: toDateStr(new Date()), property_id: "", description: "" };
export const transferFormInitial = { amount: "", from_account_id: "", to_account_id: "", date: toDateStr(new Date()), description: "", property_id: "" };
export const journalLineInitial = { account_id: "", debit_amount: "", credit_amount: "", description: "" };
export const journalFormInitial = { memo: "", entry_date: toDateStr(new Date()), source_type: "manual", lines: [journalLineInitial, journalLineInitial] };
export const addAccountInitial = { account_code: "", name: "", account_type: "expense", normal_balance: "debit", parent_account: "", is_header: false, description: "" };
export const incomeFormErrorsInitial = { amount: "", revenue_account_id: "", deposit_to_account_id: "", date: "" };
export const expenseFormErrorsInitial = { amount: "", expense_account_id: "", paid_from_account_id: "", date: "" };
export const distributionFormErrorsInitial = { amount: "", date: "" };
export const transferFormErrorsInitial = { amount: "", from_account_id: "", to_account_id: "", date: "" };
export const recurringFormInitial = {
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
export const recurringFrequencyLabels = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  annually: "Annually",
  weekly: "Weekly",
};
export const recurringQuickPresets = [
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
export const budgetMonthKeys = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export const budgetMonthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const budgetLineInitial = {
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
export const budgetFormInitial = {
  name: "",
  fiscal_year: new Date().getFullYear(),
  property: "",
  is_active: true,
  lines: [budgetLineInitial],
};
export const accountTypeOrder = ["asset", "liability", "equity", "revenue", "expense"];
export const classificationRuleInitial = {
  match_field: "description",
  match_type: "contains",
  match_value: "",
  category: "",
  property_link: "",
  priority: 0,
  is_active: true,
};
export const accountTypeLabel = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expenses",
};
export const accountTypeChipStyle = (type = "expense") => {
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
export const ruleMatchFieldLabel = {
  description: "Description",
  reference: "Reference",
};
export const ruleMatchTypeLabel = {
  contains: "Contains",
  starts_with: "Starts With",
  exact: "Exact Match",
};
export const importSteps = ["Upload CSV", "Map Columns", "Review & Classify"];
export const normalizeHeader = (value) => String(value || "").trim().toLowerCase();

export const detectImportMapping = (headers = []) => {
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

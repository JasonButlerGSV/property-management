import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  FormControl,
  IconButton,
  InputAdornment,
  List,
  ListItem,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Chip,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import Search from "@mui/icons-material/Search";
import GavelIcon from "@mui/icons-material/Gavel";
import CheckCircle from "@mui/icons-material/CheckCircle";
import EditIcon from "@mui/icons-material/Edit";
import PauseCircle from "@mui/icons-material/PauseCircle";
import AttachMoney from "@mui/icons-material/AttachMoney";
import MoreVert from "@mui/icons-material/MoreVert";
import Delete from "@mui/icons-material/Delete";
import Visibility from "@mui/icons-material/Visibility";
import Close from "@mui/icons-material/Close";
import Description from "@mui/icons-material/Description";

import {
  activateServiceAgreement,
  addServiceAgreementLine,
  cancelServiceAgreement,
  createCustomer,
  createServiceAgreement,
  deleteServiceAgreement,
  getCustomers,
  getPricebookItems,
  getServiceAgreement,
  getServiceAgreementSummary,
  getServiceAgreements,
  updateServiceAgreement,
  pauseServiceAgreement,
  removeServiceAgreementLine,
  resumeServiceAgreement,
} from "../../services/api";

const ACCENT = "#7C5CFC";
const FS_ACCENT = "rgba(20, 184, 166, 0.72)";
const MUTED = "rgba(255,255,255,0.55)";
const PANEL_BG = "rgba(255,255,255,0.03)";
const PANEL_BORDER = "1px solid rgba(255,255,255,0.06)";

const STATUS_COLOR = {
  draft: "#6b7280",
  active: "#22c55e",
  paused: "#f59e0b",
  expired: "#ef4444",
  cancelled: "#9ca3af",
};

const FREQUENCY_OPTIONS = [
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "semi_annual", label: "Semi-Annual" },
  { value: "annual", label: "Annual" },
  { value: "custom", label: "Custom" },
];

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" },
];

const FREQUENCY_STEP = {
  monthly: 1,
  quarterly: 3,
  semi_annual: 6,
  annual: 12,
  custom: 1,
};

const EMPTY_SUMMARY = {
  total: 0,
  draft: 0,
  active: 0,
  paused: 0,
  expired: 0,
  cancelled: 0,
  total_monthly_value: 0,
};

const EMPTY_NEW_FORM = {
  title: "",
  frequency: "monthly",
  startDate: "",
  endDate: "",
  autoRenew: false,
  customerMessage: "",
  notes: "",
};

const EMPTY_DETAIL_FORM = {
  title: "",
  frequency: "monthly",
  startDate: "",
  endDate: "",
  nextServiceDate: "",
  autoRenew: false,
  customerMessage: "",
  notes: "",
};

const EMPTY_NEW_LINE = {
  description: "",
  quantity: "1",
  unitPrice: "0",
  taxRate: "0",
  isTaxable: true,
  pricebookItem: null,
};

const parseList = (response) => {
  const payload = response?.data;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const normalize = (value) => `${value || ""}`.trim().toLowerCase();

const num = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const currency = (value) => num(value).toLocaleString("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const toDateInputValue = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const formatDate = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const parseError = (error) => {
  const payload = error?.response?.data;
  if (!payload) return "Request failed.";
  if (typeof payload === "string") return payload;
  if (typeof payload?.detail === "string") return payload.detail;
  if (typeof payload?.error === "string") return payload.error;
  for (const entry of Object.values(payload)) {
    if (typeof entry === "string") return entry;
    if (Array.isArray(entry) && typeof entry[0] === "string") return entry[0];
  }
  return "Request failed.";
};

const statusChipStyle = (status = "draft") => {
  const color = STATUS_COLOR[normalize(status)] || "#6b7280";
  return {
    backgroundColor: `${color}26`,
    color,
    border: `1px solid ${color}66`,
    textTransform: "capitalize",
    fontWeight: 700,
    fontSize: "0.7rem",
    height: 22,
  };
};

const customerName = (agreement = {}) => {
  if (agreement.customer_name) return agreement.customer_name;
  const customer = agreement.customer || {};
  const full = `${customer.first_name || ""} ${customer.last_name || ""}`.trim();
  return full || customer.company_name || customer.email || "Customer";
};

const agreementNumber = (agreement = {}) => {
  if (agreement.agreement_number) return agreement.agreement_number;
  if (agreement.number) return agreement.number;
  return agreement.id ? `SA-${agreement.id}` : "—";
};

const frequencyLabel = (value = "") => {
  const item = FREQUENCY_OPTIONS.find((entry) => entry.value === value);
  return item?.label || value || "—";
};

const lineTotal = (line = {}) => num(line.quantity) * num(line.unit_price ?? line.unitPrice);

const lineTax = (line = {}) => {
  if (!Boolean(line.is_taxable)) return 0;
  return lineTotal(line) * (num(line.tax_rate ?? line.taxRate) / 100);
};

const generateUpcoming = (agreement = {}, count = 6) => {
  const start = agreement.next_service_date || agreement.start_date;
  if (!start) return [];
  const parsed = new Date(start);
  if (Number.isNaN(parsed.getTime())) return [];
  const step = FREQUENCY_STEP[normalize(agreement.frequency)] || 1;
  const end = agreement.end_date ? new Date(agreement.end_date) : null;

  const rows = [];
  let current = new Date(parsed);
  for (let i = 0; i < count; i++) {
    if (end && current > end) break;
    rows.push(new Date(current));
    const next = new Date(current);
    next.setMonth(next.getMonth() + step);
    current = next;
  }
  return rows;
};

const toTitle = (value = "") =>
  normalize(value)
    .split(/[_\s-]+/g)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");

const mapLinePayload = (line) => ({
  description: line.description,
  quantity: num(line.quantity),
  unit_price: num(line.unitPrice),
  tax_rate: num(line.taxRate),
  is_taxable: Boolean(line.isTaxable),
  pricebook_item: line.pricebookItem?.id || null,
});

const parseCustomerLabel = (customer = {}) => {
  const full = `${customer.first_name || ""} ${customer.last_name || ""}`.trim();
  if (full) return full;
  if (customer.company_name) return customer.company_name;
  return customer.email || "Unknown Customer";
};

function TabPanel({ value, index, children }) {
  if (value !== index) return null;
  return <Box sx={{ mt: 1.5 }}>{children}</Box>;
}

function StatCard({ icon, label, value, color }) {
  return (
    <Card sx={{ p: 2, background: PANEL_BG, border: PANEL_BORDER, color: "#fff", minWidth: 180 }}>
      <CardContent sx={{ p: 0 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="caption" sx={{ color: MUTED }}>
            {label}
          </Typography>
          <Box sx={{ opacity: 0.8 }}>{icon}</Box>
        </Box>
        <Typography variant="h5" sx={{ color, fontWeight: 700, mt: 1 }}>
          {value}
        </Typography>
      </CardContent>
    </Card>
  );
}

function ServiceAgreements() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [agreements, setAgreements] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [openNew, setOpenNew] = useState(false);
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [newForm, setNewForm] = useState(EMPTY_NEW_FORM);
  const [newLines, setNewLines] = useState([]);
  const [savingNew, setSavingNew] = useState(false);

  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [quickCustomer, setQuickCustomer] = useState({ first_name: "", last_name: "", email: "", phone: "" });
  const [quickSaving, setQuickSaving] = useState(false);

  const [pricebook, setPricebook] = useState([]);
  const [pricebookLoading, setPricebookLoading] = useState(false);

  const [lineDialogOpen, setLineDialogOpen] = useState(false);
  const [lineDialogMode, setLineDialogMode] = useState("new");
  const [lineDialogError, setLineDialogError] = useState("");
  const [lineDialogSaving, setLineDialogSaving] = useState(false);
  const [lineItem, setLineItem] = useState(null);
  const [lineForm, setLineForm] = useState(EMPTY_NEW_LINE);

  const [selectedAgreement, setSelectedAgreement] = useState(null);
  const [selectedAgreementDetail, setSelectedAgreementDetail] = useState(null);
  const [selectedLoading, setSelectedLoading] = useState(false);
  const [selectedError, setSelectedError] = useState("");
  const [detailTab, setDetailTab] = useState(0);
  const [editing, setEditing] = useState(false);
  const [detailForm, setDetailForm] = useState(EMPTY_DETAIL_FORM);
  const [savingDetail, setSavingDetail] = useState(false);

  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuAgreement, setMenuAgreement] = useState(null);

  const [actionLoading, setActionLoading] = useState("");

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const showSnackbar = useCallback((message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  }, []);

  const closeSnackbar = () => setSnackbar((previous) => ({ ...previous, open: false }));

  const filtered = useMemo(() => {
    const searchTerm = normalize(search);
    const normalizedStatus = normalize(statusFilter);

    return agreements.filter((agreement) => {
      const matchesSearch =
        !searchTerm
          ? true
          : `${agreement.agreement_number || ""}`.toLowerCase().includes(searchTerm) ||
            normalize(customerName(agreement)).includes(searchTerm) ||
            normalize(agreement.title).includes(searchTerm);
      const matchesStatus = normalizedStatus === "all" || normalize(agreement.status) === normalizedStatus;
      return matchesSearch && matchesStatus;
    });
  }, [agreements, search, statusFilter]);

  const selectedLines = useMemo(() => {
    if (!selectedAgreementDetail) return [];
    return Array.isArray(selectedAgreementDetail.lines) ? selectedAgreementDetail.lines : [];
  }, [selectedAgreementDetail]);

  const lineTotals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    selectedLines.forEach((line) => {
      subtotal += lineTotal(line);
      tax += lineTax(line);
    });
    return { subtotal, tax, total: subtotal + tax };
  }, [selectedLines]);

  const newLineTotals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    newLines.forEach((line) => {
      subtotal += lineTotal(line);
      tax += lineTax(line);
    });
    return { subtotal, tax, total: subtotal + tax };
  }, [newLines]);

  const scheduleRows = useMemo(() => generateUpcoming(selectedAgreementDetail || {}, 6), [selectedAgreementDetail]);

  const loadAgreements = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await getServiceAgreements();
      setAgreements(parseList(response));
    } catch (agreementError) {
      const message = parseError(agreementError);
      setError(message);
      showSnackbar(message, "error");
      setAgreements([]);
    } finally {
      setLoading(false);
    }
  }, [showSnackbar]);

  const loadSummary = useCallback(async () => {
    try {
      const response = await getServiceAgreementSummary();
      const payload = response?.data || {};
      setSummary({
        total: num(payload.total),
        draft: num(payload.draft),
        active: num(payload.active),
        paused: num(payload.paused),
        expired: num(payload.expired),
        cancelled: num(payload.cancelled),
        total_monthly_value: num(payload.total_monthly_value),
      });
    } catch (summaryError) {
      console.error(summaryError);
    }
  }, []);

  const loadCustomers = useCallback(async () => {
    setCustomersLoading(true);
    try {
      const response = await getCustomers();
      setCustomers(parseList(response));
    } catch (customerError) {
      showSnackbar(parseError(customerError), "error");
    } finally {
      setCustomersLoading(false);
    }
  }, [showSnackbar]);

  const loadPricebook = useCallback(async () => {
    setPricebookLoading(true);
    try {
      const response = await getPricebookItems();
      setPricebook(parseList(response));
    } catch (pricebookError) {
      showSnackbar(parseError(pricebookError), "error");
    } finally {
      setPricebookLoading(false);
    }
  }, [showSnackbar]);

  const loadAgreementDetail = useCallback(
    async (agreement) => {
      if (!agreement?.id) return;
      setSelectedLoading(true);
      setSelectedError("");
      try {
        const response = await getServiceAgreement(agreement.id);
        const payload = response?.data || {};
        setSelectedAgreement(payload);
        setSelectedAgreementDetail(payload);
        setDetailForm({
          title: payload.title || "",
          frequency: payload.frequency || "monthly",
          startDate: toDateInputValue(payload.start_date || ""),
          endDate: toDateInputValue(payload.end_date || ""),
          nextServiceDate: toDateInputValue(payload.next_service_date || ""),
          autoRenew: Boolean(payload.auto_renew),
          customerMessage: payload.customer_message || "",
          notes: payload.notes || "",
        });
        setDetailTab(0);
        setEditing(false);
      } catch (detailError) {
        const message = parseError(detailError);
        setSelectedError(message);
        showSnackbar(message, "error");
      } finally {
        setSelectedLoading(false);
      }
    },
    [showSnackbar]
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([loadAgreements(), loadSummary()]);
  }, [loadAgreements, loadSummary]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (selectedAgreement?.id) {
      loadAgreementDetail(selectedAgreement);
    }
  }, [selectedAgreement?.id, loadAgreementDetail, selectedAgreement]);

  const clearNewForm = () => {
    setNewForm(EMPTY_NEW_FORM);
    setNewLines([]);
    setLineForm(EMPTY_NEW_LINE);
    setLineItem(null);
    setSelectedCustomer(null);
    setShowQuickCustomer(false);
  };

  const openAddDialog = async () => {
    clearNewForm();
    setOpenNew(true);
    await Promise.all([loadCustomers(), loadPricebook()]);
  };

  const closeAddDialog = () => {
    setOpenNew(false);
    clearNewForm();
    setQuickCustomer({ first_name: "", last_name: "", email: "", phone: "" });
  };

  const closeDetailDrawer = () => {
    setSelectedAgreement(null);
    setSelectedAgreementDetail(null);
    setSelectedLoading(false);
    setSelectedError("");
    setDetailTab(0);
    setEditing(false);
  };

  const openLineDialog = (mode = "new") => {
    setLineDialogMode(mode);
    setLineDialogError("");
    setLineItem(null);
    setLineForm(EMPTY_NEW_LINE);
    setLineDialogOpen(true);
    if (!pricebook.length) {
      loadPricebook();
    }
  };

  const closeLineDialog = () => {
    setLineDialogOpen(false);
    setLineDialogError("");
    setLineItem(null);
    setLineForm(EMPTY_NEW_LINE);
  };

  const choosePricebookItem = (item) => {
    setLineItem(item);
    if (item) {
      setLineForm((previous) => ({
        ...previous,
        description: item.name || item.description || previous.description,
        unitPrice: item.unit_price !== undefined ? `${item.unit_price}` : previous.unitPrice,
        taxRate: item.tax_rate !== undefined ? `${item.tax_rate}` : previous.taxRate,
        isTaxable: item.is_taxable ?? previous.isTaxable,
      }));
    }
  };

  const handleAddLine = async () => {
    if (!lineForm.description.trim()) {
      setLineDialogError("Description is required.");
      return;
    }

    const quantity = num(lineForm.quantity);
    const unitPrice = num(lineForm.unitPrice);

    if (quantity <= 0) {
      setLineDialogError("Quantity must be greater than 0.");
      return;
    }

    const payload = {
      description: lineForm.description.trim(),
      quantity,
      unit_price: unitPrice,
      tax_rate: num(lineForm.taxRate),
      is_taxable: Boolean(lineForm.isTaxable),
      pricebook_item: lineItem?.id || null,
    };

    setLineDialogSaving(true);
    setLineDialogError("");

    try {
      if (lineDialogMode === "new") {
        setNewLines((previous) => [
          ...previous,
          {
            id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
            description: payload.description,
            quantity: `${payload.quantity}`,
            unitPrice: `${payload.unit_price}`,
            taxRate: `${payload.tax_rate}`,
            isTaxable: payload.is_taxable,
            pricebookItem: lineItem,
          },
        ]);
        setLineDialogOpen(false);
        return;
      }

      if (!selectedAgreementDetail?.id) {
        throw new Error("Select an agreement first.");
      }

      await addServiceAgreementLine(selectedAgreementDetail.id, payload);
      await loadAgreementDetail(selectedAgreementDetail);
      await refreshAll();
      setLineDialogOpen(false);
    } catch (lineError) {
      const message = parseError(lineError);
      setLineDialogError(message);
      showSnackbar(message, "error");
    } finally {
      setLineDialogSaving(false);
    }
  };

  const removeNewLine = (id) => {
    setNewLines((previous) => previous.filter((line) => line.id !== id));
  };

  const removeAgreementLine = async (lineId) => {
    if (!selectedAgreementDetail?.id || !lineId) return;
    setActionLoading(`remove-line-${lineId}`);
    try {
      await removeServiceAgreementLine(selectedAgreementDetail.id, lineId);
      await loadAgreementDetail(selectedAgreementDetail);
      await refreshAll();
      showSnackbar("Line removed.");
    } catch (lineError) {
      showSnackbar(parseError(lineError), "error");
    } finally {
      setActionLoading("");
    }
  };

  const saveAgreement = async (activate = false) => {
    if (!selectedCustomer?.id) {
      showSnackbar("Customer is required.", "error");
      return;
    }

    if (!newForm.title.trim()) {
      showSnackbar("Title is required.", "error");
      return;
    }

    if (!newForm.startDate) {
      showSnackbar("Start date is required.", "error");
      return;
    }

    setSavingNew(true);
    try {
      const response = await createServiceAgreement({
        customer: selectedCustomer.id,
        title: newForm.title.trim(),
        frequency: newForm.frequency,
        start_date: newForm.startDate,
        end_date: newForm.endDate || null,
        auto_renew: Boolean(newForm.autoRenew),
        customer_message: newForm.customerMessage,
        notes: newForm.notes,
      });

      const created = response?.data || {};
      const agreementId = created.id;
      for (const line of newLines) {
        await addServiceAgreementLine(agreementId, mapLinePayload(line));
      }

      if (activate) {
        await activateServiceAgreement(agreementId);
      }

      await refreshAll();
      closeAddDialog();
      showSnackbar(activate ? "Agreement created and activated." : "Agreement saved as draft.");
    } catch (createError) {
      showSnackbar(parseError(createError), "error");
    } finally {
      setSavingNew(false);
    }
  };

  const saveAgreementDetails = async () => {
    if (!selectedAgreement?.id) return;

    if (!detailForm.title.trim()) {
      showSnackbar("Title is required.", "error");
      return;
    }

    setSavingDetail(true);
    try {
      await updateServiceAgreement(selectedAgreement.id, {
        title: detailForm.title.trim(),
        frequency: detailForm.frequency,
        start_date: detailForm.startDate || null,
        end_date: detailForm.endDate || null,
        next_service_date: detailForm.nextServiceDate || null,
        auto_renew: Boolean(detailForm.autoRenew),
        customer_message: detailForm.customerMessage,
        notes: detailForm.notes,
      });
      await refreshAll();
      await loadAgreementDetail(selectedAgreement);
      setEditing(false);
      showSnackbar("Agreement updated.");
    } catch (detailSaveError) {
      showSnackbar(parseError(detailSaveError), "error");
    } finally {
      setSavingDetail(false);
    }
  };

  const handleQuickCustomer = async () => {
    const firstName = quickCustomer.first_name.trim();
    const lastName = quickCustomer.last_name.trim();

    if (!firstName && !lastName && !quickCustomer.email.trim() && !quickCustomer.phone.trim()) {
      showSnackbar("Enter at least a name, email, or phone.", "error");
      return;
    }

    setQuickSaving(true);
    try {
      const response = await createCustomer({
        first_name: firstName,
        last_name: lastName,
        email: quickCustomer.email.trim(),
        phone: quickCustomer.phone.trim(),
      });
      const created = response?.data || {};
      setCustomers((previous) => {
        const withoutDuplicate = previous.filter((customer) => customer.id !== created.id);
        return [created, ...withoutDuplicate];
      });
      setSelectedCustomer(created);
      setShowQuickCustomer(false);
      setQuickCustomer({ first_name: "", last_name: "", email: "", phone: "" });
      showSnackbar("Customer created.");
    } catch (customerError) {
      showSnackbar(parseError(customerError), "error");
    } finally {
      setQuickSaving(false);
    }
  };

  const actOnAgreement = async (agreement, action) => {
    if (!agreement?.id) return;
    setActionLoading(action);

    try {
      if (action === "activate") await activateServiceAgreement(agreement.id);
      if (action === "pause") await pauseServiceAgreement(agreement.id);
      if (action === "resume") await resumeServiceAgreement(agreement.id);
      if (action === "cancel") await cancelServiceAgreement(agreement.id);
      if (action === "delete") {
        await deleteServiceAgreement(agreement.id);
        if (selectedAgreement?.id === agreement.id) {
          closeDetailDrawer();
        }
      }

      await refreshAll();
      if (selectedAgreement?.id === agreement.id && action !== "delete") {
        await loadAgreementDetail(agreement);
      } else if (selectedAgreement?.id === agreement.id && action === "delete") {
        setSelectedAgreement(null);
        setSelectedAgreementDetail(null);
      }

      closeAgreementMenu();
      showSnackbar("Action completed.");
    } catch (actionError) {
      showSnackbar(parseError(actionError), "error");
    } finally {
      setActionLoading("");
      closeAgreementMenu();
    }
  };

  const openAgreementMenu = (event, agreement) => {
    event.stopPropagation();
    setMenuAnchor(event.currentTarget);
    setMenuAgreement(agreement);
  };

  const closeAgreementMenu = () => {
    setMenuAnchor(null);
    setMenuAgreement(null);
  };

  const drawerActions = useMemo(() => {
    const status = normalize(selectedAgreementDetail?.status || "");
    const actions = [];

    if (status === "draft") {
      actions.push({
        key: "activate",
        label: "Activate",
        variant: "contained",
        sx: { backgroundColor: "#22c55e", "&:hover": { backgroundColor: "#16a34a" }, textTransform: "none", color: "#fff" },
      });
      actions.push({
        key: "delete",
        label: "Delete",
        variant: "outlined",
        sx: { borderColor: "#ef4444", color: "#ef4444", textTransform: "none" },
      });
    }

    if (status === "active") {
      actions.push({
        key: "pause",
        label: "Pause",
        variant: "contained",
        sx: { backgroundColor: "#14B8A6", "&:hover": { backgroundColor: "#0F766E" }, textTransform: "none", color: "#fff" },
      });
      actions.push({
        key: "cancel",
        label: "Cancel",
        variant: "outlined",
        sx: { borderColor: "#ef4444", color: "#ef4444", textTransform: "none" },
      });
    }

    if (status === "paused") {
      actions.push({
        key: "resume",
        label: "Resume",
        variant: "contained",
        sx: { backgroundColor: "#22c55e", "&:hover": { backgroundColor: "#16a34a" }, textTransform: "none", color: "#fff" },
      });
      actions.push({
        key: "cancel",
        label: "Cancel",
        variant: "outlined",
        sx: { borderColor: "#ef4444", color: "#ef4444", textTransform: "none" },
      });
    }

    return actions;
  }, [selectedAgreementDetail]);

  const menuActions = useMemo(() => {
    const status = normalize(menuAgreement?.status || "");
    const actions = [];

    if (status === "draft") {
      actions.push({ key: "activate", label: "Activate" });
    }
    if (status === "active") {
      actions.push({ key: "pause", label: "Pause" });
    }
    if (status === "paused") {
      actions.push({ key: "resume", label: "Resume" });
    }
    if (status === "active" || status === "paused" || status === "draft") {
      actions.push({ key: "cancel", label: "Cancel" });
    }
    if (status === "draft" || status === "active" || status === "paused") {
      actions.push({ key: "delete", label: "Delete" });
    }

    return actions;
  }, [menuAgreement]);

  const selectedAgreementStatus = normalize(selectedAgreementDetail?.status || selectedAgreement?.status || "");
  const selectedAgreementTitle = selectedAgreementDetail?.title || selectedAgreement?.title || "";
  const selectedAgreementCustomer = customerName(selectedAgreementDetail || selectedAgreement || {});
  const selectedAgreementNumber = agreementNumber(selectedAgreementDetail || selectedAgreement || {});

  return (
    <Box sx={{ p: { xs: 1.5, md: 2.5 }, color: "#fff", minHeight: "100vh", background: "transparent" }}>
      <Snackbar
        open={snackbar.open}
        autoHideDuration={5000}
        onClose={closeSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert
          onClose={closeSnackbar}
          severity={snackbar.severity}
          sx={{ width: "100%", backgroundColor: "rgba(17,24,39,0.95)" }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>

      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          justifyContent: "space-between",
          gap: 1.5,
          alignItems: { xs: "flex-start", sm: "center" },
        }}
      >
        <Box>
          <Typography variant="h4" sx={{ color: "#fff", fontWeight: 800 }}>
            Service Agreements
          </Typography>
          <Typography sx={{ color: MUTED, mt: 0.4 }}>Manage recurring service contracts</Typography>
        </Box>
        <Button
          variant="contained"
          onClick={openAddDialog}
          startIcon={<Add />}
          sx={{ backgroundColor: ACCENT, color: "#fff", textTransform: "none", borderRadius: 2 }}
        >
          + New Agreement
        </Button>
      </Box>

      <Box
        sx={{
          mt: 2,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 1.5,
        }}
      >
        <StatCard
          icon={<GavelIcon fontSize="small" sx={{ color: FS_ACCENT }} />}
          label="Total Agreements"
          value={num(summary.total)}
          color={FS_ACCENT}
        />
        <StatCard
          icon={<CheckCircle fontSize="small" sx={{ color: "#22c55e" }} />}
          label="Active"
          value={num(summary.active)}
          color="#22c55e"
        />
        <StatCard
          icon={<EditIcon fontSize="small" sx={{ color: "#6b7280" }} />}
          label="Draft"
          value={num(summary.draft)}
          color="#6b7280"
        />
        <StatCard
          icon={<PauseCircle fontSize="small" sx={{ color: "#f59e0b" }} />}
          label="Paused"
          value={num(summary.paused)}
          color="#f59e0b"
        />
        <StatCard
          icon={<AttachMoney fontSize="small" sx={{ color: ACCENT }} />}
          label="Monthly Recurring Value"
          value={currency(summary.total_monthly_value)}
          color={ACCENT}
        />
      </Box>

      <Paper
        sx={{
          mt: 2,
          backgroundColor: PANEL_BG,
          border: PANEL_BORDER,
          borderRadius: 2,
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            p: 2,
            borderBottom: PANEL_BORDER,
            display: "grid",
            gap: 1.5,
            gridTemplateColumns: { xs: "1fr", sm: "1fr auto" },
            alignItems: "end",
          }}
        >
          <TextField
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            size="small"
            placeholder="Search agreements"
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search sx={{ color: MUTED, fontSize: 18 }} />
                </InputAdornment>
              ),
              sx: { color: "#fff" },
            }}
            fullWidth
            sx={{
              maxWidth: { sm: 360 },
              "& .MuiOutlinedInput-root": { borderRadius: 2 },
            }}
          />
          <FormControl size="small" sx={{ minWidth: 220 }}>
            <Select
              fullWidth
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              sx={{
                color: "#fff",
                backgroundColor: "rgba(255,255,255,0.02)",
                borderRadius: 2,
              }}
            >
              {STATUS_OPTIONS.map((status) => (
                <MenuItem key={status.value} value={status.value}>
                  {status.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>

        {loading ? (
          <Box sx={{ p: 8, display: "flex", justifyContent: "center" }}>
            <CircularProgress sx={{ color: ACCENT }} />
          </Box>
        ) : error ? (
          <Box sx={{ p: 3 }}>
            <Alert severity="error" action={<Button color="inherit" size="small" onClick={refreshAll}>Retry</Button>}>
              {error}
            </Alert>
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "12%" }}>Agreement #</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "16%" }}>Customer</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "18%" }}>Title</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "10%" }}>Status</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "10%" }}>Frequency</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "8%" }}>Lines</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "10%" }} align="right">Total</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "11%" }}>Start Date</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "11%" }}>End Date</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "10%" }} align="center">Auto-Renew</TableCell>
                  <TableCell sx={{ color: "rgba(255,255,255,0.7)", width: "10%" }} align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11}>
                      <Box
                        sx={{
                          py: 8,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 1,
                          color: MUTED,
                        }}
                      >
                        <Description sx={{ fontSize: 48, opacity: 0.35 }} />
                        <Typography>
                          {agreements.length === 0 ? "No service agreements yet" : "No matching service agreements"}
                        </Typography>
                      </Box>
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((agreement) => {
                    const status = normalize(agreement.status || "draft");
                    const statusLabel = toTitle(status);
                    const agreementLineCount = num(agreement.line_count || (Array.isArray(agreement.lines) ? agreement.lines.length : 0));

                    return (
                      <TableRow
                        hover
                        key={agreement.id}
                        sx={{ cursor: "pointer" }}
                        onClick={() => setSelectedAgreement(agreement)}
                      >
                        <TableCell>
                          <Typography
                            variant="body2"
                            sx={{
                              color: "#fff",
                              fontFamily: '"'
                                + "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", \"Courier New\", monospace" +
                                "'",
                              fontWeight: 700,
                              letterSpacing: 0.2,
                            }}
                          >
                            {agreementNumber(agreement)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "#fff" }}>
                            {customerName(agreement)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {agreement.title || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={statusLabel}
                            sx={statusChipStyle(status)}
                          />
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={frequencyLabel(agreement.frequency || "monthly")}
                            sx={{
                              fontWeight: 600,
                              textTransform: "capitalize",
                              borderRadius: 1.25,
                              border: "1px solid rgba(255,255,255,0.12)",
                              color: "rgba(255,255,255,0.82)",
                              backgroundColor: "rgba(255,255,255,0.04)",
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {agreementLineCount}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {currency(agreement.total)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {formatDate(agreement.start_date)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {agreement.end_date ? formatDate(agreement.end_date) : "Ongoing"}
                          </Typography>
                        </TableCell>
                        <TableCell align="center">
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.85)" }}>
                            {Boolean(agreement.auto_renew) ? "Yes" : "No"}
                          </Typography>
                        </TableCell>
                        <TableCell align="right" onClick={(event) => event.stopPropagation()}>
                          <IconButton
                            size="small"
                            sx={{ color: "rgba(255,255,255,0.75)" }}
                            onClick={() => setSelectedAgreement(agreement)}
                          >
                            <Visibility fontSize="small" />
                          </IconButton>
                          <IconButton
                            size="small"
                            sx={{ color: "rgba(255,255,255,0.75)" }}
                            onClick={(event) => openAgreementMenu(event, agreement)}
                          >
                            <MoreVert fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Drawer
        anchor="right"
        open={Boolean(selectedAgreement)}
        onClose={closeDetailDrawer}
        PaperProps={{
          sx: {
            width: { xs: "100%", sm: 650 },
            maxWidth: "650px",
            backgroundColor: "rgba(17,24,39,0.98)",
            borderLeft: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        <Box
          sx={{
            p: 2,
            borderBottom: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 1,
          }}
        >
          <Box>
            <Typography
              variant="h5"
              sx={{
                color: "#fff",
                fontWeight: 700,
                fontFamily:
                  '"ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace"'
              }}
            >
              {selectedAgreementNumber}
            </Typography>
            <Chip
              size="small"
              label={toTitle(selectedAgreementStatus || "draft")}
              sx={statusChipStyle(selectedAgreementStatus || "draft")}
            />
            <Typography sx={{ color: MUTED, mt: 0.5 }}>{selectedAgreementCustomer}</Typography>
          </Box>
          <IconButton onClick={closeDetailDrawer} size="small" sx={{ color: "#fff" }}>
            <Close />
          </IconButton>
        </Box>

        <Box sx={{ p: 2 }}>
          <Typography
            variant="subtitle1"
            sx={{ color: "#fff", mb: 1, fontWeight: 700 }}
          >
            {selectedAgreementTitle}
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {drawerActions.map((action) => {
              const disabled = actionLoading === action.key;
              return (
                <Button
                  key={action.key}
                  size="small"
                  variant={action.variant || "contained"}
                  onClick={() => actOnAgreement(selectedAgreementDetail || selectedAgreement, action.key)}
                  disabled={disabled}
                  sx={action.sx}
                >
                  {disabled ? "..." : action.label}
                </Button>
              );
            })}
          </Stack>
        </Box>

        {selectedLoading ? (
          <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <CircularProgress sx={{ color: ACCENT }} />
          </Box>
        ) : selectedError ? (
          <Box sx={{ p: 2 }}>
            <Alert severity="error">{selectedError}</Alert>
          </Box>
        ) : (
          <Box sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1.5, minHeight: 0, flex: 1 }}>
            <Tabs
              value={detailTab}
              onChange={(event, nextTab) => setDetailTab(nextTab)}
              sx={{
                minHeight: 36,
                "& .MuiTab-root": { color: "rgba(255,255,255,0.7)", textTransform: "none" },
              }}
            >
              <Tab label="Line Items" />
              <Tab label="Details" />
              <Tab label="Schedule" />
            </Tabs>

            <TabPanel value={detailTab} index={0}>
              <Box sx={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: 1, p: 1.5 }}>
                <Box
                  sx={{
                    mb: 1.5,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 1,
                    flexWrap: "wrap",
                  }}
                >
                  <Typography variant="subtitle1" sx={{ color: "#fff", fontWeight: 600 }}>
                    Line Items
                  </Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => openLineDialog("detail")}
                    disabled={Boolean(actionLoading)}
                    sx={{ borderColor: "rgba(255,255,255,0.35)", color: "#fff", textTransform: "none" }}
                  >
                    + Add Line
                  </Button>
                </Box>

                {selectedLines.length === 0 ? (
                  <Typography sx={{ color: MUTED, mb: 1.5 }}>No line items yet.</Typography>
                ) : (
                  <TableContainer component={Paper} sx={{ borderRadius: 1, border: "1px solid rgba(255,255,255,0.12)" }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Description</TableCell>
                          <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Qty</TableCell>
                          <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Unit Price</TableCell>
                          <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Line Total</TableCell>
                          <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Tax</TableCell>
                          <TableCell sx={{ color: "rgba(255,255,255,0.7)" }} align="right">
                            Remove
                          </TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {selectedLines.map((line) => {
                          const rowId = line?.id;
                          const lineTotalValue = lineTotal(line);
                          const lineTaxValue = lineTax(line);
                          return (
                            <TableRow key={rowId || `${line.description}-${lineTotalValue}`}>
                              <TableCell sx={{ color: "#fff" }}>{line.description || "—"}</TableCell>
                              <TableCell sx={{ color: "#fff" }}>{num(line.quantity) || 0}</TableCell>
                              <TableCell sx={{ color: "#fff" }}>{currency(line.unit_price)}</TableCell>
                              <TableCell sx={{ color: "#fff" }}>{currency(lineTotalValue)}</TableCell>
                              <TableCell sx={{ color: "#fff" }}>{currency(lineTaxValue)}</TableCell>
                              <TableCell align="right">
                                <IconButton
                                  size="small"
                                  onClick={() => removeAgreementLine(rowId)}
                                  disabled={!rowId || Boolean(actionLoading)}
                                  sx={{ color: "#ef4444" }}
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
                )}

                <Box sx={{ mt: 1.5, display: "flex", justifyContent: "flex-end" }}>
                  <Box sx={{ width: { xs: "100%", sm: 280 } }}>
                    <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">Subtotal</Typography>
                      <Typography sx={{ color: "#fff" }} variant="body2">{currency(lineTotals.subtotal)}</Typography>
                    </Box>
                    <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">Tax</Typography>
                      <Typography sx={{ color: "#fff" }} variant="body2">{currency(lineTotals.tax)}</Typography>
                    </Box>
                    <Divider sx={{ borderColor: "rgba(255,255,255,0.12)", mb: 0.5 }} />
                    <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">Total</Typography>
                      <Typography sx={{ color: "#fff", fontWeight: 700 }} variant="body2">{currency(lineTotals.total)}</Typography>
                    </Box>
                  </Box>
                </Box>
              </Box>
            </TabPanel>

            <TabPanel value={detailTab} index={1}>
              {editing ? (
                <Box sx={{ display: "grid", gap: 1.5 }}>
                  <TextField
                    size="small"
                    label="Title"
                    value={detailForm.title}
                    onChange={(event) => setDetailForm((previous) => ({ ...previous, title: event.target.value }))}
                    InputProps={{ sx: { color: "#fff" } }}
                  />
                  <FormControl size="small">
                    <Select
                      value={detailForm.frequency}
                      onChange={(event) => setDetailForm((previous) => ({ ...previous, frequency: event.target.value }))}
                      sx={{ color: "#fff", backgroundColor: "rgba(255,255,255,0.02)" }}
                    >
                      {FREQUENCY_OPTIONS.map((frequency) => (
                        <MenuItem key={frequency.value} value={frequency.value}>
                          {frequency.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <TextField
                    size="small"
                    label="Start Date"
                    type="date"
                    value={detailForm.startDate}
                    onChange={(event) => setDetailForm((previous) => ({ ...previous, startDate: event.target.value }))}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{ sx: { color: "#fff" } }}
                  />
                  <TextField
                    size="small"
                    label="End Date"
                    type="date"
                    value={detailForm.endDate}
                    onChange={(event) => setDetailForm((previous) => ({ ...previous, endDate: event.target.value }))}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{ sx: { color: "#fff" } }}
                  />
                  <TextField
                    size="small"
                    label="Next Service Date"
                    type="date"
                    value={detailForm.nextServiceDate}
                    onChange={(event) => setDetailForm((previous) => ({ ...previous, nextServiceDate: event.target.value }))}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{ sx: { color: "#fff" } }}
                  />
                  <Checkbox
                    checked={Boolean(detailForm.autoRenew)}
                    onChange={(event) => setDetailForm((previous) => ({ ...previous, autoRenew: event.target.checked }))}
                    sx={{ color: MUTED, alignSelf: "flex-start", padding: 0 }}
                  />
                  <Typography sx={{ color: MUTED, mt: -1, mb: -1 }}>Auto-Renew</Typography>
                  <TextField
                    label="Customer Message"
                    size="small"
                    multiline
                    minRows={3}
                    value={detailForm.customerMessage}
                    onChange={(event) => setDetailForm((previous) => ({ ...previous, customerMessage: event.target.value }))}
                    InputProps={{ sx: { color: "#fff" } }}
                  />
                  <TextField
                    label="Internal Notes"
                    size="small"
                    multiline
                    minRows={3}
                    value={detailForm.notes}
                    onChange={(event) => setDetailForm((previous) => ({ ...previous, notes: event.target.value }))}
                    InputProps={{ sx: { color: "#fff" } }}
                  />
                  <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end" }}>
                    <Button size="small" onClick={() => setEditing(false)} disabled={savingDetail}>
                      Cancel
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      onClick={saveAgreementDetails}
                      disabled={savingDetail}
                      sx={{ backgroundColor: ACCENT, textTransform: "none" }}
                    >
                      {savingDetail ? "Saving..." : "Save"}
                    </Button>
                  </Box>
                </Box>
              ) : (
                <Box sx={{ display: "grid", gap: 1.5 }}>
                  <Box sx={{ display: "flex", gap: 1, justifyContent: "space-between", alignItems: "flex-start" }}>
                    <Box>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="caption">Customer</Typography>
                      <Typography sx={{ color: "#fff", fontWeight: 600 }}>{selectedAgreementCustomer}</Typography>
                    </Box>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => setEditing(true)}
                      startIcon={<EditIcon />}
                      sx={{ borderColor: "rgba(255,255,255,0.35)", color: "#fff", textTransform: "none" }}
                    >
                      Edit
                    </Button>
                  </Box>
                  <Divider sx={{ borderColor: "rgba(255,255,255,0.12)" }} />
                  <Box sx={{ display: "grid", gap: 1.2 }}>
                    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5 }}>
                      <Box>
                        <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="caption">Frequency</Typography>
                        <Chip
                          size="small"
                          label={frequencyLabel(selectedAgreementDetail?.frequency || "monthly")}
                          sx={{ mt: 0.5, textTransform: "capitalize", border: "1px solid rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)" }}
                        />
                      </Box>
                      <Box>
                        <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="caption">Auto-Renew</Typography>
                        <Typography sx={{ color: "#fff", fontWeight: 600 }}>
                          {Boolean(selectedAgreementDetail?.auto_renew) ? "Yes" : "No"}
                        </Typography>
                      </Box>
                      <Box>
                        <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="caption">Start Date</Typography>
                        <Typography sx={{ color: "#fff", fontWeight: 600 }}>{formatDate(selectedAgreementDetail?.start_date)}</Typography>
                      </Box>
                      <Box>
                        <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="caption">End Date</Typography>
                        <Typography sx={{ color: "#fff", fontWeight: 600 }}>
                          {selectedAgreementDetail?.end_date ? formatDate(selectedAgreementDetail.end_date) : "Ongoing"}
                        </Typography>
                      </Box>
                    </Box>
                    <Box>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="caption">Next Service Date</Typography>
                      <Typography sx={{ color: "#fff", fontWeight: 600 }}>
                        {selectedAgreementDetail?.next_service_date ? formatDate(selectedAgreementDetail.next_service_date) : "—"}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="caption">Customer Message</Typography>
                      <Typography sx={{ color: "#fff" }}>
                        {selectedAgreementDetail?.customer_message || "—"}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="caption">Internal Notes</Typography>
                      <Typography sx={{ color: "#fff" }}>
                        {selectedAgreementDetail?.notes || "—"}
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              )}
            </TabPanel>

            <TabPanel value={detailTab} index={2}>
              <Paper variant="outlined" sx={{ p: 1.5, borderColor: "rgba(255,255,255,0.12)" }}>
                <Typography variant="subtitle1" sx={{ color: "#fff", mb: 1 }}>
                  Upcoming Service Timeline
                </Typography>
                {scheduleRows.length === 0 ? (
                  <Typography sx={{ color: MUTED }}>No services scheduled</Typography>
                ) : (
                  <List dense>
                    {scheduleRows.map((row, index) => (
                      <ListItem key={`${row.toISOString()}-${index}`} divider={index < scheduleRows.length - 1}>
                        <ListItemText
                          primary={formatDate(row)}
                          secondary={`Service ${index + 1}`}
                          primaryTypographyProps={{ color: "#fff" }}
                          secondaryTypographyProps={{ color: MUTED }}
                        />
                      </ListItem>
                    ))}
                  </List>
                )}
              </Paper>
            </TabPanel>
          </Box>
        )}
      </Drawer>
      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeAgreementMenu} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
        {menuActions.map((action) => (
          <MenuItem
            key={action.key}
            onClick={() => actOnAgreement(menuAgreement, action.key)}
            disabled={Boolean(actionLoading)}
          >
            {action.label}
          </MenuItem>
        ))}
      </Menu>

      <Dialog
        open={openNew}
        onClose={closeAddDialog}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            backgroundColor: "rgba(17,24,39,0.98)",
            border: "1px solid rgba(255,255,255,0.08)",
          },
        }}
      >
        <DialogTitle sx={{ color: "#fff" }}>New Service Agreement</DialogTitle>
        <DialogContent sx={{ color: "#fff", display: "grid", gap: 1.5 }}>
          <Autocomplete
            options={customers}
            loading={customersLoading}
            value={selectedCustomer}
            onChange={(event, value) => setSelectedCustomer(value)}
            getOptionLabel={parseCustomerLabel}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(inputProps) => (
              <TextField
                {...inputProps}
                size="small"
                label="Customer"
                InputProps={{
                  ...inputProps.InputProps,
                  sx: { color: "#fff" },
                }}
              />
            )}
          />

          {showQuickCustomer ? (
            <Paper
              variant="outlined"
              sx={{
                p: 1.5,
                borderColor: "rgba(255,255,255,0.12)",
                display: "grid",
                gap: 1,
              }}
            >
              <Typography variant="body2" sx={{ color: "#fff", fontWeight: 600 }}>
                New Customer
              </Typography>
              <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                <TextField
                  size="small"
                  label="First name"
                  value={quickCustomer.first_name}
                  onChange={(event) => setQuickCustomer((previous) => ({ ...previous, first_name: event.target.value }))}
                  InputProps={{ sx: { color: "#fff" } }}
                />
                <TextField
                  size="small"
                  label="Last name"
                  value={quickCustomer.last_name}
                  onChange={(event) => setQuickCustomer((previous) => ({ ...previous, last_name: event.target.value }))}
                  InputProps={{ sx: { color: "#fff" } }}
                />
                <TextField
                  size="small"
                  label="Email"
                  value={quickCustomer.email}
                  onChange={(event) => setQuickCustomer((previous) => ({ ...previous, email: event.target.value }))}
                  InputProps={{ sx: { color: "#fff" } }}
                />
                <TextField
                  size="small"
                  label="Phone"
                  value={quickCustomer.phone}
                  onChange={(event) => setQuickCustomer((previous) => ({ ...previous, phone: event.target.value }))}
                  InputProps={{ sx: { color: "#fff" } }}
                />
              </Box>
              <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
                <Button
                  size="small"
                  onClick={() => {
                    setShowQuickCustomer(false);
                    setQuickCustomer({ first_name: "", last_name: "", email: "", phone: "" });
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  onClick={handleQuickCustomer}
                  disabled={quickSaving}
                  sx={{ backgroundColor: ACCENT, textTransform: "none" }}
                >
                  {quickSaving ? "Saving..." : "Save Customer"}
                </Button>
              </Box>
            </Paper>
          ) : (
            <Button
              size="small"
              onClick={() => setShowQuickCustomer(true)}
              sx={{ justifySelf: "flex-start", color: ACCENT }}
            >
              + New Customer
            </Button>
          )}

          <TextField
            size="small"
            label="Title"
            value={newForm.title}
            onChange={(event) => setNewForm((previous) => ({ ...previous, title: event.target.value }))}
            InputProps={{ sx: { color: "#fff" } }}
          />

          <FormControl size="small">
            <Select
              value={newForm.frequency}
              onChange={(event) => setNewForm((previous) => ({ ...previous, frequency: event.target.value }))}
              sx={{ color: "#fff", backgroundColor: "rgba(255,255,255,0.02)" }}
            >
              {FREQUENCY_OPTIONS.map((frequency) => (
                <MenuItem key={frequency.value} value={frequency.value}>
                  {frequency.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
            <TextField
              size="small"
              label="Start Date"
              type="date"
              value={newForm.startDate}
              onChange={(event) => setNewForm((previous) => ({ ...previous, startDate: event.target.value }))}
              InputLabelProps={{ shrink: true }}
              InputProps={{ sx: { color: "#fff" } }}
            />
            <TextField
              size="small"
              label="End Date"
              type="date"
              value={newForm.endDate}
              onChange={(event) => setNewForm((previous) => ({ ...previous, endDate: event.target.value }))}
              InputLabelProps={{ shrink: true }}
              InputProps={{ sx: { color: "#fff" } }}
            />
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Checkbox
              checked={Boolean(newForm.autoRenew)}
              onChange={(event) => setNewForm((previous) => ({ ...previous, autoRenew: event.target.checked }))}
              sx={{ color: MUTED }}
            />
            <Typography sx={{ color: "rgba(255,255,255,0.75)" }}>Auto-Renew</Typography>
          </Box>

          <Box sx={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: 1, p: 1.5 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Typography variant="subtitle2" sx={{ color: "#fff", fontWeight: 600 }}>
                Line Items
              </Typography>
              <Button size="small" variant="outlined" onClick={() => openLineDialog("new")} sx={{ borderColor: "rgba(255,255,255,0.35)", color: "#fff", textTransform: "none" }}>
                + Add Line
              </Button>
            </Box>

            {newLines.length === 0 ? (
              <Typography sx={{ color: MUTED, mt: 1 }}>No line items added yet.</Typography>
            ) : (
              <TableContainer component={Paper} sx={{ borderRadius: 1, border: "1px solid rgba(255,255,255,0.12)", mt: 1 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Description</TableCell>
                      <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Qty</TableCell>
                      <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Unit Price</TableCell>
                      <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Line Total</TableCell>
                      <TableCell sx={{ color: "rgba(255,255,255,0.7)" }} align="right">
                        Remove
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {newLines.map((line) => {
                      const rowId = line.id;
                      return (
                        <TableRow key={rowId || `${line.description}-${rowId}`}>
                          <TableCell sx={{ color: "#fff" }}>{line.description || "—"}</TableCell>
                          <TableCell sx={{ color: "#fff" }}>{num(line.quantity)}</TableCell>
                          <TableCell sx={{ color: "#fff" }}>{currency(line.unitPrice)}</TableCell>
                          <TableCell sx={{ color: "#fff" }}>{currency(lineTotal(line))}</TableCell>
                          <TableCell align="right">
                            <IconButton
                              size="small"
                              onClick={() => removeNewLine(rowId)}
                              sx={{ color: "#ef4444" }}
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
            )}

            <Box sx={{ mt: 1.5, display: "flex", justifyContent: "flex-end" }}>
              <Box sx={{ width: { xs: "100%", sm: 280 } }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                  <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">Subtotal</Typography>
                  <Typography sx={{ color: "#fff" }} variant="body2">{currency(newLineTotals.subtotal)}</Typography>
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                  <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">Tax</Typography>
                  <Typography sx={{ color: "#fff" }} variant="body2">{currency(newLineTotals.tax)}</Typography>
                </Box>
                <Divider sx={{ borderColor: "rgba(255,255,255,0.12)", mb: 0.5 }} />
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                  <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">Total</Typography>
                  <Typography sx={{ color: "#fff", fontWeight: 700 }} variant="body2">{currency(newLineTotals.total)}</Typography>
                </Box>
              </Box>
            </Box>
          </Box>

          <TextField
            label="Customer Message"
            size="small"
            multiline
            minRows={3}
            value={newForm.customerMessage}
            onChange={(event) => setNewForm((previous) => ({ ...previous, customerMessage: event.target.value }))}
            InputProps={{ sx: { color: "#fff" } }}
          />

          <TextField
            label="Internal Notes"
            size="small"
            multiline
            minRows={3}
            value={newForm.notes}
            onChange={(event) => setNewForm((previous) => ({ ...previous, notes: event.target.value }))}
            InputProps={{ sx: { color: "#fff" } }}
          />
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeAddDialog} disabled={savingNew}>
            Cancel
          </Button>
          <Button
            variant="outlined"
            onClick={() => saveAgreement(false)}
            disabled={savingNew}
            sx={{ borderColor: "rgba(255,255,255,0.35)", color: "#fff", textTransform: "none" }}
          >
            {savingNew ? "Saving..." : "Save as Draft"}
          </Button>
          <Button
            variant="contained"
            onClick={() => saveAgreement(true)}
            disabled={savingNew}
            sx={{ backgroundColor: ACCENT, textTransform: "none" }}
          >
            {savingNew ? "Saving..." : "Save & Activate"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={lineDialogOpen}
        onClose={closeLineDialog}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            backgroundColor: "rgba(17,24,39,0.98)",
            border: "1px solid rgba(255,255,255,0.08)",
          },
        }}
      >
        <DialogTitle sx={{ color: "#fff" }}>
          {lineDialogMode === "new" ? "Add Line" : "Add Line"}
        </DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, color: "#fff" }}>
          <Autocomplete
            options={pricebook}
            loading={pricebookLoading}
            value={lineForm.pricebookItem}
            onChange={(event, value) => {
              setLineForm((previous) => ({ ...previous, pricebookItem: value }));
              if (value) choosePricebookItem(value);
            }}
            getOptionLabel={(item) => item?.name || item?.description || ""}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(inputProps) => (
              <TextField
                {...inputProps}
                size="small"
                label="Pricebook Item"
                InputProps={{
                  ...inputProps.InputProps,
                  sx: { color: "#fff" },
                }}
              />
            )}
          />

          <TextField
            size="small"
            label="Description"
            value={lineForm.description}
            onChange={(event) => setLineForm((previous) => ({ ...previous, description: event.target.value }))}
            InputProps={{ sx: { color: "#fff" } }}
          />

          <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
            <TextField
              size="small"
              label="Quantity"
              type="number"
              inputProps={{ min: 0.01, step: 0.01 }}
              value={lineForm.quantity}
              onChange={(event) => setLineForm((previous) => ({ ...previous, quantity: event.target.value }))}
              InputProps={{ sx: { color: "#fff" } }}
            />
            <TextField
              size="small"
              label="Unit Price"
              type="number"
              inputProps={{ min: 0, step: 0.01 }}
              value={lineForm.unitPrice}
              onChange={(event) => setLineForm((previous) => ({ ...previous, unitPrice: event.target.value }))}
              InputProps={{ sx: { color: "#fff" } }}
            />
          </Box>

          <TextField
            size="small"
            label="Tax Rate (%)"
            type="number"
            inputProps={{ min: 0, step: 0.01, max: 100 }}
            value={lineForm.taxRate}
            onChange={(event) => setLineForm((previous) => ({ ...previous, taxRate: event.target.value }))}
            InputProps={{ sx: { color: "#fff" } }}
          />

          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Checkbox
              checked={Boolean(lineForm.isTaxable)}
              onChange={(event) => setLineForm((previous) => ({ ...previous, isTaxable: event.target.checked }))}
              sx={{ color: MUTED }}
            />
            <Typography sx={{ color: "rgba(255,255,255,0.75)" }}>Taxable</Typography>
          </Box>

          {lineDialogError && <Alert severity="error">{lineDialogError}</Alert>}
        </DialogContent>

        <DialogActions>
          <Button onClick={closeLineDialog} disabled={lineDialogSaving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleAddLine}
            disabled={lineDialogSaving}
            sx={{ backgroundColor: ACCENT, textTransform: "none" }}
          >
            {lineDialogSaving ? "Adding..." : "Add"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default ServiceAgreements;

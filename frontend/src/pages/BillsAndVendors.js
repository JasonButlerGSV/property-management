import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  FormControl,
  FormControlLabel,
  FormGroup,
  IconButton,
  InputAdornment,
  InputLabel,
  Menu,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Checkbox,
} from "@mui/material";
import Tooltip from "@mui/material/Tooltip";
import Add from "@mui/icons-material/Add";
import MoreVert from "@mui/icons-material/MoreVert";
import Search from "@mui/icons-material/Search";
import Visibility from "@mui/icons-material/Visibility";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import Payment from "@mui/icons-material/Payment";
import {
  cancelBill,
  createBill,
  approveBill,
  deleteBill,
  getAccountingCategories,
  getBill,
  getBillPayments,
  getBills,
  getProperties,
  getUnits,
  getVendors,
  payBill,
  updateBill,
} from "../services/api";
import PageHeader from "../components/PageHeader";

const ONYX_BLACK = "#111118";
const ONYX_BLACK_HOVER = "#2a2a35";

const neutralInputSx = {
  "& .MuiOutlinedInput-root": {
    "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "#6B6B80" },
    "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#6B6B80" },
  },
  "& .MuiInputLabel-root.Mui-focused": { color: "#6B6B80" },
  "& .MuiSelect-select:focus": { backgroundColor: "transparent" },
};

const tableHeaderSx = {
  backgroundColor: "transparent",
  color: "text.secondary",
  textTransform: "none",
  letterSpacing: "0",
  fontSize: "0.75rem",
  fontWeight: 500,
  borderBottom: "1px solid",
  borderColor: "divider",
  py: 1.2,
};

const parseList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.rows)) return payload.rows;
  return [];
};

const toNumber = (value) => {
  const n = Number(value);
  return Number.isNaN(n) ? 0 : n;
};

const formatMoney = (value) =>
  toNumber(value).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });

const parseDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
};

const toInputDate = (value) => {
  const date = parseDate(value) || new Date();
  return date.toISOString().slice(0, 10);
};

const isTrueValue = (value) => {
  const normalized = normalize(value);
  return normalized === "true" || normalized === "1" || normalized === "yes";
};

const formatDate = (value) => {
  const date = parseDate(value);
  if (!date) return "-";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const normalize = (value) => String(value || "").toLowerCase().trim();

const resolveId = (value) => {
  if (!value && value !== 0) return "";
  if (value && typeof value === "object") {
    if (value.id !== undefined && value.id !== null) return String(value.id);
  }
  return String(value);
};

const daysUntil = (value) => {
  const due = parseDate(value);
  if (!due) return null;
  const now = new Date();
  const dueDate = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.ceil((dueDate - today) / (1000 * 60 * 60 * 24));
};

const BILL_FILTER_OPTIONS = ["all", "draft", "pending", "approved", "overdue", "paid", "cancelled"];

const billAmount = (bill) =>
  toNumber(
    bill.total_amount,
    bill.amount_total,
    bill.amount,
    bill.total,
    bill.amount_due,
    bill.total_amount_cents ? bill.total_amount_cents / 100 : 0,
    0
  );

const billPaid = (bill) => toNumber(bill.paid_amount, bill.amount_paid, bill.paid, 0);

const billBalance = (bill) => {
  if (bill.balance_due !== undefined && bill.balance_due !== null) {
    return Math.max(toNumber(bill.balance_due), 0);
  }
  return Math.max(billAmount(bill) - billPaid(bill), 0);
};

const billStatusFromData = (bill) => {
  const status = normalize(bill.status || bill.payment_status);
  const balance = billBalance(bill);
  const due = daysUntil(bill.due_date || bill.dueDate || bill.due_on);
  if (due !== null && due < 0 && balance > 0 && !["paid", "cancelled"].includes(status)) {
    return "overdue";
  }
  if (["draft", "pending", "approved", "paid", "overdue", "cancelled", "partial"].includes(status)) {
    if (status === "partial") {
      return "pending";
    }
    return status === "overdue" ? "overdue" : status;
  }
  if (balance > 0 && balance < billAmount(bill)) return "pending";
  if (balance <= 0 && billAmount(bill) > 0) return "paid";
  return "pending";
};

const dueMeta = (bill) => {
  const status = billStatusFromData(bill);
  const due = daysUntil(bill.due_date || bill.dueDate || bill.due_on);
  if (["paid", "cancelled", "draft"].includes(status) || due === null) {
    return { text: "", color: null };
  }
  if (due < 0) return { text: `${Math.abs(due)} days overdue`, color: "#f44336" };
  if (due <= 7) return { text: `Due in ${due} days`, color: "#ff9800" };
  return { text: "", color: null };
};

const initialBillForm = {
  vendor_id: "",
  property_id: "",
  unit_id: "",
  bill_number: "",
  description: "",
  category_id: "",
  amount: "",
  tax_amount: "",
  bill_date: toInputDate(new Date()),
  due_date: toInputDate(new Date()),
  is_recurring: false,
  recurring_frequency: "",
  notes: "",
};

const initialPayForm = {
  amount: "",
  payment_date: toInputDate(new Date()),
  payment_method: "check",
  check_number: "",
  reference: "",
  notes: "",
};

const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "check", label: "Check" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "credit_card", label: "Credit Card" },
  { value: "other", label: "Other" },
];

const RECURRENCE = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
];

function BillsAndVendors() {
  const [loading, setLoading] = useState(true);
  const [loadingBills, setLoadingBills] = useState(false);

  const [bills, setBills] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [properties, setProperties] = useState([]);
  const [units, setUnits] = useState([]);
  const [categories, setCategories] = useState([]);

  const [billFilters, setBillFilters] = useState({
    search: "",
    status: "all",
    vendorId: "",
    propertyId: "",
  });

  const [billMenuAnchor, setBillMenuAnchor] = useState(null);
  const [billMenuId, setBillMenuId] = useState("");

  const [billDialogOpen, setBillDialogOpen] = useState(false);
  const [billDialogMode, setBillDialogMode] = useState("create");
  const [billForm, setBillForm] = useState(initialBillForm);
  const [editingBillId, setEditingBillId] = useState("");

  const [payDialogOpen, setPayDialogOpen] = useState(false);
  const [payingBill, setPayingBill] = useState(null);
  const [payForm, setPayForm] = useState(initialPayForm);

  const [billDrawerOpen, setBillDrawerOpen] = useState(false);
  const [selectedBill, setSelectedBill] = useState(null);
  const [billDetailPayments, setBillDetailPayments] = useState([]);

  const [submitting, setSubmitting] = useState(false);
  const [billActionLoading, setBillActionLoading] = useState({});
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const showMessage = useCallback((message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  }, []);

  const closeSnackbar = () => setSnackbar((prev) => ({ ...prev, open: false }));

  const vendorLookup = useMemo(() => {
    const map = new Map();
    vendors.forEach((vendor) => {
      map.set(resolveId(vendor.id), vendor);
    });
    return map;
  }, [vendors]);

  const propertyLookup = useMemo(() => {
    const map = new Map();
    properties.forEach((property) => {
      map.set(resolveId(property.id), property);
    });
    return map;
  }, [properties]);

  const unitLookup = useMemo(() => {
    const map = new Map();
    units.forEach((unit) => {
      map.set(resolveId(unit.id), unit);
    });
    return map;
  }, [units]);

  const categoryLookup = useMemo(() => {
    const map = new Map();
    categories.forEach((category) => {
      map.set(resolveId(category.id), category);
    });
    return map;
  }, [categories]);
  const filteredUnits = useMemo(() => {
    if (!billForm.property_id) {
      return units;
    }
    return units.filter(
      (unit) =>
        resolveId(unit.property_id || unit.property?.id) === String(billForm.property_id)
    );
  }, [billForm.property_id, units]);

  const expenseAccountCategories = useMemo(() => {
    const base = categories.filter((category) => {
      const isExpense = normalize(category.account_type || category.type) === "expense";
      const isHeader = isTrueValue(category.is_header || category.header);
      return isExpense && !isHeader;
    });
    const selectedCategoryId = resolveId(billForm.category_id);
    const selectedCategory = categoryLookup.get(selectedCategoryId);
    if (selectedCategory && !base.some((category) => resolveId(category.id) === selectedCategoryId)) {
      base.push(selectedCategory);
    }
    return base;
  }, [categories, categoryLookup, billForm.category_id]);

  const getBillActionLoading = (billId, action) => {
    const key = `${String(action)}:${String(billId)}`;
    return Boolean(billActionLoading[key]);
  };

  const setBillActionLoadingState = (billId, action, isLoading) => {
    const key = `${String(action)}:${String(billId)}`;
    setBillActionLoading((prev) => {
      if (isLoading) {
        if (prev[key]) return prev;
        return { ...prev, [key]: true };
      }
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const enrichBill = useCallback(
    (bill) => {
      const vendorId = resolveId(bill.vendor_id || bill.vendor?.id || bill.vendor);
      const propertyId = resolveId(bill.property_id || bill.property?.id || bill.property);
      const unitId = resolveId(bill.unit_id || bill.unit?.id || bill.unit);
      const categoryId = resolveId(bill.category_id || bill.category?.id || bill.category);
      const vendor = vendorLookup.get(vendorId);
      const property = propertyLookup.get(propertyId);
      const unit = unitLookup.get(unitId);
      const category = categoryLookup.get(categoryId);
      const status = billStatusFromData(bill);
      return {
        ...bill,
        __vendorId: vendorId,
        __propertyId: propertyId,
        __unitId: unitId,
        __status: status,
        __total: billAmount(bill),
        __paid: billPaid(bill),
        __balance: billBalance(bill),
        __dueMeta: dueMeta(bill),
        __vendor_name: vendor?.name || bill.vendor_name || bill.vendor?.name || "Unknown",
        __vendor_category: vendor?.category?.name || vendor?.category_name || bill.vendor_category || "",
        __property_name: property?.name || bill.property_name || bill.property?.name || "",
        __unit_name: unit?.unit_number || unit?.number || unit?.name || bill.unit_name || "",
        __category_name: category?.name || bill.category_name || bill.category || "",
      };
    },
    [vendorLookup, propertyLookup, unitLookup, categoryLookup]
  );

  const visibleBills = useMemo(() => {
    const query = normalize(billFilters.search);
    return bills
      .map(enrichBill)
      .filter((bill) => {
        const matchesText = !query ||
          normalize(`${bill.__vendor_name} ${bill.description} ${bill.__property_name} ${bill.__category_name} ${bill.bill_number}`).includes(query);
        const matchesStatus = billFilters.status === "all" || bill.__status === billFilters.status;
        const matchesVendor = !billFilters.vendorId || bill.__vendorId === String(billFilters.vendorId);
        const matchesProperty = !billFilters.propertyId || bill.__propertyId === String(billFilters.propertyId);
        return matchesText && matchesStatus && matchesVendor && matchesProperty;
      });
  }, [bills, billFilters, enrichBill]);

  const billsHaveProperties = useMemo(() => {
    return bills.some((bill) => {
      const propId = resolveId(bill.property_id || bill.property?.id || bill.property);
      return propId && propId !== "" && propId !== "0";
    });
  }, [bills]);

  const loadLookups = async () => {
    setLoading(true);
    const [billsRes, vendorsRes, propertiesRes, unitsRes, categoriesRes] = await Promise.allSettled([
      getBills(),
      getVendors(),
      getProperties(),
      getUnits(),
      getAccountingCategories(),
    ]);

    const billsData = parseList(billsRes.status === "fulfilled" ? billsRes.value?.data : []);
    const vendorsData = parseList(vendorsRes.status === "fulfilled" ? vendorsRes.value?.data : []);
    setBills(billsData);
    setVendors(vendorsData);
    setProperties(parseList(propertiesRes.status === "fulfilled" ? propertiesRes.value?.data : []));
    setUnits(parseList(unitsRes.status === "fulfilled" ? unitsRes.value?.data : []));
    setCategories(parseList(categoriesRes.status === "fulfilled" ? categoriesRes.value?.data : []));
    setLoading(false);

    if (billsRes.status === "rejected") {
      showMessage("Could not load bills", "error");
    }
    if (vendorsRes.status === "rejected") {
      showMessage("Could not load vendors", "error");
    }
  };

  useEffect(() => {
    loadLookups();
  }, []);

  const refreshBills = async () => {
    setLoadingBills(true);
    try {
      const billsRes = await getBills();
      setBills(parseList(billsRes?.data));
    } catch {
      showMessage("Could not refresh bills", "warning");
    } finally {
      setLoadingBills(false);
    }
  };

  const openBillMenu = (event, billId) => {
    setBillMenuAnchor(event.currentTarget);
    setBillMenuId(String(billId));
  };

  const closeBillMenu = () => {
    setBillMenuAnchor(null);
    setBillMenuId("");
  };

  const openBillDialog = (mode = "create", bill = null) => {
    setBillDialogMode(mode);
    if (mode === "edit" && bill) {
      setBillForm({
        vendor_id: resolveId(bill.vendor_id || bill.vendor?.id || bill.vendor),
        property_id: resolveId(bill.property_id || bill.property?.id || bill.property),
        unit_id: resolveId(bill.unit_id || bill.unit?.id || bill.unit),
        bill_number: bill.bill_number || bill.number || "",
        description: bill.description || "",
        category_id: resolveId(bill.category_id || bill.category?.id || bill.category),
        amount: String(toNumber(bill.amount || bill.amount_total || bill.total_amount || bill.total || 0)),
        tax_amount: String(toNumber(bill.tax_amount || bill.tax || 0)),
        bill_date: toInputDate(bill.bill_date || bill.date || new Date()),
        due_date: toInputDate(bill.due_date || bill.dueDate || bill.due_on || new Date()),
        is_recurring: normalize(bill.is_recurring || bill.recurring) === "true",
        recurring_frequency: bill.recurring_frequency || bill.frequency || "",
        notes: bill.notes || "",
      });
      setEditingBillId(resolveId(bill.id));
    } else {
      setBillForm({
        ...initialBillForm,
        bill_date: toInputDate(new Date()),
        due_date: toInputDate(new Date()),
      });
      setEditingBillId("");
    }
    setBillDialogOpen(true);
  };

  const closeBillDialog = () => {
    setBillDialogOpen(false);
    setBillForm(initialBillForm);
    setEditingBillId("");
  };

  const openPayDialog = (bill) => {
    const enriched = enrichBill(bill);
    setPayingBill(enriched);
    setPayForm({
      amount: String(enriched.__balance || 0),
      payment_date: toInputDate(new Date()),
      payment_method: "check",
      check_number: "",
      reference: "",
      notes: "",
    });
    setPayDialogOpen(true);
  };

  const closePayDialog = () => {
    setPayDialogOpen(false);
    setPayingBill(null);
    setPayForm(initialPayForm);
  };

  // Fixed: fetch bill details and optional bill payments independently so a payment-endpoint error does not break opening the bill drawer.
  const openBillDrawer = async (bill) => {
    const baseBill = enrichBill(bill);
    setSelectedBill(baseBill);
    setBillDrawerOpen(true);
    setBillDetailPayments(parseList(baseBill?.payments));

    const billId = resolveId(bill?.id);
    if (!billId) {
      return;
    }

    try {
      const [billRes, paymentRes] = await Promise.allSettled([
        getBill(billId),
        typeof getBillPayments === "function"
          ? getBillPayments({ bill_id: billId })
          : Promise.resolve({ data: [] }),
      ]);

      if (billRes.status === "fulfilled" && billRes.value?.data) {
        const billData = billRes.value?.data?.data || billRes.value?.data || bill;
        setSelectedBill(enrichBill(billData));
      }

      if (paymentRes.status === "fulfilled") {
        setBillDetailPayments(parseList(paymentRes.value?.data));
      } else {
        const fallbackPayments = parseList(baseBill?.payments);
        if (fallbackPayments.length === 0) {
          setBillDetailPayments([]);
        } else {
          setBillDetailPayments(fallbackPayments);
        }
      }
    } catch (error) {
      console.error("openBillDrawer failed while refreshing bill details:", error);
      setBillDetailPayments([]);
    }
  };

  const closeBillDrawer = () => {
    setBillDrawerOpen(false);
    setSelectedBill(null);
    setBillDetailPayments([]);
  };

  const submitBill = async () => {
    if (!billForm.vendor_id) {
      showMessage("Vendor is required", "warning");
      return;
    }
    const amount = toNumber(billForm.amount);
    if (!amount || amount <= 0) {
      showMessage("Amount is required", "warning");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        vendor_id: billForm.vendor_id,
        property_id: billForm.property_id || null,
        unit_id: billForm.unit_id || null,
        bill_number: billForm.bill_number,
        description: billForm.description,
        category_id: billForm.category_id || null,
        amount,
        tax_amount: toNumber(billForm.tax_amount),
        bill_date: billForm.bill_date,
        due_date: billForm.due_date,
        is_recurring: !!billForm.is_recurring,
        recurring_frequency: billForm.is_recurring ? billForm.recurring_frequency : null,
        notes: billForm.notes,
      };
      if (billDialogMode === "edit" && editingBillId) {
        await updateBill(editingBillId, payload);
        showMessage("Bill updated");
      } else {
        await createBill(payload);
        showMessage("Bill created");
      }
      await refreshBills();
      closeBillDialog();
    } catch {
      showMessage("Could not save bill", "error");
    } finally {
      setSubmitting(false);
    }
  };


  const submitPayment = async () => {
    if (!payingBill?.id) {
      return;
    }
    const amount = toNumber(payForm.amount);
    if (!amount || amount <= 0) {
      showMessage("Amount is required", "warning");
      return;
    }
    if (amount > toNumber(payingBill.__balance)) {
      showMessage("Amount exceeds balance due", "warning");
      return;
    }
    if (!window.confirm(`Record payment for ${payingBill.__vendor_name || "this bill"}?`)) {
      return;
    }
    const billId = resolveId(payingBill.id);
    setBillActionLoadingState(billId, "pay", true);
    setSubmitting(true);
    try {
      await payBill(payingBill.id, {
        amount,
        payment_date: payForm.payment_date,
        method: payForm.payment_method,
        payment_method: payForm.payment_method,
        check_number: payForm.payment_method === "check" ? payForm.check_number : "",
        reference: payForm.reference,
        notes: payForm.notes,
      });
      showMessage("Payment recorded");
      await refreshBills();
      if (selectedBill && resolveId(selectedBill.id) === resolveId(payingBill.id)) {
        await openBillDrawer(selectedBill);
      }
      closePayDialog();
    } catch {
      showMessage("Could not record payment", "error");
    } finally {
      setSubmitting(false);
      setBillActionLoadingState(billId, "pay", false);
    }
  };

  const approveBillAction = async (bill) => {
    const billId = resolveId(bill?.id || bill);
    if (!billId) {
      return;
    }
    if (!window.confirm("Approve this bill?")) {
      return;
    }
    const enriched = bills.find((item) => resolveId(item.id) === billId) || bill;
    if (!enriched || !enriched.id) {
      return;
    }
    setBillActionLoadingState(billId, "approve", true);
    try {
      await approveBill(billId);
      showMessage("Bill approved");
      await refreshBills();
      if (selectedBill && resolveId(selectedBill.id) === billId) {
        await openBillDrawer(selectedBill);
      }
    } catch {
      showMessage("Could not approve bill", "error");
    } finally {
      setBillActionLoadingState(billId, "approve", false);
    }
  };

  const doBillAction = async (action) => {
    const bill = bills.find((item) => resolveId(item.id) === billMenuId);
    if (!bill) {
      closeBillMenu();
      return;
    }
    if (action === "view") {
      openBillDrawer(bill);
    }
    if (action === "edit") {
      openBillDialog("edit", bill);
    }
    if (action === "cancel") {
      if (window.confirm("Cancel this bill?")) {
        try {
          await cancelBill(billMenuId, {});
          showMessage("Bill cancelled");
          await refreshBills();
        } catch {
          showMessage("Could not cancel bill", "error");
        }
      }
    }
    if (action === "delete") {
      if (window.confirm("Delete this bill?")) {
        try {
          await deleteBill(billMenuId);
          showMessage("Bill deleted");
          await refreshBills();
        } catch {
          showMessage("Could not delete bill", "error");
        }
      }
    }
    closeBillMenu();
  };

  const billStatusLabel = (status) => {
    const labels = { draft: "Draft", pending: "Pending", approved: "Approved", overdue: "Overdue", paid: "Paid", cancelled: "Cancelled" };
    return labels[status] || "Pending";
  };

  const billStatusIndicator = (status, size = "small") => {
    const configs = {
      draft: { color: "#6B7280", label: "Draft" },
      pending: { color: "#EA580C", label: "Pending" },
      approved: { color: "#2563EB", label: "Approved" },
      overdue: { color: "#DC2626", label: "Overdue" },
      paid: { color: "#16A34A", label: "Paid" },
      cancelled: { color: "#6B7280", label: "Cancelled" },
    };
    const c = configs[status] || configs.pending;
    return (
      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, px: 1, py: 0.3, borderRadius: 1, backgroundColor: `${c.color}14`, border: `1px solid ${c.color}18` }}>
        <Box sx={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: c.color, flexShrink: 0 }} />
        <Typography sx={{ fontSize: size === "small" ? "0.72rem" : "0.78rem", fontWeight: 600, color: c.color }}>
          {c.label}
        </Typography>
      </Box>
    );
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "55vh" }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 1320, mx: "auto", px: { xs: 2, md: 3 }, pt: 3, pb: 3, color: "text.primary" }}>
        <PageHeader
          title="Bills"
          subtitle="Track bills, vendor payments, and operating costs."
          actions={(
            <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", justifyContent: { xs: "flex-start", sm: "flex-end" } }}>
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => openBillDialog("create", null)}
              sx={{ bgcolor: ONYX_BLACK, textTransform: "none", "&:hover": { bgcolor: ONYX_BLACK_HOVER } }}
            >
                New Bill
            </Button>
          </Stack>
        )}
      />

      <Paper
        sx={{
          mb: 2,
          p: 2,
          borderRadius: 2,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
          <FormControl size="small" sx={{ minWidth: 150, ...neutralInputSx }}>
            <InputLabel id="bills-status-filter-label" shrink>
              Status
            </InputLabel>
            <Select
              labelId="bills-status-filter-label"
              label="Status"
              displayEmpty
              value={billFilters.status}
              onChange={(event) => setBillFilters((prev) => ({ ...prev, status: event.target.value }))}
              MenuProps={{
                PaperProps: {
                  sx: {
                    "& .MuiMenuItem-root.Mui-selected": {
                      backgroundColor: "rgba(17,17,24,0.08)",
                      "&:hover": { backgroundColor: "rgba(17,17,24,0.12)" },
                    },
                    "& .MuiMenuItem-root:hover": {
                      backgroundColor: "rgba(17,17,24,0.04)",
                    },
                  },
                },
              }}
            >
              <MenuItem value="all">All Statuses</MenuItem>
              <MenuItem value="draft">Draft</MenuItem>
              <MenuItem value="pending">Pending</MenuItem>
              <MenuItem value="approved">Approved</MenuItem>
              <MenuItem value="overdue">Overdue</MenuItem>
              <MenuItem value="paid">Paid</MenuItem>
              <MenuItem value="cancelled">Cancelled</MenuItem>
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 180, ...neutralInputSx }}>
            <InputLabel id="bills-vendor-filter-label" shrink>
              Vendor
            </InputLabel>
            <Select
              labelId="bills-vendor-filter-label"
              label="Vendor"
              displayEmpty
              value={billFilters.vendorId}
              onChange={(event) => setBillFilters((prev) => ({ ...prev, vendorId: event.target.value }))}
              MenuProps={{
                PaperProps: {
                  sx: {
                    "& .MuiMenuItem-root.Mui-selected": {
                      backgroundColor: "rgba(17,17,24,0.08)",
                      "&:hover": { backgroundColor: "rgba(17,17,24,0.12)" },
                    },
                    "& .MuiMenuItem-root:hover": {
                      backgroundColor: "rgba(17,17,24,0.04)",
                    },
                  },
                },
              }}
            >
              <MenuItem value="">All Vendors</MenuItem>
              {vendors.map((vendor) => (
                <MenuItem key={vendor.id} value={String(vendor.id)}>
                  {vendor.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 180, ...neutralInputSx }}>
            <InputLabel id="bills-property-filter-label" shrink>
              Property
            </InputLabel>
            <Select
              labelId="bills-property-filter-label"
              label="Property"
              displayEmpty
              value={billFilters.propertyId}
              onChange={(event) => setBillFilters((prev) => ({ ...prev, propertyId: event.target.value }))}
              MenuProps={{
                PaperProps: {
                  sx: {
                    "& .MuiMenuItem-root.Mui-selected": {
                      backgroundColor: "rgba(17,17,24,0.08)",
                      "&:hover": { backgroundColor: "rgba(17,17,24,0.12)" },
                    },
                    "& .MuiMenuItem-root:hover": {
                      backgroundColor: "rgba(17,17,24,0.04)",
                    },
                  },
                },
              }}
            >
              <MenuItem value="">All Properties</MenuItem>
              {properties.map((property) => (
                <MenuItem key={property.id} value={String(property.id)}>
                  {property.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            fullWidth
            size="small"
            placeholder="Search bills..."
            value={billFilters.search}
            onChange={(event) => setBillFilters((prev) => ({ ...prev, search: event.target.value }))}
            sx={neutralInputSx}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            }}
          />
        </Stack>
      </Paper>

      <TableContainer
        component={Paper}
        sx={{ borderRadius: 2, border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}
      >
        <Table stickyHeader size="small">
          <TableHead>
              <TableRow>
                <TableCell sx={tableHeaderSx}>
                  Vendor
                </TableCell>
                <TableCell sx={tableHeaderSx}>
                  Bill
                </TableCell>
                {billsHaveProperties ? (
                  <TableCell sx={tableHeaderSx}>
                    Property
                  </TableCell>
                ) : null}
                <TableCell sx={tableHeaderSx}>
                  Amount
                </TableCell>
              <TableCell sx={tableHeaderSx}>
                Due Date
              </TableCell>
                    <TableCell sx={tableHeaderSx}>
                      Status
                      </TableCell>
                <TableCell sx={tableHeaderSx} align="right">
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loadingBills ? (
                <TableRow>
                  <TableCell colSpan={billsHaveProperties ? 7 : 6} sx={{ py: 6, textAlign: "center" }}>
                    <CircularProgress size={20} />
                  </TableCell>
                </TableRow>
              ) : visibleBills.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={billsHaveProperties ? 7 : 6}>
                    <Alert severity="info" sx={{ borderRadius: "12px", mt: 1 }}>
                      No bills found.
                    </Alert>
                  </TableCell>
              </TableRow>
            ) : (
              visibleBills.map((bill) => {
                const row = enrichBill(bill);
                const dueInfo = row.__dueMeta;
                const approveLoading = getBillActionLoading(row.id, "approve");
                const payLoading = getBillActionLoading(row.id, "pay");
                return (
                  <TableRow key={row.id || row.bill_number} hover>
                    <TableCell>
                      <Typography sx={{ fontWeight: 700, color: "text.primary" }}>{row.__vendor_name}</Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
                        {row.__vendor_category || "Vendor"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ fontSize: "0.75rem", color: "text.secondary" }} noWrap>
                        {row.bill_number ? `#${row.bill_number}` : "—"}
                      </Typography>
                      <Typography sx={{ fontWeight: 600, color: "text.primary", maxWidth: 280 }} noWrap>
                        {row.description || "No description"}
                      </Typography>
                    </TableCell>
                    {billsHaveProperties ? (
                      <TableCell>
                        <Typography sx={{ color: "text.secondary" }}>{row.__property_name || "-"}</Typography>
                        {row.__unit_name ? (
                          <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
                            Unit {row.__unit_name}
                          </Typography>
                        ) : null}
                      </TableCell>
                    ) : null}
                    <TableCell>
                      <Typography sx={{ fontWeight: 700, color: "text.primary" }}>{formatMoney(row.__total)}</Typography>
                      {row.__paid > 0 ? (
                        <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
                          {formatMoney(row.__paid)} paid / {formatMoney(row.__total)}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ color: dueInfo.color || "text.secondary" }}>
                        {formatDate(row.due_date || row.dueDate || row.due_on)}
                      </Typography>
                      {dueInfo.text ? (
                        <Typography variant="caption" sx={{ color: dueInfo.color, display: "block" }}>
                          {dueInfo.text}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell>{billStatusIndicator(row.__status)}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.25} alignItems="center" justifyContent="flex-end">
                        {(row.__status === "draft" || row.__status === "pending") ? (
                          <Tooltip title="Approve">
                            <IconButton
                              size="small"
                              disabled={approveLoading}
                              onClick={() => approveBillAction(row)}
                              sx={{ color: "#16A34A" }}
                            >
                              {approveLoading ? (
                                <CircularProgress size={16} thickness={5} />
                              ) : (
                                <CheckCircleOutline fontSize="small" />
                              )}
                            </IconButton>
                          </Tooltip>
                        ) : null}
                        {row.__status === "approved" && row.__balance > 0 ? (
                          <Tooltip title="Record Payment">
                            <IconButton
                              size="small"
                              disabled={payLoading || submitting}
                              onClick={() => openPayDialog(row)}
                              sx={{ color: ONYX_BLACK }}
                            >
                              {payLoading ? (
                                <CircularProgress size={16} thickness={5} />
                              ) : (
                                <Payment fontSize="small" />
                              )}
                            </IconButton>
                          </Tooltip>
                        ) : null}
                        <Tooltip title="View">
                          <IconButton size="small" onClick={() => openBillDrawer(row)}>
                            <Visibility fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <IconButton size="small" onClick={(event) => openBillMenu(event, row.id)}>
                          <MoreVert fontSize="small" />
                        </IconButton>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Menu
        anchorEl={billMenuAnchor}
        open={Boolean(billMenuAnchor)}
        onClose={closeBillMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        PaperProps={{
          sx: {
            borderRadius: 2,
            border: "1px solid",
            borderColor: "divider",
            "& .MuiMenuItem-root": { fontSize: "0.8125rem" },
          },
        }}
      >
        <MenuItem onClick={() => doBillAction("view")}>View</MenuItem>
        {selectedBill && billStatusFromData(selectedBill) !== "paid" ? <MenuItem onClick={() => doBillAction("cancel")}>Cancel</MenuItem> : null}
        <MenuItem onClick={() => doBillAction("edit")}>Edit</MenuItem>
        <MenuItem onClick={() => doBillAction("delete")}>Delete</MenuItem>
      </Menu>

      <Drawer
        anchor="right"
        open={billDrawerOpen}
        onClose={closeBillDrawer}
        PaperProps={{ sx: { width: 550, backgroundColor: "background.paper" } }}
      >
        {selectedBill ? (
          <Box sx={{ p: 3, height: "100%", display: "flex", flexDirection: "column" }}>
            <Box sx={{ mb: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="start" sx={{ mb: 2 }}>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 700, color: "text.primary" }}>
                    {selectedBill.__vendor_name}
                  </Typography>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    {selectedBill.bill_number ? `#${selectedBill.bill_number}` : "Bill"}
                  </Typography>
                </Box>
                {billStatusIndicator(selectedBill.__status, "small")}
              </Stack>
              <Typography variant="body2" sx={{ color: selectedBill.__dueMeta.color || "text.secondary" }}>
                Due {formatDate(selectedBill.due_date || selectedBill.dueDate || selectedBill.due_on)}
              </Typography>
            </Box>

            <Paper
              sx={{
                p: 2,
                borderRadius: "12px",
                mb: 2,
                backgroundColor: (theme) => (theme.palette.mode === "dark" ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)"),
              }}
            >
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                {formatMoney(selectedBill.__total)}
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
                Paid: {formatMoney(selectedBill.__paid)}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: selectedBill.__balance > 0 ? "#ef4444" : "#22c55e", mt: 0.5 }}>
                Remaining: {formatMoney(selectedBill.__balance)}
              </Typography>
            </Paper>

            <Divider sx={{ borderColor: "divider", mb: 1.5 }} />
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
              Details
            </Typography>
            <Stack spacing={0.8} sx={{ mb: 2 }}>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Vendor: {selectedBill.__vendor_name}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Property: {selectedBill.__property_name || "-"} {selectedBill.__unit_name ? `(Unit ${selectedBill.__unit_name})` : ""}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Category: {selectedBill.__category_name || "-"}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Bill Date: {formatDate(selectedBill.bill_date)}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Description: {selectedBill.description || "-"}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Notes: {selectedBill.notes || "-"}
              </Typography>
            </Stack>

            <Divider sx={{ borderColor: "divider", mb: 1.5 }} />
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
              Payment history
            </Typography>
            <Box sx={{ flex: 1, overflowY: "auto" }}>
              {billDetailPayments.length ? (
                <Stack spacing={1}>
                  {billDetailPayments.map((payment) => (
                    <Paper
                      key={payment.id || `${payment.reference}-${payment.payment_date}`}
                      sx={{ p: 1.5, borderRadius: "10px", backgroundColor: "background.paper" }}
                    >
                      <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
                        {formatMoney(payment.amount)} - {payment.method || payment.payment_method || "Payment"}
                      </Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {formatDate(payment.payment_date || payment.created_at)} - Ref: {payment.reference || "-"} - {payment.method || payment.payment_method || "-"}
                      </Typography>
                    </Paper>
                  ))}
                </Stack>
              ) : (
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  No payments yet.
                </Typography>
              )}
            </Box>

            <Stack direction="row" spacing={1} sx={{ pt: 1 }}>
              {selectedBill.__status === "approved" && selectedBill.__balance > 0 ? (
                <Button
                  fullWidth
                  variant="contained"
                  sx={{ bgcolor: ONYX_BLACK, textTransform: "none", "&:hover": { bgcolor: ONYX_BLACK_HOVER } }}
                  disabled={getBillActionLoading(selectedBill.id, "pay") || submitting}
                  onClick={() => openPayDialog(selectedBill)}
                  startIcon={
                    getBillActionLoading(selectedBill.id, "pay") ? (
                      <CircularProgress color="inherit" size={14} thickness={6} />
                    ) : null
                  }
                >
                  {getBillActionLoading(selectedBill.id, "pay") ? "Processing..." : "Record Payment"}
                </Button>
              ) : null}
              <Button
                fullWidth
                variant="outlined"
                onClick={() => {
                  closeBillDrawer();
                  openBillDialog("edit", selectedBill);
                }}
              >
                Edit
              </Button>
              <Button
                fullWidth
                variant="outlined"
                color="error"
                disabled={selectedBill.__balance <= 0}
                onClick={async () => {
                  try {
                    await cancelBill(selectedBill.id, {});
                    showMessage("Bill cancelled");
                    await refreshBills();
                    closeBillDrawer();
                  } catch {
                    showMessage("Could not cancel bill", "error");
                  }
                }}
              >
                Cancel Bill
              </Button>
            </Stack>
          </Box>
        ) : (
          <Box sx={{ p: 3 }}>
            <CircularProgress />
          </Box>
        )}
      </Drawer>

      <Dialog
        open={payDialogOpen}
        onClose={closePayDialog}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
          },
        }}
      >
        <DialogTitle>Record Payment</DialogTitle>
        <DialogContent>
          {payingBill ? (
            <>
              <Alert severity="info" sx={{ mb: 2 }}>
                {payingBill.__vendor_name} - {formatMoney(payingBill.__balance)} due
              </Alert>
              <Stack spacing={2}>
                <TextField
                  size="small"
                  fullWidth
                  sx={neutralInputSx}
                  label="Amount"
                  type="number"
                  value={payForm.amount}
                  onChange={(event) => setPayForm((prev) => ({ ...prev, amount: event.target.value }))}
                  inputProps={{ min: 0.01, step: 0.01 }}
                />
                <TextField
                  size="small"
                  fullWidth
                  sx={neutralInputSx}
                  label="Payment Date"
                  type="date"
                  value={payForm.payment_date}
                  onChange={(event) => setPayForm((prev) => ({ ...prev, payment_date: event.target.value }))}
                  InputLabelProps={{ shrink: true }}
                />
                <TextField
                  select
                  size="small"
                  fullWidth
                  sx={neutralInputSx}
                  label="Payment Method"
                  value={payForm.payment_method}
                  onChange={(event) => setPayForm((prev) => ({ ...prev, payment_method: event.target.value }))}
                  SelectProps={{ native: true }}
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method.value} value={method.value}>
                      {method.label}
                    </option>
                  ))}
                </TextField>
                {payForm.payment_method === "check" ? (
                  <TextField
                    size="small"
                    fullWidth
                    sx={neutralInputSx}
                    label="Check Number"
                    value={payForm.check_number}
                    onChange={(event) => setPayForm((prev) => ({ ...prev, check_number: event.target.value }))}
                  />
                ) : null}
                <TextField
                  size="small"
                  fullWidth
                  sx={neutralInputSx}
                  label="Reference"
                  value={payForm.reference}
                  onChange={(event) => setPayForm((prev) => ({ ...prev, reference: event.target.value }))}
                />
                <TextField
                  size="small"
                  fullWidth
                  sx={neutralInputSx}
                  label="Notes"
                  multiline
                  minRows={2}
                  value={payForm.notes}
                  onChange={(event) => setPayForm((prev) => ({ ...prev, notes: event.target.value }))}
                />
              </Stack>
            </>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closePayDialog} sx={{ color: "text.secondary", textTransform: "none" }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={submitting || getBillActionLoading(resolveId(payingBill?.id), "pay")}
            sx={{ bgcolor: ONYX_BLACK, textTransform: "none", "&:hover": { bgcolor: ONYX_BLACK_HOVER } }}
            onClick={submitPayment}
            startIcon={
              getBillActionLoading(resolveId(payingBill?.id), "pay") ? (
                <CircularProgress color="inherit" size={14} thickness={6} />
              ) : null
            }
          >
            {getBillActionLoading(resolveId(payingBill?.id), "pay") ? "Processing..." : "Record Payment"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={billDialogOpen}
        onClose={closeBillDialog}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
          },
        }}
      >
        <DialogTitle>{billDialogMode === "edit" ? "Edit Bill" : "Create Bill"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl fullWidth size="small" sx={{ ...neutralInputSx }}>
              <Typography variant="caption" sx={{ color: "text.secondary", mb: 0.5 }}>
                Vendor
              </Typography>
              <Select
                value={billForm.vendor_id}
                onChange={(event) => setBillForm((prev) => ({ ...prev, vendor_id: event.target.value }))}
                displayEmpty
              >
                <MenuItem value="">Select vendor</MenuItem>
                {vendors.map((vendor) => (
                  <MenuItem key={vendor.id} value={vendor.id}>
                    {vendor.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Stack direction="row" spacing={2}>
              <FormControl fullWidth size="small" sx={{ ...neutralInputSx }}>
                <Typography variant="caption" sx={{ color: "text.secondary", mb: 0.5 }}>
                  Property
                </Typography>
                <Select
                  value={billForm.property_id}
                  onChange={(event) =>
                    setBillForm((prev) => ({ ...prev, property_id: event.target.value, unit_id: "" }))}
                  displayEmpty
                >
                  <MenuItem value="">No property</MenuItem>
                  {properties.map((property) => (
                    <MenuItem key={property.id} value={property.id}>
                      {property.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth size="small" sx={{ ...neutralInputSx }}>
                <Typography variant="caption" sx={{ color: "text.secondary", mb: 0.5 }}>
                  Unit
                </Typography>
                <Select
                  value={billForm.unit_id}
                  onChange={(event) => setBillForm((prev) => ({ ...prev, unit_id: event.target.value }))}
                  displayEmpty
                >
                  <MenuItem value="">No unit</MenuItem>
                  {filteredUnits.map((unit) => (
                    <MenuItem key={unit.id} value={unit.id}>
                      {unit.unit_number || unit.number || unit.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Stack>

              <TextField
                fullWidth
                size="small"
                sx={neutralInputSx}
                label="Bill Number"
                value={billForm.bill_number}
                onChange={(event) => setBillForm((prev) => ({ ...prev, bill_number: event.target.value }))}
              />
              <TextField
                fullWidth
                size="small"
                sx={neutralInputSx}
                label="Description"
                value={billForm.description}
                onChange={(event) => setBillForm((prev) => ({ ...prev, description: event.target.value }))}
              />
            <FormControl fullWidth size="small" sx={{ ...neutralInputSx }}>
                <Typography variant="caption" sx={{ color: "text.secondary", mb: 0.5 }}>
                  Expense Account
                </Typography>
                <Select
                value={billForm.category_id}
                onChange={(event) => setBillForm((prev) => ({ ...prev, category_id: event.target.value }))}
                displayEmpty
              >
                <MenuItem value="">No account</MenuItem>
                {expenseAccountCategories.map((category) => (
                  <MenuItem key={category.id} value={category.id}>
                    {category.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                size="small"
                sx={neutralInputSx}
                label="Amount"
                type="number"
                value={billForm.amount}
                onChange={(event) => setBillForm((prev) => ({ ...prev, amount: event.target.value }))}
              />
              <TextField
                fullWidth
                size="small"
                sx={neutralInputSx}
                label="Tax Amount"
                type="number"
                value={billForm.tax_amount}
                onChange={(event) => setBillForm((prev) => ({ ...prev, tax_amount: event.target.value }))}
              />
            </Stack>

            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                size="small"
                sx={neutralInputSx}
                label="Bill Date"
                type="date"
                value={billForm.bill_date}
                onChange={(event) => setBillForm((prev) => ({ ...prev, bill_date: event.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                fullWidth
                size="small"
                sx={neutralInputSx}
                label="Due Date"
                type="date"
                value={billForm.due_date}
                onChange={(event) => setBillForm((prev) => ({ ...prev, due_date: event.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
            </Stack>

            <FormGroup row>
              <FormControlLabel
                control={<Checkbox checked={billForm.is_recurring} onChange={(event) => setBillForm((prev) => ({ ...prev, is_recurring: event.target.checked }))} />}
                label="Is Recurring"
              />
            </FormGroup>

            {billForm.is_recurring ? (
              <FormControl fullWidth size="small" sx={{ ...neutralInputSx }}>
                <Typography variant="caption" sx={{ color: "text.secondary", mb: 0.5 }}>
                  Recurring Frequency
                </Typography>
                <Select
                  value={billForm.recurring_frequency}
                  onChange={(event) => setBillForm((prev) => ({ ...prev, recurring_frequency: event.target.value }))}
                  displayEmpty
                >
                  <MenuItem value="">Select frequency</MenuItem>
                  {RECURRENCE.map((rec) => (
                    <MenuItem key={rec.value} value={rec.value}>
                      {rec.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            ) : null}

            <TextField
              fullWidth
              size="small"
              sx={neutralInputSx}
              label="Notes"
              multiline
              minRows={2}
              value={billForm.notes}
              onChange={(event) => setBillForm((prev) => ({ ...prev, notes: event.target.value }))}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeBillDialog} sx={{ color: "text.secondary", textTransform: "none" }}>
            Cancel
          </Button>
          <Button
            onClick={submitBill}
            variant="contained"
            disabled={submitting}
            sx={{ bgcolor: ONYX_BLACK, textTransform: "none", "&:hover": { bgcolor: ONYX_BLACK_HOVER } }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={2600}
        onClose={closeSnackbar}
        message={snackbar.message}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      />
    </Box>
  );
}

export default BillsAndVendors;









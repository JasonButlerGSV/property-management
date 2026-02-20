import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Chip,
  Checkbox,
  CircularProgress,
  Drawer,
  IconButton,
  InputAdornment,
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
  useTheme,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import BuildIcon from "@mui/icons-material/Build";
import CloseIcon from "@mui/icons-material/Close";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import SearchIcon from "@mui/icons-material/Search";
import VisibilityIcon from "@mui/icons-material/Visibility";
import {
  assignMaintenanceVendor,
  bulkUpdateMaintenance,
  deleteMaintenanceRequest,
  extractList,
  getMaintenanceRequests,
  getTenants,
  getVendors,
  getWorkOrders,
  patchMaintenanceRequest,
} from "../services/api";
import { useUser } from "../services/userContext";
import BulkActionBar from "../components/BulkActionBar";
import KPIDashboard from "../components/KPIDashboard";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";

const priorityChipStyles = {
  emergency: {
    backgroundColor: "rgba(248,113,113,0.14)",
    color: "#fca5a5",
  },
  high: {
    backgroundColor: "rgba(251,191,36,0.13)",
    color: "#fcd34d",
  },
  medium: {
    backgroundColor: "rgba(196,181,253,0.14)",
    color: "#c4b5fd",
  },
  low: {
    backgroundColor: "rgba(148,163,184,0.14)",
    color: "#9ca3af",
  },
};

const statusChipStyles = {
  submitted: {
    backgroundColor: "rgba(125,211,252,0.12)",
    color: "#bae6fd",
  },
  open: {
    backgroundColor: "rgba(125,211,252,0.12)",
    color: "#bae6fd",
  },
  in_progress: {
    backgroundColor: "rgba(196,181,253,0.14)",
    color: "#c4b5fd",
  },
  completed: {
    backgroundColor: "rgba(148,163,184,0.14)",
    color: "#cbd5e1",
  },
  cancelled: {
    backgroundColor: "rgba(148,163,184,0.12)",
    color: "#9ca3af",
  },
};

const parseList = (payload) => {
  if (Array.isArray(payload) || Array.isArray(payload?.results)) return extractList(payload);
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const toInputDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
};

const toTitle = (value = "") =>
  value
    .toString()
    .split("_")
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(" ");

const formatDate = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
};

const formatCurrency = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "-";
  return `$${amount.toFixed(2)}`;
};

const formatRelativeDate = (value) => {
  if (!value) return "";
  const now = new Date();
  const target = new Date(value);
  if (Number.isNaN(target.getTime())) return "";
  const deltaSeconds = Math.round((target - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const abs = Math.abs(deltaSeconds);
  const units = [
    { label: "year", seconds: 60 * 60 * 24 * 365 },
    { label: "month", seconds: 60 * 60 * 24 * 30 },
    { label: "day", seconds: 60 * 60 * 24 },
    { label: "hour", seconds: 60 * 60 },
    { label: "minute", seconds: 60 },
    { label: "second", seconds: 1 },
  ];

  for (const unit of units) {
    if (abs >= unit.seconds) {
      return rtf.format(Math.round(deltaSeconds / unit.seconds), unit.label);
    }
  }

  return "just now";
};

const getTenantName = (request) => {
  const tenant = request?.tenant_detail || {};
  const full = `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim();
  return full || tenant.username || tenant.email || tenant.name || "Unknown";
};

const getPropertyUnit = (request) => {
  const unitNumber = request?.unit_detail?.unit_number || request?.unit_number || request?.unit || "";
  const propertyName =
    request?.unit_detail?.property_name ||
    request?.property_name ||
    request?.property?.name ||
    request?.unit_detail?.property?.name ||
    "";

  if (propertyName && unitNumber) return `${propertyName} � ${unitNumber}`;
  if (propertyName) return propertyName;
  if (unitNumber) return unitNumber;
  return "�";
};

const getStatusLabel = (status = "") =>
  status === "submitted" ? "Open" : toTitle(status);

const getLatestWorkOrderFromRequest = (request) => {
  const orders = Array.isArray(request?.work_orders) ? request.work_orders : [];
  return orders[0] || null;
};

const getAssignedVendorName = (request) => {
  if (request?.assigned_vendor_name) return request.assigned_vendor_name;
  const latestOrder = getLatestWorkOrderFromRequest(request);
  return latestOrder?.vendor_name || "-";
};

const getRequestWorkOrderStatus = (request) => {
  const status = request?.latest_work_order_status || getLatestWorkOrderFromRequest(request)?.status;
  return status ? toTitle(status) : "-";
};

const getPriorityWeight = (priority = "") => {
  const normalized = priority.toLowerCase();
  if (normalized === "emergency") return 4;
  if (normalized === "high") return 3;
  if (normalized === "medium") return 2;
  if (normalized === "low") return 1;
  return 0;
};

const getStatusSuccessMessage = (status) => {
  if (status === "in_progress") return "Status changed to In Progress";
  if (status === "completed") return "Request completed";
  if (status === "cancelled") return "Request cancelled";
  return "Request updated";
};

const statusFilterOptions = ["All", "Open", "In Progress", "Completed", "Cancelled"];
const priorityFilterOptions = ["All Priorities", "Emergency", "High", "Medium", "Low"];
const sortOptions = ["Newest first", "Oldest first", "Priority (high to low)"];

const tableHeaderCellSx = {
  color: "text.secondary",
  textTransform: "uppercase",
  fontSize: "11px",
  letterSpacing: "0.06em",
  backgroundColor: (theme) =>
    theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
  fontWeight: 600,
  borderBottom: "1px solid",
  borderColor: "divider",
};

function MaintenanceList() {
  const theme = useTheme();
  const { role } = useUser();
  const location = useLocation();
  const navigate = useNavigate();

  const [requests, setRequests] = useState([]);
  const [selectedRequestIds, setSelectedRequestIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [sortValue, setSortValue] = useState("Newest first");
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuRequest, setMenuRequest] = useState(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [vendors, setVendors] = useState([]);
  const [requestWorkOrders, setRequestWorkOrders] = useState([]);
  const [requestWorkOrdersLoading, setRequestWorkOrdersLoading] = useState(false);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [assigningWorkOrder, setAssigningWorkOrder] = useState(false);
  const [assignWorkOrderForm, setAssignWorkOrderForm] = useState({
    vendor_id: "",
    scheduled_date: "",
    estimated_cost: "",
  });

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (role === "tenant") {
        const [requestsRes, tenantsRes] = await Promise.all([
          getMaintenanceRequests(),
          getTenants(),
        ]);
        const tenantId = extractList(tenantsRes.data)[0]?.id;
        return parseList(requestsRes.data || []).filter((item) => {
          const requestTenantId = item.tenant_detail?.id ?? item.tenant;
          return !tenantId || requestTenantId === tenantId;
        });
      }

      return parseList((await getMaintenanceRequests()).data);
    } catch (err) {
      setError("Unable to load maintenance requests.");
      return [];
    } finally {
      setLoading(false);
    }
  }, [role]);

  const loadVendors = useCallback(async () => {
    if (role === "tenant") {
      return;
    }

    try {
      const vendorsRes = await getVendors();
      setVendors(parseList(vendorsRes.data || []));
    } catch {
      setSnackbar({
        open: true,
        message: "Unable to load vendors for assignment.",
        severity: "warning",
      });
    }
  }, [role]);

  const loadWorkOrdersForRequest = useCallback(async (requestId) => {
    if (!requestId || role === "tenant") {
      setRequestWorkOrders([]);
      return [];
    }

    setRequestWorkOrdersLoading(true);
    try {
      const workOrdersRes = await getWorkOrders({ maintenance_request: requestId });
      const workOrdersData = parseList(workOrdersRes.data || []);
      setRequestWorkOrders(workOrdersData);
      return workOrdersData;
    } catch {
      setRequestWorkOrders([]);
      setSnackbar({
        open: true,
        message: "Unable to load work orders for this request.",
        severity: "error",
      });
      return [];
    } finally {
      setRequestWorkOrdersLoading(false);
    }
  }, [role]);

  const openAssignWorkOrderDialog = (requestRecord = selectedRequest) => {
    if (!requestRecord) {
      return;
    }

    setSelectedRequest(requestRecord);
    setAssignWorkOrderForm({
      vendor_id: "",
      scheduled_date: toInputDate(requestRecord.scheduled_date),
      estimated_cost: requestRecord.estimated_cost ?? "",
    });
    setAssignDialogOpen(true);
  };

  const closeAssignWorkOrderDialog = () => {
    setAssignDialogOpen(false);
    setAssignWorkOrderForm({
      vendor_id: "",
      scheduled_date: "",
      estimated_cost: "",
    });
  };

  const handleAssignWorkOrder = async () => {
    if (!selectedRequest?.id) {
      return;
    }

    if (!assignWorkOrderForm.vendor_id) {
      setSnackbar({
        open: true,
        message: "Please select a vendor first.",
        severity: "warning",
      });
      return;
    }

    setAssigningWorkOrder(true);
    try {
      const estimatedCost = Number(assignWorkOrderForm.estimated_cost);
      const payload = { vendor_id: assignWorkOrderForm.vendor_id };

      if (assignWorkOrderForm.scheduled_date) {
        payload.scheduled_date = assignWorkOrderForm.scheduled_date;
      }
      if (Number.isFinite(estimatedCost) && estimatedCost > 0) {
        payload.estimated_cost = estimatedCost;
      }

      await assignMaintenanceVendor(selectedRequest.id, payload);
      setSnackbar({ open: true, message: "Vendor assigned successfully.", severity: "success" });
      closeAssignWorkOrderDialog();
      const refreshedRequests = await loadRequests();
      setRequests(refreshedRequests);
      setSelectedRequestIds((previous) =>
        previous.filter((id) => refreshedRequests.some((requestItem) => requestItem.id === id))
      );
      await loadWorkOrdersForRequest(selectedRequest.id);
    } catch {
      setSnackbar({ open: true, message: "Unable to assign work order.", severity: "error" });
    } finally {
      setAssigningWorkOrder(false);
    }
  };

  const openDrawer = (request) => {
    setSelectedRequest(request);
    setDrawerOpen(true);
    if (role !== "tenant") {
      loadWorkOrdersForRequest(request?.id);
    }
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setSelectedRequest(null);
    setRequestWorkOrders([]);
  };
  const loadAndSetRequests = useCallback(async () => {
    const data = await loadRequests();
    if (role !== "tenant") {
      await loadVendors();
    }
    setRequests(data);
    setSelectedRequestIds((previous) =>
      previous.filter((id) => data.some((requestItem) => requestItem.id === id))
    );
    return data;
  }, [loadRequests, loadVendors, role]);

  const handleDelete = async (requestId) => {
    try {
      await deleteMaintenanceRequest(requestId);
      setSnackbar({ open: true, message: "Maintenance request deleted successfully.", severity: "success" });
      const data = await loadRequests();
      setRequests(data);
      setSelectedRequestIds((previous) =>
        previous.filter((id) => data.some((requestItem) => requestItem.id === id))
      );
      if (selectedRequest && selectedRequest.id === requestId) {
        setSelectedRequest(null);
        setDrawerOpen(false);
        setRequestWorkOrders([]);
      }
    } catch {
      setSnackbar({ open: true, message: "Failed to delete maintenance request.", severity: "error" });
    }
  };

  const openStatusMenu = (event, request) => {
    event.stopPropagation();
    setMenuAnchor(event.currentTarget);
    setMenuRequest(request);
  };

  const closeStatusMenu = () => {
    setMenuAnchor(null);
    setMenuRequest(null);
  };

  const updateRequestStatus = async (request, nextStatus, message = "") => {
    if (!request?.id || isUpdating) return;
    setIsUpdating(true);
    try {
      await patchMaintenanceRequest(request.id, { status: nextStatus });
      const data = await loadRequests();
      setRequests(data);
      setSelectedRequestIds((previous) =>
        previous.filter((id) => data.some((requestItem) => requestItem.id === id))
      );
      const refreshed = data.find((item) => item.id === request.id);
      if (selectedRequest?.id === request.id) {
        setSelectedRequest(refreshed || request);
      }
      setSnackbar({
        open: true,
        message: message || getStatusSuccessMessage(nextStatus),
        severity: "success",
      });
    } catch {
      setSnackbar({
        open: true,
        message: "Failed to update request status.",
        severity: "error",
      });
    } finally {
      setIsUpdating(false);
      closeStatusMenu();
    }
  };

  const filteredRequests = useMemo(() => {
    const search = searchTerm.toLowerCase();
    const list = requests.filter((request) => {
      if (statusFilter !== "All") {
        if (statusFilter === "Open") {
          const isOpenStatus = ["submitted", "open", "pending"].includes(request.status);
          if (!isOpenStatus) return false;
        } else {
          const normalized = statusFilter.toLowerCase().replace(" ", "_");
          if (request.status !== normalized) return false;
        }
      }

      if (priorityFilter !== "All") {
        if ((request.priority || "").toLowerCase() !== priorityFilter.toLowerCase()) return false;
      }

      if (searchTerm) {
        const unitText = `${request.unit_detail?.unit_number || request.unit_number || request.unit || ""}`.toLowerCase();
        return (
          (request.title || "").toLowerCase().includes(search) ||
          unitText.includes(search) ||
          (request.description || "").toLowerCase().includes(search)
        );
      }

      return true;
    });

    if (sortValue === "Newest first") {
      return [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    if (sortValue === "Oldest first") {
      return [...list].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    }

    return [...list].sort((a, b) => {
      const right = getPriorityWeight(b.priority);
      const left = getPriorityWeight(a.priority);
      if (right === left) {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      return right - left;
    });
  }, [requests, searchTerm, statusFilter, priorityFilter, sortValue]);

  const filteredRequestIds = filteredRequests.map((request) => request.id);
  const allFilteredSelected =
    filteredRequestIds.length > 0 &&
    filteredRequestIds.every((id) => selectedRequestIds.includes(id));

  const toggleSelectAllFiltered = (checked) => {
    if (checked) {
      setSelectedRequestIds((previous) =>
        Array.from(new Set([...previous, ...filteredRequestIds]))
      );
      return;
    }
    setSelectedRequestIds((previous) =>
      previous.filter((id) => !filteredRequestIds.includes(id))
    );
  };

  const toggleSelectRequest = (requestId, checked) => {
    setSelectedRequestIds((previous) => {
      if (checked) return Array.from(new Set([...previous, requestId]));
      return previous.filter((id) => id !== requestId);
    });
  };

  const applyBulkStatus = async (nextStatus, successMessage) => {
    if (!selectedRequestIds.length || isUpdating) return;
    setIsUpdating(true);
    try {
      await bulkUpdateMaintenance({
        request_ids: selectedRequestIds,
        status: nextStatus,
      });
      const data = await loadRequests();
      setRequests(data);
      setSelectedRequestIds([]);
      if (selectedRequest?.id) {
        const refreshed = data.find((item) => item.id === selectedRequest.id);
        if (refreshed) {
          setSelectedRequest(refreshed);
        }
      }
      setSnackbar({
        open: true,
        message: successMessage,
        severity: "success",
      });
    } catch {
      setSnackbar({
        open: true,
        message: "Failed to apply bulk status update.",
        severity: "error",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const stats = useMemo(() => {
    return {
      total: requests.length,
      open: requests.filter((request) => ["submitted", "open", "pending"].includes(request.status)).length,
      inProgress: requests.filter((request) => request.status === "in_progress").length,
      completed: requests.filter((request) => request.status === "completed").length,
      emergency: requests.filter((request) => request.priority === "emergency").length,
    };
  }, [requests]);

  const handleMaintenanceKPIClick = (filter) => {
    if (!filter || filter === "all") {
      setStatusFilter("All");
      setPriorityFilter("All");
      return;
    }
    if (filter === "open") {
      setStatusFilter("Open");
      setPriorityFilter("All");
      return;
    }
    if (filter === "in_progress") {
      setStatusFilter("In Progress");
      setPriorityFilter("All");
      return;
    }
    if (filter === "completed") {
      setStatusFilter("Completed");
      setPriorityFilter("All");
      return;
    }
    if (filter === "emergency") {
      setStatusFilter("All");
      setPriorityFilter("emergency");
    }
  };

  const menuActionItems = [
    {
      label: "Mark In Progress",
      status: "in_progress",
      disabled: (request) => request.status === "in_progress" || request.status === "completed" || request.status === "cancelled",
      message: "Status changed to In Progress",
    },
    {
      label: "Mark Completed",
      status: "completed",
      disabled: (request) => request.status === "completed" || request.status === "cancelled",
      message: "Request completed",
    },
    {
      label: "Cancel Request",
      status: "cancelled",
      disabled: (request) => request.status === "cancelled",
      message: "Request cancelled",
    },
  ];

  const getDescriptionPreview = (request) => {
    const text = request.description || "";
    return text.length > 60 ? `${text.slice(0, 60)}...` : text;
  };

  const selectedTimeline = useMemo(() => {
    if (!selectedRequest) {
      return { submittedDate: null, inProgressDate: null, completedDate: null };
    }

    return {
      submittedDate: selectedRequest.created_at || "",
      inProgressDate:
        selectedRequest.status === "in_progress" || selectedRequest.status === "completed"
          ? selectedRequest.updated_at
          : "",
      completedDate:
        selectedRequest.status === "completed"
          ? selectedRequest.completed_date || selectedRequest.updated_at
          : "",
    };
  }, [selectedRequest]);

  useEffect(() => {
    const load = async () => {
      const data = await loadAndSetRequests();
      setSelectedRequest((current) => {
        if (!current) return current;
        const refreshed = data.find((item) => item.id === current.id);
        if (refreshed && role !== "tenant") {
          loadWorkOrdersForRequest(refreshed.id);
        }
        return refreshed || current;
      });
    };
    load();
  }, [loadAndSetRequests, loadWorkOrdersForRequest, role]);

  useEffect(() => {
    if (location.state?.snackbar?.message) {
      setSnackbar({
        open: true,
        message: location.state.snackbar.message,
        severity: location.state.snackbar.severity || "success",
      });
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.pathname, location.state, navigate]);
  return (
    <Box>
      <PageHeader
        title="Maintenance Requests"
        subtitle="Track issues, priorities, and completion status."
        actions={(
          <Button
            component={Link}
            to="/maintenance/new"
            variant="outlined"
            size="small"
            sx={{
              borderColor: "divider",
              color: "text.secondary",
              "&:hover": {
                borderColor: theme.palette.primary.main,
                color: theme.palette.primary.main,
                backgroundColor: "action.hover",
              },
            }}
          >
            <AddRoundedIcon sx={{ mr: 0.6, fontSize: 16 }} />
            Add Request
          </Button>
        )}
      />

      <KPIDashboard
        items={[
          {
            label: "Total Requests",
            value: stats.total,
            icon: <BuildIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
            onClick: () => handleMaintenanceKPIClick("all"),
          },
          {
            label: "Open",
            value: stats.open,
            icon: <BuildIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
            onClick: () => handleMaintenanceKPIClick("open"),
          },
          {
            label: "In Progress",
            value: stats.inProgress,
            icon: <BuildIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
            onClick: () => handleMaintenanceKPIClick("in_progress"),
          },
          {
            label: "Completed",
            value: stats.completed,
            icon: <BuildIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
            onClick: () => handleMaintenanceKPIClick("completed"),
          },
          {
            label: "Emergency",
            value: stats.emergency,
            icon: <BuildIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
            onClick: () => handleMaintenanceKPIClick("emergency"),
          },
        ]}
      />

      <Box
        sx={{
          display: "flex",
          gap: 2,
          mb: 3,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <TextField
          size="small"
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          placeholder="Search requests..."
          sx={{ maxWidth: "300px" }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ color: "text.secondary", fontSize: 18 }} />
              </InputAdornment>
            ),
          }}
        />

        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap" }}>
          {statusFilterOptions.map((status) => (
            <Chip
              key={status}
              label={status}
              size="small"
              onClick={() => setStatusFilter(status)}
              sx={{
                cursor: "pointer",
                borderRadius: "999px",
                border: "1px solid",
                borderColor:
                  statusFilter === status ? "rgba(124,58,237,0.5)" : "divider",
                color: statusFilter === status ? "primary.main" : "text.secondary",
                backgroundColor: statusFilter === status ? "rgba(124,58,237,0.22)" : "transparent",
                "&:hover": {
                  backgroundColor:
                    statusFilter === status
                      ? "rgba(124,58,237,0.25)"
                      : (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                },
              }}
            />
          ))}
        </Stack>

        <Select
          size="small"
          value={priorityFilter}
          onChange={(event) => setPriorityFilter(event.target.value)}
          displayEmpty
          sx={{ minWidth: 170 }}
        >
          {priorityFilterOptions.map((priority) => (
            <MenuItem
              key={priority}
              value={priority === "All Priorities" ? "All" : priority}
            >
              {priority}
            </MenuItem>
          ))}
        </Select>

        <Select
          size="small"
          value={sortValue}
          onChange={(event) => setSortValue(event.target.value)}
          sx={{ minWidth: 190 }}
        >
          {sortOptions.map((option) => (
            <MenuItem key={option} value={option}>
              {option}
            </MenuItem>
          ))}
        </Select>
      </Box>

      {role !== "tenant" ? (
        <BulkActionBar
          selectedCount={selectedRequestIds.length}
          actions={[
            {
              label: "Mark as In Progress",
              onClick: () =>
                applyBulkStatus("in_progress", "Selected requests marked In Progress."),
              disabled: !selectedRequestIds.length || isUpdating,
            },
            {
              label: "Mark as Completed",
              onClick: () =>
                applyBulkStatus("completed", "Selected requests marked Completed."),
              disabled: !selectedRequestIds.length || isUpdating,
            },
            {
              label: "Mark as Acknowledged",
              onClick: () =>
                applyBulkStatus("acknowledged", "Selected requests marked Acknowledged."),
              disabled: !selectedRequestIds.length || isUpdating,
            },
          ]}
        />
      ) : null}

      {loading ? (
        <Box sx={{ minHeight: "38vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.2 }}>
            <CircularProgress size={30} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Loading...
            </Typography>
          </Box>
        </Box>
      ) : null}

      {error ? (
        <Typography sx={{ mb: 2, color: "error.main" }}>{error}</Typography>
      ) : null}

      {!loading && !error && filteredRequests.length === 0 ? (
        <Paper
          sx={{
            borderRadius: "12px",
            border: "1px dashed",
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          {requests.length === 0 ? (
            <EmptyState
              icon={<BuildIcon />}
              title="No maintenance requests"
              description="Maintenance requests from tenants will appear here. You can also create requests on behalf of tenants."
              actionLabel="Add Request"
              onAction={() => navigate("/maintenance/new")}
              actionVariant="contained"
              actionSx={{ backgroundColor: "#7c3aed" }}
            />
          ) : (
            <EmptyState
              icon={<BuildIcon />}
              title="No requests match your filters"
              description="Try adjusting your search or filters."
              minHeight={220}
            />
          )}
        </Paper>
      ) : null}

      {!loading && !error && filteredRequests.length > 0 ? (
        <TableContainer component={Paper} sx={{ borderRadius: "12px", overflowX: "auto", border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}>
          <Table>
            <TableHead>
              <TableRow>
                {role !== "tenant" ? (
                  <TableCell padding="checkbox" sx={tableHeaderCellSx}>
                    <Checkbox
                      checked={allFilteredSelected}
                      indeterminate={
                        !allFilteredSelected &&
                        selectedRequestIds.some((id) => filteredRequestIds.includes(id))
                      }
                      onChange={(event) => toggleSelectAllFiltered(event.target.checked)}
                      sx={{ color: "text.secondary" }}
                    />
                  </TableCell>
                ) : null}
                <TableCell sx={tableHeaderCellSx}>Request</TableCell>
                <TableCell sx={tableHeaderCellSx}>Property � Unit</TableCell>
                <TableCell sx={tableHeaderCellSx}>Priority</TableCell>
                <TableCell sx={tableHeaderCellSx}>Status</TableCell>
                <TableCell sx={tableHeaderCellSx}>Assigned Vendor</TableCell>
                <TableCell sx={tableHeaderCellSx}>Work Order</TableCell>
                <TableCell sx={{ ...tableHeaderCellSx, display: { xs: "none", md: "table-cell" } }}>
                  Est. Cost
                </TableCell>
                <TableCell sx={{ ...tableHeaderCellSx, display: { xs: "none", md: "table-cell" } }}>
                  Actual Cost
                </TableCell>
                <TableCell sx={tableHeaderCellSx}>Submitted</TableCell>
                <TableCell align="right" sx={tableHeaderCellSx}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRequests.map((request) => {
                const statusLabel = getStatusLabel(request.status);
                const priorityStyles =
                  priorityChipStyles[request.priority] || {
                    backgroundColor: "rgba(148,163,184,0.16)",
                    color: "#9ca3af",
                  };
                const statusStyles =
                  statusChipStyles[request.status] || {
                    backgroundColor: "rgba(148,163,184,0.16)",
                    color: "#9ca3af",
                  };

                return (
                  <TableRow
                    key={request.id}
                    sx={{
                      cursor: "pointer",
                      "&:hover": {
                        backgroundColor: (theme) =>
                          theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                      },
                      "& td": {
                        borderBottom: "1px solid",
                        borderColor: "divider",
                        color: "text.primary",
                        verticalAlign: "top",
                      },
                    }}
                    onClick={() => openDrawer(request)}
                  >
                    {role !== "tenant" ? (
                      <TableCell
                        padding="checkbox"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Checkbox
                          checked={selectedRequestIds.includes(request.id)}
                          onChange={(event) =>
                            toggleSelectRequest(request.id, event.target.checked)
                          }
                          sx={{ color: "text.secondary" }}
                        />
                      </TableCell>
                    ) : null}
                    <TableCell>
                      <Typography sx={{ color: "text.primary", fontWeight: 700 }}>
                        {request.title || "Untitled"}
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{
                          mt: 0.4,
                          color: "text.secondary",
                          display: "-webkit-box",
                          WebkitLineClamp: 1,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {getDescriptionPreview(request)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ color: "text.primary" }}>
                        {getPropertyUnit(request)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={toTitle(request.priority)}
                        sx={{
                          ...priorityStyles,
                          textTransform: "capitalize",
                          fontWeight: 500,
                          fontSize: "11px",
                          height: 22,
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={statusLabel}
                        sx={{
                          ...statusStyles,
                          textTransform: "capitalize",
                          fontWeight: 500,
                          fontSize: "11px",
                          height: 22,
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ color: "text.primary" }}>
                        {getAssignedVendorName(request)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ color: "text.primary" }}>
                        {getRequestWorkOrderStatus(request)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
                      <Typography sx={{ color: "text.primary" }}>
                        {formatCurrency(request.estimated_cost)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
                      <Typography sx={{ color: "text.primary" }}>
                        {formatCurrency(request.actual_cost)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ color: "text.primary", fontWeight: 600 }}>
                        {formatDate(request.created_at)}
                      </Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {formatRelativeDate(request.created_at)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                        <IconButton
                          size="small"
                          onClick={(event) => {
                            event.stopPropagation();
                            openDrawer(request);
                          }}
                          sx={{
                            color: "text.secondary",
                            "&:hover": {
                              color: theme.palette.primary.main,
                              backgroundColor: "transparent",
                            },
                          }}
                        >
                          <VisibilityIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                        <IconButton
                          size="small"
                          component={Link}
                          to={`/maintenance/${request.id}/edit`}
                          onClick={(event) => event.stopPropagation()}
                          sx={{
                            color: "text.secondary",
                            "&:hover": {
                              color: theme.palette.primary.main,
                              backgroundColor: "transparent",
                            },
                          }}
                        >
                          <EditIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                        {role !== "tenant" ? (
                          <Button
                            size="small"
                            onClick={(event) => {
                              event.stopPropagation();
                              openAssignWorkOrderDialog(request);
                            }}
                            sx={{
                              textTransform: "none",
                              color: theme.palette.primary.main,
                              minWidth: "auto",
                              px: 1,
                            }}
                          >
                            Assign Vendor
                          </Button>
                        ) : null}
                        {role !== "tenant" ? (
                          <IconButton
                            size="small"
                            onClick={(event) => {
                              event.stopPropagation();
                              openStatusMenu(event, request);
                            }}
                            sx={{
                              color: "text.secondary",
                              "&:hover": {
                                color: theme.palette.text.primary,
                                backgroundColor: "transparent",
                              },
                            }}
                          >
                            <MoreVertIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        ) : null}
                        {role !== "tenant" ? (
                          <IconButton
                            size="small"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleDelete(request.id);
                            }}
                            sx={{
                              color: "text.secondary",
                              "&:hover": {
                                color: theme.palette.error.main,
                                backgroundColor: "transparent",
                              },
                            }}
                          >
                            <DeleteIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        ) : null}
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      ) : null}

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={closeStatusMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {menuActionItems.map((item) => (
          <MenuItem
            key={item.label}
            onClick={() => menuRequest && updateRequestStatus(menuRequest, item.status, item.message)}
            disabled={Boolean(menuRequest && item.disabled(menuRequest))}
          >
            {item.label}
          </MenuItem>
        ))}
      </Menu>

      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={closeDrawer}
        PaperProps={{
          sx: {
            width: { xs: "100%", md: "500px" },
            bgcolor: "background.default",
            borderLeft: "1px solid",
            borderColor: "divider",
          },
        }}
      >
        {selectedRequest ? (
          <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
            <Box
              sx={{
                p: 3,
                borderBottom: "1px solid",
                borderColor: "divider",
                position: "relative",
              }}
            >
              <IconButton
                onClick={closeDrawer}
                sx={{
                  position: "absolute",
                  top: 12,
                  right: 12,
                  color: "text.secondary",
                }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
              <Typography variant="h6" sx={{ pr: 4, fontWeight: 700, color: "text.primary" }}>
                {selectedRequest.title || "Maintenance Request"}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap" }}>
                <Chip
                  label={toTitle(selectedRequest.priority || "low")}
                  size="small"
                  sx={{
                    ...priorityChipStyles[selectedRequest.priority],
                    textTransform: "capitalize",
                    fontSize: "12px",
                    fontWeight: 500,
                  }}
                />
                <Chip
                  label={getStatusLabel(selectedRequest.status)}
                  size="small"
                  sx={{
                    ...statusChipStyles[selectedRequest.status],
                    textTransform: "capitalize",
                    fontSize: "12px",
                    fontWeight: 500,
                  }}
                />
              </Stack>
              <Typography variant="caption" sx={{ mt: 1.2, display: "block", color: "text.secondary" }}>
                Submitted {formatDate(selectedRequest.created_at)}
              </Typography>
            </Box>

            <Box sx={{ p: 3, flex: 1 }}>
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.8 }}>
                Description
              </Typography>
              <Typography sx={{ mb: 2.2, color: "text.primary", lineHeight: 1.7 }}>
                {selectedRequest.description || "No description provided."}
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.8 }}>
                Property � Unit
              </Typography>
              <Typography sx={{ mb: 2.2, color: "text.primary" }}>
                {getPropertyUnit(selectedRequest)}
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.8 }}>
                Submitted by
              </Typography>
              <Typography sx={{ mb: 2.2, color: "text.primary" }}>
                {getTenantName(selectedRequest)}
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.8 }}>
                Date Submitted
              </Typography>
              <Typography sx={{ mb: 2.2, color: "text.primary" }}>
                {formatDate(selectedRequest.created_at)}
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.8 }}>
                Date Completed
              </Typography>
            <Typography sx={{ color: "text.primary" }}>
              {selectedRequest.status === "completed"
                ? formatDate(
                    selectedRequest.completed_date ||
                      selectedRequest.updated_at ||
                      selectedRequest.created_at
                  )
                : "Pending"}
            </Typography>
          </Box>

          <Divider />
          <Box sx={{ p: 3, borderTop: "1px solid", borderColor: "divider" }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.6 }}>
              <Typography sx={{ color: "text.primary", fontWeight: 600 }}>Work Orders</Typography>
              {role === "tenant" ? null : (
                <Button
                  size="small"
                  variant="contained"
                  onClick={openAssignWorkOrderDialog}
                  startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
                >
                  + Assign Vendor
                </Button>
              )}
            </Stack>

            {requestWorkOrdersLoading ? <CircularProgress size={20} /> : null}

            {!requestWorkOrdersLoading && requestWorkOrders.length === 0 ? (
              <Typography sx={{ color: "text.secondary" }}>No assigned work orders yet.</Typography>
            ) : null}

            {requestWorkOrders.map((order) => {
              const priorityStyles =
                priorityChipStyles[order.priority] || {
                  backgroundColor: "rgba(148,163,184,0.16)",
                  color: "#9ca3af",
                };
              const statusStyles =
                statusChipStyles[order.status] || {
                  backgroundColor: "rgba(148,163,184,0.16)",
                  color: "#9ca3af",
                };

              return (
                <Paper
                  key={order.id}
                  variant="outlined"
                  sx={{
                    p: 2,
                    mb: 1.6,
                    borderRadius: "12px",
                    backgroundColor: "background.paper",
                    borderColor: "divider",
                  }}
                >
                  <Stack direction="row" spacing={1} sx={{ mb: 0.8, alignItems: "center", flexWrap: "wrap" }}>
                    <Typography sx={{ color: "text.primary", fontWeight: 700 }}>{order.title || "Work Order"}</Typography>
                    <Chip
                      size="small"
                      label={(order.priority || "low").toUpperCase()}
                      sx={{
                        ...priorityStyles,
                        textTransform: "capitalize",
                        fontWeight: 500,
                        fontSize: "11px",
                        height: 22,
                      }}
                    />
                    <Chip
                      size="small"
                      label={order.status || "Unknown"}
                      sx={{
                        ...statusStyles,
                        textTransform: "capitalize",
                        fontWeight: 500,
                        fontSize: "11px",
                        height: 22,
                      }}
                    />
                  </Stack>
                  <Typography sx={{ color: "text.primary", fontSize: 13 }}>
                    {order.description || "No description provided."}
                  </Typography>
                  <Typography sx={{ color: "text.secondary", mt: 1, fontSize: 12 }}>
                    Vendor: {order.vendor_name || "Unassigned"}
                  </Typography>
                  <Typography sx={{ color: "text.secondary", fontSize: 12 }}>
                    Scheduled: {formatDate(order.scheduled_date)}
                  </Typography>
                  <Typography sx={{ color: "text.secondary", fontSize: 12 }}>
                    Estimated cost: {order.estimated_cost ? `$${order.estimated_cost}` : "�"}
                  </Typography>
                </Paper>
              );
            })}
          </Box>

          <Box sx={{ p: 3, borderTop: "1px solid", borderColor: "divider" }}>
            <Typography sx={{ color: "text.primary", fontWeight: 600, mb: 2 }}>
              Status Timeline
              </Typography>
              <Box sx={{ position: "relative", pl: 2.8 }}>
                <Box
                  sx={{
                    position: "absolute",
                    left: 6,
                    top: 0,
                    bottom: 0,
                    width: 2,
                    borderRadius: 2,
                    backgroundColor: "divider",
                  }}
                />
                {[
                  { label: "Request submitted", date: selectedTimeline.submittedDate },
                  {
                    label: "Marked in progress",
                    date: selectedTimeline.inProgressDate,
                  },
                  { label: "Completed", date: selectedTimeline.completedDate },
                ].map((entry, index) => {
                  const completed = Boolean(entry.date);
                  return (
                    <Box
                      key={entry.label}
                      sx={{ position: "relative", display: "flex", gap: 1.5, mb: index === 2 ? 0 : 2 }}
                    >
                      <Box
                        sx={{
                          position: "absolute",
                          left: -2,
                          mt: 0.4,
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          backgroundColor: completed ? "#8b5cf6" : "divider",
                          border: "2px solid",
                          borderColor: "divider",
                          boxShadow: completed ? "0 0 0 2px rgba(139,92,246,0.2)" : "none",
                        }}
                      />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          sx={{ color: completed ? "text.primary" : "text.disabled", fontWeight: 600, mb: 0.3 }}
                        >
                          {entry.label}
                        </Typography>
                        {entry.date ? (
                          <Typography variant="caption" sx={{ color: "text.secondary" }}>
                            {formatDate(entry.date)} � {formatRelativeDate(entry.date)}
                          </Typography>
                        ) : (
                          <Typography variant="caption" sx={{ color: "text.disabled" }}>
                            Pending
                          </Typography>
                        )}
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Box>

            <Box
              sx={{
                position: "sticky",
                bottom: 0,
                p: 3,
                borderTop: "1px solid",
                borderColor: "divider",
                bgcolor: "background.default",
                display: "flex",
                flexWrap: "wrap",
                gap: 1.2,
                justifyContent: "flex-end",
              }}
            >
              {(() => {
                if (
                  selectedRequest.status === "submitted" ||
                  selectedRequest.status === "open" ||
                  selectedRequest.status === "pending"
                ) {
                  return (
                    <>
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() =>
                          updateRequestStatus(selectedRequest, "in_progress", "Status changed to In Progress")
                        }
                        disabled={isUpdating}
                        sx={{
                          backgroundColor: "#f59e0b",
                          color: "rgba(0,0,0,0.8)",
                          "&:hover": {
                            backgroundColor: "#d97706",
                          },
                        }}
                      >
                        Start Work
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() =>
                          updateRequestStatus(selectedRequest, "cancelled", "Request cancelled")
                        }
                        disabled={isUpdating}
                        sx={{
                          borderColor: "divider",
                          color: "text.secondary",
                        }}
                      >
                        Cancel
                      </Button>
                    </>
                  );
                }
                if (selectedRequest.status === "in_progress") {
                  return (
                    <>
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() => updateRequestStatus(selectedRequest, "completed", "Request completed")}
                        disabled={isUpdating}
                        sx={{
                          backgroundColor: "#22c55e",
                          "&:hover": {
                            backgroundColor: "#16a34a",
                          },
                        }}
                      >
                        Mark Completed
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() =>
                          updateRequestStatus(selectedRequest, "cancelled", "Request cancelled")
                        }
                        disabled={isUpdating}
                        sx={{
                          borderColor: "divider",
                          color: "text.secondary",
                        }}
                      >
                        Cancel
                      </Button>
                    </>
                  );
                }
                if (selectedRequest.status === "completed") {
                  return (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() =>
                        updateRequestStatus(selectedRequest, "submitted", "Request updated")
                      }
                      disabled={isUpdating}
                      sx={{
                        borderColor: theme.palette.primary.main,
                        color: theme.palette.primary.main,
                      }}
                    >
                      Reopen
                    </Button>
                  );
                }
                return null;
              })()}
            </Box>
          </Box>
        ) : null}
      </Drawer>

      <Dialog open={assignDialogOpen} onClose={closeAssignWorkOrderDialog} maxWidth="sm" fullWidth>
        <DialogTitle>Assign Vendor</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              select
              fullWidth
              label="Vendor"
              value={assignWorkOrderForm.vendor_id}
              onChange={(event) => setAssignWorkOrderForm((previous) => ({ ...previous, vendor_id: event.target.value }))}
            >
              <MenuItem value="">Select vendor</MenuItem>
              {vendors.map((vendor) => (
                <MenuItem key={vendor.id} value={vendor.id}>
                  {vendor.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              fullWidth
              type="date"
              label="Scheduled Date"
              value={assignWorkOrderForm.scheduled_date}
              onChange={(event) => setAssignWorkOrderForm((previous) => ({ ...previous, scheduled_date: event.target.value }))}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              fullWidth
              type="number"
              label="Estimated Cost"
              value={assignWorkOrderForm.estimated_cost}
              onChange={(event) => setAssignWorkOrderForm((previous) => ({ ...previous, estimated_cost: event.target.value }))}
              inputProps={{ min: 0, step: 0.01 }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeAssignWorkOrderDialog}>Cancel</Button>
          <Button onClick={handleAssignWorkOrder} variant="contained" disabled={assigningWorkOrder}>
            Assign
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4200}
        onClose={() => setSnackbar((current) => ({ ...current, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          onClose={() => setSnackbar((current) => ({ ...current, open: false }))}
          severity={snackbar.severity}
          sx={{ width: "100%" }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default MaintenanceList;

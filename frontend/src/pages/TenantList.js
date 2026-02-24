import React, { useState, useEffect, useMemo } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import {
  Add as AddIcon,
  Chat as MessageIcon,
  Delete as DeleteIcon,
  Description as DocumentsIcon,
  Edit as EditIcon,
  Search as SearchIcon,
  People as PeopleIcon,
} from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import {
  bulkEmailTenants,
  createTenant,
  deleteTenant,
  extractList,
  generateFromTemplate,
  getDocumentTemplates,
  getLeases,
  getProperties,
  getTenants,
  getUnits,
  updateTenant,
} from "../services/api";
import EmptyState from "../components/EmptyState";
import PageHeader from "../components/PageHeader";

const emailTemplateOptions = [
  {
    value: "rent_reminder",
    label: "Rent Reminder",
    subject: "Rent Reminder",
    message:
      "Dear tenant,\n\nThis is a reminder that your rent payment is due soon. Please submit payment on time to avoid late fees.\n\nThank you.",
  },
  {
    value: "building_notice",
    label: "Building Notice",
    subject: "Building Notice",
    message:
      "Dear tenant,\n\nPlease review this important building update. Contact management if you have any questions.\n\nThank you.",
  },
  {
    value: "lease_update",
    label: "Lease Update",
    subject: "Lease Update",
    message:
      "Dear tenant,\n\nThis is an update regarding your lease. Please reply if you need additional details.\n\nThank you.",
  },
  {
    value: "custom",
    label: "Custom",
    subject: "",
    message: "",
  },
];

const NOTICE_TEMPLATE_TYPES = [
  "notice_to_vacate",
  "rent_increase_notice",
  "late_rent_notice",
  "lease_violation_notice",
  "maintenance_entry_notice",
  "security_deposit_return",
];

const AUTO_FILLED_PLACEHOLDERS = new Set([
  "tenant_name",
  "tenant_first_name",
  "tenant_last_name",
  "tenant_email",
  "tenant_phone",
  "property_name",
  "property_address",
  "unit_number",
  "organization_name",
  "landlord_name",
  "landlord_email",
  "landlord_phone",
  "date",
  "lease_start_date",
  "lease_end_date",
  "current_rent",
  "security_deposit",
  "amount_due",
]);

const parsePlaceholders = (content) => {
  if (!content) return [];
  const pattern = /{{\s*([a-zA-Z0-9_]+)\s*}}/g;
  const names = [];
  let match = pattern.exec(content);
  while (match) {
    if (match[1] && !names.includes(match[1])) {
      names.push(match[1]);
    }
    match = pattern.exec(content);
  }
  return names;
};

const neutralInputSx = {
  "& .MuiOutlinedInput-root": {
    "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "#6B6B80" },
    "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#6B6B80" },
  },
  "& .MuiInputLabel-root.Mui-focused": { color: "#6B6B80" },
};

const neutralSelectProps = {
  MenuProps: {
    PaperProps: {
      sx: {
        "& .MuiMenuItem-root": {
          fontSize: "0.8125rem",
          "&.Mui-selected": {
            backgroundColor: (theme) =>
              theme.palette.mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
            "&:hover": {
              backgroundColor: (theme) =>
                theme.palette.mode === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)",
            },
          },
        },
      },
    },
  },
};

const headerCellSx = {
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

const getTenantIdFromLease = (lease) =>
  String(lease?.tenant || lease?.tenant_id || lease?.tenant_detail?.id || "");

export default function TenantList() {
  const theme = useTheme();
  const isDialogMobile = useMediaQuery(theme.breakpoints.down("sm"));

  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openDialog, setOpenDialog] = useState(false);
  const [editTenant, setEditTenant] = useState(null);
  const [form, setForm] = useState({ first_name: "", last_name: "", email: "", phone: "" });
  const [search, setSearch] = useState("");
  const [propertyFilter, setPropertyFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [leases, setLeases] = useState([]);
  const [units, setUnits] = useState([]);
  const [properties, setProperties] = useState([]);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });
  const [bulkEmailDialogOpen, setBulkEmailDialogOpen] = useState(false);
  const [bulkEmailTarget, setBulkEmailTarget] = useState({ tenant_ids: [], filter: "" });
  const [bulkEmailForm, setBulkEmailForm] = useState({
    template: "custom",
    subject: "",
    message: "",
  });
  const [sendingBulkEmail, setSendingBulkEmail] = useState(false);
  const [documentTemplates, setDocumentTemplates] = useState([]);
  const [sendNoticeOpen, setSendNoticeOpen] = useState(false);
  const [sendNoticeTenant, setSendNoticeTenant] = useState(null);
  const [selectedNoticeTemplateId, setSelectedNoticeTemplateId] = useState("");
  const [noticeExtraFields, setNoticeExtraFields] = useState({});
  const [sendingNotice, setSendingNotice] = useState(false);

  const navigate = useNavigate();

  const getTenantName = (tenant) =>
    tenant.name || `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim() || `Tenant #${tenant.id}`;

  const getInitials = (tenant) => {
    const first = tenant.first_name || tenant.name?.split(" ")[0] || "";
    const last = tenant.last_name || tenant.name?.split(" ").slice(1).join(" ") || "";
    return `${(first || "")[0] || ""}${(last || "")[0] || ""}`.toUpperCase();
  };

  const getTenantPhone = (tenant) => tenant.phone || tenant.phone_number || "";

  const fetchTenants = async () => {
    try {
      const res = await getTenants();
      setTenants(extractList(res.data));
    } catch (err) {
      console.error(err);
      setTenants([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchLeases = async () => {
    try {
      const res = await getLeases();
      setLeases(extractList(res.data));
    } catch (err) {
      console.error(err);
      setLeases([]);
    }
  };

  const fetchUnits = async () => {
    try {
      const res = await getUnits();
      setUnits(extractList(res.data));
    } catch (err) {
      console.error(err);
      setUnits([]);
    }
  };

  const fetchProperties = async () => {
    try {
      const res = await getProperties();
      setProperties(extractList(res.data));
    } catch (err) {
      console.error(err);
      setProperties([]);
    }
  };

  const fetchDocumentTemplates = async () => {
    try {
      const response = await getDocumentTemplates();
      setDocumentTemplates(extractList(response.data));
    } catch (err) {
      console.error(err);
      setDocumentTemplates([]);
    }
  };

  useEffect(() => {
    fetchTenants();
    fetchLeases();
    fetchUnits();
    fetchProperties();
    fetchDocumentTemplates();
  }, []);

  const openBulkEmailDialog = ({ tenantIds = [], filter = "" } = {}) => {
    setBulkEmailTarget({ tenant_ids: tenantIds, filter });
    setBulkEmailForm({ template: "custom", subject: "", message: "" });
    setBulkEmailDialogOpen(true);
  };

  const closeBulkEmailDialog = () => {
    setBulkEmailDialogOpen(false);
    setBulkEmailTarget({ tenant_ids: [], filter: "" });
    setBulkEmailForm({ template: "custom", subject: "", message: "" });
  };

  const handleSave = async () => {
    try {
      if (editTenant) {
        await updateTenant(editTenant.id, form);
        setSnackbar({ open: true, message: "Tenant updated", severity: "success" });
      } else {
        await createTenant(form);
        setSnackbar({ open: true, message: "Tenant added", severity: "success" });
      }
      setOpenDialog(false);
      setEditTenant(null);
      setForm({ first_name: "", last_name: "", email: "", phone: "" });
      fetchTenants();
    } catch (err) {
      setSnackbar({ open: true, message: "Error saving tenant", severity: "error" });
    }
  };
  const handleDelete = async (id) => {
    if (!window.confirm("Delete this tenant?")) {
      return;
    }
    try {
      await deleteTenant(id);
      setSnackbar({ open: true, message: "Tenant deleted", severity: "success" });
      fetchTenants();
    } catch (err) {
      setSnackbar({ open: true, message: "Error deleting tenant", severity: "error" });
    }
  };

  const openEdit = (tenant) => {
    setEditTenant(tenant);
    setForm({
      first_name: tenant.first_name || getTenantName(tenant).split(" ")[0] || "",
      last_name: tenant.last_name || getTenantName(tenant).split(" ").slice(1).join(" ") || "",
      email: tenant.email || "",
      phone: tenant.phone || tenant.phone_number || "",
    });
    setOpenDialog(true);
  };

  const openAdd = () => {
    setEditTenant(null);
    setForm({ first_name: "", last_name: "", email: "", phone: "" });
    setOpenDialog(true);
  };

  const handleOpenMessage = (tenant) => {
    navigate("/messages", { state: { composeTo: tenant } });
  };

  const noticeTemplates = documentTemplates.filter((template) =>
    NOTICE_TEMPLATE_TYPES.includes(template.template_type)
  );

  const selectedNoticeTemplate = noticeTemplates.find(
    (template) => String(template.id) === String(selectedNoticeTemplateId)
  );

  const customNoticeFields = parsePlaceholders(selectedNoticeTemplate?.content || "").filter(
    (fieldName) => !AUTO_FILLED_PLACEHOLDERS.has(fieldName)
  );

  const openSendNoticeDialog = (tenant) => {
    setSendNoticeTenant(tenant);
    const firstTemplateId = noticeTemplates[0]?.id || "";
    setSelectedNoticeTemplateId(firstTemplateId ? String(firstTemplateId) : "");
    setNoticeExtraFields({});
    setSendNoticeOpen(true);
  };

  const closeSendNoticeDialog = () => {
    setSendNoticeOpen(false);
    setSendNoticeTenant(null);
    setSelectedNoticeTemplateId("");
    setNoticeExtraFields({});
  };

  const handleSendNotice = async () => {
    if (!sendNoticeTenant || !selectedNoticeTemplateId) {
      setSnackbar({
        open: true,
        message: "Select a template first.",
        severity: "error",
      });
      return;
    }

    try {
      setSendingNotice(true);
      const lease = getTenantLease(sendNoticeTenant.id);
      const response = await generateFromTemplate({
        template_id: Number(selectedNoticeTemplateId),
        tenant_id: sendNoticeTenant.id,
        lease_id: lease?.id,
        extra_fields: noticeExtraFields,
        output_format: "pdf",
      });
      const downloadUrl = response?.data?.download_url;
      if (downloadUrl) {
        window.open(downloadUrl, "_blank", "noopener,noreferrer");
      }
      setSnackbar({ open: true, message: "Notice generated.", severity: "success" });
      closeSendNoticeDialog();
    } catch (err) {
      setSnackbar({ open: true, message: "Unable to generate notice.", severity: "error" });
    } finally {
      setSendingNotice(false);
    }
  };

  const handleTemplateChange = (templateValue) => {
    const selectedTemplate = emailTemplateOptions.find((option) => option.value === templateValue);
    if (!selectedTemplate) {
      setBulkEmailForm((previous) => ({ ...previous, template: templateValue }));
      return;
    }
    if (templateValue === "custom") {
      setBulkEmailForm((previous) => ({ ...previous, template: templateValue }));
      return;
    }
    setBulkEmailForm({
      template: templateValue,
      subject: selectedTemplate.subject,
      message: selectedTemplate.message,
    });
  };

  const handleSendBulkEmail = async () => {
    if (!bulkEmailForm.subject.trim() || !bulkEmailForm.message.trim()) {
      setSnackbar({
        open: true,
        message: "Subject and message are required.",
        severity: "error",
      });
      return;
    }

    const payload = {
      subject: bulkEmailForm.subject.trim(),
      message: bulkEmailForm.message.trim(),
    };
    if (bulkEmailTarget.tenant_ids?.length) {
      payload.tenant_ids = bulkEmailTarget.tenant_ids;
    } else if (bulkEmailTarget.filter) {
      payload.filter = bulkEmailTarget.filter;
    }

    setSendingBulkEmail(true);
    try {
      const response = await bulkEmailTenants(payload);
      const result = response.data || {};
      setSnackbar({
        open: true,
        message: `Sent: ${result.sent || 0}, Failed: ${result.failed || 0}, No Email: ${result.skipped_no_email || 0}`,
        severity: "success",
      });
      closeBulkEmailDialog();
    } catch (error) {
      setSnackbar({
        open: true,
        message: "Failed to send bulk email.",
        severity: "error",
      });
    } finally {
      setSendingBulkEmail(false);
    }
  };

  const handleEmailAllActive = () => {
    openBulkEmailDialog({ filter: "all_active" });
  };

  const handleEmailOverdue = () => {
    openBulkEmailDialog({ filter: "overdue" });
  };

  const handleAddTenant = () => {
    openAdd();
  };
  const unitById = useMemo(() => {
    const map = {};
    units.forEach((unit) => {
      map[String(unit.id)] = unit;
    });
    return map;
  }, [units]);

  const propertyById = useMemo(() => {
    const map = {};
    properties.forEach((property) => {
      map[String(property.id)] = property;
    });
    return map;
  }, [properties]);

  const getTenantLease = (tenantId) =>
    leases.find(
      (lease) =>
        String(lease.tenant || lease.tenant_id || lease.tenant_detail?.id || "") === String(tenantId) &&
        (lease.status === "active" || lease.is_active)
    ) ||
    leases.find(
      (lease) =>
        String(lease.tenant || lease.tenant_id || lease.tenant_detail?.id || "") === String(tenantId)
    );

  const getLeasePropertyName = (lease) => {
    if (!lease) return "";
    const mappedUnit = lease?.unit ? unitById[String(lease.unit)] : null;
    const propertyId =
      lease?.property_id ||
      lease?.property?.id ||
      lease?.property ||
      lease?.unit_detail?.property_id ||
      lease?.unit_detail?.property?.id ||
      lease?.unit_detail?.property ||
      mappedUnit?.property_id ||
      mappedUnit?.property?.id ||
      mappedUnit?.property;
    const mappedProperty = propertyId ? propertyById[String(propertyId)] : null;

    return (
      lease?.property_name ||
      lease?.property_detail?.name ||
      lease?.property?.name ||
      lease?.unit_detail?.property_name ||
      lease?.unit_detail?.property?.name ||
      mappedUnit?.property_name ||
      mappedProperty?.name ||
      ""
    );
  };

  const getLeaseUnitNumber = (lease) => {
    const directUnit = lease?.unit_detail?.unit_number || lease?.unit_number || lease?.unit?.unit_number;
    if (directUnit) return String(directUnit);
    const mappedUnit = lease?.unit ? unitById[String(lease.unit)] : null;
    return mappedUnit?.unit_number ? String(mappedUnit.unit_number) : "";
  };

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((tenant) => {
      if (propertyFilter) {
        const tenantPropertyId = String(
          tenant.lease_detail?.unit_detail?.property ||
            tenant.lease_detail?.property ||
            tenant.property_id ||
            tenant.unit?.property ||
            tenant.unit?.property_id ||
            tenant.unit_detail?.property ||
            tenant.unit_detail?.property_id ||
            ""
        );
        if (tenantPropertyId !== propertyFilter) {
          return false;
        }
      }
      if (statusFilter === "active") {
        if (!tenant.lease_detail && !tenant.active_lease) {
          return false;
        }
      }
      if (statusFilter === "no_lease") {
        if (tenant.lease_detail || tenant.active_lease) {
          return false;
        }
      }
      if (q) {
        const hay = [
          tenant.first_name,
          tenant.last_name,
          tenant.email,
          tenant.phone,
          tenant.phone_number,
          tenant.lease_detail?.unit_detail?.property_name,
          tenant.lease_detail?.unit_detail?.unit_number,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [tenants, search, propertyFilter, statusFilter]);

  const activeTenantIds = useMemo(() => {
    const ids = new Set();
    tenants.forEach((tenant) => {
      if (tenant.lease_detail || tenant.active_lease) {
        ids.add(String(tenant.id));
      }
    });
    leases.forEach((lease) => {
      if (lease?.status === "active" || lease?.is_active) {
        const tenantId = getTenantIdFromLease(lease);
        if (tenantId) {
          ids.add(tenantId);
        }
      }
    });
    return Array.from(ids);
  }, [tenants, leases]);

  const previewRecipientCount = () => {
    if (bulkEmailTarget.tenant_ids?.length) {
      return tenants.filter(
        (tenant) =>
          bulkEmailTarget.tenant_ids.includes(tenant.id) && (tenant.email || "").trim()
      ).length;
    }
    if (bulkEmailTarget.filter === "all_active") {
      return tenants.filter(
        (tenant) => activeTenantIds.includes(String(tenant.id)) && (tenant.email || "").trim()
      ).length;
    }
    return null;
  };

  const headerActions = (
    <>
      <Button
        variant="outlined"
        size="small"
        onClick={handleEmailAllActive}
        sx={{
          borderColor: "divider",
          color: "text.primary",
          textTransform: "none",
          "&:hover": { borderColor: "text.secondary", bgcolor: "transparent" },
        }}
      >
        Email All Active Tenants
      </Button>
      <Button
        variant="outlined"
        size="small"
        onClick={handleEmailOverdue}
        sx={{
          borderColor: "divider",
          color: "text.primary",
          textTransform: "none",
          "&:hover": { borderColor: "text.secondary", bgcolor: "transparent" },
        }}
      >
        Email Overdue Tenants
      </Button>
    </>
  );

  return (
    <Box sx={{ maxWidth: 1320, mx: "auto", px: { xs: 2, md: 3 }, pt: 3, pb: 3, color: "text.primary" }}>
      <PageHeader
        title="Tenants"
        subtitle="Manage tenant profiles and contacts."
        actions={headerActions}
      />

      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 1.5 }}>
        <FormControl size="small" sx={{ minWidth: 200, ...neutralInputSx }}>
          <Select
            value={propertyFilter}
            displayEmpty
            renderValue={(value) =>
              value
                ? properties.find((property) => String(property.id) === value)?.name || value
                : "All Properties"
            }
            onChange={(event) => setPropertyFilter(event.target.value)}
            sx={neutralInputSx}
            {...neutralSelectProps}
          >
            <MenuItem value="">All Properties</MenuItem>
            {properties.map((property) => (
              <MenuItem key={property.id} value={String(property.id)}>
                {property.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl size="small" sx={{ minWidth: 160, ...neutralInputSx }}>
          <Select
            value={statusFilter}
            displayEmpty
            renderValue={(value) =>
              value
                ? value === "active"
                  ? "Active Lease"
                  : value === "no_lease"
                    ? "No Active Lease"
                    : "All"
                : "All Statuses"
            }
            onChange={(event) => setStatusFilter(event.target.value)}
            sx={neutralInputSx}
            {...neutralSelectProps}
          >
            <MenuItem value="">All Statuses</MenuItem>
            <MenuItem value="active">Active Lease</MenuItem>
            <MenuItem value="no_lease">No Active Lease</MenuItem>
          </Select>
        </FormControl>

        <TextField
          size="small"
          placeholder="Search by name, email, or phone..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          inputProps={{ style: { fontSize: "0.8125rem" } }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ color: "text.secondary", fontSize: 18 }} />
              </InputAdornment>
            ),
          }}
          sx={{ minWidth: 260, ...neutralInputSx }}
        />

        <Button
          variant="contained"
          size="small"
          startIcon={<AddIcon />}
          onClick={handleAddTenant}
          sx={{
            bgcolor: "#111118",
            textTransform: "none",
            "&:hover": { bgcolor: "#2a2a35" },
          }}
        >
          Add Tenant
        </Button>
      </Box>
      {loading ? (
        <Box
          sx={{ display: "flex", justifyContent: "center", alignItems: "center", py: 8 }}
        >
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.2 }}>
            <CircularProgress sx={{ color: "text.secondary" }} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Loading...
            </Typography>
          </Box>
        </Box>
      ) : filteredTenants.length === 0 ? (
        tenants.length === 0 ? (
          <EmptyState
            icon={<PeopleIcon />}
            title="No tenants yet"
            description="Tenants will appear here once they're added to your properties."
            actionLabel="Add Tenant"
            onAction={handleAddTenant}
            minHeight={300}
          />
        ) : (
          <Box sx={{ textAlign: "center", py: 8 }}>
            <Typography variant="h6" sx={{ color: "text.secondary" }}>
              No tenants match your search or filter
            </Typography>
          </Box>
        )
      ) : (
        <TableContainer
          component={Paper}
          sx={{
            borderRadius: 2,
            border: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <Table>
            <TableHead>
              <TableRow>
                <TableCell sx={headerCellSx}>NAME</TableCell>
                <TableCell sx={headerCellSx}>PROPERTY</TableCell>
                <TableCell sx={headerCellSx}>UNIT</TableCell>
                <TableCell sx={headerCellSx}>PHONE</TableCell>
                <TableCell sx={headerCellSx}>LEASE STATUS</TableCell>
                <TableCell align="center" sx={headerCellSx}>
                  ACTIONS
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredTenants.map((tenant) => {
                const lease = tenant.lease_detail || getTenantLease(tenant.id);
                const isActiveLease =
                  Boolean(tenant.lease_detail || tenant.active_lease || lease?.is_active || lease?.status === "active");
                const propertyName = getLeasePropertyName(lease);
                const unitNumber = getLeaseUnitNumber(lease);
                const initials = getInitials(tenant);

                return (
                  <TableRow
                    key={tenant.id}
                    sx={{
                      cursor: "pointer",
                      "& td": {
                        borderBottom: "1px solid",
                        borderColor: "divider",
                        fontSize: "0.8125rem",
                        color: "text.primary",
                        py: 1.1,
                      },
                      "&:hover": {
                        backgroundColor: (t) =>
                          t.palette.mode === "dark"
                            ? "rgba(255,255,255,0.05)"
                            : "rgba(0,0,0,0.04)",
                      },
                    }}
                  >
                    <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1.2 }}>
                        <Avatar
                          sx={{
                            width: 32,
                            height: 32,
                            bgcolor: (t) =>
                              t.palette.mode === "dark"
                                ? "rgba(255,255,255,0.08)"
                                : "rgba(0,0,0,0.06)",
                            color: "text.secondary",
                            fontSize: "0.7rem",
                            fontWeight: 600,
                          }}
                        >
                          {initials}
                        </Avatar>
                        <Box>
                          <Typography
                            sx={{ color: "text.primary", fontWeight: 600, fontSize: "0.8125rem" }}
                          >
                            {getTenantName(tenant)}
                          </Typography>
                          <Typography
                            sx={{ color: "text.secondary", fontSize: "0.72rem" }}
                          >
                            {tenant.email}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography
                        sx={{ fontSize: "0.8125rem", fontWeight: 500, color: "text.primary" }}
                      >
                        {propertyName || "-"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ fontSize: "0.8125rem", color: "text.secondary" }}>
                        {unitNumber ? `Unit ${unitNumber}` : "-"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography
                        sx={{
                          fontSize: "0.8125rem",
                          color: "text.primary",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {getTenantPhone(tenant)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {isActiveLease ? (
                        <Chip
                          label="Active"
                          size="small"
                          sx={{
                            height: 20,
                            fontSize: "0.7rem",
                            fontWeight: 600,
                            color: "#047857",
                            bgcolor: "rgba(16,185,129,0.15)",
                          }}
                        />
                      ) : (
                        <Typography sx={{ fontStyle: "italic", color: "text.disabled", fontSize: "0.75rem" }}>
                          No active lease
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="center">
                      <Box
                        sx={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 0.25,
                          whiteSpace: "nowrap",
                        }}
                      >
                        <IconButton
                          size="small"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleOpenMessage(tenant);
                          }}
                          sx={{
                            color: "text.disabled",
                            "&:hover": { color: "text.primary", bgcolor: "transparent" },
                          }}
                        >
                          <MessageIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={(event) => {
                            event.stopPropagation();
                            openSendNoticeDialog(tenant);
                          }}
                          sx={{
                            color: "text.disabled",
                            "&:hover": { color: "text.primary", bgcolor: "transparent" },
                          }}
                        >
                          <DocumentsIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={() => openEdit(tenant)}
                          sx={{
                            color: "text.disabled",
                            "&:hover": { color: "text.primary", bgcolor: "transparent" },
                          }}
                        >
                          <EditIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={() => handleDelete(tenant.id)}
                          sx={{
                            color: "text.disabled",
                            "&:hover": { color: "error.main", bgcolor: "transparent" },
                          }}
                        >
                          <DeleteIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                      </Box>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog
        fullScreen={isDialogMobile}
        open={sendNoticeOpen}
        onClose={closeSendNoticeDialog}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            backgroundColor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 3,
          },
        }}
      >
        <DialogTitle sx={{ color: "text.primary" }}>
          Send Notice
          <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
            {sendNoticeTenant ? `Tenant: ${getTenantName(sendNoticeTenant)}` : ""}
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "16px !important" }}>
          <FormControl size="small" fullWidth>
            <InputLabel>Notice Template</InputLabel>
            <Select
              value={selectedNoticeTemplateId}
              label="Notice Template"
              onChange={(event) => {
                setSelectedNoticeTemplateId(event.target.value);
                setNoticeExtraFields({});
              }}
              sx={neutralInputSx}
              {...neutralSelectProps}
            >
              {noticeTemplates.map((template) => (
                <MenuItem key={template.id} value={String(template.id)}>
                  {template.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {customNoticeFields.map((fieldName) => (
            <TextField
              key={fieldName}
              size="small"
              label={fieldName}
              value={noticeExtraFields[fieldName] || ""}
              onChange={(event) =>
                setNoticeExtraFields((previous) => ({
                  ...previous,
                  [fieldName]: event.target.value,
                }))
              }
              fullWidth
              sx={neutralInputSx}
            />
          ))}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={closeSendNoticeDialog}
            sx={{ color: "text.secondary", textTransform: "none" }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSendNotice}
            variant="contained"
            disabled={sendingNotice || !selectedNoticeTemplateId}
            sx={{
              bgcolor: "#111118",
              textTransform: "none",
              "&:hover": { bgcolor: "#2a2a35" },
            }}
          >
            {sendingNotice ? "Generating..." : "Generate Notice PDF"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        fullScreen={isDialogMobile}
        open={bulkEmailDialogOpen}
        onClose={closeBulkEmailDialog}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            backgroundColor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 3,
          },
        }}
      >
        <DialogTitle sx={{ color: "text.primary" }}>Email Tenants</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "16px !important" }}>
          <FormControl size="small">
            <InputLabel>Quick Template</InputLabel>
            <Select
              value={bulkEmailForm.template}
              label="Quick Template"
              onChange={(event) => handleTemplateChange(event.target.value)}
              sx={neutralInputSx}
              {...neutralSelectProps}
            >
              {emailTemplateOptions.map((template) => (
                <MenuItem key={template.value} value={template.value}>
                  {template.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Subject"
            size="small"
            value={bulkEmailForm.subject}
            onChange={(event) =>
              setBulkEmailForm((previous) => ({ ...previous, subject: event.target.value }))
            }
            fullWidth
            sx={neutralInputSx}
          />
          <TextField
            label="Message"
            value={bulkEmailForm.message}
            onChange={(event) =>
              setBulkEmailForm((previous) => ({ ...previous, message: event.target.value }))
            }
            multiline
            minRows={6}
            fullWidth
            sx={neutralInputSx}
          />
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {previewRecipientCount() !== null
              ? `This will be sent to ${previewRecipientCount()} tenants.`
              : bulkEmailTarget.filter === "overdue"
                ? "This will be sent to tenants in the overdue group."
                : "This will be sent to tenants matching the selected filter."}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={closeBulkEmailDialog}
            sx={{ color: "text.secondary", textTransform: "none" }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSendBulkEmail}
            variant="contained"
            disabled={sendingBulkEmail}
            sx={{
              bgcolor: "#111118",
              textTransform: "none",
              "&:hover": { bgcolor: "#2a2a35" },
            }}
          >
            {sendingBulkEmail ? "Sending..." : "Send"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        fullScreen={isDialogMobile}
        open={openDialog}
        onClose={() => setOpenDialog(false)}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            backgroundColor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 3,
            p: 1,
          },
        }}
      >
        <DialogTitle sx={{ color: "text.primary" }}>
          {editTenant ? "Edit Tenant" : "Add Tenant"}
        </DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "16px !important" }}>
          <TextField
            label="First Name"
            value={form.first_name}
            onChange={(event) => setForm({ ...form, first_name: event.target.value })}
            fullWidth
            size="small"
            sx={neutralInputSx}
          />
          <TextField
            label="Last Name"
            value={form.last_name}
            onChange={(event) => setForm({ ...form, last_name: event.target.value })}
            fullWidth
            size="small"
            sx={neutralInputSx}
          />
          <TextField
            label="Email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            fullWidth
            size="small"
            sx={neutralInputSx}
          />
          <TextField
            label="Phone"
            value={form.phone}
            onChange={(event) => setForm({ ...form, phone: event.target.value })}
            fullWidth
            size="small"
            sx={neutralInputSx}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setOpenDialog(false)}
            sx={{ color: "text.secondary", textTransform: "none" }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            sx={{
              bgcolor: "#111118",
              textTransform: "none",
              "&:hover": { bgcolor: "#2a2a35" },
            }}
          >
            {editTenant ? "Update" : "Add"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
      >
        <Alert severity={snackbar.severity} onClose={() => setSnackbar({ ...snackbar, open: false })}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}


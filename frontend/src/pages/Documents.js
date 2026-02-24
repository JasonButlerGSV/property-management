import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CloudDownloadIcon from "@mui/icons-material/CloudDownload";
import DeleteIcon from "@mui/icons-material/Delete";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DescriptionIcon from "@mui/icons-material/Description";
import EditIcon from "@mui/icons-material/Edit";
import FactCheckIcon from "@mui/icons-material/FactCheck";
import FolderIcon from "@mui/icons-material/Folder";
import GavelIcon from "@mui/icons-material/Gavel";
import HomeIcon from "@mui/icons-material/Home";
import ImageIcon from "@mui/icons-material/Image";
import NotificationImportantIcon from "@mui/icons-material/NotificationImportant";
import PersonAddAltIcon from "@mui/icons-material/PersonAddAlt";
import PetsIcon from "@mui/icons-material/Pets";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import RuleIcon from "@mui/icons-material/Rule";
import SaveIcon from "@mui/icons-material/Save";
import SearchIcon from "@mui/icons-material/Search";
import SecurityIcon from "@mui/icons-material/Security";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { alpha } from "@mui/material/styles";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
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
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DocumentUpload from "../components/DocumentUpload";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import {
  createDocumentTemplate,
  deleteDocument,
  deleteDocumentTemplate,
  downloadDocument,
  extractList,
  generateFromTemplate,
  getDocuments,
  getDocumentTemplates,
  getLeases,
  getProperties,
  getTenants,
  getUnits,
  seedDefaultTemplates,
  updateDocumentTemplate,
} from "../services/api";
import { useUser } from "../services/userContext";

/* ─── Design tokens (no purple anywhere) ─── */

const ONYX = "#111118";
const ONYX_HOVER = "#2a2a35";

/* MUI override sx applied to all TextField / Select to kill purple focus rings */
const neutralInputSx = {
  "& .MuiOutlinedInput-root": {
    "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
      borderColor: "#6B6B80",
    },
    "&:hover .MuiOutlinedInput-notchedOutline": {
      borderColor: "#6B6B80",
    },
  },
  "& .MuiInputLabel-root.Mui-focused": {
    color: "#6B6B80",
  },
};

/* MUI override for Select dropdowns */
const neutralSelectProps = {
  MenuProps: {
    PaperProps: {
      sx: {
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        "& .MuiMenuItem-root": {
          fontSize: "0.8125rem",
          textTransform: "capitalize",
          "&:hover": {
            backgroundColor: (t) =>
              t.palette.mode === "dark"
                ? "rgba(255,255,255,0.06)"
                : "rgba(0,0,0,0.04)",
          },
          "&.Mui-selected": {
            backgroundColor: (t) =>
              t.palette.mode === "dark"
                ? "rgba(255,255,255,0.08)"
                : "rgba(0,0,0,0.06)",
            "&:hover": {
              backgroundColor: (t) =>
                t.palette.mode === "dark"
                  ? "rgba(255,255,255,0.1)"
                  : "rgba(0,0,0,0.08)",
            },
          },
        },
      },
    },
  },
};

/* ─── Constants ─── */

const documentTypes = [
  "all", "lease_agreement", "inspection_report", "insurance",
  "tax_document", "notice", "receipt", "photo", "other",
];

const TEMPLATE_TYPE_OPTIONS = [
  { value: "lease_agreement", label: "Lease Agreement" },
  { value: "move_in_checklist", label: "Move-In/Move-Out Checklist" },
  { value: "notice_to_vacate", label: "Notice to Vacate" },
  { value: "rent_increase_notice", label: "Rent Increase Notice" },
  { value: "late_rent_notice", label: "Late Rent Notice" },
  { value: "lease_violation_notice", label: "Lease Violation Notice" },
  { value: "maintenance_entry_notice", label: "Maintenance Entry Notice" },
  { value: "welcome_letter", label: "Welcome Letter" },
  { value: "security_deposit_return", label: "Security Deposit Return Letter" },
  { value: "pet_agreement", label: "Pet Agreement Addendum" },
  { value: "custom", label: "Custom Template" },
];

const PLACEHOLDER_LIBRARY = [
  "tenant_name", "tenant_first_name", "tenant_last_name", "tenant_email",
  "tenant_phone", "property_name", "property_address", "unit_number",
  "organization_name", "landlord_name", "landlord_email", "landlord_phone",
  "date", "lease_start_date", "lease_end_date", "current_rent", "today_date",
  "lease_id", "new_rent", "change_amount", "change_percent", "security_deposit",
  "amount_due", "document_title", "body_text",
];

const AUTO_FILLED_PLACEHOLDERS = new Set(PLACEHOLDER_LIBRARY);

const TEMPLATE_CATEGORY_ORDER = ["Notices", "Agreements", "Checklists", "Letters"];

const TEMPLATE_METADATA = {
  lease_agreement: { category: "Agreements", description: "Full residential lease agreement with Tennessee-specific legal clauses." },
  late_rent_notice: { category: "Notices", description: "Reminder for overdue rent with due-date and payment expectations." },
  lease_violation_notice: { category: "Notices", description: "Formal notice for lease violations and required corrective action." },
  notice_to_vacate: { category: "Notices", description: "Move-out notice covering deadlines and next steps." },
  maintenance_entry_notice: { category: "Notices", description: "Advance entry notice for scheduled maintenance visits." },
  rent_increase_notice: { category: "Notices", description: "Rent adjustment notice with effective date and updated amount." },
  pet_agreement: { category: "Agreements", description: "Pet addendum terms for approvals, deposits, and responsibilities." },
  custom: { category: "Agreements", description: "Flexible custom template for policies, agreements, or notices." },
  move_in_checklist: { category: "Checklists", description: "Move-in or move-out checklist for condition and handoff tracking." },
  welcome_letter: { category: "Letters", description: "Welcome letter for new residents with key property details." },
  security_deposit_return: { category: "Letters", description: "Deposit return letter including deductions and refund details." },
};

/* ─── Icon maps ─── */

const docTypeIcons = {
  lease_agreement: DescriptionIcon, inspection_report: FactCheckIcon,
  insurance: SecurityIcon, tax_document: GavelIcon, notice: WarningAmberIcon,
  receipt: ReceiptLongIcon, photo: ImageIcon, other: FolderIcon,
};

const templateTypeIcons = {
  lease_agreement: DescriptionIcon, move_in_checklist: FactCheckIcon,
  notice_to_vacate: NotificationImportantIcon, rent_increase_notice: WarningAmberIcon,
  late_rent_notice: WarningAmberIcon, lease_violation_notice: RuleIcon,
  maintenance_entry_notice: HomeIcon, welcome_letter: PersonAddAltIcon,
  security_deposit_return: DescriptionIcon, pet_agreement: PetsIcon,
  custom: AutoAwesomeIcon,
};

/* ─── Helpers ─── */

const headerCellSx = {
  backgroundColor: (theme) =>
    theme.palette.mode === "dark" ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
  color: "text.disabled",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  fontSize: "0.6875rem",
  fontWeight: 600,
  borderBottom: "1px solid",
  borderColor: "divider",
  py: 1,
};

const formatDate = (v) =>
  v ? new Date(v).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "-";

const formatBytes = (bytes) => {
  if (!bytes && bytes !== 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/* Neutral gray type chip — no color per type, all use the same muted style */
const docTypeChip = (type) => {
  const IconByType = docTypeIcons[type] || FolderIcon;
  return (
    <Chip
      icon={<IconByType sx={{ fontSize: 13, color: "text.disabled" }} />}
      label={String(type || "other").replaceAll("_", " ")}
      size="small"
      sx={{
        bgcolor: (t) =>
          t.palette.mode === "dark" ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)",
        color: "text.secondary",
        fontSize: "0.6875rem",
        height: 22,
        textTransform: "capitalize",
        border: "1px solid",
        borderColor: "divider",
        "& .MuiChip-icon": { color: "text.disabled" },
      }}
    />
  );
};

function associatedWith(doc) {
  if (doc.property_detail?.name) return doc.property_detail.name;
  if (doc.unit_detail?.unit_number) return `Unit ${doc.unit_detail.unit_number}`;
  if (doc.tenant_detail) return `${doc.tenant_detail.first_name} ${doc.tenant_detail.last_name}`;
  if (doc.lease) return `Lease #${doc.lease}`;
  return "-";
}

const parsePlaceholders = (content) => {
  if (!content) return [];
  const pattern = /{{\s*([a-zA-Z0-9_]+)\s*}}/g;
  const names = [];
  let m = pattern.exec(content);
  while (m) { if (m[1] && !names.includes(m[1])) names.push(m[1]); m = pattern.exec(content); }
  return names;
};

const renderContent = (content, ctx) =>
  String(content || "").replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_, k) =>
    ctx[k] !== undefined && ctx[k] !== null ? String(ctx[k]) : "");

const todayIso = () => new Date().toISOString().slice(0, 10);

/* ─── Tab: Documents ─── */

function DocumentsTab({ documents, loading, search, setSearch, typeFilter, setTypeFilter, onUploadOpen, onDownload, onDelete, canDelete, role }) {
  const filteredDocuments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((doc) => {
      const hay = [doc.name, doc.description, doc.document_type, doc.uploaded_by_detail?.username, doc.property_detail?.name, doc.unit_detail?.unit_number, doc.tenant_detail?.first_name, doc.tenant_detail?.last_name].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [documents, search]);

  return (
    <>
      <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap", mb: 1.5 }}>
        <TextField
          size="small"
          placeholder="Search documents"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 240, flexGrow: 1, ...neutralInputSx }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 18, color: "text.disabled" }} />
              </InputAdornment>
            ),
          }}
        />
        <FormControl size="small" sx={{ minWidth: 170, ...neutralInputSx }}>
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            {...neutralSelectProps}
            sx={{ textTransform: "capitalize" }}
          >
            {documentTypes.map((type) => (
              <MenuItem key={type} value={type} sx={{ textTransform: "capitalize" }}>
                {type === "all" ? "All Types" : type.replaceAll("_", " ")}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>

      <TableContainer
        component={Paper}
        sx={{ borderRadius: 2, border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}
      >
        <Table>
          <TableHead>
            <TableRow>
              <TableCell sx={headerCellSx}>Name</TableCell>
              <TableCell sx={headerCellSx}>Type</TableCell>
              <TableCell sx={headerCellSx}>Associated With</TableCell>
              <TableCell sx={headerCellSx}>Uploaded By</TableCell>
              <TableCell sx={headerCellSx}>Date</TableCell>
              <TableCell sx={headerCellSx}>Size</TableCell>
              <TableCell align="right" sx={headerCellSx}>Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredDocuments.map((doc) => (
              <TableRow
                key={doc.id}
                onClick={() => onDownload(doc)}
                sx={{
                  cursor: "pointer",
                  "& td": { borderBottom: "1px solid", borderColor: "divider", fontSize: "0.8125rem", py: 1.1 },
                  "&:hover": { backgroundColor: (t) => t.palette.mode === "dark" ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)" },
                }}
              >
                <TableCell>
                  <Typography sx={{ fontSize: "0.8125rem", fontWeight: 500, color: "text.primary" }}>{doc.name}</Typography>
                </TableCell>
                <TableCell>{docTypeChip(doc.document_type)}</TableCell>
                <TableCell><Typography sx={{ fontSize: "0.8125rem", color: "text.secondary" }}>{associatedWith(doc)}</Typography></TableCell>
                <TableCell><Typography sx={{ fontSize: "0.8125rem", color: "text.secondary" }}>{doc.uploaded_by_detail ? (doc.uploaded_by_detail.first_name || doc.uploaded_by_detail.last_name ? `${doc.uploaded_by_detail.first_name || ""} ${doc.uploaded_by_detail.last_name || ""}`.trim() : doc.uploaded_by_detail.username) : "-"}</Typography></TableCell>
                <TableCell><Typography sx={{ fontSize: "0.8125rem", color: "text.disabled" }}>{formatDate(doc.created_at)}</Typography></TableCell>
                <TableCell><Typography sx={{ fontSize: "0.8125rem", color: "text.disabled", fontVariantNumeric: "tabular-nums" }}>{formatBytes(doc.file_size)}</Typography></TableCell>
                <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                  <IconButton size="small" onClick={() => onDownload(doc)} sx={{ color: "text.disabled", "&:hover": { color: "text.primary", bgcolor: "transparent" } }}><CloudDownloadIcon sx={{ fontSize: 18 }} /></IconButton>
                  {canDelete ? <IconButton size="small" onClick={() => onDelete(doc.id)} sx={{ color: "text.disabled", "&:hover": { color: "error.main", bgcolor: "transparent" } }}><DeleteIcon sx={{ fontSize: 18 }} /></IconButton> : null}
                </TableCell>
              </TableRow>
            ))}
            {!loading && filteredDocuments.length === 0 ? (
              <TableRow><TableCell colSpan={7}><EmptyState icon={<FolderIcon />} title="No documents yet" description="Upload lease agreements, inspection reports, and other files." actionLabel={role === "admin" ? "Upload Document" : ""} onAction={role === "admin" ? onUploadOpen : null} minHeight={220} /></TableCell></TableRow>
            ) : null}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}

/* ─── Tab: Templates ─── */

function TemplatesTab({ templates, loading, templateSearch, setTemplateSearch, onGenerate, onEdit, onDelete }) {
  const templateCards = useMemo(() => templates.map((tpl) => {
    const tv = tpl.template_type || "custom";
    const tl = TEMPLATE_TYPE_OPTIONS.find((o) => o.value === tv)?.label || tv;
    const meta = TEMPLATE_METADATA[tv] || { category: "Agreements", description: "Reusable template." };
    return { template: tpl, typeLabel: tl, category: meta.category, description: meta.description, Icon: templateTypeIcons[tv] || DescriptionIcon, searchText: `${tpl.name || ""} ${tl} ${meta.category} ${meta.description}`.toLowerCase() };
  }), [templates]);

  const filteredCards = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return q ? templateCards.filter((i) => i.searchText.includes(q)) : templateCards;
  }, [templateCards, templateSearch]);

  const groupedCards = useMemo(() =>
    TEMPLATE_CATEGORY_ORDER.map((cat) => ({ category: cat, items: filteredCards.filter((i) => i.category === cat) })).filter((s) => s.items.length > 0),
  [filteredCards]);

  return (
    <>
      <TextField
        value={templateSearch}
        onChange={(e) => setTemplateSearch(e.target.value)}
        placeholder="Search templates..."
        size="small"
        sx={{ maxWidth: 420, mb: 2, ...neutralInputSx }}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: "text.disabled" }} /></InputAdornment> }}
      />

      {loading ? <Typography sx={{ color: "text.secondary" }}>Loading templates...</Typography>
      : groupedCards.length === 0 ? <Paper sx={{ p: 3, bgcolor: "background.paper", border: "1px solid", borderColor: "divider", borderRadius: 2 }}><Typography sx={{ color: "text.secondary" }}>No templates match your search.</Typography></Paper>
      : (
        <Box sx={{ display: "grid", gap: 2.2 }}>
          {groupedCards.map((section) => (
            <Box key={section.category}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.2, mb: 1.2 }}>
                <Typography sx={{ color: "text.secondary", fontSize: 13, fontWeight: 700 }}>{section.category}</Typography>
                <Divider sx={{ flex: 1, borderColor: "divider" }} />
              </Box>
              <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 2 }}>
                {section.items.map(({ template, typeLabel, description, Icon }) => (
                  <Card key={template.id} sx={{ height: 248, bgcolor: "background.paper", border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
                    <CardContent sx={{ p: 2, display: "flex", flexDirection: "column", height: "100%" }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                        <Box sx={{ width: 32, height: 32, borderRadius: 1, bgcolor: (t) => t.palette.mode === "dark" ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)", display: "grid", placeItems: "center", color: "text.secondary", flexShrink: 0 }}>
                          <Icon sx={{ fontSize: 17 }} />
                        </Box>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} sx={{ flex: 1, minWidth: 0 }}>
                          <Box>
                            <Typography noWrap sx={{ fontWeight: 700, color: "text.primary", lineHeight: 1.2 }}>{template.name}</Typography>
                            <Chip size="small" label={typeLabel} sx={{ mt: 0.4, bgcolor: (t) => t.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)", color: "text.secondary", fontSize: 10, height: 18, border: "1px solid", borderColor: "divider" }} />
                          </Box>
                          {template.is_default ? <Chip label="Default" size="small" sx={{ bgcolor: (t) => t.palette.mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)", color: "text.secondary", height: 18, fontSize: 10, fontWeight: 600 }} /> : null}
                        </Stack>
                      </Stack>
                      <Typography sx={{ mt: 1.2, color: "text.secondary", fontSize: 12, lineHeight: 1.35, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", minHeight: "3.9em" }}>{description}</Typography>
                      <Box sx={{ mt: "auto", pt: 1.2, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <Button size="small" variant="contained" onClick={() => onGenerate(template)} sx={{ bgcolor: ONYX, textTransform: "none", minHeight: 30, py: 0.4, px: 1.4, "&:hover": { bgcolor: ONYX_HOVER } }}>Generate</Button>
                        <Stack direction="row" spacing={0.5}>
                          <Tooltip title="Edit template"><IconButton size="small" onClick={() => onEdit(template)} sx={{ color: "text.secondary" }}><EditIcon fontSize="small" /></IconButton></Tooltip>
                          {!template.is_default ? <Tooltip title="Delete template"><IconButton size="small" onClick={() => onDelete(template)} sx={{ color: "text.secondary", "&:hover": { color: "error.main" } }}><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip> : null}
                        </Stack>
                      </Box>
                    </CardContent>
                  </Card>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      )}
    </>
  );
}

/* ─── Tab: Template Marketplace ─── */

function MarketplaceTab() {
  return (
    <Paper sx={{ border: "1px dashed", borderColor: "divider", borderRadius: 2, p: 4, textAlign: "center", bgcolor: "background.paper" }}>
      <Typography sx={{ color: "text.primary", fontWeight: 700, mb: 0.8 }}>Template Marketplace</Typography>
      <Typography sx={{ color: "text.secondary" }}>Coming Soon</Typography>
    </Paper>
  );
}

/* ─── Main component ─── */

function Documents({ initialTab = 0 }) {
  const theme = useTheme();
  const navigate = useNavigate();
  const { role, isOrgAdmin } = useUser();
  const canDelete = role === "admin";

  const [activeTab, setActiveTab] = useState(initialTab);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const [documents, setDocuments] = useState([]);
  const [docLoading, setDocLoading] = useState(true);
  const [docSearch, setDocSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [droppedFile, setDroppedFile] = useState(null);
  const [dragging, setDragging] = useState(false);

  const [templates, setTemplates] = useState([]);
  const [templateLoading, setTemplateLoading] = useState(true);
  const [templateSearch, setTemplateSearch] = useState("");
  const [leases, setLeases] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [units, setUnits] = useState([]);
  const [properties, setProperties] = useState([]);

  const [generateOpen, setGenerateOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [selectedLeaseId, setSelectedLeaseId] = useState("");
  const [selectedTenantId, setSelectedTenantId] = useState("");
  const [extraFields, setExtraFields] = useState({});
  const [generateBusy, setGenerateBusy] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [editorForm, setEditorForm] = useState({ name: "", template_type: "custom", content: "" });
  const [editorBusy, setEditorBusy] = useState(false);

  /* ── Data loaders ── */

  const loadDocuments = useCallback(async () => {
    try { setDocLoading(true); const params = {}; if (typeFilter !== "all") params.document_type = typeFilter; const res = await getDocuments(params); setDocuments(extractList(res.data)); } catch { setError("Unable to load documents."); } finally { setDocLoading(false); }
  }, [typeFilter]);

  const loadTemplates = useCallback(async () => {
    try {
      setTemplateLoading(true);
      const [tplR, lR, tnR, uR, pR] = await Promise.all([getDocumentTemplates(), getLeases(), getTenants(), getUnits(), getProperties()]);
      setTemplates(extractList(tplR.data)); setLeases(extractList(lR.data)); setTenants(extractList(tnR.data)); setUnits(extractList(uR.data)); setProperties(extractList(pR.data));
    } catch { setError("Unable to load templates."); } finally { setTemplateLoading(false); }
  }, []);

  useEffect(() => { loadDocuments(); }, [loadDocuments]);
  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  /* ── Lookup maps ── */

  const unitById = useMemo(() => { const m = {}; units.forEach((u) => (m[u.id] = u)); return m; }, [units]);
  const propertyById = useMemo(() => { const m = {}; properties.forEach((p) => (m[p.id] = p)); return m; }, [properties]);
  const tenantById = useMemo(() => { const m = {}; tenants.forEach((t) => (m[t.id] = t)); return m; }, [tenants]);
  const leaseById = useMemo(() => { const m = {}; leases.forEach((l) => (m[l.id] = l)); return m; }, [leases]);

  /* ── Generate helpers ── */

  const selectedLease = selectedLeaseId ? leaseById[Number(selectedLeaseId)] : null;
  const selectedTenant = selectedTenantId ? tenantById[Number(selectedTenantId)] : null;

  const autoContext = useMemo(() => {
    const tenant = selectedTenant || selectedLease?.tenant_detail || null;
    const lease = selectedLease || null;
    const unit = lease?.unit_detail || (lease?.unit ? unitById[lease.unit] : null) || null;
    const property = unit?.property ? propertyById[unit.property] : null;
    const tn = tenant ? `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim() : "";
    const pa = property ? [property.address_line1, property.address_line2, property.city, property.state, property.zip_code].filter(Boolean).join(", ") : "";
    return {
      tenant_name: tn, tenant_first_name: tenant?.first_name || "", tenant_last_name: tenant?.last_name || "",
      tenant_email: tenant?.email || "", tenant_phone: tenant?.phone || tenant?.phone_number || "",
      property_name: property?.name || "", property_address: pa, unit_number: unit?.unit_number || "",
      organization_name: "", landlord_name: "", landlord_email: "", landlord_phone: "",
      date: todayIso(), lease_start_date: lease?.start_date || "", lease_end_date: lease?.end_date || "",
      current_rent: lease?.monthly_rent ? `$${Number(lease.monthly_rent).toFixed(2)}` : "", today_date: todayIso(),
      lease_id: lease?.id ? String(lease.id) : "", new_rent: "", change_amount: "", change_percent: "",
      security_deposit: lease?.security_deposit ? `$${Number(lease.security_deposit).toFixed(2)}` : "",
      amount_due: lease?.monthly_rent ? `$${Number(lease.monthly_rent).toFixed(2)}` : "",
      document_title: selectedTemplate?.name || "", body_text: "",
    };
  }, [propertyById, selectedLease, selectedTemplate, selectedTenant, unitById]);

  const mergedContext = useMemo(() => ({ ...autoContext, ...extraFields }), [autoContext, extraFields]);
  const selectedTemplatePlaceholders = useMemo(() => parsePlaceholders(selectedTemplate?.content || ""), [selectedTemplate]);
  const customPlaceholderFields = useMemo(() => selectedTemplatePlaceholders.filter((n) => !AUTO_FILLED_PLACEHOLDERS.has(n)), [selectedTemplatePlaceholders]);
  const previewHtml = useMemo(() => selectedTemplate ? renderContent(selectedTemplate.content, mergedContext) : "", [selectedTemplate, mergedContext]);

  /* ── Handlers: Documents ── */

  const handleDownload = async (doc) => {
    try { const r = await downloadDocument(doc.id); const url = URL.createObjectURL(r.data); const a = window.document.createElement("a"); a.href = url; a.download = doc.name || "document"; window.document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); } catch { setError("Unable to download file."); }
  };

  const handleDeleteDocument = async (id) => {
    try { await deleteDocument(id); loadDocuments(); } catch { setError("Unable to delete document."); }
  };

  /* ── Handlers: Templates ── */

  const handleSeedDefaults = async () => {
    try { await seedDefaultTemplates(); await loadTemplates(); setSnackbar({ open: true, severity: "success", message: "Default templates seeded." }); } catch { setSnackbar({ open: true, severity: "error", message: "Unable to seed templates." }); }
  };

  const handleOpenGenerate = (tpl) => { setSelectedTemplate(tpl); setSelectedLeaseId(""); setSelectedTenantId(""); setExtraFields({}); setGenerateOpen(true); };

  const handleGenerate = async (mode = "pdf", send = false) => {
    if (!selectedTemplate) return;
    try {
      setGenerateBusy(true);
      const payload = { template_id: selectedTemplate.id, lease_id: selectedLeaseId ? Number(selectedLeaseId) : undefined, tenant_id: selectedTenantId ? Number(selectedTenantId) : undefined, extra_fields: extraFields, output_format: mode };
      const r = await generateFromTemplate(payload);
      if (r?.data?.download_url) window.open(r.data.download_url, "_blank", "noopener,noreferrer");
      if (send && selectedTenant) navigate("/messages", { state: { composeTo: selectedTenant } });
      setSnackbar({ open: true, severity: "success", message: send ? "Document generated. Continue in Messages to send." : "Document generated." });
      setGenerateOpen(false);
    } catch { setSnackbar({ open: true, severity: "error", message: "Unable to generate document." }); } finally { setGenerateBusy(false); }
  };

  const openCreateEditor = () => {
    setEditingTemplate(null);
    setEditorForm({ name: "", template_type: "custom", content: "<h1>{{document_title}}</h1>\n<p>Date: {{date}}</p>\n<p>To: {{tenant_name}}</p>\n<p>{{body_text}}</p>\n<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>" });
    setEditorOpen(true);
  };

  const openEditEditor = (tpl) => { setEditingTemplate(tpl); setEditorForm({ name: tpl.name || "", template_type: tpl.template_type || "custom", content: tpl.content || "" }); setEditorOpen(true); };

  const handleSaveTemplate = async () => {
    if (!editorForm.name.trim() || !editorForm.content.trim()) { setSnackbar({ open: true, severity: "error", message: "Name and content required." }); return; }
    try {
      setEditorBusy(true);
      const p = { name: editorForm.name.trim(), template_type: editorForm.template_type, content: editorForm.content };
      if (editingTemplate) await updateDocumentTemplate(editingTemplate.id, p); else await createDocumentTemplate(p);
      setEditorOpen(false); await loadTemplates(); setSnackbar({ open: true, severity: "success", message: editingTemplate ? "Template updated." : "Template created." });
    } catch { setSnackbar({ open: true, severity: "error", message: "Unable to save template." }); } finally { setEditorBusy(false); }
  };

  const handleDeleteTemplate = async (tpl) => {
    if (tpl.is_default) { setSnackbar({ open: true, severity: "error", message: "Default templates cannot be deleted." }); return; }
    if (!window.confirm(`Delete "${tpl.name}"?`)) return;
    try { await deleteDocumentTemplate(tpl.id); await loadTemplates(); setSnackbar({ open: true, severity: "success", message: "Template deleted." }); } catch { setSnackbar({ open: true, severity: "error", message: "Unable to delete template." }); }
  };

  /* ── Drag & drop ── */

  const handleDragOver = (e) => { e.preventDefault(); setDragging(true); };
  const handleDragLeave = (e) => { e.preventDefault(); if (e.currentTarget.contains(e.relatedTarget)) return; setDragging(false); };
  const handleDrop = (e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (!f) return; setDroppedFile(f); setUploadOpen(true); };

  /* ── Header actions (tab-specific) ── */

  const headerActions = useMemo(() => {
    if (activeTab === 0) {
      return role === "admin" ? (
        <Button variant="outlined" size="small" onClick={() => setUploadOpen(true)}
          sx={{ borderColor: "divider", color: "text.primary", textTransform: "none", "&:hover": { borderColor: "text.secondary", bgcolor: "transparent" } }}>
          Upload Document
        </Button>
      ) : null;
    }
    if (activeTab === 1) {
      return (
        <>
          <Button variant="contained" startIcon={<SaveIcon />} onClick={openCreateEditor}
            sx={{ bgcolor: ONYX, textTransform: "none", "&:hover": { bgcolor: ONYX_HOVER } }}>
            Create Custom Template
          </Button>
          {isOrgAdmin ? (
            <Button variant="outlined" onClick={handleSeedDefaults}
              sx={{ borderColor: "divider", color: "text.primary", textTransform: "none", "&:hover": { borderColor: "text.secondary", bgcolor: "transparent" } }}>
              Seed Default Templates
            </Button>
          ) : null}
        </>
      );
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, role, isOrgAdmin]);

  /* ── Render ── */

  return (
    <Box onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}
      sx={{ position: "relative", maxWidth: 1320, mx: "auto", px: { xs: 2, md: 3 }, pt: 3, pb: 3, color: "text.primary" }}>

      {dragging ? (
        <Box sx={{ position: "absolute", inset: 0, zIndex: 10, border: "1px dashed", borderColor: "text.disabled", borderRadius: 1, bgcolor: (t) => t.palette.mode === "dark" ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)", display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          <Typography sx={{ fontSize: 14, color: "text.secondary" }}>Drop file to upload</Typography>
        </Box>
      ) : null}

      <PageHeader title="Documents" subtitle="Store and manage files across properties, units, and tenants." actions={headerActions} />

      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}

      <Box sx={{ borderBottom: "1px solid", borderColor: "divider", mb: 1.5 }}>
        <Tabs value={activeTab} onChange={(_, v) => setActiveTab(v)}
          TabIndicatorProps={{ sx: { backgroundColor: ONYX } }}
          sx={{
            "& .MuiTab-root": { textTransform: "none", fontWeight: 600, fontSize: "0.85rem", color: "text.secondary", minHeight: 40 },
            "& .Mui-selected": { color: "text.primary" },
          }}>
          <Tab label="Documents" />
          <Tab label="Templates" />
          <Tab label="Template Marketplace" />
        </Tabs>
      </Box>

      {activeTab === 0 ? <DocumentsTab documents={documents} loading={docLoading} search={docSearch} setSearch={setDocSearch} typeFilter={typeFilter} setTypeFilter={setTypeFilter} onUploadOpen={() => setUploadOpen(true)} onDownload={handleDownload} onDelete={handleDeleteDocument} canDelete={canDelete} role={role} /> : null}
      {activeTab === 1 ? <TemplatesTab templates={templates} loading={templateLoading} templateSearch={templateSearch} setTemplateSearch={setTemplateSearch} onGenerate={handleOpenGenerate} onEdit={openEditEditor} onDelete={handleDeleteTemplate} /> : null}
      {activeTab === 2 ? <MarketplaceTab /> : null}

      <DocumentUpload open={uploadOpen} onClose={() => { setUploadOpen(false); setDroppedFile(null); }} initialFile={droppedFile} defaultIsTemplate={false} onUploaded={loadDocuments} />

      {/* Generate dialog */}
      <Dialog open={generateOpen} onClose={() => setGenerateOpen(false)} fullWidth maxWidth="md" PaperProps={{ sx: { bgcolor: "background.paper", border: "1px solid", borderColor: "divider" } }}>
        <DialogTitle sx={{ color: "text.primary" }}>Generate from Template<Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>{selectedTemplate?.name || ""}</Typography></DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small" sx={neutralInputSx}>
              <InputLabel sx={{ "&.Mui-focused": { color: "#6B6B80" } }}>Lease (optional)</InputLabel>
              <Select value={selectedLeaseId} label="Lease (optional)" {...neutralSelectProps}
                onChange={(e) => { const v = e.target.value; setSelectedLeaseId(v); const l = v ? leaseById[Number(v)] : null; const lt = l?.tenant || l?.tenant_detail?.id || ""; if (lt) setSelectedTenantId(String(lt)); }}>
                <MenuItem value=""><em>None</em></MenuItem>
                {leases.map((l) => { const tn = l.tenant_detail ? `${l.tenant_detail.first_name || ""} ${l.tenant_detail.last_name || ""}`.trim() : `Tenant #${l.tenant}`; return <MenuItem key={l.id} value={String(l.id)}>Lease #{l.id} - {tn} - Unit {l.unit_detail?.unit_number || l.unit || "-"}</MenuItem>; })}
              </Select>
            </FormControl>
            <FormControl fullWidth size="small" sx={neutralInputSx}>
              <InputLabel sx={{ "&.Mui-focused": { color: "#6B6B80" } }}>Tenant (optional)</InputLabel>
              <Select value={selectedTenantId} label="Tenant (optional)" {...neutralSelectProps}
                onChange={(e) => setSelectedTenantId(e.target.value)}>
                <MenuItem value=""><em>None</em></MenuItem>
                {tenants.map((t) => <MenuItem key={t.id} value={String(t.id)}>{(t.first_name || "") + " " + (t.last_name || "")} ({t.email || "No email"})</MenuItem>)}
              </Select>
            </FormControl>
          </Stack>
          {customPlaceholderFields.length > 0 ? (
            <Box>
              <Typography sx={{ color: "text.primary", fontWeight: 600, mb: 1 }}>Custom Fields</Typography>
              <Grid container spacing={1.2}>{customPlaceholderFields.map((f) => <Grid item xs={12} md={6} key={f}><TextField fullWidth size="small" label={f} value={extraFields[f] || ""} onChange={(e) => setExtraFields((p) => ({ ...p, [f]: e.target.value }))} sx={neutralInputSx} /></Grid>)}</Grid>
            </Box>
          ) : null}
          <Divider sx={{ borderColor: "divider" }} />
          <Typography sx={{ color: "text.primary", fontWeight: 600 }}>Preview</Typography>
          <Box sx={{ maxHeight: 320, overflowY: "auto", bgcolor: "background.paper", border: "1px solid", borderColor: "divider", borderRadius: 1, p: 2, color: "text.primary" }} dangerouslySetInnerHTML={{ __html: previewHtml }} />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setGenerateOpen(false)} sx={{ color: "text.secondary", textTransform: "none" }}>Cancel</Button>
          <Button onClick={() => handleGenerate("pdf", false)} disabled={generateBusy || !selectedTemplate} variant="contained" sx={{ bgcolor: ONYX, textTransform: "none", "&:hover": { bgcolor: ONYX_HOVER } }}>Generate PDF</Button>
          <Button onClick={() => handleGenerate("pdf", true)} disabled={generateBusy || !selectedTemplate} variant="outlined" sx={{ borderColor: "divider", color: "text.primary", textTransform: "none", "&:hover": { borderColor: "text.secondary", bgcolor: "transparent" } }}>Generate &amp; Send</Button>
        </DialogActions>
      </Dialog>

      {/* Editor dialog */}
      <Dialog open={editorOpen} onClose={() => setEditorOpen(false)} fullWidth maxWidth="lg" PaperProps={{ sx: { bgcolor: "background.paper", border: "1px solid", borderColor: "divider" } }}>
        <DialogTitle sx={{ color: "text.primary" }}>{editingTemplate ? "Edit Template" : "Create Custom Template"}</DialogTitle>
        <DialogContent sx={{ pt: "16px !important" }}>
          <Grid container spacing={2}>
            <Grid item xs={12} md={8}>
              <Stack spacing={2}>
                <TextField label="Template Name" value={editorForm.name} onChange={(e) => setEditorForm((p) => ({ ...p, name: e.target.value }))} fullWidth size="small" sx={neutralInputSx} />
                <FormControl size="small" fullWidth sx={neutralInputSx}>
                  <InputLabel sx={{ "&.Mui-focused": { color: "#6B6B80" } }}>Template Type</InputLabel>
                  <Select label="Template Type" value={editorForm.template_type} {...neutralSelectProps}
                    onChange={(e) => setEditorForm((p) => ({ ...p, template_type: e.target.value }))}>
                    {TEMPLATE_TYPE_OPTIONS.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
                  </Select>
                </FormControl>
                <TextField label="HTML Content" value={editorForm.content} onChange={(e) => setEditorForm((p) => ({ ...p, content: e.target.value }))} fullWidth multiline minRows={16} sx={{ "& textarea": { fontFamily: "Consolas, monospace", fontSize: 13 }, ...neutralInputSx }} />
              </Stack>
            </Grid>
            <Grid item xs={12} md={4}>
              <Box sx={{ p: 2, bgcolor: "background.paper", border: "1px solid", borderColor: "divider", borderRadius: 1 }}>
                <Typography sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>Available Placeholders</Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>Insert as <code>{"{{placeholder_name}}"}</code>.</Typography>
                <Stack direction="row" spacing={0.8} useFlexGap flexWrap="wrap">
                  {PLACEHOLDER_LIBRARY.map((ph) => (
                    <Chip key={ph} label={`{{${ph}}}`} size="small"
                      onClick={() => setEditorForm((p) => ({ ...p, content: `${p.content}${p.content.endsWith("\n") ? "" : "\n"}{{${ph}}}` }))}
                      sx={{ bgcolor: (t) => t.palette.mode === "dark" ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)", color: "text.secondary", fontSize: 11, cursor: "pointer", "&:hover": { bgcolor: (t) => t.palette.mode === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)" } }} />
                  ))}
                </Stack>
              </Box>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setEditorOpen(false)} sx={{ color: "text.secondary", textTransform: "none" }}>Cancel</Button>
          <Button onClick={handleSaveTemplate} disabled={editorBusy} variant="contained" sx={{ bgcolor: ONYX, textTransform: "none", "&:hover": { bgcolor: ONYX_HOVER } }}>Save</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={snackbar.open} autoHideDuration={3500} onClose={() => setSnackbar((p) => ({ ...p, open: false }))}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar((p) => ({ ...p, open: false }))}>{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}

export default Documents;

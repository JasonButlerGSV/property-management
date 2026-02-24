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

/* ─── Constants ─── */

const ACCENT = "#7C3AED";

const documentTypes = [
  "all",
  "lease_agreement",
  "inspection_report",
  "insurance",
  "tax_document",
  "notice",
  "receipt",
  "photo",
  "other",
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
  "today_date",
  "lease_id",
  "new_rent",
  "change_amount",
  "change_percent",
  "security_deposit",
  "amount_due",
  "document_title",
  "body_text",
];

const AUTO_FILLED_PLACEHOLDERS = new Set(PLACEHOLDER_LIBRARY);

const TEMPLATE_CATEGORY_ORDER = ["Notices", "Agreements", "Checklists", "Letters"];

const TEMPLATE_METADATA = {
  lease_agreement: {
    category: "Agreements",
    description:
      "Full residential lease agreement with Tennessee-specific legal clauses. Customize terms, add sections, or replace entirely.",
  },
  late_rent_notice: {
    category: "Notices",
    description: "Reminder for overdue rent with due-date and payment expectations.",
  },
  lease_violation_notice: {
    category: "Notices",
    description: "Formal notice for lease violations and required corrective action.",
  },
  notice_to_vacate: {
    category: "Notices",
    description: "Move-out notice covering deadlines and next steps.",
  },
  maintenance_entry_notice: {
    category: "Notices",
    description: "Advance entry notice for scheduled maintenance visits.",
  },
  rent_increase_notice: {
    category: "Notices",
    description: "Rent adjustment notice with effective date and updated amount.",
  },
  pet_agreement: {
    category: "Agreements",
    description: "Pet addendum terms for approvals, deposits, and responsibilities.",
  },
  custom: {
    category: "Agreements",
    description: "Flexible custom template for policies, agreements, or notices.",
  },
  move_in_checklist: {
    category: "Checklists",
    description: "Move-in or move-out checklist for condition and handoff tracking.",
  },
  welcome_letter: {
    category: "Letters",
    description: "Welcome letter for new residents with key property details.",
  },
  security_deposit_return: {
    category: "Letters",
    description: "Deposit return letter including deductions and refund details.",
  },
};

/* ─── Icon maps ─── */

const docTypeIcons = {
  lease_agreement: DescriptionIcon,
  inspection_report: FactCheckIcon,
  insurance: SecurityIcon,
  tax_document: GavelIcon,
  notice: WarningAmberIcon,
  receipt: ReceiptLongIcon,
  photo: ImageIcon,
  other: FolderIcon,
};

const templateTypeIcons = {
  lease_agreement: DescriptionIcon,
  move_in_checklist: FactCheckIcon,
  notice_to_vacate: NotificationImportantIcon,
  rent_increase_notice: WarningAmberIcon,
  late_rent_notice: WarningAmberIcon,
  lease_violation_notice: RuleIcon,
  maintenance_entry_notice: HomeIcon,
  welcome_letter: PersonAddAltIcon,
  security_deposit_return: DescriptionIcon,
  pet_agreement: PetsIcon,
  custom: AutoAwesomeIcon,
};

/* ─── Helpers ─── */

const headerCellSx = {
  backgroundColor: (theme) =>
    theme.palette.mode === "dark"
      ? "rgba(255,255,255,0.05)"
      : "rgba(0,0,0,0.04)",
  color: "text.secondary",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  fontSize: "11px",
  fontWeight: 600,
  borderBottom: "1px solid",
  borderColor: "divider",
};

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "-";

const formatBytes = (bytes) => {
  if (!bytes && bytes !== 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const docTypeChip = (type, theme) => {
  const colors = {
    lease_agreement: theme.palette.info.main,
    inspection_report: theme.palette.warning.main,
    insurance: theme.palette.success.main,
    tax_document: theme.palette.secondary.main,
    notice: theme.palette.error.main,
    receipt: theme.palette.text.secondary,
    photo: theme.palette.info.main,
    other: theme.palette.text.secondary,
  };
  const IconByType = docTypeIcons[type] || FolderIcon;
  const icon = <IconByType sx={{ fontSize: 14 }} />;
  const color = colors[type] || colors.other;

  return (
    <Chip
      icon={icon}
      label={String(type || "other").replaceAll("_", " ")}
      size="small"
      sx={{
        bgcolor: `${color}22`,
        color,
        fontSize: 11,
        height: 22,
        textTransform: "capitalize",
      }}
    />
  );
};

function associatedWith(document) {
  if (document.property_detail?.name) return document.property_detail.name;
  if (document.unit_detail?.unit_number)
    return `Unit ${document.unit_detail.unit_number}`;
  if (document.tenant_detail)
    return `${document.tenant_detail.first_name} ${document.tenant_detail.last_name}`;
  if (document.lease) return `Lease #${document.lease}`;
  return "-";
}

const parsePlaceholders = (content) => {
  if (!content) return [];
  const pattern = /{{\s*([a-zA-Z0-9_]+)\s*}}/g;
  const names = [];
  let match = pattern.exec(content);
  while (match) {
    const key = match[1];
    if (key && !names.includes(key)) names.push(key);
    match = pattern.exec(content);
  }
  return names;
};

const renderContent = (content, context) =>
  String(content || "").replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_, key) =>
    context[key] !== undefined && context[key] !== null ? String(context[key]) : ""
  );

const todayIso = () => new Date().toISOString().slice(0, 10);

/* ─── Tab: Documents ─── */

function DocumentsTab({
  documents,
  loading,
  search,
  setSearch,
  typeFilter,
  setTypeFilter,
  onUploadOpen,
  onDownload,
  onDelete,
  canDelete,
  role,
  theme,
}) {
  const filteredDocuments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((doc) => {
      const haystack = [
        doc.name,
        doc.description,
        doc.document_type,
        doc.uploaded_by_detail?.username,
        doc.property_detail?.name,
        doc.unit_detail?.unit_number,
        doc.tenant_detail?.first_name,
        doc.tenant_detail?.last_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [documents, search]);

  return (
    <>
      <Paper
        sx={{
          p: 1.2,
          mb: 1.2,
          display: "flex",
          gap: 1,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <TextField
          size="small"
          placeholder="Search documents"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          sx={{ minWidth: 240, flexGrow: 1 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 16, color: "text.secondary" }} />
              </InputAdornment>
            ),
          }}
        />
        <Select
          size="small"
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.target.value)}
          sx={{ minWidth: 170 }}
        >
          {documentTypes.map((type) => (
            <MenuItem key={type} value={type}>
              {type === "all" ? "All Types" : type.replaceAll("_", " ")}
            </MenuItem>
          ))}
        </Select>
        {role === "admin" ? (
          <Button
            variant="outlined"
            size="small"
            onClick={onUploadOpen}
          >
            Upload Document
          </Button>
        ) : null}
      </Paper>

      <TableContainer
        component={Paper}
        sx={{
          bgcolor: "background.paper",
          "& .MuiTableBody-root .MuiTableCell-root": {
            color: "text.primary",
          },
        }}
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
              <TableCell align="right" sx={headerCellSx}>
                Actions
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredDocuments.map((doc) => (
              <TableRow
                key={doc.id}
                sx={{
                  "& td": {
                    borderBottom: "1px solid",
                    borderColor: "divider",
                    fontSize: 13,
                  },
                }}
              >
                <TableCell>
                  <Button
                    variant="text"
                    size="small"
                    onClick={() => onDownload(doc)}
                    sx={{
                      p: 0,
                      minWidth: "auto",
                      color: "primary.main",
                      textTransform: "none",
                    }}
                  >
                    {doc.name}
                  </Button>
                </TableCell>
                <TableCell>{docTypeChip(doc.document_type, theme)}</TableCell>
                <TableCell>{associatedWith(doc)}</TableCell>
                <TableCell>
                  {doc.uploaded_by_detail
                    ? doc.uploaded_by_detail.first_name ||
                      doc.uploaded_by_detail.last_name
                      ? `${doc.uploaded_by_detail.first_name || ""} ${doc.uploaded_by_detail.last_name || ""}`.trim()
                      : doc.uploaded_by_detail.username
                    : "-"}
                </TableCell>
                <TableCell>{formatDate(doc.created_at)}</TableCell>
                <TableCell>{formatBytes(doc.file_size)}</TableCell>
                <TableCell align="right">
                  <IconButton
                    size="small"
                    onClick={() => onDownload(doc)}
                    sx={{
                      color: "text.secondary",
                      "&:hover": {
                        color: "primary.main",
                        backgroundColor: "transparent",
                      },
                    }}
                  >
                    <CloudDownloadIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                  {canDelete ? (
                    <IconButton
                      size="small"
                      onClick={() => onDelete(doc.id)}
                      sx={{
                        color: "text.secondary",
                        "&:hover": {
                          color: "error.main",
                          backgroundColor: "transparent",
                        },
                      }}
                    >
                      <DeleteIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
            {!loading && filteredDocuments.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <EmptyState
                    icon={<FolderIcon />}
                    title="No documents yet"
                    description="Upload lease agreements, inspection reports, and other files. Documents from generated templates will also appear here."
                    actionLabel={role === "admin" ? "Upload Document" : ""}
                    onAction={role === "admin" ? onUploadOpen : null}
                    minHeight={220}
                  />
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}

/* ─── Tab: Templates ─── */

function TemplatesTab({
  templates,
  loading,
  templateSearch,
  setTemplateSearch,
  onGenerate,
  onEdit,
  onDelete,
}) {
  const templateCards = useMemo(
    () =>
      templates.map((template) => {
        const typeValue = template.template_type || "custom";
        const typeLabel =
          TEMPLATE_TYPE_OPTIONS.find((o) => o.value === typeValue)?.label ||
          typeValue;
        const metadata = TEMPLATE_METADATA[typeValue] || {
          category: "Agreements",
          description:
            "Reusable template for communication and documentation.",
        };
        return {
          template,
          typeLabel,
          category: metadata.category,
          description: metadata.description,
          Icon: templateTypeIcons[typeValue] || DescriptionIcon,
          searchText:
            `${template.name || ""} ${typeLabel} ${metadata.category} ${metadata.description}`.toLowerCase(),
        };
      }),
    [templates]
  );

  const filteredCards = useMemo(() => {
    const query = templateSearch.trim().toLowerCase();
    if (!query) return templateCards;
    return templateCards.filter((item) => item.searchText.includes(query));
  }, [templateCards, templateSearch]);

  const groupedCards = useMemo(
    () =>
      TEMPLATE_CATEGORY_ORDER.map((category) => ({
        category,
        items: filteredCards.filter((item) => item.category === category),
      })).filter((section) => section.items.length > 0),
    [filteredCards]
  );

  return (
    <>
      <TextField
        value={templateSearch}
        onChange={(event) => setTemplateSearch(event.target.value)}
        placeholder="Search templates..."
        size="small"
        sx={{ maxWidth: 420, mb: 2 }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon sx={{ color: "text.secondary" }} />
            </InputAdornment>
          ),
        }}
      />

      {loading ? (
        <Typography sx={{ color: "text.secondary" }}>
          Loading templates...
        </Typography>
      ) : groupedCards.length === 0 ? (
        <Paper
          sx={{
            p: 3,
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
          }}
        >
          <Typography sx={{ color: "text.secondary" }}>
            No templates match your search.
          </Typography>
        </Paper>
      ) : (
        <Box sx={{ display: "grid", gap: 2.2 }}>
          {groupedCards.map((section) => (
            <Box key={section.category}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.2,
                  mb: 1.2,
                }}
              >
                <Typography
                  sx={{
                    color: "text.secondary",
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  {section.category}
                </Typography>
                <Divider sx={{ flex: 1, borderColor: "divider" }} />
              </Box>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fill, minmax(280px, 1fr))",
                  gap: 2,
                }}
              >
                {section.items.map(
                  ({ template, typeLabel, description, Icon }) => (
                    <Card
                      key={template.id}
                      sx={{
                        height: 248,
                        backgroundColor: "background.paper",
                        border: "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      <CardContent
                        sx={{
                          p: 2,
                          display: "flex",
                          flexDirection: "column",
                          height: "100%",
                        }}
                      >
                        <Stack
                          direction="row"
                          justifyContent="space-between"
                          alignItems="flex-start"
                          spacing={1}
                        >
                          <Box
                            sx={{
                              width: 32,
                              height: 32,
                              borderRadius: 1,
                              backgroundColor: `${ACCENT}2E`,
                              display: "grid",
                              placeItems: "center",
                              color: ACCENT,
                              flexShrink: 0,
                            }}
                          >
                            <Icon sx={{ fontSize: 17 }} />
                          </Box>
                          <Stack
                            direction="row"
                            justifyContent="space-between"
                            alignItems="flex-start"
                            spacing={1}
                            sx={{ flex: 1, minWidth: 0 }}
                          >
                            <Box>
                              <Typography
                                noWrap
                                sx={{
                                  fontWeight: 700,
                                  color: "text.primary",
                                  lineHeight: 1.2,
                                  maxWidth: "100%",
                                }}
                              >
                                {template.name}
                              </Typography>
                              <Chip
                                size="small"
                                label={typeLabel}
                                sx={{
                                  mt: 0.4,
                                  bgcolor: (theme) =>
                                    theme.palette.mode === "dark"
                                      ? "rgba(255,255,255,0.05)"
                                      : "rgba(0,0,0,0.04)",
                                  color: "text.secondary",
                                  fontSize: 10,
                                  height: 18,
                                  border: "1px solid",
                                  borderColor: "divider",
                                }}
                              />
                            </Box>
                            {template.is_default ? (
                              <Chip
                                label="Default"
                                size="small"
                                sx={{
                                  bgcolor: `${ACCENT}38`,
                                  color: ACCENT,
                                  height: 18,
                                  fontSize: 10,
                                }}
                              />
                            ) : null}
                          </Stack>
                        </Stack>
                        <Typography
                          sx={{
                            mt: 1.2,
                            color: "text.secondary",
                            fontSize: 12,
                            lineHeight: 1.35,
                            overflow: "hidden",
                            display: "-webkit-box",
                            WebkitLineClamp: 3,
                            WebkitBoxOrient: "vertical",
                            minHeight: "3.9em",
                          }}
                        >
                          {description}
                        </Typography>
                        <Box
                          sx={{
                            mt: "auto",
                            pt: 1.2,
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <Button
                            size="small"
                            variant="contained"
                            onClick={() => onGenerate(template)}
                            sx={{
                              backgroundColor: ACCENT,
                              textTransform: "none",
                              minHeight: 30,
                              py: 0.4,
                              px: 1.4,
                            }}
                          >
                            Generate
                          </Button>
                          <Stack direction="row" spacing={0.5}>
                            <Tooltip title="Edit template">
                              <IconButton
                                size="small"
                                onClick={() => onEdit(template)}
                                sx={{ color: "text.secondary" }}
                              >
                                <EditIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            {!template.is_default ? (
                              <Tooltip title="Delete template">
                                <IconButton
                                  size="small"
                                  onClick={() => onDelete(template)}
                                  sx={{ color: "rgba(248,113,113,0.9)" }}
                                >
                                  <DeleteOutlineIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            ) : null}
                          </Stack>
                        </Box>
                      </CardContent>
                    </Card>
                  )
                )}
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
    <Paper
      sx={{
        border: "1px dashed",
        borderColor: "divider",
        borderRadius: "14px",
        p: 4,
        textAlign: "center",
        bgcolor: "background.paper",
      }}
    >
      <Typography
        sx={{ color: "text.primary", fontWeight: 700, mb: 0.8 }}
      >
        Template Marketplace
      </Typography>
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

  /* ── Shared state ── */
  const [activeTab, setActiveTab] = useState(initialTab);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success",
  });

  /* ── Documents state ── */
  const [documents, setDocuments] = useState([]);
  const [docLoading, setDocLoading] = useState(true);
  const [docSearch, setDocSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [droppedFile, setDroppedFile] = useState(null);
  const [dragging, setDragging] = useState(false);

  /* ── Templates state ── */
  const [templates, setTemplates] = useState([]);
  const [templateLoading, setTemplateLoading] = useState(true);
  const [templateSearch, setTemplateSearch] = useState("");
  const [leases, setLeases] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [units, setUnits] = useState([]);
  const [properties, setProperties] = useState([]);

  /* ── Generate dialog ── */
  const [generateOpen, setGenerateOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [selectedLeaseId, setSelectedLeaseId] = useState("");
  const [selectedTenantId, setSelectedTenantId] = useState("");
  const [extraFields, setExtraFields] = useState({});
  const [generateBusy, setGenerateBusy] = useState(false);

  /* ── Editor dialog ── */
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [editorForm, setEditorForm] = useState({
    name: "",
    template_type: "custom",
    content: "",
  });
  const [editorBusy, setEditorBusy] = useState(false);

  /* ── Data loaders ── */

  const loadDocuments = useCallback(async () => {
    try {
      setDocLoading(true);
      const params = {};
      if (typeFilter !== "all") params.document_type = typeFilter;
      const response = await getDocuments(params);
      setDocuments(extractList(response.data));
    } catch {
      setError("Unable to load documents.");
    } finally {
      setDocLoading(false);
    }
  }, [typeFilter]);

  const loadTemplates = useCallback(async () => {
    try {
      setTemplateLoading(true);
      const [templateRes, leaseRes, tenantRes, unitRes, propertyRes] =
        await Promise.all([
          getDocumentTemplates(),
          getLeases(),
          getTenants(),
          getUnits(),
          getProperties(),
        ]);
      setTemplates(extractList(templateRes.data));
      setLeases(extractList(leaseRes.data));
      setTenants(extractList(tenantRes.data));
      setUnits(extractList(unitRes.data));
      setProperties(extractList(propertyRes.data));
    } catch {
      setError("Unable to load templates.");
    } finally {
      setTemplateLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  /* ── Lookup maps ── */

  const unitById = useMemo(() => {
    const map = {};
    units.forEach((u) => (map[u.id] = u));
    return map;
  }, [units]);

  const propertyById = useMemo(() => {
    const map = {};
    properties.forEach((p) => (map[p.id] = p));
    return map;
  }, [properties]);

  const tenantById = useMemo(() => {
    const map = {};
    tenants.forEach((t) => (map[t.id] = t));
    return map;
  }, [tenants]);

  const leaseById = useMemo(() => {
    const map = {};
    leases.forEach((l) => (map[l.id] = l));
    return map;
  }, [leases]);

  /* ── Generate dialog helpers ── */

  const selectedLease = selectedLeaseId
    ? leaseById[Number(selectedLeaseId)]
    : null;
  const selectedTenant = selectedTenantId
    ? tenantById[Number(selectedTenantId)]
    : null;

  const autoContext = useMemo(() => {
    const tenant =
      selectedTenant || selectedLease?.tenant_detail || null;
    const lease = selectedLease || null;
    const unit =
      lease?.unit_detail ||
      (lease?.unit ? unitById[lease.unit] : null) ||
      null;
    const property = unit?.property
      ? propertyById[unit.property]
      : null;

    const tenantName = tenant
      ? `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim()
      : "";
    const propertyAddress = property
      ? [
          property.address_line1,
          property.address_line2,
          property.city,
          property.state,
          property.zip_code,
        ]
          .filter(Boolean)
          .join(", ")
      : "";

    return {
      tenant_name: tenantName,
      tenant_first_name: tenant?.first_name || "",
      tenant_last_name: tenant?.last_name || "",
      tenant_email: tenant?.email || "",
      tenant_phone: tenant?.phone || tenant?.phone_number || "",
      property_name: property?.name || "",
      property_address: propertyAddress,
      unit_number: unit?.unit_number || "",
      organization_name: "",
      landlord_name: "",
      landlord_email: "",
      landlord_phone: "",
      date: todayIso(),
      lease_start_date: lease?.start_date || "",
      lease_end_date: lease?.end_date || "",
      current_rent: lease?.monthly_rent
        ? `$${Number(lease.monthly_rent).toFixed(2)}`
        : "",
      today_date: todayIso(),
      lease_id: lease?.id ? String(lease.id) : "",
      new_rent: "",
      change_amount: "",
      change_percent: "",
      security_deposit: lease?.security_deposit
        ? `$${Number(lease.security_deposit).toFixed(2)}`
        : "",
      amount_due: lease?.monthly_rent
        ? `$${Number(lease.monthly_rent).toFixed(2)}`
        : "",
      document_title: selectedTemplate?.name || "",
      body_text: "",
    };
  }, [
    propertyById,
    selectedLease,
    selectedTemplate,
    selectedTenant,
    unitById,
  ]);

  const mergedContext = useMemo(
    () => ({ ...autoContext, ...extraFields }),
    [autoContext, extraFields]
  );

  const selectedTemplatePlaceholders = useMemo(
    () => parsePlaceholders(selectedTemplate?.content || ""),
    [selectedTemplate]
  );

  const customPlaceholderFields = useMemo(
    () =>
      selectedTemplatePlaceholders.filter(
        (name) => !AUTO_FILLED_PLACEHOLDERS.has(name)
      ),
    [selectedTemplatePlaceholders]
  );

  const previewHtml = useMemo(() => {
    if (!selectedTemplate) return "";
    return renderContent(selectedTemplate.content, mergedContext);
  }, [selectedTemplate, mergedContext]);

  /* ── Handlers: Documents ── */

  const handleDownload = async (document) => {
    try {
      const response = await downloadDocument(document.id);
      const url = URL.createObjectURL(response.data);
      const a = window.document.createElement("a");
      a.href = url;
      a.download = document.name || "document";
      window.document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Unable to download file.");
    }
  };

  const handleDeleteDocument = async (id) => {
    try {
      await deleteDocument(id);
      loadDocuments();
    } catch {
      setError("Unable to delete document.");
    }
  };

  /* ── Handlers: Templates ── */

  const handleSeedDefaults = async () => {
    try {
      await seedDefaultTemplates();
      await loadTemplates();
      setSnackbar({
        open: true,
        severity: "success",
        message: "Default templates have been seeded.",
      });
    } catch {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Unable to seed default templates.",
      });
    }
  };

  const handleOpenGenerate = (template) => {
    setSelectedTemplate(template);
    setSelectedLeaseId("");
    setSelectedTenantId("");
    setExtraFields({});
    setGenerateOpen(true);
  };

  const handleGenerate = async (mode = "pdf", sendMode = false) => {
    if (!selectedTemplate) return;
    try {
      setGenerateBusy(true);
      const payload = {
        template_id: selectedTemplate.id,
        lease_id: selectedLeaseId ? Number(selectedLeaseId) : undefined,
        tenant_id: selectedTenantId ? Number(selectedTenantId) : undefined,
        extra_fields: extraFields,
        output_format: mode,
      };
      const response = await generateFromTemplate(payload);
      const downloadUrl = response?.data?.download_url;
      if (downloadUrl) {
        window.open(downloadUrl, "_blank", "noopener,noreferrer");
      }
      if (sendMode) {
        if (selectedTenant) {
          navigate("/messages", { state: { composeTo: selectedTenant } });
        }
        setSnackbar({
          open: true,
          severity: "success",
          message:
            "Document generated. Continue in Messages to send notice.",
        });
      } else {
        setSnackbar({
          open: true,
          severity: "success",
          message: "Document generated.",
        });
      }
      setGenerateOpen(false);
    } catch {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Unable to generate document from template.",
      });
    } finally {
      setGenerateBusy(false);
    }
  };

  const openCreateEditor = () => {
    setEditingTemplate(null);
    setEditorForm({
      name: "",
      template_type: "custom",
      content:
        "<h1>{{document_title}}</h1>\n<p>Date: {{date}}</p>\n<p>To: {{tenant_name}}</p>\n<p>{{body_text}}</p>\n<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>",
    });
    setEditorOpen(true);
  };

  const openEditEditor = (template) => {
    setEditingTemplate(template);
    setEditorForm({
      name: template.name || "",
      template_type: template.template_type || "custom",
      content: template.content || "",
    });
    setEditorOpen(true);
  };

  const handleSaveTemplate = async () => {
    if (!editorForm.name.trim() || !editorForm.content.trim()) {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Template name and content are required.",
      });
      return;
    }
    try {
      setEditorBusy(true);
      const payload = {
        name: editorForm.name.trim(),
        template_type: editorForm.template_type,
        content: editorForm.content,
      };
      if (editingTemplate) {
        await updateDocumentTemplate(editingTemplate.id, payload);
      } else {
        await createDocumentTemplate(payload);
      }
      setEditorOpen(false);
      await loadTemplates();
      setSnackbar({
        open: true,
        severity: "success",
        message: editingTemplate
          ? "Template updated."
          : "Template created.",
      });
    } catch {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Unable to save template.",
      });
    } finally {
      setEditorBusy(false);
    }
  };

  const handleDeleteTemplate = async (template) => {
    if (template.is_default) {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Default templates cannot be deleted.",
      });
      return;
    }
    if (!window.confirm(`Delete "${template.name}"?`)) return;
    try {
      await deleteDocumentTemplate(template.id);
      await loadTemplates();
      setSnackbar({
        open: true,
        severity: "success",
        message: "Template deleted.",
      });
    } catch {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Unable to delete template.",
      });
    }
  };

  /* ── Drag & drop ── */

  const handleDragOver = (event) => {
    event.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setDragging(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    setDroppedFile(file);
    setUploadOpen(true);
  };

  /* ── Tab-specific header actions ── */

  const headerActions = useMemo(() => {
    if (activeTab === 0) {
      return role === "admin" ? (
        <Button
          variant="outlined"
          size="small"
          onClick={() => setUploadOpen(true)}
        >
          Upload Document
        </Button>
      ) : null;
    }
    if (activeTab === 1) {
      return (
        <>
          <Button
            variant="contained"
            startIcon={<SaveIcon />}
            onClick={openCreateEditor}
            sx={{
              backgroundColor: ACCENT,
              textTransform: "none",
            }}
          >
            Create Custom Template
          </Button>
          {isOrgAdmin ? (
            <Button
              variant="outlined"
              onClick={handleSeedDefaults}
              sx={{
                borderColor: ACCENT,
                color: ACCENT,
                textTransform: "none",
              }}
            >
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
    <Box
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      sx={{ position: "relative" }}
    >
      {/* Drag overlay */}
      {dragging ? (
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 10,
            border: `1px dashed ${alpha(theme.palette.primary.main, 0.6)}`,
            borderRadius: 1,
            bgcolor: alpha(theme.palette.primary.main, 0.08),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <Typography sx={{ fontSize: 14, color: "primary.main" }}>
            Drop file to upload
          </Typography>
        </Box>
      ) : null}

      <PageHeader
        title="Documents"
        subtitle="Store and manage files across properties, units, and tenants."
        actions={headerActions}
      />

      {error ? (
        <Alert severity="error" sx={{ mb: 1 }}>
          {error}
        </Alert>
      ) : null}

      {/* Tabs */}
      <Paper
        sx={{
          mb: 2,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
        }}
      >
        <Tabs
          value={activeTab}
          onChange={(_, value) => setActiveTab(value)}
          sx={{
            "& .MuiTab-root": {
              textTransform: "none",
              fontWeight: 600,
              fontSize: 13,
            },
            "& .Mui-selected": {
              color: ACCENT,
            },
            "& .MuiTabs-indicator": {
              backgroundColor: ACCENT,
            },
          }}
        >
          <Tab label="Documents" />
          <Tab label="Templates" />
          <Tab label="Template Marketplace" />
        </Tabs>
      </Paper>

      {/* Tab panels */}
      {activeTab === 0 ? (
        <DocumentsTab
          documents={documents}
          loading={docLoading}
          search={docSearch}
          setSearch={setDocSearch}
          typeFilter={typeFilter}
          setTypeFilter={setTypeFilter}
          onUploadOpen={() => setUploadOpen(true)}
          onDownload={handleDownload}
          onDelete={handleDeleteDocument}
          canDelete={canDelete}
          role={role}
          theme={theme}
        />
      ) : null}

      {activeTab === 1 ? (
        <TemplatesTab
          templates={templates}
          loading={templateLoading}
          templateSearch={templateSearch}
          setTemplateSearch={setTemplateSearch}
          onGenerate={handleOpenGenerate}
          onEdit={openEditEditor}
          onDelete={handleDeleteTemplate}
        />
      ) : null}

      {activeTab === 2 ? <MarketplaceTab /> : null}

      {/* ── Upload dialog ── */}
      <DocumentUpload
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setDroppedFile(null);
        }}
        initialFile={droppedFile}
        defaultIsTemplate={false}
        onUploaded={loadDocuments}
      />

      {/* ── Generate from Template dialog ── */}
      <Dialog
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        fullWidth
        maxWidth="md"
        PaperProps={{
          sx: {
            backgroundColor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
          },
        }}
      >
        <DialogTitle sx={{ color: "text.primary" }}>
          Generate from Template
          <Typography
            variant="body2"
            sx={{ color: "text.secondary", mt: 0.5 }}
          >
            {selectedTemplate?.name || ""}
          </Typography>
        </DialogTitle>
        <DialogContent
          sx={{ display: "flex", flexDirection: "column", gap: 2 }}
        >
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel sx={{ color: "text.secondary" }}>
                Lease (optional)
              </InputLabel>
              <Select
                value={selectedLeaseId}
                label="Lease (optional)"
                onChange={(event) => {
                  const value = event.target.value;
                  setSelectedLeaseId(value);
                  const lease = value
                    ? leaseById[Number(value)]
                    : null;
                  const leaseTenant =
                    lease?.tenant || lease?.tenant_detail?.id || "";
                  if (leaseTenant)
                    setSelectedTenantId(String(leaseTenant));
                }}
                sx={{ color: "text.primary" }}
              >
                <MenuItem value="">
                  <em>None</em>
                </MenuItem>
                {leases.map((lease) => {
                  const tenantName = lease.tenant_detail
                    ? `${lease.tenant_detail.first_name || ""} ${lease.tenant_detail.last_name || ""}`.trim()
                    : `Tenant #${lease.tenant}`;
                  const unitLabel =
                    lease.unit_detail?.unit_number ||
                    lease.unit ||
                    "-";
                  return (
                    <MenuItem
                      key={lease.id}
                      value={String(lease.id)}
                    >
                      Lease #{lease.id} - {tenantName} - Unit{" "}
                      {unitLabel}
                    </MenuItem>
                  );
                })}
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel sx={{ color: "text.secondary" }}>
                Tenant (optional)
              </InputLabel>
              <Select
                value={selectedTenantId}
                label="Tenant (optional)"
                onChange={(event) =>
                  setSelectedTenantId(event.target.value)
                }
                sx={{ color: "text.primary" }}
              >
                <MenuItem value="">
                  <em>None</em>
                </MenuItem>
                {tenants.map((tenant) => (
                  <MenuItem
                    key={tenant.id}
                    value={String(tenant.id)}
                  >
                    {(tenant.first_name || "") +
                      " " +
                      (tenant.last_name || "")}{" "}
                    ({tenant.email || "No email"})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>

          {customPlaceholderFields.length > 0 ? (
            <Box>
              <Typography
                sx={{
                  color: "text.primary",
                  fontWeight: 600,
                  mb: 1,
                }}
              >
                Custom Fields
              </Typography>
              <Grid container spacing={1.2}>
                {customPlaceholderFields.map((fieldName) => (
                  <Grid item xs={12} md={6} key={fieldName}>
                    <TextField
                      fullWidth
                      size="small"
                      label={fieldName}
                      value={extraFields[fieldName] || ""}
                      onChange={(event) =>
                        setExtraFields((previous) => ({
                          ...previous,
                          [fieldName]: event.target.value,
                        }))
                      }
                    />
                  </Grid>
                ))}
              </Grid>
            </Box>
          ) : null}

          <Divider sx={{ borderColor: "divider" }} />
          <Typography sx={{ color: "text.primary", fontWeight: 600 }}>
            Preview
          </Typography>
          <Box
            sx={{
              maxHeight: 320,
              overflowY: "auto",
              backgroundColor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 1,
              p: 2,
              color: "text.primary",
            }}
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setGenerateOpen(false)}
            sx={{ color: "text.secondary", textTransform: "none" }}
          >
            Cancel
          </Button>
          <Button
            onClick={() => handleGenerate("pdf", false)}
            disabled={generateBusy || !selectedTemplate}
            variant="contained"
            sx={{
              backgroundColor: ACCENT,
              textTransform: "none",
            }}
          >
            Generate PDF
          </Button>
          <Button
            onClick={() => handleGenerate("pdf", true)}
            disabled={generateBusy || !selectedTemplate}
            variant="outlined"
            sx={{
              borderColor: ACCENT,
              color: ACCENT,
              textTransform: "none",
            }}
          >
            Generate &amp; Send to Tenant
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Template editor dialog ── */}
      <Dialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        fullWidth
        maxWidth="lg"
        PaperProps={{
          sx: {
            backgroundColor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
          },
        }}
      >
        <DialogTitle sx={{ color: "text.primary" }}>
          {editingTemplate
            ? "Edit Template"
            : "Create Custom Template"}
        </DialogTitle>
        <DialogContent sx={{ pt: "16px !important" }}>
          <Grid container spacing={2}>
            <Grid item xs={12} md={8}>
              <Stack spacing={2}>
                <TextField
                  label="Template Name"
                  value={editorForm.name}
                  onChange={(event) =>
                    setEditorForm((previous) => ({
                      ...previous,
                      name: event.target.value,
                    }))
                  }
                  fullWidth
                  size="small"
                />
                <FormControl size="small" fullWidth>
                  <InputLabel>Template Type</InputLabel>
                  <Select
                    label="Template Type"
                    value={editorForm.template_type}
                    onChange={(event) =>
                      setEditorForm((previous) => ({
                        ...previous,
                        template_type: event.target.value,
                      }))
                    }
                  >
                    {TEMPLATE_TYPE_OPTIONS.map((option) => (
                      <MenuItem
                        key={option.value}
                        value={option.value}
                      >
                        {option.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  label="HTML Content"
                  value={editorForm.content}
                  onChange={(event) =>
                    setEditorForm((previous) => ({
                      ...previous,
                      content: event.target.value,
                    }))
                  }
                  fullWidth
                  multiline
                  minRows={16}
                  sx={{
                    "& textarea": {
                      fontFamily: "Consolas, monospace",
                      fontSize: 13,
                    },
                  }}
                />
              </Stack>
            </Grid>
            <Grid item xs={12} md={4}>
              <Box
                sx={{
                  p: 2,
                  backgroundColor: "background.paper",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 1,
                }}
              >
                <Typography
                  sx={{
                    color: "text.primary",
                    fontWeight: 700,
                    mb: 1,
                  }}
                >
                  Available Placeholders
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ color: "text.secondary", mb: 1.5 }}
                >
                  Insert placeholders exactly as{" "}
                  <code>{"{{placeholder_name}}"}</code>.
                </Typography>
                <Stack
                  direction="row"
                  spacing={0.8}
                  useFlexGap
                  flexWrap="wrap"
                >
                  {PLACEHOLDER_LIBRARY.map((placeholder) => (
                    <Chip
                      key={placeholder}
                      label={`{{${placeholder}}}`}
                      size="small"
                      onClick={() =>
                        setEditorForm((previous) => ({
                          ...previous,
                          content: `${previous.content}${previous.content.endsWith("\n") ? "" : "\n"}{{${placeholder}}}`,
                        }))
                      }
                      sx={{
                        bgcolor: `${ACCENT}2E`,
                        color: ACCENT,
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </Stack>
              </Box>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setEditorOpen(false)}
            sx={{ color: "text.secondary", textTransform: "none" }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSaveTemplate}
            disabled={editorBusy}
            variant="contained"
            sx={{
              backgroundColor: ACCENT,
              textTransform: "none",
            }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Snackbar ── */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={3500}
        onClose={() =>
          setSnackbar((prev) => ({ ...prev, open: false }))
        }
      >
        <Alert
          severity={snackbar.severity}
          onClose={() =>
            setSnackbar((prev) => ({ ...prev, open: false }))
          }
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default Documents;

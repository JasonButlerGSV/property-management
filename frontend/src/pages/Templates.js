import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DescriptionIcon from "@mui/icons-material/Description";
import EditIcon from "@mui/icons-material/Edit";
import FactCheckIcon from "@mui/icons-material/FactCheck";
import HomeIcon from "@mui/icons-material/Home";
import NotificationImportantIcon from "@mui/icons-material/NotificationImportant";
import PersonAddAltIcon from "@mui/icons-material/PersonAddAlt";
import PetsIcon from "@mui/icons-material/Pets";
import RuleIcon from "@mui/icons-material/Rule";
import SearchIcon from "@mui/icons-material/Search";
import SaveIcon from "@mui/icons-material/Save";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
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
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  createDocumentTemplate,
  deleteDocumentTemplate,
  extractList,
  generateFromTemplate,
  getDocumentTemplates,
  getLeases,
  getProperties,
  getTenants,
  getUnits,
  seedDefaultTemplates,
  updateDocumentTemplate,
} from "../services/api";
import { useUser } from "../services/userContext";
import PageHeader from "../components/PageHeader";

const ACCENT = "#7C5CFC";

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

const typeIcon = {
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

const TEMPLATE_CATEGORY_ORDER = ["Notices", "Agreements", "Checklists", "Letters"];

const TEMPLATE_METADATA = {
  lease_agreement: {
    category: "Agreements",
    description: "Full residential lease agreement with Tennessee-specific legal clauses. Customize terms, add sections, or replace entirely.",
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

function Templates() {
  const navigate = useNavigate();
  const { isOrgAdmin } = useUser();
  const [templates, setTemplates] = useState([]);
  const [leases, setLeases] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [units, setUnits] = useState([]);
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const [generateOpen, setGenerateOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [selectedLeaseId, setSelectedLeaseId] = useState("");
  const [selectedTenantId, setSelectedTenantId] = useState("");
  const [extraFields, setExtraFields] = useState({});
  const [generateBusy, setGenerateBusy] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [editorForm, setEditorForm] = useState({
    name: "",
    template_type: "custom",
    content: "",
  });
  const [editorBusy, setEditorBusy] = useState(false);
  const [templateSearch, setTemplateSearch] = useState("");
  const [activeTab, setActiveTab] = useState(0);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [templateRes, leaseRes, tenantRes, unitRes, propertyRes] = await Promise.all([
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
      setError("");
    } catch {
      setError("Unable to load templates.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSeedDefaults = async () => {
    try {
      await seedDefaultTemplates();
      await loadData();
      setSnackbar({ open: true, severity: "success", message: "Default templates have been seeded." });
    } catch {
      setSnackbar({ open: true, severity: "error", message: "Unable to seed default templates." });
    }
  };

  const unitById = useMemo(() => {
    const map = {};
    units.forEach((unit) => {
      map[unit.id] = unit;
    });
    return map;
  }, [units]);

  const propertyById = useMemo(() => {
    const map = {};
    properties.forEach((property) => {
      map[property.id] = property;
    });
    return map;
  }, [properties]);

  const tenantById = useMemo(() => {
    const map = {};
    tenants.forEach((tenant) => {
      map[tenant.id] = tenant;
    });
    return map;
  }, [tenants]);

  const leaseById = useMemo(() => {
    const map = {};
    leases.forEach((lease) => {
      map[lease.id] = lease;
    });
    return map;
  }, [leases]);

  const selectedLease = selectedLeaseId ? leaseById[Number(selectedLeaseId)] : null;
  const selectedTenant = selectedTenantId ? tenantById[Number(selectedTenantId)] : null;

  const autoContext = useMemo(() => {
    const tenant = selectedTenant || selectedLease?.tenant_detail || null;
    const lease = selectedLease || null;
    const unit = lease?.unit_detail || (lease?.unit ? unitById[lease.unit] : null) || null;
    const property =
      (unit?.property ? propertyById[unit.property] : null) ||
      null;

    const tenantName = tenant
      ? `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim()
      : "";
    const tenantEmail = tenant?.email || "";
    const tenantPhone = tenant?.phone || tenant?.phone_number || "";
    const propertyAddress = property
      ? [property.address_line1, property.address_line2, property.city, property.state, property.zip_code]
          .filter(Boolean)
          .join(", ")
      : "";

    return {
      tenant_name: tenantName,
      tenant_first_name: tenant?.first_name || "",
      tenant_last_name: tenant?.last_name || "",
      tenant_email: tenantEmail,
      tenant_phone: tenantPhone,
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
      current_rent: lease?.monthly_rent ? `$${Number(lease.monthly_rent).toFixed(2)}` : "",
      today_date: todayIso(),
      lease_id: lease?.id ? String(lease.id) : "",
      new_rent: "",
      change_amount: "",
      change_percent: "",
      security_deposit: lease?.security_deposit ? `$${Number(lease.security_deposit).toFixed(2)}` : "",
      amount_due: lease?.monthly_rent ? `$${Number(lease.monthly_rent).toFixed(2)}` : "",
      document_title: selectedTemplate?.name || "",
      body_text: "",
    };
  }, [propertyById, selectedLease, selectedTemplate, selectedTenant, unitById]);

  const mergedContext = useMemo(() => ({ ...autoContext, ...extraFields }), [autoContext, extraFields]);

  const selectedTemplatePlaceholders = useMemo(
    () => parsePlaceholders(selectedTemplate?.content || ""),
    [selectedTemplate]
  );

  const customPlaceholderFields = useMemo(
    () => selectedTemplatePlaceholders.filter((name) => !AUTO_FILLED_PLACEHOLDERS.has(name)),
    [selectedTemplatePlaceholders]
  );

  const previewHtml = useMemo(() => {
    if (!selectedTemplate) return "";
    return renderContent(selectedTemplate.content, mergedContext);
  }, [selectedTemplate, mergedContext]);

  const templateCards = useMemo(
    () =>
      templates.map((template) => {
        const typeValue = template.template_type || "custom";
        const typeLabel =
          TEMPLATE_TYPE_OPTIONS.find((option) => option.value === typeValue)?.label ||
          typeValue;
        const metadata = TEMPLATE_METADATA[typeValue] || {
          category: "Agreements",
          description: "Reusable template for communication and documentation.",
        };
        return {
          template,
          typeLabel,
          category: metadata.category,
          description: metadata.description,
          Icon: typeIcon[typeValue] || DescriptionIcon,
          searchText: `${template.name || ""} ${typeLabel} ${metadata.category} ${metadata.description}`.toLowerCase(),
        };
      }),
    [templates]
  );

  const filteredTemplateCards = useMemo(() => {
    const query = templateSearch.trim().toLowerCase();
    if (!query) return templateCards;
    return templateCards.filter((item) => item.searchText.includes(query));
  }, [templateCards, templateSearch]);

  const groupedTemplateCards = useMemo(
    () =>
      TEMPLATE_CATEGORY_ORDER
        .map((category) => ({
          category,
          items: filteredTemplateCards.filter((item) => item.category === category),
        }))
        .filter((section) => section.items.length > 0),
    [filteredTemplateCards]
  );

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
          message: "Document generated. Continue in Messages to send notice.",
        });
      } else {
        setSnackbar({ open: true, severity: "success", message: "Document generated." });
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
      await loadData();
      setSnackbar({
        open: true,
        severity: "success",
        message: editingTemplate ? "Template updated." : "Template created.",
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
      await loadData();
      setSnackbar({ open: true, severity: "success", message: "Template deleted." });
    } catch {
      setSnackbar({ open: true, severity: "error", message: "Unable to delete template." });
    }
  };

  return (
    <Box sx={{ minHeight: "100vh", backgroundColor: "background.default", color: "text.primary", p: { xs: 2, md: 3 } }}>
      <PageHeader
        title="Templates"
        subtitle="Generate standardized notices, checklists, and addendums."
        actions={(
          <>
            <Button variant="contained" startIcon={<SaveIcon />} onClick={openCreateEditor} sx={{ backgroundColor: ACCENT, textTransform: "none" }}>
              Create Custom Template
            </Button>
            {isOrgAdmin ? (
              <Button
                variant="outlined"
                onClick={handleSeedDefaults}
                sx={{ borderColor: ACCENT, color: ACCENT, textTransform: "none" }}
              >
                Seed Default Templates
              </Button>
            ) : null}
          </>
        )}
      />

      <Paper sx={{ mb: 2, bgcolor: "background.paper", border: "1px solid", borderColor: "divider" }}>
        <Tabs value={activeTab} onChange={(_, value) => setActiveTab(value)}>
          <Tab label="Template Library" />
          <Tab label="Template Marketplace" />
        </Tabs>
      </Paper>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {activeTab === 1 ? (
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
          <Typography sx={{ color: "text.primary", fontWeight: 700, mb: 0.8 }}>Template Marketplace</Typography>
          <Typography sx={{ color: "text.secondary" }}>Coming Soon</Typography>
        </Paper>
      ) : (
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
            <Typography sx={{ color: "text.secondary" }}>Loading templates...</Typography>
          ) : groupedTemplateCards.length === 0 ? (
            <Paper sx={{ p: 3, bgcolor: "background.paper", border: "1px solid", borderColor: "divider" }}>
              <Typography sx={{ color: "text.secondary" }}>
                No templates match your search.
              </Typography>
            </Paper>
          ) : (
            <Box sx={{ display: "grid", gap: 2.2 }}>
              {groupedTemplateCards.map((section) => (
                <Box key={section.category}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1.2, mb: 1.2 }}>
                    <Typography sx={{ color: "text.secondary", fontSize: 13, fontWeight: 700 }}>
                      {section.category}
                    </Typography>
                    <Divider sx={{ flex: 1, borderColor: "divider" }} />
                  </Box>
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                      gap: 2,
                    }}
                  >
                    {section.items.map(({ template, typeLabel, description, Icon }) => (
                      <Card
                        key={template.id}
                        sx={{
                          height: 248,
                          backgroundColor: "background.paper",
                          border: "1px solid",
                          borderColor: "divider",
                        }}
                      >
                        <CardContent sx={{ p: 2, display: "flex", flexDirection: "column", height: "100%" }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                            <Box
                              sx={{
                                width: 32,
                                height: 32,
                                borderRadius: 1,
                                backgroundColor: "rgba(124,92,252,0.18)",
                                display: "grid",
                                placeItems: "center",
                                color: ACCENT,
                                flexShrink: 0,
                              }}
                            >
                              <Icon sx={{ fontSize: 17 }} />
                            </Box>
                            <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} sx={{ flex: 1, minWidth: 0 }}>
                              <Box>
                                <Typography
                                  noWrap
                                  sx={{ fontWeight: 700, color: "text.primary", lineHeight: 1.2, maxWidth: "100%" }}
                                >
                                  {template.name}
                                </Typography>
                                <Chip
                                  size="small"
                                  label={typeLabel}
                                  sx={{
                                    mt: 0.4,
                                    bgcolor: (theme) =>
                                      theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                                    color: "text.secondary",
                                    fontSize: 10,
                                    height: 18,
                                    border: "1px solid",
                                    borderColor: "divider",
                                  }}
                                />
                              </Box>
                              {template.is_default ? (
                                <Chip label="Default" size="small" sx={{ bgcolor: "rgba(124,92,252,0.22)", color: "#ded5ff", height: 18, fontSize: 10 }} />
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
                          <Box sx={{ mt: "auto", pt: 1.2, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <Button
                              size="small"
                              variant="contained"
                              onClick={() => handleOpenGenerate(template)}
                              sx={{ backgroundColor: ACCENT, textTransform: "none", minHeight: 30, py: 0.4, px: 1.4 }}
                            >
                              Generate
                            </Button>
                            <Stack direction="row" spacing={0.5}>
                              <Tooltip title="Edit template">
                                <IconButton size="small" onClick={() => openEditEditor(template)} sx={{ color: "text.secondary" }}>
                                  <EditIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              {!template.is_default ? (
                                <Tooltip title="Delete template">
                                  <IconButton size="small" onClick={() => handleDeleteTemplate(template)} sx={{ color: "rgba(248,113,113,0.9)" }}>
                                    <DeleteOutlineIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              ) : null}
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
      )}

      <Dialog open={generateOpen} onClose={() => setGenerateOpen(false)} fullWidth maxWidth="md" PaperProps={{ sx: { backgroundColor: "background.paper", border: "1px solid", borderColor: "divider" } }}>
        <DialogTitle sx={{ color: "text.primary" }}>
          Generate from Template
          <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
            {selectedTemplate?.name || ""}
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel sx={{ color: "text.secondary" }}>Lease (optional)</InputLabel>
              <Select
                value={selectedLeaseId}
                label="Lease (optional)"
                onChange={(event) => {
                  const value = event.target.value;
                  setSelectedLeaseId(value);
                  const lease = value ? leaseById[Number(value)] : null;
                  const leaseTenant = lease?.tenant || lease?.tenant_detail?.id || "";
                  if (leaseTenant) setSelectedTenantId(String(leaseTenant));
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
                  const unitLabel = lease.unit_detail?.unit_number || lease.unit || "-";
                  return (
                    <MenuItem key={lease.id} value={String(lease.id)}>
                      Lease #{lease.id} - {tenantName} - Unit {unitLabel}
                    </MenuItem>
                  );
                })}
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel sx={{ color: "text.secondary" }}>Tenant (optional)</InputLabel>
              <Select
                value={selectedTenantId}
                label="Tenant (optional)"
                onChange={(event) => setSelectedTenantId(event.target.value)}
                sx={{ color: "text.primary" }}
              >
                <MenuItem value="">
                  <em>None</em>
                </MenuItem>
                {tenants.map((tenant) => (
                  <MenuItem key={tenant.id} value={String(tenant.id)}>
                    {(tenant.first_name || "") + " " + (tenant.last_name || "")} ({tenant.email || "No email"})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>

          {customPlaceholderFields.length > 0 ? (
            <Box>
              <Typography sx={{ color: "text.primary", fontWeight: 600, mb: 1 }}>Custom Fields</Typography>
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
          <Typography sx={{ color: "text.primary", fontWeight: 600 }}>Preview</Typography>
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
          <Button onClick={() => setGenerateOpen(false)} sx={{ color: "text.secondary", textTransform: "none" }}>
            Cancel
          </Button>
          <Button
            onClick={() => handleGenerate("pdf", false)}
            disabled={generateBusy || !selectedTemplate}
            variant="contained"
            sx={{ backgroundColor: ACCENT, textTransform: "none" }}
          >
            Generate PDF
          </Button>
          <Button
            onClick={() => handleGenerate("pdf", true)}
            disabled={generateBusy || !selectedTemplate}
            variant="outlined"
            sx={{ borderColor: ACCENT, color: ACCENT, textTransform: "none" }}
          >
            Generate &amp; Send to Tenant
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={editorOpen} onClose={() => setEditorOpen(false)} fullWidth maxWidth="lg" PaperProps={{ sx: { backgroundColor: "background.paper", border: "1px solid", borderColor: "divider" } }}>
        <DialogTitle sx={{ color: "text.primary" }}>
          {editingTemplate ? "Edit Template" : "Create Custom Template"}
        </DialogTitle>
        <DialogContent sx={{ pt: "16px !important" }}>
          <Grid container spacing={2}>
            <Grid item xs={12} md={8}>
              <Stack spacing={2}>
                <TextField
                  label="Template Name"
                  value={editorForm.name}
                  onChange={(event) =>
                    setEditorForm((previous) => ({ ...previous, name: event.target.value }))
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
                      setEditorForm((previous) => ({ ...previous, template_type: event.target.value }))
                    }
                  >
                    {TEMPLATE_TYPE_OPTIONS.map((option) => (
                      <MenuItem key={option.value} value={option.value}>
                        {option.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  label="HTML Content"
                  value={editorForm.content}
                  onChange={(event) =>
                    setEditorForm((previous) => ({ ...previous, content: event.target.value }))
                  }
                  fullWidth
                  multiline
                  minRows={16}
                  sx={{ "& textarea": { fontFamily: "Consolas, monospace", fontSize: 13 } }}
                />
              </Stack>
            </Grid>
            <Grid item xs={12} md={4}>
              <Box sx={{ p: 2, backgroundColor: "background.paper", border: "1px solid", borderColor: "divider", borderRadius: 1 }}>
                <Typography sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>
                  Available Placeholders
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
                  Insert placeholders exactly as <code>{"{{placeholder_name}}"}</code>.
                </Typography>
                <Stack direction="row" spacing={0.8} useFlexGap flexWrap="wrap">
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
                        bgcolor: "rgba(124,92,252,0.18)",
                        color: "#d8ccff",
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
          <Button onClick={() => setEditorOpen(false)} sx={{ color: "text.secondary", textTransform: "none" }}>
            Cancel
          </Button>
          <Button onClick={handleSaveTemplate} disabled={editorBusy} variant="contained" sx={{ backgroundColor: ACCENT, textTransform: "none" }}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3500}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
      >
        <Alert severity={snackbar.severity} onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default Templates;

import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Typography,
  Button,
  Checkbox,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  InputAdornment,
  Snackbar,
  Alert,
  Chip,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { Add, Edit, Delete, Search, People, Chat, Description } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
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
} from '../services/api';
import BulkActionBar from '../components/BulkActionBar';
import KPIDashboard from '../components/KPIDashboard';
import PageHeader from '../components/PageHeader';

const emailTemplateOptions = [
  {
    value: 'rent_reminder',
    label: 'Rent Reminder',
    subject: 'Rent Reminder',
    message: 'Dear tenant,\n\nThis is a reminder that your rent payment is due soon. Please submit payment on time to avoid late fees.\n\nThank you.',
  },
  {
    value: 'building_notice',
    label: 'Building Notice',
    subject: 'Building Notice',
    message: 'Dear tenant,\n\nPlease review this important building update. Contact management if you have any questions.\n\nThank you.',
  },
  {
    value: 'lease_update',
    label: 'Lease Update',
    subject: 'Lease Update',
    message: 'Dear tenant,\n\nThis is an update regarding your lease. Please reply if you need additional details.\n\nThank you.',
  },
  {
    value: 'custom',
    label: 'Custom',
    subject: '',
    message: '',
  },
];

const NOTICE_TEMPLATE_TYPES = [
  'notice_to_vacate',
  'rent_increase_notice',
  'late_rent_notice',
  'lease_violation_notice',
  'maintenance_entry_notice',
  'security_deposit_return',
];

const AUTO_FILLED_PLACEHOLDERS = new Set([
  'tenant_name',
  'tenant_first_name',
  'tenant_last_name',
  'tenant_email',
  'tenant_phone',
  'property_name',
  'property_address',
  'unit_number',
  'organization_name',
  'landlord_name',
  'landlord_email',
  'landlord_phone',
  'date',
  'lease_start_date',
  'lease_end_date',
  'current_rent',
  'security_deposit',
  'amount_due',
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

export default function TenantList() {
  const theme = useTheme();
  const isDialogMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openDialog, setOpenDialog] = useState(false);
  const [editTenant, setEditTenant] = useState(null);
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', phone: '' });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [searchTerm, setSearchTerm] = useState('');
  const [tenantQuickFilter, setTenantQuickFilter] = useState('all');
  const [leases, setLeases] = useState([]);
  const [units, setUnits] = useState([]);
  const [properties, setProperties] = useState([]);
  const [selectedTenantIds, setSelectedTenantIds] = useState([]);
  const [bulkEmailDialogOpen, setBulkEmailDialogOpen] = useState(false);
  const [bulkEmailTarget, setBulkEmailTarget] = useState({ tenant_ids: [], filter: '' });
  const [bulkEmailForm, setBulkEmailForm] = useState({
    template: 'custom',
    subject: '',
    message: '',
  });
  const [sendingBulkEmail, setSendingBulkEmail] = useState(false);
  const [documentTemplates, setDocumentTemplates] = useState([]);
  const [sendNoticeOpen, setSendNoticeOpen] = useState(false);
  const [sendNoticeTenant, setSendNoticeTenant] = useState(null);
  const [selectedNoticeTemplateId, setSelectedNoticeTemplateId] = useState('');
  const [noticeExtraFields, setNoticeExtraFields] = useState({});
  const [sendingNotice, setSendingNotice] = useState(false);
  const navigate = useNavigate();

  const fetchTenants = async () => {
    try {
      const res = await getTenants();
      setTenants(extractList(res.data));
    } catch (err) {
      console.error('TENANT FETCH ERROR:', err);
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

  const openBulkEmailDialog = ({ tenantIds = [], filter = '' } = {}) => {
    setBulkEmailTarget({
      tenant_ids: tenantIds,
      filter,
    });
    setBulkEmailForm({ template: 'custom', subject: '', message: '' });
    setBulkEmailDialogOpen(true);
  };

  const closeBulkEmailDialog = () => {
    setBulkEmailDialogOpen(false);
    setBulkEmailTarget({ tenant_ids: [], filter: '' });
    setBulkEmailForm({ template: 'custom', subject: '', message: '' });
  };

  const handleSave = async () => {
    try {
      if (editTenant) {
        await updateTenant(editTenant.id, form);
        setSnackbar({ open: true, message: 'Tenant updated', severity: 'success' });
      } else {
        await createTenant(form);
        setSnackbar({ open: true, message: 'Tenant added', severity: 'success' });
      }
      setOpenDialog(false);
      setEditTenant(null);
      setForm({ first_name: '', last_name: '', email: '', phone: '' });
      fetchTenants();
    } catch (err) {
      setSnackbar({ open: true, message: 'Error saving tenant', severity: 'error' });
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this tenant?')) {
      return;
    }
    try {
      await deleteTenant(id);
      setSnackbar({ open: true, message: 'Tenant deleted', severity: 'success' });
      fetchTenants();
    } catch (err) {
      setSnackbar({ open: true, message: 'Error deleting tenant', severity: 'error' });
    }
  };

  const openEdit = (tenant) => {
    setEditTenant(tenant);
    setForm({
      first_name: tenant.first_name || getTenantFirstName(tenant),
      last_name: tenant.last_name || getTenantLastName(tenant),
      email: tenant.email || '',
      phone: tenant.phone || tenant.phone_number || '',
    });
    setOpenDialog(true);
  };

  const openAdd = () => {
    setEditTenant(null);
    setForm({ first_name: '', last_name: '', email: '', phone: '' });
    setOpenDialog(true);
  };

  const handleOpenMessage = (tenant) => {
    navigate('/messages', { state: { composeTo: tenant } });
  };

  const noticeTemplates = documentTemplates.filter((template) =>
    NOTICE_TEMPLATE_TYPES.includes(template.template_type)
  );

  const selectedNoticeTemplate = noticeTemplates.find(
    (template) => String(template.id) === String(selectedNoticeTemplateId)
  );

  const customNoticeFields = parsePlaceholders(selectedNoticeTemplate?.content || '').filter(
    (fieldName) => !AUTO_FILLED_PLACEHOLDERS.has(fieldName)
  );

  const openSendNoticeDialog = (tenant) => {
    setSendNoticeTenant(tenant);
    const firstTemplateId = noticeTemplates[0]?.id || '';
    setSelectedNoticeTemplateId(firstTemplateId ? String(firstTemplateId) : '');
    setNoticeExtraFields({});
    setSendNoticeOpen(true);
  };

  const closeSendNoticeDialog = () => {
    setSendNoticeOpen(false);
    setSendNoticeTenant(null);
    setSelectedNoticeTemplateId('');
    setNoticeExtraFields({});
  };

  const handleSendNotice = async () => {
    if (!sendNoticeTenant || !selectedNoticeTemplateId) {
      setSnackbar({ open: true, message: 'Select a template first.', severity: 'error' });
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
        output_format: 'pdf',
      });
      const downloadUrl = response?.data?.download_url;
      if (downloadUrl) {
        window.open(downloadUrl, '_blank', 'noopener,noreferrer');
      }
      setSnackbar({ open: true, message: 'Notice generated.', severity: 'success' });
      closeSendNoticeDialog();
    } catch (err) {
      setSnackbar({ open: true, message: 'Unable to generate notice.', severity: 'error' });
    } finally {
      setSendingNotice(false);
    }
  };

  const getInitials = (first, last) => `${(first || '')[0] || ''}${(last || '')[0] || ''}`.toUpperCase();

  const getTenantFirstName = (tenant) =>
    tenant.first_name || (tenant.name ? tenant.name.split(' ').slice(0, 1)[0] : '');

  const getTenantLastName = (tenant) =>
    tenant.last_name || (tenant.name ? tenant.name.split(' ').slice(1).join(' ') : '');

  const getTenantFullName = (tenant) =>
    tenant.name || `${getTenantFirstName(tenant)} ${getTenantLastName(tenant)}`.trim();

  const getTenantPhone = (tenant) => tenant.phone || tenant.phone_number || '';

  const getTenantCreatedAt = (tenant) => tenant.created_at || tenant.date_joined || '';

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
        String(lease.tenant || lease.tenant_id || lease.tenant_detail?.id || '') === String(tenantId) &&
        (lease.status === 'active' || lease.is_active)
    ) ||
    leases.find(
      (lease) => String(lease.tenant || lease.tenant_id || lease.tenant_detail?.id || '') === String(tenantId)
    );

  const getLeaseUnitNumber = (lease) => {
    const directUnit = lease?.unit_detail?.unit_number || lease?.unit_number || lease?.unit?.unit_number;
    if (directUnit) return String(directUnit);
    const mappedUnit = lease?.unit ? unitById[String(lease.unit)] : null;
    return mappedUnit?.unit_number ? String(mappedUnit.unit_number) : '';
  };

  const getLeasePropertyName = (lease) => {
    if (!lease) return '';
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
      ''
    );
  };

  const getLeasePropertyUnitLabel = (lease) => {
    const propertyName = getLeasePropertyName(lease);
    const unitNumber = getLeaseUnitNumber(lease);
    if (propertyName && unitNumber) return `${propertyName} · Unit ${unitNumber}`;
    if (propertyName) return propertyName;
    if (unitNumber) return `Unit ${unitNumber}`;
    return '';
  };

  const getAvatarColor = (name) => {
    const colors = ['#7C5CFC', '#3b82f6', '#059669', '#d97706', '#dc2626', '#8b5cf6', '#06b6d4', '#ec4899'];
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    return colors[Math.abs(hash) % colors.length];
  };

  const filteredTenants = tenants.filter((t) => {
    if (tenantQuickFilter === 'added_this_month') {
      const tenantDate = getTenantCreatedAt(t);
      if (!tenantDate) return false;
      const created = new Date(tenantDate);
      if (Number.isNaN(created.getTime())) return false;
      const now = new Date();
      if (created.getMonth() !== now.getMonth() || created.getFullYear() !== now.getFullYear()) {
        return false;
      }
    }

    if (!searchTerm) return true;
    const s = searchTerm.toLowerCase();
    const fullName = `${getTenantFullName(t)} ${t.email || ''} ${getTenantPhone(t)}`.toLowerCase();
    return (
      fullName.includes(s) ||
      ((t.email || '').toLowerCase().includes(s)) ||
      ((getTenantPhone(t) || '').toLowerCase().includes(s))
    );
  });

  const filteredTenantIds = filteredTenants.map((tenant) => tenant.id);
  const allFilteredSelected =
    filteredTenantIds.length > 0 &&
    filteredTenantIds.every((tenantId) => selectedTenantIds.includes(tenantId));

  const activeTenantIds = Array.from(
    new Set(
      leases
        .filter((lease) => lease.is_active || lease.status === 'active')
        .map((lease) => lease.tenant)
        .filter(Boolean)
    )
  );

  const toggleSelectAllFiltered = (checked) => {
    if (checked) {
      setSelectedTenantIds((previous) => Array.from(new Set([...previous, ...filteredTenantIds])));
      return;
    }
    setSelectedTenantIds((previous) =>
      previous.filter((tenantId) => !filteredTenantIds.includes(tenantId))
    );
  };

  const toggleSelectTenant = (tenantId, checked) => {
    setSelectedTenantIds((previous) => {
      if (checked) {
        return Array.from(new Set([...previous, tenantId]));
      }
      return previous.filter((id) => id !== tenantId);
    });
  };

  const selectedTenantCount = selectedTenantIds.length;
  const selectedTenantEmailCount = tenants.filter(
    (tenant) => selectedTenantIds.includes(tenant.id) && (tenant.email || '').trim()
  ).length;

  const resolvePreviewCount = () => {
    if (bulkEmailTarget.tenant_ids?.length) {
      return tenants.filter(
        (tenant) =>
          bulkEmailTarget.tenant_ids.includes(tenant.id) &&
          (tenant.email || '').trim()
      ).length;
    }
    if (bulkEmailTarget.filter === 'all_active') {
      return tenants.filter(
        (tenant) => activeTenantIds.includes(tenant.id) && (tenant.email || '').trim()
      ).length;
    }
    return null;
  };

  const handleTemplateChange = (templateValue) => {
    const selectedTemplate = emailTemplateOptions.find((option) => option.value === templateValue);
    if (!selectedTemplate) {
      setBulkEmailForm((previous) => ({ ...previous, template: templateValue }));
      return;
    }
    if (templateValue === 'custom') {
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
        message: 'Subject and message are required.',
        severity: 'error',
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
        severity: 'success',
      });
      if (bulkEmailTarget.tenant_ids?.length) {
        setSelectedTenantIds([]);
      }
      closeBulkEmailDialog();
    } catch (error) {
      setSnackbar({
        open: true,
        message: 'Failed to send bulk email.',
        severity: 'error',
      });
    } finally {
      setSendingBulkEmail(false);
    }
  };

  const now = new Date();
  const totalTenants = tenants.length;
  const withEmail = tenants.filter((t) => (t.email || '').trim() !== '').length;
  const withPhone = tenants.filter((t) => (getTenantPhone(t) || '').trim() !== '').length;
  const addedThisMonth = tenants.filter((t) => {
    const tenantDate = getTenantCreatedAt(t);
    if (!tenantDate) return false;
    const created = new Date(tenantDate);
    if (Number.isNaN(created.getTime())) return false;
    return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear();
  }).length;
  const hasCreatedAtField = tenants.some((t) => Boolean(t.created_at));
  const stats = [
    { key: 'total', label: 'Total Tenants', value: totalTenants, icon: <People sx={{ fontSize: 18, color: 'text.secondary' }} /> },
    { label: 'With Email', value: withEmail, icon: <Chat sx={{ fontSize: 18, color: 'text.secondary' }} /> },
    { label: 'With Phone', value: withPhone, icon: <Description sx={{ fontSize: 18, color: 'text.secondary' }} /> },
    {
      key: 'added_this_month',
      label: 'Added This Month',
      value: hasCreatedAtField ? addedThisMonth : 0,
      icon: <Add sx={{ fontSize: 18, color: 'text.secondary' }} />,
    },
  ];
  const handleTenantKPIClick = (key) => {
    if (key === 'total') {
      setSearchTerm('');
      setTenantQuickFilter('all');
      return;
    }
    if (key === 'added_this_month') {
      setTenantQuickFilter('added_this_month');
    }
  };
  const previewRecipientCount = resolvePreviewCount();

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <PageHeader
        title="Tenants"
        subtitle="Manage tenant profiles and contacts."
        actions={(
          <>
            <Button
              size="small"
              variant="outlined"
              onClick={() => openBulkEmailDialog({ filter: 'all_active' })}
              sx={{ textTransform: 'none', borderColor: 'rgba(124,92,252,0.35)', color: '#d6ccff' }}
            >
              Email All Active Tenants
            </Button>
            <Button
              size="small"
              variant="outlined"
              onClick={() => openBulkEmailDialog({ filter: 'overdue' })}
              sx={{ textTransform: 'none', borderColor: 'rgba(124,92,252,0.35)', color: '#d6ccff' }}
            >
              Email Overdue Tenants
            </Button>
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={openAdd}
              sx={{
                width: { xs: '100%', sm: 'auto' },
                backgroundColor: '#7C5CFC',
                textTransform: 'none',
                '&:hover': { backgroundColor: '#6B4FD8' },
              }}
            >
              Add Tenant
            </Button>
          </>
        )}
      />

      <BulkActionBar
        selectedCount={selectedTenantCount}
        actions={[
          {
            label: 'Email Selected',
            onClick: () => openBulkEmailDialog({ tenantIds: selectedTenantIds }),
            disabled: selectedTenantEmailCount === 0,
          },
          {
            label: 'Clear Selection',
            onClick: () => setSelectedTenantIds([]),
            variant: 'outlined',
          },
        ]}
      />

      <KPIDashboard items={stats.map((stat) => ({ ...stat, onClick: stat.key ? () => handleTenantKPIClick(stat.key) : null }))} />

      <TextField
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        placeholder="Search by name, email, or phone..."
        size="small"
        sx={{ maxWidth: { xs: "100%", sm: 400 }, mb: 2 }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <Search sx={{ color: 'rgba(255,255,255,0.5)' }} />
            </InputAdornment>
          ),
        }}
      />

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress sx={{ color: '#7C5CFC' }} />
        </Box>
      ) : filteredTenants.length === 0 ? (
        <Box sx={{ textAlign: 'center', py: 8 }}>
          <People sx={{ fontSize: 64, color: 'rgba(255,255,255,0.1)', mb: 2 }} />
          <Typography variant="h6" sx={{ color: 'rgba(255,255,255,0.3)' }}>
            {searchTerm ? 'No tenants match your search' : 'No tenants yet'}
          </Typography>
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.2)', mt: 1 }}>
            {searchTerm ? 'Try a different search term' : 'Add your first tenant to get started'}
          </Typography>
        </Box>
      ) : (
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
                <TableCell padding="checkbox">
                  <Checkbox
                    checked={allFilteredSelected}
                    indeterminate={
                      !allFilteredSelected &&
                      selectedTenantIds.some((tenantId) => filteredTenantIds.includes(tenantId))
                    }
                    onChange={(event) => toggleSelectAllFiltered(event.target.checked)}
                    sx={{ color: 'rgba(255,255,255,0.7)' }}
                  />
                </TableCell>
                <TableCell
                  sx={{
                    color: 'rgba(255,255,255,0.5)',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    fontSize: '0.75rem',
                    letterSpacing: '0.05em',
                  }}
                >
                  Name
                </TableCell>
                <TableCell
                  sx={{
                    display: { xs: 'none', md: 'table-cell' },
                    color: 'rgba(255,255,255,0.5)',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    fontSize: '0.75rem',
                    letterSpacing: '0.05em',
                  }}
                >
                  Property · Unit
                </TableCell>
                <TableCell
                  sx={{
                    display: { xs: "none", md: "table-cell" },
                    color: 'rgba(255,255,255,0.5)',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    fontSize: '0.75rem',
                    letterSpacing: '0.05em',
                  }}
                >
                  Phone
                </TableCell>
                <TableCell
                  align="right"
                  sx={{
                    color: 'rgba(255,255,255,0.5)',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    fontSize: '0.75rem',
                    letterSpacing: '0.05em',
                  }}
                >
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredTenants.map((tenant) => {
                const lease = getTenantLease(tenant.id);
                return (
                  <TableRow
                    key={tenant.id}
                    sx={{
                      '&:hover': { backgroundColor: 'rgba(255,255,255,0.02)' },
                      borderBottom: '1px solid rgba(255,255,255,0.04)',
                    }}
                  >
                    <TableCell padding="checkbox" onClick={(event) => event.stopPropagation()}>
                      <Checkbox
                        checked={selectedTenantIds.includes(tenant.id)}
                        onChange={(event) => toggleSelectTenant(tenant.id, event.target.checked)}
                        sx={{ color: 'rgba(255,255,255,0.7)' }}
                      />
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: '50%',
                            backgroundColor: getAvatarColor(getTenantFullName(tenant)),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#fff',
                            flexShrink: 0,
                          }}
                        >
                          {getInitials(getTenantFirstName(tenant), getTenantLastName(tenant))}
                        </Box>
                        <Box>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography variant="body2" sx={{ color: '#fff', fontWeight: 600 }}>
                              {getTenantFullName(tenant)}
                            </Typography>
                            {tenant.auto_pay_enabled ? (
                              <Chip
                                size="small"
                                label="Auto-Pay"
                                color="success"
                                sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700 }}
                              />
                            ) : null}
                          </Box>
                          <Typography
                            variant="caption"
                            sx={{ color: 'rgba(255,255,255,0.4)', display: { xs: 'none', md: 'block' } }}
                          >
                            {tenant.email}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>
                      {lease ? (
                        <Box>
                          <Typography variant="body2" sx={{ color: '#fff' }}>
                            {getLeasePropertyUnitLabel(lease) || '-'}
                          </Typography>
                        </Box>
                      ) : (
                        <Typography
                          variant="body2"
                          sx={{ color: 'rgba(255,255,255,0.25)', fontStyle: 'italic' }}
                        >
                          No active lease
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ color: 'rgba(255,255,255,0.6)', display: { xs: "none", md: "table-cell" } }}>
                      {getTenantPhone(tenant)}
                    </TableCell>
                    <TableCell align="right">
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                          gap: 0.25,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMessage(tenant);
                          }}
                          sx={{ color: 'rgba(255,255,255,0.5)', '&:hover': { color: '#7C5CFC' } }}
                        >
                          <Chat fontSize="small" />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            openSendNoticeDialog(tenant);
                          }}
                          sx={{ color: 'rgba(255,255,255,0.5)', '&:hover': { color: '#7C5CFC' } }}
                        >
                          <Description fontSize="small" />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={() => openEdit(tenant)}
                          sx={{ color: 'rgba(255,255,255,0.5)' }}
                        >
                          <Edit fontSize="small" />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={() => handleDelete(tenant.id)}
                          sx={{ color: 'rgba(255,255,255,0.5)' }}
                        >
                          <Delete fontSize="small" />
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
            backgroundColor: '#0d0d14',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '16px',
          },
        }}
      >
        <DialogTitle sx={{ color: '#fff' }}>
          Send Notice
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.55)', mt: 0.5 }}>
            {sendNoticeTenant ? `Tenant: ${getTenantFullName(sendNoticeTenant)}` : ''}
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '16px !important' }}>
          <FormControl size="small" fullWidth>
            <InputLabel>Notice Template</InputLabel>
            <Select
              value={selectedNoticeTemplateId}
              label="Notice Template"
              onChange={(event) => {
                setSelectedNoticeTemplateId(event.target.value);
                setNoticeExtraFields({});
              }}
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
              value={noticeExtraFields[fieldName] || ''}
              onChange={(event) =>
                setNoticeExtraFields((previous) => ({
                  ...previous,
                  [fieldName]: event.target.value,
                }))
              }
              fullWidth
            />
          ))}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeSendNoticeDialog} sx={{ color: 'rgba(255,255,255,0.5)', textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            onClick={handleSendNotice}
            variant="contained"
            disabled={sendingNotice || !selectedNoticeTemplateId}
            sx={{
              backgroundColor: '#7C5CFC',
              textTransform: 'none',
              '&:hover': { backgroundColor: '#6B4FD8' },
            }}
          >
            {sendingNotice ? 'Generating...' : 'Generate Notice PDF'}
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
            backgroundColor: '#0d0d14',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '16px',
          },
        }}
      >
        <DialogTitle sx={{ color: '#fff' }}>Email Tenants</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '16px !important' }}>
          <FormControl size="small">
            <InputLabel>Quick Template</InputLabel>
            <Select
              value={bulkEmailForm.template}
              label="Quick Template"
              onChange={(event) => handleTemplateChange(event.target.value)}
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
          />
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.65)' }}>
            {previewRecipientCount !== null
              ? `This will be sent to ${previewRecipientCount} tenants.`
              : bulkEmailTarget.filter === 'overdue'
                ? 'This will be sent to tenants in the overdue group.'
                : 'This will be sent to tenants matching the selected filter.'}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeBulkEmailDialog} sx={{ color: 'rgba(255,255,255,0.5)', textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            onClick={handleSendBulkEmail}
            variant="contained"
            disabled={sendingBulkEmail}
            sx={{
              backgroundColor: '#7C5CFC',
              textTransform: 'none',
              '&:hover': { backgroundColor: '#6B4FD8' },
            }}
          >
            {sendingBulkEmail ? 'Sending...' : 'Send'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        fullScreen={isDialogMobile}
        open={openDialog}
        onClose={() => setOpenDialog(false)}
        PaperProps={{
          sx: {
            backgroundColor: '#0d0d14',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '16px',
            p: 1,
          },
        }}
      >
        <DialogTitle sx={{ color: '#fff' }}>{editTenant ? 'Edit Tenant' : 'Add Tenant'}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '16px !important' }}>
          <TextField
            label="First Name"
            value={form.first_name}
            onChange={(e) => setForm({ ...form, first_name: e.target.value })}
            fullWidth
            size="small"
          />
          <TextField
            label="Last Name"
            value={form.last_name}
            onChange={(e) => setForm({ ...form, last_name: e.target.value })}
            fullWidth
            size="small"
          />
          <TextField
            label="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            fullWidth
            size="small"
          />
          <TextField
            label="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            fullWidth
            size="small"
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpenDialog(false)} sx={{ color: 'rgba(255,255,255,0.5)', textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            sx={{
              backgroundColor: '#7C5CFC',
              textTransform: 'none',
              '&:hover': { backgroundColor: '#6B4FD8' },
            }}
          >
            {editTenant ? 'Update' : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
      >
        <Alert
          severity={snackbar.severity}
          onClose={() => setSnackbar({ ...snackbar, open: false })}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}



import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Drawer,
  Grid,
  IconButton,
  Link,
  List,
  ListItem,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import MoreVertRoundedIcon from "@mui/icons-material/MoreVertRounded";
import PeopleAltRoundedIcon from "@mui/icons-material/PeopleAltRounded";
import TimelineRoundedIcon from "@mui/icons-material/TimelineRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import { getOrgMembers as getOrganizationMembers, getTechnicians, getVendors } from "../../services/api";

const parseList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const readText = (value) => {
  const text = String(value || "").trim();
  return text;
};

const readNumber = (value, fallback = 0) => {
  const normalized = readText(value).replace(/[^0-9.-]/g, "");
  if (!normalized) return fallback;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const readId = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if (value.id !== undefined && value.id !== null) return value.id;
    if (value.user_id !== undefined && value.user_id !== null) return value.user_id;
    if (value.user?.id !== undefined && value.user?.id !== null) return value.user.id;
    return "";
  }
  return value;
};

const readList = (value) => {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.results)) return value.results;
  return [];
};

const formatPersonName = (person, fallback) => {
  const first = readText(person?.first_name);
  const last = readText(person?.last_name);
  const full = `${first} ${last}`.trim();
  return full || readText(person?.username) || readText(person?.name) || fallback;
};

const internalProfileRole = (member) => {
  return (
    readText(member?.profile?.role) ||
    readText(member?.role) ||
    readText(member?.user?.profile?.role) ||
    "Technician"
  );
};

const readTextLower = (value) => readText(value).toLowerCase();

const normalizePhone = (item) => {
  return (
    readText(item?.phone) ||
    readText(item?.phone_number) ||
    readText(item?.phoneNumber) ||
    readText(item?.user?.phone) ||
    readText(item?.contact_phone) ||
    "—"
  );
};

const normalizeEmail = (item) => {
  return (
    readText(item?.email) ||
    readText(item?.user?.email) ||
    readText(item?.contact_email) ||
    "—"
  );
};

const normalizePhoneHref = (phone) => {
  const cleaned = readText(phone).replace(/[^0-9+]/g, "");
  return cleaned || null;
};

const isMissingValue = (value) => {
  return readText(value) === "" || readText(value) === "—";
};

const formatSpecialty = (value) => {
  const raw = readText(value);
  if (!raw) return "General";

  return raw
    .toLowerCase()
    .split(/[\s/_-]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
};

const normalizeStatus = (value) => {
  const raw = readTextLower(value);

  if (raw.includes("on job") || raw.includes("busy") || raw.includes("working")) {
    return { label: "On Job", dotColor: "info.main" };
  }
  if (raw.includes("break")) {
    return { label: "On Break", dotColor: "warning.main" };
  }
  if (raw.includes("off duty") || raw.includes("off") || raw.includes("inactive")) {
    return { label: "Off Duty", dotColor: "grey.500" };
  }

  return { label: "Available", dotColor: "success.main" };
};

const createInitial = (name) => {
  const raw = readText(name);
  return raw ? raw.charAt(0).toUpperCase() : "?";
};

const avatarColor = (name) => {
  const source = readText(name);
  const seed = source.split("").reduce((acc, ch, index) => acc + ch.charCodeAt(0) * (index + 1), 1);
  const hue = Math.abs(seed) % 360;
  return `hsl(${hue}, 58%, 46%)`;
};

const makeInternalTech = (member, fallbackId) => {
  const fallback = readText(fallbackId);
  const id = `${readText(readId(member.id) || readText(member.user_id) || readText(member.user?.id) || fallback)}`;
  return {
    rowKey: `internal-${id}`,
    type: "Internal",
    name: formatPersonName(member, `Technician ${id}`),
    roleOrSpecialty: formatSpecialty(internalProfileRole(member)),
    phone: normalizePhone(member),
    email: normalizeEmail(member),
    activeJobs: readNumber(member.active_jobs || member.activeJobs || member.active_jobs_count, 0),
    jobsThisWeek: readNumber(member.jobs_this_week || member.jobsThisWeek || member.jobs_this_week_count, 0),
    jobsThisMonth: readNumber(member.jobs_this_month || member.jobsThisMonth || member.jobs_this_month_count, 0),
    averageJobDuration: readText(member.average_job_duration || member.avg_job_duration || member.avg_duration || "—"),
    customerRating: readText(member.customer_rating || member.rating || member.customer_rating_avg || "—"),
    status: normalizeStatus(member.status).label,
    todaySchedule: readList(member.today_schedule || member.schedule_today || member.todays_schedule),
    recentJobs: readList(member.recent_jobs || member.jobs_history || member.recentJobs),
  };
};

const makeVendorTech = (vendor, fallbackId) => {
  const fallback = readText(fallbackId);
  const id = `${readText(readId(vendor.id) || fallback)}`;
  return {
    rowKey: `contractor-${id}`,
    type: "Contractor",
    name: readText(vendor.name || vendor.company_name || `${formatPersonName(vendor, "")}`.trim()) || `Contractor ${id}`,
    roleOrSpecialty: formatSpecialty(vendor.specialty),
    phone: normalizePhone(vendor),
    email: normalizeEmail(vendor),
    activeJobs: readNumber(vendor.active_jobs || vendor.activeJobs || vendor.active_jobs_count, 0),
    jobsThisWeek: readNumber(vendor.jobs_this_week || vendor.jobsThisWeek || vendor.jobs_this_week_count, 0),
    jobsThisMonth: readNumber(vendor.jobs_this_month || vendor.jobsThisMonth || vendor.jobs_this_month_count, 0),
    averageJobDuration: readText(vendor.average_job_duration || vendor.avg_job_duration || vendor.avg_duration || "—"),
    customerRating: readText(vendor.customer_rating || vendor.rating || vendor.customer_rating_avg || "—"),
    status: normalizeStatus(vendor.status).label,
    todaySchedule: readList(vendor.today_schedule || vendor.schedule_today || vendor.todays_schedule),
    recentJobs: readList(vendor.recent_jobs || vendor.jobs_history || vendor.recentJobs),
  };
};

const makeCombinedTech = (technician, fallbackId) => {
  const rawType = readTextLower(technician.type);
  const isContractor = rawType === "vendor" || rawType === "contractor";
  const fallback = readText(fallbackId);
  const id = `${readText(readId(technician.id) || fallback)}`;

  if (isContractor) {
    return makeVendorTech(technician, id);
  }

  return {
    rowKey: `internal-${id}`,
    type: "Internal",
    name: formatPersonName(technician, `Technician ${id}`),
    roleOrSpecialty: formatSpecialty(internalProfileRole(technician) || technician.role || "Technician"),
    phone: normalizePhone(technician),
    email: normalizeEmail(technician),
    activeJobs: readNumber(technician.active_jobs || technician.activeJobs || technician.active_jobs_count, 0),
    jobsThisWeek: readNumber(technician.jobs_this_week || technician.jobsThisWeek || technician.jobs_this_week_count, 0),
    jobsThisMonth: readNumber(technician.jobs_this_month || technician.jobsThisMonth || technician.jobs_this_month_count, 0),
    averageJobDuration: readText(technician.average_job_duration || technician.avg_job_duration || technician.avg_duration || "—"),
    customerRating: readText(technician.customer_rating || technician.rating || technician.customer_rating_avg || "—"),
    status: normalizeStatus(technician.status).label,
    todaySchedule: readList(technician.today_schedule || technician.schedule_today || technician.todays_schedule),
    recentJobs: readList(technician.recent_jobs || technician.jobs_history || technician.recentJobs),
  };
};

const tableColumns = [
  { key: "name", label: "Name", align: "left", sortable: true },
  { key: "type", label: "Type", align: "left", sortable: true },
  { key: "roleOrSpecialty", label: "Role / Specialty", align: "left", sortable: true },
  { key: "phone", label: "Phone", align: "left", sortable: true },
  { key: "email", label: "Email", align: "left", sortable: true },
  { key: "activeJobs", label: "Active Jobs", align: "center", sortable: true },
  { key: "status", label: "Status", align: "left", sortable: true },
];

const getSortValue = (technician, key) => {
  if (key === "name") return readText(technician.name).toLowerCase();
  if (key === "activeJobs") return readNumber(technician.activeJobs, 0);
  if (key === "status") return normalizeStatus(technician.status).label;
  return readText(technician[key]);
};

function FSTechnicians() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [orgMembers, setOrgMembers] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [techniciansFromFS, setTechniciansFromFS] = useState([]);
  const [sortConfig, setSortConfig] = useState({ key: "name", direction: "asc" });
  const [activeActionAnchor, setActiveActionAnchor] = useState(null);
  const [activeActionTechnician, setActiveActionTechnician] = useState(null);
  const [selectedTechnician, setSelectedTechnician] = useState(null);

  const loadTechnicians = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [orgResponse, vendorResponse, technicianResponse] = await Promise.all([
        getOrganizationMembers(),
        getVendors(),
        getTechnicians(),
      ]);
      setOrgMembers(parseList(orgResponse?.data || orgResponse));
      setVendors(parseList(vendorResponse?.data || vendorResponse));
      setTechniciansFromFS(parseList(technicianResponse?.data || technicianResponse));
    } catch (err) {
      console.error(err);
      setError("Unable to load technician directory.");
      setOrgMembers([]);
      setVendors([]);
      setTechniciansFromFS([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTechnicians();
  }, [loadTechnicians]);

  const technicians = useMemo(() => {
    const rows = [];
    const seen = new Set();

    orgMembers.forEach((member, index) => {
      const row = makeInternalTech(member, `${index + 1}`);
      if (seen.has(row.rowKey)) return;
      seen.add(row.rowKey);
      rows.push(row);
    });

    vendors.forEach((vendor, index) => {
      const row = makeVendorTech(vendor, `${index + 1}`);
      if (seen.has(row.rowKey)) return;
      seen.add(row.rowKey);
      rows.push(row);
    });

    techniciansFromFS.forEach((technician, index) => {
      const row = makeCombinedTech(technician, `${index + 1}`);
      if (seen.has(row.rowKey)) return;
      seen.add(row.rowKey);
      rows.push(row);
    });

    return rows;
  }, [orgMembers, vendors, techniciansFromFS]);

  const totals = useMemo(() => {
    const internal = technicians.filter((technician) => technician.type === "Internal").length;
    const contractors = technicians.filter((technician) => technician.type === "Contractor").length;
    const jobsThisWeek = technicians.reduce((sum, technician) => sum + readNumber(technician.jobsThisWeek, 0), 0);
    const activeToday = technicians.filter((technician) => {
      const status = normalizeStatus(technician.status);
      return status.label === "On Job" || readNumber(technician.activeJobs, 0) > 0;
    }).length;

    return {
      total: technicians.length,
      internal,
      contractors,
      activeToday,
      jobsThisWeek,
    };
  }, [technicians]);

  const tabs = useMemo(
    () => [
      { value: "all", label: `All (${totals.total})` },
      { value: "internal", label: `Internal (${totals.internal})` },
      { value: "contractor", label: `Contractors (${totals.contractors})` },
    ],
    [totals],
  );

  const visibleRows = useMemo(() => {
    const rowGroup = activeTab === "all" ? technicians : technicians.filter((technician) => technician.type.toLowerCase() === activeTab);
    return rowGroup.slice().sort((left, right) => {
      const leftValue = getSortValue(left, sortConfig.key);
      const rightValue = getSortValue(right, sortConfig.key);
      const direction = sortConfig.direction === "asc" ? 1 : -1;

      if (typeof leftValue === "number" && typeof rightValue === "number") {
        return (leftValue - rightValue) * direction;
      }

      return String(leftValue).localeCompare(String(rightValue), "en", { sensitivity: "base", numeric: true }) * direction;
    });
  }, [activeTab, sortConfig, technicians]);

  const handleSort = (key) => {
    setSortConfig((current) => ({
      key,
      direction: current.key === key ? (current.direction === "asc" ? "desc" : "asc") : "asc",
    }));
  };

  const openTechnicianPanel = (technician) => {
    setSelectedTechnician(technician);
    setActiveActionAnchor(null);
    setActiveActionTechnician(null);
  };

  const closeTechnicianPanel = () => {
    setSelectedTechnician(null);
  };

  const openActionMenu = (event, technician) => {
    setActiveActionAnchor(event.currentTarget);
    setActiveActionTechnician(technician);
  };

  const closeActionMenu = () => {
    setActiveActionAnchor(null);
    setActiveActionTechnician(null);
  };

  const handleActionMenu = (action) => {
    if (action === "view") {
      openTechnicianPanel(activeActionTechnician);
    }
    closeActionMenu();
  };

  const activeTechnicianStatus = normalizeStatus(selectedTechnician?.status || "");
  const scheduleItems = readList(selectedTechnician?.todaySchedule);
  const recentJobs = readList(selectedTechnician?.recentJobs).slice(0, 5);

  const renderMetric = (value) => {
    if (value === undefined || value === null || value === "") {
      return <Skeleton variant="text" width="40%" />;
    }
    return <Typography fontWeight={700}>{value}</Typography>;
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2, py: 2 }}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "stretch", sm: "center" }}
        spacing={1.5}
      >
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary" }}>
            Technicians
          </Typography>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Manage your team and contractors
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddRoundedIcon />}>
          + Add Technician
        </Button>
      </Stack>
      <Stack direction={{ xs: "column", lg: "row" }} spacing={2}>
        <Paper sx={{ flex: 1, p: 2, borderRadius: 2, border: "1px solid rgba(148,163,184,0.2)" }}>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <PeopleAltRoundedIcon color="action" />
            <Typography variant="body2" sx={{ color: "text.secondary", flex: 1 }}>
              Total Technicians
            </Typography>
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 28, fontWeight: 700 }}>
            {loading ? <CircularProgress size={18} /> : totals.total}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, borderRadius: 2, border: "1px solid rgba(148,163,184,0.2)" }}>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <PeopleAltRoundedIcon color="action" />
            <Typography variant="body2" sx={{ color: "text.secondary", flex: 1 }}>
              Internal
            </Typography>
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 28, fontWeight: 700 }}>
            {loading ? <CircularProgress size={18} /> : totals.internal}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, borderRadius: 2, border: "1px solid rgba(148,163,184,0.2)" }}>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <BuildRoundedIcon color="action" />
            <Typography variant="body2" sx={{ color: "text.secondary", flex: 1 }}>
              Contractors
            </Typography>
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 28, fontWeight: 700 }}>
            {loading ? <CircularProgress size={18} /> : totals.contractors}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, borderRadius: 2, border: "1px solid rgba(148,163,184,0.2)" }}>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <CheckCircleRoundedIcon color="action" />
            <Typography variant="body2" sx={{ color: "text.secondary", flex: 1 }}>
              Active Today
            </Typography>
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 28, fontWeight: 700, color: totals.activeToday > 0 ? "success.main" : "warning.main" }}>
            {loading ? <CircularProgress size={18} /> : totals.activeToday}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, borderRadius: 2, border: "1px solid rgba(148,163,184,0.2)" }}>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <TimelineRoundedIcon color="action" />
            <Typography variant="body2" sx={{ color: "text.secondary", flex: 1 }}>
              Jobs This Week
            </Typography>
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 28, fontWeight: 700 }}>
            {loading ? <CircularProgress size={18} /> : totals.jobsThisWeek}
          </Typography>
        </Paper>
      </Stack>

      <Paper sx={{ borderRadius: 2 }}>
        <Tabs
          value={activeTab}
          onChange={(event, nextTab) => setActiveTab(nextTab)}
          sx={{
            borderBottom: "1px solid rgba(148,163,184,0.2)",
            "& .MuiTabs-indicator": { backgroundColor: "#14b8a6", height: 3 },
            "& .MuiTab-root": { textTransform: "none", fontWeight: 600 },
            "& .Mui-selected": { color: "#0d9488" },
          }}
        >
          {tabs.map((tab) => (
            <Tab key={tab.value} value={tab.value} label={tab.label} />
          ))}
        </Tabs>
      </Paper>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <TableContainer component={Paper} sx={{ border: "1px solid rgba(148,163,184,0.2)", borderRadius: 2 }}>
        <Table size="small" aria-label="Technicians table">
          <TableHead>
            <TableRow>
              {tableColumns.map((column) => (
                <TableCell key={column.key} align={column.align} sortDirection={sortConfig.key === column.key ? sortConfig.direction : false}>
                  <TableSortLabel
                    active={sortConfig.key === column.key}
                    direction={sortConfig.key === column.key ? sortConfig.direction : "asc"}
                    onClick={() => handleSort(column.key)}
                    sx={{
                      fontWeight: 600,
                      "& .MuiTableSortLabel-icon": { opacity: 1 },
                    }}
                  >
                    {column.label}
                  </TableSortLabel>
                </TableCell>
              ))}
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                  <CircularProgress size={24} />
                </TableCell>
              </TableRow>
            ) : visibleRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 6, color: "text.secondary" }}>
                  No technicians found.
                </TableCell>
              </TableRow>
            ) : (
              visibleRows.map((technician, index) => {
                const status = normalizeStatus(technician.status);
                return (
                  <TableRow
                    key={technician.rowKey}
                    hover
                    sx={{
                      backgroundColor: index % 2 === 1 ? "action.hover" : "transparent",
                    }}
                  >
                    <TableCell>
                      <Stack direction="row" spacing={1.25} alignItems="center">
                        <Avatar
                          sx={{
                            width: 32,
                            height: 32,
                            fontSize: 14,
                            fontWeight: 700,
                            color: "common.white",
                            backgroundColor: avatarColor(technician.name),
                          }}
                        >
                          {createInitial(technician.name)}
                        </Avatar>
                        <Typography
                          onClick={() => openTechnicianPanel(technician)}
                          sx={{
                            fontSize: 14,
                            fontWeight: 600,
                            cursor: "pointer",
                            color: "text.primary",
                          }}
                          title="Open technician details"
                        >
                          {technician.name}
                        </Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={technician.type}
                        sx={{
                          borderRadius: 999,
                          height: "auto",
                          minHeight: 0,
                          "& .MuiChip-label": {
                            px: "10px",
                            py: "3px",
                            fontWeight: 600,
                          },
                        }}
                      />
                    </TableCell>
                    <TableCell sx={{ textTransform: "capitalize" }}>{technician.roleOrSpecialty}</TableCell>
                    <TableCell>
                      {isMissingValue(technician.phone) ? (
                        <Typography color="text.disabled" fontStyle="italic" variant="body2">
                          Not set
                        </Typography>
                      ) : (
                        <Link href={`tel:${normalizePhoneHref(technician.phone)}`} underline="hover" sx={{ fontWeight: 500 }}>
                          {technician.phone}
                        </Link>
                      )}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 220 }}>
                      {isMissingValue(technician.email) ? (
                        <Typography color="text.disabled" fontStyle="italic" variant="body2">
                          Not set
                        </Typography>
                      ) : (
                        <Link
                          href={`mailto:${technician.email}`}
                          underline="hover"
                          sx={{
                            maxWidth: 220,
                            display: "inline-block",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {technician.email}
                        </Link>
                      )}
                    </TableCell>
                    <TableCell align="center">
                      {readNumber(technician.activeJobs, 0) === 0 ? (
                        <Typography color="text.disabled">—</Typography>
                      ) : (
                        <Chip
                          component="a"
                          href={`/jobs?technician=${encodeURIComponent(technician.rowKey)}`}
                          clickable
                          label={`${technician.activeJobs} open`}
                          size="small"
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            backgroundColor: status.dotColor,
                          }}
                        />
                        <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
                          {status.label}
                        </Typography>
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                        <IconButton
                          size="small"
                          onClick={() => openTechnicianPanel(technician)}
                          sx={{ color: "text.secondary" }}
                          title="View"
                        >
                          <VisibilityRoundedIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" sx={{ color: "text.secondary" }} title="Edit">
                          <EditRoundedIcon fontSize="small" />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={(event) => openActionMenu(event, technician)}
                          sx={{ color: "text.secondary" }}
                          title="More actions"
                        >
                          <MoreVertRoundedIcon fontSize="small" />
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

      <Box sx={{ px: 1.5, py: 1, color: "text.secondary", fontSize: 13 }}>
        Showing {visibleRows.length} technicians
      </Box>

      <Menu
        anchorEl={activeActionAnchor}
        open={Boolean(activeActionAnchor)}
        onClose={closeActionMenu}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <MenuItem onClick={() => handleActionMenu("view")}>View Profile</MenuItem>
        <MenuItem onClick={() => handleActionMenu("edit")}>Edit</MenuItem>
        <MenuItem onClick={() => handleActionMenu("assign")}>Assign Job</MenuItem>
        <MenuItem onClick={() => handleActionMenu("schedule")}>View Schedule</MenuItem>
        <MenuItem onClick={() => handleActionMenu("deactivate")}>Deactivate</MenuItem>
      </Menu>

      <Drawer
        anchor="right"
        open={Boolean(selectedTechnician)}
        onClose={closeTechnicianPanel}
        PaperProps={{ sx: { width: 420, maxWidth: "100%" } }}
      >
        {selectedTechnician ? (
          <Box sx={{ p: 3, display: "flex", flexDirection: "column", gap: 2, height: "100%" }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h6">Technician Details</Typography>
              <IconButton onClick={closeTechnicianPanel} size="small">
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Stack spacing={1.25}>
                <Typography variant="body2" color="text.secondary">
                  Full profile
                </Typography>
                <Typography variant="h6" sx={{ lineHeight: 1.25 }}>
                  {selectedTechnician.name}
                </Typography>
                <Divider />
                <Typography variant="body2" color="text.secondary">
                  Type
                </Typography>
                <Typography variant="body1" fontWeight={600}>
                  {selectedTechnician.type}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Specialty
                </Typography>
                <Typography variant="body1" fontWeight={600}>
                  {formatSpecialty(selectedTechnician.roleOrSpecialty)}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Status
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      backgroundColor: activeTechnicianStatus.dotColor,
                    }}
                  />
                  <Typography fontWeight={600}>{activeTechnicianStatus.label}</Typography>
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  Email
                </Typography>
                {isMissingValue(selectedTechnician.email) ? (
                  <Typography color="text.disabled" fontStyle="italic" variant="body2">
                    Not set
                  </Typography>
                ) : (
                  <Link href={`mailto:${selectedTechnician.email}`} underline="hover">
                    {selectedTechnician.email}
                  </Link>
                )}
                <Typography variant="body2" color="text.secondary">
                  Phone
                </Typography>
                {isMissingValue(selectedTechnician.phone) ? (
                  <Typography color="text.disabled" fontStyle="italic" variant="body2">
                    Not set
                  </Typography>
                ) : (
                  <Link href={`tel:${normalizePhoneHref(selectedTechnician.phone)}`} underline="hover">
                    {selectedTechnician.phone}
                  </Link>
                )}
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
                Today&apos;s schedule
              </Typography>
              {scheduleItems.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No jobs scheduled for today.
                </Typography>
              ) : (
                <List dense disablePadding>
                  {scheduleItems.map((job, index) => (
                    <ListItem key={`${job.id || index}`} sx={{ px: 0 }}>
                      <ListItemText
                        primary={readText(job.title || job.name || job.job_title || "Assigned job")}
                        secondary={readText(job.time || job.scheduled_time || job.status || "Scheduled")}
                      />
                    </ListItem>
                  ))}
                </List>
              )}
            </Paper>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Performance stats
              </Typography>
              <Grid container spacing={1.5}>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">
                    Jobs completed this week
                  </Typography>
                  {renderMetric(selectedTechnician.jobsThisWeek)}
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">
                    Jobs completed this month
                  </Typography>
                  {renderMetric(selectedTechnician.jobsThisMonth)}
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">
                    Average job duration
                  </Typography>
                  {renderMetric(selectedTechnician.averageJobDuration)}
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">
                    Customer rating
                  </Typography>
                  {renderMetric(selectedTechnician.customerRating)}
                </Grid>
              </Grid>
            </Paper>

            <Paper variant="outlined" sx={{ p: 2, flex: 1 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Recent job history
              </Typography>
              {recentJobs.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No recent jobs found.
                </Typography>
              ) : (
                <List dense disablePadding>
                  {recentJobs.map((job, index) => {
                    const title = readText(job.title || job.name || job.job_title || "Job");
                    const status = readText(job.status || "Completed");
                    const dateText = readText(job.date || job.completed_at || "");
                    return (
                      <ListItem key={`${job.id || index}`} sx={{ px: 0 }}>
                        <ListItemText
                          primary={title}
                          secondary={`${dateText ? `${new Date(dateText).toLocaleDateString()} · ` : ""}${status}`}
                        />
                      </ListItem>
                    );
                  })}
                </List>
              )}
            </Paper>
          </Box>
        ) : (
          <Box sx={{ p: 3, display: "flex", flexDirection: "column", gap: 1 }}>
            <Skeleton variant="text" width="55%" />
            <Skeleton variant="text" width="75%" />
            <Skeleton variant="text" width="35%" />
            <Skeleton variant="rounded" height={230} />
          </Box>
        )}
      </Drawer>
    </Box>
  );
}

export default FSTechnicians;

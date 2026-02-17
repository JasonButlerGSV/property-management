import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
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

const normalizePhone = (item) => {
  return (
    readText(item?.phone) ||
    readText(item?.phone_number) ||
    readText(item?.phoneNumber) ||
    readText(item?.user?.phone) ||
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

const makeInternalTech = (member, fallbackId) => {
  const fallback = readText(fallbackId);
  const id = `${readText(readId(member.id) || readText(member.user_id) || readText(member.user?.id) || fallback)}`;
  return {
    rowKey: `internal-${id}`,
    type: "Internal",
    name: formatPersonName(member, `Technician ${id}`),
    roleOrSpecialty: internalProfileRole(member),
    phone: normalizePhone(member),
    email: normalizeEmail(member),
  };
};

const makeVendorTech = (vendor, fallbackId) => {
  const fallback = readText(fallbackId);
  const id = `${readText(readId(vendor.id) || fallback)}`;
  return {
    rowKey: `contractor-${id}`,
    type: "Contractor",
    name: readText(vendor.name || vendor.company_name || `${formatPersonName(vendor, "")}`.trim()) || `Contractor ${id}`,
    roleOrSpecialty: readText(vendor.specialty) || "General",
    phone: normalizePhone(vendor),
    email: normalizeEmail(vendor),
  };
};

const makeCombinedTech = (technician, fallbackId) => {
  const rawType = readText(technician.type).toLowerCase();
  const isContractor = rawType === "vendor" || rawType === "contractor";
  const fallback = readText(fallbackId);
  const id = `${readText(readId(technician.id) || fallback)}`;
  if (isContractor) {
    return makeVendorTech(technician, fallback);
  }
  return {
    rowKey: `internal-${id}`,
    type: "Internal",
    name: formatPersonName(technician, `Technician ${id}`),
    roleOrSpecialty: internalProfileRole(technician) || "Technician",
    phone: normalizePhone(technician),
    email: normalizeEmail(technician),
  };
};

const typeChipStyle = {
  Internal: { backgroundColor: "rgba(59,130,246,0.18)", color: "#93c5fd" },
  Contractor: { backgroundColor: "rgba(251,146,60,0.2)", color: "#fdba74" },
};

const typeFilters = [
  { value: "all", label: "All" },
  { value: "Internal", label: "Internal" },
  { value: "Contractor", label: "Contractors" },
];

function FSTechnicians() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [orgMembers, setOrgMembers] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [techniciansFromFS, setTechniciansFromFS] = useState([]);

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
      rows.push({ ...row, activeJobs: 0, status: "Available" });
    });

    vendors.forEach((vendor, index) => {
      const row = makeVendorTech(vendor, `${index + 1}`);
      if (seen.has(row.rowKey)) return;
      seen.add(row.rowKey);
      rows.push({ ...row, activeJobs: 0, status: "Available" });
    });

    techniciansFromFS.forEach((technician, index) => {
      const row = makeCombinedTech(technician, `${index + 1}`);
      if (seen.has(row.rowKey)) return;
      seen.add(row.rowKey);
      rows.push({ ...row, activeJobs: 0, status: "Available" });
    });

    return rows;
  }, [orgMembers, vendors, techniciansFromFS]);

  const totals = useMemo(() => {
    const internalCount = technicians.filter((technician) => technician.type === "Internal").length;
    const contractorCount = technicians.filter((technician) => technician.type === "Contractor").length;

    return {
      total: technicians.length,
      internal: internalCount,
      contractors: contractorCount,
      activeToday: 0,
    };
  }, [technicians]);

  const visibleRows = useMemo(() => {
    if (activeTab === "Internal") {
      return technicians.filter((technician) => technician.type === "Internal");
    }
    if (activeTab === "Contractor") {
      return technicians.filter((technician) => technician.type === "Contractor");
    }
    return technicians;
  }, [activeTab, technicians]);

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

      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <Paper
          sx={{
            flex: 1,
            p: 2,
            border: "1px solid rgba(96,165,250,0.35)",
            backgroundColor: "rgba(59,130,246,0.08)",
          }}
        >
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Total Technicians
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "white", fontWeight: 700 }}>
            {loading ? <CircularProgress size={18} /> : totals.total}
          </Typography>
        </Paper>
        <Paper
          sx={{
            flex: 1,
            p: 2,
            border: "1px solid rgba(251,191,36,0.35)",
            backgroundColor: "rgba(251,191,36,0.08)",
          }}
        >
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Internal
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#fbbf24", fontWeight: 700 }}>
            {loading ? <CircularProgress size={18} /> : totals.internal}
          </Typography>
        </Paper>
        <Paper
          sx={{
            flex: 1,
            p: 2,
            border: "1px solid rgba(251,146,60,0.35)",
            backgroundColor: "rgba(251,146,60,0.08)",
          }}
        >
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Contractors
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#fdba74", fontWeight: 700 }}>
            {loading ? <CircularProgress size={18} /> : totals.contractors}
          </Typography>
        </Paper>
        <Paper
          sx={{
            flex: 1,
            p: 2,
            border: "1px solid rgba(16,185,129,0.35)",
            backgroundColor: "rgba(16,185,129,0.08)",
          }}
        >
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Active Today
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#34d399", fontWeight: 700 }}>
            0
          </Typography>
        </Paper>
      </Stack>

      <Paper>
        <Tabs
          value={activeTab}
          onChange={(event, nextTab) => setActiveTab(nextTab)}
          sx={{ borderBottom: "1px solid rgba(148,163,184,0.2)" }}
        >
          {typeFilters.map((option) => (
            <Tab key={option.value} value={option.value} label={option.label} />
          ))}
        </Tabs>
      </Paper>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <TableContainer component={Paper} sx={{ border: "1px solid rgba(148,163,184,0.2)" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Type</TableCell>
              <TableCell>Role / Specialty</TableCell>
              <TableCell>Phone</TableCell>
              <TableCell>Email</TableCell>
              <TableCell align="center">Active Jobs</TableCell>
              <TableCell>Status</TableCell>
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
              visibleRows.map((technician) => (
                <TableRow key={technician.rowKey} hover>
                  <TableCell sx={{ color: "text.primary", fontWeight: 600 }}>{technician.name}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={technician.type}
                      sx={{
                        ...typeChipStyle[technician.type],
                        fontWeight: 600,
                      }}
                    />
                  </TableCell>
                  <TableCell>{technician.roleOrSpecialty}</TableCell>
                  <TableCell>{technician.phone}</TableCell>
                  <TableCell>{technician.email}</TableCell>
                  <TableCell align="center">{technician.activeJobs}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Box sx={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#22c55e" }} />
                      <Typography sx={{ color: "#86efac", fontWeight: 600 }} variant="body2">
                        {technician.status}
                      </Typography>
                    </Stack>
                  </TableCell>
                  <TableCell align="right">
                    <IconButton size="small" sx={{ color: "text.secondary" }}>
                      <EditRoundedIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}

export default FSTechnicians;

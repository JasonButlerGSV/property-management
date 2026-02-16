import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Add } from "@mui/icons-material";
import { getVendors, getWorkOrders, inviteVendor } from "../services/api";

const normalizeResponseList = (payload) => {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (Array.isArray(payload?.results)) {
    return payload.results;
  }
  if (Array.isArray(payload?.data)) {
    return payload.data;
  }
  return [];
};

const resolveId = (value) => {
  if (value === null || value === undefined || value === "") {
    return "";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "object" && value.id !== undefined && value.id !== null) {
    return String(value.id);
  }
  return "";
};

const normalizeText = (value) => (value || "").toString().trim();

const ACTIVE_WORK_ORDER_STATUSES = new Set(["assigned", "accepted", "in_progress"]);

function Vendors() {
  const [vendors, setVendors] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success",
  });

  const loadVendors = async () => {
    try {
      const [vendorsRes, workOrdersRes] = await Promise.all([
        getVendors(),
        getWorkOrders({ page_size: 500 }),
      ]);
      setVendors(normalizeResponseList(vendorsRes?.data));
      setWorkOrders(normalizeResponseList(workOrdersRes?.data));
    } catch (err) {
      console.error("Failed to load vendors", err);
      setVendors([]);
      setWorkOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVendors();
  }, []);

  const vendorWorkOrderCounts = useMemo(() => {
    const map = new Map();
    workOrders.forEach((order) => {
      const status = normalizeText(order.status).toLowerCase();
      if (!ACTIVE_WORK_ORDER_STATUSES.has(status)) {
        return;
      }
      const vendorId = resolveId(order.vendor_id || order.vendor?.id || order.vendor);
      if (!vendorId) {
        return;
      }
      map.set(vendorId, (map.get(vendorId) || 0) + 1);
    });
    return map;
  }, [workOrders]);

  const openInvite = () => {
    setError("");
    setInviteEmail("");
    setInviteMessage("");
    setInviteOpen(true);
  };

  const closeInvite = () => {
    if (inviteSubmitting) {
      return;
    }
    setInviteOpen(false);
  };

  const sendInvite = async () => {
    const email = normalizeText(inviteEmail);
    if (!email) {
      setError("Email is required.");
      return;
    }

    try {
      setInviteSubmitting(true);
      setError("");
      await inviteVendor({
        email,
        message: normalizeText(inviteMessage),
      });
      setSnackbar({
        open: true,
        severity: "success",
        message: `Invitation sent to ${email}`,
      });
      setInviteOpen(false);
      setInviteEmail("");
      setInviteMessage("");
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          err?.response?.data?.detail ||
          "Unable to send the invitation. Please try again."
      );
    } finally {
      setInviteSubmitting(false);
    }
  };

  const closeSnackbar = () => {
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  const emptyStateMessage = "No vendors yet. Invite your first vendor to get started.";

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2.2 }}>
        <Box>
          <Typography variant="h5" sx={{ color: "#fff", fontWeight: 700 }}>
            Vendors
          </Typography>
          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.6)" }}>
            Manage vendor profiles and send invitations.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={openInvite}
          sx={{
            backgroundColor: "#7c5cfc",
            textTransform: "none",
            "&:hover": { backgroundColor: "#6b4fd8" },
          }}
        >
          Invite Vendor
        </Button>
      </Box>

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress sx={{ color: "#7c5cfc" }} />
        </Box>
      ) : vendors.length === 0 ? (
        <Paper
          sx={{
            p: 4,
            borderRadius: 2,
            backgroundColor: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.08)",
            textAlign: "center",
          }}
        >
          <Typography variant="h6" sx={{ color: "rgba(255,255,255,0.5)" }}>
            {emptyStateMessage}
          </Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} sx={{ border: "1px solid rgba(255,255,255,0.08)" }}>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: "rgba(255,255,255,0.03)" }}>
                <TableCell sx={{ color: "rgba(255,255,255,0.55)", fontWeight: 600 }}>Name</TableCell>
                <TableCell sx={{ color: "rgba(255,255,255,0.55)", fontWeight: 600 }}>Category</TableCell>
                <TableCell sx={{ color: "rgba(255,255,255,0.55)", fontWeight: 600 }}>Phone</TableCell>
                <TableCell sx={{ color: "rgba(255,255,255,0.55)", fontWeight: 600 }}>Email</TableCell>
                <TableCell sx={{ color: "rgba(255,255,255,0.55)", fontWeight: 600 }} align="right">
                  Active Work Orders
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {vendors.map((vendor) => {
                const vendorId = resolveId(vendor?.id);
                const activeWorkOrders = vendorWorkOrderCounts.get(vendorId) || 0;
                const category =
                  typeof vendor?.category === "string"
                    ? vendor.category
                    : normalizeText(vendor?.category?.label || vendor?.category?.name);
                return (
                  <TableRow
                    key={vendor.id || vendor.email || vendor.name || vendor.phone}
                    sx={{ "&:hover": { backgroundColor: "rgba(255,255,255,0.02)" } }}
                  >
                    <TableCell sx={{ color: "#fff" }}>{vendor.name || "-"}
                    </TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>{category || "-"}
                    </TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>{vendor.phone || "-"}
                    </TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>{vendor.email || "-"}
                    </TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }} align="right">
                      {activeWorkOrders}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog
        open={inviteOpen}
        onClose={closeInvite}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            backgroundColor: "#0f1014",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 2,
            p: 0.8,
          },
        }}
      >
        <DialogTitle sx={{ color: "#fff" }}>Invite Vendor</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "16px !important" }}>
          <TextField
            label="Email"
            type="email"
            value={inviteEmail}
            onChange={(event) => setInviteEmail(event.target.value)}
            required
            fullWidth
          />
          <TextField
            label="Message"
            multiline
            minRows={3}
            value={inviteMessage}
            placeholder="Add a personal message"
            onChange={(event) => setInviteMessage(event.target.value)}
            fullWidth
            helperText="Add a personal message"
          />
          {error ? <Alert severity="error">{error}</Alert> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeInvite} sx={{ color: "rgba(255,255,255,0.5)" }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={sendInvite}
            disabled={inviteSubmitting}
            sx={{
              backgroundColor: "#7c5cfc",
              textTransform: "none",
              "&:hover": { backgroundColor: "#6b4fd8" },
            }}
          >
            {inviteSubmitting ? "Sending..." : "Send Invitation"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        onClose={closeSnackbar}
        autoHideDuration={3000}
        message={snackbar.message}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      />
    </Box>
  );
}

export default Vendors;

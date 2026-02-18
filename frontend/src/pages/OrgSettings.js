import { useEffect, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Snackbar,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useThemeMode } from "../services/themeContext";
import { useUser } from "../services/userContext";
import {
  getOrgInvitations,
  getOrgMembers,
  getOrganization,
  getUnits,
  inviteMember,
  stripeConnectCreate,
  stripeConnectLoginLink,
  stripeConnectStatus,
  updateOrganization,
} from "../services/api";

const NOTIFICATION_PREFERENCE_KEY = "onyx_org_notification_preferences";

const NOTIFICATION_LABELS = {
  rent_due: "Rent due reminders",
  maintenance: "Maintenance updates",
  late_payments: "Late payment alerts",
};

const PLAN_LABELS = {
  free: "Free",
  pro: "Pro",
};

const INVITE_ROLES = [
  { value: "admin", label: "Admin" },
  { value: "staff", label: "Staff" },
  { value: "owner", label: "Owner" },
];

const statusColorByName = {
  pending: "warning",
  accepted: "success",
  revoked: "default",
};

function readStoredNotificationPreferences() {
  try {
    const stored = window.localStorage.getItem(NOTIFICATION_PREFERENCE_KEY);
    if (!stored) {
      return null;
    }
    const parsed = JSON.parse(stored);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }

    const fallback = {
      rent_due: true,
      maintenance: true,
      late_payments: true,
    };
    return {
      ...fallback,
      ...parsed,
    };
  } catch {
    return null;
  }
}

function formatFullName(user = {}) {
  const first = (user.first_name || "").trim();
  const last = (user.last_name || "").trim();
  const full = `${first} ${last}`.trim();
  return full || user.username || "Unknown";
}

function getMemberDisplayName(member) {
  if (member?.first_name || member?.last_name) {
    return formatFullName(member);
  }
  return member?.username || member?.email || "Member";
}

function OrgSettings() {
  const { mode } = useThemeMode();
  const accent = mode === "dark" ? "#14B8A6" : "#7C5CFC";
  const { user } = useUser();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [organization, setOrganization] = useState(null);
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [unitCount, setUnitCount] = useState(0);
  const [connectStatus, setConnectStatus] = useState(null);
  const [organizationName, setOrganizationName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [businessEmail, setBusinessEmail] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("admin");
  const [invitingMember, setInvitingMember] = useState(false);
  const [connectLoading, setConnectLoading] = useState(false);
  const [feedback, setFeedback] = useState({ open: false, message: "", severity: "success" });
  const [notificationPreferences, setNotificationPreferences] = useState(() => {
    return (
      readStoredNotificationPreferences() || {
        rent_due: true,
        maintenance: true,
        late_payments: true,
      }
    );
  });

  const profile = organization || null;
  const organizationId = profile?.id;
  const planName = profile?.plan ? PLAN_LABELS[profile.plan] || profile.plan : "Free";
  const maxUnits = Number(profile?.max_units || 0);

  const loadTeamAndSettings = async () => {
    try {
      const [organizationResponse, membersResponse, invitationsResponse, connectResponse, unitsResponse] =
        await Promise.all([
          getOrganization(),
          getOrgMembers(),
          getOrgInvitations(),
          stripeConnectStatus(),
          getUnits(),
        ]);

      const organizationData = organizationResponse.data || null;
      const membersData = membersResponse.data || [];
      const invitationsData = invitationsResponse.data || [];
      const connectStatusData = connectResponse.data || null;
      const unitsData = unitsResponse.data || [];

      setOrganization(organizationData);
      setMembers(Array.isArray(membersData) ? membersData : []);
      setInvitations(Array.isArray(invitationsData) ? invitationsData : []);
      setConnectStatus(connectStatusData);
      setUnitCount(Array.isArray(unitsData) ? unitsData.length : 0);

      setOrganizationName(organizationData?.name || "");
      const owner = organizationData?.owner_detail || null;
      setOwnerName(formatFullName(owner || user || {}));
      setBusinessEmail(organizationData?.business_email || owner?.email || user?.email || "");
      setBusinessPhone(organizationData?.business_phone || owner?.phone || "");
      setBusinessAddress(organizationData?.business_address || "");
    } catch {
      setError("Unable to load organization settings.");
    }
  };

  useEffect(() => {
    let active = true;

    const execute = async () => {
      setLoading(true);
      setError("");
      try {
        await loadTeamAndSettings();
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    execute();

    return () => {
      active = false;
    };
  }, []);

  const refreshInvitations = async () => {
    const invitationsResponse = await getOrgInvitations();
    setInvitations(Array.isArray(invitationsResponse.data) ? invitationsResponse.data : []);
  };

  const refreshConnectStatus = async () => {
    const connectResponse = await stripeConnectStatus();
    setConnectStatus(connectResponse.data || null);
  };

  const handleSaveOrganizationProfile = async () => {
    if (!organizationName.trim()) {
      setFeedback({ open: true, message: "Organization name is required.", severity: "error" });
      return;
    }

    setSavingProfile(true);

    try {
      const response = await updateOrganization({
        name: organizationName.trim(),
      });

      setOrganization((current) => ({ ...(current || {}), ...(response?.data || {}) }));
      setFeedback({
        open: true,
        message: "Organization profile updated. Business contact fields are currently local-only placeholders.",
        severity: "success",
      });
      setError("");
    } catch {
      setFeedback({
        open: true,
        message: "Unable to update organization profile.",
        severity: "error",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleInvite = async () => {
    const email = inviteEmail.trim();
    if (!email) {
      setFeedback({ open: true, message: "Email is required.", severity: "error" });
      return;
    }

    setInvitingMember(true);
    try {
      await inviteMember(email, inviteRole);
      setInviteEmail("");
      setInviteRole("admin");
      await refreshInvitations();
      setFeedback({ open: true, message: "Invitation sent.", severity: "success" });
    } catch (invitationError) {
      setFeedback({
        open: true,
        message: invitationError?.response?.data?.detail || "Unable to send invitation.",
        severity: "error",
      });
    } finally {
      setInvitingMember(false);
    }
  };

  const handleConnect = async () => {
    setConnectLoading(true);
    try {
      const response = await stripeConnectCreate();
      const url = response?.data?.url;
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        await refreshConnectStatus();
      }
    } catch (connectionError) {
      setFeedback({
        open: true,
        message: connectionError?.response?.data?.detail || "Unable to start Stripe setup right now.",
        severity: "error",
      });
    } finally {
      setConnectLoading(false);
    }
  };

  const handleOpenStripeDashboard = async () => {
    setConnectLoading(true);
    try {
      const response = await stripeConnectLoginLink();
      const url = response?.data?.url;
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    } catch (connectionError) {
      setFeedback({
        open: true,
        message: connectionError?.response?.data?.detail || "Unable to open Stripe dashboard.",
        severity: "error",
      });
    } finally {
      setConnectLoading(false);
    }
  };

  const handleNotificationChange = (key) => (event) => {
    const nextPreferences = {
      ...notificationPreferences,
      [key]: event.target.checked,
    };

    setNotificationPreferences(nextPreferences);
  };

  const saveNotificationPreferences = () => {
    try {
      window.localStorage.setItem(
        NOTIFICATION_PREFERENCE_KEY,
        JSON.stringify(notificationPreferences)
      );
      setFeedback({
        open: true,
        message: "Notification preferences saved locally.",
        severity: "success",
      });
    } catch {
      setFeedback({
        open: true,
        message: "Unable to persist notification preferences locally.",
        severity: "error",
      });
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: "grid", placeItems: "center", py: 6 }}>
        <CircularProgress size={22} sx={{ color: accent }} />
      </Box>
    );
  }

  return (
    <Box>
      <Box sx={{ mb: 1.8 }}>
        <Typography sx={{ fontSize: 24, fontWeight: 600, color: "text.primary", letterSpacing: "-0.01em" }}>
          Organization Settings
        </Typography>
        <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
          Set up your workspace profile, members, billing placeholders, and Stripe Connect.
        </Typography>
      </Box>

      {error ? (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {error}
        </Alert>
      ) : null}

      <Paper sx={{ p: 2.2, borderRadius: 1.2 }}>
        <Box sx={{ mb: 2 }}>
          <Typography sx={{ mb: 0.8, fontSize: 16, fontWeight: 600 }}>
            Organization Profile
          </Typography>
          <Box sx={{ display: "grid", gap: 1.1, maxWidth: 760 }}>
            <TextField
              label="Organization name"
              fullWidth
              value={organizationName}
              onChange={(event) => setOrganizationName(event.target.value)}
            />
            <TextField
              label="Owner name"
              fullWidth
              value={ownerName}
              disabled
              helperText="Owner is prefilled from account profile for now."
            />
            <TextField
              label="Business email"
              type="email"
              fullWidth
              value={businessEmail}
              onChange={(event) => setBusinessEmail(event.target.value)}
              helperText="Placeholder for beta. Saved locally with this profile card."
            />
            <TextField
              label="Business phone"
              fullWidth
              value={businessPhone}
              onChange={(event) => setBusinessPhone(event.target.value)}
              helperText="Placeholder for beta."
            />
            <TextField
              label="Business address"
              fullWidth
              value={businessAddress}
              onChange={(event) => setBusinessAddress(event.target.value)}
              helperText="Optional. Placeholder for beta."
            />
            <Box sx={{ display: "flex", justifyContent: "flex-end", pt: 0.4 }}>
              <Button
                variant="contained"
                size="small"
                onClick={handleSaveOrganizationProfile}
                disabled={savingProfile || !organizationId}
              >
                {savingProfile ? <CircularProgress size={16} /> : "Save profile"}
              </Button>
            </Box>
          </Box>
        </Box>

        <Divider sx={{ my: 2 }} />

        <Box sx={{ mb: 2 }}>
          <Typography sx={{ mb: 0.8, fontSize: 16, fontWeight: 600 }}>
            Team Members
          </Typography>
          <Box sx={{ display: "flex", gap: 1, mb: 1, justifyContent: "space-between", flexWrap: "wrap" }}>
            <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
              Current team members in this workspace.
            </Typography>
          </Box>
          <TableContainer component={Paper} variant="outlined" sx={{ mb: 1.2 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontSize: 11, color: "text.secondary" }}>Name</TableCell>
                  <TableCell sx={{ fontSize: 11, color: "text.secondary" }}>Email</TableCell>
                  <TableCell sx={{ fontSize: 11, color: "text.secondary" }}>Role</TableCell>
                  <TableCell sx={{ fontSize: 11, color: "text.secondary" }}>Admin</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {members.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} sx={{ py: 2, color: "text.secondary", fontSize: 12 }}>
                      No members found.
                    </TableCell>
                  </TableRow>
                ) : null}
                {members.map((member) => {
                  const memberName = getMemberDisplayName(member);
                  return (
                    <TableRow key={member.id}>
                      <TableCell>
                        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                          <Avatar sx={{ width: 24, height: 24, bgcolor: "primary.main", fontSize: "0.75rem" }}>
                            {memberName.charAt(0).toUpperCase()}
                          </Avatar>
                          <Typography sx={{ fontSize: 13 }}>{memberName}</Typography>
                        </Box>
                      </TableCell>
                      <TableCell sx={{ fontSize: 13 }}>{member.email}</TableCell>
                      <TableCell>
                        <Chip
                          label={member.role || "member"}
                          size="small"
                          color={member.role === "admin" ? "primary" : "default"}
                        />
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={member.is_org_admin ? "Yes" : "No"}
                          size="small"
                          color={member.is_org_admin ? "success" : "default"}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>

          <Box sx={{ display: "grid", gap: 1, maxWidth: 500 }}>
            <TextField
              label="Invite new member"
              size="small"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Role</InputLabel>
              <TextField
                select
                label="Role"
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value)}
              >
                {INVITE_ROLES.map((role) => (
                  <MenuItem key={role.value} value={role.value}>
                    {role.label}
                  </MenuItem>
                ))}
              </TextField>
            </FormControl>
            <Box>
              <Button
                variant="contained"
                size="small"
                onClick={handleInvite}
                disabled={invitingMember}
              >
                {invitingMember ? <CircularProgress size={16} /> : "Send invite"}
              </Button>
            </Box>
          </Box>

          <Typography sx={{ mt: 1.4, mb: 0.6, fontSize: 13, fontWeight: 600 }}>
            Pending invitations
          </Typography>
          {invitations.length === 0 ? (
            <Typography sx={{ color: "text.secondary", fontSize: 12 }}>
              No pending invitations.
            </Typography>
          ) : null}
          <Box sx={{ display: "grid", gap: 0.8 }}>
            {invitations.map((invitation) => (
              <Box
                key={invitation.id}
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 1,
                  px: 1,
                  py: 0.8,
                }}
              >
                <Box>
                  <Typography sx={{ fontSize: 13 }}>{invitation.email}</Typography>
                  <Typography sx={{ fontSize: 11, color: "text.secondary" }}>
                    Role: {invitation.role}
                  </Typography>
                </Box>
                <Chip
                  label={invitation.status}
                  size="small"
                  color={statusColorByName[invitation.status] || "default"}
                />
              </Box>
            ))}
          </Box>
        </Box>

        <Divider sx={{ my: 2 }} />

        <Box sx={{ mb: 2 }}>
          <Typography sx={{ mb: 0.8, fontSize: 16, fontWeight: 600 }}>
            Subscription &amp; Plan
          </Typography>
          <Paper
            variant="outlined"
            sx={{ p: 1.2, borderRadius: 1.1, display: "grid", gap: 0.8, maxWidth: 560 }}
          >
            <Typography sx={{ fontSize: 14 }}>
              Current plan: <strong>{planName}</strong>
            </Typography>
            <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
              Units used: {unitCount}/{maxUnits || 0}
            </Typography>
            <Button
              variant="outlined"
              size="small"
              disabled
              sx={{ width: "fit-content" }}
              title="Plan upgrades are not yet enabled"
            >
              Upgrade
            </Button>
            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
              Contact us for enterprise pricing.
            </Typography>
          </Paper>
        </Box>

        <Divider sx={{ my: 2 }} />

        <Box sx={{ mb: 2 }}>
          <Typography sx={{ mb: 0.8, fontSize: 16, fontWeight: 600 }}>
            Stripe Connect Setup
          </Typography>
          <Paper
            variant="outlined"
            sx={{ p: 1.2, borderRadius: 1.1, display: "grid", gap: 0.8, maxWidth: 760 }}
          >
            <Typography sx={{ fontSize: 14 }}>
              Connected: <strong>{connectStatus?.connected ? "Yes" : "No"}</strong>
            </Typography>
            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
              Charges enabled: {connectStatus?.charges_enabled ? "Yes" : "No"}
            </Typography>
            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
              Details submitted: {connectStatus?.details_submitted ? "Yes" : "No"}
            </Typography>
            <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap" }}>
              {connectStatus?.connected ? (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={handleOpenStripeDashboard}
                  disabled={connectLoading}
                >
                  Open Stripe Dashboard
                </Button>
              ) : (
                <Button
                  size="small"
                  variant="contained"
                  onClick={handleConnect}
                  disabled={connectLoading}
                  sx={{ background: `linear-gradient(90deg, ${accent}, ${accent}d9)`, color: "#fff" }}
                >
                  {connectLoading ? <CircularProgress size={16} /> : "Connect Stripe"}
                </Button>
              )}
            </Box>
            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
              Use Stripe Connect to accept paid payments from tenants.
            </Typography>
          </Paper>
        </Box>

        <Divider sx={{ my: 2 }} />

        <Box>
          <Typography sx={{ mb: 0.8, fontSize: 16, fontWeight: 600 }}>
            Notification Preferences
          </Typography>
          <Paper
            variant="outlined"
            sx={{ p: 1.2, borderRadius: 1.1, display: "grid", gap: 0.5, maxWidth: 560 }}
          >
            {Object.entries(NOTIFICATION_LABELS).map(([key, label]) => (
              <FormControlLabel
                key={key}
                control={
                  <Switch
                    checked={Boolean(notificationPreferences[key])}
                    onChange={handleNotificationChange(key)}
                    size="small"
                  />
                }
                label={
                  <Typography sx={{ fontSize: 13 }}>
                    {label}
                  </Typography>
                }
              />
            ))}
            <Box sx={{ mt: 0.4 }}>
              <Button size="small" variant="contained" onClick={saveNotificationPreferences}>
                Save notification preferences
              </Button>
            </Box>
            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
              Placeholders are stored locally for this beta.
            </Typography>
          </Paper>
        </Box>
      </Paper>

      <Snackbar
        open={feedback.open}
        autoHideDuration={2800}
        onClose={() => setFeedback((current) => ({ ...current, open: false }))}
        message={feedback.message}
      />
    </Box>
  );
}

export default OrgSettings;

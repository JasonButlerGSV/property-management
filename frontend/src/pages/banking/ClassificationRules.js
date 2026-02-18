import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useUser } from "../../services/userContext";
import {
  createBankingRule,
  deleteBankingRule,
  extractList,
  getAccountingCategories,
  getBankingRules,
  runBankingAutoClassify,
  updateBankingRule,
} from "../../services/api";

const initialForm = {
  pattern: "",
  match_type: "contains",
  category: "",
  is_active: true,
};

export default function ClassificationRules() {
  const { role } = useUser();
  const [rules, setRules] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState("");
  const [form, setForm] = useState(initialForm);

  const categoryOptions = useMemo(
    () =>
      extractList(categories).filter(
        (category) => category && category.is_active !== false && category.is_header !== true
      ),
    [categories]
  );

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [rulesResponse, categoriesResponse] = await Promise.all([
        getBankingRules(),
        getAccountingCategories({ tree: false }),
      ]);
      setRules(Array.isArray(rulesResponse.data) ? rulesResponse.data : []);
      setCategories(categoriesResponse.data);
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to load classification rules.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateDialog = () => {
    setEditingRuleId("");
    setForm(initialForm);
    setDialogOpen(true);
  };

  const openEditDialog = (rule) => {
    setEditingRuleId(String(rule.id));
    setForm({
      pattern: rule.pattern || rule.match_value || "",
      match_type: rule.match_type || "contains",
      category: String(rule.category || ""),
      is_active: rule.is_active !== false,
    });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (saving) return;
    setDialogOpen(false);
    setEditingRuleId("");
    setForm(initialForm);
  };

  const onSave = async () => {
    setSaving(true);
    setError("");
    try {
      const payload = {
        pattern: form.pattern.trim(),
        match_value: form.pattern.trim(),
        match_type: form.match_type,
        match_field: "description",
        category: Number(form.category),
        is_active: form.is_active,
      };
      if (editingRuleId) {
        await updateBankingRule(editingRuleId, payload);
      } else {
        await createBankingRule(payload);
      }
      setMessage(editingRuleId ? "Rule updated." : "Rule created.");
      closeDialog();
      await loadData();
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to save rule.");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (ruleId) => {
    const confirmed = window.confirm("Delete this rule?");
    if (!confirmed) return;
    try {
      await deleteBankingRule(ruleId);
      setMessage("Rule deleted.");
      await loadData();
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to delete rule.");
    }
  };

  const onRunRules = async () => {
    try {
      const response = await runBankingAutoClassify();
      setMessage(
        `Classified ${response?.data?.classified || 0} transactions. Remaining pending: ${
          response?.data?.remaining || 0
        }.`
      );
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to run rules.");
    }
  };

  if (role !== "admin") {
    return (
      <Paper sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Banking is available to landlord accounts only.
        </Typography>
      </Paper>
    );
  }

  return (
    <Box>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1.5} sx={{ mb: 2 }}>
        <Box>
          <Typography sx={{ fontSize: 24, fontWeight: 700 }}>Classification Rules</Typography>
          <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
            Auto-categorize transactions using text patterns.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={onRunRules}>
            Run All Rules
          </Button>
          <Button variant="contained" onClick={openCreateDialog}>
            Add Rule
          </Button>
        </Stack>
      </Stack>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {message ? <Alert severity="info" sx={{ mb: 2 }}>{message}</Alert> : null}

      <Paper sx={{ overflowX: "auto" }}>
        {loading ? (
          <Box sx={{ p: 2 }}>
            <Typography sx={{ color: "text.secondary" }}>Loading rules...</Typography>
          </Box>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Pattern</TableCell>
                <TableCell>Match Type</TableCell>
                <TableCell>Category</TableCell>
                <TableCell align="right">Times Used</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rules.map((rule) => (
                <TableRow key={rule.id} hover>
                  <TableCell>{rule.pattern || rule.match_value}</TableCell>
                  <TableCell>{rule.match_type}</TableCell>
                  <TableCell>{rule.category_name || rule.category}</TableCell>
                  <TableCell align="right">{rule.times_used || 0}</TableCell>
                  <TableCell>{rule.is_active ? "Active" : "Inactive"}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.75}>
                      <Button size="small" onClick={() => openEditDialog(rule)}>
                        Edit
                      </Button>
                      <Button size="small" color="error" onClick={() => onDelete(rule.id)}>
                        Delete
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
              {!rules.length ? (
                <TableRow>
                  <TableCell colSpan={6}>
                    <Typography sx={{ color: "text.secondary", py: 0.75 }}>
                      No rules yet.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>{editingRuleId ? "Edit Rule" : "Add Rule"}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5} sx={{ mt: 0.5 }}>
            <TextField
              label="Pattern"
              value={form.pattern}
              onChange={(event) => setForm((prev) => ({ ...prev, pattern: event.target.value }))}
              fullWidth
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Match Type</InputLabel>
              <Select
                label="Match Type"
                value={form.match_type}
                onChange={(event) => setForm((prev) => ({ ...prev, match_type: event.target.value }))}
              >
                <MenuItem value="contains">Contains</MenuItem>
                <MenuItem value="starts_with">Starts With</MenuItem>
                <MenuItem value="exact">Exact</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small" fullWidth>
              <InputLabel>Category</InputLabel>
              <Select
                label="Category"
                value={form.category}
                onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
              >
                <MenuItem value="">Select category</MenuItem>
                {categoryOptions.map((category) => (
                  <MenuItem key={category.id} value={String(category.id)}>
                    {category.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" fullWidth>
              <InputLabel>Status</InputLabel>
              <Select
                label="Status"
                value={form.is_active ? "active" : "inactive"}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, is_active: event.target.value === "active" }))
                }
              >
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="inactive">Inactive</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Cancel</Button>
          <Button
            variant="contained"
            onClick={onSave}
            disabled={saving || !form.pattern.trim() || !form.category}
          >
            {saving ? "Saving..." : "Save Rule"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}


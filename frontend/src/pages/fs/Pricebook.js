import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Chip,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import MoreVert from "@mui/icons-material/MoreVert";
import Search from "@mui/icons-material/Search";
import {
  createPricebookCategory,
  createPricebookItem,
  deletePricebookCategory,
  deletePricebookItem,
  getPricebookCategories,
  getPricebookItems,
  updatePricebookCategory,
  updatePricebookItem,
} from "../../services/api";

const ACCENT = "#7c5cfc";
const ALL_CATEGORIES_ID = "all";
const UNCATEGORIZED_ID = "uncategorized";

const UNIT_TYPE_OPTIONS = [
  { value: "each", label: "Each" },
  { value: "hour", label: "Hour" },
  { value: "sqft", label: "Sq Ft" },
  { value: "linear_ft", label: "Linear Ft" },
  { value: "flat", label: "Flat Rate" },
];

const EMPTY_ITEM_FORM = {
  name: "",
  description: "",
  sku: "",
  category: "",
  unit_type: "each",
  unit_price: "",
  cost: "",
  tax_rate: "",
  is_taxable: true,
  is_active: true,
};

const EMPTY_CATEGORY_FORM = {
  name: "",
  description: "",
  sort_order: "",
};

const parseList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const normalize = (value) => `${value || ""}`.trim().toLowerCase();
const toId = (value) => {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "object") return `${value.id || ""}`;
  return `${value}`;
};

const formatCurrency = (value) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "$0.00";
  return parsed.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const formatPercent = (value) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "0.0%";
  return `${parsed.toFixed(1)}%`;
};

const parseNum = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseApiError = (error) => {
  const data = error?.response?.data;
  if (!data) return "Request failed.";
  if (typeof data === "string") return data;
  if (typeof data.detail === "string") return data.detail;
  const candidate = Object.values(data).find((entry) =>
    typeof entry === "string" || (Array.isArray(entry) && typeof entry[0] === "string")
  );
  if (typeof candidate === "string") return candidate;
  if (Array.isArray(candidate) && typeof candidate[0] === "string") return candidate[0];
  return "Request failed.";
};

function FSPricebook() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORIES_ID);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);

  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [itemForm, setItemForm] = useState(EMPTY_ITEM_FORM);
  const [itemFormErrors, setItemFormErrors] = useState({});
  const [editingItem, setEditingItem] = useState(null);
  const [savingItem, setSavingItem] = useState(false);
  const [deletingItemId, setDeletingItemId] = useState("");
  const [updatingItemId, setUpdatingItemId] = useState("");

  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState(EMPTY_CATEGORY_FORM);
  const [categoryFormErrors, setCategoryFormErrors] = useState({});
  const [editingCategory, setEditingCategory] = useState(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryMenuAnchor, setCategoryMenuAnchor] = useState(null);
  const [categoryMenuTarget, setCategoryMenuTarget] = useState(null);

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const showSnackbar = useCallback((message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  }, []);

  const closeSnackbar = useCallback(() => {
    setSnackbar((prev) => ({ ...prev, open: false }));
  }, []);

  const loadPricebook = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [categoryResponse, itemResponse] = await Promise.all([
        getPricebookCategories(),
        getPricebookItems(),
      ]);
      setCategories(parseList(categoryResponse.data || categoryResponse));
      setItems(parseList(itemResponse.data || itemResponse));
    } catch (loadError) {
      console.error(loadError);
      setError("Unable to load pricebook.");
      setCategories([]);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPricebook();
  }, [loadPricebook]);

  const countsByCategory = useMemo(() => {
    return items.reduce((map, item) => {
      const categoryId = item?.category ? toId(item.category) : "";
      map[categoryId] = (map[categoryId] || 0) + 1;
      return map;
    }, {});
  }, [items]);

  const categoryRows = useMemo(() => {
    const sorted = [...categories].sort((a, b) => {
      const byOrder = Number(a.sort_order || 0) - Number(b.sort_order || 0);
      if (byOrder !== 0) return byOrder;
      return normalize(a.name).localeCompare(normalize(b.name));
    });
    return [
      { id: ALL_CATEGORIES_ID, name: "All Items", count: items.length, fixed: true },
      { id: UNCATEGORIZED_ID, name: "Uncategorized", count: countsByCategory[""] || 0, fixed: true },
      ...sorted.map((category) => ({
        ...category,
        id: toId(category.id),
        count: countsByCategory[toId(category.id)] ?? Number(category.item_count || 0),
      })),
    ];
  }, [categories, countsByCategory, items.length]);

  const categoryMap = useMemo(() => {
    const map = new Map();
    categories.forEach((category) => map.set(toId(category.id), category.name));
    return map;
  }, [categories]);

  const rows = useMemo(() => {
    let rows = [...items];
    const normalizedCategory = normalize(selectedCategory);

    if (normalizedCategory !== ALL_CATEGORIES_ID) {
      if (normalizedCategory === UNCATEGORIZED_ID) {
        rows = rows.filter((item) => !item.category);
      } else {
        rows = rows.filter((item) => toId(item.category) === selectedCategory);
      }
    }

    const term = normalize(searchTerm);
    if (term) {
      rows = rows.filter((item) => {
        const target = [item.name, item.sku, item.description].map(normalize).join(" ");
        return target.includes(term);
      });
    }
    return rows;
  }, [items, searchTerm, selectedCategory]);

  const openCategoryMenu = (event, category) => {
    event.stopPropagation();
    setCategoryMenuAnchor(event.currentTarget);
    setCategoryMenuTarget(category);
  };

  const closeCategoryMenu = () => {
    setCategoryMenuAnchor(null);
    setCategoryMenuTarget(null);
  };

  const closeItemDialog = () => {
    setItemDialogOpen(false);
    setEditingItem(null);
    setItemForm(EMPTY_ITEM_FORM);
    setItemFormErrors({});
  };

  const openCreateItem = () => {
    setEditingItem(null);
    setItemFormErrors({});
    setItemForm({
      ...EMPTY_ITEM_FORM,
      category:
        selectedCategory !== ALL_CATEGORIES_ID && selectedCategory !== UNCATEGORIZED_ID
          ? selectedCategory
          : "",
    });
    setItemDialogOpen(true);
  };

  const openEditItem = (item) => {
    setEditingItem(item);
    setItemFormErrors({});
    setItemForm({
      name: item.name || "",
      description: item.description || "",
      sku: item.sku || "",
      category: item.category ? toId(item.category) : "",
      unit_type: item.unit_type || "each",
      unit_price: item.unit_price === 0 ? "0" : `${item.unit_price || ""}`,
      cost: item.cost === 0 ? "0" : `${item.cost || ""}`,
      tax_rate: item.tax_rate === 0 ? "0" : `${item.tax_rate || ""}`,
      is_taxable: Boolean(item.is_taxable),
      is_active: Boolean(item.is_active),
    });
    setItemDialogOpen(true);
  };

  const submitItem = async () => {
    const errors = {};
    if (!normalize(itemForm.name)) errors.name = "Name is required.";
    if (!UNIT_TYPE_OPTIONS.some((option) => option.value === itemForm.unit_type))
      errors.unit_type = "Invalid unit type.";
    if (Object.keys(errors).length) {
      setItemFormErrors(errors);
      return;
    }

    setSavingItem(true);
    setItemFormErrors({});
    try {
      const payload = {
        name: itemForm.name.trim(),
        description: itemForm.description.trim(),
        sku: itemForm.sku.trim(),
        category: itemForm.category || null,
        unit_type: itemForm.unit_type,
        unit_price: parseNum(itemForm.unit_price),
        cost: parseNum(itemForm.cost),
        tax_rate: parseNum(itemForm.tax_rate),
        is_taxable: Boolean(itemForm.is_taxable),
        is_active: Boolean(itemForm.is_active),
      };

      if (editingItem?.id) {
        await updatePricebookItem(editingItem.id, payload);
        showSnackbar("Pricebook item updated.");
      } else {
        await createPricebookItem(payload);
        showSnackbar("Pricebook item created.");
      }

      await loadPricebook();
      closeItemDialog();
    } catch (submitError) {
      const message = parseApiError(submitError);
      setItemFormErrors({ general: message });
      showSnackbar(message, "error");
      console.error(submitError);
    } finally {
      setSavingItem(false);
    }
  };

  const deleteItem = async (item) => {
    const label = item.name || `Item ${item.id}`;
    if (!window.confirm(`Delete ${label}?`)) return;
    setDeletingItemId(String(item.id));
    try {
      await deletePricebookItem(item.id);
      await loadPricebook();
      showSnackbar("Pricebook item deleted.");
    } catch (submitError) {
      const message = parseApiError(submitError);
      showSnackbar(message, "error");
      console.error(submitError);
    } finally {
      setDeletingItemId("");
    }
  };

  const toggleItemStatus = async (item, isActive) => {
    setUpdatingItemId(String(item.id));
    try {
      await updatePricebookItem(item.id, { is_active: isActive });
      await loadPricebook();
    } catch (submitError) {
      const message = parseApiError(submitError);
      showSnackbar(message, "error");
      console.error(submitError);
    } finally {
      setUpdatingItemId("");
    }
  };

  const closeCategoryDialog = () => {
    setCategoryDialogOpen(false);
    setEditingCategory(null);
    setCategoryForm(EMPTY_CATEGORY_FORM);
    setCategoryFormErrors({});
  };

  const openCreateCategory = () => {
    setEditingCategory(null);
    setCategoryFormErrors({});
    setCategoryForm(EMPTY_CATEGORY_FORM);
    setCategoryDialogOpen(true);
  };

  const openEditCategory = (category) => {
    setEditingCategory(category);
    setCategoryFormErrors({});
    setCategoryForm({
      name: category.name || "",
      description: category.description || "",
      sort_order: category.sort_order === 0 ? "0" : `${category.sort_order || ""}`,
    });
    setCategoryDialogOpen(true);
  };

  const submitCategory = async () => {
    const errors = {};
    if (!normalize(categoryForm.name)) errors.name = "Name is required.";
    if (Object.keys(errors).length) {
      setCategoryFormErrors(errors);
      return;
    }

    setSavingCategory(true);
    setCategoryFormErrors({});
    try {
      const payload = {
        name: categoryForm.name.trim(),
        description: categoryForm.description.trim(),
        sort_order: parseNum(categoryForm.sort_order, 0),
      };

      if (editingCategory?.id) {
        await updatePricebookCategory(editingCategory.id, payload);
        showSnackbar("Pricebook category updated.");
      } else {
        await createPricebookCategory(payload);
        showSnackbar("Pricebook category created.");
      }

      await loadPricebook();
      closeCategoryDialog();
    } catch (submitError) {
      const message = parseApiError(submitError);
      setCategoryFormErrors({ general: message });
      showSnackbar(message, "error");
      console.error(submitError);
    } finally {
      setSavingCategory(false);
    }
  };

  const deleteCategory = async (category) => {
    const label = category.name || `Category ${category.id}`;
    if (!window.confirm(`Delete ${label}?`)) return;
    try {
      await deletePricebookCategory(category.id);
      if (selectedCategory === toId(category.id)) setSelectedCategory(ALL_CATEGORIES_ID);
      await loadPricebook();
      showSnackbar("Pricebook category deleted.");
    } catch (submitError) {
      const message = parseApiError(submitError);
      showSnackbar(message, "error");
      console.error(submitError);
    }
    closeCategoryMenu();
  };

  const handleCategoryAction = (action) => {
    if (!categoryMenuTarget) return;
    if (action === "edit") openEditCategory(categoryMenuTarget);
    if (action === "delete") deleteCategory(categoryMenuTarget);
    closeCategoryMenu();
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2, pb: 2 }}>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: { xs: "flex-start", md: "center" },
          gap: 2,
          flexDirection: { xs: "column", md: "row" },
        }}
      >
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary" }}>
            Pricebook
          </Typography>
          <Typography sx={{ color: "text.secondary", fontSize: 14 }}>
            Manage your service catalog, pricing, and materials
          </Typography>
        </Box>

        <Stack direction="row" spacing={1}>
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={openCreateItem}
            sx={{ backgroundColor: ACCENT, textTransform: "none", "&:hover": { backgroundColor: "#6749d6" } }}
          >
            + Add Item
          </Button>
          <Button
            variant="outlined"
            onClick={openCreateCategory}
            sx={{ textTransform: "none", borderColor: "rgba(255,255,255,0.45)" }}
          >
            + Add Category
          </Button>
        </Stack>
      </Box>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <Box sx={{ display: "flex", gap: 2, alignItems: "stretch", flexDirection: { xs: "column", md: "row" } }}>
        <Paper
          sx={{
            width: { xs: "100%", md: 250 },
            flexShrink: 0,
            p: 2,
            border: "1px solid rgba(255,255,255,0.08)",
            bgcolor: "rgba(255,255,255,0.03)",
          }}
        >
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            Categories
          </Typography>
          <Stack spacing={1} sx={{ mt: 1.5 }}>
            {loading ? (
              <Box sx={{ py: 2, display: "flex", justifyContent: "center" }}>
                <CircularProgress size={20} />
              </Box>
            ) : (
              categoryRows.map((category) => (
                <Box
                  key={category.id}
                  onClick={() => setSelectedCategory(category.id)}
                  sx={{
                    border: `1px solid ${
                      selectedCategory === category.id
                        ? "rgba(124,92,252,0.45)"
                        : "rgba(255,255,255,0.08)"
                    }`,
                    borderRadius: 1.5,
                    p: 1,
                    minHeight: 52,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 1,
                    cursor: "pointer",
                    backgroundColor:
                      selectedCategory === category.id ? "rgba(124,92,252,0.12)" : "rgba(255,255,255,0.02)",
                    "&:hover": {
                      borderColor: "rgba(124,92,252,0.35)",
                      backgroundColor: "rgba(124,92,252,0.08)",
                    },
                  }}
                >
                  <Box>
                    <Typography sx={{ fontWeight: 600, color: "text.primary" }}>
                      {category.name}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary", mt: 0.25, display: "block" }}>
                      {category.count} items
                    </Typography>
                  </Box>
                  {!category.fixed ? (
                    <IconButton
                      size="small"
                      onClick={(event) => openCategoryMenu(event, category)}
                      sx={{ color: "text.secondary" }}
                    >
                      <MoreVert fontSize="small" />
                    </IconButton>
                  ) : null}
                </Box>
              ))
            )}
          </Stack>
        </Paper>

        <Paper
          sx={{
            flex: 1,
            minWidth: 0,
            border: "1px solid rgba(255,255,255,0.08)",
            bgcolor: "rgba(255,255,255,0.03)",
            p: 2,
          }}
        >
          <TextField
            fullWidth
            size="small"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search name, SKU, or description..."
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            }}
          />

          <TableContainer sx={{ mt: 1.5 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>SKU</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Unit Type</TableCell>
                  <TableCell align="right">Price</TableCell>
                  <TableCell align="right">Cost</TableCell>
                  <TableCell align="right">Margin %</TableCell>
                  <TableCell align="right">Tax Rate</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={10} align="center" sx={{ py: 6 }}>
                      <CircularProgress size={22} />
                    </TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} align="center" sx={{ py: 4, color: "text.secondary" }}>
                      {searchTerm ? "No matching items found." : "No items found."}
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((item) => (
                    <TableRow key={item.id} hover>
                      <TableCell>
                        <Typography sx={{ color: "text.primary", fontWeight: 600 }}>{item.name || "Untitled"}</Typography>
                        {item.description ? (
                          <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
                            {item.description}
                          </Typography>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={item.sku || "—"}
                          sx={{
                            fontFamily: "monospace",
                            backgroundColor: "rgba(124,92,252,0.16)",
                            color: "#ddd6fe",
                          }}
                        />
                      </TableCell>
                      <TableCell>{item.category_name || categoryMap.get(toId(item.category)) || "Uncategorized"}</TableCell>
                      <TableCell>{item.unit_type || "-"}</TableCell>
                      <TableCell align="right">{formatCurrency(item.unit_price)}</TableCell>
                      <TableCell align="right">{formatCurrency(item.cost)}</TableCell>
                      <TableCell align="right" sx={{ color: Number(item.margin) >= 0 ? "#22c55e" : "#ef4444" }}>
                        {formatPercent(item.margin)}
                      </TableCell>
                      <TableCell align="right">{formatPercent(item.tax_rate)}</TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Switch
                            size="small"
                            checked={Boolean(item.is_active)}
                            onChange={(event) => toggleItemStatus(item, event.target.checked)}
                            disabled={updatingItemId === String(item.id)}
                          />
                          <Typography variant="caption" sx={{ color: item.is_active ? "#22c55e" : "text.secondary" }}>
                            {item.is_active ? "Active" : "Inactive"}
                          </Typography>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5}>
                          <IconButton size="small" onClick={() => openEditItem(item)}>
                            <EditIcon />
                          </IconButton>
                          <IconButton
                            size="small"
                            disabled={deletingItemId === String(item.id)}
                            onClick={() => deleteItem(item)}
                          >
                            <DeleteIcon />
                          </IconButton>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      </Box>

      <Dialog open={itemDialogOpen} onClose={closeItemDialog} fullWidth maxWidth="md">
        <DialogTitle>{editingItem ? "Edit Item" : "Add Item"}</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Stack spacing={1.5}>
            <TextField
              size="small"
              label="Name"
              value={itemForm.name}
              onChange={(event) => setItemForm((previous) => ({ ...previous, name: event.target.value }))}
              error={Boolean(itemFormErrors.name)}
              helperText={itemFormErrors.name}
            />
            <TextField
              size="small"
              label="Description"
              multiline
              minRows={2}
              value={itemForm.description}
              onChange={(event) => setItemForm((previous) => ({ ...previous, description: event.target.value }))}
            />
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
              <TextField
                size="small"
                label="SKU"
                value={itemForm.sku}
                onChange={(event) => setItemForm((previous) => ({ ...previous, sku: event.target.value }))}
              />
              <FormControl fullWidth size="small">
                <Select
                  value={itemForm.category}
                  onChange={(event) => setItemForm((previous) => ({ ...previous, category: event.target.value }))}
                  displayEmpty
                >
                  <MenuItem value="">Uncategorized</MenuItem>
                  {categories.map((category) => (
                    <MenuItem key={category.id} value={String(category.id)}>
                      {category.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1.5 }}>
              <FormControl size="small" fullWidth error={Boolean(itemFormErrors.unit_type)}>
                <Select
                  value={itemForm.unit_type}
                  onChange={(event) => setItemForm((previous) => ({ ...previous, unit_type: event.target.value }))}
                >
                  {UNIT_TYPE_OPTIONS.map((option) => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  ))}
                </Select>
                {itemFormErrors.unit_type ? (
                  <Typography variant="caption" sx={{ color: "#f87171", mt: 0.5, display: "block" }}>
                    {itemFormErrors.unit_type}
                  </Typography>
                ) : null}
              </FormControl>
              <TextField
                size="small"
                label="Unit Price"
                type="number"
                value={itemForm.unit_price}
                onChange={(event) => setItemForm((previous) => ({ ...previous, unit_price: event.target.value }))}
                InputProps={{ inputProps: { min: 0, step: "0.01" } }}
              />
              <TextField
                size="small"
                label="Cost"
                type="number"
                value={itemForm.cost}
                onChange={(event) => setItemForm((previous) => ({ ...previous, cost: event.target.value }))}
                InputProps={{ inputProps: { min: 0, step: "0.01" } }}
              />
            </Box>
            <TextField
              size="small"
              label="Tax Rate %"
              type="number"
              value={itemForm.tax_rate}
              onChange={(event) => setItemForm((previous) => ({ ...previous, tax_rate: event.target.value }))}
              InputProps={{ inputProps: { min: 0, max: 100, step: "0.01" } }}
            />
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={Boolean(itemForm.is_taxable)}
                    onChange={(event) => setItemForm((previous) => ({ ...previous, is_taxable: event.target.checked }))}
                  />
                }
                label="Is Taxable"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={Boolean(itemForm.is_active)}
                    onChange={(event) => setItemForm((previous) => ({ ...previous, is_active: event.target.checked }))}
                  />
                }
                label="Is Active"
              />
            </Box>
            {itemFormErrors.general ? (
              <Alert severity="error" sx={{ mt: 0.5 }}>
                {itemFormErrors.general}
              </Alert>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeItemDialog}>Cancel</Button>
          <Button
            variant="contained"
            sx={{ backgroundColor: ACCENT, textTransform: "none" }}
            onClick={submitItem}
            disabled={savingItem}
          >
            {savingItem ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {editingItem ? "Save Item" : "Add Item"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={categoryDialogOpen} onClose={closeCategoryDialog} fullWidth maxWidth="sm">
        <DialogTitle>{editingCategory ? "Edit Category" : "Add Category"}</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Stack spacing={1.5}>
            <TextField
              size="small"
              label="Name"
              value={categoryForm.name}
              onChange={(event) => setCategoryForm((previous) => ({ ...previous, name: event.target.value }))}
              error={Boolean(categoryFormErrors.name)}
              helperText={categoryFormErrors.name}
            />
            <TextField
              size="small"
              label="Description"
              multiline
              minRows={2}
              value={categoryForm.description}
              onChange={(event) => setCategoryForm((previous) => ({ ...previous, description: event.target.value }))}
            />
            <TextField
              size="small"
              label="Sort Order"
              type="number"
              value={categoryForm.sort_order}
              onChange={(event) => setCategoryForm((previous) => ({ ...previous, sort_order: event.target.value }))}
              InputProps={{ inputProps: { min: 0, step: "1" } }}
            />
            {categoryFormErrors.general ? (
              <Alert severity="error" sx={{ mt: 0.5 }}>{categoryFormErrors.general}</Alert>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeCategoryDialog}>Cancel</Button>
          <Button
            variant="contained"
            sx={{ backgroundColor: ACCENT, textTransform: "none" }}
            onClick={submitCategory}
            disabled={savingCategory}
          >
            {savingCategory ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {editingCategory ? "Save Category" : "Add Category"}
          </Button>
        </DialogActions>
      </Dialog>

      <Menu
        anchorEl={categoryMenuAnchor}
        open={Boolean(categoryMenuAnchor)}
        onClose={closeCategoryMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      >
        <MenuItem onClick={() => handleCategoryAction("edit")}>
          Edit
        </MenuItem>
        <MenuItem onClick={() => handleCategoryAction("delete")}>Delete</MenuItem>
      </Menu>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={2400}
        onClose={closeSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert severity={snackbar.severity} onClose={closeSnackbar} variant="filled">
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default FSPricebook;

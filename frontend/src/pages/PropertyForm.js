// DEPRECATED: Property create/edit now handled by PropertyDialog in PropertyList
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
  FormHelperText,
  InputLabel,
  MenuItem,
  Paper,
  IconButton,
  Select,
  Snackbar,
  TextField,
  Typography,
} from "@mui/material";
import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";
import CloseIcon from "@mui/icons-material/Close";
import { createProperty, deletePropertyPhoto, getProperty, getPropertyPhotos, updateProperty, uploadPropertyPhoto } from "../services/api";

const initialValues = {
  name: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  zip_code: "",
  property_type: "",
  description: "",
};

function PropertyForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEditMode = Boolean(id);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(isEditMode);
  const [submitting, setSubmitting] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success",
  });

  const parseApiErrors = (error) => {
    const detail = error?.response?.data;
    if (!detail || typeof detail !== "object") {
      return { __all__: "Unable to save property." };
    }
    const fieldErrors = {};
    Object.entries(detail).forEach(([key, value]) => {
      if (typeof value === "string") {
        fieldErrors[key] = value;
      } else if (Array.isArray(value)) {
        fieldErrors[key] = value.join(" ");
      } else if (typeof value === "object") {
        fieldErrors[key] = JSON.stringify(value);
      }
    });
    return Object.keys(fieldErrors).length > 0 ? fieldErrors : { __all__: "Unable to save property." };
  };

  useEffect(() => {
    if (!isEditMode) {
      return;
    }
    const loadProperty = async () => {
      try {
        const response = await getProperty(id);
        setValues({
          ...initialValues,
          ...response.data,
        });
      } catch (err) {
        setSnackbar({
          open: true,
          message: "Unable to load property details.",
          severity: "error",
        });
      } finally {
        setLoading(false);
      }
    };
    loadProperty();
  }, [id, isEditMode]);

  useEffect(() => {
    if (!isEditMode || !id) {
      return;
    }
    const loadPhotos = async () => {
      try {
        setPhotosLoading(true);
        const res = await getPropertyPhotos(id);
        setPhotos(Array.isArray(res.data) ? res.data : res.data?.results || []);
      } catch (err) {
        setPhotos([]);
      } finally {
        setPhotosLoading(false);
      }
    };
    loadPhotos();
  }, [id, isEditMode]);

  const validate = () => {
    const nextErrors = {};
    const requiredFields = [
      "name",
      "address_line1",
      "city",
      "state",
      "zip_code",
      "property_type",
    ];
    requiredFields.forEach((field) => {
      if (!String(values[field] || "").trim()) {
        nextErrors[field] = "This field is required.";
      }
    });
    return nextErrors;
  };

  const handleChange = (field) => (event) => {
    const nextValue = event.target.value;
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    try {
      setSubmitting(true);
      const payload = {
        ...values,
        name: values.name.trim(),
        address_line1: values.address_line1.trim(),
        city: values.city.trim(),
        state: values.state.trim(),
        zip_code: values.zip_code.trim(),
      };
      if (isEditMode) {
        await updateProperty(id, payload);
      } else {
        await createProperty(payload);
      }
      navigate("/properties", {
        state: {
          snackbar: {
            message: isEditMode
              ? "Property updated successfully."
              : "Property created successfully.",
            severity: "success",
          },
        },
      });
    } catch (err) {
      const fieldErrors = parseApiErrors(err);
      setErrors((prev) => ({ ...prev, ...fieldErrors }));
      setSnackbar({
        open: true,
        message: fieldErrors.__all__ || "Unable to save property.",
        severity: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhotoUpload = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) {
      return;
    }
    try {
      setPhotoUploading(true);
      for (const file of files) {
        await uploadPropertyPhoto(id, file);
      }
      const res = await getPropertyPhotos(id);
      setPhotos(Array.isArray(res.data) ? res.data : res.data?.results || []);
      setSnackbar({ open: true, message: "Photos uploaded.", severity: "success" });
    } catch (err) {
      setSnackbar({ open: true, message: "Failed to upload photos.", severity: "error" });
    } finally {
      setPhotoUploading(false);
    }
  };

  const handlePhotoDelete = async (photoId) => {
    try {
      await deletePropertyPhoto(photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      setSnackbar({ open: true, message: "Photo deleted.", severity: "success" });
    } catch (err) {
      setSnackbar({ open: true, message: "Failed to delete photo.", severity: "error" });
    }
  };

  return (
    <Box>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 2 }}>
        {isEditMode ? "Edit Property" : "Add Property"}
      </Typography>
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 2.2 }}>
        Properties &gt; {isEditMode ? "Edit" : "Add New"}
      </Typography>
      {loading ? (
        <Typography>Loading...</Typography>
      ) : (
        <>
          <Paper
            component="form"
            onSubmit={handleSubmit}
            sx={{ p: 3, borderRadius: 1, bgcolor: "background.paper", maxWidth: 600 }}
          >
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 2 }}>
              <Box sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }}>
                <TextField
                  fullWidth
                  label="Name"
                  variant="outlined"
                  value={values.name}
                  onChange={handleChange("name")}
                  error={Boolean(errors.name)}
                  helperText={errors.name}
                  required
                />
              </Box>
              <Box sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }}>
                <FormControl fullWidth error={Boolean(errors.property_type)} required>
                  <InputLabel>Property Type</InputLabel>
                  <Select
                    label="Property Type"
                    value={values.property_type}
                    onChange={handleChange("property_type")}
                  >
                    <MenuItem value="residential">Residential</MenuItem>
                    <MenuItem value="commercial">Commercial</MenuItem>
                  </Select>
                  {errors.property_type ? <FormHelperText>{errors.property_type}</FormHelperText> : null}
                </FormControl>
              </Box>
              <Box sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }}>
                <TextField
                  fullWidth
                  label="Address Line 1"
                  variant="outlined"
                  value={values.address_line1}
                  onChange={handleChange("address_line1")}
                  error={Boolean(errors.address_line1)}
                  helperText={errors.address_line1}
                  required
                />
              </Box>
              <Box sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }}>
                <TextField
                  fullWidth
                  label="Address Line 2"
                  variant="outlined"
                  value={values.address_line2}
                  onChange={handleChange("address_line2")}
                />
              </Box>
              <Box sx={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 2 }}>
                <TextField
                  fullWidth
                  label="City"
                  variant="outlined"
                  value={values.city}
                  onChange={handleChange("city")}
                  error={Boolean(errors.city)}
                  helperText={errors.city}
                  required
                />
                <TextField
                  fullWidth
                  label="State"
                  variant="outlined"
                  value={values.state}
                  onChange={handleChange("state")}
                  error={Boolean(errors.state)}
                  helperText={errors.state}
                  required
                />
                <TextField
                  fullWidth
                  label="Zip Code"
                  variant="outlined"
                  value={values.zip_code}
                  onChange={handleChange("zip_code")}
                  error={Boolean(errors.zip_code)}
                  helperText={errors.zip_code}
                  required
                />
              </Box>
              <Box sx={{ gridColumn: "1 / -1" }}>
                <TextField
                  fullWidth
                  label="Description"
                  variant="outlined"
                  value={values.description}
                  onChange={handleChange("description")}
                  multiline
                  minRows={4}
                />
              </Box>
            </Box>
            <Box sx={{ mt: 2, display: "flex", gap: 1.2, justifyContent: "flex-end" }}>
              <Button variant="text" onClick={() => navigate("/properties")} sx={{ color: "text.secondary" }}>
                Cancel
              </Button>
              <Button type="submit" variant="contained" disabled={submitting}>
                {isEditMode ? "Update Property" : "Create Property"}
              </Button>
            </Box>
          </Paper>
          {isEditMode ? (
            <Paper sx={{ p: 3, borderRadius: 1, bgcolor: "background.paper", maxWidth: 600, mt: 2 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
                <Typography variant="h6" sx={{ fontWeight: 600, fontSize: "1rem" }}>
                  Property Photos
                </Typography>
                <Button
                  variant="outlined"
                  component="label"
                  size="small"
                  startIcon={photoUploading ? <CircularProgress size={14} /> : <AddPhotoAlternateIcon sx={{ fontSize: 16 }} />}
                  disabled={photoUploading}
                  sx={{
                    borderStyle: "dashed",
                    borderColor: "divider",
                    color: "text.secondary",
                    textTransform: "none",
                    fontSize: "0.8rem",
                    "&:hover": { borderColor: "text.primary", color: "text.primary" },
                  }}
                >
                  {photoUploading ? "Uploading..." : "Add Photos"}
                  <input type="file" hidden multiple accept="image/*" onChange={handlePhotoUpload} />
                </Button>
              </Box>
              <Typography variant="body2" sx={{ color: "text.secondary", mb: 2, fontSize: "0.82rem" }}>
                These photos are shared across all unit listings in this property.
              </Typography>

              {photosLoading ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
                  <CircularProgress size={28} />
                </Box>
              ) : photos.length > 0 ? (
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1.5 }}>
                  {photos.map((photo) => (
                    <Box
                      key={photo.id}
                      sx={{
                        position: "relative",
                        borderRadius: 1.5,
                        overflow: "hidden",
                        aspectRatio: "4/3",
                        border: 1,
                        borderColor: "divider",
                      }}
                    >
                      <Box
                        component="img"
                        src={photo.url || photo.image}
                        alt={photo.caption || "Property photo"}
                        sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                      />
                      <IconButton
                        size="small"
                        onClick={() => handlePhotoDelete(photo.id)}
                        sx={{
                          position: "absolute",
                          top: 4,
                          right: 4,
                          bgcolor: "rgba(0,0,0,0.6)",
                          color: "#fff",
                          width: 24,
                          height: 24,
                          "&:hover": { bgcolor: "rgba(220,38,38,0.8)" },
                        }}
                      >
                        <CloseIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                      {photo.is_primary ? (
                          <Box
                            sx={{
                              position: "absolute",
                              bottom: 4,
                              left: 4,
                              bgcolor: "#111118",
                              color: "#fff",
                              fontSize: "0.65rem",
                              fontWeight: 700,
                              px: 0.8,
                              py: 0.2,
                              borderRadius: 0.5,
                            }}
                          >
                          Primary
                        </Box>
                      ) : null}
                    </Box>
                  ))}
                </Box>
              ) : (
                <Box sx={{ py: 3, textAlign: "center", border: "1px dashed", borderColor: "divider", borderRadius: 2 }}>
                  <AddPhotoAlternateIcon sx={{ fontSize: 36, color: "text.disabled", mb: 1 }} />
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    No photos yet
                  </Typography>
                  <Typography variant="caption" sx={{ color: "text.disabled" }}>
                    Add photos of the building exterior, common areas, and neighborhood
                  </Typography>
                </Box>
              )}
            </Paper>
          ) : null}
        </>
      )}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
      >
        <Alert
          onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
          severity={snackbar.severity}
          variant="filled"
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default PropertyForm;

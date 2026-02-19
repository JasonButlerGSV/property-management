import DownloadIcon from "@mui/icons-material/Download";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { downloadDocument, extractList, getOwnerDocuments } from "../../services/api";

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";

function OwnerDocuments() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [documents, setDocuments] = useState([]);

  const loadDocuments = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const response = await getOwnerDocuments();
      const payload = response?.data;
      setDocuments(extractList(payload?.documents ?? payload));
    } catch {
      setError("Unable to load owner documents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleDownload = async (documentItem) => {
    try {
      const response = await downloadDocument(documentItem.id);
      const url = URL.createObjectURL(response.data);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = documentItem.name || "document";
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Unable to download document.");
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  return (
    <Box>
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}

      <Paper sx={{ p: 2 }}>
        <Typography sx={{ fontSize: 18, fontWeight: 600, mb: 1.2 }}>
          Documents
        </Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Type</TableCell>
              <TableCell>Property</TableCell>
              <TableCell>Uploaded</TableCell>
              <TableCell align="right">Download</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {documents.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} sx={{ color: "text.secondary" }}>
                  No documents available.
                </TableCell>
              </TableRow>
            ) : null}
            {documents.map((documentItem) => (
              <TableRow key={documentItem.id}>
                <TableCell>{documentItem.name}</TableCell>
                <TableCell sx={{ textTransform: "capitalize" }}>
                  {String(documentItem.document_type || "other").replaceAll("_", " ")}
                </TableCell>
                <TableCell>
                  {documentItem.property_detail?.name ||
                    (documentItem.unit_detail?.unit_number ? `Unit ${documentItem.unit_detail.unit_number}` : null) ||
                    (documentItem.lease_detail?.unit_detail?.unit_number
                      ? `Unit ${documentItem.lease_detail.unit_detail.unit_number}`
                      : null) ||
                    "—"}
                </TableCell>
                <TableCell>{formatDate(documentItem.created_at)}</TableCell>
                <TableCell align="right">
                  <Button
                    size="small"
                    variant="text"
                    startIcon={<DownloadIcon />}
                    onClick={() => handleDownload(documentItem)}
                  >
                    Download
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  );
}

export default OwnerDocuments;

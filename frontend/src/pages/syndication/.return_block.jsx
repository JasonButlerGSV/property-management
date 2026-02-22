  return (
    <Box sx={{ px: { xs: 2, md: 3 }, py: 2.5, display: "grid", gap: 2 }}>
      <Box sx={{ display: "grid", gap: 1.5 }}>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: { xs: "flex-start", sm: "flex-end" },
            gap: 1.5,
            flexWrap: "wrap",
          }}
        >
          <Box>
            <Typography sx={{ fontSize: "1.25rem", fontWeight: 700 }}>
              Syndication
            </Typography>
            <Typography
              sx={{ fontSize: "0.78rem", color: "text.secondary", mt: 0.35 }}
            >
              Distribution command center
            </Typography>
          </Box>
          <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
            <Button
              variant="outlined"
              size="small"
              onClick={handleCopyFeedUrl}
              startIcon={<ContentCopyIcon />}
            >
              Copy Feed URL
            </Button>
            <IconButton
              size="small"
              onClick={() => setFeedSettingsOpen(true)}
              aria-label="Open feed settings"
            >
              <SettingsIcon />
            </IconButton>
          </Box>
        </Box>

        <Box
          sx={{
            display: "grid",
            gap: 2,
            gridTemplateColumns: {
              xs: "repeat(2, 1fr)",
              sm: "repeat(4, 1fr)",
            },
          }}
        >
          {DASHBOARD_STAT_CARDS.map((stat) => (
            <Box
              key={stat.key}
              sx={{
                p: 2,
                borderRadius: 10,
                border: 1,
                borderColor: "divider",
                backgroundColor: "background.paper",
                borderLeft: `3px solid ${stat.accent}`,
                display: "grid",
                gap: 0.3,
              }}
            >
              <Typography
                sx={{
                  fontSize: "1.5rem",
                  fontWeight: 800,
                  lineHeight: 1.2,
                }}
              >
                {stat.getValue(analytics, activePlatforms)}
              </Typography>
              <Typography
                sx={{
                  fontSize: "0.7rem",
                  color: "text.disabled",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  fontWeight: 600,
                }}
              >
                {stat.label}
              </Typography>
              <Typography
                sx={{
                  fontSize: "0.65rem",
                  color: "text.disabled",
                }}
              >
                {stat.subtitle}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>

      <Box sx={{ display: "flex", gap: 1 }}>
        <Chip
          label="Syndication"
          clickable
          size="small"
          onClick={() => setTab(0)}
          sx={{
            borderRadius: 999,
            borderBottom: tab === 0 ? `2px solid ${ACCENT}` : "2px solid transparent",
            fontWeight: tab === 0 ? 700 : 500,
            color: tab === 0 ? ACCENT : "text.secondary",
            bgcolor: tab === 0 ? `${ACCENT}18` : "background.paper",
            border: 1,
            borderColor: tab === 0 ? ACCENT : "divider",
          }}
        />
        <Chip
          label="Analytics"
          clickable
          size="small"
          onClick={() => setTab(1)}
          sx={{
            borderRadius: 999,
            borderBottom: tab === 1 ? `2px solid ${ACCENT}` : "2px solid transparent",
            fontWeight: tab === 1 ? 700 : 500,
            color: tab === 1 ? ACCENT : "text.secondary",
            bgcolor: tab === 1 ? `${ACCENT}18` : "background.paper",
            border: 1,
            borderColor: tab === 1 ? ACCENT : "divider",
          }}
        />
      </Box>

      <Dialog
        open={feedSettingsOpen}
        onClose={() => setFeedSettingsOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Feed Settings</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.8, mt: 0.5 }}>
          <TextField
            fullWidth
            size="small"
            label="Public Feed URL"
            value={apiFeedUrl}
            InputProps={{
              readOnly: true,
              endAdornment: (
                <IconButton size="small" onClick={handleCopyFeedUrl} edge="end">
                  <ContentCopyIcon fontSize="small" />
                </IconButton>
              ),
            }}
          />

          <Divider />

          <Box sx={{ display: "grid", gap: 0.8 }}>
            <Typography variant="subtitle2">Submission Instructions</Typography>
            <Box component="ul" sx={{ m: 0, p: 0, pl: 2 }}>
              {buildInstructions().map((item) => (
                <li key={item}>
                  <Typography variant="body2" color="text.secondary">
                    {item}
                  </Typography>
                </li>
              ))}
            </Box>
          </Box>

          <Box sx={{ display: "grid", gap: 0.8 }}>
            <Typography variant="subtitle2">Feed Preview (First 3 Listings)</Typography>
            <Box
              sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
                p: 1.5,
                bgcolor: "action.hover",
                overflow: "auto",
                fontSize: 12,
              }}
            >
              {feedPreview.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No active feed items yet.
                </Typography>
              ) : (
                <Box component="pre" sx={{ m: 0 }}>
                  {JSON.stringify({ listings: feedPreview.slice(0, 3) }, null, 2)}
                </Box>
              )}
            </Box>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button size="small" onClick={() => setFeedSettingsOpen(false)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {tab === 0 && renderMatrixTab()}
      {tab === 1 && renderAnalyticsTab()}

      <Snackbar
        open={snackbar.open}
        autoHideDuration={2400}
        onClose={() => setSnackbar((current) => ({ ...current, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity={snackbar.severity}
          onClose={() => setSnackbar((current) => ({ ...current, open: false }))}
          variant="filled"
          sx={{ width: "100%" }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );

  const renderAnalyticsTab = () => {
    const rows = Array.isArray(analytics?.by_platform)
      ? analytics.by_platform
      : [];

    return (
      <Box sx={{ display: "grid", gap: 2 }}>
        {loadingAnalytics ? (
          <Typography color="text.secondary">Loading analytics...</Typography>
        ) : !analytics ? (
          <Alert severity="info">No analytics available.</Alert>
        ) : (
          <>
            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: {
                  xs: "repeat(2, 1fr)",
                  md: "repeat(4, 1fr)
",
                },
              }}
            >
              {ANALYTICS_STAT_CARDS.map((stat) => (
                <Box
                  key={stat.key}
                  sx={{
                    p: 2,
                    borderRadius: 2,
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
                      fontSize: "0.7rem",
                      letterSpacing: "0.06em",
                      fontWeight: 700,
                      color: "text.disabled",
                      textTransform: "uppercase",
                    }}
                  >
                    {stat.label}
                  </Typography>
                  <Typography
                    sx={{
                      fontSize: "1.5rem",
                      fontWeight: 800,
                      lineHeight: 1.2,
                    }}
                  >
                    {stat.getValue(analytics)}
                  </Typography>
                </Box>
              ))}
            </Box>

            <Box
              sx={{
                display: "grid",
                gap: 1.4,
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, 1fr)",
                  md: "repeat(3, 1fr)",
                },
              }}
            >
              {rows.map((platform) => {
                const platformColor = mapPlatformColor(platform.platform);
                const platformLabel =
                  platformLabelMap[platform.platform] ||
                  PLATFORM_BY_VALUE[platform.platform]?.label ||
                  platform.platform;
                const conversionRate = resolveConversionRate(platform);

                return (
                  <Box
                    key={platform.platform}
                    sx={{
                      p: 2,
                      borderRadius: 2,
                      border: 1,
                      borderColor: "divider",
                      backgroundColor: "background.paper",
                      borderLeft: `3px solid ${platformColor}`,
                      display: "grid",
                      gap: 0.4,
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                      <Box
                        sx={{
                          width: 7,
                          height: 7,
                          borderRadius: "50%",
                          backgroundColor: platformColor,
                        }}
                      />
                      <Typography sx={{ fontSize: "0.78rem", fontWeight: 700 }}>
                        {platformLabel}
                      </Typography>
                    </Box>
                    <Typography sx={{ fontSize: "0.8rem", fontWeight: 700 }}>
                      {toSafeNumber(platform.active_listings)} Active
                    </Typography>
                    <Typography sx={{ fontSize: "0.72rem", color: "text.disabled" }}>
                      {toSafeNumber(platform.views)} Views
                    </Typography>
                    <Typography sx={{ fontSize: "0.72rem", color: "text.disabled" }}>
                      {toSafeNumber(platform.inquiries)} Inquiries
                    </Typography>
                    <Box>
                      <Box
                        sx={{
                          mt: 0.8,
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: "0.68rem",
                          color: "text.disabled",
                        }}
                      >
                        <Typography
                          component="span"
                          sx={{ fontSize: "0.68rem", color: "text.disabled" }}
                        >
                          conversion
                        </Typography>
                        <Typography
                          component="span"
                          sx={{ fontSize: "0.68rem", color: "text.secondary" }}
                        >
                          {conversionRate.toFixed(0)}%
                        </Typography>
                      </Box>
                      <Box
                        sx={{
                          mt: 0.35,
                          height: 6,
                          borderRadius: 999,
                          backgroundColor: "action.hover",
                          overflow: "hidden",
                        }}
                      >
                        <Box
                          sx={{
                            width: `${conversionRate}%`,
                            height: "100%",
                            borderRadius: 999,
                            backgroundColor: platformColor,
                          }}
                        />
                      </Box>
                    </Box>
                  </Box>
                );
              })}
            </Box>

            <TableContainer
              sx={{
                borderRadius: 12,
                border: 1,
                borderColor: "divider",
                boxShadow: "inset 0 1px 3px rgba(0,0,0,0.06)",
              }}
            >
              <Table
                size="small"
                sx={{
                  borderCollapse: "separate",
                  fontSize: "0.8rem",
                  "& .MuiTableCell-root": {
                    borderColor: "divider",
                    whiteSpace: "nowrap",
                    py: 1,
                  },
                  "& .MuiTableRow-root": { height: 44 },
                  "& .MuiTableRow-root:hover .MuiTableCell-root": {
                    backgroundColor: "rgba(255,255,255,0.03)",
                  },
                }}
              >
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "property"}
                        direction={analyticsSort.field === "property" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("property")}
                      >
                        {performanceFieldLabel.property}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "unit"}
                        direction={analyticsSort.field === "unit" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("unit")}
                      >
                        {performanceFieldLabel.unit}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "platform"}
                        direction={analyticsSort.field === "platform" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("platform")}
                      >
                        {performanceFieldLabel.platform}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "status"}
                        direction={analyticsSort.field === "status" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("status")}
                      >
                        {performanceFieldLabel.status}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={analyticsSort.field === "views"}
                        direction={analyticsSort.field === "views" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("views")}
                      >
                        {performanceFieldLabel.views}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={analyticsSort.field === "inquiries"}
                        direction={analyticsSort.field === "inquiries" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("inquiries")}
                      >
                        {performanceFieldLabel.inquiries}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={analyticsSort.field === "applications"}
                        direction={analyticsSort.field === "applications" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("applications")}
                      >
                        {performanceFieldLabel.applications}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={analyticsSort.field === "conversion_rate"}
                        direction={analyticsSort.field === "conversion_rate" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("conversion_rate")}
                      >
                        {performanceFieldLabel.conversion_rate}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "last_synced"}
                        direction={analyticsSort.field === "last_synced" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("last_synced")}
                      >
                        {performanceFieldLabel.last_synced}
                      </TableSortLabel>
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {analyticsRows.map((row) => {
                    const rowStatus = row.status || "draft";
                    const statusColor = STATUS_COLORS[rowStatus] || "#6b7280";
                    const rowPlatformColor = mapPlatformColor(row.platform);
                    const platformLabel =
                      platformLabelMap[row.platform] ||
                      PLATFORM_BY_VALUE[row.platform]?.label ||
                      row.platform;

                    return (
                      <TableRow
                        key={row.id}
                        hover
                        onClick={() => {
                          if (row.property_id && row.unit_id) {
                            navigate(`/properties/${row.property_id}/units/${row.unit_id}/edit`);
                          }
                        }}
                        sx={{ cursor: row.property_id && row.unit_id ? "pointer" : "default" }}
                      >
                        <TableCell>
                          <Typography>{row.property_label}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography>{row.unit_label}</Typography>
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                            <Box
                              sx={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                backgroundColor: rowPlatformColor,
                              }}
                            />
                            <Typography sx={{ fontWeight: 700 }}>{platformLabel}</Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                            <Box
                              sx={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                backgroundColor: statusColor,
                              }}
                            />
                            <Typography
                              sx={{
                                textTransform: "capitalize",
                                color: "text.secondary",
                                fontSize: "0.72rem",
                              }}
                            >
                              {rowStatus}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariant: "tabular-nums" }}>
                          {toSafeNumber(row.views)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariant: "tabular-nums" }}>
                          {toSafeNumber(row.inquiries)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariant: "tabular-nums" }}>
                          {toSafeNumber(row.applications)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariant: "tabular-nums" }}>
                          {toSafeNumber(
                            row.conversion_rate || resolveConversionRate({
                              inquiries: row.inquiries,
                              views: row.views,
                            })
                          ).toFixed(2)}%
                        </TableCell>
                        <TableCell sx={{ fontVariant: "tabular-nums" }}>
                          {formatDateTime(row.last_synced)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
      </Box>
    );
  };

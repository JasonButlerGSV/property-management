import { useEffect, useState } from "react";
import { Box, Tab, Tabs } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import BankAccounts from "../pages/banking/BankAccounts";
import BankTransactions from "../pages/banking/BankTransactions";
import BankReconciliation from "./BankReconciliation";
import PageHeader from "./PageHeader";

const TAB_KEYS = ["feeds", "reconciliation", "accounts"];

const getTabIndex = (value) => {
  const index = TAB_KEYS.indexOf(value);
  return index >= 0 ? index : 0;
};

const Banking = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState(() => getTabIndex(searchParams.get("tab")));

  useEffect(() => {
    const next = getTabIndex(searchParams.get("tab"));
    setTab((current) => (current === next ? current : next));
  }, [searchParams]);

  const onTabChange = (_, nextTab) => {
    setTab(nextTab);
    setSearchParams({ tab: TAB_KEYS[nextTab] }, { replace: true });
  };

  return (
    <Box sx={{ maxWidth: 1320, mx: "auto", px: { xs: 2, md: 3 }, pt: 3, pb: 3, color: "text.primary" }}>
      <PageHeader
        title="Banking"
        subtitle="Track bank feeds, reconciliation, and connected accounts."
      />
      <Box sx={{ borderBottom: "1px solid", borderColor: "divider", mb: 1.5 }}>
        <Tabs
          value={tab}
          onChange={onTabChange}
          TabIndicatorProps={{ sx: { backgroundColor: "#111118" } }}
          sx={{
            "& .MuiTab-root": {
              textTransform: "none",
              color: "text.secondary",
              minHeight: 40,
              fontSize: "0.85rem",
              fontWeight: 600,
            },
            "& .Mui-selected": { color: "text.primary" },
          }}
        >
          <Tab label="Bank Feeds" />
          <Tab label="Reconciliation" />
          <Tab label="Accounts" />
        </Tabs>
      </Box>

      <Box hidden={tab !== 0}>
        <BankTransactions />
      </Box>

      <Box hidden={tab !== 1}>
        <BankReconciliation />
      </Box>

      <Box hidden={tab !== 2}>
        <BankAccounts />
      </Box>
    </Box>
  );
};

export default Banking;

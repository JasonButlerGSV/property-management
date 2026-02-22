import { useEffect, useState } from "react";
import { Box, Paper, Tab, Tabs } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import PageHeader from "./PageHeader";
import BankAccounts from "../pages/banking/BankAccounts";
import BankTransactions from "../pages/banking/BankTransactions";
import BankReconciliation from "./BankReconciliation";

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
    <Box>
      <PageHeader
        title="Banking"
        subtitle="Manage bank connections, imported transactions, and reconciliation."
      />

        <Paper sx={{ mb: 1, backgroundColor: "background.paper", border: "1px solid", borderColor: "divider" }}>
        <Tabs
          value={tab}
          onChange={onTabChange}
          indicatorColor="primary"
          sx={{
            "& .MuiTab-root": { textTransform: "none", color: "text.secondary" },
            "& .Mui-selected": { color: "text.primary" },
          }}
        >
          <Tab label="Bank Feeds" />
          <Tab label="Reconciliation" />
          <Tab label="Accounts" />
        </Tabs>
      </Paper>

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

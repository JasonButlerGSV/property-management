import Dashboard from "../Dashboard";
import { FS_AGENT_FEED_CONFIG } from "../dashboard-backup-pre-redesign/Dashboard";

const FS_METRICS = [
  { label: "Active Jobs", value: "0" },
  { label: "Open Estimates", value: "0" },
  { label: "Technicians on Duty", value: "0" },
  { label: "Revenue This Month", value: "$0" },
];

function FSDashboard() {
  return (
    <Dashboard
      agentFeedConfig={FS_AGENT_FEED_CONFIG}
      summaryCards={FS_METRICS}
      summaryCardAccentColor="#F59E0B"
    />
  );
}

export default FSDashboard;

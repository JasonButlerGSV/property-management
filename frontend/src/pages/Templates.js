// Templates.js — Redirect wrapper
// The Templates page has been merged into Documents as a tab.
// This wrapper preserves the /templates route by rendering Documents with tab=1.

import Documents from "./Documents";

function Templates() {
  return <Documents initialTab={1} />;
}

export default Templates;

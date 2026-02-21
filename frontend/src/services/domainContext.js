const SP_DOMAINS = ["onyx-sp.com", "www.onyx-sp.com", "local-sp.test"];
const PM_DOMAINS = ["onyx-pm.com", "www.onyx-pm.com", "local-pm.test"];
// Local aliases: local-sp.test, local-pm.test, local-corp.test

export function getVerticalFromDomain() {
  const hostname = window.location.hostname.toLowerCase();
  const hostWithPort = `${hostname}${window.location.port ? ":" + window.location.port : ""}`;
  const pathname = window.location.pathname.toLowerCase();

  if (hostname.includes("onyx-sp") || hostname.includes("local-sp") || pathname === "/sp" || pathname.startsWith("/sp/")) {
    return "field_services";
  }

  if (SP_DOMAINS.some((d) => hostWithPort.includes(d) || hostname.includes(d))) {
    return "field_services";
  }
  return "property_management"; // default
}

export function isSPDomain() {
  return getVerticalFromDomain() === "field_services";
}

export function isPMDomain() {
  return getVerticalFromDomain() === "property_management";
}

export function isCorporateDomain() {
  const hostname = window.location.hostname.toLowerCase();
  const pathname = window.location.pathname.toLowerCase();

  if (hostname.includes("onyxsystems") || hostname.includes("onyx-ai") || hostname.includes("local-corp")) {
    return true;
  }

  return pathname === "/corporate" || pathname === "/ai";
}

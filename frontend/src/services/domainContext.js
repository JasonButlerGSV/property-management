const SP_DOMAINS = ["onyx-sp.com", "www.onyx-sp.com", "local-sp.test"];
const PM_DOMAINS = ["onyx-pm.com", "www.onyx-pm.com", "local-pm.test"];

export function getVerticalFromDomain() {
  const hostname = window.location.hostname.toLowerCase();
  const hostWithPort = `${hostname}${window.location.port ? ":" + window.location.port : ""}`;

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

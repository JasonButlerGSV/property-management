const SP_DOMAINS = ["onyx-sp.com", "www.onyx-sp.com", "localhost:3001"];
const PM_DOMAINS = ["onyx-pm.com", "www.onyx-pm.com", "localhost:3000"];

export function getVerticalFromDomain() {
  const hostname = window.location.hostname + (window.location.port ? ":" + window.location.port : "");

  if (SP_DOMAINS.some((d) => hostname.includes(d.split(":")[0]))) {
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

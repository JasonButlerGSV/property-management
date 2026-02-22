export function formatBedroomCount(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0 || !Number.isInteger(numeric)) {
    return null;
  }
  return numeric;
}

export function formatBedroomLabel(value, fallback = "N/A") {
  const count = formatBedroomCount(value);
  if (count === null) {
    return fallback;
  }
  return `${count} BR`;
}

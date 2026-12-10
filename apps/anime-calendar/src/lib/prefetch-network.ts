type Connection = { saveData?: boolean; effectiveType?: string };

export function allowsPrefetch() {
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  return navigator.onLine && document.visibilityState === "visible" &&
    !connection?.saveData && !["slow-2g", "2g"].includes(connection?.effectiveType ?? "");
}

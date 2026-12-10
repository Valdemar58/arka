import "server-only";

/** Serving desktop video costs server bandwidth. Missing or invalid settings never opt in. */
export const desktopRelayEnabled = () => process.env.DESKTOP_RELAY_ENABLED === "1";

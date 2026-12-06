/** Central feature flags (ADR-0010). Everything risky defaults to OFF. */
function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  return v === "1" || v.toLowerCase() === "true";
}

export const flags = {
  get externalConnectors() {
    return bool("FEATURE_EXTERNAL_CONNECTORS", false);
  },
  get membership() {
    return bool("FEATURE_MEMBERSHIP", false);
  },
  get directMessages() {
    return bool("FEATURE_DIRECT_MESSAGES", false);
  },
  get realModel() {
    return bool("FEATURE_REAL_MODEL", false);
  },
  /** Synthetic demo content is visible in development only unless explicitly enabled. */
  get showSynthetic() {
    return bool("SHOW_SYNTHETIC_CONTENT", process.env.NODE_ENV !== "production");
  },
};

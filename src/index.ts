export {
  allOf,
  applyGpc,
  categoryKeys,
  consentCookie,
  consentModeSignals,
  cookieAssignment,
  cookieDomainFor,
  CONSENT_MODE_SIGNALS,
  EEA_UK_CH,
  legacy,
  parseCookieValue,
  readCookie,
  requiresConsent,
  resolve,
  serializeCookieValue,
  withdrawn,
} from "./core.js"
export type { Category, Choice, ConsentModeSignal, LegacyReader, Resolved, SeedChoice, Stored } from "./core.js"
export { defineConsent } from "./store.js"
export type { ConsentConfig, ConsentState, ConsentStore } from "./store.js"

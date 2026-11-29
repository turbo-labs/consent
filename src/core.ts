/**
 * The pure rules: who is asked, what a choice allows, how it is stored. No
 * DOM access here, so every rule can be tested as a table.
 */

/** EU member states, the rest of the EEA, the United Kingdom and Switzerland (ISO 3166-1 alpha-2). */
export const EEA_UK_CH: readonly string[] = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO",
  "GB",
  "CH",
]

/** The Google Consent Mode v2 signals. */
export const CONSENT_MODE_SIGNALS = [
  "analytics_storage",
  "ad_storage",
  "ad_user_data",
  "ad_personalization",
  "functionality_storage",
  "personalization_storage",
  "security_storage",
] as const

export type ConsentModeSignal = (typeof CONSENT_MODE_SIGNALS)[number]

export interface Category<K extends string = string> {
  /** The key stored in the cookie. Renaming it asks everyone again. */
  key: K
  label: string
  description?: string
  /** Consent Mode signals this category grants. */
  consentMode?: readonly ConsentModeSignal[]
  /** Cookies and localStorage keys (by prefix) deleted when this category is withdrawn. */
  clear?: { cookies?: readonly string[]; localStorage?: readonly string[] }
  /**
   * "Sale or sharing" in the CCPA/CPRA sense (ad measurement, retargeting).
   * Forced off while the browser sends Global Privacy Control, whatever was
   * saved or defaulted.
   */
  saleOrShare?: boolean
  /** Where the visitor is not asked (outside `region`), whether this starts on. Default true. */
  defaultOn?: boolean
}

export type Choice<K extends string = string> = Record<K, boolean>

/** A stored choice: what the visitor saved (GPC not applied) and when. */
export interface Stored<K extends string = string> {
  choice: Choice<K>
  /** ISO 8601. */
  t: string
}

/**
 * Reads a cookie value written in an older format. Gets the decoded JSON
 * (anything) and returns the choice by category key, or null when the value
 * is not in its format.
 */
export type LegacyReader = (value: unknown) => { choice: Record<string, boolean>; t: string } | null

export function categoryKeys<K extends string>(categories: readonly Category<K>[]): K[] {
  return categories.map((c) => c.key)
}

export function allOf<K extends string>(categories: readonly Category<K>[], on: boolean): Choice<K> {
  return Object.fromEntries(categories.map((c) => [c.key, on])) as Choice<K>
}

/** Whether a visitor from `country` must be asked first. An unknown or unusable country means yes. */
export function requiresConsent(
  country: string | null | undefined,
  countries: readonly string[] = EEA_UK_CH,
): boolean {
  const code = (country ?? "").trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(code) || code === "XX") return true
  return countries.includes(code)
}

export interface Resolved<K extends string> {
  /** What is allowed right now. */
  choice: Choice<K>
  /** False while the visitor still has to be asked. */
  decided: boolean
  /** Categories forced off by Global Privacy Control. */
  locked: K[]
}

/**
 * What is allowed right now.
 *
 * - A stored choice always wins, wherever the visitor is.
 * - With none: nothing where the visitor must be asked; each category's
 *   `defaultOn` (default true) where they need not be.
 * - Global Privacy Control turns every `saleOrShare` category off, over any
 *   default and any stored choice.
 */
export function resolve<K extends string>(input: {
  categories: readonly Category<K>[]
  stored: Choice<K> | null
  required: boolean
  gpc: boolean
}): Resolved<K> {
  const { categories, stored, required, gpc } = input
  const choice = {} as Choice<K>
  const locked: K[] = []
  for (const c of categories) {
    const base = stored ? stored[c.key] === true : !required && c.defaultOn !== false
    const forcedOff = gpc && c.saleOrShare === true
    if (forcedOff) locked.push(c.key)
    choice[c.key] = base && !forcedOff
  }
  return { choice, decided: stored !== null || !required, locked }
}

/** The choice with every `saleOrShare` category off while GPC is on: what a save stores. */
export function applyGpc<K extends string>(
  categories: readonly Category<K>[],
  choice: Choice<K>,
  gpc: boolean,
): Choice<K> {
  if (!gpc) return choice
  const out = { ...choice }
  for (const c of categories) if (c.saleOrShare) out[c.key] = false
  return out
}

/** Categories on in `before` and off in `after`. */
export function withdrawn<K extends string>(
  categories: readonly Category<K>[],
  before: Choice<K>,
  after: Choice<K>,
): K[] {
  return categories.filter((c) => before[c.key] && !after[c.key]).map((c) => c.key)
}

/** Consent Mode signals for a choice; everything but security denied without one. */
export function consentModeSignals<K extends string>(
  categories: readonly Category<K>[],
  choice: Choice<K> | null,
): Record<ConsentModeSignal, "granted" | "denied"> {
  const out = Object.fromEntries(CONSENT_MODE_SIGNALS.map((s) => [s, "denied"])) as Record<
    ConsentModeSignal,
    "granted" | "denied"
  >
  out.security_storage = "granted"
  if (!choice) return out
  for (const c of categories) {
    if (!choice[c.key]) continue
    for (const signal of c.consentMode ?? []) out[signal] = "granted"
  }
  return out
}

// --- the cookie -------------------------------------------------------------

export function readCookie(cookieString: string, name: string): string | null {
  for (const part of cookieString.split(";")) {
    const [key, ...rest] = part.trim().split("=")
    if (key === name) return rest.join("=")
  }
  return null
}

/**
 * The `Domain` attribute for a host: the configured domain on that domain and
 * its subdomains, nothing (host-only) anywhere else — localhost, preview URLs.
 */
export function cookieDomainFor(hostname: string, domain: string | undefined): string | undefined {
  if (!domain) return undefined
  const bare = domain.replace(/^\./, "")
  return hostname === bare || hostname.endsWith(`.${bare}`) ? `.${bare}` : undefined
}

/**
 * Parse a raw cookie value: the current format first (`{"v","c","t"}` with
 * this version and a 0/1 flag for every category), then each legacy reader.
 * Anything else is no choice.
 */
export function parseCookieValue<K extends string>(
  raw: string | null | undefined,
  options: { version: number; categories: readonly Category<K>[]; legacy?: readonly LegacyReader[] },
): Stored<K> | null {
  if (!raw) return null
  let value: unknown
  try {
    value = JSON.parse(decodeURIComponent(raw))
  } catch {
    return null
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const keys = categoryKeys(options.categories)
  const v = value as { v?: unknown; c?: unknown; t?: unknown }
  if (v.v === options.version && v.c && typeof v.c === "object" && !Array.isArray(v.c)) {
    const flags = v.c as Record<string, unknown>
    if (keys.every((k) => flags[k] === 0 || flags[k] === 1)) {
      const choice = Object.fromEntries(keys.map((k) => [k, flags[k] === 1])) as Choice<K>
      return { choice, t: typeof v.t === "string" ? v.t : "" }
    }
    return null
  }
  for (const reader of options.legacy ?? []) {
    const read = reader(value)
    if (!read) continue
    if (!keys.every((k) => typeof read.choice[k] === "boolean")) continue
    const choice = Object.fromEntries(keys.map((k) => [k, read.choice[k]])) as Choice<K>
    return { choice, t: read.t }
  }
  return null
}

export function serializeCookieValue<K extends string>(
  stored: Stored<K>,
  options: { version: number; categories: readonly Category<K>[] },
): string {
  const c = Object.fromEntries(categoryKeys(options.categories).map((k) => [k, stored.choice[k] ? 1 : 0]))
  return encodeURIComponent(JSON.stringify({ v: options.version, c, t: stored.t }))
}

/** The full `document.cookie` assignment for a choice. */
export function cookieAssignment(input: {
  name: string
  value: string
  maxAgeDays: number
  hostname: string
  secure: boolean
  domain?: string
}): string {
  const parts = [
    `${input.name}=${input.value}`,
    "Path=/",
    `Max-Age=${Math.round(input.maxAgeDays * 24 * 60 * 60)}`,
    "SameSite=Lax",
  ]
  if (input.secure) parts.push("Secure")
  const domain = cookieDomainFor(input.hostname, input.domain)
  if (domain) parts.push(`Domain=${domain}`)
  return parts.join("; ")
}

/** A choice to seed: everything on, everything off, or these keys on (the rest off). */
export type SeedChoice<K extends string = string> = "accept-all" | "reject-all" | Partial<Choice<K>>

/** What `consentCookie` needs: a store, or its config. */
type CookieSource<K extends string> =
  | { config: { cookie: { name: string }; version: number; categories: readonly Category<K>[] } }
  | { cookie: { name: string }; version: number; categories: readonly Category<K>[] }

/**
 * A stored choice as a cookie name and value, for browsers driven by scripts:
 * screenshot jobs, OG-image capture, end-to-end tests. Their country is
 * usually unknown, so without a stored choice every page opens with the
 * banner. Add a `url` (or `domain` and `path`) and hand it to Playwright's
 * `context.addCookies`. Keys left out of a partial choice are off; Global
 * Privacy Control is not applied (the store applies it when it reads).
 */
export function consentCookie<K extends string>(
  source: CookieSource<K>,
  choice: SeedChoice<K>,
  t: string = new Date().toISOString(),
): { name: string; value: string } {
  const config = "config" in source ? source.config : source
  const resolved =
    choice === "accept-all"
      ? allOf(config.categories, true)
      : choice === "reject-all"
        ? allOf(config.categories, false)
        : ({ ...allOf(config.categories, false), ...choice } as Choice<K>)
  return {
    name: config.cookie.name,
    value: serializeCookieValue({ choice: resolved, t }, { version: config.version, categories: config.categories }),
  }
}

// --- legacy formats ---------------------------------------------------------

/**
 * `{v, <key>: boolean, …, <tsField>: ms}` — one boolean per category at the
 * top level. Every listed key must be a boolean, so a current-format cookie
 * (whose flags sit under `c`) of another version is never misread as a refusal.
 */
function flatBooleans(options: { version: number; keys: readonly string[]; tsField?: string }): LegacyReader {
  const tsField = options.tsField ?? "ts"
  return (value) => {
    const v = value as Record<string, unknown>
    if (v.v !== options.version) return null
    if (!options.keys.every((k) => typeof v[k] === "boolean")) return null
    const choice = Object.fromEntries(options.keys.map((k) => [k, v[k] === true]))
    const ts = v[tsField]
    return { choice, t: typeof ts === "number" ? new Date(ts).toISOString() : "" }
  }
}

/** `{<flag>: 0|1, …, <tsField>: ISO}` — short flag names mapped to category keys. */
function compactFlags(options: { map: Record<string, string>; tsField?: string }): LegacyReader {
  const tsField = options.tsField ?? "t"
  return (value) => {
    const v = value as Record<string, unknown>
    const flags = Object.keys(options.map)
    if (!flags.every((f) => v[f] === 0 || v[f] === 1)) return null
    const choice = Object.fromEntries(flags.map((f) => [options.map[f], v[f] === 1]))
    const t = v[tsField]
    return { choice, t: typeof t === "string" ? t : "" }
  }
}

export const legacy = {
  flatBooleans,
  compactFlags,
  /** shipstar.ai's `shipstar_consent` before this package. */
  shipstarV1: flatBooleans({ version: 1, keys: ["analytics", "marketing", "functional"], tsField: "ts" }),
  /** compliapi.com's `capi_consent` before this package. */
  compliapiV0: compactFlags({ map: { a: "analytics", m: "advertising" }, tsField: "t" }),
}

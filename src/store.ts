/**
 * The browser side: one store per page holds the visitor's choice, reads and
 * writes the cookie, looks up the region, and applies a withdrawal.
 */
import {
  allOf,
  applyGpc,
  cookieAssignment,
  EEA_UK_CH,
  parseCookieValue,
  readCookie,
  requiresConsent,
  resolve,
  serializeCookieValue,
  withdrawn,
  type Category,
  type Choice,
  type LegacyReader,
} from "./core.js"

export interface ConsentConfig<K extends string = string> {
  cookie: {
    name: string
    /** Shared parent domain, e.g. ".example.com". Applied only on that domain and its subdomains. */
    domain?: string
  }
  /** Stored with the choice. Bump it to ask everyone again (a new category or vendor). */
  version: number
  /** Ask again after this many days. Default 180. */
  maxAgeDays?: number
  /** Window events are `<prefix>:consent-changed` and `<prefix>:consent-open`. */
  eventPrefix: string
  categories: readonly Category<K>[]
  /**
   * Ask only visitors in these countries. Without it, everyone is asked.
   * An unknown country, or a lookup that fails, means asked.
   */
  region?: {
    countries?: readonly string[]
    /** The visitor's ISO country code, or null when unknown. */
    lookup: () => Promise<string | null>
    /** sessionStorage key caching the country for the tab. Default `<prefix>_region`. */
    cacheKey?: string
  }
  /** Readers for cookies written in older formats, tried in order after the current one. */
  legacy?: readonly LegacyReader[]
}

export interface ConsentState<K extends string = string> {
  /** False until the stored choice or the visitor's region is known; nothing is allowed until then. */
  ready: boolean
  /** False while the visitor still has to be asked. */
  decided: boolean
  /** The banner should be on screen: not yet decided, or reopened. */
  asking: boolean
  /** The browser sends Global Privacy Control. */
  gpc: boolean
  /** Whether this visitor must be asked; null until known. */
  required: boolean | null
  /** What is allowed right now (all off until ready). */
  choice: Choice<K>
  /** What the visitor saved, or null. GPC not applied. */
  stored: Choice<K> | null
  /** When the stored choice was made (ISO), or null. */
  storedAt: string | null
  /** Categories forced off by Global Privacy Control. */
  locked: K[]
}

export interface ConsentStore<K extends string = string> {
  readonly config: ConsentConfig<K>
  readonly categories: readonly Category<K>[]
  /** The current state; the same object until something changes. */
  get(): ConsentState<K>
  /** The state during server rendering and hydration: not ready, nothing allowed. */
  getServerSnapshot(): ConsentState<K>
  subscribe(listener: () => void): () => void
  /** Begin in the browser: listen for reopen events and look up the region. Safe to call again. */
  start(): void
  /**
   * Undo start(): stop listening, and forget the region and any reopened
   * banner, so the next start() looks them up afresh. The provider calls it
   * on unmount. What the visitor stored, and what has run, are kept.
   */
  stop(): void
  /** Save a choice (missing keys keep what is allowed now) and apply it. */
  save(choice: Partial<Choice<K>>): void
  acceptAll(): void
  rejectAll(): void
  /** Reopen the banner (footer "Cookie settings" links). */
  open(): void
  /** Close reopened settings without changing anything. */
  dismiss(): void
  /** Whether a category is allowed right now. */
  has(key: K): boolean
  /**
   * Record that something gated on this category has run. Withdrawing a
   * category that has run reloads the page, the only way to unload a script.
   */
  markLoaded(key: K): void
}

const isBrowser = () => typeof window !== "undefined" && typeof document !== "undefined"

function gpcEnabled(): boolean {
  if (typeof navigator === "undefined") return false
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
}

export function defineConsent<const K extends string>(config: ConsentConfig<K>): ConsentStore<K> {
  const { categories } = config
  const maxAgeDays = config.maxAgeDays ?? 180
  const changedEvent = `${config.eventPrefix}:consent-changed`
  const openEvent = `${config.eventPrefix}:consent-open`
  const regionKey = config.region?.cacheKey ?? `${config.eventPrefix}_region`
  const countries = config.region?.countries ?? EEA_UK_CH

  const listeners = new Set<() => void>()
  const loaded = new Set<K>()
  let started = false
  let session = 0
  let reopened = false
  /** Without `region` everyone is asked; with it, null until the lookup answers. */
  let required: boolean | null = config.region ? null : true
  /** A choice the browser refused to store: kept for the rest of the page view. */
  let unsaved: string | null = null

  const NONE = allOf(categories, false)
  const serverState: ConsentState<K> = {
    ready: false,
    decided: true,
    asking: false,
    gpc: false,
    required: null,
    choice: NONE,
    stored: null,
    storedAt: null,
    locked: [],
  }

  let cachedKey = ""
  let cachedState = serverState

  function rawCookie(): string | null {
    if (unsaved !== null) return unsaved
    try {
      return readCookie(document.cookie, config.cookie.name)
    } catch {
      return null
    }
  }

  function get(): ConsentState<K> {
    if (!isBrowser()) return serverState
    const raw = rawCookie()
    const gpc = gpcEnabled()
    const key = `${raw}|${required}|${reopened}|${gpc}`
    if (key === cachedKey) return cachedState
    const parsed = parseCookieValue(raw, { version: config.version, categories, legacy: config.legacy })
    const ready = parsed !== null || required !== null
    const resolved = resolve({ categories, stored: parsed?.choice ?? null, required: required ?? true, gpc })
    cachedKey = key
    cachedState = ready
      ? {
          ready: true,
          decided: resolved.decided,
          asking: !resolved.decided || reopened,
          gpc,
          required,
          choice: resolved.choice,
          stored: parsed?.choice ?? null,
          storedAt: parsed?.t ?? null,
          locked: resolved.locked,
        }
      : { ...serverState, gpc, required }
    return cachedState
  }

  function onOpen() {
    reopened = true
    notify()
  }

  function notify() {
    for (const listener of [...listeners]) listener()
  }

  function lookupRegion() {
    const region = config.region
    if (!region) return
    try {
      const cached = window.sessionStorage.getItem(regionKey)
      if (cached !== null) {
        required = requiresConsent(cached || null, countries)
        return
      }
    } catch {
      // Storage blocked: look it up.
    }
    const asked = session
    region
      .lookup()
      .then((country) => {
        if (asked !== session) return
        try {
          window.sessionStorage.setItem(regionKey, country ?? "")
        } catch {
          // Storage blocked.
        }
        required = requiresConsent(country, countries)
      })
      .catch(() => {
        // Not cached, so the next page tries again; until then, ask.
        if (asked === session) required = true
      })
      .finally(notify)
  }

  function clearStorage(keys: K[]) {
    const cookiePrefixes: string[] = []
    const storagePrefixes: string[] = []
    for (const c of categories) {
      if (!keys.includes(c.key)) continue
      cookiePrefixes.push(...(c.clear?.cookies ?? []))
      storagePrefixes.push(...(c.clear?.localStorage ?? []))
    }
    if (cookiePrefixes.length) {
      const host = window.location.hostname
      const domains = new Set<string | undefined>([undefined])
      if (config.cookie.domain) domains.add(`.${config.cookie.domain.replace(/^\./, "")}`)
      // Analytics tags write on the registrable domain even when served from a subdomain.
      if (host.includes(".")) domains.add(`.${host.split(".").slice(-2).join(".")}`)
      for (const part of document.cookie.split(";")) {
        const name = part.trim().split("=")[0]
        if (!name || !cookiePrefixes.some((p) => name.startsWith(p))) continue
        for (const domain of domains) {
          document.cookie = `${name}=; Max-Age=0; Path=/${domain ? `; Domain=${domain}` : ""}`
        }
      }
    }
    if (storagePrefixes.length) {
      try {
        for (const key of Object.keys(window.localStorage)) {
          if (storagePrefixes.some((p) => key.startsWith(p))) window.localStorage.removeItem(key)
        }
      } catch {
        // Storage blocked: nothing stored there either.
      }
    }
  }

  function save(partial: Partial<Choice<K>>) {
    if (!isBrowser()) return
    const before = get()
    const gpc = gpcEnabled()
    const choice = applyGpc(categories, { ...before.choice, ...partial } as Choice<K>, gpc)
    const value = serializeCookieValue({ choice, t: new Date().toISOString() }, { version: config.version, categories })
    let kept = false
    try {
      document.cookie = cookieAssignment({
        name: config.cookie.name,
        value,
        maxAgeDays,
        hostname: window.location.hostname,
        secure: window.location.protocol === "https:",
        domain: config.cookie.domain,
      })
      unsaved = null
      kept = readCookie(document.cookie, config.cookie.name) === value
    } catch {
      // Cookies blocked.
    }
    // Refused by the browser: the choice holds for this page view only.
    unsaved = kept ? null : value
    reopened = false

    const after = get()
    const gone = withdrawn(categories, before.choice, after.choice)
    if (gone.length) clearStorage(gone)
    window.dispatchEvent(new CustomEvent(changedEvent, { detail: after }))
    notify()
    // A script that already ran can't be unloaded; a reload is the honest way to take it away.
    if (gone.some((k) => loaded.has(k))) window.location.reload()
  }

  return {
    config,
    categories,
    get,
    getServerSnapshot: () => serverState,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    start() {
      if (started || !isBrowser()) return
      started = true
      window.addEventListener(openEvent, onOpen)
      lookupRegion()
      notify()
    },
    stop() {
      if (!started) return
      started = false
      session += 1
      window.removeEventListener(openEvent, onOpen)
      reopened = false
      if (config.region) required = null
      notify()
    },
    save,
    acceptAll: () => save(allOf(categories, true)),
    rejectAll: () => save(allOf(categories, false)),
    open() {
      if (isBrowser()) window.dispatchEvent(new Event(openEvent))
    },
    dismiss() {
      reopened = false
      notify()
    },
    has: (key) => get().choice[key] === true,
    markLoaded: (key) => {
      loaded.add(key)
    },
  }
}

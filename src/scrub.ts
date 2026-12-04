/**
 * URL scrubbing for analytics events: query strings are an allow-list, so a
 * reset token, an OAuth code or a search term typed into a URL never leaves
 * the browser. No dependencies; `loadPostHog({ scrub })` wires it into
 * posthog-js, and `createUrlScrubber` is exported for anything else.
 */

export interface UrlScrubOptions {
  /**
   * Query parameters to keep, besides `utm_*` (always kept). Exact names, or
   * a prefix ending in `*` ("ref_*"). Everything else is dropped, so a
   * parameter added to the app later is private until someone lists it here.
   * List only low-cardinality labels (plan, source, view), never anything a
   * visitor typed or a secret.
   */
  allowParams?: readonly string[]
  /**
   * Paths that carry a secret or an id worth hiding, as patterns whose
   * `:name` segments are replaced: "/s/:token" turns `/s/abc123/embed` into
   * `/s/[token]/embed`. A pattern matches from the start of the path.
   */
  redactPaths?: readonly string[]
  /** Keep `#fragments`. Off by default: some sign-in flows put tokens there. */
  keepHash?: boolean
}

export interface UrlScrubber {
  /** Scrub one absolute or relative URL. */
  url(value: string): string
  /** Scrub one path with no query ("/s/abc" → "/s/[token]"). */
  path(value: string): string
  /** Scrub every URL inside a piece of text (a message, an elements chain). */
  text(value: string): string
  /**
   * Scrub an analytics event at any depth, returning a copy: URLs inside
   * nested objects and arrays (posthog-js nests copies of the page URL in
   * `$web_vitals`, `$set`, `$set_once`, …) are scrubbed too.
   */
  event<T>(event: T): T
}

const ABSOLUTE = /https?:\/\/[^\s"'<>\\]+/gi
const ORIGIN = /^(https?:\/\/[^/?#]*)(.*)$/i
const HREF_ATTR = /((?:^|[^a-z])href=")((?:[^"\\]|\\.)*)(")/gi
/** Keys whose value is a URL even when it is relative ("/save?u=…"). */
const URL_KEY = /(url|href|uri|referrer|location)$/i
const PATH_KEY = /pathname$/i
/** Deep enough for any event posthog-js builds; a guard, not a limit anyone should meet. */
const MAX_DEPTH = 12

/** rrweb event types whose payload is small and may hold URLs: Meta, Custom, Plugin. */
const REPLAY_WALKED = new Set([4, 5, 6])

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "))
  } catch {
    return value
  }
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function createUrlScrubber(options: UrlScrubOptions = {}): UrlScrubber {
  const exact = new Set<string>()
  const prefixes = ["utm_"]
  for (const name of options.allowParams ?? []) {
    if (name.endsWith("*")) prefixes.push(name.slice(0, -1).toLowerCase())
    else exact.add(name.toLowerCase())
  }
  const allowed = (rawKey: string) => {
    const key = decode(rawKey).toLowerCase()
    return exact.has(key) || prefixes.some((prefix) => prefix !== "" && key.startsWith(prefix))
  }

  const rules = (options.redactPaths ?? []).map((pattern) => pattern.split("/").filter(Boolean))

  const path = (value: string): string => {
    if (!rules.length || !value.startsWith("/")) return value
    const segments = value.split("/")
    // segments[0] is "" (the leading slash); a trailing "" is a trailing slash.
    for (const rule of rules) {
      if (segments.length - 1 < rule.length) continue
      const matches = rule.every((part, i) => {
        const segment = segments[i + 1]
        return part.startsWith(":") ? segment !== "" : part === segment
      })
      if (!matches) continue
      const out = segments.slice()
      rule.forEach((part, i) => {
        if (part.startsWith(":")) out[i + 1] = `[${part.slice(1)}]`
      })
      return out.join("/")
    }
    return value
  }

  const url = (value: string): string => {
    const hashAt = value.indexOf("#")
    const hash = hashAt === -1 ? "" : value.slice(hashAt)
    const beforeHash = hashAt === -1 ? value : value.slice(0, hashAt)
    const queryAt = beforeHash.indexOf("?")
    const query = queryAt === -1 ? "" : beforeHash.slice(queryAt + 1)
    const base = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt)

    const absolute = ORIGIN.exec(base)
    const scrubbedBase = absolute ? absolute[1] + path(absolute[2] ?? "") : path(base)
    const kept = query
      .split("&")
      .filter((pair) => pair !== "" && allowed(pair.split("=", 1)[0] ?? ""))
      .join("&")
    return scrubbedBase + (kept ? `?${kept}` : "") + (options.keepHash ? hash : "")
  }

  const text = (value: string): string =>
    value.includes("://") ? value.replace(ABSOLUTE, (match) => url(match)) : value

  const str = (value: string, key: string): string => {
    if (key === "$elements_chain") {
      return value.replace(HREF_ATTR, (_m, open: string, href: string, close: string) => open + url(href) + close)
    }
    if (URL_KEY.test(key) && /^[/?]/.test(value)) return url(value)
    if (PATH_KEY.test(key)) return path(value)
    return text(value)
  }

  const walk = (value: unknown, key: string, depth: number): unknown => {
    if (typeof value === "string") return str(value, key)
    if (depth >= MAX_DEPTH) return value
    if (Array.isArray(value)) {
      if (key === "$snapshot_data") return value.map((item) => replay(item, depth + 1))
      return value.map((item) => walk(item, key, depth + 1))
    }
    if (isPlain(value)) {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(value)) out[k] = walk(v, k, depth + 1)
      return out
    }
    return value
  }

  // Session-replay payloads: the DOM snapshots (types 2 and 3) are large,
  // often compressed, and masked by posthog-js's own replay settings, so
  // they pass through; the page URL lives in the small Meta/Custom/Plugin
  // events, which are walked.
  const replay = (item: unknown, depth: number): unknown => {
    if (isPlain(item) && typeof item.type === "number" && !REPLAY_WALKED.has(item.type)) return item
    return walk(item, "", depth)
  }

  return {
    url,
    path,
    text,
    event: <T>(event: T): T => walk(event, "", 0) as T,
  }
}

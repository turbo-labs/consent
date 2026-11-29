import { describe, expect, it } from "vitest"

import {
  consentCookie,
  consentModeSignals,
  cookieAssignment,
  cookieDomainFor,
  legacy,
  parseCookieValue,
  requiresConsent,
  resolve,
  serializeCookieValue,
  withdrawn,
} from "../src/index.js"
import { CATEGORIES, store } from "./helpers.js"

const ON = { analytics: true, marketing: true, functional: true }
const OFF = { analytics: false, marketing: false, functional: false }
const ANALYTICS = { analytics: true, marketing: false, functional: false }

describe("requiresConsent", () => {
  it("asks visitors in the EEA, the UK and Switzerland", () => {
    for (const c of ["DE", "fr", " IE ", "NO", "IS", "LI", "GB", "CH"]) expect(requiresConsent(c)).toBe(true)
  })
  it("does not ask visitors elsewhere", () => {
    for (const c of ["US", "CA", "BR", "JP", "IN"]) expect(requiresConsent(c)).toBe(false)
  })
  it("asks when the country is unknown or unusable", () => {
    for (const c of [null, undefined, "", "XX", "T1", "USA", "1"]) expect(requiresConsent(c)).toBe(true)
  })
  it("takes a site's own list", () => {
    expect(requiresConsent("US", ["US"])).toBe(true)
    expect(requiresConsent("DE", ["US"])).toBe(false)
  })
})

describe("resolve", () => {
  // stored × required × gpc → allowed, decided, locked. Spelled out, not computed.
  const rows: [string, typeof ON | null, boolean, boolean, typeof ON, boolean, string[]][] = [
    ["asked, no choice", null, true, false, OFF, false, []],
    ["asked, no choice, GPC", null, true, true, OFF, false, ["marketing"]],
    ["not asked, no choice", null, false, false, ON, true, []],
    ["not asked, no choice, GPC", null, false, true, { ...ON, marketing: false }, true, ["marketing"]],
    ["asked, refused", OFF, true, false, OFF, true, []],
    ["not asked, refused", OFF, false, false, OFF, true, []],
    ["asked, analytics only", ANALYTICS, true, false, ANALYTICS, true, []],
    ["asked, all granted", ON, true, false, ON, true, []],
    ["asked, all granted, GPC", ON, true, true, { ...ON, marketing: false }, true, ["marketing"]],
    ["not asked, all granted, GPC", ON, false, true, { ...ON, marketing: false }, true, ["marketing"]],
  ]
  for (const [name, stored, required, gpc, choice, decided, locked] of rows) {
    it(name, () => {
      expect(resolve({ categories: CATEGORIES, stored, required, gpc })).toEqual({ choice, decided, locked })
    })
  }

  it("honours defaultOn: false outside the region", () => {
    const categories = CATEGORIES.map((c) => (c.key === "marketing" ? { ...c, defaultOn: false } : c))
    expect(resolve({ categories, stored: null, required: false, gpc: false }).choice).toEqual({
      ...ON,
      marketing: false,
    })
  })
})

describe("withdrawn", () => {
  it("lists only what was on and is now off", () => {
    expect(withdrawn(CATEGORIES, ON, ANALYTICS)).toEqual(["marketing", "functional"])
    expect(withdrawn(CATEGORIES, ANALYTICS, ON)).toEqual([])
  })
})

describe("consentModeSignals", () => {
  it("denies everything but security without a choice", () => {
    expect(consentModeSignals(CATEGORIES, null)).toEqual({
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      functionality_storage: "denied",
      personalization_storage: "denied",
      security_storage: "granted",
    })
  })
  it("grants each category's signals and denies the unmapped ones", () => {
    expect(consentModeSignals(CATEGORIES, ANALYTICS)).toMatchObject({
      analytics_storage: "granted",
      ad_storage: "denied",
      functionality_storage: "denied",
      personalization_storage: "denied",
    })
    expect(consentModeSignals(CATEGORIES, ON)).toMatchObject({
      ad_user_data: "granted",
      personalization_storage: "denied",
    })
  })
})

describe("the cookie", () => {
  const opts = { version: 1, categories: CATEGORIES }

  it("round-trips a choice", () => {
    const value = serializeCookieValue({ choice: ANALYTICS, t: "2026-11-28T10:00:00.000Z" }, opts)
    expect(JSON.parse(decodeURIComponent(value))).toEqual({
      v: 1,
      c: { analytics: 1, marketing: 0, functional: 0 },
      t: "2026-11-28T10:00:00.000Z",
    })
    expect(parseCookieValue(value, opts)).toEqual({ choice: ANALYTICS, t: "2026-11-28T10:00:00.000Z" })
  })

  it("treats missing, garbled, other-version or incomplete values as no choice", () => {
    const enc = (v: unknown) => encodeURIComponent(JSON.stringify(v))
    for (const raw of [
      null,
      "",
      "not-json",
      enc([1]),
      enc({ v: 2, c: { analytics: 1, marketing: 0, functional: 0 } }),
      enc({ v: 1, c: { analytics: 1, marketing: 0 } }),
      enc({ v: 1, c: { analytics: true, marketing: 0, functional: 0 } }),
    ]) {
      expect(parseCookieValue(raw, opts)).toBeNull()
    }
  })

  it("is shared on the configured domain and its subdomains only", () => {
    expect(cookieDomainFor("example.com", ".example.com")).toBe(".example.com")
    expect(cookieDomainFor("app.example.com", "example.com")).toBe(".example.com")
    expect(cookieDomainFor("notexample.com", ".example.com")).toBeUndefined()
    expect(cookieDomainFor("localhost", ".example.com")).toBeUndefined()
    expect(cookieDomainFor("example-git-main.vercel.app", ".example.com")).toBeUndefined()
    expect(cookieDomainFor("example.com", undefined)).toBeUndefined()
  })

  it("is written with Path, Max-Age, SameSite=Lax, Secure on https and the shared domain", () => {
    expect(
      cookieAssignment({ name: "c", value: "v", maxAgeDays: 180, hostname: "app.example.com", secure: true, domain: ".example.com" }),
    ).toBe("c=v; Path=/; Max-Age=15552000; SameSite=Lax; Secure; Domain=.example.com")
    expect(
      cookieAssignment({ name: "c", value: "v", maxAgeDays: 180, hostname: "localhost", secure: false, domain: ".example.com" }),
    ).toBe("c=v; Path=/; Max-Age=15552000; SameSite=Lax")
  })
})

describe("legacy readers", () => {
  it("read shipstar.ai's cookie, byte for byte, keeping its timestamp", () => {
    const raw =
      "%7B%22v%22%3A1%2C%22analytics%22%3Atrue%2C%22marketing%22%3Afalse%2C%22functional%22%3Atrue%2C%22ts%22%3A1764000000000%7D"
    expect(parseCookieValue(raw, { version: 1, categories: CATEGORIES, legacy: [legacy.shipstarV1] })).toEqual({
      choice: { analytics: true, marketing: false, functional: true },
      t: "2025-11-24T16:00:00.000Z",
    })
  })

  it("read compliapi.com's cookie, byte for byte", () => {
    const categories = [
      { key: "analytics", label: "Analytics" },
      { key: "advertising", label: "Advertising", saleOrShare: true },
    ] as const
    const raw = "%7B%22a%22%3A1%2C%22m%22%3A0%2C%22t%22%3A%222025-11-24T16%3A00%3A00.000Z%22%7D"
    expect(parseCookieValue(raw, { version: 1, categories, legacy: [legacy.compliapiV0] })).toEqual({
      choice: { analytics: true, advertising: false },
      t: "2025-11-24T16:00:00.000Z",
    })
    const bad = encodeURIComponent(JSON.stringify({ a: 2, m: 0 }))
    expect(parseCookieValue(bad, { version: 1, categories, legacy: [legacy.compliapiV0] })).toBeNull()
  })

  it("never misread a current cookie of an older version as a refusal after a version bump", () => {
    const v1 = serializeCookieValue({ choice: ANALYTICS, t: "" }, { version: 1, categories: CATEGORIES })
    expect(parseCookieValue(v1, { version: 2, categories: CATEGORIES, legacy: [legacy.shipstarV1] })).toBeNull()
  })

  it("are ignored when they lack a category the site now has", () => {
    const raw = encodeURIComponent(JSON.stringify({ a: 1, m: 1, t: "" }))
    expect(parseCookieValue(raw, { version: 1, categories: CATEGORIES, legacy: [legacy.compliapiV0] })).toBeNull()
  })
})

describe("consentCookie", () => {
  const config = { cookie: { name: "test_consent" }, version: 3, categories: CATEGORIES }
  const read = (value: string) => parseCookieValue(value, { version: 3, categories: CATEGORIES })

  it("seeds a choice the store reads back", () => {
    const cookie = consentCookie(config, "reject-all", "2026-11-28T10:00:00.000Z")
    expect(cookie.name).toBe("test_consent")
    expect(read(cookie.value)).toEqual({ choice: OFF, t: "2026-11-28T10:00:00.000Z" })
    expect(read(consentCookie(config, "accept-all").value)?.choice).toEqual(ON)
  })

  it("turns off every key a partial choice leaves out", () => {
    expect(read(consentCookie(config, { analytics: true }).value)?.choice).toEqual(ANALYTICS)
  })

  it("takes a store as well as its config", () => {
    const s = store({ version: 3 })
    expect(consentCookie(s, "accept-all", "x")).toEqual(consentCookie(config, "accept-all", "x"))
  })
})

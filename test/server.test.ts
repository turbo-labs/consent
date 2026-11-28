import { describe, expect, it } from "vitest"

import { countryFromHeaders } from "../src/server.js"

describe("countryFromHeaders", () => {
  it("prefers Cloudflare's country over Vercel's", () => {
    expect(countryFromHeaders(new Headers({ "cf-ipcountry": "de", "x-vercel-ip-country": "US" }))).toBe("DE")
  })
  it("falls back to Vercel's", () => {
    expect(countryFromHeaders(new Headers({ "x-vercel-ip-country": "fr" }))).toBe("FR")
    expect(countryFromHeaders(new Headers({ "cf-ipcountry": "XX", "x-vercel-ip-country": "FR" }))).toBe("FR")
  })
  it("is null when unknown, Tor or garbled", () => {
    for (const value of ["XX", "T1", "", "USA"]) expect(countryFromHeaders(new Headers({ "cf-ipcountry": value }))).toBeNull()
    expect(countryFromHeaders(new Headers())).toBeNull()
  })
  it("reads a plain header object too (Node's IncomingMessage.headers)", () => {
    expect(countryFromHeaders({ "cf-ipcountry": "GB" })).toBe("GB")
    expect(countryFromHeaders({ "x-vercel-ip-country": ["CH"] })).toBe("CH")
  })
})

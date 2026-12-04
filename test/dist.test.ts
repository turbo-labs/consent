/// <reference types="node" />
// The built files are what consumers install (dist/ is committed): check
// they load, export the API, and keep the client directive Next.js needs.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

describe("dist", () => {
  it("exports the API from each entry point", async () => {
    const core = await import("../dist/index.js")
    const gtm = await import("../dist/gtm.js")
    const posthog = await import("../dist/posthog.js")
    const server = await import("../dist/server.js")
    const react = await import("../dist/react/index.js")
    expect(Object.keys(core)).toEqual(expect.arrayContaining(["defineConsent", "legacy", "resolve", "EEA_UK_CH", "consentCookie"]))
    expect(Object.keys(gtm)).toEqual(expect.arrayContaining(["loadGtm", "pushConsentMode", "gtag"]))
    expect(Object.keys(posthog).sort()).toEqual(["createUrlScrubber", "loadPostHog", "withUrlScrubbing"])
    expect(Object.keys(server)).toEqual(["countryFromHeaders"])
    expect(Object.keys(react)).toEqual(expect.arrayContaining(["ConsentProvider", "ConsentBanner", "useConsent", "WhenConsented"]))
  })

  it("marks the React modules as client components", () => {
    for (const file of ["context.js", "banner.js"]) {
      expect(readFileSync(`${process.cwd()}/dist/react/${file}`, "utf8").startsWith('"use client";')).toBe(true)
    }
  })
})

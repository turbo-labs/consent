import { describe, expect, it } from "vitest"

import { createUrlScrubber } from "../src/scrub.js"

const scrubber = createUrlScrubber({
  allowParams: ["plan", "ref_*"],
  redactPaths: ["/s/:token", "/teams/:team/invites/:code"],
})

describe("url", () => {
  it("keeps utm_* and listed parameters, and drops every other one", () => {
    expect(scrubber.url("https://app.example.com/save?u=https%3A%2F%2Fsecret.example%2F&utm_source=news&plan=team&token=abc")).toBe(
      "https://app.example.com/save?utm_source=news&plan=team",
    )
    expect(scrubber.url("https://example.com/?q=typed+words")).toBe("https://example.com/")
    expect(scrubber.url("https://example.com/x?ref_code=1&referrer=2&UTM_Medium=cpc")).toBe(
      "https://example.com/x?ref_code=1&UTM_Medium=cpc",
    )
  })

  it("matches an encoded parameter name by what it decodes to", () => {
    expect(scrubber.url("/x?pl%61n=team&%74oken=abc")).toBe("/x?pl%61n=team")
    expect(scrubber.url("/x?%E0%A4%A=1&plan=solo")).toBe("/x?plan=solo")
  })

  it("drops the fragment unless asked to keep it", () => {
    expect(scrubber.url("https://example.com/cb#access_token=abc")).toBe("https://example.com/cb")
    expect(scrubber.url("https://example.com/cb?code=1#frag?plan=team")).toBe("https://example.com/cb")
    expect(createUrlScrubber({ keepHash: true }).url("/pricing?x=1#faq")).toBe("/pricing#faq")
  })

  it("handles relative URLs, bare queries and URLs with nothing to remove", () => {
    expect(scrubber.url("/save?u=x&utm_campaign=y")).toBe("/save?utm_campaign=y")
    expect(scrubber.url("?token=abc")).toBe("")
    expect(scrubber.url("https://example.com")).toBe("https://example.com")
    expect(scrubber.url("https://example.com/a/b/")).toBe("https://example.com/a/b/")
    expect(scrubber.url("")).toBe("")
  })

  it("redacts the named path segments, on absolute and relative URLs", () => {
    expect(scrubber.url("https://app.example.com/s/abc123?x=1")).toBe("https://app.example.com/s/[token]")
    expect(scrubber.url("/s/abc123/embed")).toBe("/s/[token]/embed")
    expect(scrubber.url("/teams/7/invites/zzz/")).toBe("/teams/[team]/invites/[code]/")
    expect(scrubber.path("/s/abc123")).toBe("/s/[token]")
  })

  it("leaves paths that only look similar alone", () => {
    expect(scrubber.path("/s")).toBe("/s")
    expect(scrubber.path("/s/")).toBe("/s/")
    expect(scrubber.path("/settings/abc")).toBe("/settings/abc")
    expect(scrubber.path("/teams/7/members/zzz")).toBe("/teams/7/members/zzz")
    expect(scrubber.url("https://s/abc")).toBe("https://s/abc")
  })

  it("keeps only utm_* with no options", () => {
    expect(createUrlScrubber().url("/s/abc?plan=team&utm_term=a")).toBe("/s/abc?utm_term=a")
  })
})

describe("text", () => {
  it("scrubs every URL inside a message", () => {
    expect(scrubber.text('Failed to fetch "https://api.example.com/v2/search?q=my+diagnosis" (see https://example.com/s/tok?plan=solo)')).toBe(
      'Failed to fetch "https://api.example.com/v2/search" (see https://example.com/s/[token]?plan=solo)',
    )
    expect(scrubber.text("no urls here? none")).toBe("no urls here? none")
  })
})

describe("event", () => {
  const MARK = "SECRETMARK"
  const leaky = `https://app.example.com/s/${MARK}?q=${MARK}&utm_source=news`
  const clean = "https://app.example.com/s/[token]?utm_source=news"

  it("scrubs URLs at any depth, including the copies $web_vitals nests", () => {
    const timestamp = new Date()
    const event = {
      event: "$web_vitals",
      timestamp,
      properties: {
        $current_url: leaky,
        $pathname: `/s/${MARK}`,
        $prev_pageview_pathname: `/s/${MARK}/embed`,
        $referrer: `https://www.example.org/search?q=${MARK}`,
        $web_vitals_LCP_value: 1234.5,
        $web_vitals_LCP_event: {
          $current_url: leaky,
          navigationURL: `/s/${MARK}?q=${MARK}`,
          attribution: { url: leaky, entries: [{ name: leaky, startTime: 3 }] },
        },
        $session_entry_url: leaky,
        count: 2,
        flag: true,
        nothing: null,
      },
      $set: { $current_url: leaky },
      $set_once: { $initial_current_url: leaky, $initial_pathname: `/s/${MARK}` },
    }
    const out = scrubber.event(event)
    expect(JSON.stringify(out)).not.toContain(MARK)
    expect(out.properties.$current_url).toBe(clean)
    expect(out.properties.$web_vitals_LCP_event.$current_url).toBe(clean)
    expect(out.properties.$web_vitals_LCP_event.navigationURL).toBe("/s/[token]")
    expect(out.properties.$web_vitals_LCP_event.attribution.entries[0]).toEqual({ name: clean, startTime: 3 })
    expect(out.properties.$referrer).toBe("https://www.example.org/search")
    expect(out.$set_once.$initial_pathname).toBe("/s/[token]")
    expect(out.properties).toMatchObject({ $web_vitals_LCP_value: 1234.5, count: 2, flag: true, nothing: null })
    expect(out.timestamp).toBe(timestamp)
    // A copy: the event handed in is untouched.
    expect(event.properties.$current_url).toBe(leaky)
  })

  it("scrubs link targets in the elements chain and the elements list", () => {
    const out = scrubber.event({
      properties: {
        $elements_chain: `a.link:attr__href="/s/${MARK}?q=${MARK}&plan=team"nth-child="1";a:attr__href="${leaky}"text="Open"`,
        $elements: [{ tag_name: "a", attr__href: `/save?u=${MARK}`, $el_text: "Open" }],
      },
    })
    expect(JSON.stringify(out)).not.toContain(MARK)
    expect(out.properties.$elements_chain).toBe(
      'a.link:attr__href="/s/[token]?plan=team"nth-child="1";a:attr__href="https://app.example.com/s/[token]?utm_source=news"text="Open"',
    )
    expect(out.properties.$elements[0]).toEqual({ tag_name: "a", attr__href: "/save", $el_text: "Open" })
  })

  it("scrubs URLs quoted inside exception messages", () => {
    const out = scrubber.event({
      properties: { $exception_list: [{ type: "Error", value: `GET ${leaky} failed`, stacktrace: { frames: [{ filename: "https://app.example.com/_next/static/chunks/1.js", lineno: 3 }] } }] },
    })
    expect(out.properties.$exception_list[0].value).toBe(`GET ${clean} failed`)
    expect(out.properties.$exception_list[0].stacktrace.frames[0]).toEqual({ filename: "https://app.example.com/_next/static/chunks/1.js", lineno: 3 })
  })

  it("scrubs the page URL in replay events and passes the DOM snapshots through", () => {
    const dom = { type: 2, data: { node: { href: leaky } } }
    const out = scrubber.event({
      event: "$snapshot",
      properties: {
        $snapshot_data: [
          { type: 4, data: { href: leaky, width: 800 } },
          { type: 5, data: { tag: "$pageview", payload: { href: leaky } } },
          { type: 6, data: { plugin: "rrweb/console@1", payload: { payload: [`loaded ${leaky}`] } } },
          dom,
        ],
      },
    })
    const [meta, custom, plugin, snapshot] = out.properties.$snapshot_data
    expect(JSON.stringify([meta, custom, plugin])).not.toContain(MARK)
    expect(meta).toEqual({ type: 4, data: { href: clean, width: 800 } })
    expect(snapshot).toBe(dom)
  })

  it("survives cycles and leaves class instances alone", () => {
    const cyclic: Record<string, unknown> = { $current_url: leaky }
    cyclic.self = cyclic
    const instance = new URL(leaky)
    const out = scrubber.event({ properties: cyclic, instance })
    expect(out.properties.$current_url).toBe(clean)
    expect(out.instance).toBe(instance)
  })
})

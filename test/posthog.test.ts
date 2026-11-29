import { beforeEach, describe, expect, it, vi } from "vitest"

import { loadPostHog, type PostHogClient } from "../src/posthog.js"
import { clearPage, store, watchNavigations } from "./helpers.js"

const navigations = watchNavigations()

/** Records calls the way posthog-js behaves: `init` sets `__loaded`. */
function fakeClient(loaded = false) {
  const calls: string[] = []
  const client: PostHogClient & { calls: string[] } = {
    calls,
    __loaded: loaded,
    init: vi.fn((token: string) => {
      calls.push(`init:${token}`)
      client.__loaded = true
    }),
    opt_in_capturing: () => calls.push("opt_in"),
    opt_out_capturing: () => calls.push("opt_out"),
    reset: () => calls.push("reset"),
  }
  return client
}

beforeEach(() => {
  clearPage()
  navigations.length = 0
})

describe("loadPostHog", () => {
  it("does nothing without a token", () => {
    const s = store()
    s.acceptAll()
    const client = fakeClient()
    loadPostHog(s, { client, token: undefined })
    expect(client.calls).toEqual([])
  })

  it("initialises nothing before a choice, or after a refusal", () => {
    const s = store()
    const client = fakeClient()
    loadPostHog(s, { client, token: "phc_1" })
    expect(client.calls).toEqual([])
    s.save({ marketing: true, functional: true })
    expect(client.calls).toEqual([])
  })

  it("initialises once analytics is allowed, with the options given, and calls onStart", () => {
    const s = store()
    const client = fakeClient()
    const onStart = vi.fn()
    loadPostHog(s, { client, token: "phc_1", options: { api_host: "https://ph.example.com" }, onStart })
    s.save({ analytics: true })
    s.save({ marketing: true })
    expect(client.calls).toEqual(["init:phc_1"])
    expect(client.init).toHaveBeenCalledWith("phc_1", { api_host: "https://ph.example.com" })
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onStart).toHaveBeenCalledWith(client)
  })

  it("starts at once when the stored choice already allows it", () => {
    const s = store()
    s.save({ analytics: true })
    const client = fakeClient()
    loadPostHog(s, { client, token: "phc_1" })
    expect(client.calls).toEqual(["init:phc_1"])
  })

  it("opts out and resets on withdrawal, and the page reloads because it ran", () => {
    const s = store()
    const client = fakeClient()
    loadPostHog(s, { client, token: "phc_1" })
    s.save({ analytics: true })
    s.save({ analytics: false })
    expect(client.calls).toEqual(["init:phc_1", "opt_out", "reset"])
    expect(navigations).toHaveLength(1)
  })

  it("opts a client initialised elsewhere out when consent is missing, and back in when given", () => {
    const s = store()
    s.save({ analytics: false })
    const client = fakeClient(true)
    const onStart = vi.fn()
    loadPostHog(s, { client, token: "phc_1", onStart })
    expect(client.calls).toEqual(["opt_out", "reset"])
    s.save({ analytics: true })
    expect(client.calls).toEqual(["opt_out", "reset", "opt_in"])
    expect(onStart).toHaveBeenCalledTimes(1)
  })

  it("takes another gating category", () => {
    const s = store()
    const client = fakeClient()
    loadPostHog(s, { client, token: "phc_1", category: "functional" })
    s.save({ analytics: true })
    expect(client.calls).toEqual([])
    s.save({ functional: true })
    expect(client.calls).toEqual(["init:phc_1"])
  })

  it("stops listening when cleaned up before consent", () => {
    const s = store()
    const client = fakeClient()
    const stop = loadPostHog(s, { client, token: "phc_1" })
    stop()
    s.acceptAll()
    expect(client.calls).toEqual([])
  })
})

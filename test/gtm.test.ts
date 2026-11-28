import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { loadGtm } from "../src/gtm.js"
import { clearPage, store, tick, watchNavigations } from "./helpers.js"

const navigations = watchNavigations()
let n = 0
/** A fresh container id per test: a container loads once per page, and this file is one page. */
const nextId = () => `GTM-T${++n}`

const scripts = () => [...document.head.querySelectorAll("script")].map((s) => s.src)

function consentCommands(): unknown[][] {
  const layer = (window as unknown as { dataLayer?: unknown[] }).dataLayer ?? []
  return layer
    .filter((e) => typeof e === "object" && e !== null && !Array.isArray(e) && "length" in e)
    .map((e) => Array.from(e as ArrayLike<unknown>))
    .filter((args) => args[0] === "consent")
}

beforeEach(() => {
  clearPage()
  navigations.length = 0
})
afterEach(() => vi.useRealTimers())

describe("loadGtm", () => {
  it("does nothing without a container id", () => {
    const s = store()
    s.acceptAll()
    loadGtm(s, { id: undefined })
    expect(scripts()).toEqual([])
  })

  it("loads nothing before a choice, or after a refusal", () => {
    const s = store()
    const id = nextId()
    loadGtm(s, { id })
    expect(scripts()).toEqual([])
    s.save({ marketing: true, functional: true })
    expect(scripts()).toEqual([])
    expect(consentCommands()).toEqual([])
  })

  it("loads once analytics is allowed, with Consent Mode denied first, then the choice", async () => {
    const s = store()
    const id = nextId()
    loadGtm(s, { id })
    s.save({ analytics: true })
    await tick()

    expect(scripts()).toEqual([`https://www.googletagmanager.com/gtm.js?id=${id}`])
    const [first, second] = consentCommands()
    expect(first[1]).toBe("default")
    expect(Object.entries(first[2] as object).filter(([, v]) => v === "granted")).toEqual([["security_storage", "granted"]])
    expect(second[1]).toBe("update")
    expect(second[2]).toMatchObject({ analytics_storage: "granted", ad_storage: "denied" })
    const layer = (window as unknown as { dataLayer: unknown[] }).dataLayer
    expect(layer).toContainEqual(expect.objectContaining({ event: "gtm.js" }))
  })

  it("loads at once when the stored choice already allows it", async () => {
    const s = store()
    s.save({ analytics: true })
    const id = nextId()
    loadGtm(s, { id })
    await tick()
    expect(scripts()).toHaveLength(1)
  })

  it("waits delayMs after consent, and not at all if consent is withdrawn meanwhile", () => {
    vi.useFakeTimers()
    const s = store()
    const id = nextId()
    loadGtm(s, { id, delayMs: 3500 })
    s.save({ analytics: true })
    vi.advanceTimersByTime(3400)
    expect(scripts()).toEqual([])
    s.save({ analytics: false })
    vi.advanceTimersByTime(1000)
    expect(scripts()).toEqual([])
    s.save({ analytics: true })
    vi.advanceTimersByTime(3500)
    expect(scripts()).toHaveLength(1)
  })

  it("pushes an update on every later change, and only on a change", async () => {
    const s = store()
    const id = nextId()
    loadGtm(s, { id })
    s.save({ analytics: true })
    await tick()
    s.save({ marketing: true })
    s.save({ marketing: true })
    const updates = consentCommands().filter((c) => c[1] === "update")
    expect(updates).toHaveLength(2)
    expect(updates[1][2]).toMatchObject({ ad_storage: "granted", ad_user_data: "granted" })
  })

  it("loads a container once per page, however often it is asked", async () => {
    const s = store()
    s.acceptAll()
    const id = nextId()
    loadGtm(s, { id })
    loadGtm(s, { id })
    await tick()
    expect(scripts()).toHaveLength(1)
  })

  it("makes withdrawing a category it ran with reload the page", async () => {
    const s = store()
    const id = nextId()
    loadGtm(s, { id })
    s.save({ analytics: true, marketing: true })
    await tick()
    s.save({ marketing: false })
    expect(navigations).toHaveLength(1)
  })

  it("takes another gating category and script URL", async () => {
    const s = store()
    const id = nextId()
    loadGtm(s, { id, category: "marketing", src: "https://t.example.com/gtm.js?id={id}" })
    s.save({ analytics: true })
    await tick()
    expect(scripts()).toEqual([])
    s.save({ marketing: true })
    await tick()
    expect(scripts()).toEqual([`https://t.example.com/gtm.js?id=${id}`])
  })

  it("stops listening when cleaned up before consent", async () => {
    const s = store()
    const id = nextId()
    const stop = loadGtm(s, { id })
    stop()
    s.acceptAll()
    await tick()
    expect(scripts()).toEqual([])
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { legacy } from "../src/index.js"
import { clearPage, cookieDescriptor, plantCookie, readCookie, setGpc, store, stored, tick, watchNavigations } from "./helpers.js"

const navigations = watchNavigations()
let writes: string[] = []
let refuse = false

beforeEach(() => {
  clearPage()
  navigations.length = 0
  writes = []
  refuse = false
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get: () => cookieDescriptor.get!.call(document),
    set: (value: string) => {
      writes.push(value)
      if (refuse && value.startsWith("test_consent=")) return
      cookieDescriptor.set!.call(document, value)
    },
  })
})

afterEach(() => {
  delete (document as unknown as { cookie?: string }).cookie
  clearPage()
})

describe("without a region", () => {
  it("asks everyone at once and allows nothing", () => {
    const s = store()
    expect(s.get()).toMatchObject({ ready: true, decided: false, asking: true, required: true })
    expect(s.has("analytics")).toBe(false)
  })

  it("is not ready on the server", () => {
    expect(store().getServerSnapshot()).toMatchObject({ ready: false, asking: false })
  })

  it("keeps the same state object until something changes", () => {
    const s = store()
    expect(s.get()).toBe(s.get())
    s.acceptAll()
    const after = s.get()
    expect(after).toBe(s.get())
  })
})

describe("saving", () => {
  it("writes one cookie, on the shared domain, Secure, SameSite=Lax, for maxAgeDays", () => {
    const s = store({ maxAgeDays: 30 })
    s.acceptAll()
    const consentWrites = writes.filter((w) => w.startsWith("test_consent="))
    expect(consentWrites).toHaveLength(1)
    expect(consentWrites[0]).toMatch(/; Path=\/; Max-Age=2592000; SameSite=Lax; Secure; Domain=\.example\.com$/)
    expect(stored()).toEqual({ analytics: 1, marketing: 1, functional: 1 })
    expect(s.get()).toMatchObject({ decided: true, asking: false })
  })

  it("keeps what is allowed now for keys a partial save leaves out", () => {
    const s = store()
    s.save({ analytics: true })
    s.save({ functional: true })
    expect(stored()).toEqual({ analytics: 1, marketing: 0, functional: 1 })
  })

  it("announces the change on the window", () => {
    const s = store()
    const seen: unknown[] = []
    window.addEventListener("test:consent-changed", (e) => seen.push((e as CustomEvent).detail.choice))
    s.rejectAll()
    expect(seen).toEqual([{ analytics: false, marketing: false, functional: false }])
  })

  it("notifies subscribers", () => {
    const s = store()
    const listener = vi.fn()
    s.subscribe(listener)
    s.acceptAll()
    expect(listener).toHaveBeenCalled()
  })

  it("stores marketing off while GPC is on, whatever was accepted", () => {
    setGpc(true)
    const s = store()
    s.acceptAll()
    expect(stored()).toEqual({ analytics: 1, marketing: 0, functional: 1 })
    expect(s.get().locked).toEqual(["marketing"])
  })

  it("keeps a choice the browser refuses for the page view, instead of asking in a loop", () => {
    refuse = true
    const s = store()
    s.acceptAll()
    expect(readCookie("test_consent")).toBeNull()
    expect(s.get()).toMatchObject({ decided: true, asking: false })
    expect(s.has("analytics")).toBe(true)
  })
})

describe("a stored choice", () => {
  it("in today's format is honoured", () => {
    plantCookie(`test_consent=${encodeURIComponent(JSON.stringify({ v: 1, c: { analytics: 1, marketing: 0, functional: 1 }, t: "x" }))}`)
    expect(store().get()).toMatchObject({ decided: true, asking: false, choice: { analytics: true, marketing: false, functional: true }, storedAt: "x" })
  })

  it("in a legacy format is honoured, and rewritten in the current format on the next save", () => {
    plantCookie(`test_consent=${encodeURIComponent(JSON.stringify({ v: 1, analytics: true, marketing: false, functional: true, ts: 1764000000000 }))}`)
    const s = store({ legacy: [legacy.shipstarV1] })
    expect(s.get()).toMatchObject({ decided: true, choice: { analytics: true, marketing: false, functional: true } })
    s.save({ functional: false })
    expect(stored()).toEqual({ analytics: 1, marketing: 0, functional: 0 })
  })

  it("from an older version asks again", () => {
    plantCookie(`test_consent=${encodeURIComponent(JSON.stringify({ v: 1, c: { analytics: 1, marketing: 1, functional: 1 }, t: "" }))}`)
    expect(store({ version: 2 }).get()).toMatchObject({ decided: false, asking: true })
  })

  it("has marketing forced off while GPC is on", () => {
    setGpc(true)
    plantCookie(`test_consent=${encodeURIComponent(JSON.stringify({ v: 1, c: { analytics: 1, marketing: 1, functional: 1 }, t: "" }))}`)
    expect(store().get().choice).toEqual({ analytics: true, marketing: false, functional: true })
  })
})

describe("with a region", () => {
  const regional = (lookup: () => Promise<string | null>) =>
    store({ region: { lookup } })

  it("is not ready, and allows nothing, while the lookup is pending", () => {
    const s = regional(() => new Promise(() => {}))
    s.start()
    expect(s.get()).toMatchObject({ ready: false, asking: false })
    expect(s.has("analytics")).toBe(false)
  })

  it("needs no lookup when a choice is stored", () => {
    plantCookie(`test_consent=${encodeURIComponent(JSON.stringify({ v: 1, c: { analytics: 1, marketing: 0, functional: 0 }, t: "" }))}`)
    const lookup = vi.fn(() => new Promise<string | null>(() => {}))
    const s = regional(lookup)
    s.start()
    expect(s.get()).toMatchObject({ ready: true, decided: true, choice: { analytics: true } })
  })

  it("asks a visitor in the region, allowing nothing", async () => {
    const s = regional(async () => "DE")
    s.start()
    await tick()
    expect(s.get()).toMatchObject({ ready: true, required: true, asking: true, choice: { analytics: false, marketing: false } })
  })

  it("does not ask a visitor elsewhere, and allows the defaults", async () => {
    const s = regional(async () => "US")
    s.start()
    await tick()
    expect(s.get()).toMatchObject({ ready: true, required: false, decided: true, asking: false })
    expect(s.get().choice).toEqual({ analytics: true, marketing: true, functional: true })
    expect(readCookie("test_consent")).toBeNull() // nothing was chosen, nothing is stored
  })

  it("asks when the lookup answers null or fails", async () => {
    for (const lookup of [async () => null, async () => Promise.reject(new Error("down"))]) {
      sessionStorage.clear()
      const s = regional(lookup)
      s.start()
      await tick()
      expect(s.get()).toMatchObject({ ready: true, asking: true })
    }
  })

  it("looks the country up once per tab, but retries a failed lookup", async () => {
    const lookup = vi.fn(async () => "US")
    regional(lookup).start()
    await tick()
    regional(lookup).start()
    await tick()
    expect(lookup).toHaveBeenCalledTimes(1)

    sessionStorage.clear()
    const failing = vi.fn(async () => Promise.reject(new Error("down")))
    regional(failing).start()
    await tick()
    regional(failing).start()
    await tick()
    expect(failing).toHaveBeenCalledTimes(2)
  })

  it("reopens for a visitor elsewhere, and can be closed unchanged", async () => {
    const s = regional(async () => "US")
    s.start()
    await tick()
    s.open()
    expect(s.get().asking).toBe(true)
    s.dismiss()
    expect(s.get().asking).toBe(false)
    expect(readCookie("test_consent")).toBeNull()
  })
})

describe("withdrawing", () => {
  function plantTrackers() {
    plantCookie("_ga=GA1.1.1")
    plantCookie("_ga_ABC=GS1.1.2")
    cookieDescriptor.set!.call(document, "ph_key=1; Path=/") // host-only
    cookieDescriptor.set!.call(document, "_ga_host=3; Path=/")
    plantCookie("session=keep")
    localStorage.setItem("ph_state", "{}")
    localStorage.setItem("theme", "dark")
  }

  it("deletes the withdrawn category's cookies on every domain and its storage, and nothing else", () => {
    const s = store()
    s.acceptAll()
    plantTrackers()
    s.save({ analytics: false })
    for (const name of ["_ga", "_ga_ABC", "ph_key", "_ga_host"]) expect(readCookie(name)).toBeNull()
    expect(localStorage.getItem("ph_state")).toBeNull()
    expect(readCookie("session")).toBe("keep")
    expect(localStorage.getItem("theme")).toBe("dark")
  })

  it("deletes tracker cookies on the registrable domain even when the site shares no cookie domain", () => {
    const s = store({ cookie: { name: "test_consent" } })
    s.acceptAll()
    plantCookie("_ga=GA1.1.1") // GA writes on .example.com from app.example.com
    s.save({ analytics: false })
    expect(readCookie("_ga")).toBeNull()
  })

  it("leaves them alone when something else is withdrawn or granted", () => {
    const s = store()
    s.acceptAll()
    plantTrackers()
    s.save({ marketing: false })
    expect(readCookie("_ga")).toBe("GA1.1.1")
  })

  it("reloads only when something gated on a withdrawn category has run", () => {
    const s = store()
    s.acceptAll()
    s.save({ analytics: false })
    expect(navigations).toEqual([])

    s.acceptAll()
    s.markLoaded("analytics")
    s.save({ functional: false })
    expect(navigations).toEqual([])
    s.save({ analytics: false })
    expect(navigations.length).toBe(1)
  })
})

describe("stopping", () => {
  it("forgets the region and a reopened banner, keeping the stored choice, and looks again on start", async () => {
    const lookup = vi.fn(async () => "US")
    const s = store({ region: { lookup } })
    s.start()
    await tick()
    s.open()
    expect(s.get()).toMatchObject({ required: false, asking: true })
    s.stop()
    expect(s.get()).toMatchObject({ ready: false, asking: false })
    window.dispatchEvent(new Event("test:consent-open"))
    expect(s.get().asking).toBe(false) // no longer listening

    sessionStorage.setItem("test_region", "DE")
    s.start()
    expect(s.get()).toMatchObject({ ready: true, required: true, asking: true })
  })

  it("ignores a lookup that answers after the store was stopped", async () => {
    let answer: (country: string) => void = () => {}
    const s = store({ region: { lookup: () => new Promise((resolve) => (answer = resolve)) } })
    s.start()
    s.stop()
    answer("US")
    await tick()
    expect(s.get().required).toBeNull()
  })
})

describe("reopening", () => {
  it("opens through the window event a footer link dispatches, and closes unchanged", () => {
    const s = store()
    s.start()
    s.rejectAll()
    window.dispatchEvent(new Event("test:consent-open"))
    expect(s.get().asking).toBe(true)
    s.dismiss()
    expect(s.get().asking).toBe(false)
    expect(stored()).toEqual({ analytics: 0, marketing: 0, functional: 0 })
  })

  it("closes after a save", () => {
    const s = store()
    s.start()
    s.rejectAll()
    s.open()
    s.acceptAll()
    expect(s.get().asking).toBe(false)
  })
})

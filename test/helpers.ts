import { defineConsent, type Category, type ConsentConfig } from "../src/index.js"

export const CATEGORIES = [
  {
    key: "analytics",
    label: "Analytics",
    description: "How the site is used.",
    consentMode: ["analytics_storage"],
    clear: { cookies: ["_ga", "ph_"], localStorage: ["ph_"] },
  },
  {
    key: "marketing",
    label: "Marketing",
    description: "Which campaigns bring people here.",
    consentMode: ["ad_storage", "ad_user_data", "ad_personalization"],
    saleOrShare: true,
  },
  {
    key: "functional",
    label: "Support chat",
    description: "The help widget.",
    consentMode: ["functionality_storage"],
  },
] as const satisfies readonly Category[]

export type Key = (typeof CATEGORIES)[number]["key"]

export function store(overrides: Partial<ConsentConfig<Key>> = {}) {
  return defineConsent<Key>({
    cookie: { name: "test_consent", domain: ".example.com" },
    version: 1,
    eventPrefix: "test",
    categories: CATEGORIES,
    ...overrides,
  })
}

export const cookieDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!

export function plantCookie(nameValue: string) {
  cookieDescriptor.set!.call(document, `${nameValue}; Path=/; Domain=.example.com; Secure`)
}

export function clearPage() {
  for (const part of cookieDescriptor.get!.call(document).split(";")) {
    const name = part.trim().split("=")[0]
    if (!name) continue
    cookieDescriptor.set!.call(document, `${name}=; Max-Age=0; Path=/`)
    cookieDescriptor.set!.call(document, `${name}=; Max-Age=0; Path=/; Domain=.example.com`)
  }
  localStorage.clear()
  sessionStorage.clear()
  document.head.querySelectorAll("script").forEach((s) => s.remove())
  delete (window as unknown as { dataLayer?: unknown }).dataLayer
  setGpc(false)
}

export function setGpc(on: boolean) {
  Object.defineProperty(navigator, "globalPrivacyControl", { value: on, configurable: true })
}

export function readCookie(name: string): string | null {
  for (const part of document.cookie.split(";")) {
    const [key, ...rest] = part.trim().split("=")
    if (key === name) return rest.join("=")
  }
  return null
}

/** The stored choice in the package's own format. */
export function stored(name = "test_consent"): Record<string, number> | null {
  const raw = readCookie(name)
  return raw ? JSON.parse(decodeURIComponent(raw)).c : null
}

/** jsdom reports `location.reload()` as a navigation it can't perform. */
export function watchNavigations(): string[] {
  const seen: string[] = []
  const vc = (globalThis as unknown as {
    jsdom: { virtualConsole: { on: (e: string, fn: (err: Error) => void) => void } }
  }).jsdom.virtualConsole
  vc.on("jsdomError", (error) => {
    if (/navigation|reload/i.test(error.message)) seen.push(error.message)
  })
  return seen
}

export const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

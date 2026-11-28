/**
 * Google Tag Manager, loaded only with consent, with Google Consent Mode v2
 * told "denied" before the container starts and updated on every change.
 */
import { consentModeSignals, type ConsentModeSignal } from "./core.js"
import type { ConsentStore } from "./store.js"

type DataLayerWindow = { dataLayer?: unknown[] }

function dataLayer(): unknown[] {
  const w = window as unknown as DataLayerWindow
  w.dataLayer = w.dataLayer ?? []
  return w.dataLayer
}

/**
 * Push a gtag command. Google's tags read the `arguments` object itself off
 * the dataLayer and ignore a plain array, hence the function.
 */
export function gtag(..._args: unknown[]): void {
  // eslint-disable-next-line prefer-rest-params
  dataLayer().push(arguments)
}

/** `consent default` (once, before the container) or `consent update`. */
export function pushConsentMode(
  command: "default" | "update",
  signals: Record<ConsentModeSignal, "granted" | "denied">,
): void {
  gtag("consent", command, signals)
}

export interface LoadGtmOptions<K extends string> {
  /** The container id. Nothing happens without one. */
  id: string | undefined
  /** The category that gates the container. Default "analytics". */
  category?: K
  /** Wait this long after consent before injecting the container (off the critical path). Default 0. */
  delayMs?: number
  /** Override the script URL (a first-party proxy). `{id}` is replaced. */
  src?: string
}

/** Container ids already injected on this page: a container loads once per page. */
const injected = new Set<string>()

/**
 * Load the GTM container once the store allows `category`, and keep Consent
 * Mode in step with the store from then on. Returns a function that stops
 * listening (it can't unload the container; withdrawal reloads the page).
 *
 * Every category whose Consent Mode signals are granted while the container
 * runs is marked as loaded, so withdrawing it later reloads the page.
 */
export function loadGtm<K extends string>(store: ConsentStore<K>, options: LoadGtmOptions<K>): () => void {
  if (typeof window === "undefined" || !options.id) return () => {}
  const id = options.id
  const category = (options.category ?? "analytics") as K
  const delayMs = options.delayMs ?? 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastSignals = ""

  const markGranted = () => {
    const { choice } = store.get()
    for (const c of store.categories) {
      if (choice[c.key] && (c.consentMode?.length || c.key === category)) store.markLoaded(c.key)
    }
  }

  const inject = () => {
    timer = undefined
    const state = store.get()
    if (!state.ready || !state.choice[category] || injected.has(id)) return
    injected.add(id)
    pushConsentMode("default", consentModeSignals(store.categories, null))
    const signals = consentModeSignals(store.categories, state.choice)
    pushConsentMode("update", signals)
    lastSignals = JSON.stringify(signals)
    dataLayer().push({ "gtm.start": Date.now(), event: "gtm.js" })
    const script = document.createElement("script")
    script.async = true
    script.src = (options.src ?? "https://www.googletagmanager.com/gtm.js?id={id}").replace(
      "{id}",
      encodeURIComponent(id),
    )
    document.head.appendChild(script)
    markGranted()
  }

  const onChange = () => {
    const state = store.get()
    if (!state.ready) return
    if (injected.has(id)) {
      const signals = consentModeSignals(store.categories, state.choice)
      const key = JSON.stringify(signals)
      if (key !== lastSignals) {
        pushConsentMode("update", signals)
        lastSignals = key
      }
      markGranted()
      return
    }
    if (state.choice[category]) {
      if (timer === undefined) timer = setTimeout(inject, delayMs)
    } else if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  store.start()
  const unsubscribe = store.subscribe(onChange)
  onChange()
  return () => {
    unsubscribe()
    if (timer !== undefined) clearTimeout(timer)
  }
}

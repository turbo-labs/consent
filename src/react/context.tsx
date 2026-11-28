"use client"

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react"

import type { Category, Choice } from "../core.js"
import type { ConsentState, ConsentStore } from "../store.js"

export interface Consent<K extends string = string> extends ConsentState<K> {
  categories: readonly Category<K>[]
  has(key: K): boolean
  save(choice: Partial<Choice<K>>): void
  acceptAll(): void
  rejectAll(): void
  open(): void
  dismiss(): void
  markLoaded(key: K): void
}

const ConsentContext = createContext<Consent | null>(null)

/**
 * Holds the visitor's choice for everything below it. `hold` keeps the banner
 * off screen while true (a modal that should have the screen to itself); the
 * choice is deferred, never skipped.
 */
export function ConsentProvider<K extends string>({
  store,
  hold = false,
  children,
}: {
  store: ConsentStore<K>
  hold?: boolean
  children?: ReactNode
}) {
  const state = useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot)
  useEffect(() => {
    store.start()
    return () => store.stop()
  }, [store])

  const value = useMemo<Consent<K>>(
    () => ({
      ...state,
      asking: state.asking && !hold,
      categories: store.categories,
      has: (key) => state.choice[key] === true,
      save: store.save,
      acceptAll: store.acceptAll,
      rejectAll: store.rejectAll,
      open: store.open,
      dismiss: store.dismiss,
      markLoaded: store.markLoaded,
    }),
    [state, hold, store],
  )
  return <ConsentContext.Provider value={value as unknown as Consent}>{children}</ConsentContext.Provider>
}

export function useConsent<K extends string = string>(): Consent<K> {
  const consent = useContext(ConsentContext)
  if (!consent) throw new Error("useConsent() needs a <ConsentProvider> above it")
  return consent as unknown as Consent<K>
}

/**
 * Renders its children only while `category` is allowed, and records that
 * they ran, so withdrawing the category reloads the page. For third-party
 * widgets: `<WhenConsented category="functional"><ChatWidget /></WhenConsented>`.
 */
export function WhenConsented<K extends string>({ category, children }: { category: K; children?: ReactNode }) {
  const consent = useConsent<K>()
  const allowed = consent.ready && consent.choice[category] === true
  const { markLoaded } = consent
  useEffect(() => {
    if (allowed) markLoaded(category)
  }, [allowed, category, markLoaded])
  return allowed ? <>{children}</> : null
}

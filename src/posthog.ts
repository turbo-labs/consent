/**
 * PostHog, started only with consent. The package has no dependency on
 * posthog-js: pass your own client (`import posthog from "posthog-js"`), so
 * its version and options stay yours.
 */
import type { ConsentStore } from "./store.js"

/** The parts of a posthog-js client this uses. */
export interface PostHogClient {
  /** posthog-js sets this once `init` has run. */
  __loaded?: boolean
  // Loose on purpose: posthog-js's own option type is far richer.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  init(token: string, options?: any): unknown
  opt_in_capturing(): void
  opt_out_capturing(): void
  reset(): void
}

export interface LoadPostHogOptions<K extends string, C extends PostHogClient> {
  /** Your posthog-js client. */
  client: C
  /** The project token. Nothing happens without one. */
  token: string | undefined
  /** Passed to `client.init` unchanged (api_host, defaults, capture_exceptions, …). */
  options?: Parameters<C["init"]>[1]
  /** The category that gates PostHog. Default "analytics". */
  category?: K
  /**
   * Called each time capture starts: after `init`, and after capture is
   * turned back on. Identify the signed-in user here — an `identify` made
   * before consent was a no-op, because nothing was initialised yet.
   */
  onStart?: (client: C) => void
}

/**
 * Start PostHog once the store allows `category`, and keep it in step from
 * then on: nothing is initialised without consent (no cookies, pageviews or
 * exception capture), and a withdrawal opts out and resets the identity at
 * once (the store also deletes the category's cookies, and reloads the page
 * because PostHog has run). Returns a function that stops listening.
 */
export function loadPostHog<K extends string, C extends PostHogClient>(
  store: ConsentStore<K>,
  options: LoadPostHogOptions<K, C>,
): () => void {
  if (typeof window === "undefined" || !options.token) return () => {}
  const { client, token } = options
  const category = (options.category ?? "analytics") as K
  /** null until the first decision: a client initialised elsewhere is opted out if consent is missing. */
  let capturing: boolean | null = null

  const onChange = () => {
    const state = store.get()
    if (!state.ready) return
    const allowed = state.choice[category] === true
    if (allowed) {
      if (capturing === true) return
      if (client.__loaded) client.opt_in_capturing()
      else client.init(token, options.options)
      capturing = true
      store.markLoaded(category)
      options.onStart?.(client)
    } else {
      if (capturing === false) return
      if (client.__loaded) {
        client.opt_out_capturing()
        client.reset()
      }
      capturing = false
    }
  }

  store.start()
  const unsubscribe = store.subscribe(onChange)
  onChange()
  return unsubscribe
}

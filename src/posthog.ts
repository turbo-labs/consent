/**
 * PostHog, started only with consent. The package has no dependency on
 * posthog-js: pass your own client (`import posthog from "posthog-js"`), so
 * its version and options stay yours.
 */
import { createUrlScrubber, type UrlScrubOptions } from "./scrub.js"
import type { ConsentStore } from "./store.js"

export { createUrlScrubber, type UrlScrubber, type UrlScrubOptions } from "./scrub.js"

/** The parts of a posthog-js client this uses. */
export interface PostHogClient {
  /** posthog-js sets this once `init` has run. */
  __loaded?: boolean
  // Loose on purpose: posthog-js's own option type is far richer.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  init(token: string, options?: any): unknown
  /** Used to install the scrubber on a client that was initialised elsewhere. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  set_config?(options: any): void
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
   * Scrub URLs out of everything PostHog sends: query strings become an
   * allow-list (`utm_*` plus `allowParams`), `redactPaths` hides path
   * segments, and it reaches URLs nested at any depth of the event and the
   * request URLs session replay records. Runs after your own `before_send`
   * and `session_recording.maskCapturedNetworkRequestFn`, if you pass any.
   * Leave it out and events are sent as posthog-js builds them.
   */
  scrub?: UrlScrubOptions
  /**
   * Called each time capture starts: after `init`, and after capture is
   * turned back on. Identify the signed-in user here — an `identify` made
   * before consent was a no-op, because nothing was initialised yet.
   */
  onStart?: (client: C) => void
}

type Hook = (value: unknown) => unknown

/**
 * `init` options with the scrubber appended to `before_send` and to session
 * replay's network masking. Exported for a client you initialise yourself.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function withUrlScrubbing<O extends Record<string, any>>(options: O | undefined, scrub: UrlScrubOptions): O {
  const scrubber = createUrlScrubber(scrub)
  const before: Hook[] = ([] as unknown[]).concat(options?.before_send ?? []).filter((fn): fn is Hook => typeof fn === "function")
  const mask: Hook | undefined = options?.session_recording?.maskCapturedNetworkRequestFn
  return {
    ...(options as O),
    before_send: (event: unknown) => {
      let current = event
      for (const fn of before) {
        if (current == null) return current
        current = fn(current)
      }
      return current == null ? current : scrubber.event(current)
    },
    session_recording: {
      ...options?.session_recording,
      maskCapturedNetworkRequestFn: (request: unknown) => {
        const current = mask ? mask(request) : request
        if (current == null || typeof current !== "object") return current
        const name = (current as { name?: unknown }).name
        return typeof name === "string" ? { ...current, name: scrubber.url(name) } : current
      },
    },
  }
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
  const initOptions = options.scrub ? withUrlScrubbing(options.options, options.scrub) : options.options
  let configured = false

  const onChange = () => {
    const state = store.get()
    if (!state.ready) return
    const allowed = state.choice[category] === true
    if (allowed) {
      if (capturing === true) return
      if (client.__loaded) {
        // Initialised elsewhere (or by an earlier call): the scrubber still
        // has to be in place before capture resumes.
        if (options.scrub && !configured) {
          client.set_config?.({
            before_send: initOptions?.before_send,
            session_recording: initOptions?.session_recording,
          })
        }
        client.opt_in_capturing()
      } else client.init(token, initOptions)
      configured = true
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

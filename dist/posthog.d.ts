/**
 * PostHog, started only with consent. The package has no dependency on
 * posthog-js: pass your own client (`import posthog from "posthog-js"`), so
 * its version and options stay yours.
 */
import { type UrlScrubOptions } from "./scrub.js";
import type { ConsentStore } from "./store.js";
export { createUrlScrubber, type UrlScrubber, type UrlScrubOptions } from "./scrub.js";
/** The parts of a posthog-js client this uses. */
export interface PostHogClient {
    /** posthog-js sets this once `init` has run. */
    __loaded?: boolean;
    init(token: string, options?: any): unknown;
    /** Used to install the scrubber on a client that was initialised elsewhere. */
    set_config?(options: any): void;
    opt_in_capturing(): void;
    opt_out_capturing(): void;
    reset(): void;
}
export interface LoadPostHogOptions<K extends string, C extends PostHogClient> {
    /** Your posthog-js client. */
    client: C;
    /** The project token. Nothing happens without one. */
    token: string | undefined;
    /** Passed to `client.init` unchanged (api_host, defaults, capture_exceptions, …). */
    options?: Parameters<C["init"]>[1];
    /** The category that gates PostHog. Default "analytics". */
    category?: K;
    /**
     * Scrub URLs out of everything PostHog sends: query strings become an
     * allow-list (`utm_*` plus `allowParams`), `redactPaths` hides path
     * segments, and it reaches URLs nested at any depth of the event and the
     * request URLs session replay records. Runs after your own `before_send`
     * and `session_recording.maskCapturedNetworkRequestFn`, if you pass any.
     * Leave it out and events are sent as posthog-js builds them.
     */
    scrub?: UrlScrubOptions;
    /**
     * Called each time capture starts: after `init`, and after capture is
     * turned back on. Identify the signed-in user here — an `identify` made
     * before consent was a no-op, because nothing was initialised yet.
     */
    onStart?: (client: C) => void;
}
/**
 * `init` options with the scrubber appended to `before_send` and to session
 * replay's network masking. Exported for a client you initialise yourself.
 */
export declare function withUrlScrubbing<O extends Record<string, any>>(options: O | undefined, scrub: UrlScrubOptions): O;
/**
 * Start PostHog once the store allows `category`, and keep it in step from
 * then on: nothing is initialised without consent (no cookies, pageviews or
 * exception capture), and a withdrawal opts out and resets the identity at
 * once (the store also deletes the category's cookies, and reloads the page
 * because PostHog has run). Returns a function that stops listening.
 */
export declare function loadPostHog<K extends string, C extends PostHogClient>(store: ConsentStore<K>, options: LoadPostHogOptions<K, C>): () => void;

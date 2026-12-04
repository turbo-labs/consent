/**
 * PostHog, started only with consent. The package has no dependency on
 * posthog-js: pass your own client (`import posthog from "posthog-js"`), so
 * its version and options stay yours.
 */
import { createUrlScrubber } from "./scrub.js";
export { createUrlScrubber } from "./scrub.js";
/**
 * `init` options with the scrubber appended to `before_send` and to session
 * replay's network masking. Exported for a client you initialise yourself.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function withUrlScrubbing(options, scrub) {
    const scrubber = createUrlScrubber(scrub);
    const before = [].concat(options?.before_send ?? []).filter((fn) => typeof fn === "function");
    const mask = options?.session_recording?.maskCapturedNetworkRequestFn;
    return {
        ...options,
        before_send: (event) => {
            let current = event;
            for (const fn of before) {
                if (current == null)
                    return current;
                current = fn(current);
            }
            return current == null ? current : scrubber.event(current);
        },
        session_recording: {
            ...options?.session_recording,
            maskCapturedNetworkRequestFn: (request) => {
                const current = mask ? mask(request) : request;
                if (current == null || typeof current !== "object")
                    return current;
                const name = current.name;
                return typeof name === "string" ? { ...current, name: scrubber.url(name) } : current;
            },
        },
    };
}
/**
 * Start PostHog once the store allows `category`, and keep it in step from
 * then on: nothing is initialised without consent (no cookies, pageviews or
 * exception capture), and a withdrawal opts out and resets the identity at
 * once (the store also deletes the category's cookies, and reloads the page
 * because PostHog has run). Returns a function that stops listening.
 */
export function loadPostHog(store, options) {
    if (typeof window === "undefined" || !options.token)
        return () => { };
    const { client, token } = options;
    const category = (options.category ?? "analytics");
    /** null until the first decision: a client initialised elsewhere is opted out if consent is missing. */
    let capturing = null;
    const initOptions = options.scrub ? withUrlScrubbing(options.options, options.scrub) : options.options;
    let configured = false;
    const onChange = () => {
        const state = store.get();
        if (!state.ready)
            return;
        const allowed = state.choice[category] === true;
        if (allowed) {
            if (capturing === true)
                return;
            if (client.__loaded) {
                // Initialised elsewhere (or by an earlier call): the scrubber still
                // has to be in place before capture resumes.
                if (options.scrub && !configured) {
                    client.set_config?.({
                        before_send: initOptions?.before_send,
                        session_recording: initOptions?.session_recording,
                    });
                }
                client.opt_in_capturing();
            }
            else
                client.init(token, initOptions);
            configured = true;
            capturing = true;
            store.markLoaded(category);
            options.onStart?.(client);
        }
        else {
            if (capturing === false)
                return;
            if (client.__loaded) {
                client.opt_out_capturing();
                client.reset();
            }
            capturing = false;
        }
    };
    store.start();
    const unsubscribe = store.subscribe(onChange);
    onChange();
    return unsubscribe;
}

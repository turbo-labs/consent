/**
 * URL scrubbing for analytics events: query strings are an allow-list, so a
 * reset token, an OAuth code or a search term typed into a URL never leaves
 * the browser. No dependencies; `loadPostHog({ scrub })` wires it into
 * posthog-js, and `createUrlScrubber` is exported for anything else.
 */
export interface UrlScrubOptions {
    /**
     * Query parameters to keep, besides `utm_*` (always kept). Exact names, or
     * a prefix ending in `*` ("ref_*"). Everything else is dropped, so a
     * parameter added to the app later is private until someone lists it here.
     * List only low-cardinality labels (plan, source, view), never anything a
     * visitor typed or a secret.
     */
    allowParams?: readonly string[];
    /**
     * Paths that carry a secret or an id worth hiding, as patterns whose
     * `:name` segments are replaced: "/s/:token" turns `/s/abc123/embed` into
     * `/s/[token]/embed`. A pattern matches from the start of the path.
     */
    redactPaths?: readonly string[];
    /** Keep `#fragments`. Off by default: some sign-in flows put tokens there. */
    keepHash?: boolean;
}
export interface UrlScrubber {
    /** Scrub one absolute or relative URL. */
    url(value: string): string;
    /** Scrub one path with no query ("/s/abc" → "/s/[token]"). */
    path(value: string): string;
    /** Scrub every URL inside a piece of text (a message, an elements chain). */
    text(value: string): string;
    /**
     * Scrub an analytics event at any depth, returning a copy: URLs inside
     * nested objects and arrays (posthog-js nests copies of the page URL in
     * `$web_vitals`, `$set`, `$set_once`, …) are scrubbed too.
     */
    event<T>(event: T): T;
}
export declare function createUrlScrubber(options?: UrlScrubOptions): UrlScrubber;

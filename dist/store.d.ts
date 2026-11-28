/**
 * The browser side: one store per page holds the visitor's choice, reads and
 * writes the cookie, looks up the region, and applies a withdrawal.
 */
import { type Category, type Choice, type LegacyReader } from "./core.js";
export interface ConsentConfig<K extends string = string> {
    cookie: {
        name: string;
        /** Shared parent domain, e.g. ".example.com". Applied only on that domain and its subdomains. */
        domain?: string;
    };
    /** Stored with the choice. Bump it to ask everyone again (a new category or vendor). */
    version: number;
    /** Ask again after this many days. Default 180. */
    maxAgeDays?: number;
    /** Window events are `<prefix>:consent-changed` and `<prefix>:consent-open`. */
    eventPrefix: string;
    categories: readonly Category<K>[];
    /**
     * Ask only visitors in these countries. Without it, everyone is asked.
     * An unknown country, or a lookup that fails, means asked.
     */
    region?: {
        countries?: readonly string[];
        /** The visitor's ISO country code, or null when unknown. */
        lookup: () => Promise<string | null>;
        /** sessionStorage key caching the country for the tab. Default `<prefix>_region`. */
        cacheKey?: string;
    };
    /** Readers for cookies written in older formats, tried in order after the current one. */
    legacy?: readonly LegacyReader[];
}
export interface ConsentState<K extends string = string> {
    /** False until the stored choice or the visitor's region is known; nothing is allowed until then. */
    ready: boolean;
    /** False while the visitor still has to be asked. */
    decided: boolean;
    /** The banner should be on screen: not yet decided, or reopened. */
    asking: boolean;
    /** The browser sends Global Privacy Control. */
    gpc: boolean;
    /** Whether this visitor must be asked; null until known. */
    required: boolean | null;
    /** What is allowed right now (all off until ready). */
    choice: Choice<K>;
    /** What the visitor saved, or null. GPC not applied. */
    stored: Choice<K> | null;
    /** When the stored choice was made (ISO), or null. */
    storedAt: string | null;
    /** Categories forced off by Global Privacy Control. */
    locked: K[];
}
export interface ConsentStore<K extends string = string> {
    readonly config: ConsentConfig<K>;
    readonly categories: readonly Category<K>[];
    /** The current state; the same object until something changes. */
    get(): ConsentState<K>;
    /** The state during server rendering and hydration: not ready, nothing allowed. */
    getServerSnapshot(): ConsentState<K>;
    subscribe(listener: () => void): () => void;
    /** Begin in the browser: listen for reopen events and look up the region. Safe to call again. */
    start(): void;
    /**
     * Undo start(): stop listening, and forget the region and any reopened
     * banner, so the next start() looks them up afresh. The provider calls it
     * on unmount. What the visitor stored, and what has run, are kept.
     */
    stop(): void;
    /** Save a choice (missing keys keep what is allowed now) and apply it. */
    save(choice: Partial<Choice<K>>): void;
    acceptAll(): void;
    rejectAll(): void;
    /** Reopen the banner (footer "Cookie settings" links). */
    open(): void;
    /** Close reopened settings without changing anything. */
    dismiss(): void;
    /** Whether a category is allowed right now. */
    has(key: K): boolean;
    /**
     * Record that something gated on this category has run. Withdrawing a
     * category that has run reloads the page, the only way to unload a script.
     */
    markLoaded(key: K): void;
}
export declare function defineConsent<const K extends string>(config: ConsentConfig<K>): ConsentStore<K>;

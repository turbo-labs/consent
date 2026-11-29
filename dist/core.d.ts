/**
 * The pure rules: who is asked, what a choice allows, how it is stored. No
 * DOM access here, so every rule can be tested as a table.
 */
/** EU member states, the rest of the EEA, the United Kingdom and Switzerland (ISO 3166-1 alpha-2). */
export declare const EEA_UK_CH: readonly string[];
/** The Google Consent Mode v2 signals. */
export declare const CONSENT_MODE_SIGNALS: readonly ["analytics_storage", "ad_storage", "ad_user_data", "ad_personalization", "functionality_storage", "personalization_storage", "security_storage"];
export type ConsentModeSignal = (typeof CONSENT_MODE_SIGNALS)[number];
export interface Category<K extends string = string> {
    /** The key stored in the cookie. Renaming it asks everyone again. */
    key: K;
    label: string;
    description?: string;
    /** Consent Mode signals this category grants. */
    consentMode?: readonly ConsentModeSignal[];
    /** Cookies and localStorage keys (by prefix) deleted when this category is withdrawn. */
    clear?: {
        cookies?: readonly string[];
        localStorage?: readonly string[];
    };
    /**
     * "Sale or sharing" in the CCPA/CPRA sense (ad measurement, retargeting).
     * Forced off while the browser sends Global Privacy Control, whatever was
     * saved or defaulted.
     */
    saleOrShare?: boolean;
    /** Where the visitor is not asked (outside `region`), whether this starts on. Default true. */
    defaultOn?: boolean;
}
export type Choice<K extends string = string> = Record<K, boolean>;
/** A stored choice: what the visitor saved (GPC not applied) and when. */
export interface Stored<K extends string = string> {
    choice: Choice<K>;
    /** ISO 8601. */
    t: string;
}
/**
 * Reads a cookie value written in an older format. Gets the decoded JSON
 * (anything) and returns the choice by category key, or null when the value
 * is not in its format.
 */
export type LegacyReader = (value: unknown) => {
    choice: Record<string, boolean>;
    t: string;
} | null;
export declare function categoryKeys<K extends string>(categories: readonly Category<K>[]): K[];
export declare function allOf<K extends string>(categories: readonly Category<K>[], on: boolean): Choice<K>;
/** Whether a visitor from `country` must be asked first. An unknown or unusable country means yes. */
export declare function requiresConsent(country: string | null | undefined, countries?: readonly string[]): boolean;
export interface Resolved<K extends string> {
    /** What is allowed right now. */
    choice: Choice<K>;
    /** False while the visitor still has to be asked. */
    decided: boolean;
    /** Categories forced off by Global Privacy Control. */
    locked: K[];
}
/**
 * What is allowed right now.
 *
 * - A stored choice always wins, wherever the visitor is.
 * - With none: nothing where the visitor must be asked; each category's
 *   `defaultOn` (default true) where they need not be.
 * - Global Privacy Control turns every `saleOrShare` category off, over any
 *   default and any stored choice.
 */
export declare function resolve<K extends string>(input: {
    categories: readonly Category<K>[];
    stored: Choice<K> | null;
    required: boolean;
    gpc: boolean;
}): Resolved<K>;
/** The choice with every `saleOrShare` category off while GPC is on: what a save stores. */
export declare function applyGpc<K extends string>(categories: readonly Category<K>[], choice: Choice<K>, gpc: boolean): Choice<K>;
/** Categories on in `before` and off in `after`. */
export declare function withdrawn<K extends string>(categories: readonly Category<K>[], before: Choice<K>, after: Choice<K>): K[];
/** Consent Mode signals for a choice; everything but security denied without one. */
export declare function consentModeSignals<K extends string>(categories: readonly Category<K>[], choice: Choice<K> | null): Record<ConsentModeSignal, "granted" | "denied">;
export declare function readCookie(cookieString: string, name: string): string | null;
/**
 * The `Domain` attribute for a host: the configured domain on that domain and
 * its subdomains, nothing (host-only) anywhere else — localhost, preview URLs.
 */
export declare function cookieDomainFor(hostname: string, domain: string | undefined): string | undefined;
/**
 * Parse a raw cookie value: the current format first (`{"v","c","t"}` with
 * this version and a 0/1 flag for every category), then each legacy reader.
 * Anything else is no choice.
 */
export declare function parseCookieValue<K extends string>(raw: string | null | undefined, options: {
    version: number;
    categories: readonly Category<K>[];
    legacy?: readonly LegacyReader[];
}): Stored<K> | null;
export declare function serializeCookieValue<K extends string>(stored: Stored<K>, options: {
    version: number;
    categories: readonly Category<K>[];
}): string;
/** The full `document.cookie` assignment for a choice. */
export declare function cookieAssignment(input: {
    name: string;
    value: string;
    maxAgeDays: number;
    hostname: string;
    secure: boolean;
    domain?: string;
}): string;
/** A choice to seed: everything on, everything off, or these keys on (the rest off). */
export type SeedChoice<K extends string = string> = "accept-all" | "reject-all" | Partial<Choice<K>>;
/** What `consentCookie` needs: a store, or its config. */
type CookieSource<K extends string> = {
    config: {
        cookie: {
            name: string;
        };
        version: number;
        categories: readonly Category<K>[];
    };
} | {
    cookie: {
        name: string;
    };
    version: number;
    categories: readonly Category<K>[];
};
/**
 * A stored choice as a cookie name and value, for browsers driven by scripts:
 * screenshot jobs, OG-image capture, end-to-end tests. Their country is
 * usually unknown, so without a stored choice every page opens with the
 * banner. Add a `url` (or `domain` and `path`) and hand it to Playwright's
 * `context.addCookies`. Keys left out of a partial choice are off; Global
 * Privacy Control is not applied (the store applies it when it reads).
 */
export declare function consentCookie<K extends string>(source: CookieSource<K>, choice: SeedChoice<K>, t?: string): {
    name: string;
    value: string;
};
/**
 * `{v, <key>: boolean, …, <tsField>: ms}` — one boolean per category at the
 * top level. Every listed key must be a boolean, so a current-format cookie
 * (whose flags sit under `c`) of another version is never misread as a refusal.
 */
declare function flatBooleans(options: {
    version: number;
    keys: readonly string[];
    tsField?: string;
}): LegacyReader;
/** `{<flag>: 0|1, …, <tsField>: ISO}` — short flag names mapped to category keys. */
declare function compactFlags(options: {
    map: Record<string, string>;
    tsField?: string;
}): LegacyReader;
export declare const legacy: {
    flatBooleans: typeof flatBooleans;
    compactFlags: typeof compactFlags;
    /** shipstar.ai's `shipstar_consent` before this package. */
    shipstarV1: LegacyReader;
    /** compliapi.com's `capi_consent` before this package. */
    compliapiV0: LegacyReader;
};
export {};

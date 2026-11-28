/**
 * The browser side: one store per page holds the visitor's choice, reads and
 * writes the cookie, looks up the region, and applies a withdrawal.
 */
import { allOf, applyGpc, cookieAssignment, EEA_UK_CH, parseCookieValue, readCookie, requiresConsent, resolve, serializeCookieValue, withdrawn, } from "./core.js";
const isBrowser = () => typeof window !== "undefined" && typeof document !== "undefined";
function gpcEnabled() {
    if (typeof navigator === "undefined")
        return false;
    return navigator.globalPrivacyControl === true;
}
export function defineConsent(config) {
    const { categories } = config;
    const maxAgeDays = config.maxAgeDays ?? 180;
    const changedEvent = `${config.eventPrefix}:consent-changed`;
    const openEvent = `${config.eventPrefix}:consent-open`;
    const regionKey = config.region?.cacheKey ?? `${config.eventPrefix}_region`;
    const countries = config.region?.countries ?? EEA_UK_CH;
    const listeners = new Set();
    const loaded = new Set();
    let started = false;
    let session = 0;
    let reopened = false;
    /** Without `region` everyone is asked; with it, null until the lookup answers. */
    let required = config.region ? null : true;
    /** A choice the browser refused to store: kept for the rest of the page view. */
    let unsaved = null;
    const NONE = allOf(categories, false);
    const serverState = {
        ready: false,
        decided: true,
        asking: false,
        gpc: false,
        required: null,
        choice: NONE,
        stored: null,
        storedAt: null,
        locked: [],
    };
    let cachedKey = "";
    let cachedState = serverState;
    function rawCookie() {
        if (unsaved !== null)
            return unsaved;
        try {
            return readCookie(document.cookie, config.cookie.name);
        }
        catch {
            return null;
        }
    }
    function get() {
        if (!isBrowser())
            return serverState;
        const raw = rawCookie();
        const gpc = gpcEnabled();
        const key = `${raw}|${required}|${reopened}|${gpc}`;
        if (key === cachedKey)
            return cachedState;
        const parsed = parseCookieValue(raw, { version: config.version, categories, legacy: config.legacy });
        const ready = parsed !== null || required !== null;
        const resolved = resolve({ categories, stored: parsed?.choice ?? null, required: required ?? true, gpc });
        cachedKey = key;
        cachedState = ready
            ? {
                ready: true,
                decided: resolved.decided,
                asking: !resolved.decided || reopened,
                gpc,
                required,
                choice: resolved.choice,
                stored: parsed?.choice ?? null,
                storedAt: parsed?.t ?? null,
                locked: resolved.locked,
            }
            : { ...serverState, gpc, required };
        return cachedState;
    }
    function onOpen() {
        reopened = true;
        notify();
    }
    function notify() {
        for (const listener of [...listeners])
            listener();
    }
    function lookupRegion() {
        const region = config.region;
        if (!region)
            return;
        try {
            const cached = window.sessionStorage.getItem(regionKey);
            if (cached !== null) {
                required = requiresConsent(cached || null, countries);
                return;
            }
        }
        catch {
            // Storage blocked: look it up.
        }
        const asked = session;
        region
            .lookup()
            .then((country) => {
            if (asked !== session)
                return;
            try {
                window.sessionStorage.setItem(regionKey, country ?? "");
            }
            catch {
                // Storage blocked.
            }
            required = requiresConsent(country, countries);
        })
            .catch(() => {
            // Not cached, so the next page tries again; until then, ask.
            if (asked === session)
                required = true;
        })
            .finally(notify);
    }
    function clearStorage(keys) {
        const cookiePrefixes = [];
        const storagePrefixes = [];
        for (const c of categories) {
            if (!keys.includes(c.key))
                continue;
            cookiePrefixes.push(...(c.clear?.cookies ?? []));
            storagePrefixes.push(...(c.clear?.localStorage ?? []));
        }
        if (cookiePrefixes.length) {
            const host = window.location.hostname;
            const domains = new Set([undefined]);
            if (config.cookie.domain)
                domains.add(`.${config.cookie.domain.replace(/^\./, "")}`);
            // Analytics tags write on the registrable domain even when served from a subdomain.
            if (host.includes("."))
                domains.add(`.${host.split(".").slice(-2).join(".")}`);
            for (const part of document.cookie.split(";")) {
                const name = part.trim().split("=")[0];
                if (!name || !cookiePrefixes.some((p) => name.startsWith(p)))
                    continue;
                for (const domain of domains) {
                    document.cookie = `${name}=; Max-Age=0; Path=/${domain ? `; Domain=${domain}` : ""}`;
                }
            }
        }
        if (storagePrefixes.length) {
            try {
                for (const key of Object.keys(window.localStorage)) {
                    if (storagePrefixes.some((p) => key.startsWith(p)))
                        window.localStorage.removeItem(key);
                }
            }
            catch {
                // Storage blocked: nothing stored there either.
            }
        }
    }
    function save(partial) {
        if (!isBrowser())
            return;
        const before = get();
        const gpc = gpcEnabled();
        const choice = applyGpc(categories, { ...before.choice, ...partial }, gpc);
        const value = serializeCookieValue({ choice, t: new Date().toISOString() }, { version: config.version, categories });
        let kept = false;
        try {
            document.cookie = cookieAssignment({
                name: config.cookie.name,
                value,
                maxAgeDays,
                hostname: window.location.hostname,
                secure: window.location.protocol === "https:",
                domain: config.cookie.domain,
            });
            unsaved = null;
            kept = readCookie(document.cookie, config.cookie.name) === value;
        }
        catch {
            // Cookies blocked.
        }
        // Refused by the browser: the choice holds for this page view only.
        unsaved = kept ? null : value;
        reopened = false;
        const after = get();
        const gone = withdrawn(categories, before.choice, after.choice);
        if (gone.length)
            clearStorage(gone);
        window.dispatchEvent(new CustomEvent(changedEvent, { detail: after }));
        notify();
        // A script that already ran can't be unloaded; a reload is the honest way to take it away.
        if (gone.some((k) => loaded.has(k)))
            window.location.reload();
    }
    return {
        config,
        categories,
        get,
        getServerSnapshot: () => serverState,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        start() {
            if (started || !isBrowser())
                return;
            started = true;
            window.addEventListener(openEvent, onOpen);
            lookupRegion();
            notify();
        },
        stop() {
            if (!started)
                return;
            started = false;
            session += 1;
            window.removeEventListener(openEvent, onOpen);
            reopened = false;
            if (config.region)
                required = null;
            notify();
        },
        save,
        acceptAll: () => save(allOf(categories, true)),
        rejectAll: () => save(allOf(categories, false)),
        open() {
            if (isBrowser())
                window.dispatchEvent(new Event(openEvent));
        },
        dismiss() {
            reopened = false;
            notify();
        },
        has: (key) => get().choice[key] === true,
        markLoaded: (key) => {
            loaded.add(key);
        },
    };
}

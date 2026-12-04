/**
 * URL scrubbing for analytics events: query strings are an allow-list, so a
 * reset token, an OAuth code or a search term typed into a URL never leaves
 * the browser. No dependencies; `loadPostHog({ scrub })` wires it into
 * posthog-js, and `createUrlScrubber` is exported for anything else.
 */
const ABSOLUTE = /https?:\/\/[^\s"'<>\\]+/gi;
const ORIGIN = /^(https?:\/\/[^/?#]*)(.*)$/i;
const HREF_ATTR = /((?:^|[^a-z])href=")((?:[^"\\]|\\.)*)(")/gi;
/** Keys whose value is a URL even when it is relative ("/save?u=…"). */
const URL_KEY = /(url|href|uri|referrer|location)$/i;
const PATH_KEY = /pathname$/i;
/** Deep enough for any event posthog-js builds; a guard, not a limit anyone should meet. */
const MAX_DEPTH = 12;
/** rrweb event types whose payload is small and may hold URLs: Meta, Custom, Plugin. */
const REPLAY_WALKED = new Set([4, 5, 6]);
function decode(value) {
    try {
        return decodeURIComponent(value.replace(/\+/g, " "));
    }
    catch {
        return value;
    }
}
function isPlain(value) {
    if (typeof value !== "object" || value === null)
        return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}
export function createUrlScrubber(options = {}) {
    const exact = new Set();
    const prefixes = ["utm_"];
    for (const name of options.allowParams ?? []) {
        if (name.endsWith("*"))
            prefixes.push(name.slice(0, -1).toLowerCase());
        else
            exact.add(name.toLowerCase());
    }
    const allowed = (rawKey) => {
        const key = decode(rawKey).toLowerCase();
        return exact.has(key) || prefixes.some((prefix) => prefix !== "" && key.startsWith(prefix));
    };
    const rules = (options.redactPaths ?? []).map((pattern) => pattern.split("/").filter(Boolean));
    const path = (value) => {
        if (!rules.length || !value.startsWith("/"))
            return value;
        const segments = value.split("/");
        // segments[0] is "" (the leading slash); a trailing "" is a trailing slash.
        for (const rule of rules) {
            if (segments.length - 1 < rule.length)
                continue;
            const matches = rule.every((part, i) => {
                const segment = segments[i + 1];
                return part.startsWith(":") ? segment !== "" : part === segment;
            });
            if (!matches)
                continue;
            const out = segments.slice();
            rule.forEach((part, i) => {
                if (part.startsWith(":"))
                    out[i + 1] = `[${part.slice(1)}]`;
            });
            return out.join("/");
        }
        return value;
    };
    const url = (value) => {
        const hashAt = value.indexOf("#");
        const hash = hashAt === -1 ? "" : value.slice(hashAt);
        const beforeHash = hashAt === -1 ? value : value.slice(0, hashAt);
        const queryAt = beforeHash.indexOf("?");
        const query = queryAt === -1 ? "" : beforeHash.slice(queryAt + 1);
        const base = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
        const absolute = ORIGIN.exec(base);
        const scrubbedBase = absolute ? absolute[1] + path(absolute[2] ?? "") : path(base);
        const kept = query
            .split("&")
            .filter((pair) => pair !== "" && allowed(pair.split("=", 1)[0] ?? ""))
            .join("&");
        return scrubbedBase + (kept ? `?${kept}` : "") + (options.keepHash ? hash : "");
    };
    const text = (value) => value.includes("://") ? value.replace(ABSOLUTE, (match) => url(match)) : value;
    const str = (value, key) => {
        if (key === "$elements_chain") {
            return value.replace(HREF_ATTR, (_m, open, href, close) => open + url(href) + close);
        }
        if (URL_KEY.test(key) && /^[/?]/.test(value))
            return url(value);
        if (PATH_KEY.test(key))
            return path(value);
        return text(value);
    };
    const walk = (value, key, depth) => {
        if (typeof value === "string")
            return str(value, key);
        if (depth >= MAX_DEPTH)
            return value;
        if (Array.isArray(value)) {
            if (key === "$snapshot_data")
                return value.map((item) => replay(item, depth + 1));
            return value.map((item) => walk(item, key, depth + 1));
        }
        if (isPlain(value)) {
            const out = {};
            for (const [k, v] of Object.entries(value))
                out[k] = walk(v, k, depth + 1);
            return out;
        }
        return value;
    };
    // Session-replay payloads: the DOM snapshots (types 2 and 3) are large,
    // often compressed, and masked by posthog-js's own replay settings, so
    // they pass through; the page URL lives in the small Meta/Custom/Plugin
    // events, which are walked.
    const replay = (item, depth) => {
        if (isPlain(item) && typeof item.type === "number" && !REPLAY_WALKED.has(item.type))
            return item;
        return walk(item, "", depth);
    };
    return {
        url,
        path,
        text,
        event: (event) => walk(event, "", 0),
    };
}

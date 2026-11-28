/**
 * The visitor's country, for a site's own `/api/region` route that feeds
 * `region.lookup`. Read from the edge's geolocation header, which a visitor
 * cannot set: the edge overwrites it.
 */
function header(headers, name) {
    if (typeof headers.get === "function")
        return headers.get(name);
    const value = headers[name];
    return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}
/**
 * ISO 3166-1 alpha-2, or null when unknown. Cloudflare's `cf-ipcountry` is
 * read first: on a Vercel site proxied through Cloudflare,
 * `x-vercel-ip-country` describes Cloudflare's edge, not the visitor.
 * Cloudflare's `XX` (unknown) and `T1` (Tor) are null.
 */
export function countryFromHeaders(headers) {
    for (const name of ["cf-ipcountry", "x-vercel-ip-country"]) {
        const value = header(headers, name)?.trim().toUpperCase();
        if (value && /^[A-Z]{2}$/.test(value) && value !== "XX")
            return value;
    }
    return null;
}

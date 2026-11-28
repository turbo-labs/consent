/**
 * The visitor's country, for a site's own `/api/region` route that feeds
 * `region.lookup`. Read from the edge's geolocation header, which a visitor
 * cannot set: the edge overwrites it.
 */
type HeaderSource = Headers | {
    get(name: string): string | null;
} | Record<string, string | string[] | undefined>;
/**
 * ISO 3166-1 alpha-2, or null when unknown. Cloudflare's `cf-ipcountry` is
 * read first: on a Vercel site proxied through Cloudflare,
 * `x-vercel-ip-country` describes Cloudflare's edge, not the visitor.
 * Cloudflare's `XX` (unknown) and `T1` (Tor) are null.
 */
export declare function countryFromHeaders(headers: HeaderSource): string | null;
export {};

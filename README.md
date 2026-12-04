# consent

Cookie consent for your own sites. One tested record of what a visitor agreed to, shared across your subdomains, with region gating, Global Privacy Control, Google Consent Mode v2 and a React banner you style to match each site.

It is not a consent-management platform. There is no hosted dashboard, no server-side consent log and no IAB TCF string. It is the small piece of logic every site gets slightly wrong on its own, packaged once.

Extracted from [shipstar.ai](https://shipstar.ai) and [compliapi.com](https://compliapi.com).

## What it does

- **Asks only who must be asked** (optional). With `region` set, visitors in the EEA, the UK and Switzerland are asked before anything optional runs. Everyone else starts with your defaults and can still change them. An unknown country, or a lookup that fails, counts as "ask".
- **A stored choice always wins**, wherever the visitor is, and needs no country lookup.
- **Global Privacy Control.** While the browser sends it, every category marked `saleOrShare` is off: on read, on save and in Consent Mode. The banner shows that switch locked, with the reason.
- **Versioned.** Bump `version` and everyone is asked again.
- **Withdrawal is honest.** The withdrawn categories' cookies and storage keys are deleted on the host, the shared domain and the registrable domain. If a script for that category already ran, the page reloads, since a loaded tag can't be unloaded.
- **Consent Mode v2.** `default` with everything denied is pushed before the GTM container exists. `update` follows on load and after every change.
- **Nothing flashes.** Until the stored choice or the region is known, nothing is allowed and the banner isn't drawn.
- **Survives a refused cookie.** If the browser won't store the choice, it holds for the page view instead of asking again on every click.
- **Keeps old cookies.** Legacy readers keep honouring a cookie written by your previous code, so moving to the package asks nobody again.

## Install

Installed straight from GitHub. The built files are committed, so there is no build step on install:

```bash
npm install github:turbo-labs/consent#v0.5.0
```

The React parts need React 18 or newer. The core, `/gtm` and `/posthog` have no dependencies (`/posthog` takes your own posthog-js client).

## Use

Write one config file per site and import it everywhere:

```ts
// lib/consent.ts
import { defineConsent, legacy } from "@turbo-labs/consent"

export const consent = defineConsent({
  cookie: { name: "acme_consent", domain: ".acme.com" }, // Domain applies on acme.com and its subdomains only
  version: 1,
  eventPrefix: "acme", // window events: acme:consent-changed, acme:consent-open
  categories: [
    {
      key: "analytics",
      label: "Analytics",
      description: "How the site is used.",
      consentMode: ["analytics_storage"],
      clear: { cookies: ["_ga", "_gid", "ph_"], localStorage: ["ph_"] },
    },
    {
      key: "marketing",
      label: "Marketing",
      description: "Which campaigns bring people here.",
      consentMode: ["ad_storage", "ad_user_data", "ad_personalization"],
      saleOrShare: true,
    },
  ],
  region: { lookup: () => fetch("/api/region").then((r) => r.json()).then((b) => b.country) },
})
```

Mount the provider and banner once, high in the tree:

```tsx
"use client"
import { ConsentBanner, ConsentProvider, WhenConsented } from "@turbo-labs/consent/react"
import { consent } from "@/lib/consent"

export function Consent({ children }: { children: React.ReactNode }) {
  return (
    <ConsentProvider store={consent}>
      {children}
      <WhenConsented category="analytics">
        <ChatWidget />
      </WhenConsented>
      <ConsentBanner
        title="Cookies"
        intro={<>We use cookies for analytics. <a href="/privacy">Privacy policy</a></>}
      />
    </ConsentProvider>
  )
}
```

Load Google Tag Manager only with consent:

```ts
import { loadGtm } from "@turbo-labs/consent/gtm"
loadGtm(consent, { id: process.env.NEXT_PUBLIC_GTM_ID, delayMs: 3500 })
```

Start PostHog only with consent. Pass your own client, so its version and options stay yours; `onStart` runs whenever capture starts, which is where to identify a signed-in user (an `identify` made before consent is dropped):

```ts
import posthog from "posthog-js"
import { loadPostHog } from "@turbo-labs/consent/posthog"
loadPostHog(consent, {
  client: posthog,
  token: process.env.NEXT_PUBLIC_POSTHOG_TOKEN,
  options: { api_host: "https://us.i.posthog.com", capture_exceptions: true },
  onStart: (ph) => user && ph.identify(user.id),
})
```

Nothing is initialised without consent. A withdrawal opts out and resets the identity at once, and the page reloads because PostHog ran. A client initialised elsewhere is opted out while consent is missing.

Consent covers whether PostHog runs, not what it sends: posthog-js records the full page URL, so a reset token, an OAuth code or a search term in a query string ends up in your analytics. `scrub` makes query strings an allow-list:

```ts
loadPostHog(consent, {
  client: posthog,
  token: process.env.NEXT_PUBLIC_POSTHOG_TOKEN,
  options: { api_host: "https://us.i.posthog.com" },
  scrub: {
    allowParams: ["plan", "src"], // kept besides utm_*; everything else is dropped
    redactPaths: ["/s/:token"], // /s/abc123 is recorded as /s/[token]
  },
})
```

- `utm_*` is always kept. List only low-cardinality labels in `allowParams` (exact names, or a prefix such as `"ref_*"`), never anything a visitor typed. A parameter the app gains later stays private until it is listed.
- It reaches URLs at any depth of the event (`$web_vitals` nests copies of the page URL; `$set`, `$set_once`, referrers and link targets in `$elements_chain` are covered too), URLs quoted inside text such as exception messages, and the request URLs session replay records. `#fragments` are dropped unless `keepHash` is set.
- It is installed as `before_send` and `session_recording.maskCapturedNetworkRequestFn`, after your own if you pass any. For a client you initialise yourself, use `withUrlScrubbing(options, scrub)`; for anything that is not PostHog, `createUrlScrubber(scrub)` gives `url`, `path`, `text` and `event` functions.
- Not covered: posthog-js stores ad-click ids (`gclid`, `fbclid`, …) as properties of their own (see its `custom_campaign_params` and property deny-list options), and text shown on the page is a matter for autocapture and replay masking (the `ph-no-capture` class on any element that echoes what a visitor typed).

Gate anything else with `consent.has("analytics")`, outside React too. Add a "Cookie settings" link that calls `consent.open()`.

The country comes from your own route, read from the edge's geolocation header:

```ts
// app/api/region/route.ts
import { countryFromHeaders } from "@turbo-labs/consent/server"
export const GET = (request: Request) => Response.json({ country: countryFromHeaders(request.headers) })
```

`countryFromHeaders` reads Cloudflare's `cf-ipcountry` first, then Vercel's `x-vercel-ip-country`. On a Vercel site behind Cloudflare, Vercel's header describes Cloudflare's server, not the visitor.

## Config

| Field | | |
|---|---|---|
| `cookie.name` | required | Keep your existing cookie name when migrating. |
| `cookie.domain` | | Shared parent domain. Applied only on that domain and its subdomains, so localhost and preview URLs stay host-only. |
| `version` | required | Stored with the choice. A mismatch asks again. |
| `maxAgeDays` | `180` | Ask again after this long. |
| `eventPrefix` | required | Names the window events. |
| `categories` | required | See below. "Necessary" is built in and always on. |
| `region.lookup` | | Returns the visitor's ISO country, or null. Without `region`, everyone is asked. |
| `region.countries` | `EEA_UK_CH` | Who must be asked. |
| `region.cacheKey` | `<prefix>_region` | sessionStorage key caching the country for the tab. A failed lookup is not cached. |
| `legacy` | | Readers for older cookie formats, tried after the current one. Built in: `legacy.shipstarV1`, `legacy.compliapiV0`, and the factories `legacy.flatBooleans()` and `legacy.compactFlags()`. |

Each category: `key`, `label`, `description`, `consentMode` (signals it grants), `clear` (cookie and localStorage prefixes deleted on withdrawal), `saleOrShare` (forced off under GPC), and `defaultOn` (default `true`; only applies to visitors who are not asked).

## The cookie

```json
{"v": 1, "c": {"analytics": 1, "marketing": 0}, "t": "2026-11-28T10:00:00.000Z"}
```

Written with `Path=/`, `Max-Age`, `SameSite=Lax`, `Secure` on https, and `Domain` when the host matches `cookie.domain`. A value that is unreadable, of another version, or missing a category counts as no choice. A legacy cookie is honoured as it is and rewritten in this format on the next save.

### In test and screenshot browsers

Scripted browsers (end-to-end tests, screenshot and OG-image jobs) usually have no known country, so every page opens with the banner. Seed a stored choice first:

```ts
import { consentCookie } from "@turbo-labs/consent"
await context.addCookies([{ ...consentCookie(consent, "reject-all"), url: "http://localhost:3000" }])
```

The choice is `"accept-all"`, `"reject-all"` or a partial choice (keys left out are off). It takes the store or just `{ cookie: { name }, version, categories }`.

## Set it up with an agent

[`skills/setup-consent/SKILL.md`](skills/setup-consent/SKILL.md) walks a coding agent through the whole integration: finding every tracker, choosing categories, the region route, the banner in the site's own look, gating, scripted browsers, the privacy policy and verification. It ships in the package, so in a project that installed it the agent can read `node_modules/@turbo-labs/consent/skills/setup-consent/SKILL.md`. To install it as a Claude Code skill, copy that folder into the project's `.claude/skills/`.

## React

`useConsent()` returns the state (`ready`, `decided`, `asking`, `gpc`, `choice`, `stored`, `locked`) plus `has`, `save`, `acceptAll`, `rejectAll`, `open`, `dismiss` and `markLoaded`.

`<ConsentProvider store hold>`: while `hold` is true, the banner stays off screen, for a modal that should have the screen to itself. The choice is deferred, never skipped. The provider starts the store when it mounts and stops it when it unmounts (`store.stop()`), forgetting the looked-up region and any reopened banner. What the visitor stored, and what has run, are kept.

`<WhenConsented category>` renders its children only while the category is allowed, and records that they ran so that a withdrawal reloads the page.

`<ConsentBanner>`:

| Prop | Default | |
|---|---|---|
| `title`, `intro` | | `intro` should link your privacy policy. |
| `role` | `"dialog"` | Non-modal: no focus trap. Or `"region"`. |
| `ariaLabel` | the title | |
| `layout` | `"card"` | Bottom corner. Or `"bar"` across the bottom. |
| `theme` | `"light"` | Default colours. Or `"dark"`. |
| `labels` | | Accept all, Reject all, Customize, Save choices, Close, Necessary, the GPC note. |
| `showNecessary` | `true` | The always-on row in the settings. |
| `acceptAllInSettings` | `false` | Also offer Accept all in the settings. |
| `components` | | Your own `Button` and `Switch`, given the same props as the built-in ones. Accept all and Reject all always get the same `variant`, so neither is the easier one to press. `action` (`accept`, `reject`, `save`, `settings`, `close`) says which button it is, for icons, test ids or styling two quiet buttons apart. |
| `classNames` | | Classes for each part: `body`, `title`, `intro`, `categories`, `category`, `necessary`, `checkbox`, `text`, `label`, `description`, `note`, `actions`. Pair with `unstyled` to style with Tailwind utilities. |
| `firstLayerOrder` | `["settings", "reject", "accept"]` | The order of the first screen's buttons. |
| `render` | | Draw everything yourself from the `useConsent()` value. |
| `className`, `style`, `unstyled` | | |

### Styling

Built-in rules have zero specificity (`:where()`), so plain CSS on your site overrides them. Set custom properties on `.consent` or any ancestor: `--consent-bg`, `--consent-fg`, `--consent-muted`, `--consent-border`, `--consent-accent`, `--consent-accent-fg`, `--consent-radius`, `--consent-shadow`, `--consent-font`, `--consent-z`, `--consent-max-width`.

Tailwind 4 emits utilities inside a cascade layer, and layered rules lose to the component's unlayered ones whatever their specificity. Set the custom properties instead, pass your own components, or use `unstyled`. Classes: `consent`, `consent-body`, `consent-title`, `consent-intro`, `consent-categories`, `consent-category`, `consent-category-label`, `consent-category-description`, `consent-category-note`, `consent-actions`, `consent-button`, `consent-button-choice`, `consent-button-quiet`.

## Develop

```bash
npm install
npm test          # vitest + jsdom
npm run typecheck
npm run build     # commit dist/ with the change
```

## License

MIT

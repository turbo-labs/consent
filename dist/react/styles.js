// Zero specificity (:where), so unlayered host CSS wins. Tailwind 4 utilities
// live in a cascade layer and lose to these unlayered rules whatever their
// specificity, so restyle through the custom properties, or pass `unstyled`.
//
// The font is set with longhands, never the `font:` shorthand. --consent-font
// defaults to `inherit`, which makes the custom property take the ancestor's
// value: usually none, so var() is invalid at computed-value time. Inside the
// shorthand that voids the whole declaration and the size and line height
// fall back to the page's; as `font-family` alone it falls back to the
// inherited family, which is what "inherit" means here.
export const css = `
:where(.consent){--consent-bg:#fff;--consent-fg:#111827;--consent-muted:#4b5563;--consent-border:rgb(17 24 39/.12);--consent-accent:#111827;--consent-accent-fg:#fff;--consent-radius:12px;--consent-shadow:0 8px 24px rgb(17 24 39/.12);--consent-font:inherit;--consent-z:60;--consent-max-width:28rem;position:fixed;z-index:var(--consent-z);box-sizing:border-box;display:flex;flex-direction:column;gap:16px;padding:20px;background:var(--consent-bg);color:var(--consent-fg);font-family:var(--consent-font);font-size:14px;font-style:normal;font-weight:400;line-height:1.5;border:1px solid var(--consent-border);box-shadow:var(--consent-shadow)}
:where(.consent[data-consent-theme="dark"]){--consent-bg:#171a21;--consent-fg:#e8eaed;--consent-muted:#9aa7b6;--consent-border:rgb(200 210 230/.12);--consent-accent:#e8eaed;--consent-accent-fg:#111318;--consent-shadow:0 8px 24px rgb(0 0 0/.4)}
:where(.consent[data-consent-layout="card"]){left:16px;right:16px;bottom:16px;border-radius:var(--consent-radius)}
@media (min-width:640px){:where(.consent[data-consent-layout="card"]){right:auto;left:24px;bottom:24px;max-width:var(--consent-max-width)}}
:where(.consent[data-consent-layout="bar"]){left:0;right:0;bottom:0;border-width:1px 0 0;border-radius:0}
@media (min-width:992px){:where(.consent[data-consent-layout="bar"]){flex-direction:row;align-items:center;justify-content:space-between;padding:16px 24px}}
:where(.consent *){box-sizing:border-box}
:where(.consent-title){margin:0;font-size:inherit;font-weight:600}
:where(.consent-intro){margin:8px 0 0;color:var(--consent-muted)}
:where(.consent-intro a){color:inherit;text-decoration:underline}
:where(.consent-categories){display:flex;flex-direction:column;gap:12px;margin:16px 0 0;padding:0;border:0;min-width:0}
:where(.consent-category){display:flex;align-items:flex-start;gap:12px}
:where(label.consent-category input){margin:3px 0 0;accent-color:var(--consent-accent)}
:where(div.consent-category){justify-content:space-between}
:where(.consent-category-label){font-weight:600}
:where(.consent-category-description,.consent-category-note){color:var(--consent-muted)}
:where(.consent-category-note){display:block}
:where(.consent-actions){display:flex;flex-wrap:wrap;align-items:center;gap:8px}
:where(.consent-button){font:inherit;font-weight:500;cursor:pointer;border-radius:8px;padding:8px 16px}
:where(.consent-button-choice){background:var(--consent-accent);color:var(--consent-accent-fg);border:1px solid var(--consent-accent)}
:where(.consent-button-quiet){background:none;color:var(--consent-fg);border:1px solid transparent;text-decoration:underline}
:where(.consent-button:focus-visible){outline:2px solid var(--consent-accent);outline-offset:2px}
:where(.consent-sr){position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
`;

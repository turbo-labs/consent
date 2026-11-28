"use client";
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { Fragment, useId, useState } from "react";
import { useConsent } from "./context.js";
import { css } from "./styles.js";
const DEFAULT_LABELS = {
    acceptAll: "Accept all",
    rejectAll: "Reject all",
    settings: "Customize",
    save: "Save choices",
    close: "Close",
    necessary: "Necessary",
    necessaryDescription: "Always on: what the site needs to work, including remembering this choice.",
    gpcNote: "Off: your browser sends a Global Privacy Control signal.",
    legend: "Cookie categories",
};
// Inline, so the legend stays hidden for sites that pass `unstyled`.
const visuallyHidden = {
    position: "absolute",
    width: 1,
    height: 1,
    padding: 0,
    margin: -1,
    overflow: "hidden",
    clip: "rect(0,0,0,0)",
    whiteSpace: "nowrap",
    border: 0,
};
const cx = (...names) => names.filter(Boolean).join(" ");
function DefaultButton({ action, variant, onClick, children, className }) {
    return (_jsx("button", { type: "button", "data-consent-action": action, className: [`consent-button consent-button-${variant}`, className].filter(Boolean).join(" "), onClick: onClick, children: children }));
}
/**
 * The cookie banner: on a first visit until the visitor chooses, and when
 * reopened from a "Cookie settings" link. Renders nothing otherwise.
 */
export function ConsentBanner(props) {
    const consent = useConsent();
    if (!consent.asking)
        return null;
    if (props.render)
        return _jsx(_Fragment, { children: props.render(consent) });
    // Mounted only while open, so the switches start from what is allowed each time it opens.
    return _jsx(Choices, { ...props, consent: consent });
}
function Choices({ consent, title, intro, role = "dialog", ariaLabel, layout = "card", theme = "light", labels: labelOverrides, showNecessary = true, acceptAllInSettings = false, components, classNames = {}, firstLayerOrder = ["settings", "reject", "accept"], className, style, unstyled = false, }) {
    const labels = { ...DEFAULT_LABELS, ...labelOverrides };
    const Button = components?.Button ?? DefaultButton;
    const Switch = components?.Switch;
    const id = useId();
    const titleId = `${id}-title`;
    const gpcId = `${id}-gpc`;
    const [customizing, setCustomizing] = useState(consent.decided);
    const [draft, setDraft] = useState(consent.choice);
    const accept = (_jsx(Button, { action: "accept", variant: "choice", onClick: consent.acceptAll, children: labels.acceptAll }));
    const reject = (_jsx(Button, { action: "reject", variant: "choice", onClick: consent.rejectAll, children: labels.rejectAll }));
    return (_jsxs("section", { role: role, "aria-modal": role === "dialog" ? false : undefined, "aria-label": ariaLabel, "aria-labelledby": ariaLabel ? undefined : titleId, className: cx("consent", className), "data-consent-layout": layout, "data-consent-theme": theme, style: style, children: [!unstyled && _jsx("style", { dangerouslySetInnerHTML: { __html: css } }), _jsxs("div", { className: cx("consent-body", classNames.body), children: [_jsx("h2", { id: titleId, className: cx("consent-title", classNames.title), children: title }), intro ? _jsx("div", { className: cx("consent-intro", classNames.intro), children: intro }) : null, customizing ? (_jsxs("fieldset", { className: cx("consent-categories", classNames.categories), children: [_jsx("legend", { className: "consent-sr", style: visuallyHidden, children: labels.legend }), showNecessary ? (Switch ? (_jsxs("div", { className: cx("consent-category", classNames.category, classNames.necessary), children: [_jsxs("div", { className: cx("consent-category-text", classNames.text), children: [_jsx("div", { className: cx("consent-category-label", classNames.label), children: labels.necessary }), _jsx("div", { className: cx("consent-category-description", classNames.description), children: labels.necessaryDescription })] }), _jsx(Switch, { checked: true, disabled: true, onCheckedChange: () => { }, "aria-label": `${labels.necessary} (always on)` })] })) : (_jsxs("label", { className: cx("consent-category", classNames.category, classNames.necessary), children: [_jsx("input", { type: "checkbox", className: classNames.checkbox, checked: true, disabled: true, readOnly: true }), _jsxs("span", { className: cx("consent-category-text", classNames.text), children: [_jsx("span", { className: cx("consent-category-label", classNames.label), children: labels.necessary }), " ", _jsx("span", { className: cx("consent-category-description", classNames.description), children: labels.necessaryDescription })] })] }))) : null, consent.categories.map((c) => {
                                const locked = consent.locked.includes(c.key);
                                const checked = locked ? false : draft[c.key] === true;
                                const set = (on) => setDraft((d) => ({ ...d, [c.key]: on }));
                                const note = locked ? (_jsx("span", { id: gpcId, className: cx("consent-category-note", classNames.note), children: labels.gpcNote })) : null;
                                return Switch ? (_jsxs("div", { className: cx("consent-category", classNames.category), children: [_jsxs("div", { className: cx("consent-category-text", classNames.text), children: [_jsx("div", { className: cx("consent-category-label", classNames.label), children: c.label }), c.description ? _jsx("div", { className: cx("consent-category-description", classNames.description), children: c.description }) : null, note] }), _jsx(Switch, { checked: checked, disabled: locked, onCheckedChange: set, "aria-label": c.label, "aria-describedby": locked ? gpcId : undefined })] }, c.key)) : (_jsxs("label", { className: cx("consent-category", classNames.category), children: [_jsx("input", { type: "checkbox", className: classNames.checkbox, checked: checked, disabled: locked, "aria-describedby": locked ? gpcId : undefined, onChange: (event) => set(event.target.checked) }), _jsxs("span", { className: cx("consent-category-text", classNames.text), children: [_jsx("span", { className: cx("consent-category-label", classNames.label), children: c.label }), c.description ? (_jsxs(_Fragment, { children: [" ", _jsx("span", { className: cx("consent-category-description", classNames.description), children: c.description })] })) : null, note] })] }, c.key));
                            })] })) : null] }), _jsx("div", { className: cx("consent-actions", classNames.actions), children: customizing ? (_jsxs(_Fragment, { children: [_jsx(Button, { action: "save", variant: "choice", onClick: () => consent.save(draft), children: labels.save }), reject, acceptAllInSettings ? accept : null, consent.decided ? (_jsx(Button, { action: "close", variant: "quiet", onClick: consent.dismiss, children: labels.close })) : null] })) : (firstLayerOrder.map((action) => action === "accept" ? (_jsx(Fragment, { children: accept }, "accept")) : action === "reject" ? (_jsx(Fragment, { children: reject }, "reject")) : (_jsx(Button, { action: "settings", variant: "quiet", onClick: () => setCustomizing(true), children: labels.settings }, "settings")))) })] }));
}

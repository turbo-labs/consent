"use client";
import { jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
const ConsentContext = createContext(null);
/**
 * Holds the visitor's choice for everything below it. `hold` keeps the banner
 * off screen while true (a modal that should have the screen to itself); the
 * choice is deferred, never skipped.
 */
export function ConsentProvider({ store, hold = false, children, }) {
    const state = useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot);
    useEffect(() => {
        store.start();
        return () => store.stop();
    }, [store]);
    const value = useMemo(() => ({
        ...state,
        asking: state.asking && !hold,
        categories: store.categories,
        has: (key) => state.choice[key] === true,
        save: store.save,
        acceptAll: store.acceptAll,
        rejectAll: store.rejectAll,
        open: store.open,
        dismiss: store.dismiss,
        markLoaded: store.markLoaded,
    }), [state, hold, store]);
    return _jsx(ConsentContext.Provider, { value: value, children: children });
}
export function useConsent() {
    const consent = useContext(ConsentContext);
    if (!consent)
        throw new Error("useConsent() needs a <ConsentProvider> above it");
    return consent;
}
/**
 * Renders its children only while `category` is allowed, and records that
 * they ran, so withdrawing the category reloads the page. For third-party
 * widgets: `<WhenConsented category="functional"><ChatWidget /></WhenConsented>`.
 */
export function WhenConsented({ category, children }) {
    const consent = useConsent();
    const allowed = consent.ready && consent.choice[category] === true;
    const { markLoaded } = consent;
    useEffect(() => {
        if (allowed)
            markLoaded(category);
    }, [allowed, category, markLoaded]);
    return allowed ? _jsx(_Fragment, { children: children }) : null;
}

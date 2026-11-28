import { type ReactNode } from "react";
import type { Category, Choice } from "../core.js";
import type { ConsentState, ConsentStore } from "../store.js";
export interface Consent<K extends string = string> extends ConsentState<K> {
    categories: readonly Category<K>[];
    has(key: K): boolean;
    save(choice: Partial<Choice<K>>): void;
    acceptAll(): void;
    rejectAll(): void;
    open(): void;
    dismiss(): void;
    markLoaded(key: K): void;
}
/**
 * Holds the visitor's choice for everything below it. `hold` keeps the banner
 * off screen while true (a modal that should have the screen to itself); the
 * choice is deferred, never skipped.
 */
export declare function ConsentProvider<K extends string>({ store, hold, children, }: {
    store: ConsentStore<K>;
    hold?: boolean;
    children?: ReactNode;
}): import("react").JSX.Element;
export declare function useConsent<K extends string = string>(): Consent<K>;
/**
 * Renders its children only while `category` is allowed, and records that
 * they ran, so withdrawing the category reloads the page. For third-party
 * widgets: `<WhenConsented category="functional"><ChatWidget /></WhenConsented>`.
 */
export declare function WhenConsented<K extends string>({ category, children }: {
    category: K;
    children?: ReactNode;
}): import("react").JSX.Element | null;

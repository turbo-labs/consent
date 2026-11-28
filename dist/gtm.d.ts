/**
 * Google Tag Manager, loaded only with consent, with Google Consent Mode v2
 * told "denied" before the container starts and updated on every change.
 */
import { type ConsentModeSignal } from "./core.js";
import type { ConsentStore } from "./store.js";
/**
 * Push a gtag command. Google's tags read the `arguments` object itself off
 * the dataLayer and ignore a plain array, hence the function.
 */
export declare function gtag(..._args: unknown[]): void;
/** `consent default` (once, before the container) or `consent update`. */
export declare function pushConsentMode(command: "default" | "update", signals: Record<ConsentModeSignal, "granted" | "denied">): void;
export interface LoadGtmOptions<K extends string> {
    /** The container id. Nothing happens without one. */
    id: string | undefined;
    /** The category that gates the container. Default "analytics". */
    category?: K;
    /** Wait this long after consent before injecting the container (off the critical path). Default 0. */
    delayMs?: number;
    /** Override the script URL (a first-party proxy). `{id}` is replaced. */
    src?: string;
}
/**
 * Load the GTM container once the store allows `category`, and keep Consent
 * Mode in step with the store from then on. Returns a function that stops
 * listening (it can't unload the container; withdrawal reloads the page).
 *
 * Every category whose Consent Mode signals are granted while the container
 * runs is marked as loaded, so withdrawing it later reloads the page.
 */
export declare function loadGtm<K extends string>(store: ConsentStore<K>, options: LoadGtmOptions<K>): () => void;

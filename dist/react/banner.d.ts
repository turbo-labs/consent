import { type ComponentType, type CSSProperties, type ReactNode } from "react";
import { type Consent } from "./context.js";
export interface BannerLabels {
    acceptAll: string;
    rejectAll: string;
    settings: string;
    save: string;
    close: string;
    necessary: string;
    necessaryDescription: string;
    gpcNote: string;
    legend: string;
}
export interface BannerButtonProps {
    /**
     * "choice" for Accept all, Reject all and Save choices — always the same
     * variant, so neither answer is the easier one to press. "quiet" for the
     * settings and close links.
     */
    variant: "choice" | "quiet";
    onClick: () => void;
    children: ReactNode;
    className?: string;
}
export interface BannerSwitchProps {
    checked: boolean;
    disabled?: boolean;
    onCheckedChange: (checked: boolean) => void;
    "aria-label": string;
    "aria-describedby"?: string;
}
export interface ConsentBannerProps {
    title: ReactNode;
    /** The sentence or two above the buttons, with a link to the privacy policy. */
    intro?: ReactNode;
    /** "dialog" (non-modal: no focus trap, the page stays usable) or "region". Default "dialog". */
    role?: "dialog" | "region";
    /** Accessible name. Default: the title. */
    ariaLabel?: string;
    /** "card" sits in a bottom corner; "bar" spans the bottom edge. Default "card". */
    layout?: "card" | "bar";
    /** The default colours. Default "light". */
    theme?: "light" | "dark";
    labels?: Partial<BannerLabels>;
    /** Show the always-on "Necessary" row in the settings. Default true. */
    showNecessary?: boolean;
    /** Offer Accept all in the settings too, not only on the first screen. Default false. */
    acceptAllInSettings?: boolean;
    /** Your own Button and Switch, given the same props as the built-in ones. */
    components?: {
        Button?: ComponentType<BannerButtonProps>;
        Switch?: ComponentType<BannerSwitchProps>;
    };
    /** Draw everything yourself; called while the banner should be on screen. */
    render?: (consent: Consent) => ReactNode;
    className?: string;
    style?: CSSProperties;
    /** Skip the built-in stylesheet and style the `consent-*` classes yourself. */
    unstyled?: boolean;
}
/**
 * The cookie banner: on a first visit until the visitor chooses, and when
 * reopened from a "Cookie settings" link. Renders nothing otherwise.
 */
export declare function ConsentBanner(props: ConsentBannerProps): import("react").JSX.Element | null;

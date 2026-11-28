"use client"

import { useId, useState, type ComponentType, type CSSProperties, type ReactNode } from "react"

import type { Choice } from "../core.js"
import { useConsent, type Consent } from "./context.js"
import { css } from "./styles.js"

export interface BannerLabels {
  acceptAll: string
  rejectAll: string
  settings: string
  save: string
  close: string
  necessary: string
  necessaryDescription: string
  gpcNote: string
  legend: string
}

const DEFAULT_LABELS: BannerLabels = {
  acceptAll: "Accept all",
  rejectAll: "Reject all",
  settings: "Customize",
  save: "Save choices",
  close: "Close",
  necessary: "Necessary",
  necessaryDescription: "Always on: what the site needs to work, including remembering this choice.",
  gpcNote: "Off: your browser sends a Global Privacy Control signal.",
  legend: "Cookie categories",
}

export interface BannerButtonProps {
  /**
   * "choice" for Accept all, Reject all and Save choices — always the same
   * variant, so neither answer is the easier one to press. "quiet" for the
   * settings and close links.
   */
  variant: "choice" | "quiet"
  onClick: () => void
  children: ReactNode
  className?: string
}

export interface BannerSwitchProps {
  checked: boolean
  disabled?: boolean
  onCheckedChange: (checked: boolean) => void
  "aria-label": string
  "aria-describedby"?: string
}

export interface ConsentBannerProps {
  title: ReactNode
  /** The sentence or two above the buttons, with a link to the privacy policy. */
  intro?: ReactNode
  /** "dialog" (non-modal: no focus trap, the page stays usable) or "region". Default "dialog". */
  role?: "dialog" | "region"
  /** Accessible name. Default: the title. */
  ariaLabel?: string
  /** "card" sits in a bottom corner; "bar" spans the bottom edge. Default "card". */
  layout?: "card" | "bar"
  /** The default colours. Default "light". */
  theme?: "light" | "dark"
  labels?: Partial<BannerLabels>
  /** Show the always-on "Necessary" row in the settings. Default true. */
  showNecessary?: boolean
  /** Offer Accept all in the settings too, not only on the first screen. Default false. */
  acceptAllInSettings?: boolean
  /** Your own Button and Switch, given the same props as the built-in ones. */
  components?: {
    Button?: ComponentType<BannerButtonProps>
    Switch?: ComponentType<BannerSwitchProps>
  }
  /** Draw everything yourself; called while the banner should be on screen. */
  render?: (consent: Consent) => ReactNode
  className?: string
  style?: CSSProperties
  /** Skip the built-in stylesheet and style the `consent-*` classes yourself. */
  unstyled?: boolean
}

function DefaultButton({ variant, onClick, children, className }: BannerButtonProps) {
  return (
    <button
      type="button"
      className={[`consent-button consent-button-${variant}`, className].filter(Boolean).join(" ")}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/**
 * The cookie banner: on a first visit until the visitor chooses, and when
 * reopened from a "Cookie settings" link. Renders nothing otherwise.
 */
export function ConsentBanner(props: ConsentBannerProps) {
  const consent = useConsent()
  if (!consent.asking) return null
  if (props.render) return <>{props.render(consent)}</>
  // Mounted only while open, so the switches start from what is allowed each time it opens.
  return <Choices {...props} consent={consent} />
}

function Choices({
  consent,
  title,
  intro,
  role = "dialog",
  ariaLabel,
  layout = "card",
  theme = "light",
  labels: labelOverrides,
  showNecessary = true,
  acceptAllInSettings = false,
  components,
  className,
  style,
  unstyled = false,
}: ConsentBannerProps & { consent: Consent }) {
  const labels = { ...DEFAULT_LABELS, ...labelOverrides }
  const Button = components?.Button ?? DefaultButton
  const Switch = components?.Switch
  const id = useId()
  const titleId = `${id}-title`
  const gpcId = `${id}-gpc`
  const [customizing, setCustomizing] = useState(consent.decided)
  const [draft, setDraft] = useState<Choice>(consent.choice)

  const accept = (
    <Button variant="choice" onClick={consent.acceptAll}>
      {labels.acceptAll}
    </Button>
  )
  const reject = (
    <Button variant="choice" onClick={consent.rejectAll}>
      {labels.rejectAll}
    </Button>
  )

  return (
    <section
      role={role}
      aria-modal={role === "dialog" ? false : undefined}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : titleId}
      className={["consent", className].filter(Boolean).join(" ")}
      data-consent-layout={layout}
      data-consent-theme={theme}
      style={style}
    >
      {!unstyled && <style dangerouslySetInnerHTML={{ __html: css }} />}
      <div className="consent-body">
        <h2 id={titleId} className="consent-title">
          {title}
        </h2>
        {intro ? <div className="consent-intro">{intro}</div> : null}

        {customizing ? (
          <fieldset className="consent-categories">
            <legend className="consent-sr">{labels.legend}</legend>
            {showNecessary ? (
              Switch ? (
                <div className="consent-category">
                  <div className="consent-category-text">
                    <div className="consent-category-label">{labels.necessary}</div>
                    <div className="consent-category-description">{labels.necessaryDescription}</div>
                  </div>
                  <Switch checked disabled onCheckedChange={() => {}} aria-label={`${labels.necessary} (always on)`} />
                </div>
              ) : (
                <label className="consent-category">
                  <input type="checkbox" checked disabled readOnly />
                  <span className="consent-category-text">
                    <span className="consent-category-label">{labels.necessary}</span>{" "}
                    <span className="consent-category-description">{labels.necessaryDescription}</span>
                  </span>
                </label>
              )
            ) : null}
            {consent.categories.map((c) => {
              const locked = consent.locked.includes(c.key)
              const checked = locked ? false : draft[c.key] === true
              const set = (on: boolean) => setDraft((d) => ({ ...d, [c.key]: on }))
              const note = locked ? (
                <span id={gpcId} className="consent-category-note">
                  {labels.gpcNote}
                </span>
              ) : null
              return Switch ? (
                <div key={c.key} className="consent-category">
                  <div className="consent-category-text">
                    <div className="consent-category-label">{c.label}</div>
                    {c.description ? <div className="consent-category-description">{c.description}</div> : null}
                    {note}
                  </div>
                  <Switch
                    checked={checked}
                    disabled={locked}
                    onCheckedChange={set}
                    aria-label={c.label}
                    aria-describedby={locked ? gpcId : undefined}
                  />
                </div>
              ) : (
                <label key={c.key} className="consent-category">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={locked}
                    aria-describedby={locked ? gpcId : undefined}
                    onChange={(event) => set(event.target.checked)}
                  />
                  <span className="consent-category-text">
                    <span className="consent-category-label">{c.label}</span>
                    {c.description ? (
                      <>
                        {" "}
                        <span className="consent-category-description">{c.description}</span>
                      </>
                    ) : null}
                    {note}
                  </span>
                </label>
              )
            })}
          </fieldset>
        ) : null}
      </div>

      <div className="consent-actions">
        {customizing ? (
          <>
            <Button variant="choice" onClick={() => consent.save(draft)}>
              {labels.save}
            </Button>
            {reject}
            {acceptAllInSettings ? accept : null}
            {consent.decided ? (
              <Button variant="quiet" onClick={consent.dismiss}>
                {labels.close}
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <Button variant="quiet" onClick={() => setCustomizing(true)}>
              {labels.settings}
            </Button>
            {reject}
            {accept}
          </>
        )}
      </div>
    </section>
  )
}

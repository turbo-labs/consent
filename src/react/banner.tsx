"use client"

import { Fragment, useId, useState, type ComponentType, type CSSProperties, type ReactNode } from "react"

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
   * Which button this is, for icons, test ids, or styling two quiet buttons
   * apart. Style "accept" and "reject" alike: the guarantee lives in `variant`.
   */
  action: "accept" | "reject" | "save" | "settings" | "close"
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

/** Classes for each part, for sites that style with utility classes (pair with `unstyled`). */
export interface BannerClassNames {
  body: string
  title: string
  intro: string
  categories: string
  /** Every category row, the Necessary row included. */
  category: string
  /** Added to the Necessary row. */
  necessary: string
  /** The built-in checkbox. */
  checkbox: string
  text: string
  label: string
  description: string
  /** The Global Privacy Control note under a locked category. */
  note: string
  actions: string
}

export type FirstLayerAction = "accept" | "reject" | "settings"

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
  /** Classes added to each part. */
  classNames?: Partial<BannerClassNames>
  /** The order of the first screen's buttons. Default settings, reject, accept. */
  firstLayerOrder?: readonly FirstLayerAction[]
  /** Draw everything yourself; called while the banner should be on screen. */
  render?: (consent: Consent) => ReactNode
  className?: string
  style?: CSSProperties
  /** Skip the built-in stylesheet and style the `consent-*` classes yourself. */
  unstyled?: boolean
}

// Inline, so the legend stays hidden for sites that pass `unstyled`.
const visuallyHidden: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0,0,0,0)",
  whiteSpace: "nowrap",
  border: 0,
}

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ")

function DefaultButton({ action, variant, onClick, children, className }: BannerButtonProps) {
  return (
    <button
      type="button"
      data-consent-action={action}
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
  classNames = {},
  firstLayerOrder = ["settings", "reject", "accept"],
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
    <Button action="accept" variant="choice" onClick={consent.acceptAll}>
      {labels.acceptAll}
    </Button>
  )
  const reject = (
    <Button action="reject" variant="choice" onClick={consent.rejectAll}>
      {labels.rejectAll}
    </Button>
  )

  return (
    <section
      role={role}
      aria-modal={role === "dialog" ? false : undefined}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : titleId}
      className={cx("consent", className)}
      data-consent-layout={layout}
      data-consent-theme={theme}
      style={style}
    >
      {!unstyled && <style dangerouslySetInnerHTML={{ __html: css }} />}
      <div className={cx("consent-body", classNames.body)}>
        <h2 id={titleId} className={cx("consent-title", classNames.title)}>
          {title}
        </h2>
        {intro ? <div className={cx("consent-intro", classNames.intro)}>{intro}</div> : null}

        {customizing ? (
          <fieldset className={cx("consent-categories", classNames.categories)}>
            <legend className="consent-sr" style={visuallyHidden}>
              {labels.legend}
            </legend>
            {showNecessary ? (
              Switch ? (
                <div className={cx("consent-category", classNames.category, classNames.necessary)}>
                  <div className={cx("consent-category-text", classNames.text)}>
                    <div className={cx("consent-category-label", classNames.label)}>{labels.necessary}</div>
                    <div className={cx("consent-category-description", classNames.description)}>{labels.necessaryDescription}</div>
                  </div>
                  <Switch checked disabled onCheckedChange={() => {}} aria-label={`${labels.necessary} (always on)`} />
                </div>
              ) : (
                <label className={cx("consent-category", classNames.category, classNames.necessary)}>
                  <input type="checkbox" className={classNames.checkbox} checked disabled readOnly />
                  <span className={cx("consent-category-text", classNames.text)}>
                    <span className={cx("consent-category-label", classNames.label)}>{labels.necessary}</span>{" "}
                    <span className={cx("consent-category-description", classNames.description)}>{labels.necessaryDescription}</span>
                  </span>
                </label>
              )
            ) : null}
            {consent.categories.map((c) => {
              const locked = consent.locked.includes(c.key)
              const checked = locked ? false : draft[c.key] === true
              const set = (on: boolean) => setDraft((d) => ({ ...d, [c.key]: on }))
              const note = locked ? (
                <span id={gpcId} className={cx("consent-category-note", classNames.note)}>
                  {labels.gpcNote}
                </span>
              ) : null
              return Switch ? (
                <div key={c.key} className={cx("consent-category", classNames.category)}>
                  <div className={cx("consent-category-text", classNames.text)}>
                    <div className={cx("consent-category-label", classNames.label)}>{c.label}</div>
                    {c.description ? <div className={cx("consent-category-description", classNames.description)}>{c.description}</div> : null}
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
                <label key={c.key} className={cx("consent-category", classNames.category)}>
                  <input
                    type="checkbox"
                    className={classNames.checkbox}
                    checked={checked}
                    disabled={locked}
                    aria-describedby={locked ? gpcId : undefined}
                    onChange={(event) => set(event.target.checked)}
                  />
                  <span className={cx("consent-category-text", classNames.text)}>
                    <span className={cx("consent-category-label", classNames.label)}>{c.label}</span>
                    {c.description ? (
                      <>
                        {" "}
                        <span className={cx("consent-category-description", classNames.description)}>{c.description}</span>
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

      <div className={cx("consent-actions", classNames.actions)}>
        {customizing ? (
          <>
            <Button action="save" variant="choice" onClick={() => consent.save(draft)}>
              {labels.save}
            </Button>
            {reject}
            {acceptAllInSettings ? accept : null}
            {consent.decided ? (
              <Button action="close" variant="quiet" onClick={consent.dismiss}>
                {labels.close}
              </Button>
            ) : null}
          </>
        ) : (
          firstLayerOrder.map((action) =>
            action === "accept" ? (
              <Fragment key="accept">{accept}</Fragment>
            ) : action === "reject" ? (
              <Fragment key="reject">{reject}</Fragment>
            ) : (
              <Button key="settings" action="settings" variant="quiet" onClick={() => setCustomizing(true)}>
                {labels.settings}
              </Button>
            ),
          )
        )}
      </div>
    </section>
  )
}

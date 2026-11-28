import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import type { BannerButtonProps, BannerSwitchProps } from "../src/react/index.js"
import { ConsentBanner, ConsentProvider, useConsent, WhenConsented } from "../src/react/index.js"
import { clearPage, setGpc, store, stored, tick, watchNavigations } from "./helpers.js"

const navigations = watchNavigations()

beforeEach(() => {
  clearPage()
  navigations.length = 0
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterEach(() => cleanup())

type Store = ReturnType<typeof store>

function page(s: Store = store(), props: Partial<Parameters<typeof ConsentBanner>[0]> = {}, hold = false) {
  return render(
    <ConsentProvider store={s} hold={hold}>
      <WhenConsented category="functional">
        <div data-testid="chat-widget" />
      </WhenConsented>
      <ConsentBanner title="Cookies on Example" intro={<a href="/privacy">Privacy policy</a>} {...props} />
    </ConsentProvider>,
  )
}

const dialog = () => screen.queryByRole("dialog", { name: "Cookies on Example" })

describe("the first screen", () => {
  it("shows on a first visit with Accept all, Reject all and Customize, and no switches", () => {
    page()
    expect(dialog()).toBeTruthy()
    expect(dialog()!.getAttribute("aria-modal")).toBe("false")
    expect(screen.getByRole("link", { name: "Privacy policy" })).toBeTruthy()
    for (const name of ["Accept all", "Reject all", "Customize"]) expect(screen.getByRole("button", { name })).toBeTruthy()
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0)
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
  })

  it("draws Accept all and Reject all as the same kind of button", () => {
    page()
    expect(screen.getByRole("button", { name: "Accept all" }).className).toBe(
      screen.getByRole("button", { name: "Reject all" }).className,
    )
  })

  it("Accept all saves everything, closes, and starts gated widgets", () => {
    page()
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }))
    expect(stored()).toEqual({ analytics: 1, marketing: 1, functional: 1 })
    expect(dialog()).toBeNull()
    expect(screen.getByTestId("chat-widget")).toBeTruthy()
  })

  it("Reject all saves nothing allowed and starts nothing", () => {
    page()
    fireEvent.click(screen.getByRole("button", { name: "Reject all" }))
    expect(stored()).toEqual({ analytics: 0, marketing: 0, functional: 0 })
    expect(dialog()).toBeNull()
    expect(screen.queryByTestId("chat-widget")).toBeNull()
  })

  it("is not drawn on the next page view once chosen", () => {
    const s = store()
    page(s)
    fireEvent.click(screen.getByRole("button", { name: "Reject all" }))
    cleanup()
    page(store())
    expect(dialog()).toBeNull()
  })
})

describe("the settings", () => {
  it("start with everything off but Necessary, and save only what is ticked", () => {
    page()
    fireEvent.click(screen.getByRole("button", { name: "Customize" }))
    const necessary = screen.getByRole("checkbox", { name: /necessary/i }) as HTMLInputElement
    expect(necessary.checked).toBe(true)
    expect(necessary.disabled).toBe(true)
    for (const name of [/analytics/i, /marketing/i, /support chat/i]) {
      expect((screen.getByRole("checkbox", { name }) as HTMLInputElement).checked).toBe(false)
    }
    expect(screen.queryByRole("button", { name: "Accept all" })).toBeNull()
    fireEvent.click(screen.getByRole("checkbox", { name: /analytics/i }))
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }))
    expect(stored()).toEqual({ analytics: 1, marketing: 0, functional: 0 })
    expect(dialog()).toBeNull()
  })

  it("can offer Accept all and drop the Necessary row", () => {
    page(store(), { acceptAllInSettings: true, showNecessary: false })
    fireEvent.click(screen.getByRole("button", { name: "Customize" }))
    expect(screen.getByRole("button", { name: "Accept all" })).toBeTruthy()
    expect(screen.queryByRole("checkbox", { name: /necessary/i })).toBeNull()
  })

  it("lock marketing off under GPC, saying why", () => {
    setGpc(true)
    page()
    fireEvent.click(screen.getByRole("button", { name: "Customize" }))
    const marketing = screen.getByRole("checkbox", { name: /marketing/i }) as HTMLInputElement
    expect(marketing.checked).toBe(false)
    expect(marketing.disabled).toBe(true)
    const note = document.getElementById(marketing.getAttribute("aria-describedby")!)
    expect(note?.textContent).toMatch(/Global Privacy Control/)
  })
})

describe("reopening", () => {
  function reopen(s: Store) {
    act(() => s.open())
  }

  it("opens straight into the settings with the stored choice, and Close changes nothing", () => {
    const s = store()
    s.save({ analytics: true, functional: true })
    page(s)
    expect(dialog()).toBeNull()
    reopen(s)
    expect((screen.getByRole("checkbox", { name: /analytics/i }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole("checkbox", { name: /marketing/i }) as HTMLInputElement).checked).toBe(false)
    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    expect(dialog()).toBeNull()
    expect(stored()).toEqual({ analytics: 1, marketing: 0, functional: 1 })
  })

  it("takes a widget away when its category is switched off, reloading because it ran", async () => {
    const s = store()
    s.save({ functional: true })
    page(s)
    await act(tick)
    expect(screen.getByTestId("chat-widget")).toBeTruthy()
    reopen(s)
    fireEvent.click(screen.getByRole("checkbox", { name: /support chat/i }))
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }))
    expect(screen.queryByTestId("chat-widget")).toBeNull()
    expect(navigations).toHaveLength(1)
  })
})

describe("the provider", () => {
  it("keeps the banner back while held, and brings it back on release", () => {
    const s = store()
    const { rerender } = page(s, {}, true)
    expect(dialog()).toBeNull()
    rerender(
      <ConsentProvider store={s} hold={false}>
        <ConsentBanner title="Cookies on Example" />
      </ConsentProvider>,
    )
    expect(dialog()).toBeTruthy()
  })

  it("forgets a reopened banner when it unmounts", () => {
    const s = store()
    s.rejectAll()
    const { unmount } = page(s)
    act(() => s.open())
    expect(dialog()).toBeTruthy()
    unmount()
    page(s)
    expect(dialog()).toBeNull()
  })

  it("draws nothing before the region is known", () => {
    page(store({ region: { lookup: () => new Promise(() => {}) } }))
    expect(dialog()).toBeNull()
  })

  it("explains itself when useConsent has no provider", () => {
    function Lonely() {
      useConsent()
      return null
    }
    const error = console.error
    console.error = () => {}
    try {
      expect(() => render(<Lonely />)).toThrow(/ConsentProvider/)
    } finally {
      console.error = error
    }
  })
})

describe("theming", () => {
  it("can be a named region in a bottom bar, in the dark theme, with its own labels", () => {
    page(store(), { role: "region", ariaLabel: "Cookie choices", layout: "bar", theme: "dark", labels: { settings: "Choose" } })
    const region = screen.getByRole("region", { name: "Cookie choices" })
    expect(region.dataset.consentLayout).toBe("bar")
    expect(region.dataset.consentTheme).toBe("dark")
    expect(screen.getByRole("button", { name: "Choose" })).toBeTruthy()
  })

  it("uses the site's own Button and Switch", () => {
    const Button = ({ action, variant, onClick, children }: BannerButtonProps) => (
      <button type="button" data-action={action} data-variant={variant} onClick={onClick}>
        {children}
      </button>
    )
    const Switch = (props: BannerSwitchProps) => (
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        aria-label={props["aria-label"]}
        disabled={props.disabled}
        onClick={() => props.onCheckedChange(!props.checked)}
      />
    )
    page(store(), { components: { Button, Switch } })
    expect(screen.getByRole("button", { name: "Accept all" }).dataset.variant).toBe("choice")
    expect(screen.getByRole("button", { name: "Accept all" }).dataset.action).toBe("accept")
    expect(screen.getByRole("button", { name: "Customize" }).dataset.action).toBe("settings")
    expect(screen.getByRole("button", { name: "Reject all" }).dataset.variant).toBe("choice")
    expect(screen.getByRole("button", { name: "Customize" }).dataset.variant).toBe("quiet")
    fireEvent.click(screen.getByRole("button", { name: "Customize" }))
    expect(screen.getByRole("switch", { name: "Necessary (always on)" }).hasAttribute("disabled")).toBe(true)
    fireEvent.click(screen.getByRole("switch", { name: "Analytics" }))
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }))
    expect(stored()).toEqual({ analytics: 1, marketing: 0, functional: 0 })
  })

  it("ships its stylesheet unless unstyled, and hands everything to render", () => {
    const { unmount } = page()
    expect(document.querySelector(".consent style")).toBeTruthy()
    unmount()
    page(store(), { unstyled: true })
    expect(document.querySelector(".consent style")).toBeNull()
    cleanup()
    page(store(), { render: (c) => <button onClick={c.rejectAll}>No thanks</button> })
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }))
    expect(stored()).toEqual({ analytics: 0, marketing: 0, functional: 0 })
  })

  it("puts the site's classes on each part, and keeps the legend hidden when unstyled", () => {
    page(store(), {
      unstyled: true,
      className: "site-card",
      classNames: { title: "t", intro: "i", categories: "cats", category: "row", necessary: "nec", checkbox: "box", label: "lbl", description: "desc", actions: "acts" },
    })
    expect(dialog()!.className).toBe("consent site-card")
    expect(screen.getByRole("heading").className).toBe("consent-title t")
    fireEvent.click(screen.getByRole("button", { name: "Customize" }))
    const necessary = screen.getByRole("checkbox", { name: /necessary/i })
    expect(necessary.className).toBe("box")
    expect(necessary.closest("label")!.className).toBe("consent-category row nec")
    expect(screen.getByRole("checkbox", { name: /analytics/i }).closest("label")!.className).toBe("consent-category row")
    expect(document.querySelector(".consent-category-description")!.className).toBe("consent-category-description desc")
    expect(document.querySelector(".consent-actions")!.className).toBe("consent-actions acts")
    expect((document.querySelector("legend") as HTMLElement).style.position).toBe("absolute")
  })

  it("orders the first screen's buttons as asked", () => {
    page(store(), { firstLayerOrder: ["accept", "reject", "settings"] })
    const names = screen.getAllByRole("button").map((b) => b.textContent)
    expect(names).toEqual(["Accept all", "Reject all", "Customize"])
  })
})

import { describe, expect, it } from "vitest"

import { css } from "../src/react/styles.js"

/** The declarations of the first rule whose selector is exactly `selector`. */
function declarations(selector: string): Record<string, string> {
  const rule = css.split("\n").find((line) => line.startsWith(`${selector}{`))
  if (!rule) throw new Error(`no rule for ${selector}`)
  const body = rule.slice(selector.length + 1, rule.lastIndexOf("}"))
  return Object.fromEntries(
    body
      .split(";")
      .filter(Boolean)
      .map((d) => {
        const i = d.indexOf(":")
        return [d.slice(0, i).trim(), d.slice(i + 1).trim()]
      }),
  )
}

describe("stylesheet", () => {
  it("never puts var() in a shorthand, where an unset property voids the whole declaration", () => {
    // `font:14px/1.5 var(--consent-font)` with the default `inherit` dropped the
    // 14px size and line height on every site that didn't set --consent-font.
    expect(css).not.toMatch(/(^|[{;])font:[^;}]*var\(/m)
  })

  it("sets the banner's size and line height on their own, with the family from --consent-font", () => {
    const root = declarations(":where(.consent)")
    expect(root["--consent-font"]).toBe("inherit")
    expect(root["font-family"]).toBe("var(--consent-font)")
    expect(root["font-size"]).toBe("14px")
    expect(root["line-height"]).toBe("1.5")
    expect(root["font-weight"]).toBe("400")
  })
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// DSH defaults and a light raised surface. Use the mix strengths shipped by the
// plugin; these checks complement, not replace, the browser smoke test.
const css = readFileSync(new URL('../ui/style.css', import.meta.url), 'utf8')
const themes = {
  light: { ink: [15, 17, 21], paper: [255, 255, 255], surface: [248, 249, 250], error: [236, 19, 19] },
  dark: { ink: [249, 250, 251], paper: [21, 21, 23], surface: [35, 35, 36], error: [242, 90, 90] },
}
const mix = (a, b, weight) => a.map((v, i) => (v * weight + b[i] * (100 - weight)) / 100)
function luminance(rgb) {
  const linear = rgb.map(value => value / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
}

for (const [name, { ink, paper, surface, error }] of Object.entries(themes)) {
  for (const [key, token, value] of [['green', 'success', [34, 197, 94]], ['warn', 'warn', [245, 158, 11]], ['red', 'error', error]]) {
    test(`${name}: ${token} text contrasts with base, selected rows and tinted messages`, () => {
      const declaration = css.match(new RegExp(`--${key}:\\s*color-mix\\(in srgb, var\\(--dsw-alias-state-${token}-primary\\) (\\d+)%, var\\(--ink\\)\\)`))
      assert.ok(declaration, `missing host-relative --${key}`)
      const text = mix(value, ink, Number(declaration[1]))
      for (const bg of [paper, surface, mix(ink, surface, 10), mix(value, paper, 9), mix(value, paper, 10)]) {
        const [low, high] = [text, bg].map(luminance).sort((a, b) => a - b)
        const ratio = (high + 0.05) / (low + 0.05)
        assert.ok(ratio >= 4.5, `${ratio.toFixed(2)}:1 on ${bg}`)
      }
    })
  }
}

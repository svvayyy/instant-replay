// Live hero background for the instant-replay site: the gradients.sh "Kiln" preset
// (dither-burst) recolored in NFL navy, red and white. It reacts to the cursor and to
// scroll, and holds one still frame for reduced motion.
import { mountGradient, normalizeParams } from "../third_party/gradients-sh/gradient-engine"

const kilnNfl = normalizeParams({
  kind: "dither-burst",
  // Kiln's shape and motion, unchanged.
  blur: 0.45,
  dither: { cell: 3, enabled: false, levels: 8 },
  grain: 0,
  loopSeconds: 13,
  scale: 1,
  seed: 13,
  speed: 1.21,
  warp: 0.35,
  // Night-game navy, a blue haze, an NFL-red rim and a white core. The core matches
  // the page's paper color, so the light runs straight into the content below.
  background: "#010714",
  colors: ["#0b2f6e", "#2a56b8", "#d50a0a", "#fbf8f5"],
  // Stronger than the preset (0.15 and 0) so the cursor is easy to feel.
  interaction: { pointer: 0.5, scroll: 0.2 },
})

const canvas = document.getElementById("burst")
if (canvas instanceof HTMLCanvasElement) {
  mountGradient(canvas, kilnNfl, { maxDpr: 1.5 })
}

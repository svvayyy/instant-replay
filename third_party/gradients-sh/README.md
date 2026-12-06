# gradients.sh gradient engine (vendored)

The animated background at the top of the instant-replay site uses the free,
MIT-licensed gradient engine from [gradients.sh](https://gradients.sh/license),
with the [Kiln](https://gradients.sh/studio/kiln) preset of the `dither-burst`
kind, recolored in NFL navy, red and white.

- Source: the `gradient-engine` shadcn registry item at `https://gradients.sh/r/gradient-engine.json`, fetched December 2026.
- Changes: unused shader kinds were removed, and `kinds.ts` registers only `mesh` (the engine's fallback) and `dither-burst`. Nothing else was modified.
- License: [MIT](LICENSE).

The site loads a bundle built from this source by `scripts/build-site.sh`.

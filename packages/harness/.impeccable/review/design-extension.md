# Phantom viewer — scoped design extension

## Scope and authority

Documented the finished `.archify/phantom.html` navigation/summary wrapper against the incumbent `.archify/architecture-phantom-20261104-232056/phantom.html` and the contract in `.impeccable/surfaces/archify-phantom-html.md`. This is an ordinary extension of an existing Archify viewer in Read mode. No product UI or replacement visual identity is established here.

The incumbent generated HTML remains the visual authority. There was no pre-existing PRODUCT.md or DESIGN.md. The accompanying root `DESIGN.md` is a minimal, viewer-local implementation record, not global harness branding.

## Comparison with the incumbent

- **Palette continuity:** the wrapper directly matches the incumbent light background, text, muted text, white panel and border values. Dark background, white text and muted slate also match. Emerald remains the interaction accent. Wrapper-specific emerald active fills and accent values distinguish route selection without reassigning the diagram's semantic node colors.
- **Type continuity:** system sans-serif chrome remains separate from the generated diagrams' bundled JetBrains Mono labels. The wrapper uses a compact heading and restrained summary hierarchy; it does not restyle diagram typography.
- **Surface continuity:** the wrapper adds flat navigation, a divider and native disclosure above the embedded artifact. Existing diagram canvases, toolbars, node geometry, semantic colors and depth remain owned by generated HTML. The dark wrapper uses an opaque slate panel rather than the incumbent's translucent panel; this is a local chrome adaptation, not an exact token clone.
- **Responsive composition:** the supplied desktop captures show a single navigation row and summary/full-view link arranged horizontally. The mobile capture shows wrapping navigation and a stacked summary/link, with the diagram continuing below. The artifact remains the main content.

## Implemented extension

Six hash routes select architecture and five scenarios: `arquitectura`, `feliz`, `intencion`, `rotura`, `sesion`, `delegacion`. Missing or unknown hashes select `feliz`. Selection updates the heading, brief summary, optional guarantee text, document/frame titles, active-link `aria-current` and full-diagram destination. The native `details` disclosure closes on route selection.

The iframe loads the generated artifact directly. Loading status, `aria-busy`, an eight-second slow-load message and a generator-marker failure message provide wrapper-level feedback. A separate full-view link exposes the artifact. The wrapper reads the saved Archify theme and then follows the loaded iframe's theme attribute. These are source observations, not additional runtime test results.

## Existing evidence and verdict

- **Finish verdict supplied with the handoff:** SHIP for the scoped navigation/summary extension, with no material fixes.
- **Behavior evidence:** `.impeccable/review/checks.json` reports `ok: true`, no errors or failures, and all six routes at 1440×1000 and 390×844. Its stated scope covers navigation, deep links, history, disclosure, loading and stability. These checks concern wrapper behavior; they do not certify every diagram visually.
- **Detector:** the handoff reports `[]`; no separate detector-result file is present in the review folder.
- **Existing light screenshots inspected:** `desktop.png` (camino feliz), `desktop-sesion.png`, `desktop-delegacion.png`, and `mobile.png` (camino feliz), all under `.impeccable/review/`. They show the implemented wrapper hierarchy and selected-route treatment. Their appearance is consistent with the wrapper source. They are review evidence, not shipped imagery; original capture provenance beyond the handoff is not recorded here.

## Evidence limits

- No dark-theme screenshot or keyboard-interaction proof was supplied. Theme synchronization, native links/disclosure, focus outlines and accessibility attributes are visible in source; that is not end-to-end keyboard or dark visual verification.
- On mobile, the embedded wide diagram is reduced enough to require zoom or full-view for detailed reading. The supplied capture also shows constrained native toolbar space. Wrapper responsiveness does not establish diagram-level mobile readability.
- Visual inspection here covers only the supplied screenshot states. The incumbent comparison uses its theme/type source declarations; no complete visual review of every native diagram, preset, export or interaction is claimed.
- Phantom runtime behavior remains conceptual. The wrapper explicitly labels the diagrams as proposed, illustrative behavior; the engine, models and supervisor remain pending.

This documentation pass authored only this record and the minimal root `DESIGN.md`.

## Incremental note — 2026-11-05: internal harness route

- **Extension:** `.archify/phantom.html` now has seven navigation routes. The added `#harness` opens `.archify/sequence-phantom-harness-20261105-110625/harness.html`, explaining internal timing: minimal profile, scoped memory, conditional Cartographer/Bootstrap, direct work versus contracted delegation, verification and closure. The updated surface brief retains incumbent Archify identity and the existing wrapper composition.
- **Focused disposition:** the reviewer reported SHIP with no material fixes, identifying the stale six-link count in `DESIGN.md`. Its Components section now records seven links and distinguishes focused keyboard evidence from a full accessibility audit; palette and layout documentation remain unchanged.
- **New behavior evidence:** `.impeccable/review/harness-20261105/checks.json` reports `ok: true`, `navItems: 7`, no errors and no bad responses. Its scope covers the new route's content, deep link, keyboard interaction, back/forward history, disclosure, containment at 1440/390px and return to camino feliz. The original six-route evidence above remains historical; it did not cover `#harness`.
- **Visual evidence supplied by the reviewer:** `.impeccable/review/harness-20261105/desktop.png`, `mobile.png` and `native-desktop.png`. The reviewer inspected wrapper viewport captures and the full native desktop sequence. This incremental documentation pass records that inspection, not a new visual review or complete native-diagram coverage.
- **Native/detector handoff:** native finalization passed all four gates with no diagnostics; detector result was `[]`, as reported in the handoff.
- **Limits:** no dark screenshot; focused keyboard checks are not a complete accessibility audit. Native mobile details require zoom or full-view. Runtime behavior remains conceptual. The scoped SHIP disposition does not broaden these evidence limits.

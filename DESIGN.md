---
name: Phantom Archify viewer extension
description: Scoped record of existing viewer chrome; not a global harness design system.
---

# Design System: Phantom Archify viewer extension

## Overview

Applies only to `.archify/phantom.html`. This records the current navigation/summary extension, not a new brand or product UI. Visual authority remains `.archify/architecture-phantom-20261104-232056/phantom.html`; the surface contract is `.impeccable/surfaces/archify-phantom-html.md`. No creative metaphor or global branding is inferred.

The wrapper inherits Archify classic's neutral chrome and emerald interaction accent, keeping generated diagrams prominent. Review evidence and limits are recorded in `.impeccable/review/design-extension.md`.

## Colors

These are wrapper CSS custom properties, not a replacement palette for generated diagrams. Values below follow source order: light / dark.

- Background `--bg`: light gray (`#f4f5f7`) / deep slate (`#020617`).
- Panel `--panel`: white (`#fff`) / opaque slate (`#0f172a`), used for navigation hover.
- Text `--text`: near-black (`#111827`) / white (`#fff`).
- Muted text `--muted`: slate (`#5b6474`) / lighter slate (`#94a3b8`), used for summaries, status and inactive routes.
- Divider `--line`: pale gray (`#e5e7eb`) / slate (`#334155`).
- Accent `--accent`: emerald (`#047857`) / light emerald (`#6ee7b7`), used for links, active-route text and focus outlines.
- Active fill `--active`: pale emerald (`#e2f4ec`) / deep emerald (`#063c2d`), used for route selection and text selection.

## Typography

Wrapper text uses the system stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`), with body size/line-height (`16px/1.5`). The heading is compact (`1.5rem`, weight `650`, tracking `-.02em`), reduced to (`1.25rem`) on mobile. Scenario titles use (`1.125rem`, line-height `1.35`). Navigation and disclosure use (`.9rem`); status and full-view links use (`.875rem`), with mobile status (`.8rem`). Generated diagram labels retain their own bundled JetBrains Mono and fallbacks.

## Layout

Header and main share a centered container (`min(100% - 48px, 1440px)`). Header top padding is (`24px`). Navigation wraps with gaps (`4px 8px`) above a thin divider. Summary copy is limited to (`75ch`); the full-view link sits alongside it with a (`24px`) gap.

At the implemented breakpoint (`max-width: 640px`), side gutters become (`12px`), header top padding becomes (`16px`), navigation gaps become (`3px`), and the summary/link stack with an (`8px`) gap. The iframe remains full width and uses height (`max(720px, calc(100svh - 240px))`). Wide embedded diagrams may require zoom or full-view; the wrapper does not reflow their nodes.

## Elevation & Depth

Wrapper chrome is flat: no added shadows. Spacing, the navigation divider and active-route fill establish hierarchy. Diagram canvas and toolbar depth remain defined inside generated artifacts.

## Shapes

Navigation links have gently rounded corners (`6px`). The iframe has no border. Diagram corners, lane geometry and node shapes remain under incumbent control.

## Components

- **Navigation:** seven ordinary hash links covering architecture, the internal harness sequence (`#harness`) and five scenarios, with muted default text, panel/text hover treatment, and emerald filled selection at weight (`650`) using `aria-current="page"`. Desktop padding is (`9px 12px`), mobile (`9px 10px`).
- **Summary and disclosure:** a short visible scenario summary and native `details`/`summary` for optional guarantee text. Route changes close the disclosure. Expanded copy remains limited to (`75ch`).
- **Full-view link:** underlined emerald text opening the selected generated artifact in a new tab.
- **Focus:** links and disclosure summaries have a visible accent outline (`2px`) with offset (`4px`). Focused keyboard checks for `#harness` are recorded in `.impeccable/review/harness-20261105/checks.json`; they are not a complete accessibility audit.
- **Viewer/loading:** generated HTML stays inside a titled iframe; status text and `aria-busy` describe loading, with slow-load/failure guidance pointing to full-view. Wrapper theme follows the loaded artifact after initial saved-theme resolution.

## Do's and Don'ts

- **Do** preserve incumbent generated artifacts as the diagram visual authority.
- **Do** keep wrapper additions consistent with its existing system typography, flat chrome, emerald route state and wrapping navigation.
- **Don't** generalize this viewer-local record into harness-wide branding or a product UI specification.
- **Don't** treat wrapper behavior checks as proof of dark-theme appearance, complete accessibility coverage, runtime implementation or complete native-diagram visual coverage.

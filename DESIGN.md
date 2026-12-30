# Grabby Studio — Design system

**Audience:** designers, frontend developers and coding agents gathering reference context. **Job:** turn a public website and a brief into portable artifacts in a single temporary session.

## Design language
The signature is a luminous, slowly moving aurora concentrated in the upper viewport. It is atmospheric only; the composer is the main control. As soon as a user submits a prompt, the aurora recedes and pauses. Results use a neutral workbench with high-contrast text, quiet borders and restrained elevation. Do not copy the references' exact layout, characters, brand or UI.

Center the multiline composer on the welcome screen with visible modes and examples. After a valid submission, anchor a single-line composer at the bottom with modes behind the left-hand plus button. A confirmed new session restores the welcome screen. No account, history, projects sidebar, upsell, decorative metrics, or filler. Responsive order: conversation, then artifact workbench. The same mode switch and composer stay available during work.

## Runtime tokens
Canonical source is apps/web/styles/base/_tokens.scss, consumed by styles/components/_studio.scss through main.scss. This document mirrors the runtime contract.

- Dark is the default with a #101116 canvas and #1b1c23 panels. Light uses an off-white #f5f3ee canvas with #fcfbf7 panels. Both use a subtle highlight over matte surfaces.
- Appearance offers violet, blue, teal, amber and rose. Native radio groups update the theme and accent for this visit. Refresh restores dark and violet.
- Captures can include a 48px PNG favicon. The source header falls back to a globe. The Design tab groups CSS values in keyboard-accessible disclosures. Color labels show approximate sRGB hex values and copy the original CSS.
- Landing sky #070c20 and supporting text #dbe4ff. The aurora cycles through the rainbow stops in --spectrum. The header and favicon share the original Grabby eagle logo.
- Aptos/Segoe UI/system sans body; Cascadia Code/ui-monospace data.
- 22px primary surface radius; 12–14px controls. Visible focus; thin operable scrollbars.
- Hugeicons through the existing Iconify web component loader. Use semantic buttons, accessible text labels and keyboard interaction. Do not introduce a second icon family.
- The landing canvas draws folds of light without per-frame DOM changes. Reduced motion keeps a still frame. Active sessions and hidden tabs pause rendering.

## Components
Studio shell, Composer, Mode selector, Message, Workbench, Tab list, Token group, Screenshot inspector, Session reset dialog. The first implementation uses semantic HTML and TypeScript, not a frontend framework. Keep styling in Sass modules and runtime tokens.

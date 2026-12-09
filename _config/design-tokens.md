# Design Tokens (`_config/design-tokens.md`)

Agrasandhani Master Design System (2026-12-08): premium, paper-inspired,
strictly monochromatic interface. **The application is black and white.
The creativity belongs to the user.** Colours are permitted only in
user-generated content (paper choice, handwriting/ink presets, highlights,
annotations, imports) and essential semantic feedback — never colour alone.

## Brand

- Wordmark: lowercase serif `agrasandhani.` in Libre Baskerville
  (official name remains "Agrasandhani").
- Tagline: "Paper, without limits." Secondary: "Your paper. Your rules."
- App icon: lowercase serif `a.` — black on warm ivory by default,
  white on black for dark appearance, monochrome glyph for tinted.

## Colour Tokens (light)

| Token | HEX |
|---|---|
| Pure Black | `#000000` |
| Soft Black (`--accent`, primary buttons/text) | `#171717` |
| Charcoal | `#333333` |
| Dark Graphite | `#525252` |
| Graphite (`--text-muted` supporting) | `#737373` |
| Ash | `#a3a3a3` |
| Silver (borders) | `#d4d4d4` |
| Light Grey (selection/hover) | `#e5e5e5` |
| Mist (secondary surfaces) | `#f0f0f0` |
| Cloud (sidebar) | `#f5f5f5` |
| Off White (app background) | `#fafafa` |
| Pure White (toolbars/surfaces) | `#ffffff` |
| Desk surface | `#eaeaea` |

## Dark Mode (strictly monochromatic)

- Background `#171717`, Sidebar `#1c1c1c`, Toolbar `#202020`,
  Surface `#242424`, Desk `#101010`, Primary text `#f5f5f5`,
  Secondary text `#a3a3a3`, Borders `#333333`, Selection `#333333`.
- App appearance and paper appearance are independent; imported
  documents are never auto-inverted.

## Paper

- Default paper `#f8f5e9` (Warm Ivory), default ink `#171717`,
  texture intensity default 3.5% (0–100% slider, procedural grain).
- Presets: Pure White `#ffffff`, Warm Ivory `#f8f5e9`, Classic Cream
  `#f5ebd7`, Parchment `#e8d9b8`, Recycled `#ded9ce`, Soft Grey `#ececec`,
  Powder Blue `#e5edf5`, Soft Sage `#e5ebdf`, Blush Pink `#f5e5e5`,
  Lavender `#ece6f4`, Legal Yellow `#fff5c5`, Midnight Black `#202020`,
  plus unrestricted custom colour. Paper/ink/font/ruling/texture are
  per-note settings (`paperColor`, `documentFont`, `paperRuling`,
  `textureIntensity`) and never alter existing strokes/annotations.
- Ruling (programmatic): blank / ruled / dotted / grid.
- Paper shadow: `0 1px 3px rgb(0 0 0 / 8%), 0 6px 20px rgb(0 0 0 / 4%)`.

## Typography

- Brand: Libre Baskerville. Interface: Inter. Document default:
  Source Serif 4 (17px / 400 / 1.8 line-height / 12px paragraph spacing).
- Document font choices per note: Source Serif 4, EB Garamond, Lora,
  Libre Baskerville, Times New Roman, Inter, Manrope, Courier Prime,
  Caveat, JetBrains Mono (+ Noto fallbacks for international text).
- UI sizes: heading 28–32px, section 20–24px, body 14–15px,
  toolbar labels 12–13px, captions 11–12px.

## Geometry & Motion

- Spacing multiples of 4px. Radii: small 4px, button 6px, panel 8px,
  dialog 12px, paper 0px. Toolbar height ~44px, icons 20px / 1.5px stroke.
- Transitions: fast 120ms, standard 200ms, slow 300ms.
  `prefers-reduced-motion` disables them. WCAG 2.2 AA target.

## Responsive Breakpoints

- `<= 600px`, `<= 640px`, `<= 767px`: Mobile single-tab mode (`Document` / `Workspace` / `Notes`).
- `>= 768px` (iPad & Android Tablet portrait/landscape): Split workspace layout with PDF Reader on left and tabbed Workspace/Notes pane on right.
- `<= 1024px`: Compact toolbar adjustments for 10–11" tablets in portrait.

## User-Content Colour (not interface chrome)

- Semantic highlight colors: `yellow`, `blue`, `green`, `pink`
- Ink presets: soft black `#171717` (default), blue `#2563eb`,
  sepia `#8a5a2b`, graphite `#737373`, white `#ffffff` (+ custom picker
  in the full ink system)
- Ink stroke widths: `[2, 3, 5, 8]`
- Workspace connections: monochrome pencil greys by label
  (supports `#171717`, contradicts `#525252`, related `#737373`)

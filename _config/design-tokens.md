# Design Tokens (`_config/design-tokens.md`)

Extracted verbatim from `assets/public/assets/index-D6lNpMp5.css` inside `app-debug.apk`.

## Light Theme (`:root`)

- `--bg`: `#faf9f6`
- `--surface`: `#ffffff`
- `--surface-subtle`: `#f3f4f6`
- `--border`: `#e5e7eb`
- `--border-strong`: `#d1d5db`
- `--text`: `#000000`
- `--text-secondary`: `#000000`
- `--text-muted`: `#111827`
- `--accent`: `#2563eb`
- `--accent-hover`: `#1d4ed8`
- `--accent-soft`: `#eff6ff`
- `--accent-border`: `#bfdbfe`
- `--danger`: `#dc2626`
- `--danger-soft`: `#fef2f2`
- `--radius-sm`: `6px`
- `--radius-md`: `10px`
- `--radius-lg`: `14px`
- `--shadow-sm`: `0 1px 2px rgba(17, 24, 39, .05)`
- `--shadow-md`: `0 8px 24px rgba(17, 24, 39, .08)`
- `--font-sans`: `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`

## Dark Theme (`[data-theme=dark]`)

- `--bg`: `#0f172a`
- `--surface`: `#1e293b`
- `--surface-subtle`: `#334155`
- `--border`: `#334155`
- `--border-strong`: `#475569`
- `--text`: `#f8fafc`
- `--text-secondary`: `#cbd5e1`
- `--text-muted`: `#94a3b8`
- `--accent`: `#3b82f6`
- `--accent-hover`: `#60a5fa`
- `--accent-soft`: `rgba(59, 130, 246, .16)`
- `--accent-border`: `rgba(59, 130, 246, .38)`
- `--danger`: `#f87171`
- `--danger-soft`: `rgba(248, 113, 113, .15)`

## Responsive Breakpoints

- `<= 600px`, `<= 640px`, `<= 767px`: Mobile single-tab mode (`Document` / `Workspace` / `Notes`).
- `>= 768px` (iPad & Android Tablet portrait/landscape): Split workspace layout with PDF Reader on left and tabbed Workspace/Notes pane on right.
- `<= 1024px`: Compact toolbar adjustments for 10–11" tablets in portrait.

## Highlight & Ink Palette

- Semantic highlight colors: `yellow`, `blue`, `green`, `pink`
- Ink pen palette: `#eab308`, `#2563eb`, `#16a34a`, `#dc2626`, `#111827`
- Ink stroke widths: `[2, 3, 5, 8]`

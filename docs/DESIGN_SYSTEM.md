# Design system

Preserve the current OTOMEDIA shell, English UI labels and visual hierarchy. `src/app/globals.css` is the theme and responsive source of truth.

| Token | Light | Dark |
| --- | --- | --- |
| Primary `--brand` | #5A56DA | #5A56DA |
| Accent text `--brand-text` | #4D47C9 | #C7C2FF |
| Accent surface `--wash` | #EEEDFF | #302957 |
| Page `--bg` | #F8F9FC | #141521 |
| Card `--card` | #FFFFFF | #1C1E2E |
| Text `--text` | #202137 | #F2F1FA |
| Muted `--muted` | #62667C | #B5B8CD |
| Border `--line` | #E7E8F0 | #33364B |
| Hover `--hover` | #F3F4F9 | #27293C |

Use the existing chart purple #615BDF and teal #23AB9F as secondary data accents. Preserve semantic labels when using blue, green, amber or red metric icon tones.

- Geist Sans with Arial fallback. Body 1rem. Page titles clamp from 1.8rem to 2.25rem at weight 700. Panel titles use 1.04rem and weight 650. Supporting text generally uses .78–.875rem.
- Keep existing 4–8px control internals, 8px filter gaps, 12px desktop KPI gaps, 14px widget gaps, 17px panel padding and 14–32px responsive page gutters. Use these values as the starting spacing scale.
- Cards use 12px radius, controls 7–8px, brand mark 10px and avatars circular. Light cards use `0 1px 2px #23234b07, 0 3px 10px #23234b04`. Dark cards rely on borders. Select overlays use a deeper shadow.
- The fixed desktop sidebar is 244px wide, or 68px in compact mode. Current links use `aria-current`. The sticky header contains the sidebar toggle, section and route breadcrumb text, Mock data badge and theme button.
- Neutral buttons use the shared 38px minimum height style and visible hover and focus states. Future primary actions use brand fill with contrast-checked text. Cards reuse `Panel` for title, optional description and action. Use `FilterSelect` and labeled native inputs for existing patterns. Future forms associate help and errors with inputs and preserve values after validation.
- Existing chart data tables appear under expandable summaries. Future data tables use sortable semantic headers, clear filter and pagination controls, a labeled scroll region when needed, and a caption or other accessible name.
- Recharts uses responsive containers, axis and tooltip theme colors, and textual legends or data tables. Preserve keyboard-readable values and use labels in addition to color.
- Future Kanban cards show a title, owner, due date and priority inside labeled status columns. Include keyboard or menu-based moves and announce the result. Future dialogs and drawers share the card surface and use managed focus, Escape dismissal, accessible titles and return focus.
- `Empty` renders a local no-results state. A route loading skeleton and retryable segment error already exist. Future asynchronous panels should keep layout stable, expose busy state and handle local errors and permission failures.
- KPI columns change from five to four at 1150px, three at 960px and two at 550px. Primary widgets stack at 960px and all widgets stack at 550px. At 790px the sidebar becomes an off-canvas drawer with a scrim. Check narrow widths and horizontal overflow when adding dense UI.
- Theme starts from the saved preference or OS preference after hydration and uses `data-theme` on the document root. Only theme and sidebar display preferences use browser storage.
- Target WCAG 2.2 AA. Preserve skip navigation, logical heading structure, visible focus and accessible icon labels. Verify contrast, touch targets, keyboard order and reduced motion. Follow up on mobile drawer focus containment and return focus.

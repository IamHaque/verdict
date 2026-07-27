# Verdict Design System

## Product identity

"Verdict" suggests a lighthearted courtroom/judgment framing — casting a vote is rendering a verdict. The visual language leans into ink, paper, and a wax-seal gold accent rather than a generic SaaS indigo.

---

## Color palette

| Token          | Value     | Use                                                              |
| -------------- | --------- | ---------------------------------------------------------------- |
| `--ink`        | `#1C2536` | Primary text, dark surfaces, header background                   |
| `--paper`      | `#FAF7F0` | Page background (warm off-white, not cold gray)                  |
| `--card`       | `#FFFFFF` | Card surfaces                                                    |
| `--gold`       | `#C89B3C` | Primary accent — selected states, primary buttons, progress fill |
| `--gold-hover` | `#B5872E` | Hover/active state of the above                                  |
| `--gold-light` | `#F5EAD1` | Light accent background (selected option fill, badges)           |
| `--muted`      | `#6B7280` | Secondary text                                                   |
| `--border`     | `#E5E0D5` | Borders, dividers (warm-toned, not cool gray)                    |
| `--success`    | `#2F7A4F` | Completion/confirmation states                                   |

---

## Typography

- **Display / heading font:** Fraunces (Google Fonts, variable serif). Fallback: `Georgia, 'Times New Roman', serif`.
- **Body / UI font:** Inter (Google Fonts). Fallback: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`.
- Loaded via a single Google Fonts `<link>` — no build step required.

---

## Motion

- Standard interaction transitions: `150–200ms ease-out`.
- Screen-level transitions (question-to-question): `250–300ms`.
- Selection feedback ("stamp" animation): `~250ms` with `cubic-bezier(0.34, 1.56, 0.64, 1)` — overshoot easing evoking a stamp landing.

---

## Iconography

A small set of hand-drawn inline SVGs (not an external icon library):

- **Gavel** — wordmark mark, used in page headers.
- **Stamp / checkmark** — selection feedback and completion confirmation.
- **Empty-state line icons** — simple illustrations for empty boards, empty lists, no results (3–4 icons).

See [Epic M7](./verdict-spec.md#M7-iconography--wordmark) for implementation details.

---

## Corner-radius scale

| Token         | Value | Use                                                   |
| ------------- | ----- | ----------------------------------------------------- |
| `--radius-xs` | 4px   | Progress bars, skeletons, result chart bars            |
| `--radius-sm` | 8px   | Buttons, inputs, tabs, option buttons, toasts          |
| `--radius-md` | 12px  | Cards, panels, admin header (aliased as `--radius`)    |
| `--radius-lg` | 16px  | (reserved for larger modal/surface containers)         |

---

## Z-index scale

| Token                 | Value | Elements                                              |
| --------------------- | ----- | ----------------------------------------------------- |
| `--z-sticky`          | 10    | Sticky progress bar, fixed nav row                    |
| `--z-toast`           | 100   | Toasts (answer-retry, copied-toast)                   |
| `--z-toast-container` | 1000  | Toast container (voter site)                          |

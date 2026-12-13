# TutorDesk visual identity

## Direction

**The tutor’s desk.** A quiet, well-kept workspace: warm paper, dark ink, muted green, and a coral accent used sparingly for urgency. It should feel like a thoughtful small-business tool, not a school LMS, a generic SaaS dashboard, or a gaming interface.

## Palette

- Paper: `#f6f1e7`
- Deep paper: `#ece3d3`
- Surface: `#fffdf8`
- Ink: `#152b3a`
- Ink soft: `#334a58`
- Muted: `#6b7774`
- Line: `#d9cfbf`
- Green: `#2f5d50`
- Green deep: `#203f37`
- Green soft: `#dce8df`
- Coral: `#c8553d`
- Coral soft: `#f4ded7`
- Gold: `#b8873f`
- Danger: `#9d3328`

Coral is for attention and brand punctuation, not decoration. Gold is for advisory notices. Never use color alone to carry status.

## Typography

- Display: Newsreader, Iowan Old Style, Palatino, Georgia serif.
- Body: Inter, Avenir Next, Segoe UI, system sans.
- Mono: SFMono-Regular, Cascadia Code, Liberation Mono.

Self-host fonts before launch. Do not add a third-party font request to the parent portal.

## Layout

- 8-point spacing scale.
- Maximum content width 76rem.
- Generous whitespace. Borders are warm and quiet, not blue-gray.
- Cards are paper surfaces with a faint diagonal highlight, not glassmorphism.
- The owner app may be denser than the parent portal, but both share the same tokens.

## Motion

- 160 ms ease for most interaction transitions.
- No looping decorative motion.
- Respect `prefers-reduced-motion`.
- Loading skeletons may shimmer; everything else should settle quickly.

## Components

- Buttons: rectangular with a small radius, strong label weight, visible focus ring.
- Forms: labels always visible; errors adjacent and linked with `aria-describedby`.
- Status: pair color with text and an icon or shape.
- Tables and lists: quiet separators, no zebra stripes.
- Empty states: one sentence of context and one clear action.

## Accessibility

- WCAG 2.2 AA target.
- Keyboard-first forms and navigation.
- Visible focus on every interactive element.
- No color-only status.
- Minimum 44 px touch targets on parent-facing mobile views.
- Test at 390 px and 200% zoom.

## Copy

Warm, direct, and specific. Prefer “Next lesson” over “Upcoming session entity.” Avoid exclamation points. Do not narrate the software’s construction to end users.

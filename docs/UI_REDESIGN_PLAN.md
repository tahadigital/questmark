# Questmark UI Redesign — v5 "Odak" (Focus) Plan

Owner of this plan: swarm coordinator. Every swarm member reads this file before editing.
App = React 18 + Vite PWA in `web/` (also wrapped by Android WebView + macOS). UI language: **Turkish**.

## The 7 user requirements (source of truth)

1. **Animation everywhere**: app launch (splash), page transitions, add-question (capture) flow, sheets, lists.
2. **Settings and Personalization are separate sections**, both reached from big access buttons inside **Hesap** (Account).
3. **Hesap (Account) screen** + an **Aktivite** screen that measures what the user has done.
4. **Minimal text**: every label/title/button = 1 word, max 2–3 words. **No description paragraphs / subtitles.**
   Put any explanation behind an **info (i) button** (`<InfoTip>`), one per activity/section.
5. **More contrast and color**. Fewer white screens. **Background color changes per page/section.**
6. **Simplify**: one primary job per page. Split crowded pages into separate pages (or a menu of big tiles → sub-page).
   Seeing many possible actions on one screen scares the user.
7. **Focus mode**: while an activity is active (review session, mini exam, capture, scan, game, quiz, stopwatch),
   hide everything around it (nav rail, bottom nav, top bar, side panels). Only the activity + a close (X) button.

## Global rules for every author

- Only edit files you own (see ownership table). Need a change in someone else's file? Post `@owner` on the board.
- **Do not** `git commit`, `git stash`, `git checkout`, `git reset`, or reformat files you don't own. `qa` commits at the end.
- **Keep every existing `data-testid` and `data-tour` attribute** (move it onto the new equivalent element if markup changes).
- Turkish labels, 1–3 words. Delete subtitles/descriptions; move useful explanations into `<InfoTip text="…"/>`.
- Use the section color variables (below) instead of hard-coded white/`var(--surface)` page backgrounds.
- Respect motion settings: use the motion utility classes/vars; never animate when `[data-motion="off"]`.
- Dev server: run `pnpm exec vite --port <your port> --strictPort` from `web/` (ports below). Only `qa` runs Playwright.
- Check your work with `cd web && pnpm exec tsc --noEmit` (errors in files you don't own are not yours — tell the owner).
- pnpm binary: `web/node_modules/.bin` or `../scripts/bin/pnpm`.

| Member | Port |
|---|---|
| foundation | 5181 |
| account | 5182 |
| study | 5183 |
| library | 5184 |
| extras | 5185 |
| ux | 5186 |

## Ownership

| Member | Owns |
|---|---|
| foundation | `web/src/styles/**`, `web/src/ui/**`, `web/src/app/**`, `web/src/core/settings.ts`, `web/src/core/types.ts` (Settings type only), `web/index.html`, `web/public/theme-init.js`, new `web/src/features/hub/**` |
| account | new `web/src/features/account/**`, `web/src/features/settings/**`, `web/src/ai/ui/**`, `web/src/archive/ui/**` |
| study | `web/src/features/review/**`, `web/src/features/capture/**`, `web/src/features/scanner/**` |
| library | `web/src/features/vault/**`, `web/src/features/books/**`, `web/src/features/curriculum/**` |
| extras | `web/src/features/planner/**`, `web/src/features/play/**`, `web/src/features/tools/**`, `web/src/features/community/**`, `web/src/features/streak/**`, `web/src/features/tour/**` |
| qa | `web/tests/**` (unit + e2e), final build + git commit |
| ux | read-only reviewer: screenshots, requirement audit, reports defects to owners |

## Contracts (foundation implements; everyone codes against these NOW)

### UI components — exported from `web/src/ui/index.ts`

```tsx
// (i) button; tap/click opens a small popover (desktop) / bottom sheet (mobile) with the text.
export function InfoTip(props: { text: string; title?: string; size?: number; className?: string }): JSX.Element;

// Standard minimal page header: 1–3 word title, optional info, optional back, optional right-side actions.
export function PageHeader(props: {
  title: string;
  info?: string;            // renders <InfoTip text={info}/> next to the title
  back?: boolean | string;  // true = goBack(), string = navigate(href)
  actions?: React.ReactNode;
}): JSX.Element;

// Big colorful navigation tile used for "menu" pages (Hub, Hesap, Ayarlar…). Label 1–3 words.
export function NavTile(props: {
  icon: IconName; label: string; href?: string; onClick?: () => void;
  tone?: 'teal' | 'indigo' | 'amber' | 'violet' | 'rose' | 'sky' | 'lime' | 'slate';
  badge?: string | number; info?: string; 'data-testid'?: string; 'data-tour'?: string;
}): JSX.Element;
// Wrapper grid for NavTiles:
export function TileGrid(props: { children: React.ReactNode; columns?: 2 | 3 }): JSX.Element;

// Close button for focus-mode screens (top-left X). Default: goBack('#/review').
export function FocusExit(props: { to?: string; label?: string; onExit?: () => void }): JSX.Element;
```

### Motion utilities — `web/src/styles/motion.css` (foundation)

- `.qm-stagger` — direct children fade/slide up one after another (use on lists, tile grids, card stacks).
- `.qm-fade-in`, `.qm-pop-in`, `.qm-slide-up` — one-shot enter animations.
- `.qm-press` — tactile scale-down on :active (buttons/tiles).
- CSS var `--motion` = `1` (full) / `0.5` (reduced) / `0` (off). Multiply durations by it:
  `animation-duration: calc(var(--dur-3) * var(--motion));`
- `<html data-motion="full|reduced|off">` is set by foundation from settings + `prefers-reduced-motion`.
- Page transitions happen automatically in the shell (route key change) — features do nothing.

### Section colors — set by Shell as `data-section` on `.qm-shell` (and `<html>`)

| Section | Routes | Hue |
|---|---|---|
| `review` | `/`, `/review`, `/review/*` | teal / emerald |
| `vault` | `/vault*` | indigo |
| `add` | `/capture`, `/scan*`, `/scanner*` | amber / orange |
| `tools` | `/hub`, `/curriculum`, `/planner`, `/play`, `/tools`, `/community`, `/books*` | violet |
| `account` | `/account`, `/account/activity` | rose / coral |
| `personalize` | `/account/personalize` | sky |
| `settings` | `/account/settings*`, `/settings` | slate-blue |

Variables available everywhere (light & dark values differ, never pure white page backgrounds):
`--section-bg` (page background, tinted), `--section-surface` (card background, slightly lighter/darker than bg),
`--section-accent` (strong saturated color), `--section-accent-ink` (text on accent), `--section-soft` (chip/fill tint),
`--section-ink` (high-contrast text on section bg). Global text contrast is also raised in tokens.

### Settings additions — `web/src/core/types.ts` + `web/src/core/settings.ts` (foundation)

```ts
profile: { name: string; avatar: string /* emoji or 1–2 letters */; };          // default { name: 'Öğrenci', avatar: '🎯' }
personalization: {
  accent: 'teal' | 'indigo' | 'amber' | 'violet' | 'rose';                      // default 'teal'
  motion: 'full' | 'reduced' | 'off';                                           // default 'full'
  colorfulBackgrounds: boolean;                                                 // default true (section tints)
  textSize: 'm' | 'l';                                                          // default 'm'
};
```
Foundation applies them in `app/theme.ts` (`data-accent`, `data-motion`, `data-colorful`, `data-text-size` on `<html>`).
Existing `reduceMotion` stays for backwards compat; `personalization.motion` wins.

### Navigation & routes (foundation wires; feature owners build the screens)

Bottom nav (mobile) and rail (desktop) become exactly: **Tekrar · Kasa · [+] · Araçlar · Hesap**.
The desktop rail tool list, the mobile top bar quick pills and the cohort chip are removed. Keyboard chords stay.

| Route | Component | Owner |
|---|---|---|
| `/hub` | `HubScreen` (`features/hub`) — big tiles: Konular, Program, Deneme, Kurallar, Harita, Oyunlar, Araçlar, Topluluk, Kitaplar | foundation |
| `/account` | `AccountScreen` | account |
| `/account/activity` | `ActivityScreen` | account |
| `/account/personalize` | `PersonalizeScreen` | account |
| `/account/settings` | `SettingsHome` (menu of tiles) | account |
| `/account/settings/:section` (`general`, `study`, `ai`, `backup`, `about`) | `SettingsSection` `{ section }` | account |
| `/settings` | redirect → `/account/settings` | foundation |

`account` must export from `web/src/features/account/index.ts`:
`AccountScreen, ActivityScreen, PersonalizeScreen, SettingsHome, SettingsSection` (create placeholders first so foundation's wiring type-checks).

The [+] sheet shows only 3 big choices: **Fotoğraf** (`#/capture`), **Tara** (`#/scan`), **PDF** (`#/scan?mode=pdf`). No descriptions, no tool grid.

### Focus mode

`isFocusRoute(path)` (in `app/routes.tsx`) → shell renders **no** rail/bottom nav/top bar:
`/review/session`, `/review/exam`, `/capture`, `/scan`, `/scanner`, `/scan/:id`, `/scanner/:id`, `/books/new`.
Screens on these routes must render `<FocusExit/>` (owners: study, library).
In-page activities on non-focus routes (a running game in `/play`, a quiz modal in `/curriculum`, the stopwatch
running in `/planner`) go full-screen themselves: render the activity in a fixed full-viewport layer
(`.qm-focus-layer`, provided by foundation in ui.css: fixed inset 0, z-index above nav, section bg, safe-area padding)
with a `<FocusExit onExit={…}/>`.

## Per-area expectations

- **study**: Review home = one big "Başla" action + at most 2 secondary tiles (Deste, Deneme) — everything else moves
  to sub-pages/sheets. Review session, mini exam, capture, scanner = focus mode, step-by-step (one step per screen),
  animated card swipes, capture shutter/crop/save animations, success animation on save.
- **library**: Vault = single list/grid with one filter button; Analitik and Denemeler become separate pages
  (tabs → tiles or segmented sub-routes); question detail sections collapsed; books wizard = one step per screen.
- **extras**: each tool page does one thing; tab-heavy pages become a tile menu + sub-views; games/stopwatch/quiz
  full-screen focus; update the App Tour for the new nav (targets: `data-tour` = review, vault, capture, hub, account).
- **account**: Hesap = avatar + name, 3–4 stat chips, big tiles: Aktivite, Kişiselleştir, Ayarlar, Rozetler, Yedek.
  Aktivite = measured activity from the local DB (questions added, reviews done, accuracy, study minutes, streak,
  per-day heatmap/bar chart, per-subject breakdown) with period switch (Hafta / Ay / Tümü) and InfoTips.
  Kişiselleştir = theme, accent color, motion level, colorful backgrounds, text size, profile name/avatar.
  Ayarlar = tile menu → one sub-page per group (Genel, Çalışma, Yapay Zeka, Yedek, Hakkında). Onboarding modal: minimal text.

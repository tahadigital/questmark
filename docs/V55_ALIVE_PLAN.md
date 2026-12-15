# Questmark v5.5 "Canlı" (Duolingo / Brilliant Feel) Plan

Goal: Turn the clean v5 Odak UI into a lively, tactile, rewarding app inspired by **Duolingo / Brilliant** while keeping minimal Turkish labels (1–3 words), section colors, InfoTips, and focus mode intact.

## 5 Core Pillars

1. **Tactile 3D Depth (Duolingo / Brilliant language)**
   - Buttons, primary CTAs, `NavTile`s, and interactive option cards get chunky physical depth (`border: 2px solid ...`, `box-shadow: 0 4px 0 <shade>`) and press down physically on `:active` (`transform: translateY(3px)`, `box-shadow: 0 1px 0 <shade>`).
   - Active bottom nav item bounces with a spring keyframe; modals/sheets/pages use snappy spring curves.
2. **Zero-latency Web Audio Sound + Haptics Engine (`web/src/core/sound.ts`)**
   - Pure synthesized Web Audio API (no external MP3s, safe in jsdom/SSR/headless, respects `settings.personalization.soundEffects`, default `true`, and `settings.haptics`).
   - API:
     ```ts
     export type SoundKind = 'tap' | 'correct' | 'wrong' | 'combo' | 'quest' | 'celebrate' | 'shutter' | 'pop';
     export function playSound(kind: SoundKind, opts?: { combo?: number }): void;
     export function triggerHaptic(pattern?: 'light' | 'medium' | 'success' | 'error'): void;
     ```
   - `correct` / `combo` shifts pitch smoothly upward as `combo` increases (1..8)!
3. **Daily Quests & XP Engine (`web/src/core/quests.ts`)**
   - Tracks daily XP + total XP + level (`Seviye N`) + 3 daily quests stored in Dexie `db.kv` (keyed by today's YYYY-MM-DD, plus reactive hook `useDailyQuests()`).
   - Pure computation + persistence helpers so unit tests are fast and deterministic:
     - Quest 1: `5 Tekrar` (target 5 reviews today, reward +30 XP)
     - Quest 2: `1 Soru Ekle` (target 1 question captured today, reward +25 XP)
     - Quest 3: `1 Oyun` (target 1 play arcade round completed today, reward +20 XP)
   - Helpers:
     ```ts
     export interface DailyQuest {
       id: 'reviews' | 'capture' | 'play';
       label: string;        // 2 words max
       icon: IconName;
       progress: number;
       target: number;
       xpReward: number;
       claimed: boolean;
     }
     export interface XpSummary {
       todayXp: number;
       totalXp: number;
       level: number;
       levelProgress: number; // 0..1 within current level
       nextLevelXp: number;
     }
     export function recordXpEvent(kind: 'review_correct' | 'review_done' | 'capture' | 'play_round' | 'quest_claim', amount?: number): Promise<{ xpGained: number; totalXp: number; todayXp: number; level: number; leveledUp: boolean }>;
     export function claimDailyQuest(id: DailyQuest['id']): Promise<{ xpGained: number }>;
     export function useDailyQuests(): { quests: DailyQuest[]; xp: XpSummary; claim: (id: DailyQuest['id']) => Promise<number>; refresh: () => void };
     ```
   - Automatically derives today's `reviews` & `capture` progress from `db.reviews` and `db.questions` (plus `db.kv` counter for `play` rounds & claimed flags), so it's always real and accurate!
4. **Reward Visuals + Living Mascot (`web/src/ui/`)**
   - `QuestMascot`: `<QuestMascot mood="happy" | "cheer" | "fire" | "think" | "sleep" size={48 | 64 | 88} />` — lively animated SVG Questmark spark/owl-gem mascot with blinking eyes, gentle bobbing, animated flame/sparkles in `fire`/`cheer` moods (respects `[data-motion="off"]`).
   - `ConfettiBurst`: `<ConfettiBurst active={boolean} count?: number />` — lightweight CSS/SVG confetti & star particles burst (respects `[data-motion="off"]`).
   - `XpPop`: `<XpPop amount={number} combo?: number triggerKey={string | number} />` — floating `+10 XP` / `3x Kombo!` pill that pops upward and fades cleanly.
   - Export all three from `web/src/ui/index.ts`.
5. **Alive Home & Active Loops**
   - **Review Home (`study`)**: No dead empty lower half!
     - Top bar: Living flame streak pill (animated flame) + XP badge (`⚡ 120 XP`) + daily goal ring.
     - Hero: Chunky 3D **"Bugünkü Görev — Başla"** card with `QuestMascot`, live card counter & animated progress bar.
     - Right below: **Günlük Görevler** compact card with 3 quest rows (`5 Tekrar`, `1 Soru Ekle`, `1 Oyun`) — animated progress bars, glowing `Al +30 XP` 3D button when ready (plays `quest` sound + confetti + XP pop!), checkmark when claimed.
     - Below: Chunky 3D `Desteler` and `Deneme` tiles.
   - **Review Session & Mini Exam (`study`)**:
     - Consecutive correct answers build `combo` (2x, 3x, 4x…), trigger `playSound('correct', { combo })`, `<XpPop>`, and a glowing combo badge. Wrong answer plays `playSound('wrong')` and resets combo.
     - `recordXpEvent('review_correct')` on right answer, `recordXpEvent('capture')` on question save (+ `playSound('shutter')` / `playSound('celebrate')` + `<ConfettiBurst>`).
     - `SessionSummary` shows `<QuestMascot mood="cheer" />`, `<ConfettiBurst active />`, total `+XP` earned, and plays `playSound('celebrate')`.
   - **Play Arcade (`extras`)**:
     - Wire `playSound`, `triggerHaptic`, `<XpPop>`, `<ConfettiBurst>`, `<QuestMascot>`, and `recordXpEvent('play_round')` into all 4 games + `BadgeUpgradeModal` + stopwatch completion.
   - **Account & Personalize (`account`)**:
     - Add `Ses Efektleri` toggle (+ preview sound tap) in `PersonalizeScreen` (`settings.personalization.soundEffects`).
     - Show `QuestMascot` + `Seviye N` / `XP` stat pill in `AccountScreen` and `ActivityScreen`.

## Ownership (same strict boundaries)

- `foundation`: `web/src/styles/**`, `web/src/ui/**`, `web/src/app/**`, `web/src/core/settings.ts`, `web/src/core/types.ts`, new `web/src/core/sound.ts`, new `web/src/core/quests.ts`, `web/src/features/hub/**`.
- `study`: `web/src/features/review/**`, `web/src/features/capture/**`, `web/src/features/scanner/**`.
- `extras`: `web/src/features/play/**`, `web/src/features/planner/**`, `web/src/features/streak/**`, `web/src/features/tools/**`.
- `account`: `web/src/features/account/**`.
- `ux`: read-only visual audit & screenshots (port 5186).
- `qa`: `web/tests/**`, unit tests for `sound.ts` & `quests.ts`, e2e suite, final build & commit (port 4174).

## Rules

- Keep all existing `data-testid` and `data-tour` attributes.
- Keep labels 1–3 Turkish words, no description paragraphs (use `<InfoTip>`).
- Respect `[data-motion="off"]` and `settings.personalization.soundEffects`.
- No git commit/stash/checkout/reset by authors; `qa` commits when coordinator says `@qa commit`.

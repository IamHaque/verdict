# Task Tracker — Verdict

This file is the single source of truth for build progress. It works alongside `verdict-spec.md` (the full specification — story descriptions and Given/When/Then acceptance criteria live there; this file only tracks status).

## How to use this file (for the AI agent)

- Before starting any work in a session, read this file first to see what's already done and what's next.
- The moment you start a story, change its status to `In Progress` before writing any code for it.
- The moment a story's acceptance criteria all pass, change its status to `Done`, fill in the Notes column with anything worth flagging (deviations from the spec, assumptions made, follow-ups needed), **and commit** — see Section 11 of `verdict-spec.md` for the required commit message format. The tracker update should be included in (or immediately follow) the same commit that finishes the story.
- If a story turns out to be blocked (e.g. a dependency isn't actually done, or something in the spec is ambiguous in a way that blocks progress), mark it `Blocked` and write why in Notes — then either resolve it yourself with the simplest reasonable assumption (logging it in `DECISIONS.md`) or, only if truly stuck, surface it to the product owner.
- Work in the dependency order already encoded in the "Depends on" column — don't start a story whose dependencies aren't `Done`.
- Work autonomously: don't pause for confirmation on ambiguous details — make the simplest reasonable call, log it in `DECISIONS.md`, and keep going. Only stop and ask if a story is genuinely impossible to complete as written.
- Never delete rows. If scope changes, add a note rather than removing history.

**Status values:** `Not Started` · `In Progress` · `Done` · `Blocked`

---

## Epic A — Project Scaffolding

| ID  | Story                                         | Depends on | Status | Notes |
| --- | --------------------------------------------- | ---------- | ------ | ----- |
| A1  | Initialize project repository                 | None       | Done   |       |
| A2  | Install and configure core dependencies       | A1         | Done   |       |
| A3  | Basic Express server that serves static files | A2         | Done   |       |

## Epic B — Database Layer

| ID  | Story                                              | Depends on | Status | Notes |
| --- | -------------------------------------------------- | ---------- | ------ | ----- |
| B1  | Create SQLite schema                               | A2         | Done   |       |
| B2  | Seed script for initial participants and questions | B1         | Done   |       |
| B3  | Database access module                             | B1         | Done   |       |

## Epic C — Public API

| ID  | Story                        | Depends on | Status | Notes |
| --- | ---------------------------- | ---------- | ------ | ----- |
| C1  | `GET /api/questions`         | B3, A3     | Done   |       |
| C2  | `GET /api/progress/:voterId` | B3, A3     | Done   |       |
| C3  | `POST /api/answer`           | B3, A3     | Done   |       |
| C4  | `POST /api/progress`         | B3, A3     | Done   |       |

## Epic D — Frontend Core Flow

| ID  | Story                            | Depends on | Status | Notes |
| --- | -------------------------------- | ---------- | ------ | ----- |
| D0  | Welcome screen                   | A3         | Done   |       |
| D1  | Static HTML shell + CSS baseline | A3         | Done   |       |
| D2  | Fetch and render question set    | C1, D1     | Done   |       |
| D3  | Render a single question view    | D2         | Done   |       |
| D4  | Selecting an option              | D3, C3     | Done   |       |
| D5  | Back / Next navigation           | D3, C4     | Done   |       |
| D6  | Progress bar                     | D3         | Done   |       |
| D7  | Quick-jump navigation            | D2, D5     | Done   |       |
| D8  | Completion screen                | D5         | Done   |       |
| D9  | Name filter for the options grid | D3         | Done   |       |
| D10 | Keyboard shortcuts               | D4, D5     | Done   |       |

## Epic E — Visual Polish

| ID  | Story                                    | Depends on | Status | Notes                                                            |
| --- | ---------------------------------------- | ---------- | ------ | ---------------------------------------------------------------- |
| E1  | Responsive layout pass                   | D1–D8      | Done   | Built inline with D. Grid reflows 3→2→1 col, 44px+ touch targets |
| E2  | Transition animations                    | D5         | Done   | 150ms fade on question change (see question-card.fade-out)       |
| E3  | Accent color & typography pass           | D1         | Done   | #6366f1 accent, system font stack                                |
| E4  | Deterministic avatar initials on options | D3         | Done   | getInitials + getAvatarColor hash in app.js                      |
| E5  | Milestone progress toasts                | D6         | Done   | checkMilestones in app.js, toast at 50% and 90%                  |

## Epic F — Admin Capability

| ID  | Story                               | Depends on | Status | Notes                                                                 |
| --- | ----------------------------------- | ---------- | ------ | --------------------------------------------------------------------- |
| F0  | Generate and store the admin secret | None       | Done   |                                                                       |
| F1  | Secret-URL admin page route         | F0, A3     | Done   |                                                                       |
| F2  | Admin API auth middleware           | F0         | Done   |                                                                       |
| F3  | Admin endpoints for participants    | F2, B3     | Done   |                                                                       |
| F4  | Admin endpoints for questions       | F2, B3     | Done   |                                                                       |
| F5  | Admin panel UI — manage tab         | F1, F3, F4 | Done   |                                                                       |
| F6  | Admin dashboard home screen         | F5, G1     | Done   | Dashboard tab with stat row, completion, activity feed, quick actions |

## Epic G — Results Viewing (Required)

| ID  | Story                                                           | Depends on | Status | Notes                                         |
| --- | --------------------------------------------------------------- | ---------- | ------ | --------------------------------------------- |
| G1  | `GET /api/results/:questionId` and `GET /api/results` endpoints | B3, F2     | Done   |                                               |
| G2  | Results overview screen                                         | G1, F1     | Done   | Results tab with per-question summary row     |
| G3  | Results detail view (per-question breakdown)                    | G1         | Done   | Bar chart per participant, zero-vote collapse |
| G4  | CSV export of results                                           | G1, F2     | Done   | Export button in dashboard + results tab      |

## Epic H — Deployment

| ID  | Story                                         | Depends on | Status | Notes                                              |
| --- | --------------------------------------------- | ---------- | ------ | -------------------------------------------------- |
| H1  | Environment configuration                     | A3, F0     | Done   | dotenv loads .env, PORT and ADMIN_SECRET respected |
| H2  | Process management setup                      | H1         | Done   | Documented in DEPLOY.md                            |
| H3  | Reverse proxy + HTTPS (Nginx + Let's Encrypt) | H2         | Done   | Nginx proxy config + certbot in DEPLOY.md          |
| H4  | Backup routine                                | H2         | Done   | Cron backup example in DEPLOY.md                   |

## Epic I — Bug Fixes (v2)

| ID  | Story                                             | Depends on | Status | Notes                                                            |
| --- | ------------------------------------------------- | ---------- | ------ | ---------------------------------------------------------------- |
| I1  | Fix Results tab overview/detail visibility toggle | G2, G3     | Done   | Added `.hidden { display: none; }` to admin.html `<style>` block |

## Epic J — Mobile-First & Visual Redesign (v2)

| ID  | Story                                                 | Depends on | Status      | Notes                                                                                                 |
| --- | ----------------------------------------------------- | ---------- | ----------- | ----------------------------------------------------------------------------------------------------- |
| J1  | Sticky bottom action bar (voter site)                 | D5         | Done        | #nav-row fixed to bottom with safe-area padding, #app padding-bottom added                            |
| J2  | Sticky top progress bar                               | D6         | Done        | #progress-bar-container sticky with --paper background                                                |
| J3  | Replace hover-reliant states with tap/active feedback | D4         | Done        | Added :active scale transform; wrapped :hover in @media (hover:hover) to prevent stuck hover on touch |
| J4  | Visual identity refresh                               | E3         | Not Started | **Superseded — implement Epic M (M0–M2) instead of this story.**                                      |
| J5  | Single-column options by default on phones            | D3, E1     | Done        | Single-column breakpoint widened from 480px to 599px                                                  |

## Epic K — Multi-Board Support (v2)

| ID  | Story                                              | Depends on | Status | Notes                                                                                                                                |
| --- | -------------------------------------------------- | ---------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| K1  | Boards table + data migration                      | B1         | Done   | Added boards table, board_id to participants/questions/voter_progress, migration script creates default board for existing data      |
| K2  | Admin endpoints: list & create boards              | K1, F2     | Done   | GET/POST /api/admin/boards with auto-slug generation and collision suffix                                                            |
| K3  | Scope existing admin endpoints to a board          | K1, K2     | Done   | Added /boards/:boardId/participants, /questions, /dashboard, /results, /export — all filter by board_id with 404 for invalid boardId |
| K4  | Board-scoped public voter site                     | K1, C1–C4  | Done   | Added /vote/:slug route, /api/board/:slug/\* endpoints, namespaced voterId in localStorage, / redirects to /vote/default             |
| K5  | Admin panel: Boards list as the new top-level view | K2, F6     | Done   | Boards list as initial view, board creation, board-scoped tabs (dashboard/manage/results), per-board copy voter link                 |

## Epic L — Deployment: VPS + Container-Portable Packaging (v2)

| ID  | Story                                  | Depends on     | Status | Notes                                                                     |
| --- | -------------------------------------- | -------------- | ------ | ------------------------------------------------------------------------- |
| L1  | Dockerfile                             | A2, B1         | Done   | Node 20-alpine, npm install --production, CMD inits DB then starts server |
| L2  | docker-compose with a persisted volume | L1             | Done   | Single service, db volume mount, env_file for config                      |
| L3  | Updated DEPLOY.md covering both paths  | L2, H2, H3, H4 | Done   | Rewritten with Path A (bare VPS) and Path B (Docker) sections             |

## Epic M — Full UI/UX Redesign (v2)

| ID  | Story                                                     | Depends on     | Status | Notes                                                                                                              |
| --- | --------------------------------------------------------- | -------------- | ------ | ------------------------------------------------------------------------------------------------------------------ |
| M0  | Design system foundation                                  | None           | Done   | DESIGN.md created; both CSS surfaces updated with shared :root tokens (ink/gold/paper); Fraunces+Inter fonts added |
| M1  | Redesign the voter-facing flow shell                      | M0, J1, J2, J5 | Done   | Nav bar styled as --ink bar with --gold Next; avatar palette deduped; no indigo remains                            |
| M2  | Selection & completion micro-interactions ("the verdict") | M1             | Done   | stampIn animation on option tap, stampReveal on completion screen with SVG icon + 'The verdict is in.' copy        |
| M3  | Redesign the admin panel to match                         | M0, K5         | Done   | Admin header styled as --ink bar; stat cards use --gold                                                            |
| M4  | Empty states                                              | M3, K5, F5     | Done   | Empty states for boards, participants, questions, results, and activity with SVG icons                             |
| M5  | Loading states                                            | M1, M3         | Done   | Skeleton placeholders on voter site (loading card) and admin (stat cards, list rows)                               |
| M6  | Error / edge states                                       | M1, K4, F1     | Done   | Error screen for invalid boards; answer retry toast on POST failure; /vote/:slug always serves HTML                |
| M7  | Iconography & wordmark                                    | M0             | Done   | Gavel SVG wordmark on voter welcome + admin header; empty-state line icons created                                 |
| M8  | Dark mode (optional)                                      | M0, M1, M3     | Done   | @media (prefers-color-scheme: dark) token overrides in both CSS surfaces                                           |

---

## Epic N — Critical Production & Bug Fixes (v2 review)

| ID  | Story                                                    | Depends on | Status      | Notes                                                                                                                            |
| --- | -------------------------------------------------------- | ---------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| N1  | Self-healing schema migration on every server startup    | K1         | Done        | migrate() called from db/index.js init() before loading DB connection; tested against pre-migration schema — auto-creates boards table, adds board_id cols, creates default board, preserves existing data |
| N2  | Document the upgrade path in DEPLOY.md                   | N1         | Done        | Added "Upgrading an existing deployment" section with git pull + pm2 restart for bare VPS and docker compose for Docker path, explaining auto-migration |                                                                                                                                  |
| N3  | Fix duplicate/conflicting retry-button handlers          | M6         | Done        | Removed unconditional addEventListener calling location.reload() from error-retry-btn; .onclick redirect to / remains as sole handler; answer-submission retry toast already had its own distinct element (#answer-retry) and handler |                                                                                                                                  |
| N4  | Retroactive DECISIONS.md entries + reinforced discipline | None       | Done        | Added entries for: single-admin multi-board scoping (K), slug collision suffix format (K2), dark-mode-only/no-manual-toggle (M8), answer retry affordance design (M6), plus the N1 entry added earlier |                                                                                                                                  |

## Epic O — CSS Consistency & Design System Enforcement (v2 review)

| ID  | Story                                                              | Depends on | Status      | Notes                                                            |
| --- | ------------------------------------------------------------------ | ---------- | ----------- | ---------------------------------------------------------------- |
| O1  | Fix design-token parity between voter site and admin panel         | M0         | Done        | Created shared public/tokens.css loaded by both pages; removed inline :root blocks from both styles.css and admin.html; dark --shadow and --shadow-lg now present in both surfaces |
| O2  | Extend the tap/hover touch fix (J3) to the admin panel             | J3         | Done        | All 6 :hover rules (.tab, .back-link, .btn, .btn-primary, .board-row, .result-row) wrapped in @media (hover: hover) |
| O3  | Remove layout-shifting hover states on list rows                   | O2         | Done        | .board-row:hover and .result-row:hover now use background-color only — no margin/padding/width shift |
| O4  | Establish and apply a real corner-radius scale                     | M0         | Not Started | `--radius` barely used; real values are hardcoded magic numbers  |
| O5  | Consolidate duplicate `#app` rule and redundant hover-guard blocks | None       | Not Started | `#app` declared 3x in public/styles.css                          |
| O6  | Fix the missed unguarded hover rule on the voter site's nav bar    | J3         | Done        | #nav-row .btn:hover:not(:disabled) and #nav-row .btn-primary:hover:not(:disabled) moved inside existing @media (hover: hover) block |
| O7  | Introduce a documented z-index scale                               | M0         | Not Started | Currently ad hoc: 10, 10, 100, 1000                              |

---

## Current Focus

_(The agent should keep this section updated to whatever story/stories are actively in progress, so anyone opening this file can see the current state in one glance without reading the whole table.)_

**Status:** v1 (Epics A–H) and v2 (Sections 12–13, Epics I–M) complete and deployed — but a hands-on review (Section 14) found a critical production bug plus a real code bug and several CSS consistency gaps that the "Done" statuses didn't catch. Starting the review fix-up pass now.
**Currently working on:** —
**Next up:** O4/O5/O7 (structural CSS cleanup, lowest urgency).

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

| ID  | Story                                         | Depends on | Status      | Notes |
| --- | --------------------------------------------- | ---------- | ----------- | ----- |
| A1  | Initialize project repository                 | None       | Not Started |       |
| A2  | Install and configure core dependencies       | A1         | Not Started |       |
| A3  | Basic Express server that serves static files | A2         | Not Started |       |

## Epic B — Database Layer

| ID  | Story                                              | Depends on | Status      | Notes |
| --- | -------------------------------------------------- | ---------- | ----------- | ----- |
| B1  | Create SQLite schema                               | A2         | Not Started |       |
| B2  | Seed script for initial participants and questions | B1         | Not Started |       |
| B3  | Database access module                             | B1         | Not Started |       |

## Epic C — Public API

| ID  | Story                        | Depends on | Status      | Notes |
| --- | ---------------------------- | ---------- | ----------- | ----- |
| C1  | `GET /api/questions`         | B3, A3     | Not Started |       |
| C2  | `GET /api/progress/:voterId` | B3, A3     | Not Started |       |
| C3  | `POST /api/answer`           | B3, A3     | Not Started |       |
| C4  | `POST /api/progress`         | B3, A3     | Not Started |       |

## Epic D — Frontend Core Flow

| ID  | Story                            | Depends on | Status      | Notes |
| --- | -------------------------------- | ---------- | ----------- | ----- |
| D0  | Welcome screen                   | A3         | Not Started |       |
| D1  | Static HTML shell + CSS baseline | A3         | Not Started |       |
| D2  | Fetch and render question set    | C1, D1     | Not Started |       |
| D3  | Render a single question view    | D2         | Not Started |       |
| D4  | Selecting an option              | D3, C3     | Not Started |       |
| D5  | Back / Next navigation           | D3, C4     | Not Started |       |
| D6  | Progress bar                     | D3         | Not Started |       |
| D7  | Quick-jump navigation            | D2, D5     | Not Started |       |
| D8  | Completion screen                | D5         | Not Started |       |
| D9  | Name filter for the options grid | D3         | Not Started |       |
| D10 | Keyboard shortcuts               | D4, D5     | Not Started |       |

## Epic E — Visual Polish

| ID  | Story                                    | Depends on | Status      | Notes |
| --- | ---------------------------------------- | ---------- | ----------- | ----- |
| E1  | Responsive layout pass                   | D1–D8      | Not Started |       |
| E2  | Transition animations                    | D5         | Not Started |       |
| E3  | Accent color & typography pass           | D1         | Not Started |       |
| E4  | Deterministic avatar initials on options | D3         | Not Started |       |
| E5  | Milestone progress toasts                | D6         | Not Started |       |

## Epic F — Admin Capability

| ID  | Story                               | Depends on | Status      | Notes |
| --- | ----------------------------------- | ---------- | ----------- | ----- |
| F0  | Generate and store the admin secret | None       | Not Started |       |
| F1  | Secret-URL admin page route         | F0, A3     | Not Started |       |
| F2  | Admin API auth middleware           | F0         | Not Started |       |
| F3  | Admin endpoints for participants    | F2, B3     | Not Started |       |
| F4  | Admin endpoints for questions       | F2, B3     | Not Started |       |
| F5  | Admin panel UI — manage tab         | F1, F3, F4 | Not Started |       |
| F6  | Admin dashboard home screen         | F5, G1     | Not Started |       |

## Epic G — Results Viewing (Required)

| ID  | Story                                                           | Depends on | Status      | Notes |
| --- | --------------------------------------------------------------- | ---------- | ----------- | ----- |
| G1  | `GET /api/results/:questionId` and `GET /api/results` endpoints | B3, F2     | Not Started |       |
| G2  | Results overview screen                                         | G1, F1     | Not Started |       |
| G3  | Results detail view (per-question breakdown)                    | G1         | Not Started |       |
| G4  | CSV export of results                                           | G1, F2     | Not Started |       |

## Epic H — Deployment

| ID  | Story                                         | Depends on | Status      | Notes |
| --- | --------------------------------------------- | ---------- | ----------- | ----- |
| H1  | Environment configuration                     | A3, F0     | Not Started |       |
| H2  | Process management setup                      | H1         | Not Started |       |
| H3  | Reverse proxy + HTTPS (Nginx + Let's Encrypt) | H2         | Not Started |       |
| H4  | Backup routine                                | H2         | Not Started |       |

---

## Current Focus

_(The agent should keep this section updated to whatever story/stories are actively in progress, so anyone opening this file can see the current state in one glance without reading the whole table.)_

**Status:** Not yet started.
**Currently working on:** —
**Next up:** A1 → A2 → A3 (project scaffolding, no dependencies blocking start).

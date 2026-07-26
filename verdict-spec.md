# Verdict — Specification & Task Tracker

_(Project/app name: **Verdict**. Referred to as "Verdict" throughout this document and in code — e.g. package name, pm2 process name, page titles.)_

**Purpose of this document:** This is a complete, self-contained specification for an AI coding agent (or a human developer) to implement the project end-to-end without needing further clarification from the product owner. It includes goals, architecture, data model, API contract, UI flow, and a fully atomic, dependency-tagged task tracker written in Given/When/Then (Gherkin-style) acceptance criteria.

If anything in this document is genuinely ambiguous, the implementer should make the most reasonable, simplest choice and note the assumption in a `DECISIONS.md` file rather than stopping work.

---

## 1. Problem Statement

The product owner runs a group chat where they periodically post "who's most likely to..." style questions, asking every member to pick one name from the group (15+ people). Doing this manually in the group chat:

- Requires re-typing/re-pasting the full list of ~15+ names every single time.
- Clutters the chat with long, repetitive messages.
- Is not anonymous — people may be less honest if their pick is visible to the group.

**Solution:** A small, standalone website. The admin (product owner) seeds a list of participants once and a list of questions (which can grow over time). Each visitor answers the questions one at a time (one question per screen), anonymously, picking one participant per question. Progress is shown and visitors can move backward/forward through questions they've already seen. The link to this site is what gets shared in the group chat instead of the raw question text.

---

## 2. Goals & Non-Goals

### Goals

- Anonymous single-choice voting: one question on screen at a time, pick exactly one of ~15+ names.
- Clean, modern, minimal UI — no framework required, plain HTML/CSS/JS.
- Progress indicator ("Question 4 of 12") at the top.
- Back/forward navigation between questions already reached (not just linear "next").
- Data persisted server-side (SQLite file), not lost on refresh or browser close.
- Deployable on a single VPS with no exotic dependencies.
- Admin capability to add participants and questions without redeploying code, reachable via a secret URL rather than a login — see Epic F.
- A dashboard "home" view in the admin panel giving an at-a-glance summary (not just per-question detail) — see Epic F6.
- Small engagement touches on the voter side (a welcome screen with time estimate, easy name-finding for large groups, lightweight progress encouragement) so the experience feels considered rather than like a bare form.

### Non-Goals (explicitly out of scope unless the product owner asks later)

- User accounts / login / authentication for voters.
- Real-time results shown to voters as they vote.
- Native mobile app (a responsive web page is sufficient).
- Multi-tenant support (this is a single group's private tool).

### Confirmed decisions (from product owner, round 2)

- **Admin access is via a secret URL, not a password/login.** Anyone who visits that exact URL is treated as trusted (the owner, or someone the owner has shared the link with) — see Section 5a and Epic F for the mechanism.
- **Results viewing is a required feature**, not optional — see Epic G, now a required (non-skippable) part of the build.

---

## 3. Recommended Architecture

```
┌─────────────────────┐        ┌──────────────────────┐        ┌────────────────┐
│  Browser (voter)    │  HTTP  │  Node.js + Express    │  SQL   │  SQLite file    │
│  index.html         │◄──────►│  server.js            │◄──────►│  data/poll.db   │
│  app.js (vanilla JS)│        │  routes/api.js        │        │                 │
│  styles.css         │        │  routes/admin.js      │        └────────────────┘
└─────────────────────┘        └──────────────────────┘
                                        ▲
                                        │ pm2 process manager
                                        │
                                  VPS (Ubuntu, Node LTS)
```

**Stack:**

- **Runtime:** Node.js (LTS, currently 20.x or later)
- **Server:** Express — serves static frontend files AND the JSON API from the same process/port. No separate reverse proxy strictly required, but Nginx in front is recommended for HTTPS (see Epic 8).
- **Database:** SQLite via the `better-sqlite3` npm package — synchronous, fast, zero external service, single file on disk, trivial to back up (just copy the `.db` file).
- **Frontend:** No framework. Plain HTML + CSS + vanilla JavaScript (ES modules are fine). One HTML shell, JS swaps content in/out for each "question view."
- **Process management:** `pm2` to keep the Node process alive and restart on crash/reboot.
- **Anonymity model:** No accounts. On first visit, the frontend generates a random UUID (`crypto.randomUUID()`) and stores it in `localStorage` under key `voterId`. This ID is sent with every request so the server can (a) track per-voter progress and (b) prevent the same browser from submitting two answers to the same question. It is never linked to a real name or any identifying info — it's purely a "this browser already answered" token that resets if the user clears browser storage or uses a different device.
- **Admin access model:** No login form anywhere in the app. Instead, a long random secret token (generated once, e.g. `openssl rand -hex 24`) is stored server-side as an environment variable (`ADMIN_SECRET`). The admin panel is only reachable via a URL that embeds this token (e.g. `https://yourdomain.com/admin/<token>`). Anyone holding that URL is treated as an admin — that's the entire trust model, "possession of the link = permission." The link is never displayed anywhere in the public-facing voter site, never logged in a way that's exposed to voters, and should be shared by the owner only with people they trust (e.g. via direct message, not posted in the group chat). See Epic F for the exact mechanics.

---

## 4. Data Model

SQLite schema (`schema.sql`):

```sql
CREATE TABLE participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,   -- 1 = shown as an answer option, 0 = archived
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,                  -- e.g. "Who is most likely to become famous?"
    active INTEGER NOT NULL DEFAULT 1,   -- 1 = included in the current poll set
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    voter_id TEXT NOT NULL,              -- the anonymous localStorage UUID
    question_id INTEGER NOT NULL REFERENCES questions(id),
    participant_id INTEGER NOT NULL REFERENCES participants(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(voter_id, question_id)        -- one answer per voter per question; re-answering overwrites (UPSERT)
);

CREATE TABLE voter_progress (
    voter_id TEXT PRIMARY KEY,
    last_question_index INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

Notes:

- `responses.voter_id` is never joined against any table containing a real identity — this is the technical guarantee of anonymity.
- The `UNIQUE(voter_id, question_id)` constraint plus an `INSERT ... ON CONFLICT DO UPDATE` (upsert) is what allows a voter to go back and change a previous answer.

---

## 5. API Contract

All endpoints are JSON over HTTP. Base path: `/api`.

| Method | Path                       | Purpose                                                                               | Request body                             | Response                                                                             |
| ------ | -------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------ |
| GET    | `/api/questions`           | Get the full active question list (text only, no answers) and active participant list | —                                        | `{ questions: [{id, text}], participants: [{id, name}] }`                            |
| GET    | `/api/progress/:voterId`   | Get this voter's answers so far and last index reached                                | —                                        | `{ answers: { [questionId]: participantId }, lastIndex: number }`                    |
| POST   | `/api/answer`              | Submit or update one answer                                                           | `{ voterId, questionId, participantId }` | `{ ok: true }`                                                                       |
| POST   | `/api/progress`            | Update last-reached question index                                                    | `{ voterId, index }`                     | `{ ok: true }`                                                                       |
| GET    | `/api/results/:questionId` | Vote tally per participant for one question (Epic G, required)                        | —                                        | `{ questionText, totalResponses, tallies: [{participantId, name, count, percent}] }` |
| GET    | `/api/results`             | Tally summary for **all** questions in one call (used by the results overview screen) | —                                        | `{ results: [{ questionId, questionText, totalResponses, tallies: [...] }] }`        |

### 5a. Admin authentication model

There is **no username/password**. Instead:

- `ADMIN_SECRET` is a long random string set once as an environment variable on the server (see Epic H1).
- `GET /admin/:token` is a page route (not under `/api`): if `token` matches `ADMIN_SECRET`, the server renders the admin page and injects the token into it; if it doesn't match, the server responds `404 Not Found` (deliberately not `401`, so the existence of the admin panel isn't hinted at to someone guessing).
- Every subsequent `/api/admin/*` call from that page includes the token in an `X-Admin-Key` header. Middleware checks this header against `ADMIN_SECRET` on every admin API call — the page itself is just a convenience wrapper; the header check is the actual enforcement point.
- The browser remembers the token for the current tab session via `sessionStorage` (not `localStorage`, so it doesn't linger indefinitely on a shared computer) so the admin doesn't need to re-type or re-navigate the full secret URL for every action within the same visit.

Admin data endpoints (Epic F), all requiring the `X-Admin-Key` header described above:

| Method | Path                          | Purpose                                                                                | Request body         |
| ------ | ----------------------------- | -------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/admin/participants`     | List all participants (incl. inactive)                                                 | —                    |
| POST   | `/api/admin/participants`     | Add a participant                                                                      | `{ name }`           |
| PATCH  | `/api/admin/participants/:id` | Rename or toggle active                                                                | `{ name?, active? }` |
| GET    | `/api/admin/questions`        | List all questions (incl. inactive)                                                    | —                    |
| POST   | `/api/admin/questions`        | Add a question                                                                         | `{ text }`           |
| PATCH  | `/api/admin/questions/:id`    | Edit text or toggle active                                                             | `{ text?, active? }` |
| GET    | `/api/admin/dashboard`        | Aggregate summary stats + recent activity feed for the dashboard home screen (Epic F6) | —                    | `{ totalParticipants, totalQuestions, totalResponses, uniqueVoters, votersCompleted, recentActivity: [{questionText, timestamp}] }` |
| GET    | `/api/admin/export`           | Download a CSV of all questions' tallies (Epic G4)                                     | —                    | CSV file stream, `Content-Type: text/csv`                                                                                           |

---

## 6. Frontend UX Spec

**Welcome screen (before question 1):** the very first thing a first-time voter sees is not question 1 — it's a short welcome card: a friendly one-line intro, the total question count, and a rough time estimate (e.g. "12 questions · about 2 minutes"), with a single "Start" button. A returning voter who already has progress skips straight past this to wherever they left off. This sets expectations up front and is a cheap way to make the experience feel intentional rather than an endless-feeling form.

**Single page, single view at a time.** Layout, top to bottom:

1. **Progress bar** — thin horizontal bar + text label "Question X of N", fixed at top.
2. **Question card** — centered, large readable text of the current question.
3. **Options grid** — one button per participant name (15+), responsive grid (e.g. 2–3 columns on desktop, 1–2 on mobile), each tappable/clickable. Selected option is visually highlighted (border/fill color change) immediately on click; no separate "submit" button required — selecting an option auto-saves and is the trigger to enable "Next." Each option shows a small circular "avatar" — the participant's initials on a deterministic background color derived from their name — purely visual polish that also makes 15+ text-only buttons easier to tell apart at a glance. Above the grid, a lightweight text-filter input lets the voter type a few letters to narrow the visible options — genuinely useful once the group is 15+ names, since scanning a long list every question gets tedious fast.
4. **Navigation row** — "Back" button (disabled on question 1) and "Next" button (disabled until an option is selected on a first-time visit; always enabled if the question was already answered before, allowing free back/forth). Both are also triggerable via the left/right arrow keys, and options can be selected via number keys (1–9, matching the order shown) for voters who prefer the keyboard — small touch, but it makes powering through the list noticeably faster for anyone doing this from a laptop.
5. **Quick-jump** — small row of numbered dots or a dropdown beneath the nav row, letting the voter jump directly to any previously-reached question (not to unreached future ones, to preserve the "series" feel) — see product owner's note "maybe not future."
6. **Completion screen** — after the last question, a simple "Thanks — you're done!" screen, no further action required, no results shown to the voter. A short, understated confirmation (e.g. a single checkmark animation) is enough — avoid anything heavy like confetti, which reads as overdone for a quick internal group tool.

**Lightweight progress encouragement:** at the halfway point and near the end (e.g. crossing 50% and 90% of total questions), show a small, brief toast/banner ("Halfway there!" / "Almost done!") rather than nothing — a small nudge that costs little to build but noticeably improves the feel of a longer question series.

### 6a. Results page design (admin-only)

Recommended format: **an aggregated tally per question, not a raw list of individual answers.** Since every vote is already anonymous (the `voter_id` is a meaningless UUID with no name attached anywhere in the system), there is no "who voted for what" data to show even if we wanted to — showing individual rows would just be a list of UUIDs next to names, which is noise, not insight. The useful, readable view is:

- **Overview screen:** every question listed (most recent first, or in the same order voters see them), each with a one-line summary — the question text, the total number of responses so far, and the current leader (e.g. _"Who is most likely to be a millionaire? — 12 responses — leading: Priya"_). This gives the admin an at-a-glance scan of everything without opening each one.
- **Detail view (click into a question):** a horizontal bar per participant, sorted descending by vote count, each bar labeled with the participant's name, their vote count, and their percentage of total responses for that question (e.g. `Priya ████████░░ 8 (67%)`). Participants with zero votes for that question are either hidden or shown collapsed at the bottom ("+ 9 others with 0 votes") to avoid a long empty list dominating the screen.
- **No auto-refresh needed** — this is a page the admin opens deliberately when they want to check in, not a live dashboard; a manual refresh or re-visiting the link is sufficient.

This keeps the anonymity guarantee fully intact for participants while still giving the admin exactly what they're after: which name is "winning" each question.

### 6b. Admin dashboard (home screen) design

This is the screen the admin lands on immediately after opening their secret URL — before "Manage" or "Results" — answering "what's the state of things right now?" in one glance:

- **Top stat row:** four or five compact numbers — total participants, total active questions, total responses collected, and unique voters so far. Simple, glanceable, no charts needed for this row.
- **Completion snapshot:** how many of the unique voters have reached the final question versus are still partway through (e.g. "8 of 14 voters finished"). This tells the admin whether it's worth nudging people in the group chat to finish up.
- **Recent activity feed:** a short list of the last several responses received, shown only as "New response on _'Who is most likely to...'_ — 3 minutes ago" — question text and relative time only, never a name or a choice, preserving anonymity even in this internal-only view.
- **Quick actions:** buttons to jump straight into "Add a question," "Add a participant," and "Export results as CSV," plus a "Copy voter link" button (copies the public site URL) so the admin can quickly grab the link to repost in the group chat.
- Navigation into "Manage" and "Results" (both epics already specified) is via simple tabs/links from this dashboard.

This is genuinely just a thin composition layer over data the other epics already produce (G1's tallies, B3's counts) — it's a summary, not new data collection, so it's a cheap epic relative to the value it adds.

**Visual style:** modern, minimal — generous white space, one accent color, rounded corners, subtle shadows, smooth (150–250ms) transitions between questions (fade/slide). Mobile-first responsive since most voters will open this from a phone via a group chat link.

---

## 7. Non-Functional Requirements

- **Performance:** Trivial load (single small group), no performance engineering needed beyond not blocking the UI thread.
- **Security/privacy:** No PII collected. Admin endpoints must require the shared secret. Serve over HTTPS in production (Epic 8).
- **Resilience:** SQLite file should be backed up periodically (a one-line cron `cp` job is sufficient — documented in Epic 8, not automated in-app).
- **Browser support:** Latest Chrome, Safari, Firefox, mobile Safari/Chrome. No IE/legacy support needed.
- **Accessibility:** Buttons must be keyboard-navigable and have visible focus states at minimum.

---

## 8. Task Tracker

Format per story:

- **ID** — unique identifier, referenced by dependents.
- **Depends on** — IDs that must be complete first (or "None").
- **Description** — what to build.
- **Acceptance criteria** — Given/When/Then format.

### Epic A — Project Scaffolding

**A1. Initialize project repository**

- Depends on: None
- Description: Run `git init` (if not already a repo), create the Node.js project skeleton: `package.json` (with `"name": "verdict"`), `server.js`, folder structure (`/public` for frontend static files, `/db` for schema and db file, `/routes` for API route handlers), `.gitignore` (excluding `node_modules`, `*.db`, `.env`). Make an initial commit of this skeleton before moving to A2.
- Acceptance criteria:
  - Given a fresh clone of the repo, when `npm install` is run, then it completes with no errors.
  - Given the project root, when inspected, then `/public`, `/db`, `/routes` directories exist.
  - Given the skeleton is created, when `git log` is checked, then an initial commit exists containing it.

**A2. Install and configure core dependencies**

- Depends on: A1
- Description: Add `express`, `better-sqlite3` to `package.json` dependencies; add `pm2` as a documented global tool (not a project dependency).
- Acceptance criteria:
  - Given `package.json`, when opened, then `express` and `better-sqlite3` appear under `dependencies`.

**A3. Basic Express server that serves static files**

- Depends on: A2
- Description: `server.js` starts an Express app, serves everything in `/public` as static files, listens on a port from `process.env.PORT` (default 3000).
- Acceptance criteria:
  - Given the server is running, when a browser requests `/`, then it receives the contents of `/public/index.html`.
  - Given no `PORT` env var is set, when the server starts, then it listens on port 3000 and logs the port to the console.

---

### Epic B — Database Layer

**B1. Create SQLite schema**

- Depends on: A2
- Description: Add `db/schema.sql` containing exactly the schema in Section 4. Add `db/init.js`, a script that creates `db/poll.db` and applies the schema if the file doesn't already exist.
- Acceptance criteria:
  - Given `db/poll.db` does not exist, when `node db/init.js` is run, then the file is created with all four tables (`participants`, `questions`, `responses`, `voter_progress`).
  - Given `db/poll.db` already exists, when `node db/init.js` is run again, then it does not error and does not wipe existing data (use `CREATE TABLE IF NOT EXISTS`).

**B2. Seed script for initial participants and questions**

- Depends on: B1
- Description: `db/seed.js` reads two arrays (hardcoded at the top of the file, or from a `seed-data.json` file the product owner edits) of participant names and question texts, and inserts any that don't already exist (match by exact text/name to avoid duplicate inserts on re-run).
- Acceptance criteria:
  - Given an empty `participants` table, when `node db/seed.js` is run with a list of 15 names, then all 15 rows are inserted with sequential `sort_order`.
  - Given the script is run a second time with the same data, when it completes, then no duplicate rows are created.

**B3. Database access module**

- Depends on: B1
- Description: `db/index.js` exports a single shared `better-sqlite3` database connection and small helper functions used by the routes: `getActiveQuestions()`, `getActiveParticipants()`, `getVoterAnswers(voterId)`, `upsertAnswer(voterId, questionId, participantId)`, `getVoterProgress(voterId)`, `setVoterProgress(voterId, index)`, `getTallyForQuestion(questionId)`.
- Acceptance criteria:
  - Given a populated database, when `getActiveQuestions()` is called, then it returns only rows where `active = 1`, ordered by `sort_order`.
  - Given a voter has never answered anything, when `getVoterAnswers(voterId)` is called, then it returns an empty object/map.

---

### Epic C — Public API

**C1. `GET /api/questions`**

- Depends on: B3, A3
- Description: Implement per Section 5 contract.
- Acceptance criteria:
  - Given at least one active question and one active participant exist, when this endpoint is called, then the response contains `questions` and `participants` arrays matching what's active in the DB.
  - Given no questions are active, when called, then `questions` is an empty array (not an error).

**C2. `GET /api/progress/:voterId`**

- Depends on: B3, A3
- Description: Implement per Section 5 contract.
- Acceptance criteria:
  - Given a voter who has answered questions 1 and 2, when this endpoint is called with their voterId, then `answers` contains exactly those two question IDs mapped to the chosen participant IDs.
  - Given a brand-new voterId never seen before, when called, then `answers` is `{}` and `lastIndex` is `0`.

**C3. `POST /api/answer`**

- Depends on: B3, A3
- Description: Implement per Section 5 contract, using upsert so re-answering a question overwrites the previous choice.
- Acceptance criteria:
  - Given a voter has not yet answered question 3, when they POST an answer for question 3, then a new row is created in `responses`.
  - Given a voter already answered question 3 with participant X, when they POST a new answer of participant Y for question 3, then the existing row is updated to Y (no duplicate row, verified via the UNIQUE constraint).
  - Given a request missing `questionId` or `participantId`, when POSTed, then the server responds with HTTP 400 and a descriptive error message.

**C4. `POST /api/progress`**

- Depends on: B3, A3
- Description: Implement per Section 5 contract.
- Acceptance criteria:
  - Given a voter is on question index 5, when they POST `{voterId, index: 5}`, then subsequent `GET /api/progress/:voterId` calls return `lastIndex: 5`.

---

### Epic D — Frontend Core Flow

**D0. Welcome screen**

- Depends on: A3
- Description: Build a welcome view (per Section 6) shown before question 1 for first-time voters only: intro line, total question count, rough time estimate (assume ~10 seconds per question for the estimate calculation), and a "Start" button. Skipped entirely for returning voters with existing progress (they go straight to D2's resume logic).
- Acceptance criteria:
  - Given a first-time visitor with no stored `voterId`, when the page loads, then the welcome screen appears first, showing the correct total question count and a time estimate, before any question content.
  - Given a returning voter with existing progress, when the page loads, then the welcome screen is skipped and they land directly on their resume point.
  - Given the welcome screen is showing, when "Start" is clicked, then question index 0 (or the voter's resume index) renders per D3.

**D1. Static HTML shell + CSS baseline**

- Depends on: A3
- Description: Build `public/index.html` with the layout regions described in Section 6 (welcome screen container, progress bar container, question card container, options container with filter input, nav row container, quick-jump container) and `public/styles.css` with the modern minimal visual style (Section 6/9).
- Acceptance criteria:
  - Given the page is loaded in a browser, when inspected, then all layout regions from Section 6 are present in the DOM, empty and ready to be populated by JS.

**D2. Fetch and render question set**

- Depends on: C1, D1
- Description: `public/app.js` on load calls `GET /api/questions`, stores the list in memory, and calls `GET /api/progress/:voterId` (generating and storing a new `voterId` in `localStorage` if none exists) to determine where to resume.
- Acceptance criteria:
  - Given a first-time visitor (no `voterId` in localStorage), when the page loads, then a new UUID is generated and saved to `localStorage.voterId`.
  - Given a returning visitor with `lastIndex: 4` from the server, when the page loads, then the view opens on question index 4, not question 0.

**D3. Render a single question view**

- Depends on: D2
- Description: Function that, given a question index, renders the question text and one button per participant into the options container; if this question was already answered, pre-highlights the previously chosen option.
- Acceptance criteria:
  - Given question index 2 has 15 participants, when rendered, then exactly 15 clickable option buttons appear, one per participant name.
  - Given question index 2 was previously answered with participant "Alice", when re-rendered, then Alice's button shows the selected/highlighted state on load.

**D4. Selecting an option**

- Depends on: D3, C3
- Description: Clicking an option button visually selects it (deselecting any other), immediately fires `POST /api/answer`, and enables the "Next" button.
- Acceptance criteria:
  - Given no option is currently selected, when the voter clicks "Bob", then Bob's button becomes visually highlighted and all others are not.
  - Given an option is selected, when the voter clicks a different option, then the selection moves to the new option and a new `POST /api/answer` call is fired with the updated choice.
  - Given a click on an option, when the network request resolves successfully, then the "Next" button becomes enabled (if not already).

**D5. Back / Next navigation**

- Depends on: D3, C4
- Description: "Next" advances to `currentIndex + 1` (only allowed if current question is answered), re-renders per D3, and fires `POST /api/progress`. "Back" moves to `currentIndex - 1` and re-renders; "Back" is disabled on question index 0.
- Acceptance criteria:
  - Given the voter is on question 0 (first question), when the view renders, then the "Back" button is disabled.
  - Given the current question is unanswered, when the view renders, then the "Next" button is disabled.
  - Given the voter clicks "Next" on an answered question, when the transition completes, then the progress bar updates to reflect the new index and the server is notified via `POST /api/progress`.

**D6. Progress bar**

- Depends on: D3
- Description: A bar/label at the top showing `Question {currentIndex+1} of {total}`, width of the filled portion proportional to progress.
- Acceptance criteria:
  - Given 12 total questions and the voter is on index 3 (0-based, i.e. 4th question), when rendered, then the label reads "Question 4 of 12" and the bar is filled to 4/12 (~33%) of its width.

**D7. Quick-jump navigation**

- Depends on: D2, D5
- Description: A row of dots or a `<select>` beneath the nav buttons, one entry per question **up to and including** the furthest question reached (`lastIndex`), NOT beyond it. Clicking/selecting jumps directly to that question via the same render function as D3.
- Acceptance criteria:
  - Given a voter has reached question index 5 (0-based, so they've seen questions 0–5), when the quick-jump row renders, then exactly 6 jump targets are shown (for questions 0 through 5) and none beyond.
  - Given the voter clicks jump target for question 2 while currently on question 5, when clicked, then the view re-renders showing question 2's content and previously-selected answer.

**D8. Completion screen**

- Depends on: D5
- Description: After "Next" is clicked on the final question, render a simple "Thanks — you're done!" screen instead of a question card; hide the options/nav regions. Include a brief, understated confirmation animation (e.g. a single checkmark), nothing elaborate.
- Acceptance criteria:
  - Given the voter is on the last question and it is answered, when they click "Next", then the completion screen replaces the question card and no further "Next"/"Back" controls for questions are shown.

**D9. Name filter for the options grid**

- Depends on: D3
- Description: A small text input above the options grid; typing filters the visible participant buttons to those whose name contains the typed text (case-insensitive), live as the voter types. Clearing the input restores the full list. Only worth showing this input when the participant count exceeds a small threshold (e.g. more than 8) — for small groups it's just visual clutter.
- Acceptance criteria:
  - Given 15 participants are shown and the voter types "an", when the input updates, then only participants whose name contains "an" (e.g. "Anna", "Ryan") remain visible.
  - Given the participant list has 6 people total, when the question view renders, then the filter input is not shown at all.
  - Given text is typed into the filter and then cleared, when the input is empty, then all participant options are visible again.

**D10. Keyboard shortcuts**

- Depends on: D4, D5
- Description: Support left/right arrow keys for Back/Next (respecting the same enabled/disabled rules as the on-screen buttons) and number keys 1–9 to select the corresponding visible option (matching the order currently rendered, i.e. after any filter from D9 is applied).
- Acceptance criteria:
  - Given the current question is answered, when the right arrow key is pressed, then it behaves identically to clicking "Next".
  - Given the voter is not on question 0, when the left arrow key is pressed, then it behaves identically to clicking "Back".
  - Given the visible (possibly filtered) option list has "Bob" as the 3rd item, when the voter presses the "3" key, then Bob's option is selected exactly as if clicked.

---

### Epic E — Visual Polish

**E1. Responsive layout pass**

- Depends on: D1–D8
- Description: Ensure the options grid reflows from multi-column (desktop) to fewer columns/single column (mobile, <480px width), progress bar and buttons remain usable on small screens.
- Acceptance criteria:
  - Given a viewport width of 375px, when a question with 15 options renders, then all option buttons are fully visible without horizontal scrolling and are individually tappable (minimum ~44px touch target height).

**E2. Transition animations**

- Depends on: D5
- Description: Add a smooth fade or slide transition (150–250ms) when moving between questions, so navigation doesn't feel like an abrupt page jump.
- Acceptance criteria:
  - Given the voter clicks "Next" or "Back", when the question changes, then the old content fades/slides out and new content fades/slides in within roughly 150–250ms, with no layout flash of unstyled content.

**E3. Accent color & typography pass**

- Depends on: D1
- Description: Pick one accent color and a clean web-safe or Google Font pairing; apply consistent spacing scale, rounded corners, subtle shadows on cards/buttons per Section 6.
- Acceptance criteria:
  - Given the page is loaded, when visually inspected, then a single consistent accent color is used for all interactive/selected states, and typography is consistent across all screens (question, options, nav, completion).

**E4. Deterministic avatar initials on options**

- Depends on: D3
- Description: Each option button shows a small circle with the participant's initials (first letter of first + last name, or first two letters if only one name given), with a background color computed deterministically from the name (e.g. a simple hash of the string mapped to a fixed palette) so the same person always gets the same color across the whole app.
- Acceptance criteria:
  - Given a participant named "Alice Kumar", when their option renders, then the avatar shows "AK" on a consistently-colored background.
  - Given the same participant appears across two different questions, when both render, then their avatar color is identical both times.

**E5. Milestone progress toasts**

- Depends on: D6
- Description: When the voter's progress crosses roughly the halfway point and roughly 90% of total questions, briefly show a small non-blocking toast/banner with an encouraging message, auto-dismissing after a couple of seconds.
- Acceptance criteria:
  - Given 12 total questions, when the voter advances onto question index 6 (the halfway point) for the first time, then a "Halfway there!" toast appears and disappears on its own shortly after.
  - Given the voter navigates back and forth across the halfway point multiple times, when re-crossing it, then the toast does not re-trigger repeatedly in an annoying way (show it once per session is sufficient).

---

### Epic F — Admin Capability

**F0. Generate and store the admin secret**

- Depends on: None
- Description: Document (in `README.md`/`DEPLOY.md`) how the product owner generates their own long random token, e.g. running `openssl rand -hex 24` locally, and sets it as `ADMIN_SECRET` in the server's `.env` file. This value is never hardcoded in source and never committed to version control.
- Acceptance criteria:
  - Given `.env.example`, when inspected, then it contains an `ADMIN_SECRET=` placeholder with a comment explaining how to generate a real value, and `.env` (the real file) is listed in `.gitignore`.

**F1. Secret-URL admin page route**

- Depends on: F0, A3
- Description: Add an Express route `GET /admin/:token`. If `token` matches `process.env.ADMIN_SECRET`, render the admin page (server-side read of an admin HTML template, e.g. `views/admin.html`, kept **outside** the publicly-served `/public` static folder) with the token injected into a small inline script (e.g. `window.ADMIN_TOKEN = "..."`). If `token` does not match, respond with a generic `404 Not Found` — not `401` or any message hinting an admin panel exists.
- Acceptance criteria:
  - Given the correct token in the URL, when visited, then the admin page loads with the token available to its JavaScript.
  - Given an incorrect or missing token, when visited, then the response is a plain 404 identical to any other non-existent route (no distinguishing error message).
  - Given the admin HTML template file, when the project's static file server config is inspected, then confirm it is NOT reachable via any direct static URL (i.e., it lives outside `/public`).

**F2. Admin API auth middleware**

- Depends on: F0
- Description: Add Express middleware applied to all `/api/admin/*` routes that checks the `X-Admin-Key` request header against `process.env.ADMIN_SECRET`; reject with 401 if missing/incorrect.
- Acceptance criteria:
  - Given a request to any `/api/admin/*` route without the correct `X-Admin-Key` header, when received, then the server responds 401 and does not perform the action.
  - Given the correct key is provided, when the same request is sent, then it proceeds normally.

**F3. Admin endpoints for participants**

- Depends on: F2, B3
- Description: Implement the `/api/admin/participants` GET/POST/PATCH routes from Section 5.
- Acceptance criteria:
  - Given a valid admin key, when POSTing `{name: "New Person"}`, then a new row appears in `participants` with `active = 1`.
  - Given a valid admin key, when PATCHing `{active: false}` on an existing participant, then that participant no longer appears in `GET /api/questions`'s participant list.

**F4. Admin endpoints for questions**

- Depends on: F2, B3
- Description: Implement the `/api/admin/questions` GET/POST/PATCH routes from Section 5.
- Acceptance criteria:
  - Given a valid admin key, when POSTing `{text: "Who is most likely to win the lottery?"}`, then a new active question is created and appears at the end of `GET /api/questions`.

**F5. Admin panel UI — manage tab**

- Depends on: F1, F3, F4
- Description: Build the admin page's "Manage" view: on load, reads `window.ADMIN_TOKEN`, stores it in `sessionStorage`, and uses it as `X-Admin-Key` on all API calls for the rest of the session. Shows two lists (participants, questions) each with an "add new" input and an active/inactive toggle per row — no page reloads, all via `fetch`. The admin page overall has three views reachable via simple tabs/links: Dashboard (F6, the landing view), Manage (this story), and Results (Epic G).
- Acceptance criteria:
  - Given the admin page is loaded via the correct secret URL, when the Manage tab renders, then current participants and questions are listed with working add/toggle controls.
  - Given the admin closes the tab and later opens plain `/admin.html` (no token in URL) within the same browser session, when the page checks `sessionStorage`, then it reuses the remembered token instead of failing — but if there is no remembered token (new session/browser), then it shows a simple "no access" message with no way to guess or brute-force entry from that page.

**F6. Admin dashboard home screen**

- Depends on: F5, G1
- Description: Build the "Dashboard" view described in Section 6b — this is what the admin sees immediately after landing on the secret URL, before switching to Manage or Results. Requires a new `GET /api/admin/dashboard` endpoint (Section 5) that computes: `totalParticipants` and `totalQuestions` (simple counts from B3), `totalResponses` (count of rows in `responses`), `uniqueVoters` (distinct `voter_id` values across `voter_progress`), `votersCompleted` (count of voters whose `last_question_index` reflects having reached the final question), and a `recentActivity` list (the last ~10 responses by `created_at`, joined only to their question's text — never to a participant name or voter identity). The dashboard renders the top stat row, completion snapshot, recent activity feed, and quick-action buttons ("Add question," "Add participant," "Export CSV," "Copy voter link") exactly as described in Section 6b.
- Acceptance criteria:
  - Given the database has 14 participants, 5 active questions, 40 total responses, and 12 unique voters (8 of whom have completed all questions), when the dashboard loads, then it displays those exact numbers in the top stat row and completion snapshot.
  - Given the 3 most recent responses were on questions "Who's most likely to win the lottery?", "Who's the best cook?", and "Who's most likely to win the lottery?" again, when the recent activity feed renders, then it shows 3 entries with those question texts and relative timestamps, with no participant name or voter identifier anywhere in the feed.
  - Given the admin clicks "Add question" from the dashboard, when clicked, then they are taken directly to the Manage tab with focus already in the "add question" input (no extra navigation steps).
  - Given the admin clicks "Copy voter link," when clicked, then the public voter-facing URL is copied to the clipboard and a brief confirmation ("Copied!") is shown.

---

### Epic G — Results Viewing (Required)

**G1. `GET /api/results/:questionId` and `GET /api/results` endpoints**

- Depends on: B3, F2
- Description: Implement per Section 5 — return vote counts (and percentages) grouped by participant for one question, and a combined summary across all questions. Both require the admin `X-Admin-Key` header.
- Acceptance criteria:
  - Given 10 votes exist for question 3 (6 for Alice, 4 for Bob), when `/api/results/3` is called, then the response tallies show `{name: "Alice", count: 6, percent: 60}` and `{name: "Bob", count: 4, percent: 40}`, and `totalResponses: 10`.
  - Given multiple questions have responses, when `/api/results` is called, then the response contains one summary entry per active question, each with its own `totalResponses` and full `tallies` array.

**G2. Results overview screen**

- Depends on: G1, F1
- Description: Within the admin panel, add a "Results" tab/view that lists every question with a one-line summary: question text, total responses, and current leading participant (per Section 6a). Clicking a question opens the detail view (G3).
- Acceptance criteria:
  - Given at least one question has responses, when the Results tab loads, then each question appears as a row showing its total response count and the name currently in the lead.
  - Given a question has zero responses yet, when shown in the overview, then it displays "No responses yet" instead of a leader name.

**G3. Results detail view (per-question breakdown)**

- Depends on: G1
- Description: Clicking a question in the overview shows a horizontal bar per participant, sorted by vote count descending, each labeled with name, count, and percentage, per the design in Section 6a. Participants with zero votes for that specific question are collapsed into a single "+N others with 0 votes" line rather than each getting their own empty bar.
- Acceptance criteria:
  - Given a question with 3 participants having votes and 12 with none, when the detail view renders, then the 3 with votes appear as individual sorted bars and the other 12 are summarized in a single collapsed line.
  - Given the admin is viewing one question's detail, when they navigate back, then they return to the overview screen (G2) without a full page reload.

**G4. CSV export of results**

- Depends on: G1, F2
- Description: Implement `GET /api/admin/export` (Section 5): produces a CSV with one row per question and one column per participant (or a simpler long-format CSV with columns `question, participant, votes, percent` — pick whichever is simpler to implement correctly) covering all active questions' current tallies. The admin panel's dashboard and/or Results tab includes a button that triggers this download directly in the browser.
- Acceptance criteria:
  - Given results exist for at least 2 questions, when `/api/admin/export` is called with a valid admin key, then the response is a valid CSV file (parses cleanly in a spreadsheet app) containing every active question's tallies.
  - Given the admin clicks the "Export CSV" button in the panel, when clicked, then the browser downloads the file directly (no separate page navigation required).

---

### Epic H — Deployment

**H1. Environment configuration**

- Depends on: A3, F0
- Description: Document required environment variables (`PORT`, `ADMIN_SECRET`) in a `.env.example` file; server reads them via `process.env` (use `dotenv` package in development only). Remind the product owner, in the same doc, to keep their real `/admin/<token>` URL private (share only via direct message, never post it in the group chat).
- Acceptance criteria:
  - Given a `.env` file with `PORT` and `ADMIN_SECRET` set, when the server starts, then it uses those values instead of hardcoded defaults.

**H2. Process management setup**

- Depends on: H1
- Description: Add a `README.md` section (or `DEPLOY.md`) with exact commands to install `pm2` globally, start the app with `pm2 start server.js --name verdict`, and configure `pm2 startup`/`pm2 save` so it survives VPS reboots.
- Acceptance criteria:
  - Given a fresh VPS with Node installed, when the documented commands are followed in order, then the app is reachable on the configured port and restarts automatically after a VPS reboot.

**H3. Reverse proxy + HTTPS (Nginx + Let's Encrypt)**

- Depends on: H2
- Description: Document (not necessarily automate) an Nginx server block that proxies the domain/subdomain to the Node app's port, plus `certbot` usage for a free TLS certificate.
- Acceptance criteria:
  - Given the documented Nginx config is applied and `certbot` run, when the site's domain is visited over `https://`, then it loads the app with a valid certificate (no browser warning).

**H4. Backup routine**

- Depends on: H2
- Description: Document a simple cron entry that copies `db/poll.db` to a timestamped backup file/location on a daily schedule.
- Acceptance criteria:
  - Given the documented cron entry is installed, when 24 hours pass, then a new timestamped backup copy of `poll.db` exists in the backup location.

---

## 9. Suggested Build Order

1. Epic A (scaffolding) → Epic B (database) → Epic C (public API) — these unlock everything else and have no UI dependency, so an AI agent can build and test them purely via `curl`/API calls before any frontend exists.
2. Epic D (frontend core flow, D0–D10) — can begin once C1–C4 exist; D1 (static shell) can actually start in parallel with B/C since it has no data dependency. D9 and D10 are additive conveniences and can slot in any time after D3–D5 exist.
3. Epic E (polish, including avatar initials and milestone toasts) — after D is functionally complete.
4. Epic F (admin, F0–F5) — can be built in parallel with D/E since it only depends on B3; needed before real content can be seeded without touching the database directly.
5. Epic G (results, G1–G4) — required; build after F1–F4 since the results tab and CSV export live inside the same admin panel.
6. Epic F6 (admin dashboard home screen) — build last among the admin stories since it depends on both F5 (nav/shell) and G1 (tally data it summarizes).
7. Epic H (deployment) — final step, after F and G are done (so real questions/participants can be seeded, and results checked, on the live VPS via the admin panel rather than manual SQL).

## 10. Definition of Done (applies to every story above)

- Given a story's acceptance criteria, when tested manually or via a quick script, then all criteria pass.
- Given the change, when the app is restarted, then no console errors appear on server start or on page load in the browser console.
- Given the story touches the database, when re-run against an already-seeded database, then it does not throw or duplicate data (idempotency).

---

## 11. Working Autonomously & Version Control

This project is meant to be built with **minimal back-and-forth** with the product owner. The implementer (human or AI agent) should default to deciding and proceeding rather than pausing to ask, per the rules below.

### Autonomy rules

- If a detail is ambiguous, pick the simplest reasonable option that satisfies the story's acceptance criteria, implement it, and record the choice in a `DECISIONS.md` file at the project root (one line per decision: what was ambiguous, what was chosen, why).
- Only stop and ask the product owner a question if a story's acceptance criteria are genuinely impossible to satisfy as written, or a choice would be costly/irreversible to change later (e.g. picking the wrong database engine, not "which shade of blue"). Everything else: decide and move on.
- Do not ask for permission to proceed to the next story once the current one's acceptance criteria pass — continue automatically down the build order in Section 9.

### Commit discipline

- The repository must be a git repo from A1 onward (see A1's updated acceptance criteria).
- **Commit after every completed story** (or, for very small/tightly coupled stories, a small cluster of them) — never batch an entire epic into one commit. Frequent, small, working commits are required, not optional polish.
- Every commit message must reference the story ID(s) it completes and briefly say what changed, using this format:

  ```
  <story-id>: <short imperative description>

  <optional 1-3 line body: anything non-obvious, e.g. a DECISIONS.md entry it relates to>
  ```

  Examples:
  - `C3: implement POST /api/answer with upsert on (voter_id, question_id)`
  - `D9: add live name-filter input above options grid`
  - `F6: add admin dashboard with stat row, activity feed, quick actions`

- A commit should leave the app in a working state (server starts, no broken imports) — don't commit half-finished code that breaks the app, even mid-story; break the story into smaller committable steps if needed.
- After each **epic** completes, update `TASK_TRACKER.md`'s "Current Focus" section and make one additional commit if the tracker update itself wasn't already folded into the last story's commit.
- Never force-push or rewrite history on shared/pushed branches. Regular sequential commits on the working branch are sufficient — no need for squashing or rebasing workflows for a project this size.

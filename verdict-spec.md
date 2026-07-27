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

## 12. Version 2 — Review Findings, Mobile-First Redesign, Multi-Board Support, Deployment Update

This section was added after reviewing the actual implementation at `github.com/IamHaque/verdict`. It supersedes nothing above — Epics A–H remain accurate for what's already built — but adds required fixes and new capability on top of it. Treat these as new epics to build in the existing repo, in the order presented, same Given/When/Then / commit discipline as Section 11.

### Confirmed review findings

- **Bug:** `views/admin.html` toggles a `hidden` class via JS (`classList.add('hidden')`/`remove('hidden')`) on the Results overview/detail containers, but its `<style>` block never defines `.hidden { display: none; }` (unlike `public/styles.css`, which does). Result: clicking into a question's detail loads the data but never visually swaps the view. Fixed in Epic I.
- **Mobile UX gap:** the Back/Next nav sits in normal document flow after the options grid rather than fixed to the viewport, so on a 15+-option question the voter must scroll past every option to reach "Next," every single question. The progress bar isn't sticky either. Addressed in Epic J.
- **Visual identity:** one flat indigo accent on white cards, system fonts, hover-only interaction states (which don't serve touch well) — reads as a generic admin template rather than something with character. Addressed in Epic J.
- **Architecture gap:** the current data model supports exactly one global set of participants/questions — there's no way for the admin to run more than one distinct question board (e.g. one for a friend group, a separate one for a work team), each with its own participants, questions, stats, and shareable link. Addressed in Epic K.
- **Deployment:** current `DEPLOY.md` only documents bare-VPS + pm2 + Nginx. Adding a container-based path makes the app portable across any host that runs Docker, in addition to the existing VPS path. Addressed in Epic L.
- **Non-blocking note:** `DECISIONS.md` shows `better-sqlite3` was swapped for `sql.js` because native compilation wasn't available in the build sandbox. It persists correctly (writes to disk after every mutation), so there's no data-loss risk — just marginally less efficient than a native driver. Not required to change; Epic L1 notes it as an optional revert since a Docker build environment can always compile native dependencies.

---

### Epic I — Bug Fixes

**I1. Fix Results tab overview/detail visibility toggle**

- Depends on: G2, G3
- Description: Add `.hidden { display: none; }` to the `<style>` block in `views/admin.html`, matching the convention already used in `public/styles.css`.
- Acceptance criteria:
  - Given the admin is on the Results tab overview, when they click a question row, then the overview is visually hidden and the detail view becomes visible — not both shown at once.
  - Given the admin is viewing a question's detail, when they click "Back to overview," then the detail view is hidden and the overview reappears.

---

### Epic J — Mobile-First & Visual Redesign

**J1. Sticky bottom action bar (voter site)**

- Depends on: D5
- Description: Move the Back/Next nav row into a bar fixed to the bottom of the viewport (`position: fixed; bottom: 0`), respecting iOS safe-area insets (`padding-bottom: env(safe-area-inset-bottom)`), so it's reachable without scrolling regardless of option count. Add bottom padding to the scrollable content area equal to the bar's height so options are never obscured behind it.
- Acceptance criteria:
  - Given a question with 15 options on a 375px-wide viewport, when the voter scrolls to the bottom of the options list, then the Next button is still visible and tappable without further scrolling.
  - Given the fixed bar is showing, when content scrolls behind it, then no option button is ever hidden underneath it.

**J2. Sticky top progress bar**

- Depends on: D6
- Description: Make the progress bar container `position: sticky; top: 0` with a solid background so it stays visible while scrolling through a long options list.
- Acceptance criteria:
  - Given the voter has scrolled partway down a long options list, when the scroll position changes, then the progress bar and "Question X of N" label remain visible at the top at all times.

**J3. Replace hover-reliant states with tap/active feedback**

- Depends on: D4
- Description: Audit all interactive elements (option buttons, nav buttons, jump dots) and add a clear `:active` state distinct from `:hover`, so touch users get immediate visual feedback on tap. Ensure no lingering hover-style highlight sticks after a tap on touch browsers.
- Acceptance criteria:
  - Given a touch device, when an option button is tapped, then it visibly responds (e.g. brief scale/color change) on the tap itself, not only after the network round-trip completes.
  - Given a button is tapped and released on a touch device, then no lingering hover-style highlight remains stuck on it.

**J4. Visual identity refresh**

- Status note: **superseded by Epic M (Section 13)** — a fuller design system and redesign replaces this story's scope. Skip this story and implement M0–M2 instead.
- Depends on: E3
- Description: ~~Move beyond a single flat accent on white cards...~~ See Epic M.
- Acceptance criteria: See Epic M.

**J5. Single-column options by default on phones**

- Depends on: D3, E1
- Description: Widen the breakpoint at which the options grid drops to a single column — most phones under ~600px width should show one option per row (full width, larger touch target, easier to read) rather than 2 columns.
- Acceptance criteria:
  - Given a 390px-wide viewport, when a question with 15 options renders, then options appear in a single column, not two.

---

### Epic K — Multi-Board Support

_Scope decision:_ boards are managed under the **same single admin secret** (not separate per-admin secrets) — one admin can create and manage any number of distinct boards, each with its own participants, questions, stats, and public link. This satisfies "different questionnaires, not just one question set" without the added complexity of a full multi-tenant account system; if fully separate admins (each unable to see the others' boards) is genuinely needed later, that's a bounded future extension (an `admin_accounts` table with per-account secrets) and not required now.

**K1. Boards table + data migration**

- Depends on: B1
- Description: Add a `boards` table (`id, name, slug UNIQUE, created_at, active`). Add `board_id INTEGER NOT NULL REFERENCES boards(id)` to `participants`, `questions`, and `voter_progress` (composite key becomes `(voter_id, board_id)`). Write a one-time migration: if no boards exist yet, create a single default board and assign all existing participants/questions/voter_progress rows to it, so any already-shared voter link and existing data keep working.
- Acceptance criteria:
  - Given an existing database with participants/questions/responses from before this change, when the migration runs, then a default board is created and all existing rows are assigned to it, with row counts unchanged.
  - Given a fresh database with no prior data, when initialized, then no default board is auto-created — only created when the admin explicitly adds one.

**K2. Admin endpoints: list & create boards**

- Depends on: K1, F2
- Description: `GET /api/admin/boards` (list all boards with name, slug, question count, participant count, total responses) and `POST /api/admin/boards` (`{ name }`, auto-generates a unique URL-safe slug from the name, with a disambiguating suffix on collision).
- Acceptance criteria:
  - Given the admin POSTs `{name: "Friend Group Poll"}`, when the board is created, then a new row appears in `boards` with a unique slug derived from the name.
  - Given two boards would generate the same slug, when the second is created, then a suffix is appended so both remain unique.

**K3. Scope existing admin endpoints to a board**

- Depends on: K1, K2
- Description: Update `/api/admin/participants`, `/api/admin/questions`, `/api/admin/dashboard`, `/api/admin/results*`, `/api/admin/export` to be nested under a board, e.g. `/api/admin/boards/:boardId/participants`, and filter all queries by that `boardId`.
- Acceptance criteria:
  - Given two boards each with their own participants, when `/api/admin/boards/1/participants` is called, then only board 1's participants are returned.
  - Given a request specifies an invalid or missing `boardId`, when received, then the server responds with a clear 404.

**K4. Board-scoped public voter site**

- Depends on: K1, C1–C4
- Description: Replace the unscoped public routes with board-scoped ones: `GET /vote/:slug` serves the voter SPA; `GET /api/board/:slug/questions`, `GET /api/board/:slug/progress/:voterId`, `POST /api/board/:slug/answer`, `POST /api/board/:slug/progress`. The `localStorage` voterId key becomes namespaced per board (e.g. `voterId:<slug>`) so one browser can hold independent progress across multiple boards.
- Acceptance criteria:
  - Given two different board slugs, when a voter completes board A, then their progress on board B (visited separately) is entirely independent.
  - Given the old bare `/` route is visited after this change, when handled, then it redirects to the default migrated board's `/vote/:slug` (from K1) rather than 404ing, so any link already shared in the group chat keeps working.

**K5. Admin panel: Boards list as the new top-level view**

- Depends on: K2, F6
- Description: Add a "Boards" screen shown first when the admin opens their secret URL, above the existing Dashboard/Manage/Results tabs. Lists every board with name, question/participant counts, and total responses, plus a "+ New board" action. Clicking a board opens the existing Dashboard/Manage/Results tabs scoped to it, with a "‹ All boards" link back and a "Copy voter link" action using that board's own `/vote/:slug`.
- Acceptance criteria:
  - Given the admin has 3 boards, when the secret URL is opened, then all 3 are listed with their own stats before any single board's detail view shows.
  - Given the admin is inside a board's view, when they click "‹ All boards," then they return to the Boards list without a full page reload.
  - Given the admin clicks "Copy voter link" from inside a specific board, when clicked, then the copied URL is that board's own `/vote/:slug`, not a generic one.

---

### Epic L — Deployment: VPS + Container-Portable Packaging

**L1. Dockerfile**

- Depends on: A2, B1
- Description: Add a `Dockerfile`: minimal Node base image, install dependencies, copy the app, run `db/init.js` on first boot if the DB file doesn't exist, start the server. Add `.dockerignore` excluding `node_modules`, `.git`, `*.db`. (Optional, non-blocking: since a Docker build environment can always compile native dependencies, this is a reasonable point to revert `sql.js` back to `better-sqlite3` for better performance — not required, purely an option.)
- Acceptance criteria:
  - Given the Dockerfile, when `docker build` is run, then it completes successfully and produces a runnable image.
  - Given the built image, when run with `PORT` and `ADMIN_SECRET` env vars supplied, then the app is reachable on the mapped port with the admin panel accessible via the configured secret.

**L2. docker-compose with a persisted volume**

- Depends on: L1
- Description: Add `docker-compose.yml` mapping a host volume to the container's `db/` directory (so the SQLite file survives container recreation), mapping the configured port, and reading `PORT`/`ADMIN_SECRET` from a `.env` file via `env_file`.
- Acceptance criteria:
  - Given `docker compose up -d` with a valid `.env`, when the container starts, then the app is reachable and the database file appears at the mounted host path.
  - Given the container is stopped and recreated (`docker compose down && docker compose up -d`), when it restarts, then previously stored data is still present, proving the volume persisted it.

**L3. Updated DEPLOY.md covering both paths**

- Depends on: L2, H2, H3, H4
- Description: Rewrite `DEPLOY.md` to present two clearly separated paths: (a) the existing bare-VPS + pm2 + Nginx approach (keep as-is), and (b) the new Docker/Compose approach for a portable, host-agnostic deployment — both still fronted by Nginx + certbot for HTTPS, since that part is identical either way.
- Acceptance criteria:
  - Given a fresh VPS, when either documented path is followed in order, then the app ends up reachable over HTTPS via the domain, with data persisted across restarts.

### Suggested build order for Version 2

1. Epic I (bug fix) — trivial, do first.
2. Epic K (multi-board) — foundational data/API change; everything in J can technically proceed in parallel since it's presentation-only, but doing K's data-layer stories (K1–K4) before heavy frontend polish avoids re-touching the same files twice.
3. Epic J (mobile-first & visual redesign) — apply once K's board-scoped routes are in place, so the redesigned frontend is built against the final API shape.
4. Epic L (deployment) — last, once the app's final feature set (multi-board + redesign) is stable.

---

## 13. Version 2 Continued — Full UI/UX Redesign (Epic M)

### Product rationale

Right now Verdict works, but it looks like an unstyled admin template — one indigo accent, system fonts, flat white cards. Nothing about it says "Verdict." Since this app is inherently a little playful (it exists to answer "who's most likely to..." among friends), the visual identity should carry some of that personality, not read like an internal tools dashboard.

**Direction:** lean into the name. "Verdict" suggests a lighthearted courtroom/judgment framing — casting a vote _is_ rendering a verdict. That gives us a natural, ownable visual language (ink, paper, a wax-seal gold, a stamp/gavel motif for the "select an answer" moment) instead of a generic SaaS blue. It's a small amount of theming, applied consistently, not a gimmick layered on top — every screen (voter and admin) should feel like it belongs to the same product.

This epic defines the design system once (M0) and then applies it everywhere: the voter flow (M1–M2), the admin panel (M3), and the states that currently don't have any real design at all — empty, loading, and error states (M4–M6) — plus a small identity/iconography pass (M7) and an optional dark mode (M8).

**This supersedes J4** (the earlier "visual identity refresh" story) — implement M0–M2 instead of J4. J1/J2/J3/J5 (sticky nav, sticky progress bar, tap states, single-column mobile) remain as-is; they're structural/mechanical fixes this epic builds its visual polish on top of, not in conflict with it.

---

### M0. Design system foundation

- Depends on: None (can start immediately, in parallel with Epic K)
- Description: Create a `DESIGN.md` at the project root documenting the design tokens below, and implement them as CSS custom properties shared across `public/styles.css` and `views/admin.html` (extract admin's inline `<style>` tokens to match the same `:root` values, so both surfaces draw from one source of truth). No design decisions should be improvised ad hoc in later stories — everything traces back to this file.

**Color palette:**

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

**Typography:**

- Display/heading font (question text, screen titles, the "Verdict" wordmark): **Fraunces** (Google Fonts, variable serif — has real character without being stuffy). Fallback stack: `Georgia, 'Times New Roman', serif`.
- Body/UI font (buttons, labels, option names, admin panel chrome): **Inter** (Google Fonts). Fallback stack: the existing system font stack.
- Loaded via a single Google Fonts `<link>` — no build step required.

**Motion:**

- Standard interaction transitions: 150–200ms ease-out.
- Screen-level transitions (question-to-question): 250–300ms.
- Selection feedback ("stamp" animation, see M2): ~250ms with a slight overshoot (`cubic-bezier(0.34, 1.56, 0.64, 1)`), evoking a stamp landing rather than a linear fade.

**Iconography:** a small set of hand-drawn inline SVGs (not an external icon library dependency) — a gavel mark for the wordmark, a checkmark-in-a-stamp shape for selection/completion, simple line icons for empty states (see M7).

- Acceptance criteria:
  - Given `DESIGN.md`, when inspected, then it lists every token above with its exact value and where it's used.
  - Given `public/styles.css` and `views/admin.html`, when their `:root` variables are compared, then both define identical values for every shared token (single source of truth, no drift between voter site and admin panel).
  - Given the Google Fonts link is added, when the page loads, then Fraunces renders on question text/headings and Inter renders on body/UI text, with the documented fallback stacks applying correctly if the font fails to load.

### M1. Redesign the voter-facing flow shell

- Depends on: M0, J1, J2, J5
- Description: Re-skin the welcome screen, question card, options grid, and nav bar using M0's tokens: `--paper` background, `--card` surfaces with a slightly warmer shadow, question text set in Fraunces at a larger, more confident size than the current 1.25rem, `--gold`/`--gold-light` for the selected-option state (replacing the current indigo), and the sticky bottom nav bar (from J1) styled as a solid `--ink` bar with a `--gold` primary "Next" button so it reads as a clear, grounded action zone rather than floating chrome.
- Acceptance criteria:
  - Given any voter screen (welcome, question, completion), when inspected, then no indigo (`#6366f1`) or prior generic tokens remain — all colors trace to M0's palette.
  - Given a question is displayed, when compared to the current implementation, then the question text is visually the clear focal point of the screen (larger, serif, more prominent than surrounding UI chrome).
  - Given the redesign is applied, when checked against E1 (responsive) and J1/J2/J3/J5 (mobile mechanics), then none of those requirements regress.

### M2. Selection & completion micro-interactions ("the verdict")

- Depends on: M1
- Description: Replace the current plain highlight-on-select with a brief "stamp" animation — on tap, the chosen option's border/fill animates in with the overshoot easing from M0, evoking a stamp landing rather than a static color swap. Redesign the completion screen around the "verdict" framing: heading copy becomes something like "The verdict is in," using the stamp/checkmark icon from M0 in `--gold`/`--success` rather than the current generic green circle, with the same understated-not-overdone principle from Section 6 (one clear animated beat, not a confetti burst).
- Acceptance criteria:
  - Given a voter taps an option, when the tap registers, then the stamp animation plays once on that option (not on previously selected options), completing within roughly 250ms.
  - Given the voter reaches the completion screen, when it renders, then it uses the redesigned copy and icon rather than the current plain checkmark-in-a-circle.
  - Given the same completion screen is revisited (e.g. reopening a completed board's link), when it renders, then the animation plays once per visit, not repeatedly/distractingly on every re-render.

### M3. Redesign the admin panel to match

- Depends on: M0, K5 (Boards list becomes the entry point being restyled)
- Description: Re-skin the Boards list, Dashboard, Manage, and Results tabs with the same tokens and typography as the voter site — currently the admin panel is visually disconnected from the voter-facing app (different implicit palette, no shared type scale). Header area (currently plain `<h1>Verdict Admin</h1>`) becomes a `--ink` bar with the gavel wordmark from M0/M7, matching the voter site's nav bar treatment. Stat cards, result bars, and list rows all adopt `--gold` as the single accent instead of the current indigo.
- Acceptance criteria:
  - Given the admin panel and voter site are viewed side by side, when compared, then they are visibly the same product — shared color tokens, shared typography, consistent corner-radius/shadow scale.
  - Given the Results detail bar chart (existing `.result-detail-bar`), when re-skinned, then bars use `--gold` and the surrounding layout otherwise keeps its current information density (no functional regression to G1–G4).

### M4. Empty states

- Depends on: M3, K5, F5
- Description: Design and implement a real empty state (not a blank or broken-looking screen) for each of: the Boards list with zero boards ("Create your first board" with a prominent action), the Manage tab with zero participants or zero questions, the Results tab with zero responses recorded yet, and the Dashboard's activity feed with no activity yet (already partially covered by F6's "No activity yet" text — extend it with the same visual treatment as the others, e.g. a small icon + one-line message, rather than plain text alone).
- Acceptance criteria:
  - Given a brand-new admin with no boards yet, when the secret URL is opened, then a designed empty state appears (icon + message + a clear "Create board" action), not a blank list.
  - Given a board with zero questions, when the Manage tab is opened, then the questions section shows a designed empty state prompting the admin to add one, rather than an empty list with no explanation.
  - Given a board with zero responses yet, when the Results tab is opened, then it shows a designed "No responses yet" state rather than an empty results list.

### M5. Loading states

- Depends on: M1, M3
- Description: Replace blank-screen flashes while data loads with a lightweight branded loading treatment: on the voter site, a simple pulsing placeholder card in place of the question card while `GET /api/board/:slug/questions` resolves; on the admin panel, skeleton placeholder rows for stat cards, participant/question lists, and results while their respective fetches resolve.
- Acceptance criteria:
  - Given a slow network connection, when the voter site is loading its first question, then a placeholder card is visible immediately (not a blank white screen) until real content replaces it.
  - Given the admin Dashboard is loading, when its data fetch is in flight, then skeleton placeholders appear in the stat row rather than empty space, and are replaced by real numbers once the fetch resolves.

### M6. Error / edge states

- Depends on: M1, K4, F1
- Description: Design real, on-brand pages for: (a) a voter visiting an invalid or deactivated board slug (currently would be an unstyled 404 or broken fetch) — show a friendly "This board doesn't exist or isn't active" message, not a raw error; (b) a network failure while submitting an answer — show an inline "Couldn't save your answer, tap to retry" affordance rather than failing silently (currently `POST /api/answer` failures aren't surfaced to the voter at all); (c) an invalid admin secret URL, which per F1 already correctly returns a generic 404 — leave that behavior as-is (deliberately unstyled/uninformative, per F1's security rationale), this story only covers (a) and (b).
- Acceptance criteria:
  - Given a voter visits `/vote/:slug` for a slug that doesn't exist or is inactive, when the page loads, then a designed, friendly message is shown instead of a raw error or blank page.
  - Given `POST /api/answer` fails (e.g. simulated network error), when the failure occurs, then the voter sees a visible retry affordance and their selection is not silently lost — tapping retry resubmits the same answer.

### M7. Iconography & wordmark

- Depends on: M0
- Description: Produce the small inline-SVG icon set referenced in M0 (gavel wordmark mark, stamp/checkmark for selection and completion, 3–4 simple line icons for the empty states in M4) and apply the wordmark consistently in both the voter site's header/welcome screen and the admin panel's header bar (M3), replacing the current plain text "Verdict" / "Verdict Admin" headings.
- Acceptance criteria:
  - Given the voter site and admin panel headers, when compared, then both show the same wordmark treatment (icon + "Verdict" text), not plain unstyled text in one place and none in the other.
  - Given the empty states from M4, when rendered, then each uses one of this story's line icons rather than being text-only.

### M8. Dark mode (optional)

- Depends on: M0, M1, M3
- Description: Add a dark variant of the M0 token set (e.g. `--ink` and `--paper` swap roles, `--gold` stays roughly the same for brand consistency) applied via `prefers-color-scheme: dark` automatically, with no manual toggle required for v1 of this story (a manual toggle can be a later addition if wanted). This is lower priority than M0–M7 — build it only after the rest of Epic M is done, and treat it as skippable if time is short.
- Acceptance criteria:
  - Given a device/browser set to dark mode, when the voter site or admin panel is opened, then the dark token variant applies automatically and all text remains readable (sufficient contrast against the dark background).
  - Given a device/browser set to light mode, when the same pages are opened, then the standard M0 light palette applies, unchanged from M0–M7's other stories.

### Suggested build order for Epic M

M0 → M1 → M2 → M3 → M4 → M5 → M6 → M7, with M8 last and optional. M0 must come first since every other story consumes its tokens. M1–M2 (voter site) and M3 (admin) can be split across two build tracks in parallel once M0 is done, since they touch different files (`public/` vs `views/admin.html`) and don't depend on each other.

---

## 14. Version 2 Review — Critical Fixes, Process Corrections, CSS Consistency (Epics N & O)

This section follows a hands-on review of the actual deployed v2 code — not just the tracker's "Done" status. The tracker showed 63/64 stories complete; that did not mean 63/64 stories were bug-free. The findings below were confirmed by cloning the repo, installing it, and running it directly (including simulating an upgrade of an already-running production deployment), not just reading the source.

### Review findings summary

**Critical — will break the live site:** the app currently deployed on your VPS is still on the pre-multi-board schema. `db/index.js`'s queries now require the `boards` table and `board_id` columns everywhere. The migration that adds them (`db/migrate.js`) only runs automatically via the standalone `node db/init.js` CLI script — **`server.js` itself never calls it on startup.** Reproduced directly: built a database on the old schema, started the new server exactly as `pm2 restart verdict` would, and every request to `/` returned a raw `500` (`Error: no such table: boards`). The fix (`node db/init.js`) works and is safe/idempotent — it's just never documented as a required upgrade step, and the Docker path (whose container `CMD` happens to run `db/init.js` before every start) is accidentally immune while the bare-VPS/pm2 path — the one actually in production — is not.

**Bug, not just missing docs:** `public/app.js` binds two competing click handlers to the same `#error-retry-btn` element — an unconditional `addEventListener` calling `location.reload()`, plus a `.onclick =` assignment (in two separate code paths) redirecting to `/`. Both fire on the same click. This is the fingerprint of the invalid-board error screen being wired up without ever actually being clicked and tested.

**Process discipline:** `DECISIONS.md` has exactly one entry, dated to v1. Nothing was logged across the entire multi-board, redesign, or deployment scope, despite several genuine judgment calls being made along the way. Separately, `M0` (the foundational design-system story every other Epic-M story depends on) never got its own commit — it was folded silently into the `M1+M3` commit, in violation of Section 11's explicit "never batch — one commit per story" rule.

**CSS consistency — the design system isn't as systematic as it claims:**

- `views/admin.html`'s `:root` is missing `--shadow-lg` entirely (present in `public/styles.css`), and its dark-mode override never adjusts shadows for a dark background — this directly fails M0's own "identical tokens in both files" acceptance criterion.
- J3 (wrapping `:hover` rules in `@media (hover: hover)` so touch devices don't get stuck highlight states) was applied **only to the voter site.** `views/admin.html` has 6 unguarded `:hover` rules and zero of them are touch-guarded. One voter-site rule was also missed: `#nav-row .btn:hover` — the Back/Next buttons, tapped on every question.
- Two of those unguarded admin hover rules (`.board-row:hover`, `.result-row:hover`) also change `margin`/`padding` on hover, visibly shifting the row's size/position — compounded by the missing touch guard, since a stuck hover leaves the row visibly resized after a tap.
- The "corner-radius scale" M3 claims doesn't functionally exist: `DESIGN.md` defines one `--radius: 12px` token, but real border-radius values are hardcoded magic numbers throughout (10px, 8px, 4px) with no documented relationship to it.
- `#app` is declared in three separate rule blocks in `public/styles.css`, one of which redundantly repeats a `padding-bottom` value already set unconditionally elsewhere. Three separate single-selector `@media (hover: hover)` blocks could be one. No z-index scale exists (values `10`, `10`, `100`, `1000` chosen ad hoc, coincidentally overlapping in two cases).
- The admin panel has zero responsive/mobile breakpoints anywhere besides dark mode.

---

### Epic N — Critical Production & Bug Fixes

**N1. Self-healing schema migration on every server startup**

- Depends on: K1
- Description: Move the `migrate()` call into `db/index.js`'s `init()` function (already invoked by `server.js` on every startup via `await db.init()`), rather than leaving it reachable only through the separate `db/init.js` CLI script. This makes the bare-VPS/pm2 path self-healing exactly like the Docker path already accidentally is.
- Acceptance criteria:
  - Given a database on the pre-multi-board schema, when `server.js` is started directly (not via the `db/init.js` script), then migration runs automatically before the server accepts requests, and `GET /` succeeds instead of throwing "no such table: boards".
  - Given a database already on the current schema, when the server starts, then the migration check runs, makes no changes, and adds no meaningful startup delay.

**N2. Document the upgrade path in DEPLOY.md**

- Depends on: N1
- Description: Add an explicit "Upgrading an existing deployment" section to DEPLOY.md for both paths, stating that schema migrations now run automatically on startup (per N1) and no manual step is required — so an operator isn't left guessing.
- Acceptance criteria:
  - Given DEPLOY.md, when read, then it contains a section explicitly covering upgrading an already-running deployment, distinct from first-time setup.

**N3. Fix duplicate/conflicting retry-button handlers**

- Depends on: M6
- Description: In `public/app.js`, consolidate the invalid-board error screen's navigation to a single intentional handler (redirect to `/`), and give the separate answer-submission-failure retry (M6's other error case) its own distinct element/id and handler — the two currently share `#error-retry-btn`, causing both a `location.reload()` and a redirect-to-`/` to fire on one click.
- Acceptance criteria:
  - Given the invalid-board error screen, when its button is clicked, then exactly one navigation action occurs.
  - Given an answer submission fails and the retry toast appears, when its retry action is clicked, then it resubmits the same answer, via a handler entirely separate from the invalid-board screen's button.

**N4. Retroactive DECISIONS.md entries + reinforced discipline**

- Depends on: None
- Description: Add DECISIONS.md entries for judgment calls already made silently during the v2 build (at minimum: single-admin/multi-board scoping, slug collision suffix format, dark-mode-only/no-manual-toggle choice, retry-affordance design). Going forward, log each ambiguous call the moment it's made, not retroactively.
- Acceptance criteria:
  - Given DECISIONS.md, when reviewed, then it contains at least one entry for each judgment call made across Epics K, L, and M, in the same format as the existing A2 entry.

---

### Epic O — CSS Consistency & Design System Enforcement

**O1. Fix design-token parity between voter site and admin panel**

- Depends on: M0
- Description: Add the missing `--shadow-lg` token and dark-mode shadow overrides to `views/admin.html` so both files' `:root` and dark-mode blocks are identical. Where practical, extract to one genuinely shared token source (e.g. both pages linking a small shared `tokens.css`) instead of two independently-maintained copies that can drift again.
- Acceptance criteria:
  - Given both files' token blocks (light and dark), when diffed, then every token in one is present in the other with the same value.
  - Given the admin panel in dark mode, when a card's shadow is inspected, then it's a dark-mode-appropriate value, not the light-mode value applied against a dark background.

**O2. Extend the tap/hover touch fix (J3) to the admin panel**

- Depends on: J3
- Description: Wrap all of `views/admin.html`'s `:hover` rules (`.tab`, `.back-link`, `.btn`, `.board-row`, `.result-row`) in `@media (hover: hover)`, matching the pattern already used in `public/styles.css`.
- Acceptance criteria:
  - Given `views/admin.html`, when inspected, then no bare `:hover` selector exists outside an `@media (hover: hover)` block.
  - Given a touch device taps a board or result row, when the tap ends, then no hover-tinted background remains stuck on it.

**O3. Remove layout-shifting hover states on list rows**

- Depends on: O2
- Description: `.board-row:hover` and `.result-row:hover` currently change `margin`/`padding` on hover, visibly resizing the row. Replace with a hover treatment that doesn't alter box-model dimensions (background-color change only, or a non-reflowing `transform`).
- Acceptance criteria:
  - Given a board or result row on a device with real hover, when hovered, then only non-layout-affecting properties change — no margin/padding/width shift.

**O4. Establish and apply a real corner-radius scale**

- Depends on: M0
- Description: Define an explicit scale (e.g. `--radius-sm: 8px`, `--radius-md: 12px`, `--radius-lg: 16px`) in both stylesheets, and replace every hardcoded radius value with the matching variable.
- Acceptance criteria:
  - Given both stylesheets, when searched for `border-radius` declarations, then every value references a `--radius-*` variable — no bare pixel numbers outside the `:root` definitions.

**O5. Consolidate duplicate `#app` rule and redundant hover-guard blocks**

- Depends on: None
- Description: Merge `public/styles.css`'s three separate `#app` rule blocks into one base rule plus, if genuinely needed, one media-query override — without repeating identical property values across blocks. Consolidate the three separate single-selector `@media (hover: hover)` blocks into one.
- Acceptance criteria:
  - Given `public/styles.css`, when searched for `#app`, then it appears in at most two rule blocks with no duplicated property values between them.
  - Given the file, when searched for `@media (hover: hover)`, then all touch-guarded rules are in a single consolidated block.

**O6. Fix the missed unguarded hover rule on the voter site's nav bar**

- Depends on: J3
- Description: `#nav-row .btn:hover:not(:disabled)` was missed when J3 wrapped other voter-site hover rules. Wrap it the same way.
- Acceptance criteria:
  - Given a touch device taps "Next," when the tap ends, then no stuck hover-tinted border remains on the button.

**O7. Introduce a documented z-index scale**

- Depends on: M0
- Description: Document an explicit small z-index scale in `DESIGN.md` (e.g. sticky chrome: 10, toasts: 100) and align both stylesheets to it, replacing the current ad hoc values.
- Acceptance criteria:
  - Given `DESIGN.md`, when read, then it documents the z-index scale and which elements use which tier.
  - Given both stylesheets, when their z-index values are checked, then every fixed/sticky element matches its assigned tier.

### Suggested build order for Epics N & O

1. N1 first — production-critical, do immediately, before anything else in this section.
2. N2, N3, N4 alongside/immediately after N1.
3. O1 (token parity) — foundational for the rest of the CSS pass.
4. O2, O3, O6 together — same touch/hover consistency theme, overlapping files.
5. O4, O5, O7 — structural cleanup, lowest urgency, do last.

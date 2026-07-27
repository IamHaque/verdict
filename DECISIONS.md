# Decisions

## K — Single-admin multi-board scoping

- **What was ambiguous:** Epic K introduces per-board scoping for participants, questions, and results. The natural question is whether each board should have its own admin secret (full multi-tenant isolation) or share one.
- **Chosen approach:** All boards share a single `ADMIN_SECRET`. Any admin who holds the secret URL can create and manage any number of boards.
- **Why:** The product owner runs a single group — the use case is "multiple questionnaires for the same group," not "multiple unrelated groups each with their own admin." Full multi-tenant isolation (per-board secrets) would be a larger, separate feature if someone genuinely needs it later.
- **Impact on the spec:** Documented in Epic K's scope decision block.

## K2 — Slug collision suffix format

- **What was ambiguous:** When two boards would generate the same URL slug (e.g. "Work Poll" and "work poll" both → "work-poll"), the collision resolution format wasn't specified.
- **Chosen approach:** Append `-1`, `-2`, etc. (e.g. `work-poll-1`, `work-poll-2`) using a simple while-loop check against existing slugs.
- **Why:** Numeric suffix is the simplest unambiguous format. No special characters, easy to read/type. The incrementing counter is only visual — the collision check queries the database each time so it works correctly even with gaps or deletions.

## M8 — Dark mode: automatic only, no manual toggle

- **What was ambiguous:** M8 says dark mode is "lower priority" and "skippable if time is short," and specifies `prefers-color-scheme: dark` for automatic switching. It doesn't explicitly rule out a manual toggle for v1.
- **Chosen approach:** Dark mode applies automatically via `@media (prefers-color-scheme: dark)` only — no manual toggle button. The spec says "no manual toggle required for v1," and a toggle adds UI surface, state management, and persistence logic that isn't justified for an optional feature.
- **Impact on the spec:** None — the spec explicitly leaves the door open for a manual toggle in a later version.

## M6 — Answer retry affordance design

- **What was ambiguous:** M6 says "show an inline 'Couldn't save your answer, tap to retry' affordance" but doesn't specify exact positioning, styling, or how long it stays visible.
- **Chosen approach:** A fixed-position toast bar at `bottom: 80px` (above the sticky nav bar), centered horizontally with `--ink` background and `--gold` retry button. Disappears after 8 seconds if unacted. Clicking retry re-calls `selectOption()` with the same `participantId`, restoring the selection and re-attempting the POST.
- **Why:** Fixed positioning ensures it's visible even when scrolled. 8-second timeout is generous enough for a voter to notice without being indefinite. Re-calling `selectOption()` ensures the retry path re-renders the selection state visually and re-submits, identical to the original tap path.

## N1 — Schema migration on every server startup

- **What was ambiguous:** The spec's N1 says "Move the migrate() call into db/index.js's init() function," but migrate.js opens its own sql.js connection, modifies the database, saves to disk, and closes. The existing db/index.js connection would be stale after that.
- **Chosen approach:** Call `migrate()` from `db/index.js`'s `init()` before loading the database into the shared connection. After `migrate()` finishes (saves to disk and closes), re-read the file fresh.
- **Why:** Minimal change (2 lines added), zero risk of corrupting an in-memory database state, and migrate.js's own connection management is self-contained.
- **Impact on the spec:** None — the behavior matches the acceptance criteria exactly.

## A2 — sql.js instead of better-sqlite3

- **What was ambiguous:** The spec mandates `better-sqlite3`, but that package requires native compilation (node-gyp + Visual Studio C++ build tools), which is not available on the development machine.
- **Chosen alternative:** `sql.js` — a pure JavaScript SQLite implementation compiled via Emscripten. It provides the full SQLite API without any native compilation step.
- **Why:** Zero native dependencies means `npm install` works on any platform without build tools. The API difference (synchronous `db.run`/`db.exec` vs better-sqlite3's synchronous API) is minimal, and the underlying SQL dialect is identical.
- **Impact on the spec:** No changes to the schema, SQL queries, or data model. The `db/index.js` module abstracts the connection details, so routes never interact with sql.js directly.

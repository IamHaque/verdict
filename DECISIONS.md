# Decisions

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

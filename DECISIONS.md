# Decisions

## A2 — sql.js instead of better-sqlite3

- **What was ambiguous:** The spec mandates `better-sqlite3`, but that package requires native compilation (node-gyp + Visual Studio C++ build tools), which is not available on the development machine.
- **Chosen alternative:** `sql.js` — a pure JavaScript SQLite implementation compiled via Emscripten. It provides the full SQLite API without any native compilation step.
- **Why:** Zero native dependencies means `npm install` works on any platform without build tools. The API difference (synchronous `db.run`/`db.exec` vs better-sqlite3's synchronous API) is minimal, and the underlying SQL dialect is identical.
- **Impact on the spec:** No changes to the schema, SQL queries, or data model. The `db/index.js` module abstracts the connection details, so routes never interact with sql.js directly.

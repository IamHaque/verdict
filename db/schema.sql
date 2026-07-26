CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    board_id INTEGER NOT NULL DEFAULT 1 REFERENCES boards(id)
);

CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    board_id INTEGER NOT NULL DEFAULT 1 REFERENCES boards(id)
);

CREATE TABLE IF NOT EXISTS responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    voter_id TEXT NOT NULL,
    question_id INTEGER NOT NULL REFERENCES questions(id),
    participant_id INTEGER NOT NULL REFERENCES participants(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(voter_id, question_id)
);

CREATE TABLE IF NOT EXISTS voter_progress (
    voter_id TEXT NOT NULL,
    board_id INTEGER NOT NULL DEFAULT 1 REFERENCES boards(id),
    last_question_index INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (voter_id, board_id)
);

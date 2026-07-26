const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'poll.db');

async function migrate() {
  if (!fs.existsSync(DB_PATH)) return;

  const SQL = await initSqlJs();
  const buffer = fs.readFileSync(DB_PATH);
  const db = new SQL.Database(buffer);
  let changed = false;

  function hasColumn(table, col) {
    const r = db.exec(`SELECT COUNT(*) AS c FROM pragma_table_info('${table}') WHERE name='${col}'`);
    return r[0].values[0][0] > 0;
  }

  function save() {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
    console.log('Migration saved.');
  }

  // 1. Create boards table
  db.run(`CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    active INTEGER NOT NULL DEFAULT 1
  )`);

  // 2. Add board_id to participants
  if (!hasColumn('participants', 'board_id')) {
    db.run("ALTER TABLE participants ADD COLUMN board_id INTEGER NOT NULL DEFAULT 1 REFERENCES boards(id)");
    changed = true;
  }

  // 3. Add board_id to questions
  if (!hasColumn('questions', 'board_id')) {
    db.run("ALTER TABLE questions ADD COLUMN board_id INTEGER NOT NULL DEFAULT 1 REFERENCES boards(id)");
    changed = true;
  }

  // 4. Recreate voter_progress with composite primary key (voter_id, board_id)
  if (!hasColumn('voter_progress', 'board_id')) {
    db.run(`CREATE TABLE IF NOT EXISTS voter_progress_new (
      voter_id TEXT NOT NULL,
      board_id INTEGER NOT NULL DEFAULT 1 REFERENCES boards(id),
      last_question_index INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (voter_id, board_id)
    )`);
    db.run(`INSERT INTO voter_progress_new (voter_id, board_id, last_question_index, updated_at)
            SELECT voter_id, 1, last_question_index, updated_at FROM voter_progress`);
    db.run("DROP TABLE voter_progress");
    db.run("ALTER TABLE voter_progress_new RENAME TO voter_progress");
    changed = true;
  }

  // 5. Create default board if data exists but no boards
  const boardCount = db.exec("SELECT COUNT(*) AS c FROM boards");
  if (boardCount[0].values[0][0] === 0) {
    const hasData = db.exec("SELECT COUNT(*) AS c FROM participants");
    if (hasData[0].values[0][0] > 0) {
      db.run("INSERT INTO boards (name, slug) VALUES ('Default Board', 'default')");
      console.log('Created default board for existing data.');
      changed = true;
    }
  }

  if (changed) {
    save();
    console.log('Migration applied successfully.');
  } else {
    console.log('No migration needed.');
  }

  db.close();
}

module.exports = migrate;

if (require.main === module) {
  migrate().catch(console.error);
}

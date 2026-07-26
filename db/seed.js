const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'poll.db');
const DATA_PATH = path.join(__dirname, 'seed-data.json');

async function seed() {
  const SQL = await initSqlJs();

  if (!fs.existsSync(DB_PATH)) {
    console.error('Database not found. Run node db/init.js first.');
    process.exit(1);
  }

  const seedData = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const buffer = fs.readFileSync(DB_PATH);
  const db = new SQL.Database(buffer);

  let changed = false;

  for (let i = 0; i < seedData.participants.length; i++) {
    const name = seedData.participants[i];
    const existing = db.exec(`SELECT id FROM participants WHERE name = '${name.replace(/'/g, "''")}'`);
    if (existing.length === 0 || existing[0].values.length === 0) {
      db.run(`INSERT INTO participants (name, sort_order) VALUES (?, ?)`, [name, i]);
      changed = true;
      console.log(`Added participant: ${name}`);
    }
  }

  for (let i = 0; i < seedData.questions.length; i++) {
    const text = seedData.questions[i];
    const existing = db.exec(`SELECT id FROM questions WHERE text = '${text.replace(/'/g, "''")}'`);
    if (existing.length === 0 || existing[0].values.length === 0) {
      db.run(`INSERT INTO questions (text, sort_order) VALUES (?, ?)`, [text, i]);
      changed = true;
      console.log(`Added question: ${text}`);
    }
  }

  if (changed) {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
    console.log('Seed data saved.');
  } else {
    console.log('All seed data already exists — no changes made.');
  }

  db.close();
}

seed().catch(console.error);

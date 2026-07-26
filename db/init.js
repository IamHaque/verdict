const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'poll.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const migrate = require('./migrate');

async function initDatabase() {
  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    console.log('Database already exists at', DB_PATH);
    await migrate();
    return;
  }

  const db = new SQL.Database();
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schema);

  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);

  console.log('Database created at', DB_PATH);
  db.close();
}

initDatabase().catch(console.error);

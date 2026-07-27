const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'poll.db');

let db = null;

async function init() {
  const SQL = await initSqlJs();
  if (!fs.existsSync(DB_PATH)) {
    throw new Error('Database not found. Run node db/init.js first.');
  }
  const migrate = require('./migrate');
  await migrate();
  const buffer = fs.readFileSync(DB_PATH);
  db = new SQL.Database(buffer);
}

function save() {
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function queryAll(sql, params) {
  const stmt = db.prepare(sql);
  if (params) stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryOne(sql, params) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function execute(sql, params) {
  db.run(sql, params);
  save();
}

// --- Board functions ---

function getAllBoards() {
  return queryAll(`SELECT b.*,
    (SELECT COUNT(*) FROM participants p WHERE p.board_id = b.id) AS participant_count,
    (SELECT COUNT(*) FROM questions q WHERE q.board_id = b.id) AS question_count,
    (SELECT COUNT(*) FROM responses r JOIN questions q ON r.question_id = q.id WHERE q.board_id = b.id) AS response_count
    FROM boards b ORDER BY b.created_at DESC`);
}

function getBoardBySlug(slug) {
  return queryOne('SELECT * FROM boards WHERE slug = ? AND active = 1', [slug]);
}

function getBoardById(id) {
  return queryOne('SELECT * FROM boards WHERE id = ?', [id]);
}

function createBoard(name, slug) {
  execute('INSERT INTO boards (name, slug) VALUES (?, ?)', [name, slug]);
  return queryOne('SELECT * FROM boards WHERE slug = ?', [slug]);
}

function slugExists(slug) {
  const row = queryOne('SELECT id FROM boards WHERE slug = ?', [slug]);
  return !!row;
}

// --- Existing functions, updated to accept optional boardId ---

function getActiveQuestions(boardId) {
  if (boardId == null) {
    return queryAll('SELECT id, text FROM questions WHERE active = 1 ORDER BY sort_order');
  }
  return queryAll('SELECT id, text FROM questions WHERE active = 1 AND board_id = ? ORDER BY sort_order', [boardId]);
}

function getActiveParticipants(boardId) {
  if (boardId == null) {
    return queryAll('SELECT id, name FROM participants WHERE active = 1 ORDER BY sort_order');
  }
  return queryAll('SELECT id, name FROM participants WHERE active = 1 AND board_id = ? ORDER BY sort_order', [boardId]);
}

function getVoterAnswers(voterId, boardId) {
  let rows;
  if (boardId == null) {
    rows = queryAll('SELECT question_id, participant_id FROM responses WHERE voter_id = ?', [voterId]);
  } else {
    rows = queryAll(
      `SELECT r.question_id, r.participant_id FROM responses r
       JOIN questions q ON q.id = r.question_id
       WHERE r.voter_id = ? AND q.board_id = ?`,
      [voterId, boardId]
    );
  }
  const map = {};
  for (const row of rows) {
    map[row.question_id] = row.participant_id;
  }
  return map;
}

function upsertAnswer(voterId, questionId, participantId) {
  execute(
    `INSERT INTO responses (voter_id, question_id, participant_id)
     VALUES (?, ?, ?)
     ON CONFLICT(voter_id, question_id)
     DO UPDATE SET participant_id = excluded.participant_id, created_at = datetime('now')`,
    [voterId, questionId, participantId]
  );
}

function getVoterProgress(voterId, boardId) {
  if (boardId == null) {
    return queryOne('SELECT last_question_index FROM voter_progress WHERE voter_id = ?', [voterId]);
  }
  return queryOne('SELECT last_question_index FROM voter_progress WHERE voter_id = ? AND board_id = ?', [voterId, boardId]);
}

function setVoterProgress(voterId, index, boardId) {
  if (boardId == null) {
    execute(
      `INSERT INTO voter_progress (voter_id, last_question_index, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(voter_id)
       DO UPDATE SET last_question_index = excluded.last_question_index, updated_at = datetime('now')`,
      [voterId, index]
    );
  } else {
    execute(
      `INSERT INTO voter_progress (voter_id, board_id, last_question_index, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(voter_id, board_id)
       DO UPDATE SET last_question_index = excluded.last_question_index, updated_at = datetime('now')`,
      [voterId, boardId, index]
    );
  }
}

function getTallyForQuestion(questionId) {
  const totalRow = queryOne(
    'SELECT COUNT(*) AS total FROM responses WHERE question_id = ?',
    [questionId]
  );
  const totalResponses = totalRow ? totalRow.total : 0;

  const tallies = queryAll(
    `SELECT p.id AS participantId, p.name, COUNT(r.id) AS count
     FROM participants p
     LEFT JOIN responses r ON r.participant_id = p.id AND r.question_id = ?
     WHERE p.active = 1
     GROUP BY p.id
     ORDER BY count DESC`,
    [questionId]
  );

  return {
    totalResponses,
    tallies: tallies.map(t => ({
      participantId: t.participantId,
      name: t.name,
      count: t.count,
      percent: totalResponses > 0 ? Math.round((t.count / totalResponses) * 100) : 0
    }))
  };
}

function getAllTallies(boardId) {
  let questions;
  if (boardId == null) {
    questions = queryAll('SELECT id, text FROM questions WHERE active = 1 ORDER BY sort_order');
  } else {
    questions = queryAll('SELECT id, text FROM questions WHERE active = 1 AND board_id = ? ORDER BY sort_order', [boardId]);
  }
  return questions.map(q => ({
    questionId: q.id,
    questionText: q.text,
    ...getTallyForQuestion(q.id)
  }));
}

module.exports = {
  init,
  getActiveQuestions,
  getActiveParticipants,
  getVoterAnswers,
  upsertAnswer,
  getVoterProgress,
  setVoterProgress,
  getTallyForQuestion,
  getAllTallies,
  queryAll,
  queryOne,
  execute,
  getAllBoards,
  getBoardBySlug,
  getBoardById,
  createBoard,
  slugExists,
  db: () => db,
  save
};

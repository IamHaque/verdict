const express = require('express');
const router = express.Router();

function requireAdmin(req, res, next) {
  const key = req.get('X-Admin-Key');
  if (!key || key !== process.env.ADMIN_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

module.exports = function(db) {
  router.use(requireAdmin);

  router.get('/participants', (req, res) => {
    const participants = db.queryAll(
      'SELECT id, name, active, sort_order FROM participants ORDER BY sort_order'
    );
    res.json(participants);
  });

  router.post('/participants', (req, res) => {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });
    const maxOrder = db.queryOne('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM participants');
    db.execute('INSERT INTO participants (name, sort_order) VALUES (?, ?)', [name, maxOrder.next]);
    res.json({ ok: true });
  });

  router.patch('/participants/:id', (req, res) => {
    const { id } = req.params;
    const { name, active } = req.body;
    if (name != null) {
      db.execute('UPDATE participants SET name = ? WHERE id = ?', [name, id]);
    }
    if (active != null) {
      db.execute('UPDATE participants SET active = ? WHERE id = ?', [active, id]);
    }
    res.json({ ok: true });
  });

  router.get('/questions', (req, res) => {
    const questions = db.queryAll(
      'SELECT id, text, active, sort_order FROM questions ORDER BY sort_order'
    );
    res.json(questions);
  });

  router.post('/questions', (req, res) => {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: 'Text is required' });
    const maxOrder = db.queryOne('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM questions');
    db.execute('INSERT INTO questions (text, sort_order) VALUES (?, ?)', [text, maxOrder.next]);
    res.json({ ok: true });
  });

  router.patch('/questions/:id', (req, res) => {
    const { id } = req.params;
    const { text, active } = req.body;
    if (text != null) {
      db.execute('UPDATE questions SET text = ? WHERE id = ?', [text, id]);
    }
    if (active != null) {
      db.execute('UPDATE questions SET active = ? WHERE id = ?', [active, id]);
    }
    res.json({ ok: true });
  });

  router.get('/dashboard', (req, res) => {
    const totalParticipants = db.queryOne('SELECT COUNT(*) AS count FROM participants');
    const totalQuestions = db.queryOne('SELECT COUNT(*) AS count FROM questions WHERE active = 1');
    const totalResponses = db.queryOne('SELECT COUNT(*) AS count FROM responses');
    const uniqueVoters = db.queryOne('SELECT COUNT(DISTINCT voter_id) AS count FROM voter_progress');
    const totalQCount = db.queryOne('SELECT COUNT(*) AS count FROM questions WHERE active = 1');
    const votersCompleted = db.queryOne(
      `SELECT COUNT(*) AS count FROM voter_progress
       WHERE last_question_index >= ?`,
      [totalQCount ? totalQCount.count - 1 : 0]
    );

    const recentActivity = db.queryAll(
      `SELECT r.created_at, q.text AS questionText
       FROM responses r
       JOIN questions q ON q.id = r.question_id
       ORDER BY r.created_at DESC
       LIMIT 10`
    );

    res.json({
      totalParticipants: totalParticipants ? totalParticipants.count : 0,
      totalQuestions: totalQuestions ? totalQuestions.count : 0,
      totalResponses: totalResponses ? totalResponses.count : 0,
      uniqueVoters: uniqueVoters ? uniqueVoters.count : 0,
      votersCompleted: votersCompleted ? votersCompleted.count : 0,
      recentActivity: recentActivity.map(a => ({
        questionText: a.questionText,
        timestamp: relativeTime(a.created_at)
      }))
    });
  });

  function requireBoard(req, res, next) {
    const boardId = parseInt(req.params.boardId);
    const board = db.getBoardById(boardId);
    if (!board) return res.status(404).json({ error: 'Board not found' });
    req.board = board;
    next();
  }

  // Board-scoped participant routes
  router.get('/boards/:boardId/participants', requireBoard, (req, res) => {
    const participants = db.queryAll(
      'SELECT id, name, active, sort_order FROM participants WHERE board_id = ? ORDER BY sort_order',
      [req.board.id]
    );
    res.json(participants);
  });

  router.post('/boards/:boardId/participants', requireBoard, (req, res) => {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });
    const maxOrder = db.queryOne('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM participants WHERE board_id = ?', [req.board.id]);
    db.execute('INSERT INTO participants (name, sort_order, board_id) VALUES (?, ?, ?)', [name, maxOrder.next, req.board.id]);
    res.json({ ok: true });
  });

  router.patch('/boards/:boardId/participants/:id', requireBoard, (req, res) => {
    const { id } = req.params;
    const { name, active } = req.body;
    if (name != null) {
      db.execute('UPDATE participants SET name = ? WHERE id = ? AND board_id = ?', [name, id, req.board.id]);
    }
    if (active != null) {
      db.execute('UPDATE participants SET active = ? WHERE id = ? AND board_id = ?', [active, id, req.board.id]);
    }
    res.json({ ok: true });
  });

  // Board-scoped question routes
  router.get('/boards/:boardId/questions', requireBoard, (req, res) => {
    const questions = db.queryAll(
      'SELECT id, text, active, sort_order FROM questions WHERE board_id = ? ORDER BY sort_order',
      [req.board.id]
    );
    res.json(questions);
  });

  router.post('/boards/:boardId/questions', requireBoard, (req, res) => {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: 'Text is required' });
    const maxOrder = db.queryOne('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM questions WHERE board_id = ?', [req.board.id]);
    db.execute('INSERT INTO questions (text, sort_order, board_id) VALUES (?, ?, ?)', [text, maxOrder.next, req.board.id]);
    res.json({ ok: true });
  });

  router.patch('/boards/:boardId/questions/:id', requireBoard, (req, res) => {
    const { id } = req.params;
    const { text, active } = req.body;
    if (text != null) {
      db.execute('UPDATE questions SET text = ? WHERE id = ? AND board_id = ?', [text, id, req.board.id]);
    }
    if (active != null) {
      db.execute('UPDATE questions SET active = ? WHERE id = ? AND board_id = ?', [active, id, req.board.id]);
    }
    res.json({ ok: true });
  });

  // Board-scoped dashboard
  router.get('/boards/:boardId/dashboard', requireBoard, (req, res) => {
    const bid = req.board.id;
    const totalParticipants = db.queryOne('SELECT COUNT(*) AS count FROM participants WHERE board_id = ?', [bid]);
    const totalQuestions = db.queryOne('SELECT COUNT(*) AS count FROM questions WHERE active = 1 AND board_id = ?', [bid]);
    const totalResponses = db.queryOne(
      'SELECT COUNT(*) AS count FROM responses r JOIN questions q ON r.question_id = q.id WHERE q.board_id = ?', [bid]
    );
    const uniqueVoters = db.queryOne(
      'SELECT COUNT(DISTINCT vp.voter_id) AS count FROM voter_progress vp WHERE vp.board_id = ?', [bid]
    );
    const totalQCount = db.queryOne('SELECT COUNT(*) AS count FROM questions WHERE active = 1 AND board_id = ?', [bid]);
    const votersCompleted = db.queryOne(
      `SELECT COUNT(*) AS count FROM voter_progress vp
       WHERE vp.board_id = ? AND vp.last_question_index >= ?`,
      [bid, totalQCount ? totalQCount.count - 1 : 0]
    );
    const recentActivity = db.queryAll(
      `SELECT r.created_at, q.text AS questionText
       FROM responses r
       JOIN questions q ON q.id = r.question_id
       WHERE q.board_id = ?
       ORDER BY r.created_at DESC
       LIMIT 10`,
      [bid]
    );
    res.json({
      totalParticipants: totalParticipants ? totalParticipants.count : 0,
      totalQuestions: totalQuestions ? totalQuestions.count : 0,
      totalResponses: totalResponses ? totalResponses.count : 0,
      uniqueVoters: uniqueVoters ? uniqueVoters.count : 0,
      votersCompleted: votersCompleted ? votersCompleted.count : 0,
      recentActivity: recentActivity.map(a => ({
        questionText: a.questionText,
        timestamp: relativeTime(a.created_at)
      }))
    });
  });

  // Board-scoped results
  router.get('/boards/:boardId/results', requireBoard, (req, res) => {
    const results = db.getAllTallies(req.board.id);
    res.json({ results });
  });

  router.get('/boards/:boardId/results/:questionId', requireBoard, (req, res) => {
    const questionId = parseInt(req.params.questionId);
    const q = db.queryOne('SELECT text FROM questions WHERE id = ? AND board_id = ?', [questionId, req.board.id]);
    if (!q) return res.status(404).json({ error: 'Question not found in this board' });
    const tally = db.getTallyForQuestion(questionId);
    res.json({ questionText: q.text, ...tally });
  });

  // Board-scoped export
  router.get('/boards/:boardId/export', requireBoard, (req, res) => {
    const bid = req.board.id;
    const rows = db.queryAll(
      `SELECT q.text AS question, p.name AS participant,
              COUNT(r.id) AS votes,
              ROUND(CAST(COUNT(r.id) AS REAL) / total.total * 100, 1) AS percent
       FROM questions q
       CROSS JOIN participants p
       LEFT JOIN responses r ON r.question_id = q.id AND r.participant_id = p.id
       LEFT JOIN (
         SELECT question_id, COUNT(*) AS total FROM responses GROUP BY question_id
       ) total ON total.question_id = q.id
       WHERE q.active = 1 AND p.active = 1 AND q.board_id = ? AND p.board_id = ?
       GROUP BY q.id, p.id
       ORDER BY q.sort_order, p.sort_order`,
      [bid, bid]
    );
    let csv = 'Question,Participant,Votes,Percent\n';
    for (const row of rows) {
      csv += `"${row.question}","${row.participant}",${row.votes},${row.percent}\n`;
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="verdict-results.csv"');
    res.send(csv);
  });

  // Board management
  router.get('/boards', (req, res) => {
    const boards = db.getAllBoards();
    res.json(boards);
  });

  router.post('/boards', (req, res) => {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });

    let slug = name.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50);
    if (!slug) slug = 'board';

    let finalSlug = slug;
    let n = 1;
    while (db.slugExists(finalSlug)) {
      finalSlug = slug + '-' + (n++);
    }

    const board = db.createBoard(name, finalSlug);
    res.json(board);
  });

  router.get('/export', (req, res) => {
    const rows = db.queryAll(
      `SELECT q.text AS question, p.name AS participant,
              COUNT(r.id) AS votes,
              ROUND(CAST(COUNT(r.id) AS REAL) / total.total * 100, 1) AS percent
       FROM questions q
       CROSS JOIN participants p
       LEFT JOIN responses r ON r.question_id = q.id AND r.participant_id = p.id
       LEFT JOIN (
         SELECT question_id, COUNT(*) AS total FROM responses GROUP BY question_id
       ) total ON total.question_id = q.id
       WHERE q.active = 1 AND p.active = 1
       GROUP BY q.id, p.id
       ORDER BY q.sort_order, p.sort_order`
    );

    let csv = 'Question,Participant,Votes,Percent\n';
    for (const row of rows) {
      csv += `"${row.question}","${row.participant}",${row.votes},${row.percent}\n`;
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="verdict-results.csv"');
    res.send(csv);
  });

  return router;
};

function relativeTime(dateStr) {
  const now = new Date();
  const date = new Date(dateStr + 'Z');
  const diff = Math.floor((now - date) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  return Math.floor(diff / 86400) + 'd ago';
}

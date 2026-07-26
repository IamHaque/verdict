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

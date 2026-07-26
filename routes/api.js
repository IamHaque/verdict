const express = require('express');
const router = express.Router();

module.exports = function(db) {
  function requireAdmin(req, res, next) {
    const key = req.get('X-Admin-Key');
    if (!key || key !== process.env.ADMIN_SECRET) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
  }

  // Legacy unscoped routes (keep for backward compatibility until frontend migrates)
  router.get('/questions', (req, res) => {
    const questions = db.getActiveQuestions();
    const participants = db.getActiveParticipants();
    res.json({ questions, participants });
  });

  router.get('/progress/:voterId', (req, res) => {
    const { voterId } = req.params;
    const answers = db.getVoterAnswers(voterId);
    const progress = db.getVoterProgress(voterId);
    res.json({ answers, lastIndex: progress ? progress.last_question_index : 0 });
  });

  router.post('/answer', (req, res) => {
    const { voterId, questionId, participantId } = req.body;
    if (voterId == null || questionId == null || participantId == null) {
      return res.status(400).json({ error: 'Missing required fields: voterId, questionId, participantId' });
    }
    db.upsertAnswer(voterId, questionId, participantId);
    res.json({ ok: true });
  });

  router.post('/progress', (req, res) => {
    const { voterId, index } = req.body;
    if (voterId == null || index == null) {
      return res.status(400).json({ error: 'Missing required fields: voterId, index' });
    }
    db.setVoterProgress(voterId, index);
    res.json({ ok: true });
  });

  // Board-scoped public routes
  router.get('/board/:slug/questions', (req, res) => {
    const board = db.getBoardBySlug(req.params.slug);
    if (!board) return res.status(404).json({ error: 'Board not found' });
    const questions = db.getActiveQuestions(board.id);
    const participants = db.getActiveParticipants(board.id);
    res.json({ questions, participants, board });
  });

  router.get('/board/:slug/progress/:voterId', (req, res) => {
    const board = db.getBoardBySlug(req.params.slug);
    if (!board) return res.status(404).json({ error: 'Board not found' });
    const { voterId } = req.params;
    const answers = db.getVoterAnswers(voterId, board.id);
    const progress = db.getVoterProgress(voterId, board.id);
    res.json({ answers, lastIndex: progress ? progress.last_question_index : 0 });
  });

  router.post('/board/:slug/answer', (req, res) => {
    const board = db.getBoardBySlug(req.params.slug);
    if (!board) return res.status(404).json({ error: 'Board not found' });
    const { voterId, questionId, participantId } = req.body;
    if (voterId == null || questionId == null || participantId == null) {
      return res.status(400).json({ error: 'Missing required fields: voterId, questionId, participantId' });
    }
    db.upsertAnswer(voterId, questionId, participantId);
    res.json({ ok: true });
  });

  router.post('/board/:slug/progress', (req, res) => {
    const board = db.getBoardBySlug(req.params.slug);
    if (!board) return res.status(404).json({ error: 'Board not found' });
    const { voterId, index } = req.body;
    if (voterId == null || index == null) {
      return res.status(400).json({ error: 'Missing required fields: voterId, index' });
    }
    db.setVoterProgress(voterId, index, board.id);
    res.json({ ok: true });
  });

  router.get('/results', requireAdmin, (req, res) => {
    const results = db.getAllTallies();
    res.json({ results });
  });

  router.get('/results/:questionId', requireAdmin, (req, res) => {
    const questionId = parseInt(req.params.questionId);
    const q = db.queryOne('SELECT text FROM questions WHERE id = ?', [questionId]);
    if (!q) return res.status(404).json({ error: 'Question not found' });
    const tally = db.getTallyForQuestion(questionId);
    res.json({ questionText: q.text, ...tally });
  });

  return router;
};

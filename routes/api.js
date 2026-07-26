const express = require('express');
const router = express.Router();

module.exports = function(db) {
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

  return router;
};

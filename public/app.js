const API_BASE = '/api';

const state = {
  voterId: null,
  boardSlug: null,
  boardName: null,
  questions: [],
  participants: [],
  answers: {},
  currentIndex: 0,
  lastIndex: 0,
  milestonesShown: { halfway: false, almostDone: false },
  transitioning: false
};

function getBoardSlug() {
  const match = window.location.pathname.match(/\/vote\/([^/]+)/);
  return match ? match[1] : null;
}

function getVoterId() {
  const slug = state.boardSlug || 'default';
  const key = 'voterId:' + slug;
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}

async function apiGet(path) {
  const res = await fetch(API_BASE + path);
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
  return res.json();
}

async function apiPost(path, body) {
  const res = await fetch(API_BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`POST ${path} failed: ${res.status}`);
  return res.json();
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  document.getElementById(id).classList.remove('hidden');
}

function renderProgressBar() {
  const total = state.questions.length;
  const current = state.currentIndex + 1;
  const label = document.getElementById('progress-label');
  const fill = document.getElementById('progress-bar-fill');

  if (total === 0) {
    label.textContent = '';
    fill.style.width = '0%';
    return;
  }

  label.textContent = `Question ${current} of ${total}`;
  fill.style.width = `${(current / total) * 100}%`;
}

function getInitials(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function getAvatarColor(name) {
  const palette = [
    '#C89B3C', '#8b5cf6', '#a855f7', '#d946ef',
    '#ec4899', '#f43f5e', '#ef4444', '#f97316',
    '#eab308', '#22c55e', '#14b8a6', '#06b6d4',
    '#3b82f6', '#7c3aed', '#a21caf',
    '#db2777', '#e11d48', '#1C2536'
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return palette[Math.abs(hash) % palette.length];
}

function renderOptions() {
  const grid = document.getElementById('options-grid');
  const filterText = document.getElementById('filter-input').value.toLowerCase().trim();

  const visibleParticipants = state.participants.filter(p =>
    !filterText || p.name.toLowerCase().includes(filterText)
  );

  grid.innerHTML = '';

  for (const p of visibleParticipants) {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    btn.dataset.participantId = p.id;
    btn.dataset.name = p.name;

    const isSelected = state.answers[state.questions[state.currentIndex]?.id] === p.id;
    if (isSelected) btn.classList.add('selected');

    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    avatar.textContent = getInitials(p.name);
    avatar.style.background = getAvatarColor(p.name);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'name';
    nameSpan.textContent = p.name;

    btn.appendChild(avatar);
    btn.appendChild(nameSpan);
    btn.addEventListener('click', () => selectOption(p.id));

    grid.appendChild(btn);
  }
}

function selectOption(participantId) {
  const q = state.questions[state.currentIndex];
  if (!q) return;

  state.answers[q.id] = participantId;

  document.querySelectorAll('.option-btn').forEach(btn => {
    const isSelected = parseInt(btn.dataset.participantId) === participantId;
    btn.classList.toggle('selected', isSelected);
    if (isSelected) {
      btn.classList.add('stamp-animate');
      setTimeout(() => btn.classList.remove('stamp-animate'), 300);
    }
  });

  apiPost('/board/' + state.boardSlug + '/answer', {
    voterId: state.voterId,
    questionId: q.id,
    participantId
  }).then(() => {
    document.getElementById('next-btn').disabled = false;
  }).catch(() => {
    showAnswerRetry(participantId);
  });
}

function showAnswerRetry(participantId) {
  const existing = document.getElementById('answer-retry');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'answer-retry';
  toast.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;padding:10px 16px;border-radius:8px;font-size:0.875rem;z-index:100;display:flex;align-items:center;gap:10px;white-space:nowrap';
  toast.innerHTML = '<span>Couldn\'t save answer</span><button class="btn btn-sm" style="background:var(--gold);color:#fff;border:none;padding:4px 12px;border-radius:6px;cursor:pointer;font-size:0.8125rem">Retry</button>';
  toast.querySelector('button').addEventListener('click', () => {
    toast.remove();
    selectOption(participantId);
  });
  document.body.appendChild(toast);
  setTimeout(() => { if (toast.parentNode) toast.remove(); }, 8000);
}

function renderNavButtons() {
  const backBtn = document.getElementById('back-btn');
  const nextBtn = document.getElementById('next-btn');

  backBtn.disabled = state.currentIndex === 0;

  const q = state.questions[state.currentIndex];
  const hasAnswer = q && state.answers[q.id] != null;
  nextBtn.disabled = !hasAnswer;

  if (state.currentIndex === state.questions.length - 1) {
    nextBtn.textContent = 'Finish';
  } else {
    nextBtn.textContent = 'Next \u2192';
  }
}

function renderQuickJump() {
  const container = document.getElementById('quick-jump-container');
  container.innerHTML = '';

  for (let i = 0; i <= state.lastIndex && i < state.questions.length; i++) {
    const dot = document.createElement('button');
    dot.className = 'jump-dot';
    if (i === state.currentIndex) dot.classList.add('active');
    const q = state.questions[i];
    if (q && state.answers[q.id] != null) dot.classList.add('answered');
    dot.addEventListener('click', () => jumpTo(i));
    dot.setAttribute('aria-label', `Jump to question ${i + 1}`);
    container.appendChild(dot);
  }
}

function checkMilestones() {
  const total = state.questions.length;
  if (total === 0) return;

  const current = state.currentIndex + 1;
  const halfThreshold = Math.floor(total / 2);

  if (!state.milestonesShown.halfway && current >= halfThreshold && halfThreshold > 0) {
    state.milestonesShown.halfway = true;
    showToast('Halfway there!');
  }

  if (!state.milestonesShown.almostDone && current >= Math.floor(total * 0.9)) {
    state.milestonesShown.almostDone = true;
    showToast('Almost done!');
  }
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

function renderQuestion(index) {
  state.currentIndex = index;

  const q = state.questions[index];
  if (!q) return;

  document.getElementById('question-text').textContent = q.text;

  document.getElementById('filter-input').value = '';

  const showFilter = state.participants.length > 8;
  document.getElementById('filter-container').classList.toggle('hidden', !showFilter);

  renderOptions();
  renderProgressBar();
  renderNavButtons();
  renderQuickJump();
  checkMilestones();
}

function renderCurrentQuestion() {
  const card = document.getElementById('question-card');
  card.classList.add('fade-out');

  setTimeout(() => {
    renderQuestion(state.currentIndex);
    card.classList.remove('fade-out');
  }, 150);
}

function goNext() {
  if (state.transitioning) return;
  const q = state.questions[state.currentIndex];
  if (!q || state.answers[q.id] == null) return;

  if (state.currentIndex === state.questions.length - 1) {
    showScreen('completion-screen');
    document.getElementById('progress-bar-container').style.display = 'none';
    return;
  }

  const nextIndex = state.currentIndex + 1;
  if (nextIndex > state.lastIndex) {
    state.lastIndex = nextIndex;
  }

  state.currentIndex = nextIndex;

  apiPost('/board/' + state.boardSlug + '/progress', { voterId: state.voterId, index: state.lastIndex }).catch(console.error);

  state.transitioning = true;
  const card = document.getElementById('question-card');
  card.classList.add('fade-out');

  setTimeout(() => {
    renderQuestion(state.currentIndex);
    card.classList.remove('fade-out');
    state.transitioning = false;
  }, 150);
}

function goBack() {
  if (state.transitioning) return;
  if (state.currentIndex === 0) return;

  state.currentIndex--;

  state.transitioning = true;
  const card = document.getElementById('question-card');
  card.classList.add('fade-out');

  setTimeout(() => {
    renderQuestion(state.currentIndex);
    card.classList.remove('fade-out');
    state.transitioning = false;
  }, 150);
}

function jumpTo(index) {
  if (index < 0 || index > state.lastIndex || index === state.currentIndex) return;
  if (state.transitioning) return;

  state.currentIndex = index;

  state.transitioning = true;
  const card = document.getElementById('question-card');
  card.classList.add('fade-out');

  setTimeout(() => {
    renderQuestion(state.currentIndex);
    card.classList.remove('fade-out');
    state.transitioning = false;
  }, 150);
}

async function init() {
  state.boardSlug = getBoardSlug();
  if (!state.boardSlug) {
    showScreen('error-screen');
    document.getElementById('error-message').textContent = 'No board specified in the URL.';
    return;
  }

  state.voterId = getVoterId();

  try {
    const [questionsData, progressData] = await Promise.all([
      apiGet('/board/' + state.boardSlug + '/questions'),
      apiGet('/board/' + state.boardSlug + '/progress/' + state.voterId)
    ]);

    if (questionsData.questions.length === 0 && questionsData.participants.length === 0) {
      showScreen('error-screen');
      document.getElementById('error-message').textContent = 'This board doesn\'t exist or isn\'t active.';
      document.getElementById('error-retry-btn').onclick = () => { window.location.href = '/'; };
      return;
    }

    state.questions = questionsData.questions;
    state.participants = questionsData.participants;
    state.boardName = questionsData.board ? questionsData.board.name : null;
    state.answers = progressData.answers;

    const hasProgress = Object.keys(state.answers).length > 0;
    const resumeIndex = progressData.lastIndex;

    if (hasProgress || resumeIndex > 0) {
      state.lastIndex = resumeIndex;
      showScreen('question-screen');
      renderQuestion(resumeIndex);
    } else {
      showScreen('welcome-screen');
      const total = state.questions.length;
      const estimate = Math.ceil(total * 10 / 60);
      document.getElementById('welcome-intro').textContent =
        `Answer ${total} questions by picking one person per question.`;
      document.getElementById('welcome-estimate').textContent =
        `${total} questions \u00b7 about ${estimate} minute${estimate === 1 ? '' : 's'}`;
      if (state.boardName) {
        document.getElementById('welcome-estimate').textContent += ' \u2014 ' + state.boardName;
      }
    }
  } catch (err) {
    console.error('Failed to load:', err);
    showScreen('error-screen');
    document.getElementById('error-message').textContent = 'This board doesn\'t exist or isn\'t active.';
    document.getElementById('error-retry-btn').onclick = () => { window.location.href = '/'; };
  }
}

document.getElementById('start-btn').addEventListener('click', () => {
  showScreen('question-screen');
  renderQuestion(0);
});

document.getElementById('next-btn').addEventListener('click', goNext);
document.getElementById('back-btn').addEventListener('click', goBack);

document.getElementById('filter-input').addEventListener('input', renderOptions);
document.getElementById('error-retry-btn').addEventListener('click', () => location.reload());

document.addEventListener('keydown', (e) => {
  if (document.getElementById('completion-screen').classList.contains('hidden') === false) return;

  if (e.key === 'ArrowRight' && !e.repeat) {
    e.preventDefault();
    goNext();
  }
  if (e.key === 'ArrowLeft' && !e.repeat) {
    e.preventDefault();
    goBack();
  }
  if (e.key >= '1' && e.key <= '9' && !e.repeat) {
    const visibleOptions = document.querySelectorAll('.option-btn');
    const idx = parseInt(e.key) - 1;
    if (idx < visibleOptions.length) {
      e.preventDefault();
      visibleOptions[idx].click();
    }
  }
});

init();

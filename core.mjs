export const STORAGE_KEY = 'acp-study:sequential:v2';
export const LEGACY_STORAGE_KEY = 'acp-study:v1';

function emptyRound() {
  return { answers: {}, drafts: {}, skipped: {}, updatedAt: 0 };
}

export function emptyState() {
  return { version: 2, position: 0, ...emptyRound(), wrong: {}, drill: { ...emptyRound(), currentId: '' } };
}

export function nextDrillQuestion(drill, list) {
  const current = list.find(q => q.id === drill.currentId);
  return list.find(q => q.number >= (current?.number ?? 1) && !canAdvance(drill, q))
    ?? list.find(q => !canAdvance(drill, q));
}

function clearDrillQuestion(drill, id) {
  delete drill.answers[id];
  delete drill.drafts[id];
  delete drill.skipped[id];
  if (drill.currentId === id) drill.currentId = '';
}

export function restartDrill(state, list) {
  for (const q of list) clearDrillQuestion(state.drill, q.id);
  state.drill.currentId = list[0]?.id ?? '';
}

export function sameAnswer(selected, expected) {
  return Array.isArray(selected) && selected.length === expected.length &&
    new Set(selected).size === selected.length && [...selected].sort().every((key, i) => key === [...expected].sort()[i]);
}

function validSelection(selected, question, allowEmpty = false) {
  return Array.isArray(selected) && (allowEmpty || selected.length > 0) &&
    new Set(selected).size === selected.length && selected.every(key => question.options.some(o => o.key === key)) &&
    (question.type !== 'single' || selected.length <= 1);
}

export function submitAnswer(state, question, selected, now = Date.now()) {
  if (state.answers[question.id]) throw new Error('本题已提交，重新开始后才能再次作答');
  if (question.missingImage) throw new Error('本题缺少题干图片，暂不计分');
  if (!validSelection(selected, question)) throw new Error('请先选择有效答案');
  return recordAnswer(state, question, selected, now);
}

function recordAnswer(state, question, selected, now) {
  const record = {
    selected: [...selected], correct: sameAnswer(selected, question.answer),
    attempts: (state.answers[question.id]?.attempts || 0) + 1, answeredAt: now,
  };
  state.answers[question.id] = record;
  delete state.drafts[question.id];
  delete state.skipped[question.id];
  if (!record.correct && state.wrong) state.wrong[question.id] = { reason: 'wrong', addedAt: state.wrong[question.id]?.addedAt || now };
  state.updatedAt = now;
  return record;
}

export function confirmMissingImage(state, question, now = Date.now()) {
  if (!question.missingImage) throw new Error('只有缺图题可确认后不计分');
  if (state.skipped[question.id] !== undefined) return;
  state.skipped[question.id] = now;
  delete state.drafts[question.id];
  state.updatedAt = now;
}

export function canAdvance(state, question) {
  return Boolean(question && (state.answers[question.id] || (question.missingImage && state.skipped[question.id] !== undefined)));
}

export function toggleWrong(state, questionId, now = Date.now()) {
  if (state.wrong[questionId]) {
    delete state.wrong[questionId];
    clearDrillQuestion(state.drill, questionId);
  } else state.wrong[questionId] = { reason: 'manual', addedAt: now };
  state.updatedAt = now;
  return Boolean(state.wrong[questionId]);
}

export function questionStatus(state, id) {
  const record = state.answers[id];
  return record ? record.correct ? 'correct' : 'wrong' : state.skipped[id] !== undefined ? 'skipped' : 'unanswered';
}

export function progressStats(state, questions) {
  const ids = questions?.map(q => q.id);
  const records = ids ? ids.map(id => state.answers[id]).filter(Boolean) : Object.values(state.answers);
  const count = entries => ids ? ids.filter(id => Object.hasOwn(entries, id)).length : Object.keys(entries).length;
  const correct = records.filter(record => record.correct).length;
  return { answered: records.length, correct, incorrect: records.length - correct, skipped: count(state.skipped), wrongCount: count(state.wrong ?? {}) };
}

export function jumpToQuestion(state, position, total, now = Date.now()) {
  if (!Number.isInteger(position) || position < 0 || position >= total) return false;
  state.position = position;
  state.updatedAt = now;
  return true;
}

export function restartProgress(state, now = Date.now()) {
  // 重新开始只清空本轮状态；错题集由用户单独管理，避免误删。
  return { ...emptyState(), wrong: structuredClone(state.wrong), drill: structuredClone(state.drill), updatedAt: now };
}

export function restoreState(input, bank) {
  if (!input || input.version !== 2 || !Number.isInteger(input.position) || input.position < 0 || input.position >= bank.length) throw new Error('进度格式不正确');
  if (!isRecord(input.wrong)) throw new Error('错题记录不完整');
  const state = emptyState();
  state.position = input.position;
  restoreRound(input, state, bank);
  for (const q of bank) {
    const wrong = input.wrong[q.id];
    if (wrong) state.wrong[q.id] = { reason: wrong.reason === 'wrong' ? 'wrong' : 'manual', addedAt: Number.isFinite(wrong.addedAt) ? wrong.addedAt : 0 };
  }
  if (input.drill !== undefined) {
    const questions = bank.filter(q => state.wrong[q.id]);
    restoreRound(input.drill, state.drill, questions);
    if (questions.some(q => q.id === input.drill.currentId)) state.drill.currentId = input.drill.currentId;
  }
  return state;
}

const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);

function restoreRound(input, state, bank) {
  if (!isRecord(input) || !isRecord(input.answers) || !isRecord(input.drafts)) throw new Error('进度记录不完整');
  if (input.skipped !== undefined && !isRecord(input.skipped)) throw new Error('缺图确认记录无法读取');
  state.updatedAt = Number.isFinite(input.updatedAt) ? input.updatedAt : 0;
  for (const q of bank) {
    const a = input.answers[q.id];
    if (a) {
      if (q.missingImage || !validSelection(a.selected, q) || !Number.isFinite(a.answeredAt) || !Number.isInteger(a.attempts) || a.attempts < 1) throw new Error('答题记录无法读取');
      state.answers[q.id] = { selected: [...a.selected], correct: sameAnswer(a.selected, q.answer), attempts: a.attempts, answeredAt: a.answeredAt };
    }
    const draft = input.drafts[q.id];
    if (draft !== undefined) {
      if (!validSelection(draft, q, true)) throw new Error('暂存答案无法读取');
      // 旧版本可能为已提交题保留了重答草稿；恢复时仍以提交记录为准。
      if (!a && !q.missingImage) state.drafts[q.id] = [...draft];
    }
    const skippedAt = input.skipped?.[q.id];
    if (skippedAt !== undefined) {
      if ((!q.missingImage && !q.image) || !Number.isFinite(skippedAt) || skippedAt < 0) throw new Error('缺图确认记录无法读取');
      // 原图补齐后恢复为未答，保留其他题的作答和错题，避免旧确认继续锁定此题。
      if (q.missingImage) state.skipped[q.id] = skippedAt;
    }
  }
}

export function migrateLegacy(input, bank) {
  if (!input || input.version !== 1 || !Array.isArray(input.attempts)) throw new Error('旧版进度无法读取');
  const state = emptyState(), byId = new Map(bank.map(q => [q.id, q]));
  for (const a of [...input.attempts].filter(a => a && Number.isFinite(a.at)).sort((a, b) => a.at - b.at)) {
    const q = byId.get(a.questionId);
    if (!q || q.missingImage || !validSelection(a.selected, q)) continue;
    // 迁移历史记录时保留最后一次结果；本轮新提交仍受单次作答限制。
    recordAnswer(state, q, a.selected, a.at);
  }
  // 原版收藏也转入错题集；旧存储键保留不动，方便恢复原记录。
  for (const id of input.bookmarks || []) if (byId.has(id) && !state.wrong[id]) state.wrong[id] = { reason: 'manual', addedAt: state.updatedAt };
  const current = input.session?.ids?.[input.session.index];
  const index = bank.findIndex(q => q.id === current);
  const next = bank.findIndex(q => !state.answers[q.id] && !q.missingImage);
  state.position = index >= 0 ? index : next >= 0 ? next : bank.length - 1;
  return state;
}

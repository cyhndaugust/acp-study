import { emptyState, nextDrillQuestion, restartDrill, submitAnswer, confirmMissingImage, canAdvance, toggleWrong, questionStatus, progressStats, jumpToQuestion, restartProgress, restoreState, migrateLegacy } from './core.mjs';
import { NOTE_LIMIT, emptyNotesStore, getNote, countNotes, setNote, restoreNotesStore, mergeNotesStores } from './notes.mjs';
import {
  EXCLUDED_KEY, loadExcluded, originalNumber, practiceQuestions, adjacentQuestion,
  ACTIVE_BANK_KEY, QUESTION_BANKS, selectedBank, loadQuestionBank, CUSTOM_BANKS_KEY, updateBank, deleteBank,
  DEFAULT_GROUP_SIZE, parseSelection, customBanks, createBank, practiceGroup, groupQuestions,
  FAVORITES_KEY, FAVORITE_BANK, loadFavorites, setFavorite, favoriteKey, favoriteQuestions, favoritePosition,
} from './banks.mjs';

const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const statusText = { unanswered: '未作答', correct: '已答对', wrong: '已答错', skipped: '缺图 · 不计分' };
const noteIcon = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M11 4H4v12h12V9M9 11l1-4 5-5 3 3-5 5-4 1Z" stroke-linejoin="round"/></svg>';
const btn = (text, action, value = '', style = '', extra = '') => `<button class="button ${style}" data-action="${action}" data-value="${esc(value)}" ${extra}>${text}</button>`;
let excluded = new Map(), practice = [], inspecting = false;
const isExcluded = q => excluded.has(originalNumber(q));
let bank = [], teachingData = null, state = emptyState(), view = 'sequence', reviewId = '', wrongLimit = 20;
let storageError = '', blockedRaw = null, stale = false, toastTimer;
let mapOpen = !window.matchMedia('(max-width: 960px)').matches;
let mapFilter = 'all', mapRange = 'all';
let notes = emptyNotesStore(), noteEditor = null, noteDeleteConfirm = false, noteSaveTimer = null;
let noteSaveStatus = '已保存', noteStorageError = '', blockedNoteRaw = null;
let activeBank = QUESTION_BANKS[0], switchingBank = false;
let favorites = new Set(), favoriteCatalog, previousBankId = activeBank.id;
const inFavorites = () => activeBank === FAVORITE_BANK;
// 取消收藏不删除笔记或作答记录，再次收藏可继续使用。
const recordQuestions = () => inFavorites() ? favoriteCatalog : bank;

function toast(text) {
  const node = document.querySelector('#toast');
  node.textContent = text; node.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => node.classList.remove('visible'), 2800);
}

function save() {
  if (blockedRaw !== null || stale) return;
  if (inFavorites()) state.favoriteId = bank[state.position]?.id;
  try { localStorage.setItem(activeBank.storageKey, JSON.stringify(state)); storageError = ''; }
  catch { storageError = '浏览器未能保存进度，请允许本地存储后再继续。'; }
  const warning = document.querySelector('#storage-warning');
  if (warning) { warning.textContent = storageError; warning.hidden = !storageError; }
  return !storageError;
}

function load() {
  let raw;
  try {
    raw = localStorage.getItem(activeBank.storageKey);
    if (raw) {
      const input = JSON.parse(raw);
      state = restoreState(input, recordQuestions());
      if (inFavorites()) state.position = favoritePosition(bank, input.favoriteId, state.position);
    } else {
      const legacy = activeBank.legacyKey ? localStorage.getItem(activeBank.legacyKey) : null;
      if (legacy) { raw = legacy; state = migrateLegacy(JSON.parse(legacy), bank); }
    }
  } catch {
    if (raw) {
      blockedRaw = raw;
      storageError = '旧进度暂时无法读取，原记录已保留。请下载旧记录后重新开始。';
    } else storageError = '浏览器存储不可用，本次进度可能无法保留。';
  }
}

function loadNotes() {
  let raw;
  try {
    raw = localStorage.getItem(activeBank.notesKey);
    if (raw) notes = restoreNotesStore(JSON.parse(raw), recordQuestions());
  } catch {
    blockedNoteRaw = raw || null;
    noteStorageError = raw ? '笔记暂时无法读取，原记录已保留，请下载旧记录后重建。' : '浏览器存储不可用，笔记暂时无法保存。';
  }
}

function showNoteSaveStatus(message) {
  noteSaveStatus = message;
  const status = document.querySelector('[data-note-save-state]');
  if (status) {
    status.textContent = message;
    status.classList.toggle('note-save-error', message === '暂未保存');
  }
  const warning = document.querySelector('#note-storage-warning');
  if (warning) {
    warning.hidden = !noteStorageError;
    warning.querySelector('[data-note-warning-text]').textContent = noteStorageError;
    warning.querySelector('button').hidden = blockedNoteRaw === null;
  }
}

function saveNotes() {
  if (blockedNoteRaw !== null) { showNoteSaveStatus('暂未保存'); return false; }
  try {
    const raw = localStorage.getItem(activeBank.notesKey);
    const remote = raw ? restoreNotesStore(JSON.parse(raw), recordQuestions()) : emptyNotesStore();
    notes = mergeNotesStores(remote, notes);
    const serialized = JSON.stringify(notes);
    if (raw !== serialized) localStorage.setItem(activeBank.notesKey, serialized);
    noteStorageError = '';
    showNoteSaveStatus('已保存');
    return true;
  } catch {
    noteStorageError = '笔记尚未保存到本地，请不要关闭页面，稍后可点击“完成”重试。';
    showNoteSaveStatus('暂未保存');
    return false;
  }
}

function flushNoteSave() {
  if (noteSaveTimer === null) return !noteStorageError;
  clearTimeout(noteSaveTimer); noteSaveTimer = null;
  return saveNotes();
}

function noteButton(q, key) {
  const has = Boolean(getNote(notes, q.id, key).trim());
  const editing = noteEditor?.questionId === q.id && noteEditor.key === key;
  return btn(`${noteIcon}<span class="note-button-label">${has ? '已记' : '笔记'}</span>`, 'note-edit', key, `option-note-button ${has ? 'has-note' : ''}`,
    `data-note-button="${esc(key)}" aria-label="${has ? '编辑' : '添加'}选项 ${esc(key)} 的笔记" aria-expanded="${editing}"`);
}

function noteEditorHTML(q, key) {
  const label = key === 'question' ? '整题笔记' : `选项 ${key} 的笔记`;
  return `<div class="note-editor"><div class="note-editor-heading"><label for="note-input" ${key === 'question' ? 'class="sr-only"' : ''}>${label}</label><span class="note-save-state ${noteStorageError ? 'note-save-error' : ''}" role="status" aria-live="polite" data-note-save-state>${esc(noteSaveStatus)}</span></div>
    <textarea id="note-input" data-note-key="${esc(key)}" data-note-question="${esc(q.id)}" rows="3" maxlength="${NOTE_LIMIT}" placeholder="${key === 'question' ? '用自己的话记下解题思路、易错点或疑问…' : '为什么选／不选这一项？哪个词让我误判了？'}">${esc(getNote(notes, q.id, key))}</textarea>
    <div class="note-editor-footer"><div class="note-editor-actions">${noteDeleteConfirm ? `<span>删除这条笔记？</span>${btn('取消', 'note-delete-cancel', '', 'sm')}${btn('删除', 'note-delete-confirm', key, 'sm note-delete')}` : `${btn('删除', 'note-delete', key, 'sm note-delete')}${btn('完成', 'note-done', key, 'primary sm')}`}</div></div></div>`;
}

function optionNoteHTML(q, key) {
  if (noteEditor?.questionId === q.id && noteEditor.key === key) return noteEditorHTML(q, key);
  const text = getNote(notes, q.id, key);
  return text.trim() ? `<div class="option-note-preview"><p>${esc(text)}</p></div>` : '';
}

function wholeQuestionNote(q) {
  const editing = noteEditor?.questionId === q.id && noteEditor.key === 'question';
  const text = getNote(notes, q.id, 'question');
  return `<section class="whole-question-note ${text.trim() || editing ? 'has-content' : ''}" aria-label="整题笔记"><div class="whole-note-heading"><div><h3>整题笔记</h3><span class="note-persistence">长期保留，重新开始也不会清除</span></div>${editing ? '' : btn(text.trim() ? '编辑' : '记笔记', 'note-edit', 'question', 'sm has-note', `aria-label="${text.trim() ? '编辑' : '添加'}整题笔记"`)}</div>
    ${editing ? noteEditorHTML(q, 'question') : text.trim() ? `<p class="whole-note-text">${esc(text)}</p>` : ''}</section>`;
}

function updateNoteBadges(q) {
  const count = countNotes(notes, q.id), badge = document.querySelector('[data-question-note-count]');
  if (badge) { badge.hidden = !count; badge.textContent = `笔记 ${count}`; }
  document.querySelectorAll('[data-note-button]').forEach(button => {
    const key = button.dataset.noteButton, has = Boolean(getNote(notes, q.id, key).trim());
    button.querySelector('.note-button-label').textContent = has ? '已记' : '笔记';
    button.classList.toggle('has-note', has);
    button.setAttribute('aria-label', `${has ? '编辑' : '添加'}选项 ${key} 的笔记`);
  });
}

function focusNoteEditor() {
  const field = document.querySelector('#note-input');
  if (!field) return;
  field.style.height = 'auto'; field.style.height = `${Math.max(100, field.scrollHeight)}px`;
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}

const inWrong = () => view === 'wrong-list' || view === 'drill' || view === 'review';
const activeRound = () => view === 'drill' || view === 'wrong-list' ? state.drill : state;

function currentQuestion() {
  if (view === 'drill') return bank.find(q => q.id === state.drill.currentId);
  if (view === 'review') return bank.find(q => q.id === reviewId);
  if (view === 'wrong-list') return undefined;
  if (practice.length || inspecting) return bank[state.position];
}

function wrongQuestions() {
  return practice.filter(q => state.wrong[q.id]);
}

function navigationList() {
  if (view === 'review') return wrongQuestions().filter(q => canAdvance(state, q));
  return inWrong() ? wrongQuestions() : practice;
}

function resumePractice() {
  inspecting = false;
  if (!practice.length || !isExcluded(bank[state.position])) return;
  const next = adjacentQuestion(practice, state.position + 1, 1) ?? practice[0];
  state.position = next.number - 1;
}

function refreshPractice() {
  practice = practiceQuestions(bank, excluded);
  if ((view === 'drill' || view === 'review') && !navigationList().includes(currentQuestion())) view = 'wrong-list';
  resumePractice();
}

function toggleExcluded(number) {
  const q = currentQuestion();
  const adding = !excluded.has(number);
  try {
    const updated = loadExcluded(localStorage);
    if (adding) updated.set(number, q.stem);
    else updated.delete(number);
    localStorage.setItem(EXCLUDED_KEY, JSON.stringify([...updated]));
    excluded = updated;
  } catch { toast('无法更新不背列表，请检查浏览器存储。'); return; }
  const position = state.position;
  refreshPractice();
  if (view === 'sequence' && currentQuestion()) showMapQuestion(currentQuestion());
  if (position !== state.position) save();
  render({ revealCurrent: view === 'sequence' });
  if (view === 'sequence' && adding) window.scrollTo(0, 0);
  toast(adding ? '已加入不背，所有题库都会跳过' : '已移出不背列表');
}

function refreshFavorites(updated) {
  if (inFavorites()) {
    const currentId = bank[state.position]?.id;
    bank = favoriteQuestions(favoriteCatalog, updated);
    state.position = favoritePosition(bank, currentId, state.position);
    if (!bank.length) view = 'favorite-list';
    else if (view === 'review' && !currentQuestion()) view = 'wrong-list';
    refreshPractice();
    mapFilter = 'all'; mapRange = 'all';
  }
  favorites = updated;
  render({ revealCurrent: inFavorites() });
}

function toggleFavorite(key) {
  const added = !favorites.has(key);
  let updated;
  try { updated = setFavorite(localStorage, key, added); }
  catch { toast('无法更新收藏列表，请检查浏览器存储。'); return; }
  refreshFavorites(updated);
  if (inFavorites()) {
    save();
    if (!view.endsWith('-list')) window.scrollTo(0, 0);
  }
  toast(added ? '已加入收藏' : '已取消收藏');
}

function favoriteList() {
  if (!bank.length) return `<section class="card empty"><h2>暂无收藏</h2><p>在题目旁点击「收藏」，就能在这里集中练习。</p>${btn('继续顺序刷题', 'sequence', '', 'primary')}</section>`;
  const start = practice.find(q => q.number >= state.position + 1 && !canAdvance(state, q)) ?? practice.find(q => !canAdvance(state, q));
  const action = start ? btn(state.updatedAt ? '继续刷题' : '开始刷题', 'practice-favorite', start.number - 1, 'primary')
    : practice.length ? btn('重刷收藏', 'ask-restart', '', 'primary') : '';
  return `<section class="card wrong-card"><div class="wrong-heading"><h2>收藏列表 <span class="subtle">${bank.length} 题</span></h2>${action}</div>
    <p class="subtle">按收藏顺序练习，进度独立保存。点击题目可直接作答，不背题自动跳过。</p>
    <div class="wrong-list">${bank.map(q => {
      const status = questionStatus(state, q.id);
      return `<div class="wrong-row"><button class="wrong-question" data-action="practice-favorite" data-value="${q.number - 1}"><span class="wrong-row-meta"><strong>原题号 ${q.originalNumber}${q.variantNumber ? ` · 701 差异题 ${q.variantNumber}` : ''}</strong><span class="status ${status}">${statusText[status]}</span>${isExcluded(q) ? '<span class="tag">不背</span>' : ''}</span><span class="wrong-stem">${esc(q.stem)}</span></button>${btn('取消收藏', 'toggle-favorite', favoriteKey(q), 'sm', `aria-label="取消收藏第 ${q.number} 题"`)}</div>`;
    }).join('')}</div></section>`;
}

function excludedList() {
  if (!excluded.size) return `<section class="card empty"><h2>暂无不背题</h2><p>在题目旁点击「加入不背」，所有题库都会跳过这道题。</p>${btn('继续顺序刷题', 'sequence', '', 'primary')}</section>`;
  return `<section class="card wrong-card"><div class="wrong-heading"><h2>不背列表 <span class="subtle">${excluded.size} 题</span></h2></div>
    <p class="subtle">所有题库共用，按原题号合并。移出后恢复练习，保留原有记录。</p>
    <div class="wrong-list">${[...excluded].reverse().map(([number, stem]) => `<div class="wrong-row">
      <div class="excluded-content"><strong>原题号 ${number}</strong><div>${esc(stem)}</div></div>
      ${btn('移出', 'toggle-excluded', number, 'sm', `aria-label="将原题第 ${number} 题移出不背列表"`)}</div>`).join('')}</div></section>`;
}

function dialog(title, body, actions, dismissible = true) {
  modal.innerHTML = `<h2>${title}</h2>${body}<div class="dialog-actions">${actions}</div>`;
  modal.dataset.required = dismissible ? 'false' : 'true';
  if (!modal.open) modal.showModal();
}

let availableBanks = [...QUESTION_BANKS], originalData, secondaryData;

async function loadPracticeBank(target) {
  if (target === QUESTION_BANKS[1]) return secondaryData ??= await loadQuestionBank(target);
  originalData ??= await loadQuestionBank(QUESTION_BANKS[0]);
  if (target !== FAVORITE_BANK) return originalData;
  secondaryData ??= await loadQuestionBank(QUESTION_BANKS[1]);
  favoriteCatalog ??= [...originalData.questions, ...secondaryData.questions.filter(isVariantQuestion)];
  // 原题和 701 的题目 ID 不同，术语和参考资料共用原题库的定义。
  return {
    questions: favoriteQuestions(favoriteCatalog, favorites),
    teaching: { ...originalData.teaching, questions: { ...originalData.teaching.questions, ...secondaryData.teaching.questions } },
  };
}

function openBankEditor(editing = false) {
  const source = editing ? activeBank : null;
  dialog(editing ? '编辑题库' : '按原题号创建题库', `<div class="bank-fields">
    <label>题库名称${editing ? '' : '（选填）'}<input id="bank-name" maxlength="32" value="${esc(source?.label)}" placeholder="${editing ? '请输入题库名称' : '留空自动命名'}"></label>
    <label>1396 题库原题号（1–1396）<textarea id="bank-numbers" rows="4" autofocus placeholder="1,2,3,4,5">${source?.numbers.join(',') ?? ''}</textarea></label>
    <span class="subtle">用逗号、空格或换行分隔。按输入顺序分组，重复题号只保留首次。</span>
    <label>每组题数<input id="group-size" type="number" min="1" max="1396" value="${source?.groupSize ?? DEFAULT_GROUP_SIZE}"></label>
    <span id="bank-preview" aria-live="polite"></span>
    ${editing ? '<label class="red" hidden><input type="checkbox" id="confirm-removal"> 确认删除移出题目的进度、错题和笔记</label>' : ''}</div>`,
    btn('取消', 'cancel') + btn(editing ? '保存修改' : '创建并开始', 'save-bank', '', 'primary'));
  previewBank();
}

function previewBank() {
  const preview = modal.querySelector('#bank-preview');
  const submit = modal.querySelector('[data-action="save-bank"]');
  const input = modal.querySelector('#bank-numbers').value;
  try {
    const selection = parseSelection(input, modal.querySelector('#group-size').valueAsNumber);
    const { numbers, groupCount, duplicates } = selection;
    preview.textContent = `共 ${numbers.length} 题，分为 ${groupCount} 组${duplicates ? `（已去除 ${duplicates} 个重复题号）` : ''}`;
    preview.className = 'green';
    const confirm = modal.querySelector('#confirm-removal');
    if (confirm) {
      const kept = new Set(numbers);
      const removed = activeBank.numbers.filter(number => !kept.has(number)).length;
      confirm.parentElement.hidden = !removed;
      if (removed) preview.textContent += `，将移除 ${removed} 题`;
      submit.disabled = removed > 0 && !confirm.checked;
    } else submit.disabled = false;
    return submit.disabled ? null : selection;
  } catch (error) {
    submit.disabled = true;
    preview.textContent = input ? error.message : '';
    preview.className = 'red';
  }
}

function saveCustomBank() {
  const selection = previewBank();
  if (!selection) return;
  try {
    const name = modal.querySelector('#bank-name').value;
    if (modal.querySelector('#confirm-removal')) {
      if (!flushNoteSave() || !save()) throw new Error('进度或笔记尚未保存，请先处理存储提示。');
      const updated = updateBank(localStorage, activeBank, name, selection, originalData.questions, bank[state.position].originalNumber);
      availableBanks = availableBanks.map(item => item.id === updated.id ? updated : item);
      void switchBank(updated.id, undefined, true);
      return;
    }
    const created = createBank(localStorage, name, selection);
    availableBanks.push(created);
    modal.close();
    render();
    void switchBank(created.id);
  } catch (error) {
    const preview = modal.querySelector('#bank-preview');
    preview.className = 'red';
    preview.textContent = `保存失败：${error.message}`;
  }
}

function confirmBankDeletion() {
  dialog('删除题库？', `<p>将永久删除「${esc(activeBank.label)}」的全部 ${activeBank.numbers.length} 道题及各组的进度、错题和笔记。原题库和其他题库不受影响。</p><p class="red" role="alert"></p>`,
    btn('取消', 'cancel') + btn('确认删除', 'delete-bank', '', 'danger'));
}

function removeCustomBank() {
  try {
    deleteBank(localStorage, activeBank);
    clearTimeout(noteSaveTimer);
    noteSaveTimer = null;
    availableBanks = availableBanks.filter(item => item.id !== activeBank.id);
    void switchBank(QUESTION_BANKS[0].id, undefined, true);
  } catch (error) {
    modal.querySelector('[role="alert"]').textContent = `删除失败：${error.message}`;
  }
}

function groupSelector() {
  const { numbers, groupSize, groupCount, index } = activeBank;
  if (!numbers) return '';
  const options = Array.from({ length: groupCount }, (_, i) => {
    const start = i * groupSize;
    return `<option value="${i}" ${i === index ? 'selected' : ''}>第 ${i + 1} 组 · ${start + 1}–${Math.min(start + groupSize, numbers.length)} 题</option>`;
  });
  return `<div class="group-controls"><label class="bank-selector">答题组<select id="group-select">${options.join('')}</select></label>
    <span>共 ${numbers.length} 题 · ${groupCount} 组</span>
    ${btn('上一组', 'change-group', index - 1, 'sm', index === 0 ? 'disabled' : '')}
    ${btn('下一组', 'change-group', index + 1, 'sm', index === groupCount - 1 ? 'disabled' : '')}
    ${btn('编辑题库', 'edit-bank', '', 'sm')}${btn('删除题库', 'ask-delete-bank', '', 'sm danger')}</div>`;
}

function bankSelector() {
  return `<label class="bank-selector" for="bank-select"><span>选择题库</span><select id="bank-select">${inFavorites() ? '<option value="favorites" selected disabled>收藏练习</option>' : ''}${availableBanks.map(item => `<option value="${item.id}" ${item.id === activeBank.id ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select></label>`;
}

function resetSelectors() {
  document.querySelector('#bank-select').value = activeBank.id;
  const group = document.querySelector('#group-select');
  if (group) group.value = activeBank.index;
}

async function switchBank(id, index, recordsChanged = false) {
  const definition = id === FAVORITE_BANK.id ? FAVORITE_BANK : availableBanks.find(item => item.id === id);
  if (!definition || switchingBank) return;
  const groupKey = `acp-study:${id}:group`;
  if (definition.numbers && index === undefined) {
    try { index = Number(localStorage.getItem(groupKey)); } catch { index = 0; }
  }
  const target = practiceGroup(definition, index);
  // 编辑或删除已更新存储，不能再用旧分组的内存记录覆盖它。
  const initial = !teachingData;
  if (!initial && !recordsChanged) {
    if (target.storageKey === activeBank.storageKey) return;
    if (!flushNoteSave() && !saveNotes()) { toast('笔记暂未保存，请保存成功后再切换题库。'); resetSelectors(); return; }
    if (blockedRaw === null && !stale && !save()) { toast('进度暂未保存，请保存成功后再切换题库。'); resetSelectors(); return; }
  }
  switchingBank = true; app.inert = true; app.setAttribute('aria-busy', 'true');
  try {
    // 完整加载后再切换上下文，失败时保留当前题库及尚在内存中的记录。
    const loaded = await loadPracticeBank(target);
    // 图片加载失败会修改当前题目，避免污染缓存中的原题。
    bank = target.numbers ? groupQuestions(loaded.questions, target) : loaded.questions.map(q => ({ ...q }));
    activeBank = target;
    teachingData = loaded.teaching;
    state = emptyState(); notes = emptyNotesStore();
    storageError = ''; blockedRaw = null; stale = false;
    noteStorageError = ''; blockedNoteRaw = null; noteSaveStatus = '已保存';
    noteEditor = null; noteDeleteConfirm = false;
    view = inFavorites() && (!initial || !bank.length || view === 'favorite-list') ? 'favorite-list' : 'sequence';
    reviewId = ''; wrongLimit = 20; mapFilter = 'all'; mapRange = 'all';
    modal.close(); load(); loadNotes(); refreshPractice();
    if (initial) {
      try {
        const saved = JSON.parse(sessionStorage.getItem('acp-study:wrong-view'));
        if (saved?.key === activeBank.storageKey) {
          view = saved.view === 'drill' && wrongQuestions().some(q => q.id === state.drill.currentId) ? 'drill' : 'wrong-list';
        }
      } catch { /* 禁用会话存储时仍可从错题集续刷。 */ }
    }
    if (!inFavorites()) previousBankId = activeBank.id;
    try {
      if (!inFavorites()) localStorage.setItem(ACTIVE_BANK_KEY, activeBank.id);
      if (target.numbers) localStorage.setItem(groupKey, String(target.index));
    }
    catch { toast('浏览器未能记住题库选择。'); }
    document.title = `${activeBank.label} · ACP 顺序刷题`;
    render({ revealCurrent: true }); promptProgressRecovery(); window.scrollTo(0, 0);
  } catch (error) {
    if (!initial) { resetSelectors(); toast(`切换失败：${error.message}`); }
    else app.innerHTML = `<main class="page">${bankSelector()}<section class="card empty"><h1>题库暂未加载成功</h1><p>${esc(error.message)}</p>${btn('重试加载', 'retry-bank')}<p>请运行 npm start 后访问终端显示的本地网址，也可选择另一套题库。</p></section></main>`;
  } finally { switchingBank = false; app.inert = false; app.removeAttribute('aria-busy'); }
}

function header() {
  const list = inWrong() ? wrongQuestions() : practice;
  const stats = progressStats(inWrong() ? state.drill : state, list);
  const restartButton = inWrong()
    ? btn('重刷错题', 'ask-restart-drill', '', 'toolbar-button', list.length ? '' : 'disabled')
    : btn(inFavorites() ? '重刷收藏' : activeBank.numbers ? '重刷本组' : '重新开始', 'ask-restart', '', 'toolbar-button', !practice.length && inFavorites() ? 'disabled' : '');
  const completed = stats.answered + stats.skipped;
  const tab = (action, label, active, count) => `<button data-action="${action}" class="tab ${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''}>${label}${count === undefined ? '' : ` <span>${count}</span>`}</button>`;
  return `<header class="page-header"><div><span class="page-eyebrow">每天一点，稳步掌握</span><h1>ACP 顺序刷题</h1></div><div class="header-actions">${bankSelector()}${btn('创建题库', 'open-bank', '', 'toolbar-button')}${restartButton}</div></header>
    ${groupSelector()}
    <nav class="tabs" aria-label="刷题模式">
      ${tab('sequence', '顺序刷题', view === 'sequence' && !inFavorites())}
      ${tab('wrong-list', '错题集', inWrong(), inWrong() ? list.length : stats.wrongCount)}
      ${tab('favorite-list', '收藏列表', inFavorites() && (view === 'sequence' || view === 'favorite-list'), favorites.size)}
      ${tab('excluded-list', '不背列表', view === 'excluded-list', excluded.size)}
      <span class="progress-summary">${inWrong() ? '错题练习' : inFavorites() ? '收藏' : '本轮'}进度 ${completed} / ${list.length}</span>
    </nav>
    <section class="study-progress" aria-label="本轮学习进度"><div class="progress-track" role="progressbar" aria-label="已完成题目" aria-valuemin="0" aria-valuemax="${list.length}" aria-valuenow="${completed}"><span style="width:${completed / (list.length || 1) * 100}%"></span></div><div class="progress-stats"><span>已答 <strong>${stats.answered}</strong></span><span class="green">答对 ${stats.correct}</span><span class="red">答错 ${stats.incorrect}</span>${stats.skipped ? `<span>缺图未计分 ${stats.skipped}</span>` : ''}<span class="progress-rule">提交后锁定答案</span></div></section>
    <div id="storage-warning" class="notice warning" role="alert" ${storageError ? '' : 'hidden'}>${esc(storageError)}</div>
    <div id="note-storage-warning" class="notice warning" role="alert" ${noteStorageError ? '' : 'hidden'}><span data-note-warning-text>${esc(noteStorageError)}</span> ${btn('下载旧笔记并重建', 'recover-notes', '', 'sm', blockedNoteRaw === null ? 'hidden' : '')}</div>`;
}

function questionMap() {
  const active = currentQuestion()?.id;
  const variantCount = (inWrong() ? navigationList() : bank).filter(isVariantQuestion).length;
  const filters = [['all', '全部'], ['unanswered', '未答'], ['wrong', '答错'], ...(variantCount ? [['variant', '差异题']] : [])];
  return `<aside class="map-sidebar" aria-label="题库地图"><details id="question-map" class="question-map" ${mapOpen ? 'open' : ''}><summary>${inWrong() ? (view === 'review' ? '原记录地图' : '错题地图') : '题库地图'}</summary>
    <div class="map-controls"><label class="map-jump-label">跳至题号<div class="map-jump"><input id="jump-number" type="number" min="1" max="${bank.length}" inputmode="numeric" placeholder="1–${bank.length}" aria-label="跳转题号">${btn('前往', 'jump-number', '', 'sm')}</div></label><label class="map-range-label">题号范围<select id="map-range"><option value="all" ${mapRange === 'all' ? 'selected' : ''}>全部题目</option>${Array.from({ length: Math.ceil(bank.length / 100) }, (_, i) => `<option value="${i}" ${mapRange === String(i) ? 'selected' : ''}>${i * 100 + 1}–${Math.min((i + 1) * 100, bank.length)} 题</option>`).join('')}</select></label></div>
    <div class="map-filters" role="group" aria-label="题目筛选">${filters.map(([value, label]) => `<button data-action="map-filter" data-value="${value}" aria-pressed="${mapFilter === value}">${label}</button>`).join('')}</div>
    <div class="map-legend"><span><i class="map-type single" aria-hidden="true"></i>单选</span><span><i class="map-type multiple" aria-hidden="true"></i>多选</span><span class="green">✓ 对</span><span class="red">× 错</span>${variantCount ? `<span class="map-variant-legend"><i aria-hidden="true">◆</i>差异题 ${variantCount}</span>` : ''}</div>
    <div class="map-grid" role="group" aria-label="题号与答题状态">${mapNumbers(active)}</div><p class="map-hint">${variantCount ? '◆ 与 1396 题库不完全一致。' : ''}${inWrong() ? '按题库题号显示，跳过不背题' : '灰底划线为不背题，可点击作答'}</p></details></aside>`;
}

function isVariantQuestion(q) {
  return q.comparison?.match === 'reviewed-variant';
}

function matchesMapFilter(q) {
  return mapFilter === 'all' || !isExcluded(q) && (mapFilter === 'variant' ? isVariantQuestion(q) : questionStatus(activeRound(), q.id) === mapFilter);
}

function mapNumbers(active) {
  const questions = inWrong() ? navigationList() : bank;
  return questions.map(q => {
      const index = q.number - 1;
      const status = questionStatus(activeRound(), q.id), current = q.id === active;
      if (!matchesMapFilter(q)) return '';
      if (mapRange !== 'all' && Math.floor(index / 100) !== Number(mapRange)) return '';
      const type = q.type === 'multiple' ? '多选' : '单选';
      const hidden = isExcluded(q);
      const variant = isVariantQuestion(q), description = (hidden ? '，不背' : '') + (q.originalNumber ? `，原题号 ${q.originalNumber}` : variant ? `，差异题，与 1396 题库第 ${q.comparison.originalNumber} 题不完全一致` : '');
      return `<button class="map-number ${status} ${hidden ? 'excluded' : ''} ${current ? 'current' : ''} ${variant ? 'variant' : ''}" data-action="jump-question" data-value="${index}" data-question-type="${q.type}" ${current ? 'aria-current="step"' : ''} aria-label="第 ${q.number} 题，${type}，${statusText[status]}${description}${current ? '，当前题目' : ''}" title="第 ${q.number} 题 · ${type} · ${statusText[status]}${description}"><span>${q.number}</span>${variant ? '<i class="map-variant-marker" aria-hidden="true">◆</i>' : ''}<i class="map-type ${q.type}" aria-hidden="true"></i><small class="map-result" aria-hidden="true">${status === 'correct' ? '✓' : status === 'wrong' ? '×' : status === 'skipped' ? '–' : ''}</small></button>`;
    }).join('') || '<p class="map-empty">此范围暂无符合条件的题目</p>';
}

function refreshMap() {
  document.querySelector('.map-grid').innerHTML = mapNumbers(currentQuestion()?.id);
  document.querySelectorAll('[data-action="map-filter"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.value === mapFilter)));
  revealMapCurrent();
}

function revealMapCurrent() {
  const grid = document.querySelector('.map-grid'), current = grid?.querySelector('.current');
  if (!grid?.clientHeight || !current) return;
  const top = current.offsetTop, bottom = top + current.offsetHeight;
  if (top < grid.scrollTop || bottom > grid.scrollTop + grid.clientHeight) grid.scrollTop = top - (grid.clientHeight - current.offsetHeight) / 2;
}

function render({ revealCurrent = false } = {}) {
  if (revealCurrent) {
    app.style.minHeight = '';
    app.style.removeProperty('--question-offset');
  }
  flushNoteSave();
  if (noteEditor && (view.endsWith('-list') || noteEditor.questionId !== currentQuestion()?.id)) { noteEditor = null; noteDeleteConfirm = false; }
  const focused = document.activeElement;
  const focusNote = focused?.matches('#note-input') && noteEditor ? { key: focused.dataset.noteKey, start: focused.selectionStart, end: focused.selectionEnd } : null;
  const existing = document.querySelector('#question-map');
  const mapScroll = document.querySelector('.map-grid')?.scrollTop || 0;
  if (existing) mapOpen = existing.open;
  const content = view === 'favorite-list' ? favoriteList() : view === 'wrong-list' ? wrongList() : view === 'excluded-list' ? excludedList() : questionView(currentQuestion());
  app.innerHTML = `<div class="page">${header()}<div class="study-layout"><main id="main" tabindex="-1">${content}</main>${bank.length ? questionMap() : ''}</div><footer class="page-footer">${esc(activeBank.label)} · 进度、错题与笔记按${activeBank.numbers ? '答题组' : '题库'}独立保存</footer></div>`;
  if (bank.length) document.querySelector('.map-grid').scrollTop = mapScroll;
  if (revealCurrent) revealMapCurrent();
  const field = document.querySelector('#note-input');
  if (field) {
    field.style.height = 'auto'; field.style.height = `${Math.max(100, field.scrollHeight)}px`;
    if (focusNote && field.dataset.noteKey === focusNote.key) { field.focus({ preventScroll: true }); field.setSelectionRange(focusNote.start, focusNote.end); }
  }
  updateSubmitButton();
}

function questionImageReady(q) {
  if (!q.image) return true;
  const image = document.querySelector('[data-question-image]');
  return Boolean(!q.missingImage && image?.dataset.questionImage === q.id && image.complete && image.naturalWidth);
}

function updateSubmitButton() {
  const q = currentQuestion(), button = document.querySelector('[data-action="submit"]');
  if (!q || !button) return;
  const ready = questionImageReady(q);
  button.disabled = !ready || !activeRound().drafts[q.id]?.length;
  button.querySelector('span').textContent = ready ? '提交答案' : '原图加载中…';
  button.querySelector('kbd').hidden = !ready;
}

function actionButton(label, action, value, keys, style = '', disabled = false) {
  const symbols = { ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter' };
  const symbol = keys.split(' ').map(key => symbols[key]).join(' / ');
  return btn(`<span>${label}</span><kbd aria-hidden="true">${symbol}</kbd>`, action, value, style,
    `aria-keyshortcuts="${keys}" ${disabled ? 'disabled' : ''}`);
}

function questionView(q) {
  if (!q) return `<section class="card empty"><h2>当前范围内的题目均已加入不背</h2><p>可以从地图点选题目作答，或移出不背列表后继续练习。</p>${btn('查看不背列表', 'excluded-list')}</section>`;
  const round = activeRound();
  const record = round.answers[q.id], status = questionStatus(round, q.id);
  const show = canAdvance(round, q);
  const selected = record?.selected || round.drafts[q.id] || [];
  const list = navigationList();
  const previous = adjacentQuestion(list, q.number, -1), next = adjacentQuestion(list, q.number, 1);
  const hidden = isExcluded(q);
  const key = favoriteKey(q), saved = favorites.has(key);
  const favoriteButton = btn(`<span aria-hidden="true">${saved ? '★' : '☆'}</span> ${saved ? '取消收藏' : '收藏'}`, 'toggle-favorite', key, 'collection-button favorite-button', `aria-pressed="${saved}"`);
  let primaryAction;
  if (show && inWrong() && !next) {
    primaryAction = actionButton('返回错题集', 'wrong-list', '', 'Enter', 'primary');
  } else if (show && inFavorites() && view === 'sequence' && !next) {
    primaryAction = actionButton('返回收藏列表', 'favorite-list', '', 'Enter', 'primary');
  } else if (show && activeBank.numbers && view === 'sequence' && !next) {
    primaryAction = btn('再刷本组', 'ask-restart', '', 'primary');
    if (activeBank.index + 1 < activeBank.groupCount) primaryAction += btn('进入下一组', 'change-group', activeBank.index + 1);
  } else if (show) primaryAction = next ? actionButton('下一题', 'step', 1, 'Enter ArrowRight', 'primary') : btn('已到最后一题', 'step', 1, 'primary', 'disabled');
  else if (q.missingImage) primaryAction = btn('确认缺图', 'confirm-missing', q.id, 'primary');
  else primaryAction = actionButton('提交答案', 'submit', '', 'Enter', 'primary', !selected.length);
  if (hidden && !show && next) primaryAction = actionButton('下一题', 'step', 1, 'ArrowRight') + primaryAction;
  return `${inWrong() ? `<div class="review-heading">${btn('返回错题集', 'wrong-list', '', 'text-button')}<span>${view === 'review' ? '原答题记录' : '错题练习'} ${list.indexOf(q) + 1} / ${list.length}</span></div>` : ''}
    ${inFavorites() && view === 'sequence' ? `<div class="review-heading">${btn('返回收藏列表', 'favorite-list', '', 'text-button')}<span>收藏练习${q.variantNumber ? ` · 701 差异题 ${q.variantNumber}` : ''}</span></div>` : ''}
    <section class="card question-card"><div class="question-meta"><div class="question-labels"><span class="question-number">第 ${q.number} 题 <span class="subtle">/ ${bank.length}</span></span>${q.originalNumber ? `<span class="tag">原题号 ${q.originalNumber}</span>` : ''}<span class="tag">${q.type === 'multiple' ? '多选' : '单选'}</span><span class="status ${status}">${statusText[status]}</span><span class="note-count" data-question-note-count ${countNotes(notes, q.id) ? '' : 'hidden'}>笔记 ${countNotes(notes, q.id)}</span></div><div class="collections">${favoriteButton}${btn(view === 'drill' && record?.correct ? '已掌握，移出错题集' : state.wrong[q.id] ? '移出错题集' : '加入错题集', 'toggle-wrong', q.id, `collection-button ${state.wrong[q.id] ? 'saved' : ''}`)}${btn(hidden ? '移出不背' : '加入不背', 'toggle-excluded', originalNumber(q), `collection-button ${hidden ? 'saved' : ''}`)}</div></div>
    <h2 class="question-stem">${esc(q.stem)}</h2>
    ${q.image && !q.missingImage ? `<figure class="question-image"><a href=".${esc(q.image)}" target="_blank" rel="noopener noreferrer" aria-label="查看第 ${q.number} 题原图（新窗口打开）"><img src=".${esc(q.image)}" data-question-image="${esc(q.id)}" alt="第 ${q.number} 题的原题图片" decoding="async"></a><figcaption>点击图片查看原图，可放大阅读代码</figcaption></figure>` : ''}
    ${q.missingImage ? `<p class="notice warning">${record ? '原图未能加载，请刷新页面后重试。' : '这道题的原图未能加载，暂不计分。请刷新重试，或确认缺图后查看讲解并继续。'}</p>` : ''}
    <p class="answer-hint">${q.type === 'multiple' ? '多选 · 再按同一键取消选择' : '单选 · 提交后本轮不可修改'}</p>
    <div class="options" role="group" aria-label="选择答案">${q.options.map((o, index) => {
      const checked = selected.includes(o.key), right = show && q.answer.includes(o.key), wrong = show && checked && !right;
      return `<div class="option-shell ${show ? 'locked' : ''} ${checked ? 'selected' : ''} ${right ? 'right' : ''} ${wrong ? 'incorrect' : ''}"><div class="option-line"><label class="option"><input type="${q.type === 'single' ? 'radio' : 'checkbox'}" name="answer" aria-keyshortcuts="${esc(o.key)}${index < 9 ? ` ${index + 1}` : ''}" value="${esc(o.key)}" ${checked ? 'checked' : ''} ${show || q.missingImage ? 'disabled' : ''}><kbd class="option-key">${esc(o.key)}${index < 9 ? `<span aria-hidden="true"> / ${index + 1}</span>` : ''}</kbd><span class="option-text">${esc(o.text)}</span><span class="option-mark" ${right || wrong ? `aria-label="${right ? '题库正确选项' : '错误选项'}"` : ''}>${right ? '✓' : wrong ? '×' : ''}</span></label>${noteButton(q, o.key)}</div>${optionNoteHTML(q, o.key)}</div>`;
    }).join('')}</div>
    <div class="question-actions" role="group" aria-label="答题操作">${actionButton('上一题', 'step', -1, 'ArrowLeft', '', !previous)}${show ? resultSummary(q, record) : ''}<div class="actions-right">${primaryAction}</div></div>
    ${show ? explanation(q, record) : ''}${wholeQuestionNote(q)}</section>`;
}

function resultSummary(q, record) {
  const status = !record ? 'unscored' : record.correct ? 'correct' : 'wrong';
  const title = !record ? '缺图 · 不计分' : record.correct ? '✓ 回答正确' : '× 回答错误';
  return `<div class="answer-result ${status}" id="answer-result" tabindex="-1" role="status">
    <strong>${title}</strong>
    ${record && !record.correct ? `<span>你的答案 ${record.selected.join('')}</span>` : ''}
    <span>${record ? '正确答案' : '参考答案'} ${q.answer.join('')}</span>
  </div>`;
}

function sourceDetails(ids, label = '查看来源') {
  const items = [...new Set(ids || [])].map(id => teachingData.references[id]).filter(Boolean);
  if (!items.length) return '';
  return `<details class="course-reference"><summary>${esc(label)}</summary>${items.map(ref => ref.kind === 'course'
    ? `<div class="source-entry"><strong>项目课程 · ${esc(ref.title.replace(/^[\d_]+/, '').replace(/_/g, ' '))}</strong><p class="source-location">${esc(ref.file)} · ${ref.format === 'pdf' ? `第 ${ref.page} 页` : `单元格 ${ref.cell + 1}`}</p><blockquote>${esc(ref.quote)}</blockquote></div>`
    : `<div class="source-entry"><a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">补充 · ${esc(ref.title)} ↗</a><p>${esc(ref.reason)}</p><p class="source-location">核查日期：${esc(ref.checkedOn)}</p></div>`).join('')}</details>`;
}

function explanation(q, record) {
  const content = teachingData.questions[q.id];
  return `<section class="explanation" id="explanation">
    <section class="answer-analysis"><h3><span class="section-index">01</span>解析</h3>
    ${content.notice ? `<p class="analysis-notice">${esc(content.notice)}</p>` : ''}<p class="analysis-summary">${esc(content.summary)}</p>
    <ul class="option-analysis">${content.optionNotes.map(note => `<li><span class="analysis-key ${note.chosen ? 'chosen' : ''}">${esc(note.key)} · 题库${note.chosen ? '应选' : '不选'}</span><div><p>${esc(note.text)}</p></div></li>`).join('')}</ul>
    ${sourceDetails(content.evidence, '原理来源')}</section>
    <section class="concept-intro"><h3><span class="section-index">02</span>概念简介 <span class="concept-count">${content.conceptIds.length} 个概念</span></h3><dl>${content.conceptIds.map(id => { const concept = teachingData.glossary[id]; return `<div class="concept-entry"><dt>${esc(concept.term)}</dt><dd>${esc(concept.definition)}${sourceDetails(concept.evidence, concept.sourceKind === 'course' ? '项目课程' : concept.sourceKind === 'mixed' ? '课程与补充' : '补充来源')}</dd></div>`; }).join('')}</dl></section>
    <div class="reading-actions">${view === 'review' ? btn('练习此题', 'drill', q.id) : ''}</div></section>`;
}

function wrongList() {
  const list = wrongQuestions();
  if (!list.length) return `<section class="card empty"><h2>暂无错题</h2>${inFavorites() ? btn('返回收藏列表', 'favorite-list', '', 'primary') : btn('继续顺序刷题', 'sequence', '', 'primary')}</section>`;
  const start = nextDrillQuestion(state.drill, list);
  const action = start ? btn(state.drill.currentId ? '继续刷题' : '开始刷题', 'drill', start.id, 'primary')
    : btn('重刷错题', 'ask-restart-drill', '', 'primary');
  return `<section class="card wrong-card"><div class="wrong-heading"><h2>错题集 <span class="subtle">${list.length} 题</span></h2>${action}</div>
    <p class="subtle">${start ? '点击题干重新作答，点击「原记录」查看之前的答案和解析。' : '本轮错题已练完。点击题干查看本轮解析，或重刷错题。'}答对后可手动移出。</p>
    <div class="wrong-list">${list.slice(0, wrongLimit).map(q => {
      const status = questionStatus(state.drill, q.id);
      return `<div class="wrong-row"><button class="wrong-question" data-action="drill" data-value="${esc(q.id)}">
        <span class="wrong-row-meta"><strong>第 ${q.number} 题${q.originalNumber ? ` · 原题号 ${q.originalNumber}` : ''}</strong><span class="status ${status}">${statusText[status]}</span>${state.wrong[q.id].reason === 'manual' ? '<span class="subtle">手动加入</span>' : ''}</span>
        <span class="wrong-stem">${esc(q.stem)}</span></button>
        <div class="wrong-actions">${canAdvance(state, q) ? btn('原记录', 'review', q.id, 'sm') : ''}${btn('移出', 'toggle-wrong', q.id, 'sm')}</div></div>`;
    }).join('')}</div>
    ${list.length > wrongLimit ? btn('再显示 20 道', 'more-wrong', '', 'load-more') : ''}</section>`;
}

function renderQuestionNavigation(preserveScroll, { modeChanged = false, fromMap = false } = {}) {
  if (!preserveScroll) {
    render({ revealCurrent: true });
    window.scrollTo(0, 0);
    return;
  }

  // 切题时保留页头和进度条，在移除长解析之前保证页面不会缩到当前视口以上。
  const top = Math.max(0, window.scrollY);
  const mapTop = document.querySelector('.map-grid').scrollTop;
  app.style.minHeight = `calc(100dvh + ${top}px)`;
  if (modeChanged) {
    render();
    revealMapCurrent();
  } else {
    flushNoteSave();
    noteEditor = null;
    noteDeleteConfirm = false;
    document.querySelector('#main').innerHTML = questionView(currentQuestion());
    document.querySelector('#map-range').value = mapRange;
    refreshMap();
    updateSubmitButton();
  }
  if (fromMap) document.querySelector('.map-grid').scrollTop = mapTop;

  // 从解析深处切题时只下移答题区域，页头始终留在原位。
  const offset = parseFloat(app.style.getPropertyValue('--question-offset')) || 0;
  const nextOffset = Math.max(0, offset - document.querySelector('#main').getBoundingClientRect().top);
  app.style.setProperty('--question-offset', `${nextOffset}px`);
  if (window.scrollY !== top) window.scrollTo(0, top);
}

// 用户向上滚动时收回临时留白，保持题卡相对视口的位置。
window.addEventListener('scroll', () => {
  const offset = parseFloat(app.style.getPropertyValue('--question-offset'));
  if (!offset || document.querySelector('#main').getBoundingClientRect().top <= 1) return;
  const top = Math.max(0, window.scrollY - offset);
  app.style.removeProperty('--question-offset');
  app.style.minHeight = `calc(100dvh + ${top}px)`;
  window.scrollTo(0, top);
}, { passive: true });

function openWrongQuestion(id, mode, { preserveScroll = false, fromMap = false } = {}) {
  const q = wrongQuestions().find(q => q.id === id);
  if (!q || (mode === 'review' && !canAdvance(state, q))) {
    toast('该题不在当前错题范围内。'); return;
  }
  const modeChanged = mode !== view;
  view = mode;
  if (mode === 'review') reviewId = id;
  else { state.drill.currentId = id; save(); }
  showMapQuestion(q);
  renderQuestionNavigation(preserveScroll, { modeChanged, fromMap });
  document.querySelector('#main')?.focus({ preventScroll: true });
}

function step(delta) {
  const q = currentQuestion();
  if (!q) return;
  if (delta > 0 && !isExcluded(q) && !canAdvance(activeRound(), q)) { toast('请先提交当前题，缺图题请先确认缺图。'); return; }
  const next = adjacentQuestion(navigationList(), q.number, delta);
  if (!next) return;
  navigateToQuestion(next.number - 1);
}

function showMapQuestion(q) {
  if (!matchesMapFilter(q)) mapFilter = 'all';
  if (mapRange !== 'all') mapRange = String(Math.floor((q.number - 1) / 100));
}

function navigateToQuestion(position, { fromMap = false } = {}) {
  const target = bank[position];
  if (!target) return;
  if (inWrong()) {
    openWrongQuestion(target.id, view === 'review' ? 'review' : 'drill', { preserveScroll: true, fromMap });
    return;
  }
  if (!jumpToQuestion(state, position, bank.length)) return;
  const modeChanged = view !== 'sequence';
  inspecting = isExcluded(target); view = 'sequence'; showMapQuestion(target); save();
  renderQuestionNavigation(true, { modeChanged, fromMap });
  document.querySelector('#main')?.focus({ preventScroll: true });
}

function restart() {
  state = restartProgress(state); resumePractice(); mapFilter = 'all'; mapRange = 'all';
  view = 'sequence'; modal.close(); save(); render({ revealCurrent: true }); window.scrollTo(0, 0);
}

function promptProgressRecovery() {
  if (blockedRaw !== null) {
    dialog('本地进度需要恢复', '<p>发现无法读取的旧记录。可以先下载原始记录，再重新建立进度；旧版的存储记录不会被删除。</p>', `${btn('下载旧记录并重新开始', 'recover', '', 'primary')}${btn('暂不覆盖', 'continue')}`, false);
  }
}

function downloadOldRecord() {
  const url = URL.createObjectURL(new Blob([blockedRaw], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `${activeBank.id}-旧进度恢复记录.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  blockedRaw = null; storageError = ''; restart();
}

modal.addEventListener('cancel', event => {
  if (modal.dataset.required === 'true') event.preventDefault();
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]'); if (!button || button.disabled || switchingBank) return;
  event.preventDefault();
  if (stale && button.dataset.action !== 'reload') { toast('另一个页面更新了进度，请先刷新。'); return; }
  const { action, value } = button.dataset;
  switch (action) {
    case 'skip': document.querySelector('#main')?.focus(); break;
    case 'open-bank': openBankEditor(); break;
    case 'edit-bank': openBankEditor(true); break;
    case 'ask-delete-bank': confirmBankDeletion(); break;
    case 'delete-bank': removeCustomBank(); break;
    case 'save-bank': saveCustomBank(); break;
    case 'change-group': void switchBank(activeBank.id, Number(value)); break;
    case 'retry-bank': void switchBank(activeBank.id); break;
    case 'continue': modal.close(); save(); break;
    case 'cancel': modal.close(); break;
    case 'restart': restart(); break;
    case 'ask-restart': dialog('重新开始练习？', `<p>将重新开始「${esc(activeBank.label)}」${activeBank.numbers ? `第 ${activeBank.index + 1} 组（仅本组）` : ''}，清空本轮答案和作答状态，保留错题集、不背列表和笔记。其他题库不受影响。</p>`, `${btn('取消', 'cancel')}${btn('重新开始', 'restart', '', 'primary')}`); break;
    case 'sequence':
      if (inFavorites()) { void switchBank(availableBanks.find(item => item.id === previousBankId)?.id ?? QUESTION_BANKS[0].id); break; }
      resumePractice(); view = 'sequence'; render({ revealCurrent: true }); window.scrollTo(0, 0); break;
    case 'toggle-favorite': toggleFavorite(value); break;
    case 'practice-favorite': {
      const position = Number(value);
      if (!jumpToQuestion(state, position, bank.length)) break;
      view = 'sequence'; inspecting = isExcluded(bank[position]); showMapQuestion(bank[position]);
      save(); renderQuestionNavigation(false); break;
    }
    case 'toggle-excluded': toggleExcluded(Number(value)); break;
    case 'favorite-list':
      if (!inFavorites()) { void switchBank(FAVORITE_BANK.id); break; }
      view = action; render({ revealCurrent: true }); window.scrollTo(0, 0); break;
    case 'excluded-list':
    case 'wrong-list': mapFilter = 'all'; mapRange = 'all'; view = action; render({ revealCurrent: true }); window.scrollTo(0, 0); break;
    case 'more-wrong': wrongLimit += 20; render(); break;
    case 'review':
    case 'drill': openWrongQuestion(value, action); break;
    case 'ask-restart-drill':
      dialog('重刷错题？', '<p>仅清空当前错题练习的答案和草稿，保留错题、笔记和原答题进度。</p>', btn('取消', 'cancel') + btn('重刷错题', 'restart-drill', '', 'primary')); break;
    case 'restart-drill': {
      modal.close();
      const list = wrongQuestions();
      if (!list.length) break;
      restartDrill(state, list);
      mapFilter = 'all'; mapRange = 'all';
      openWrongQuestion(list[0].id, 'drill'); break;
    }
    case 'toggle-wrong': {
      const removingCurrent = (view === 'drill' || view === 'review') && currentQuestion()?.id === value;
      const index = removingCurrent ? navigationList().findIndex(q => q.id === value) : -1;
      const added = toggleWrong(state, value);
      if (removingCurrent && !added) {
        const remaining = navigationList();
        const next = remaining[Math.min(index, remaining.length - 1)];
        if (!next) view = 'wrong-list';
        else {
          if (view === 'review') reviewId = next.id;
          else state.drill.currentId = next.id;
          showMapQuestion(next);
        }
      }
      save(); render({ revealCurrent: removingCurrent });
      if (removingCurrent) window.scrollTo(0, 0);
      toast(added ? '已加入错题集' : '已移出错题集'); break;
    }
    case 'confirm-missing': {
      const q = currentQuestion(); if (!q?.missingImage) break;
      confirmMissingImage(activeRound(), q); save(); render();
      document.querySelector('#answer-result')?.focus({ preventScroll: true });
      break;
    }
    case 'map-filter': mapFilter = value; refreshMap(); break;
    case 'jump-number': {
      const input = document.querySelector('#jump-number');
      const number = Number(input.value);
      if (!Number.isInteger(number) || number < 1 || number > bank.length) { toast(`请输入 1–${bank.length} 之间的题号`); input.focus(); break; }
      navigateToQuestion(number - 1); break;
    }
    case 'step': step(Number(value)); break;
    case 'note-edit': {
      const q = currentQuestion(); if (!q || (value !== 'question' && !q.options.some(option => option.key === value))) break;
      flushNoteSave();
      noteEditor = { questionId: q.id, key: value }; noteDeleteConfirm = false;
      noteSaveStatus = noteStorageError ? '暂未保存' : getNote(notes, q.id, value).trim() ? '已保存' : '尚未填写';
      render(); focusNoteEditor(); break;
    }
    case 'note-done': {
      if (!flushNoteSave() && !saveNotes()) { toast('笔记暂未保存，请稍后重试。'); break; }
      const key = noteEditor?.key;
      const hasText = key && getNote(notes, currentQuestion().id, key).trim();
      noteEditor = null; noteDeleteConfirm = false; render();
      document.querySelector(`[data-action="note-edit"][data-value="${key}"]`)?.focus({ preventScroll: true });
      toast(hasText ? '笔记已保存' : '笔记已收起');
      break;
    }
    case 'note-delete':
      flushNoteSave(); noteDeleteConfirm = true; render();
      document.querySelector('[data-action="note-delete-cancel"]')?.focus({ preventScroll: true }); break;
    case 'note-delete-cancel': noteDeleteConfirm = false; render(); focusNoteEditor(); break;
    case 'note-delete-confirm': {
      const q = currentQuestion(); if (!q || noteEditor?.questionId !== q.id || noteEditor.key !== value) break;
      clearTimeout(noteSaveTimer); noteSaveTimer = null;
      setNote(notes, q, value, '');
      const saved = saveNotes();
      noteEditor = null; noteDeleteConfirm = false; render();
      document.querySelector(`[data-action="note-edit"][data-value="${value}"]`)?.focus({ preventScroll: true });
      toast(saved ? '笔记已删除' : '删除暂未保存，请稍后重试。'); break;
    }
    case 'recover-notes':
      dialog('下载旧笔记并重建？', '<p>会先下载无法读取的原始笔记，再保存当前页面中的新笔记。答题进度和错题集不会改变。</p>', `${btn('取消', 'cancel')}${btn('下载并重建', 'confirm-recover-notes', '', 'primary')}`); break;
    case 'confirm-recover-notes': {
      if (blockedNoteRaw === null) break;
      const url = URL.createObjectURL(new Blob([blockedNoteRaw], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = `${activeBank.id}-笔记恢复记录.json`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      try { localStorage.setItem(activeBank.notesKey, JSON.stringify(notes)); blockedNoteRaw = null; noteStorageError = ''; }
      catch { noteStorageError = '旧笔记已下载，但新笔记仍未能保存。'; }
      modal.close(); render(); break;
    }
    case 'jump-question': {
      navigateToQuestion(Number(value), { fromMap: true }); break;
    }
    case 'submit': {
      const q = currentQuestion(); if (!q) break;
      const round = activeRound();
      if (round.answers[q.id]) break;
      if (!questionImageReady(q)) { toast('请等待原图加载完成后再提交。'); break; }
      try {
        const record = submitAnswer(round, q, round.drafts[q.id] || []);
        save(); render();
        document.querySelector('#answer-result')?.focus({ preventScroll: true });
        if (view !== 'drill' && !record.correct && !isExcluded(q)) toast('已自动收录到错题集');
      } catch (error) { toast(error.message); }
      break;
    }
    case 'recover': downloadOldRecord(); break;
    case 'reload': location.reload(); break;
  }
});

document.addEventListener('change', event => {
  if (switchingBank) return;
  if (event.target.id === 'group-select') { void switchBank(activeBank.id, Number(event.target.value)); return; }
  if (event.target.id === 'bank-select') { void switchBank(event.target.value); return; }
  if (event.target.id === 'map-range') { mapRange = event.target.value; refreshMap(); return; }
  if (event.target.name !== 'answer' || stale) return;
  const q = currentQuestion();
  const round = activeRound();
  if (!q || q.missingImage || round.answers[q.id]) return;
  round.drafts[q.id] = [...document.querySelectorAll('input[name="answer"]:checked')].map(input => input.value);
  round.updatedAt = Date.now();
  document.querySelectorAll('.option-shell').forEach(option => option.classList.toggle('selected', option.querySelector('input').checked));
  updateSubmitButton();
  save();
});

document.addEventListener('load', event => {
  if (event.target.matches?.('[data-question-image]')) updateSubmitButton();
}, true);

document.addEventListener('error', event => {
  if (!event.target.matches?.('[data-question-image]')) return;
  const q = currentQuestion();
  if (!q || q.id !== event.target.dataset.questionImage) return;
  q.missingImage = true; render();
}, true);

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
      switchingBank || stale || modal.open) return;
  const { target, key } = event;
  if (target.id === 'jump-number' && key === 'Enter') {
    event.preventDefault();
    if (!event.repeat) document.querySelector('[data-action="jump-number"]').click();
    return;
  }
  if (target.isContentEditable || target.closest('textarea, select, input:not([name="answer"])')) return;
  const card = document.querySelector('.question-card');
  if (!card) return;

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (event.shiftKey) return;
    event.preventDefault();
    if (!event.repeat) step(key === 'ArrowLeft' ? -1 : 1);
    return;
  }
  if (key === 'Enter') {
    if (target.closest('button, a, summary')) return;
    event.preventDefault();
    if (!event.repeat) card.querySelector('.question-actions button[aria-keyshortcuts~="Enter"]:enabled')?.click();
    return;
  }
  if (!/^[1-9a-z]$/i.test(key)) return;
  const options = [...card.querySelectorAll('input[name="answer"]')];
  const option = /^[1-9]$/.test(key) ? options[Number(key) - 1] : options.find(input => input.value === key.toUpperCase());
  if (!option || option.disabled) return;
  event.preventDefault();
  if (event.repeat) return;
  option.focus({ preventScroll: true });
  option.click();
  option.closest('.option-shell').scrollIntoView({ block: 'nearest' });
});

document.addEventListener('input', event => {
  const field = event.target;
  if (field.id === 'bank-numbers' && modal.querySelector('#confirm-removal')) modal.querySelector('#confirm-removal').checked = false;
  if (field.matches('#bank-name, #bank-numbers, #group-size, #confirm-removal')) { previewBank(); return; }
  if (!field.matches('#note-input')) return;
  const q = currentQuestion();
  if (!q || noteEditor?.questionId !== q.id || noteEditor.key !== field.dataset.noteKey) return;
  try { setNote(notes, q, noteEditor.key, field.value); }
  catch (error) { toast(error.message); return; }
  field.style.height = 'auto'; field.style.height = `${Math.max(100, field.scrollHeight)}px`;
  updateNoteBadges(q); showNoteSaveStatus('保存中…');
  clearTimeout(noteSaveTimer);
  noteSaveTimer = setTimeout(() => { noteSaveTimer = null; saveNotes(); }, 700);
});

document.addEventListener('focusout', event => { if (event.target.matches('#note-input')) flushNoteSave(); });
window.addEventListener('pagehide', () => {
  flushNoteSave();
  // 只在当前标签页恢复收藏视图，不覆盖常规题库的选择。
  try {
    if (inWrong()) sessionStorage.setItem('acp-study:wrong-view', JSON.stringify({ key: activeBank.storageKey, view }));
    else sessionStorage.removeItem('acp-study:wrong-view');
    if (inFavorites()) sessionStorage.setItem(FAVORITES_KEY, JSON.stringify({ previousBankId, view }));
    else sessionStorage.removeItem(FAVORITES_KEY);
  } catch { /* 仍可通过收藏列表恢复本地进度。 */ }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) flushNoteSave(); });

document.addEventListener('toggle', event => {
  if (event.target.id !== 'question-map') return;
  if (mapOpen === event.target.open) return;
  mapOpen = event.target.open;
  if (mapOpen) revealMapCurrent();
}, true);

window.addEventListener('storage', event => {
  if (event.key === FAVORITES_KEY && teachingData) {
    try { refreshFavorites(loadFavorites(localStorage)); }
    catch { toast('其他页面的收藏列表未能读取。'); }
    return;
  }
  if (event.key === EXCLUDED_KEY && teachingData) {
    try { excluded = loadExcluded(localStorage); }
    catch { toast('其他页面的不背列表未能读取。'); return; }
    refreshPractice(); render(); return;
  }
  // 重分组时，进度或笔记事件可能先到。核对题库后再合并，避免旧分组回写。
  const groupEvent = activeBank.numbers && (event.key === activeBank.notesKey || event.key === activeBank.storageKey);
  if (event.key === CUSTOM_BANKS_KEY || groupEvent) {
    try { availableBanks = [...QUESTION_BANKS, ...customBanks(localStorage)]; }
    catch { toast('自定义题库暂时无法读取。'); return; }
    const current = inFavorites() ? FAVORITE_BANK : availableBanks.find(item => item.id === activeBank.id);
    if (!current || current.label !== activeBank.label || current.groupSize !== activeBank.groupSize ||
        current.numbers?.join() !== activeBank.numbers?.join()) {
      stale = true;
      clearTimeout(noteSaveTimer);
      noteSaveTimer = null;
      dialog('题库已变更', '<p>其他页面修改或删除了当前题库，请刷新后继续。</p>', btn('刷新', 'reload', '', 'primary'), false);
      return;
    }
    if (event.key === CUSTOM_BANKS_KEY) {
      if (bank.length) render();
      return;
    }
  }
  if (event.key === activeBank.notesKey) {
    if (!event.newValue || blockedNoteRaw !== null) return;
    try {
      notes = mergeNotesStores(notes, restoreNotesStore(JSON.parse(event.newValue), recordQuestions()));
      if (JSON.stringify(notes) !== event.newValue) saveNotes();
      if (document.activeElement?.matches('#note-input')) updateNoteBadges(currentQuestion());
      else render();
    } catch { noteStorageError = '其他页面的笔记未能读取，当前页面的笔记仍保留。'; showNoteSaveStatus('暂未保存'); }
    return;
  }
  if (!bank.length || event.key !== activeBank.storageKey || event.newValue === JSON.stringify(state)) return;
  stale = true; storageError = '另一个页面更新了学习进度，请刷新后继续。'; render();
  dialog('学习进度已更新', '<p>为避免覆盖另一个页面的记录，请刷新后继续。</p>', btn('刷新并读取进度', 'reload', '', 'primary'), false);
});

try { excluded = loadExcluded(localStorage); }
catch { toast('不背列表暂时无法读取，原记录已保留。'); }
try { availableBanks.push(...customBanks(localStorage)); }
catch { toast('自定义题库暂时无法读取，原记录已保留。'); }
try { favorites = loadFavorites(localStorage); }
catch { toast('收藏列表暂时无法读取，原记录已保留。'); }
try {
  activeBank = selectedBank(localStorage, availableBanks);
  const session = JSON.parse(sessionStorage.getItem(FAVORITES_KEY));
  if (session?.previousBankId) {
    previousBankId = session.previousBankId;
    activeBank = FAVORITE_BANK;
    if (session.view !== 'sequence') view = 'favorite-list';
  }
} catch { /* 存储被禁用时仍可打开默认题库。 */ }
await switchBank(activeBank.id);

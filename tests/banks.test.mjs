import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { EXCLUDED_KEY, loadExcluded, originalNumber, practiceQuestions, adjacentQuestion, ACTIVE_BANK_KEY, QUESTION_BANKS, selectedBank, loadQuestionBank, parseSelection, customBanks, createBank, updateBank, deleteBank, CUSTOM_BANKS_KEY, practiceGroup, groupQuestions } from '../banks.mjs';
import { STORAGE_KEY, LEGACY_STORAGE_KEY, progressStats, emptyState, restoreState, submitAnswer, confirmMissingImage, restartProgress } from '../core.mjs';
import { NOTES_STORAGE_KEY, emptyNotesStore, setNote, getNote, restoreNotesStore } from '../notes.mjs';
import { sha256 } from '../scripts/course-source.mjs';
import * as favorites from '../banks.mjs';

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');
const original = JSON.parse(await read('data/questions.json'));
const text = await read('data/acp-701/questions.json'), bank = JSON.parse(text);
const teaching = JSON.parse(await read('data/acp-701/explanations.json'));
const report = JSON.parse(await read('data/acp-701/bank-report.json'));
const overrides = JSON.parse(await read('scripts/acp-701-overrides.json'));

test('首次使用默认原题库，原进度、旧版迁移及笔记存储键保持兼容', () => {
  const [previous, added] = QUESTION_BANKS;
  assert.equal(previous.storageKey, STORAGE_KEY);
  assert.equal(previous.notesKey, NOTES_STORAGE_KEY);
  assert.equal(previous.legacyKey, LEGACY_STORAGE_KEY);
  assert.equal(added.legacyKey, undefined);
  assert.equal(selectedBank({ getItem: () => null }), previous);
  assert.equal(selectedBank({ getItem: () => 'deleted-bank' }), previous);
  assert.equal(selectedBank({ getItem: () => { throw new Error('blocked'); } }), previous);
  assert.equal(selectedBank({ getItem: key => key === ACTIVE_BANK_KEY ? added.id : null }), added);
  assert.equal(new Set(QUESTION_BANKS.flatMap(b => [b.storageKey, b.notesKey])).size, 4);
});

test('701题顺序、原题号、差异指纹及2869个选项解析完整，12道图片题已补齐', () => {
  assert.equal(bank.length, 701);
  assert.equal(bank.at(-1).sourceNumber, 715);
  assert.equal(new Set(bank.map(q => q.id)).size, 701);
  assert.equal(bank.filter(q => q.type === 'single').length, 472);
  assert.equal(bank.filter(q => q.type === 'multiple').length, 229);
  assert.equal(bank.filter(q => q.missingImage).length, 0);
  assert.equal(bank.filter(q => q.image).length, 12);
  assert.deepEqual(report.missingImages, []);
  assert.equal(report.oldExplanationsImported, false);
  assert.equal(report.exactMatches, 693);
  assert.equal(report.reviewedVariants, 8);
  assert.equal(report.explainedOptions, 2869);
  assert.equal(teaching.questionSha256, sha256(text));
  assert.equal(report.questionSha256, sha256(text));
  for (const [i, q] of bank.entries()) {
    assert.equal(q.number, i + 1);
    assert.ok(q.sourceNumber >= q.number);
    assert.equal(Object.hasOwn(q, 'explanation'), false);
    const c = teaching.questions[q.id];
    assert.ok(c.summary.length >= 16);
    assert.ok(c.conceptIds.length);
    assert.deepEqual(c.optionNotes.map(n => n.key), q.options.map(o => o.key));
    for (const n of c.optionNotes) {
      assert.equal(n.chosen, q.answer.includes(n.key));
      assert.ok(n.text.length >= 10);
      assert.ok(n.evidence.length);
      for (const id of n.evidence) assert.ok(teaching.references[id]);
    }
    for (const id of c.conceptIds) assert.ok(teaching.glossary[id]);
    const mapping = report.mappings.find(m => m.id === q.id);
    const source = original.find(p => p.id === mapping.sourceQuestionId);
    if (mapping.match === 'exact') {
      for (const key of ['type', 'stem', 'options', 'answer']) assert.deepEqual(q[key], source[key]);
    } else {
      assert.equal(overrides[q.id].questionSha256, sha256(JSON.stringify(q)));
      assert.equal(overrides[q.id].sourceQuestionSha256, sha256(JSON.stringify(source)));
    }
    if (q.missingImage) {
      assert.match(c.notice, /图/);
      const state = emptyState(); confirmMissingImage(state, q);
      assert.deepEqual(restoreState(state, bank).answers, {});
    }
  }
});

test('差异题按新选项解释：按需 RAG 的正确答案为 D，向量化不增加模型参数', () => {
  const rag = teaching.questions['20387'];
  assert.match(rag.optionNotes[2].text, /每轮.*违反/);
  assert.match(rag.optionNotes[3].text, /意图识别.*改写/);
  assert.equal(rag.optionNotes[3].chosen, true);
  assert.match(teaching.questions['18464'].optionNotes[3].text, /不会增加.*参数数量/);
  assert.match(teaching.questions['24580'].summary, /图中 A.*chat_history/);
});

test('即使两库题目 ID 相同，进度、草稿、错题、缺图及笔记也按存储键分别恢复', () => {
  const storage = new Map(), [left, right] = QUESTION_BANKS;
  const q = bank.find(q => !q.missingImage), missing = { ...q, id: 'test:missing-image', missingImage: true };
  const first = emptyState(), second = emptyState();
  const wrong = q.options.find(o => !q.answer.includes(o.key)).key;
  submitAnswer(first, q, [wrong], 100);
  confirmMissingImage(first, missing, 101);
  second.position = 10; second.drafts[q.id] = q.answer;
  const leftNotes = emptyNotesStore(), rightNotes = emptyNotesStore();
  setNote(leftNotes, q, 'question', '原库笔记', 100);
  setNote(rightNotes, q, 'question', '新库笔记', 101);
  for (const [definition, state, notes] of [[left, first, leftNotes], [right, second, rightNotes]]) {
    storage.set(definition.storageKey, JSON.stringify(state)); storage.set(definition.notesKey, JSON.stringify(notes));
  }
  const firstSaved = storage.get(left.storageKey), leftNotesSaved = storage.get(left.notesKey);
  const restored = restoreState(JSON.parse(storage.get(right.storageKey)), bank);
  assert.equal(restored.position, 10);
  assert.deepEqual(restored.answers, {}); assert.deepEqual(restored.wrong, {}); assert.deepEqual(restored.skipped, {});
  assert.deepEqual(restored.drafts[q.id], q.answer);
  storage.set(right.storageKey, JSON.stringify(restartProgress(restored)));
  assert.equal(storage.get(left.storageKey), firstSaved);
  assert.equal(storage.get(left.notesKey), leftNotesSaved);
  assert.equal(getNote(restoreNotesStore(JSON.parse(storage.get(left.notesKey)), bank), q.id), '原库笔记');
  assert.equal(getNote(restoreNotesStore(JSON.parse(storage.get(right.notesKey)), bank), q.id), '新库笔记');
});

test('加载验证失败会拒绝残缺题库，后续仍可重新加载完整题库', async () => {
  const definition = QUESTION_BANKS[1];
  const fetcher = async url => ({ ok: true, json: async () => structuredClone(url === definition.questions ? bank : url === definition.comparison ? report : teaching) });
  await assert.rejects(() => loadQuestionBank(definition, async () => ({ ok: false })), /无法读取/);
  await assert.rejects(() => loadQuestionBank(definition, async url => ({ ok: true, json: async () => url === definition.questions ? bank : { ...teaching, questions: {} } })), /不完整/);
  const loaded = await loadQuestionBank(definition, fetcher);
  assert.equal(loaded.questions.length, 701);
  assert.ok(loaded.teaching.questions[bank[0].id]);
});

test('701差异标记来自逐题对照映射，原题库不附加标记，对照过期或重复时拒绝加载', async () => {
  const definition = QUESTION_BANKS[1];
  const fetcher = comparison => async url => ({ ok: true, json: async () => structuredClone(url === definition.questions ? bank : url === definition.comparison ? comparison : teaching) });
  const loaded = await loadQuestionBank(definition, fetcher(report));
  const variants = loaded.questions.filter(q => q.comparison?.match === 'reviewed-variant');
  assert.deepEqual(variants.map(q => q.number), [1, 189, 197, 264, 387, 411, 426, 429]);
  assert.deepEqual(variants.map(q => q.comparison.originalNumber), [1, 119, 148, 8, 435, 805, 363, 131]);
  assert.equal(loaded.questions.filter(q => q.comparison.match === 'exact').length, 693);
  assert.equal(bank.some(q => q.comparison), false);
  await assert.rejects(() => loadQuestionBank(definition, fetcher({ ...report, questionSha256: 'outdated' })), /对照数据不匹配/);
  await assert.rejects(() => loadQuestionBank(definition, fetcher({ ...report, mappings: report.mappings.map((mapping, i) => i === 0 ? report.mappings[1] : mapping) })), /重复题目/);
  await assert.rejects(() => loadQuestionBank(definition, fetcher({ ...report, mappings: report.mappings.map((mapping, i) => i === 0 ? { ...mapping, number: 999 } : mapping) })), /对照数据不完整/);
  const originalTeaching = JSON.parse(await read('data/explanations.json'));
  const previous = QUESTION_BANKS[0];
  const previousLoaded = await loadQuestionBank(previous, async url => ({ ok: true, json: async () => structuredClone(url === previous.questions ? original : originalTeaching) }));
  assert.equal(previousLoaded.questions.some(q => q.comparison), false);
});

test('按输入顺序选择原题，去重并拒绝非法题号和组大小', () => {
  assert.deepEqual(parseSelection('5，3 1\n2、4,03'), {
    numbers: [5, 3, 1, 2, 4], groupSize: 50, groupCount: 1, duplicates: 1,
  });
  for (const input of ['', ', ，', '1,0', '1397', '-1', '3.2', '2e1', '1,a']) {
    assert.throws(() => parseSelection(input), /题号/);
  }
  for (const size of [0, -1, 1.5, NaN, 1397]) assert.throws(() => parseSelection('1', size), /每组/);
});

test('默认每组 50 题，保留尾组和原题 ID，组内重新编号', () => {
  const definition = parseSelection(Array.from({ length: 101 }, (_, i) => 1396 - i).join(','));
  assert.equal(definition.groupCount, 3);
  assert.equal(practiceGroup(definition).groupNumbers.length, 50);
  assert.equal(practiceGroup(definition, 1).groupNumbers[0], 1346);
  const last = groupQuestions(original, practiceGroup(definition, 2));
  assert.deepEqual(last, [{ ...original[1295], originalNumber: 1296, number: 1 }]);
  assert.equal(original[1295].number, 1296);
  assert.equal(practiceGroup(definition, 3).index, 0);
});

test('创建后可恢复多套自选题库，各组进度和笔记互相隔离', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const selection = parseSelection('1,2,3,4,5', 2);
  const first = createBank(storage, ' 专项 ', selection);
  const second = createBank(storage, '', selection);
  assert.throws(() => createBank(storage, '专项', selection), /已存在/);
  storage.setItem(ACTIVE_BANK_KEY, first.id);
  const saved = customBanks(storage);
  assert.equal(saved.length, 2);
  const restored = selectedBank(storage, [...QUESTION_BANKS, ...saved]);
  assert.equal(restored.label, '专项');
  const groups = [0, 1, 2].map(i => practiceGroup(restored, i));
  assert.deepEqual(groups.map(g => g.groupNumbers), [[1, 2], [3, 4], [5]]);
  const all = [...QUESTION_BANKS, ...groups, practiceGroup(second)];
  assert.equal(new Set(all.flatMap(g => [g.storageKey, g.notesKey])).size, all.length * 2);
});

function bankStorage() {
  const data = new Map();
  return {
    data, getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key),
  };
}

test('编辑分组保留当前题、答案、草稿、错题和笔记，清理移除题目及旧组', () => {
  const storage = bankStorage();
  const source = createBank(storage, '练习', parseSelection('1,2,3,4,5', 2));
  const [one, two, three, four, five] = original;
  const first = practiceGroup(source), second = practiceGroup(source, 1), third = practiceGroup(source, 2);
  const state = emptyState(), notes = emptyNotesStore();
  submitAnswer(state, one, one.answer);
  state.drafts[two.id] = two.answer;
  setNote(notes, one, 'question', '第一题');
  setNote(notes, two, 'question', '移除');
  storage.setItem(first.storageKey, JSON.stringify(state));
  storage.setItem(first.notesKey, JSON.stringify(notes));
  const next = emptyState();
  next.wrong[three.id] = { reason: 'manual', addedAt: 123 };
  next.drill.currentId = three.id;
  submitAnswer(next.drill, three, three.answer);
  next.drafts[four.id] = four.answer;
  storage.setItem(second.storageKey, JSON.stringify(next));
  const lastNotes = emptyNotesStore();
  setNote(lastNotes, five, 'A', '选项笔记');
  storage.setItem(third.notesKey, JSON.stringify(lastNotes));
  const updated = updateBank(storage, source, '新名称', parseSelection('5,3,6,4,1', 3), original, 1);
  assert.equal(customBanks(storage)[0].label, '新名称');
  assert.equal(storage.getItem(`acp-study:${source.id}:group`), '1');
  const left = JSON.parse(storage.getItem(first.storageKey)), right = JSON.parse(storage.getItem(second.storageKey));
  assert.equal(right.position, 1);
  assert.equal(right.answers[one.id].correct, true);
  assert.deepEqual(right.drafts, { [four.id]: four.answer });
  assert.deepEqual(left.wrong, next.wrong);
  assert.equal(left.drill.currentId, three.id);
  assert.equal(left.drill.answers[three.id].correct, true);
  assert.deepEqual(right.drill.answers, {});
  assert.deepEqual(left.answers, {});
  assert.equal(getNote(JSON.parse(storage.getItem(first.notesKey)), five.id, 'A'), '选项笔记');
  assert.equal(getNote(JSON.parse(storage.getItem(second.notesKey)), one.id), '第一题');
  assert.equal(storage.getItem(third.notesKey), null);
  assert.ok(![...storage.data.values()].some(value => value.includes(two.id)));
  assert.throws(() => deleteBank(storage, source), /已变更/);
  assert.throws(() => updateBank(storage, updated, ' ', parseSelection('1'), original), /名称/);
});

test('改名保留原组记录，拒绝重名，删除只清理目标自选题库', () => {
  const storage = bankStorage(), selection = parseSelection('1,2', 1);
  const a = createBank(storage, '甲', selection), b = createBank(storage, '乙', selection);
  storage.setItem(ACTIVE_BANK_KEY, a.id);
  storage.setItem(practiceGroup(a).storageKey, '旧记录');
  storage.setItem(practiceGroup(a, 1).notesKey, '旧笔记');
  storage.setItem(practiceGroup(b).storageKey, '保留');
  assert.throws(() => updateBank(storage, a, '乙', selection, original), /已存在/);
  const renamed = updateBank(storage, a, '丙', selection, original);
  assert.equal(storage.getItem(practiceGroup(renamed).storageKey), '旧记录');
  deleteBank(storage, renamed);
  assert.equal(storage.getItem(ACTIVE_BANK_KEY), QUESTION_BANKS[0].id);
  assert.equal(storage.getItem(practiceGroup(b).storageKey), '保留');
  assert.equal(customBanks(storage).length, 1);
  assert.ok(!JSON.stringify([...storage.data]).includes(a.id));
  assert.throws(() => deleteBank(storage, QUESTION_BANKS[0]));
});

test('重分组写入失败时恢复原有记录和题库配置', () => {
  const storage = bankStorage();
  const source = createBank(storage, '测试', parseSelection('1,2'));
  const state = emptyState();
  submitAnswer(state, original[1], original[1].answer);
  storage.setItem(practiceGroup(source).storageKey, JSON.stringify(state));
  const before = new Map(storage.data);
  storage.setItem = (key, value) => {
    if (key === CUSTOM_BANKS_KEY) throw new Error('写入失败');
    storage.data.set(key, value);
  };
  assert.throws(() => updateBank(storage, source, '测试', parseSelection('1,2', 1), original, 2), /写入失败/);
  assert.deepEqual(storage.data, before);
});

test('不背列表按原题号跨库生效，组内序号与原题号互不混淆', () => {
  const storage = bankStorage();
  assert.equal(loadExcluded(storage).size, 0);
  const mapping = report.mappings.find(m => m.match === 'reviewed-variant' && m.number !== m.sourceNumber);
  const number = mapping.sourceNumber;
  const variant = { ...bank[mapping.number - 1], comparison: { originalNumber: number } };
  const group = groupQuestions(original, { groupNumbers: [number, mapping.number] });
  storage.setItem(EXCLUDED_KEY, JSON.stringify([[originalNumber(variant), variant.stem]]));
  const excluded = loadExcluded(storage);
  assert.deepEqual(practiceQuestions([original[number - 1], variant], excluded), []);
  assert.deepEqual(practiceQuestions(group, excluded), [group[1]]);
  excluded.delete(number);
  assert.deepEqual(practiceQuestions(group, excluded), group);
  storage.setItem(EXCLUDED_KEY, '[[0,"无效"]]');
  assert.throws(() => loadExcluded(storage));
});

test('前后翻题跳过连续不背题，保留原答题与错题记录', () => {
  const questions = original.slice(0, 5);
  const state = emptyState();
  const q = questions[1];
  submitAnswer(state, q, [q.options.find(o => !q.answer.includes(o.key)).key]);
  const list = practiceQuestions(questions, new Map([[2, q.stem], [3, ''], [5, '']]));
  assert.equal(adjacentQuestion(list, 1, 1), questions[3]);
  assert.equal(adjacentQuestion(list, 2, 1), questions[3]);
  assert.equal(adjacentQuestion(list, 4, -1), questions[0]);
  assert.equal(adjacentQuestion(list, 4, 1), undefined);
  assert.equal(adjacentQuestion([], 1, 1), undefined);
  assert.deepEqual(progressStats(state, list), progressStats(emptyState()));
  assert.equal(progressStats(state, questions).wrongCount, 1);
  assert.equal(progressStats(state, questions).incorrect, 1);
});

test('收藏跨题库去重，701 差异题保留独立的题面、选项和原题号', () => {
  const mapped = report.mappings.map((m, i) => ({ ...bank[i], comparison: { match: m.match, originalNumber: m.sourceNumber } }));
  const exact = mapped.find(q => q.comparison.match === 'exact' && originalNumber(q) !== q.number);
  const variant = mapped.find(q => q.comparison.match === 'reviewed-variant' && originalNumber(q) !== q.number);
  const [custom] = groupQuestions(original, { groupNumbers: [originalNumber(exact)] });
  const keys = new Set([exact, custom, variant, original[originalNumber(variant) - 1]].map(q => favorites.favoriteKey(q)));
  assert.equal(keys.size, 3);
  const list = favorites.favoriteQuestions([...original, ...mapped.filter(q => q.comparison.match === 'reviewed-variant')], keys);
  assert.deepEqual(list.map(q => q.number), [1, 2, 3]);
  assert.deepEqual(list.map(favorites.favoriteKey), [...keys]);
  assert.equal(list[0].id, custom.id);
  assert.equal(list[1].id, variant.id);
  assert.equal(list[1].originalNumber, originalNumber(variant));
  assert.equal(list[1].variantNumber, variant.number);
  assert.deepEqual(list[1].options, variant.options);
  assert.deepEqual(practiceQuestions(list, new Map([[originalNumber(variant), '']])), [list[0]]);
});

test('收藏按加入顺序持久化，重读后增删，不覆盖损坏的记录', () => {
  const storage = bankStorage();
  const [a, b] = original.map(q => favorites.favoriteKey(q));
  assert.equal(favorites.loadFavorites(storage).size, 0);
  for (const key of [b, a, b]) favorites.setFavorite(storage, key, true);
  assert.deepEqual([...favorites.loadFavorites(storage)], [b, a]);
  assert.deepEqual([...favorites.setFavorite(storage, b, false)], [a]);
  storage.setItem(favorites.FAVORITES_KEY, '[null]');
  assert.throws(() => favorites.setFavorite(storage, b, true), /收藏/);
  assert.equal(storage.getItem(favorites.FAVORITES_KEY), '[null]');
});

test('收藏增删后按题目 ID 续刷，移出当前题优先接续下一题，允许空列表', () => {
  const [a, b, c] = original;
  assert.equal(favorites.favoritePosition([b, c], b.id, 1), 0);
  assert.equal(favorites.favoritePosition([a, c], b.id, 1), 1);
  assert.equal(favorites.favoritePosition([a], b.id, 1), 0);
  assert.equal(favorites.favoritePosition([], b.id, 1), 0);
  for (const definition of QUESTION_BANKS) {
    assert.notEqual(favorites.FAVORITE_BANK.storageKey, definition.storageKey);
    assert.notEqual(favorites.FAVORITE_BANK.notesKey, definition.notesKey);
  }
});

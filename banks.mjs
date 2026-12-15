import { emptyState, restoreState, STORAGE_KEY, LEGACY_STORAGE_KEY } from './core.mjs';
import { emptyNotesStore, restoreNotesStore, NOTES_STORAGE_KEY } from './notes.mjs';

export const ACTIVE_BANK_KEY = 'acp-study:active-bank:v1';
export const QUESTION_BANKS = [
  { id: 'acp-1396', label: 'ACP 1396 题（原题库）', count: 1396, questions: './data/questions.json', explanations: './data/explanations.json', storageKey: STORAGE_KEY, notesKey: NOTES_STORAGE_KEY, legacyKey: LEGACY_STORAGE_KEY },
  { id: 'acp-701', label: 'ACP 701 题', count: 701, questions: './data/acp-701/questions.json', explanations: './data/acp-701/explanations.json', comparison: './data/acp-701/bank-report.json', storageKey: 'acp-study:acp-701:sequential:v2', notesKey: 'acp-study:acp-701:notes:v1' },
];

export function selectedBank(storage, banks = QUESTION_BANKS) {
  try { return banks.find(bank => bank.id === storage.getItem(ACTIVE_BANK_KEY)) || QUESTION_BANKS[0]; }
  catch { return QUESTION_BANKS[0]; }
}

export async function loadQuestionBank(definition, fetcher = fetch) {
  const [questionResponse, explanationResponse, comparisonResponse] = await Promise.all([fetcher(definition.questions), fetcher(definition.explanations), ...(definition.comparison ? [fetcher(definition.comparison)] : [])]);
  if (!questionResponse.ok || !explanationResponse.ok || (comparisonResponse && !comparisonResponse.ok)) throw new Error('题库或解析文件无法读取，请稍后重试');
  const questions = await questionResponse.json(), teaching = await explanationResponse.json();
  if (!Array.isArray(questions) || questions.length !== definition.count || new Set(questions.map(q => q.id)).size !== questions.length) throw new Error('题库数量或题目 ID 不正确');
  if (teaching.version !== 3) throw new Error('解析数据版本不匹配，请重新生成解析');
  questions.sort((a, b) => a.number - b.number);
  for (const [index, q] of questions.entries()) {
    const content = teaching.questions?.[q.id];
    if (q.number !== index + 1 || !content || content.optionNotes?.length !== q.options.length || !content.conceptIds?.length || content.conceptIds.some(id => !teaching.glossary?.[id])) throw new Error('题目或逐项解析不完整');
  }
  if (comparisonResponse) {
    const comparison = await comparisonResponse.json();
    if (comparison.questionSha256 !== teaching.questionSha256 || comparison.count !== questions.length || !Array.isArray(comparison.mappings) || comparison.mappings.length !== questions.length) throw new Error('题库对照数据不匹配，请重新生成题库');
    const mappings = new Map(comparison.mappings.map(mapping => [mapping.id, mapping]));
    if (mappings.size !== questions.length) throw new Error('题库对照数据包含重复题目');
    for (const q of questions) {
      const mapping = mappings.get(q.id);
      if (!mapping || mapping.number !== q.number || !['exact', 'reviewed-variant'].includes(mapping.match) || !Number.isInteger(mapping.sourceNumber) || mapping.sourceNumber < 1) throw new Error('题库对照数据不完整');
      q.comparison = { match: mapping.match, originalNumber: mapping.sourceNumber };
    }
  }
  return { questions, teaching };
}

export const CUSTOM_BANKS_KEY = 'acp-study:custom-banks:v1';
export const DEFAULT_GROUP_SIZE = 50;

export function parseSelection(input, groupSize = DEFAULT_GROUP_SIZE) {
  const limit = QUESTION_BANKS[0].count;
  const tokens = input.split(/[,，、\s]+/).filter(Boolean);
  if (!tokens.length) throw new Error('请输入至少一个原题号');
  const invalid = tokens.find(token => !/^\d+$/.test(token) || Number(token) < 1 || Number(token) > limit);
  if (invalid) throw new Error(`“${invalid.slice(0, 20)}”无效，请输入 1–${limit} 的整数题号`);
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > limit) throw new Error(`每组题数须为 1–${limit} 的整数`);
  const numbers = [...new Set(tokens.map(Number))];
  return { numbers, groupSize, groupCount: Math.ceil(numbers.length / groupSize), duplicates: tokens.length - numbers.length };
}

export function customBanks(storage) {
  const records = JSON.parse(storage.getItem(CUSTOM_BANKS_KEY) ?? '[]');
  return records.map(({ id, label, numbers, groupSize }) => {
    if (!/^custom-[a-f0-9-]+$/.test(id) || typeof label !== 'string' || !label.trim() ||
        !Array.isArray(numbers) || !numbers.every(Number.isInteger)) throw new Error('自定义题库记录无效');
    const selection = parseSelection(numbers.join(','), groupSize);
    return { id, label, ...selection };
  });
}

function serializeBanks(records) {
  return JSON.stringify(records, ['id', 'label', 'numbers', 'groupSize']);
}

export function createBank(storage, name, selection) {
  const records = customBanks(storage);
  let index = records.length + 1;
  let label = name.trim();
  const exists = value => [...QUESTION_BANKS, ...records].some(item => item.label === value);
  if (!label) {
    while (exists(`自选题库 ${index}`)) index++;
    label = `自选题库 ${index}`;
  }
  if (exists(label)) throw new Error('题库名称已存在，请换一个名称');
  const record = { id: `custom-${crypto.randomUUID()}`, label, numbers: selection.numbers, groupSize: selection.groupSize };
  storage.setItem(CUSTOM_BANKS_KEY, serializeBanks([...records, record]));
  return { ...record, groupCount: selection.groupCount };
}

export function practiceGroup(definition, index = 0) {
  if (!definition.numbers) return definition;
  if (!Number.isInteger(index) || index < 0 || index >= definition.groupCount) index = 0;
  const start = index * definition.groupSize;
  const key = `acp-study:${definition.id}:${index}`;
  return {
    ...definition, index, groupNumbers: definition.numbers.slice(start, start + definition.groupSize),
    storageKey: `${key}:sequential:v2`, notesKey: `${key}:notes:v1`,
  };
}

export function groupQuestions(original, group) {
  return group.groupNumbers.map((originalNumber, index) => ({
    ...original[originalNumber - 1], number: index + 1, originalNumber,
  }));
}

function checkedRecords(storage, bank) {
  const records = customBanks(storage);
  const saved = records.find(item => item.id === bank.id);
  if (!saved || serializeBanks([saved]) !== serializeBanks([bank])) throw new Error('题库已变更，请刷新后重试');
  return records;
}

// 先在内存中准备全部变化，写入失败时按逆序恢复，避免只迁移部分题组。
function applyChanges(storage, changes) {
  const previous = [];
  const write = (key, value) => value === null ? storage.removeItem(key) : storage.setItem(key, value);
  try {
    for (const [key, value] of changes) {
      const before = storage.getItem(key);
      if (before === value) continue;
      write(key, value);
      previous.push([key, before]);
    }
  } catch (error) {
    for (const [key, value] of previous.reverse()) write(key, value);
    throw error;
  }
}

function groupKeys(bank) {
  const changes = new Map();
  for (let i = 0; i < bank.groupCount; i++) {
    const group = practiceGroup(bank, i);
    changes.set(group.storageKey, null);
    changes.set(group.notesKey, null);
  }
  return changes;
}

export function deleteBank(storage, bank) {
  const records = checkedRecords(storage, bank).filter(item => item.id !== bank.id);
  const changes = groupKeys(bank);
  changes.set(`acp-study:${bank.id}:group`, null);
  if (storage.getItem(ACTIVE_BANK_KEY) === bank.id) changes.set(ACTIVE_BANK_KEY, QUESTION_BANKS[0].id);
  changes.set(CUSTOM_BANKS_KEY, serializeBanks(records));
  applyChanges(storage, changes);
}

function regroup(storage, bank, updated, original, currentNumber) {
  const changes = groupKeys(bank);
  const combined = emptyState(), notes = emptyNotesStore(), positions = new Set();
  const drillPositions = new Set();
  for (let i = 0; i < bank.groupCount; i++) {
    const group = practiceGroup(bank, i);
    const questions = groupQuestions(original, group);
    const progress = storage.getItem(group.storageKey), rawNotes = storage.getItem(group.notesKey);
    if (progress !== null) {
      const state = restoreState(JSON.parse(progress), questions);
      for (const field of ['answers', 'drafts', 'wrong', 'skipped']) Object.assign(combined[field], state[field]);
      for (const field of ['answers', 'drafts', 'skipped']) Object.assign(combined.drill[field], state.drill[field]);
      drillPositions.add(state.drill.currentId);
      positions.add(group.groupNumbers[state.position]);
      combined.updatedAt = Math.max(combined.updatedAt, state.updatedAt);
    }
    if (rawNotes !== null) Object.assign(notes.items, restoreNotesStore(JSON.parse(rawNotes), questions).items);
  }
  const currentIndex = Math.max(0, updated.numbers.indexOf(currentNumber));
  const active = Math.floor(currentIndex / updated.groupSize);
  changes.set(`acp-study:${bank.id}:group`, String(active));
  for (let i = 0; i < updated.groupCount; i++) {
    const group = practiceGroup(updated, i);
    const questions = groupQuestions(original, group);
    combined.position = i === active ? currentIndex % updated.groupSize
      : Math.max(0, group.groupNumbers.findIndex(number => positions.has(number)));
    // 恢复函数按题目 ID 筛选，只写入新组中仍存在的记录。
    combined.drill.currentId = questions.find(q => drillPositions.has(q.id))?.id ?? '';
    const state = restoreState(combined, questions);
    const store = restoreNotesStore(notes, questions);
    const hasProgress = state.position || [state.answers, state.drafts, state.wrong, state.skipped].some(items => Object.keys(items).length);
    if (hasProgress) changes.set(group.storageKey, JSON.stringify(state));
    if (Object.keys(store.items).length) changes.set(group.notesKey, JSON.stringify(store));
  }
  return changes;
}

export function updateBank(storage, bank, name, selection, original, currentNumber) {
  const records = checkedRecords(storage, bank);
  const label = name.trim();
  if (!label) throw new Error('请输入题库名称');
  if ([...QUESTION_BANKS, ...records].some(item => item.id !== bank.id && item.label === label)) throw new Error('题库名称已存在，请换一个名称');
  const updated = { id: bank.id, label, ...selection };
  const changed = bank.groupSize !== updated.groupSize || bank.numbers.join() !== updated.numbers.join();
  const changes = changed ? regroup(storage, bank, updated, original, currentNumber) : new Map();
  changes.set(CUSTOM_BANKS_KEY, serializeBanks(records.map(item => item.id === bank.id ? updated : item)));
  applyChanges(storage, changes);
  return updated;
}

export const FAVORITES_KEY = 'acp-study:favorites:v1';
export const FAVORITE_BANK = {
  id: 'favorites', label: '收藏练习',
  storageKey: 'acp-study:favorites:sequential:v2', notesKey: 'acp-study:favorites:notes:v1',
};

// 完全相同的题按原题号合并；差异题可能有不同的选项和答案。
export function favoriteKey(q) {
  return q.comparison?.match === 'reviewed-variant' ? `701:${q.variantNumber ?? q.number}` : String(originalNumber(q));
}

export function loadFavorites(storage) {
  const keys = JSON.parse(storage.getItem(FAVORITES_KEY) ?? '[]');
  if (!Array.isArray(keys) || !keys.every(key => {
    if (typeof key !== 'string' || !/^(701:)?[1-9]\d*$/.test(key)) return false;
    return key.startsWith('701:') ? Number(key.slice(4)) <= QUESTION_BANKS[1].count : Number(key) <= QUESTION_BANKS[0].count;
  })) throw new Error('收藏列表记录无效');
  return new Set(keys);
}

export function setFavorite(storage, key, added) {
  const favorites = loadFavorites(storage);
  if (added) favorites.add(key);
  else favorites.delete(key);
  storage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
  return favorites;
}

export function favoriteQuestions(catalog, favorites) {
  const byKey = new Map(catalog.map(q => [favoriteKey(q), q]));
  return [...favorites].map((key, index) => {
    const q = byKey.get(key);
    if (!q) throw new Error('收藏题目未找到');
    return { ...q, number: index + 1, originalNumber: originalNumber(q), variantNumber: q.comparison ? q.number : undefined };
  });
}

export function favoritePosition(list, currentId, position) {
  const index = list.findIndex(q => q.id === currentId);
  return index >= 0 ? index : Math.max(0, Math.min(position, list.length - 1));
}

export const EXCLUDED_KEY = 'acp-study:excluded:v1';

export function originalNumber(q) {
  return q.originalNumber ?? q.comparison?.originalNumber ?? q.number;
}

export function loadExcluded(storage) {
  const entries = JSON.parse(storage.getItem(EXCLUDED_KEY) ?? '[]');
  if (!Array.isArray(entries) || !entries.every(entry => Array.isArray(entry) &&
      Number.isInteger(entry[0]) && entry[0] > 0 && entry[0] <= QUESTION_BANKS[0].count &&
      typeof entry[1] === 'string')) throw new Error('不背列表记录无效');
  return new Map(entries);
}

// 保留完整题库的题号和位置，地图可以直接打开不背题。
export function practiceQuestions(bank, excluded) {
  return bank.filter(q => !excluded.has(originalNumber(q)));
}

export function adjacentQuestion(list, number, delta) {
  return delta > 0 ? list.find(q => q.number > number) : list.findLast(q => q.number < number);
}

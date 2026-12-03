export const NOTES_STORAGE_KEY = 'acp-study:notes:v1';
export const NOTE_LIMIT = 5000;

export function emptyNotesStore() {
  return { version: 1, items: {} };
}

export function getNote(store, questionId, key = 'question') {
  return store.items[questionId]?.[key]?.text || '';
}

export function countNotes(store, questionId) {
  return Object.values(store.items[questionId] || {}).filter(note => note.text.trim()).length;
}

export function setNote(store, question, key, text, now = Date.now()) {
  if (key !== 'question' && !question.options.some(option => option.key === key)) throw new Error('笔记对应的选项不存在');
  if (typeof text !== 'string' || text.length > NOTE_LIMIT) throw new Error(`笔记最多 ${NOTE_LIMIT} 个字符`);
  if (!Number.isFinite(now) || now < 0) throw new Error('笔记保存时间无效');
  const entry = store.items[question.id] ||= {};
  // 删除也保留时间戳，防止其他标签页的旧内容把已删除笔记恢复出来。
  const record = { text, updatedAt: Math.max(now, (entry[key]?.updatedAt || 0) + 1) };
  entry[key] = record;
  return record;
}

export function restoreNotesStore(input, bank) {
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!object(input) || input.version !== 1 || !object(input.items)) throw new Error('笔记格式无法读取');
  const store = emptyNotesStore();
  const questions = new Map(bank.map(question => [question.id, question]));
  for (const [id, entry] of Object.entries(input.items)) {
    const question = questions.get(id);
    if (!question) continue;
    if (!object(entry)) throw new Error('笔记内容无法读取');
    for (const [key, note] of Object.entries(entry)) {
      if (key !== 'question' && !question.options.some(option => option.key === key)) continue;
      if (!object(note) || typeof note.text !== 'string' || note.text.length > NOTE_LIMIT || !Number.isFinite(note.updatedAt) || note.updatedAt < 0) throw new Error('笔记内容无法读取');
      (store.items[id] ||= {})[key] = { text: note.text, updatedAt: note.updatedAt };
    }
  }
  return store;
}

export function mergeNotesStores(...stores) {
  const merged = emptyNotesStore();
  for (const store of stores) {
    for (const [id, entry] of Object.entries(store.items)) {
      const target = merged.items[id] ||= {};
      for (const [key, note] of Object.entries(entry)) {
        if (!target[key] || note.updatedAt >= target[key].updatedAt) target[key] = { ...note };
      }
    }
  }
  return merged;
}

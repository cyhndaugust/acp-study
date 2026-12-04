import { STORAGE_KEY, LEGACY_STORAGE_KEY } from './core.mjs';
import { NOTES_STORAGE_KEY } from './notes.mjs';

export const ACTIVE_BANK_KEY = 'acp-study:active-bank:v1';
export const QUESTION_BANKS = [
  { id: 'acp-1396', label: 'ACP 1396 题（原题库）', count: 1396, questions: './data/questions.json', explanations: './data/explanations.json', storageKey: STORAGE_KEY, notesKey: NOTES_STORAGE_KEY, legacyKey: LEGACY_STORAGE_KEY },
  { id: 'acp-701', label: 'ACP 701 题', count: 701, questions: './data/acp-701/questions.json', explanations: './data/acp-701/explanations.json', storageKey: 'acp-study:acp-701:sequential:v2', notesKey: 'acp-study:acp-701:notes:v1' },
];

export function selectedBank(storage) {
  try { return QUESTION_BANKS.find(bank => bank.id === storage.getItem(ACTIVE_BANK_KEY)) || QUESTION_BANKS[0]; }
  catch { return QUESTION_BANKS[0]; }
}

export async function loadQuestionBank(definition, fetcher = fetch) {
  const [questionResponse, explanationResponse] = await Promise.all([fetcher(definition.questions), fetcher(definition.explanations)]);
  if (!questionResponse.ok || !explanationResponse.ok) throw new Error('题库或解析文件无法读取，请稍后重试');
  const questions = await questionResponse.json(), teaching = await explanationResponse.json();
  if (!Array.isArray(questions) || questions.length !== definition.count || new Set(questions.map(q => q.id)).size !== questions.length) throw new Error('题库数量或题目 ID 不正确');
  if (teaching.version !== 3) throw new Error('解析数据版本不匹配，请重新生成解析');
  questions.sort((a, b) => a.number - b.number);
  for (const [index, q] of questions.entries()) {
    const content = teaching.questions?.[q.id];
    if (q.number !== index + 1 || !content || content.optionNotes?.length !== q.options.length || !content.conceptIds?.length || content.conceptIds.some(id => !teaching.glossary?.[id])) throw new Error('题目或逐项解析不完整');
  }
  return { questions, teaching };
}

import { STORAGE_KEY, LEGACY_STORAGE_KEY } from './core.mjs';
import { NOTES_STORAGE_KEY } from './notes.mjs';

export const ACTIVE_BANK_KEY = 'acp-study:active-bank:v1';
export const QUESTION_BANKS = [
  { id: 'acp-1396', label: 'ACP 1396 题（原题库）', count: 1396, questions: './data/questions.json', explanations: './data/explanations.json', storageKey: STORAGE_KEY, notesKey: NOTES_STORAGE_KEY, legacyKey: LEGACY_STORAGE_KEY },
  { id: 'acp-701', label: 'ACP 701 题', count: 701, questions: './data/acp-701/questions.json', explanations: './data/acp-701/explanations.json', comparison: './data/acp-701/bank-report.json', storageKey: 'acp-study:acp-701:sequential:v2', notesKey: 'acp-study:acp-701:notes:v1' },
];

export function selectedBank(storage) {
  try { return QUESTION_BANKS.find(bank => bank.id === storage.getItem(ACTIVE_BANK_KEY)) || QUESTION_BANKS[0]; }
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

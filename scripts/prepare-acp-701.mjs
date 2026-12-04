import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename } from 'node:path';
import { sha256 } from './course-source.mjs';
import { validateReview } from './review-source.mjs';
import { localImageAvailable } from './image-source.mjs';

const read = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'));
const dataDir = new URL('../data/acp-701/', import.meta.url);
const source = process.argv[2];
let bank, sourceReport;
if (source) {
  const bytes = await readFile(source), raw = JSON.parse(bytes);
  if (!Array.isArray(raw)) throw new Error('题库必须是数组');
  // 与原题库相同，仅导入答题字段，附件中的旧解析不作为知识依据。
  if (raw.some(q => !Number.isInteger(q.number) || q.number < 1) || new Set(raw.map(q => q.number)).size !== raw.length) throw new Error('原题号无效或重复');
  bank = [...raw].sort((a, b) => a.number - b.number).map((q, i) => ({ id: q.id, number: i + 1, sourceNumber: q.number, category: q.category, type: q.type, stem: q.stem, options: q.options, answer: q.answer, image: q.image || null, missingImage: Boolean(q.image) }));
  sourceReport = { sourceName: basename(source), sourceSha256: sha256(bytes), oldExplanationsImported: false };
} else {
  bank = await read('../data/acp-701/questions.json');
  sourceReport = await read('../data/acp-701/bank-report.json');
}
bank.sort((a, b) => a.number - b.number);
for (const q of bank) q.missingImage = Boolean(q.image) && !await localImageAvailable(q.image);
if (bank.length !== 701 || new Set(bank.map(q => q.id)).size !== bank.length) throw new Error('ACP 701 题数量不正确或 ID 重复');
for (const [i, q] of bank.entries()) {
  if (typeof q.id !== 'string' || !q.id || q.number !== i + 1 || !q.stem || !['single', 'multiple'].includes(q.type) || !Array.isArray(q.options) || !q.options.length || !Array.isArray(q.answer) || !q.answer.length) throw new Error(`题目格式错误 ${q.number}`);
  const keys = q.options.map(o => o.key);
  if (q.options.some(o => typeof o.key !== 'string' || typeof o.text !== 'string') || new Set(keys).size !== keys.length || new Set(q.answer).size !== q.answer.length || q.answer.some(k => !keys.includes(k)) || (q.type === 'single' && q.answer.length !== 1)) throw new Error(`选项或答案格式错误 ${q.number}`);
}
const originalText = await readFile(new URL('../data/questions.json', import.meta.url), 'utf8');
const original = JSON.parse(originalText), teaching = await read('../data/explanations.json');
if (teaching.version !== 3 || teaching.questionSha256 !== sha256(originalText)) throw new Error('原题库与解析不匹配，请先核对原题库');
const signature = q => JSON.stringify([q.type, q.stem, q.options, q.answer]);
const exact = new Map(original.map(q => [signature(q), q]));
const byId = new Map(original.map(q => [q.id, q]));
const overrides = await read('./acp-701-overrides.json');
const questions = {}, mappings = [];
for (const q of bank) {
  const override = overrides[q.id];
  const previous = override ? byId.get(override.sourceQuestionId) : exact.get(signature(q));
  if (!previous) throw new Error(`第 ${q.number} 题未找到已核对解析，需补充差异审阅`);
  if (override && (override.questionSha256 !== sha256(JSON.stringify(q)) || override.sourceQuestionSha256 !== sha256(JSON.stringify(previous)))) throw new Error(`第 ${q.number} 题内容已变化，需重新审阅差异`);
  const content = structuredClone(teaching.questions[previous.id]);
  if (!content) throw new Error(`原题第 ${previous.number} 题缺少解析`);
  if (override?.summary) content.summary = override.summary;
  if (override?.notes) content.optionNotes = override.notes.map((text, i) => ({ key: q.options[i].key, chosen: q.answer.includes(q.options[i].key), text, level: 'reviewed', evidence: [...content.evidence] }));
  if (override && Object.hasOwn(override, 'notice')) content.notice = override.notice;
  if (q.missingImage && !/图/.test(content.notice)) content.notice = `原题图片未提供，图中细节无法核验；本题确认缺图后不计分。${content.notice}`;
  if (content.optionNotes.some((note, i) => note.key !== q.options[i].key || note.chosen !== q.answer.includes(note.key))) throw new Error(`第 ${q.number} 题选项映射与答案不匹配`);
  content.reviewStatus = content.notice ? 'qualified' : 'reviewed';
  if (override) content.authoredIn = 'acp-701-overrides.json';
  validateReview(q, { summary: content.summary, concepts: content.conceptIds, notes: content.optionNotes });
  for (const id of content.conceptIds) if (!teaching.glossary[id]) throw new Error(`概念不存在：${id}`);
  questions[q.id] = content;
  mappings.push({ number: q.number, id: q.id, sourceQuestionId: previous.id, sourceNumber: previous.number, match: override ? 'reviewed-variant' : 'exact' });
}
for (const id of Object.keys(overrides)) if (!questions[id]) throw new Error(`差异审阅对应的题目不存在：${id}`);
const conceptIds = new Set(Object.values(questions).flatMap(c => c.conceptIds));
const glossary = Object.fromEntries([...conceptIds].map(id => [id, teaching.glossary[id]]));
const referenceIds = new Set([...Object.values(questions), ...Object.values(glossary)].flatMap(c => [...c.evidence, ...(c.optionNotes || []).flatMap(n => n.evidence)]));
const references = Object.fromEntries([...referenceIds].map(id => {
  if (!teaching.references[id]) throw new Error(`引用不存在：${id}`);
  return [id, teaching.references[id]];
}));
const questionText = JSON.stringify(bank);
const report = { ...sourceReport, count: bank.length, missingImages: bank.filter(q => q.missingImage).map(q => q.number), questionSha256: sha256(questionText), exactMatches: mappings.filter(m => m.match === 'exact').length, reviewedVariants: mappings.filter(m => m.match === 'reviewed-variant').length, explainedOptions: Object.values(questions).reduce((count, c) => count + c.optionNotes.length, 0), mappings };
await mkdir(dataDir, { recursive: true });
await writeFile(new URL('questions.json', dataDir), questionText);
await writeFile(new URL('explanations.json', dataDir), JSON.stringify({ version: 3, questionSha256: report.questionSha256, glossary, references, questions }));
await writeFile(new URL('bank-report.json', dataDir), JSON.stringify(report, null, 2) + '\n');
console.log(`ACP 701：${report.exactMatches} 道完全匹配，${report.reviewedVariants} 道差异审阅，${report.explainedOptions} 个选项已解析；未改写原题库。`);

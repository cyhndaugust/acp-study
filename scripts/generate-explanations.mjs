import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { concepts, topics, priority, explicitTopics, overrides, optionFacts, courseFiles } from './teaching-source.mjs';

const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const dataDir = new URL('../data/', import.meta.url);
const bankText = await readFile(new URL('questions.json', dataDir), 'utf8');
const bank = JSON.parse(bankText);
const compile = pattern => new RegExp(pattern, 'i');
const conceptRules = concepts.map(([id, term, pattern, definition, source, cell]) => ({ id, term, regex: compile(pattern), definition, source, cell }));
const topicRules = topics.map(t => ({ ...t, regex: compile(t.pattern) }));
const factRules = optionFacts.map(([pattern, text]) => ({ regex: compile(pattern), text }));
const notebooks = new Map(), references = {};
for (const [id, file] of Object.entries(courseFiles)) notebooks.set(id, JSON.parse(await readFile(path.join(root, file), 'utf8')));
const clean = text => text.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
function sourceRef(source, cell) {
  const key = `${source}:${cell}`;
  if (!references[key]) {
    const notebook = notebooks.get(source), item = notebook?.cells[cell];
    if (!item) throw new Error(`课程依据不存在：${key}`);
    const text = [].concat(...notebook.cells.slice(cell, cell + 3).map(c => c.source || [])).join('');
    references[key] = { file: courseFiles[source], cell, title: path.basename(courseFiles[source], '.ipynb'), excerpt: clean(text).slice(0, 1000), sha256: createHash('sha256').update(JSON.stringify(notebook.cells)).digest('hex') };
  }
  return key;
}
const glossary = Object.fromEntries(conceptRules.map(c => [c.id, { term: c.term, definition: c.definition, reference: sourceRef(c.source, c.cell) }]));
const result = {}, report = { count: bank.length, source: '当前项目课程与新编讲解规则', oldExplanationUsed: false, withoutLiteralConcept: [], withoutOptionNotes: [], topicCounts: {} };
for (const q of bank) {
  // 此流程只消费题干、选项和给定答案，既不导入旧 content.mjs，也不读取旧 explanation。
  const forced = explicitTopics[q.number];
  const candidates = topicRules.filter(t => t.regex.test(q.stem)).sort((a, b) => (priority[b.id] || 1) - (priority[a.id] || 1));
  const topic = forced ? topicRules.find(t => t.id === forced) : candidates[0];
  if (!topic) throw new Error(`第 ${q.number} 题缺少解题主题，不能生成空泛兜底`);
  const override = overrides[q.number] || {};
  const allText = `${q.stem}\n${q.options.map(o => o.text).join('\n')}`;
  const matched = conceptRules.filter(c => c.regex.test(allText));
  const ids = [...new Set([...(override.concepts || []), ...matched.map(c => c.id)])];
  if (!ids.length) { ids.push(...topic.concepts.slice(0, 2)); report.withoutLiteralConcept.push(q.number); }
  for (const id of ids) if (!glossary[id]) throw new Error(`概念不存在 ${id}`);
  const notes = q.options.map(o => {
    const explicit = override.options?.[o.key];
    const fact = factRules.find(rule => rule.regex.test(o.text));
    return explicit || fact ? { key: o.key, chosen: q.answer.includes(o.key), text: explicit || fact.text } : null;
  }).filter(Boolean);
  // 简介独立列出题干和所有选项里的术语；解析只展示有具体教学依据的选项辨析，不用空话补齐。
  if (!notes.length) report.withoutOptionNotes.push(q.number);
  let summary = override.summary || `判断关键是：${topic.focus}。${topic.reasoning}`;
  if (q.missingImage) summary = `本题缺少代码／示意图片，无法核验图中细节。以下只解释可见文字所涉及的机制，不能代替对完整原题的确认。${summary}`;
  const questionPart = q.stem.slice(q.stem.lastIndexOf('以下') >= 0 ? q.stem.lastIndexOf('以下') : Math.max(0, q.stem.length - 70));
  const reverse = /(?:哪.*(?:错误|不合理|不正确|不属于|不适合|不推荐|最不|无法)|错误的是|说法错误|描述错误|不太可能)/.test(questionPart);
  if (reverse && !override.summary) summary = `注意这是反向选择题：应选的是不符合条件或错误的说法，不是把它当成正确知识记住。${summary}`;
  result[q.id] = { summary, optionNotes: notes, conceptIds: ids, reference: sourceRef(topic.source, topic.cell), topic: topic.id };
  report.topicCounts[topic.id] = (report.topicCounts[topic.id] || 0) + 1;
}
const output = { version: 1, questionSha256: createHash('sha256').update(bankText).digest('hex'), glossary, references, questions: result };
await writeFile(new URL('explanations.json', dataDir), JSON.stringify(output));
await writeFile(new URL('explanation-report.json', dataDir), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ count: Object.keys(result).length, glossary: Object.keys(glossary).length, references: Object.keys(references).length, withoutLiteralConcept: report.withoutLiteralConcept, withoutOptionNotes: report.withoutOptionNotes.length }, null, 2));

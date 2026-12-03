import { readFile, writeFile } from 'node:fs/promises';
import { conceptHints } from './concept-hints.mjs';
import { resolveCourseRoot, validateEvidence, sha256 } from './course-source.mjs';
import { loadReviewSources } from './review-source.mjs';

const dataDir = new URL('../data/', import.meta.url);
const bankText = await readFile(new URL('questions.json', dataDir), 'utf8');
const bank = JSON.parse(bankText);
const knowledge = JSON.parse(await readFile(new URL('./knowledge-source.json', import.meta.url), 'utf8'));
const { reviews, evidence: addedEvidence } = await loadReviewSources(bank, bankText);
for (const id of Object.keys(addedEvidence)) if (Object.hasOwn(knowledge.evidence,id)) throw new Error(`知识引用与逐题补充引用重复：${id}`);
const references = await validateEvidence({ ...knowledge.evidence, ...addedEvidence }, await resolveCourseRoot());
const rules = conceptHints.map(c => ({ ...c, regex: new RegExp(c.pattern, 'i') }));
const unique = values => [...new Set(values)];
const courseFirst = ids => unique(ids).sort((a,b) => (references[a].kind === 'supplement') - (references[b].kind === 'supplement'));
function evidenceFor(ids) {
  return ids.flatMap(id => {
    if (!knowledge.concepts[id]) throw new Error(`概念不存在：${id}`);
    return knowledge.concepts[id].evidence;
  });
}
function validateRefs(ids, number) {
  for (const id of ids) if (!references[id]) throw new Error(`第 ${number} 题引用了不存在的依据 ${id}`);
  return courseFirst(ids);
}
const sourceKind = ids => {
  const kinds = new Set(ids.map(id => references[id].kind));
  return kinds.size > 1 ? 'mixed' : kinds.has('course') ? 'course' : 'supplement';
};
const glossary = Object.fromEntries(Object.entries(knowledge.concepts).map(([id,c]) => [id, { ...c, evidence: courseFirst(c.evidence), sourceKind: sourceKind(c.evidence) }]));
const questions = {};
const report = { version: 3, count: bank.length, oldExplanationUsed: false, policy: '逐题编写选项理由；当前课程优先，历史课程与一手资料补充缺口；原答案与知识结论分开；不使用通用话术或待核实占位兜底。', glossary: {}, questions: { completed: 0, withQualifications: 0 }, optionCoverage: { total: 0, explained: 0, placeholder: 0 }, questionSources: {}, qualifications: [], authoredFiles: {} };
for (const q of bank) {
  const review = reviews[q.number];
  const literalIds = [q.stem, ...q.options.map(o => o.text)].flatMap(text => rules.filter(c => c.regex.test(text)).map(c => c.id));
  const ids = unique([...review.concepts, ...literalIds]);
  for (const id of ids) if (!glossary[id]) throw new Error(`第 ${q.number} 题概念不存在：${id}`);
  const baseEvidence = validateRefs([...evidenceFor(review.concepts), ...(review.evidence || [])], q.number);
  const optionNotes = q.options.map((o,index) => {
    const note = review.notes[index];
    const detail = typeof note === 'string' ? { text: note } : note;
    const evidence = detail.evidence || detail.concepts ? validateRefs([...(detail.evidence || []), ...evidenceFor(detail.concepts || [])], q.number) : baseEvidence;
    report.optionCoverage.total++;
    report.optionCoverage.explained++;
    return { key: o.key, chosen: q.answer.includes(o.key), text: detail.text.replace(new RegExp(`^${o.key} `), ''), level: 'reviewed', evidence };
  });
  const evidence = courseFirst([...baseEvidence, ...optionNotes.flatMap(n => n.evidence)]);
  const notices = [];
  if (q.missingImage && !/图/.test(review.issue || '')) notices.push('原题图片未收录，图中代码或细节无法还原；下面依据可见题面与相应接口机制逐项讲解。');
  if (review.issue) notices.push(review.issue);
  questions[q.id] = { summary: review.summary, optionNotes, conceptIds: ids, evidence, sourceKind: sourceKind(evidence), reviewStatus: notices.length ? 'qualified' : 'reviewed', notice: notices.join(''), authoredIn: review.authoredIn };
  report.questions.completed++;
  report.authoredFiles[review.authoredIn] = (report.authoredFiles[review.authoredIn]||0)+1;
  report.questionSources[questions[q.id].sourceKind] = (report.questionSources[questions[q.id].sourceKind]||0)+1;
  if (notices.length) { report.questions.withQualifications++; report.qualifications.push({ number: q.number, reason: notices.join('') }); }
}
for (const c of Object.values(glossary)) report.glossary[c.sourceKind] = (report.glossary[c.sourceKind]||0)+1;
const output = { version: 3, questionSha256: sha256(bankText), glossary, references, questions };
await writeFile(new URL('explanations.json', dataDir), JSON.stringify(output));
await writeFile(new URL('explanation-report.json', dataDir), JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({ glossary: report.glossary, questions: report.questions, options: report.optionCoverage, sources: report.questionSources }, null, 2));

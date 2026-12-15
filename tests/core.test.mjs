import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveCourseRoot, validateEvidence } from '../scripts/course-source.mjs';
import { nextDrillQuestion, restartDrill, emptyState, sameAnswer, submitAnswer, confirmMissingImage, canAdvance, toggleWrong, questionStatus, progressStats, jumpToQuestion, restartProgress, restoreState, migrateLegacy } from '../core.mjs';

const bank = JSON.parse(await readFile(new URL('../data/questions.json', import.meta.url)));
const teaching = JSON.parse(await readFile(new URL('../data/explanations.json', import.meta.url)));
const single = bank.find(q => q.type === 'single' && !q.missingImage);
const multiple = bank.find(q => q.type === 'multiple' && q.answer.length > 1 && !q.missingImage);
const missing = { ...bank.find(q => q.image), id: 'test:missing-image', missingImage: true };
const wrongChoice = single.options.find(o => !single.answer.includes(o.key)).key;
const now = 1800000000000;

test('原题顺序、题型和逐题知识讲解完整', () => {
  assert.equal(bank.length, 1396);
  assert.equal(bank.filter(q => q.type === 'single').length, 996);
  assert.equal(bank.filter(q => q.type === 'multiple').length, 400);
  assert.equal(bank.filter(q => q.missingImage).length, 0);
  assert.equal(bank.filter(q => q.image).length, 13);
  bank.forEach((q, i) => {
    assert.equal(q.number, i + 1);
    assert.equal(Object.hasOwn(q, 'explanation'), false);
    assert.equal(Object.hasOwn(q, 'lessonIds'), false);
    const content = teaching.questions[q.id];
    assert.ok(content.summary.length >= 16);
    assert.ok(content.conceptIds.length);
    assert.ok(content.evidence.length);
    for (const id of content.evidence) assert.ok(teaching.references[id]);
    assert.equal(content.optionNotes.length, q.options.length);
    for (const id of content.conceptIds) assert.ok(teaching.glossary[id]?.definition.length > 15);
    for (const note of content.optionNotes) assert.ok(q.options.some(o => o.key === note.key));
  });
});

test('概念覆盖题干与全部选项，包含 LoRA 和 RAG 的独立定义', () => {
  assert.match(teaching.glossary.lora.definition, /冻结.*低秩/);
  assert.match(teaching.glossary.rag.definition, /检索.*生成/);
  for (const q of bank) {
    const text = `${q.stem} ${q.options.map(o => o.text).join(' ')}`;
    if (/LoRA/i.test(text)) assert.ok(teaching.questions[q.id].conceptIds.includes('lora'), `第 ${q.number} 题遗漏选项里的 LoRA`);
    if (/\bRAG\b/i.test(text)) assert.ok(teaching.questions[q.id].conceptIds.includes('rag'), `第 ${q.number} 题遗漏 RAG`);
  }
});

test('原理冲突有新编说明，向量化不会被误关联为量化，Loss 不会误认作 OSS', () => {
  const get = n => teaching.questions[bank[n - 1].id];
  assert.match(get(1052).summary, /不完全一致|不符|待核对/);
  assert.match(get(607).summary, /Document/);
  assert.match(get(303).summary, /半监督学习/);
  assert.equal(get(143).conceptIds.includes('quant'), false);
  assert.equal(get(152).conceptIds.includes('oss'), false);
});

test('迁移后的课程配置有效，锁定摘录与当前课程一致', async () => {
  const root = await resolveCourseRoot();
  await validateEvidence(teaching.references, root);
  const ref = Object.values(teaching.references).find(r => r.kind === 'course');
  await assert.rejects(() => validateEvidence({ modified: { ...ref, sourceSha256: '0'.repeat(64) } }, root), /课程依据已变化/);
  await assert.rejects(() => validateEvidence({ wrongQuote: { ...ref, quote: '这段引文并不在课程中' } }, root), /课程依据已变化/);
});

test('多选需要全部选对，不受选择顺序影响，重复、漏选和多选不算正确', () => {
  assert.ok(sameAnswer(['C', 'A'], ['A', 'C']));
  assert.equal(sameAnswer(['A'], ['A', 'C']), false);
  assert.equal(sameAnswer(['A', 'A'], ['A', 'C']), false);
  assert.equal(sameAnswer(['A', 'B', 'C'], ['A', 'C']), false);
  const s = emptyState();
  assert.equal(submitAnswer(s, multiple, multiple.answer.slice(0, 1), now).correct, false);
});

test('提交后锁定答案，仅重新开始才能重答，跨轮次保留错题', () => {
  const s = emptyState();
  assert.equal(questionStatus(s, single.id), 'unanswered');
  submitAnswer(s, single, [wrongChoice], now);
  assert.equal(questionStatus(s, single.id), 'wrong');
  assert.equal(s.wrong[single.id].reason, 'wrong');
  const before = structuredClone(s);
  assert.throws(() => submitAnswer(s, single, single.answer, now + 1), /重新开始/);
  assert.deepEqual(s, before);
  const restarted = restartProgress(s, now + 2);
  submitAnswer(restarted, single, single.answer, now + 3);
  assert.equal(questionStatus(restarted, single.id), 'correct');
  assert.ok(restarted.wrong[single.id]);
  assert.equal(restarted.answers[single.id].attempts, 1);
});

test('未答和已答对题都可手动加入错题集，移出不改变作答状态', () => {
  const s = emptyState();
  assert.equal(toggleWrong(s, single.id, now), true);
  assert.equal(s.wrong[single.id].reason, 'manual');
  submitAnswer(s, single, single.answer, now + 1);
  assert.equal(toggleWrong(s, single.id, now + 2), false);
  assert.equal(questionStatus(s, single.id), 'correct');
});

test('未选、非法选项与缺图题不产生答题记录', () => {
  const s = emptyState();
  assert.throws(() => submitAnswer(s, single, []));
  assert.throws(() => submitAnswer(s, single, ['Z']));
  assert.throws(() => submitAnswer(s, single, ['A', 'B']));
  assert.throws(() => submitAnswer(s, missing, ['A']));
  assert.equal(Object.keys(s.answers).length, 0);
});

test('进度按本轮已提交的不同题目统计', () => {
  const s = emptyState();
  submitAnswer(s, single, [wrongChoice], now);
  submitAnswer(s, multiple, multiple.answer, now + 1);
  assert.deepEqual(progressStats(s), { answered: 2, correct: 1, incorrect: 1, skipped: 0, wrongCount: 1 });
});

test('未提交与暂存选项都不能进入下一题，提交后才放行', () => {
  const s = emptyState();
  assert.equal(canAdvance(s, single), false);
  s.drafts[single.id] = single.answer;
  assert.equal(canAdvance(s, single), false);
  submitAnswer(s, single, single.answer, now);
  assert.equal(canAdvance(s, single), true);
  assert.equal(canAdvance(restartProgress(s), single), false);
});

test('缺图题需明确确认，确认持久保存但不计入对错和已答数', () => {
  const s = emptyState(), q = missing;
  assert.equal(canAdvance(s, q), false);
  assert.throws(() => confirmMissingImage(s, single, now));
  confirmMissingImage(s, q, now);
  confirmMissingImage(s, q, now + 1);
  assert.equal(s.skipped[q.id], now);
  const restored = restoreState(JSON.parse(JSON.stringify(s)), [...bank, missing]);
  assert.equal(canAdvance(restored, q), true);
  assert.equal(questionStatus(restored, q.id), 'skipped');
  assert.deepEqual(progressStats(restored), { answered: 0, correct: 0, incorrect: 0, skipped: 1, wrongCount: 0 });
  assert.deepEqual(restartProgress(restored).skipped, {});
});

test('兼容没有缺图字段的旧缓存，已答题的旧重答草稿不再生效', () => {
  const s = emptyState();
  submitAnswer(s, single, single.answer, now);
  s.drafts[single.id] = [wrongChoice];
  delete s.skipped;
  const restored = restoreState(s, bank);
  assert.deepEqual(restored.drafts, {});
  assert.equal(canAdvance(restored, single), true);
  assert.throws(() => submitAnswer(restored, single, [wrongChoice]), /重新开始/);
});

test('缓存恢复当前题号、答案、暂存选择和错题，正确性按原答案重算', () => {
  const s = emptyState();
  s.position = 20;
  submitAnswer(s, single, single.answer, now);
  s.answers[single.id].correct = false;
  s.drafts[multiple.id] = multiple.answer.slice(0, 1);
  toggleWrong(s, multiple.id, now);
  const restored = restoreState(JSON.parse(JSON.stringify(s)), bank);
  assert.equal(restored.position, 20);
  assert.equal(restored.answers[single.id].correct, true);
  assert.deepEqual(restored.drafts[multiple.id], multiple.answer.slice(0, 1));
  assert.equal(restored.wrong[multiple.id].reason, 'manual');
});

test('重新开始清空本轮状态，从第一题开始，保留错题集且不共享可变对象', () => {
  const s = emptyState(); s.position = 10;
  submitAnswer(s, single, [wrongChoice], now);
  s.drafts[multiple.id] = ['A'];
  const restarted = restartProgress(s, now + 1);
  assert.equal(restarted.position, 0);
  assert.deepEqual(restarted.answers, {});
  assert.deepEqual(restarted.drafts, {});
  assert.deepEqual(restarted.wrong, s.wrong);
  delete restarted.wrong[single.id];
  assert.ok(s.wrong[single.id]);
});

test('地图跳到末题后可恢复位置，并保留已有答案、错题和未提交选择', () => {
  const s = emptyState();
  submitAnswer(s, single, [wrongChoice], now);
  s.drafts[multiple.id] = multiple.answer.slice(0, 1);
  const before = { answers: structuredClone(s.answers), drafts: structuredClone(s.drafts), wrong: structuredClone(s.wrong) };
  assert.equal(jumpToQuestion(s, bank.length - 1, bank.length, now + 1), true);
  const restored = restoreState(JSON.parse(JSON.stringify(s)), bank);
  assert.equal(restored.position, bank.length - 1);
  assert.deepEqual(restored.answers, before.answers);
  assert.deepEqual(restored.drafts, before.drafts);
  assert.deepEqual(restored.wrong, before.wrong);
  assert.equal(questionStatus(restored, single.id), 'wrong');
  for (const index of [-1, bank.length, 1.5, NaN]) assert.equal(jumpToQuestion(s, index, bank.length), false);
  assert.equal(s.position, bank.length - 1);
});

test('旧版记录迁移：忽略迁移题，保留原题最近状态、错题及收藏', () => {
  const legacy = { version: 1, attempts: [
    { questionId: single.id, selected: [wrongChoice], at: now },
    { questionId: 'variant:m-foundation', selected: ['A'], at: now + 1 },
    { questionId: single.id, selected: single.answer, at: now + 2 },
  ], bookmarks: [multiple.id], session: { ids: [multiple.id], index: 0 } };
  const before = JSON.stringify(legacy), migrated = migrateLegacy(legacy, bank);
  assert.equal(migrated.answers[single.id].correct, true);
  assert.equal(Object.keys(migrated.answers).length, 1);
  assert.ok(migrated.wrong[single.id]);
  assert.equal(migrated.wrong[multiple.id].reason, 'manual');
  assert.equal(bank[migrated.position].id, multiple.id);
  assert.equal(JSON.stringify(legacy), before);
});

test('旧进度可直接练错题，答对不自动移出，两轮重刷互不影响', () => {
  const old = emptyState();
  delete old.drill;
  old.position = 12;
  submitAnswer(old, single, [wrongChoice], now);
  const s = restoreState(old, bank);
  assert.equal(canAdvance(s.drill, single), false);
  submitAnswer(s.drill, single, single.answer, now + 1);
  assert.equal(questionStatus(s.drill, single.id), 'correct');
  assert.ok(s.wrong[single.id]);
  assert.throws(() => submitAnswer(s.drill, single, single.answer), /已提交/);
  assert.deepEqual(restartProgress(s).drill, s.drill);
  restartDrill(s, [single]);
  assert.equal(canAdvance(s.drill, single), false);
  assert.deepEqual(s.answers, old.answers);
  assert.equal(s.position, 12);
  assert.deepEqual(s.wrong, old.wrong);
});

test('错题续刷按 ID 恢复，保留独立草稿、判分和缺图确认，移出后清理', () => {
  const s = emptyState(), list = [single, multiple, missing];
  for (const q of list) toggleWrong(s, q.id);
  s.drill.currentId = multiple.id;
  s.drill.drafts[multiple.id] = [multiple.answer[0]];
  confirmMissingImage(s.drill, missing);
  assert.equal(nextDrillQuestion(s.drill, list), multiple);
  submitAnswer(s.drill, single, [wrongChoice]);
  assert.equal(s.wrong[single.id].reason, 'manual');
  const restored = restoreState(JSON.parse(JSON.stringify(s)), [...bank, missing]);
  assert.equal(restored.drill.currentId, multiple.id);
  assert.deepEqual(restored.drill.drafts, s.drill.drafts);
  assert.equal(questionStatus(restored.drill, single.id), 'wrong');
  assert.equal(canAdvance(restored.drill, missing), true);
  assert.deepEqual(restored.drafts, {});
  assert.deepEqual(restored.answers, {});
  toggleWrong(restored, multiple.id);
  assert.equal(restored.drill.currentId, '');
  assert.deepEqual(restored.drill.drafts, {});
  assert.equal(nextDrillQuestion(restored.drill, [single, missing]), undefined);
  toggleWrong(restored, single.id);
  toggleWrong(restored, single.id);
  assert.equal(canAdvance(restored.drill, single), false);
});

test('损坏缓存拒绝恢复，避免把非法状态显示成进度', () => {
  assert.throws(() => restoreState({ ...emptyState(), position: 99999 }, bank));
  const s = emptyState(); submitAnswer(s, single, single.answer, now);
  s.answers[single.id].selected = ['Z'];
  assert.throws(() => restoreState(s, bank));
});

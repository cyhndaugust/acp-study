import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { QUESTION_BANKS } from '../banks.mjs';
import { sha256 } from '../scripts/course-source.mjs';
import { localImageAvailable } from '../scripts/image-source.mjs';
import { emptyState, restoreState, submitAnswer, toggleWrong, canAdvance, progressStats } from '../core.mjs';

const read = async file => JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
const manifest = await read('data/image-manifest.json');
const banks = await Promise.all(QUESTION_BANKS.map(async definition => ({ definition, questions: await read(definition.questions.slice(2)), teaching: await read(definition.explanations.slice(2)) })));

test('14个原图文件覆盖25道题，文件类型、字节数、SHA256和题目绑定均可追溯', async () => {
  assert.equal(manifest.version, 1);
  assert.equal(Object.keys(manifest.images).length, 14);
  let count = 0;
  for (const [path, entry] of Object.entries(manifest.images)) {
    assert.match(path, /^\/data\/images\/[\w.-]+\.(png|jpg)$/);
    assert.equal(entry.sourceUrl, 'https://acp.moseszhou.cn' + path);
    const bytes = await readFile(new URL('..' + path, import.meta.url));
    assert.equal(bytes.length, entry.bytes);
    assert.equal(sha256(bytes), entry.sha256);
    if (entry.mime === 'image/png') assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    else { assert.equal(entry.mime, 'image/jpeg'); assert.equal(bytes.subarray(0, 3).toString('hex'), 'ffd8ff'); }
    assert.equal(await localImageAvailable(path), true);
    for (const mapping of entry.questions) {
      const bank = banks.find(b => b.definition.id === mapping.bankId);
      const q = bank.questions.find(q => q.id === mapping.questionId);
      assert.ok(q);
      assert.equal(q.image, path);
      assert.equal(q.number, mapping.number);
      assert.equal(q.sourceNumber, mapping.sourceNumber);
      assert.equal(q.missingImage, false);
      assert.equal(sha256(JSON.stringify([q.type, q.stem, q.options, q.answer])), mapping.contentSha256);
      assert.doesNotMatch(bank.teaching.questions[q.id].notice, /原图缺失|图片缺失|未能恢复|未提供|未收录|无法找回|不计分/);
      count++;
    }
  }
  assert.equal(count, 25);
  for (const bank of banks) {
    assert.equal(bank.questions.filter(q => q.missingImage).length, 0);
    for (const q of bank.questions.filter(q => q.image)) assert.ok(manifest.images[q.image].questions.some(m => m.bankId === bank.definition.id && m.questionId === q.id));
  }
  assert.equal(await localImageAvailable('/data/images/not-present.png'), false);
  assert.equal(await localImageAvailable(null), false);
  await assert.rejects(() => localImageAvailable('/data/images/../../README.md'), /路径无效/);
});

test('补图后旧缺图确认自动恢复为未答，其余答案、草稿和错题保留，重新作答正常计分', () => {
  for (const bank of banks) {
    const imageQuestion = bank.questions.find(q => q.image), other = bank.questions.find(q => !q.image), draft = bank.questions.find(q => !q.image && q.id !== other.id);
    const old = emptyState(); old.position = imageQuestion.number - 1;
    old.skipped[imageQuestion.id] = 100;
    submitAnswer(old, other, other.answer, 101);
    old.drafts[draft.id] = draft.answer;
    toggleWrong(old, imageQuestion.id, 102);
    const restored = restoreState(JSON.parse(JSON.stringify(old)), bank.questions);
    assert.equal(restored.position, old.position);
    assert.deepEqual(restored.answers, old.answers);
    assert.deepEqual(restored.drafts, old.drafts);
    assert.deepEqual(restored.wrong, old.wrong);
    assert.deepEqual(restored.skipped, {});
    assert.equal(canAdvance(restored, imageQuestion), false);
    submitAnswer(restored, imageQuestion, imageQuestion.answer, 103);
    assert.equal(restored.answers[imageQuestion.id].correct, true);
    assert.deepEqual(progressStats(restored), { answered: 2, correct: 2, incorrect: 0, skipped: 0, wrongCount: 1 });
    assert.deepEqual(restoreState(restored, bank.questions).answers, restored.answers);
  }
});

test('图片核对后的解析准确指向图中代码，不再保留缺图时的条件推测', () => {
  const original = banks[0], explanation = n => original.teaching.questions[original.questions[n - 1].id];
  assert.match(explanation(318).summary, /换行拼接.*替换中文/);
  assert.match(explanation(572).summary, /HTTPStatus.OK/);
  assert.match(explanation(582).optionNotes[0].text, /随机向量/);
  assert.match(explanation(582).optionNotes[1].text, /model.encode/);
  assert.match(explanation(612).summary, /thread.id.*stream=True/);
});

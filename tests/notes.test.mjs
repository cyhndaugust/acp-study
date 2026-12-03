import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { emptyState, submitAnswer, toggleWrong, jumpToQuestion, restartProgress, restoreState } from '../core.mjs';
import { NOTES_STORAGE_KEY, NOTE_LIMIT, emptyNotesStore, getNote, countNotes, setNote, restoreNotesStore, mergeNotesStores } from '../notes.mjs';

const bank = JSON.parse(await readFile(new URL('../data/questions.json', import.meta.url)));
const q = bank[0], other = bank[1];
const now = 1800000000000;

test('整题与各选项笔记独立，按题目 ID 隔离', () => {
  const notes = emptyNotesStore();
  setNote(notes, q, 'question', '先检查资料边界', now);
  setNote(notes, q, 'A', 'A 是命名的成对标签', now);
  setNote(notes, q, 'B', 'B 没有完整容器边界', now);
  setNote(notes, other, 'A', '另一题的 A', now);
  assert.equal(countNotes(notes, q.id), 3);
  assert.equal(countNotes(notes, other.id), 1);
  assert.equal(getNote(notes, q.id), '先检查资料边界');
  assert.equal(getNote(notes, q.id, 'A'), 'A 是命名的成对标签');
  assert.equal(getNote(notes, other.id, 'A'), '另一题的 A');
});

test('笔记缓存往返保留原文、换行和特殊字符，旧进度无需新字段', () => {
  const notes = emptyNotesStore(), text = '对比 A / B\n<b>这不是富文本</b>\n"引号" & 标签';
  setNote(notes, q, 'question', text, now);
  const restored = restoreNotesStore(JSON.parse(JSON.stringify(notes)), bank);
  assert.equal(getNote(restored, q.id), text);
  assert.equal(restoreState(emptyState(), bank).position, 0);
  assert.equal(NOTES_STORAGE_KEY, 'acp-study:notes:v1');
});

test('提交、切题、错题管理、重新开始和新一轮作答都不改变长期笔记', () => {
  const notes = emptyNotesStore(), state = emptyState();
  setNote(notes, q, 'question', '这条笔记要跨轮次保留', now);
  setNote(notes, q, 'D', '标记干扰项', now);
  const before = JSON.stringify(notes);
  submitAnswer(state, q, ['B'], now);
  toggleWrong(state, q.id, now + 1);
  jumpToQuestion(state, 1, bank.length, now + 1);
  const restarted = restartProgress(state, now + 2);
  assert.deepEqual(restarted.answers, {});
  submitAnswer(restarted, q, q.answer, now + 3);
  assert.equal(JSON.stringify(notes), before);
  assert.equal(getNote(restoreNotesStore(JSON.parse(before), bank), q.id, 'D'), '标记干扰项');
});

test('删除一条笔记不会改变其他笔记，删除记录不会被旧缓存恢复', () => {
  const notes = emptyNotesStore();
  setNote(notes, q, 'question', '保留整题思路', now);
  setNote(notes, q, 'B', '要删除的选项笔记', now);
  const old = structuredClone(notes);
  setNote(notes, q, 'B', '', now + 10);
  const merged = mergeNotesStores(notes, old);
  assert.equal(getNote(merged, q.id, 'B'), '');
  assert.equal(getNote(merged, q.id), '保留整题思路');
  assert.equal(countNotes(merged, q.id), 1);
});

test('标签页合并按单条笔记更新时间选择，互不覆盖不同选项', () => {
  const left = emptyNotesStore(), right = emptyNotesStore();
  setNote(left, q, 'A', '左页记录 A', now);
  setNote(right, q, 'B', '右页记录 B', now + 1);
  setNote(right, q, 'A', '较新的 A', now + 2);
  const merged = mergeNotesStores(left, right);
  assert.equal(getNote(merged, q.id, 'A'), '较新的 A');
  assert.equal(getNote(merged, q.id, 'B'), '右页记录 B');
  assert.equal(countNotes(merged, q.id), 2);
  merged.items[q.id].A.text = '修改合并结果';
  assert.equal(getNote(right, q.id, 'A'), '较新的 A');
});

test('同一毫秒的连续编辑仍有递增版本，空白不显示为有效笔记', () => {
  const notes = emptyNotesStore();
  const first = setNote(notes, q, 'A', '初稿', now);
  const second = setNote(notes, q, 'A', '更新稿', now);
  assert.ok(second.updatedAt > first.updatedAt);
  setNote(notes, q, 'A', '  \n ', now);
  assert.equal(countNotes(notes, q.id), 0);
});

test('非法选项、超长内容和损坏笔记拒绝导入', () => {
  const notes = emptyNotesStore();
  assert.throws(() => setNote(notes, q, 'Z', '未知选项'));
  assert.throws(() => setNote(notes, q, 'A', 123));
  assert.throws(() => setNote(notes, q, 'A', '字'.repeat(NOTE_LIMIT + 1)));
  assert.throws(() => restoreNotesStore({ version: 100, items: {} }, bank));
  assert.throws(() => restoreNotesStore({ version: 1, items: { [q.id]: { A: { text: '损坏', updatedAt: '昨天' } } } }, bank));
  const restored = restoreNotesStore({ version: 1, items: { unknown: { A: { text: '其他题库', updatedAt: now } }, [q.id]: { Z: { text: '未知选项', updatedAt: now } } } }, bank);
  assert.equal(countNotes(restored, q.id), 0);
});

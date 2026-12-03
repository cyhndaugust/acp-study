import { readFile } from 'node:fs/promises';
import { sha256 } from './course-source.mjs';

export function validateReview(q, review) {
  if (!review || typeof review.summary !== 'string' || review.summary.trim().length < 16) throw new Error(`第 ${q.number} 题缺少针对题干的解析`);
  if (!Array.isArray(review.concepts) || !review.concepts.length) throw new Error(`第 ${q.number} 题缺少知识依据`);
  if (!Array.isArray(review.notes) || review.notes.length !== q.options.length) throw new Error(`第 ${q.number} 题未逐项补齐`);
  const texts = review.notes.map(note => typeof note === 'string' ? note : note?.text);
  if (texts.some(text => typeof text !== 'string' || text.trim().length < 10 || /目前没有足够依据解释这一取舍|尚未完成本题各选项|暂不编写猜测性理由/.test(text))) throw new Error(`第 ${q.number} 题含空泛兜底或缺失的选项说明`);
  if (new Set(texts).size !== texts.length) throw new Error(`第 ${q.number} 题各选项重复了相同解析`);
}

export async function loadReviewSources(bank, bankText, base = new URL('./', import.meta.url)) {
  const manifest = JSON.parse(await readFile(new URL('review-manifest.json', base), 'utf8'));
  if (manifest.questionSha256 !== sha256(bankText)) throw new Error('题干、选项或答案已变，请重新核对逐题解析后更新 review-manifest.json，禁止沿用旧题号映射。');
  const reviews = {}, evidence = {};
  for (const file of manifest.evidenceFiles) {
    const entries = JSON.parse(await readFile(new URL(file, base), 'utf8'));
    for (const [id, ref] of Object.entries(entries)) {
      if (Object.hasOwn(evidence,id)) throw new Error(`补充证据标识重复：${id}`);
      evidence[id] = ref;
    }
  }
  for (const file of manifest.reviewFiles) {
    const entries = JSON.parse(await readFile(new URL(file, base), 'utf8'));
    for (const [number, review] of Object.entries(entries)) {
      if (Object.hasOwn(reviews,number)) throw new Error(`第 ${number} 题有重复解析`);
      reviews[number] = { ...review, authoredIn: file };
    }
  }
  if (Object.keys(reviews).length !== bank.length) throw new Error(`逐题解析数量 ${Object.keys(reviews).length} 与题库 ${bank.length} 不一致，不能用通用规则补齐。`);
  for (const q of bank) validateReview(q, reviews[q.number]);
  return { reviews, evidence };
}

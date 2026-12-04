import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { localImageAvailable } from './image-source.mjs';
const source = process.argv[2];
if (!source) throw new Error('用法：node scripts/prepare-bank.mjs /绝对路径/ACP1396.json');
const bytes = await readFile(source), raw = JSON.parse(bytes);
if (!Array.isArray(raw)) throw new Error('题库必须是数组');
const questions = (await Promise.all(raw.map(async q => {
  if (!q.id || !Number.isInteger(q.number) || !q.stem || !Array.isArray(q.options) || !Array.isArray(q.answer)) throw new Error(`题目格式错误 ${q.number}`);
  const keys = q.options.map(o => o.key);
  if (!['single', 'multiple'].includes(q.type) || !q.answer.length || new Set(keys).size !== keys.length || q.answer.some(k => !keys.includes(k)) || (q.type === 'single' && q.answer.length !== 1)) throw new Error(`选项或答案格式错误 ${q.number}`);
  // 仅保留答题所需字段。旧 explanation、旧知识映射和旧解析提示不进入应用数据。
  return { id: q.id, number: q.number, category: q.category, type: q.type, stem: q.stem, options: q.options, answer: q.answer, image: q.image || null, missingImage: Boolean(q.image) && !await localImageAvailable(q.image) };
}))).sort((a, b) => a.number - b.number);
if (new Set(questions.map(q => q.id)).size !== questions.length) throw new Error('题目 ID 重复');
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/questions.json', import.meta.url), JSON.stringify(questions));
await writeFile(new URL('../data/bank-report.json', import.meta.url), JSON.stringify({ sourceName: 'ACP1396.json', sourceSha256: createHash('sha256').update(bytes).digest('hex'), count: questions.length, missingImages: questions.filter(q => q.missingImage).map(q => q.number), oldExplanationsImported: false }, null, 2) + '\n');
console.log(`已导入 ${questions.length} 题，未导入旧解析或旧知识点。`);

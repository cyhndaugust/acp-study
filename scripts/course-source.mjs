import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
export const sha256 = text => createHash('sha256').update(text).digest('hex');
export const normalizePassage = text => text.replace(/[*`]/g, '').replace(/\s+/g, '');

export async function resolveCourseRoot({ env = process.env, configURL = new URL('../course.config.json', import.meta.url), base = projectRoot } = {}) {
  const config = JSON.parse(await readFile(configURL, 'utf8'));
  const root = env.ACP_COURSE_ROOT || config.courseRoot;
  if (typeof root !== 'string' || !root.trim()) throw new Error('请在 course.config.json 中配置 courseRoot，或设置 ACP_COURSE_ROOT。');
  return path.resolve(base, root);
}

export async function validateEvidence(evidence, root) {
  const notebooks = new Map();
  const references = {};
  for (const [id, ref] of Object.entries(evidence)) {
    if (ref.kind === 'supplement') {
      if (!/^https:\/\//.test(ref.url || '') || !ref.reason || !ref.checkedOn) throw new Error(`补充来源缺少链接、补充原因或核查日期：${id}`);
      references[id] = ref;
      continue;
    }
    const file = path.resolve(root, ref.file);
    if (!file.startsWith(root + path.sep)) throw new Error(`课程路径越界：${id}`);
    if (ref.format === 'pdf') {
      if (!ref.page || !ref.quote || sha256(await readFile(file)) !== ref.fileSha256) throw new Error(`课程依据已变化或PDF摘录元信息缺失：${id}`);
      references[id] = ref;
      continue;
    }
    if (!notebooks.has(file)) {
      try { notebooks.set(file, JSON.parse(await readFile(file, 'utf8'))); }
      catch (error) { throw new Error(`无法读取课程 ${ref.file}；请检查 courseRoot 或 ACP_COURSE_ROOT。${error.message}`); }
    }
    const source = notebooks.get(file).cells?.[ref.cell]?.source;
    const text = Array.isArray(source) ? source.join('') : source;
    if (!text || sha256(text) !== ref.sourceSha256 || !normalizePassage(text).includes(normalizePassage(ref.quote)) || !normalizePassage(text).includes(normalizePassage(ref.anchor))) {
      throw new Error(`课程依据已变化或摘录不匹配：${id}。请重读该段，核对正文后更新证据；禁止直接刷新哈希沿用旧文。`);
    }
    references[id] = ref;
  }
  return references;
}

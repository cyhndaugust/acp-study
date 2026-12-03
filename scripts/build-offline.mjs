import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url);
const read = file => readFile(new URL(file, root), 'utf8');
const [html, css, core, notes, app, bank, explanations] = await Promise.all(['index.html', 'styles.css', 'core.mjs', 'notes.mjs', 'app.js', 'data/questions.json', 'data/explanations.json'].map(read));
const teaching = JSON.parse(explanations);
if (teaching.questionSha256 !== createHash('sha256').update(bank).digest('hex')) throw new Error('题库已变化，请先重新生成解析');
const safeJSON = text => JSON.stringify(JSON.parse(text)).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const loader = /  \/\/ TEACHING_DATA_START[\s\S]*?  \/\/ TEACHING_DATA_END/;
if (!loader.test(app)) throw new Error('未找到数据加载位置');
const appSource = app.replace(/^import .*;\n/gm, '').replace(loader, () => `  bank = ${safeJSON(bank)};\n  teachingData = ${safeJSON(explanations)};`);
const bundle = core.replace(/^export /gm, '') + '\n\n' + notes.replace(/^export /gm, '') + '\n\n' + appSource;
if (/<\/script/i.test(bundle)) throw new Error('脚本包含不安全的结束标记');
const output = html.replace('  <link rel="stylesheet" href="./styles.css">', () => `  <style>${css}</style>`)
  .replace('  <script type="module" src="./app.js"></script>', '')
  .replace('  <link rel="icon" type="image/svg+xml" href="./favicon.svg">', '<link rel="icon" href="data:,">')
  .replace('</body>', () => `<script type="module">\n${bundle}\n</script>\n</body>`);
await writeFile(new URL('知行ACP-离线学习.html', root), output);
console.log(`已生成离线页（${Math.round(Buffer.byteLength(output) / 1024)} KB），内嵌 ${Object.keys(teaching.questions).length} 道新解析。`);

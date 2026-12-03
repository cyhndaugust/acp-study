import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { resolveCourseRoot, sha256 } from '../scripts/course-source.mjs';
import { validateReview, loadReviewSources } from '../scripts/review-source.mjs';
const read = file => readFile(new URL('../'+file, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/explanations.json'));
const bank = JSON.parse(await read('data/questions.json'));
const report = JSON.parse(await read('data/explanation-report.json'));

test('1396题5796个选项均有逐项解析，不再输出原理占位或待核实兜底', () => {
  let total = 0, withQualifications = 0;
  assert.equal(data.version, 3);
  for (const q of bank) {
    const content = data.questions[q.id];
    assert.deepEqual(content.optionNotes.map(n => n.key), q.options.map(o => o.key));
    assert.ok(['reviewed','qualified'].includes(content.reviewStatus));
    assert.ok(content.authoredIn.startsWith('reviews-'));
    for (const note of content.optionNotes) {
      assert.equal(note.chosen, q.answer.includes(note.key));
      assert.ok(note.text.length >= 10);
      assert.equal(note.level, 'reviewed');
      assert.ok(note.evidence.length);
      assert.doesNotMatch(note.text, /目前没有足够依据解释这一取舍|暂不编写猜测性理由|尚未完成本题各选项/);
      for (const id of note.evidence) assert.ok(data.references[id]);
      total++;
    }
    if (content.reviewStatus === 'qualified') { withQualifications++; assert.ok(content.notice); }
    if (q.missingImage) assert.match(content.notice, /图/);
  }
  assert.equal(total,5796);
  assert.deepEqual(report.optionCoverage,{total,explained:total,placeholder:0});
  assert.deepEqual(report.questions,{completed:1396,withQualifications});
});

test('逐题来源与题库绑定：缺项、重复占位和题库变更都必须阻止生成', async () => {
  const text = await read('data/questions.json');
  const {reviews} = await loadReviewSources(bank,text);
  const q = bank[30], original=reviews[q.number];
  assert.doesNotThrow(()=>validateReview(q,original));
  assert.throws(()=>validateReview(q,{...original,notes:original.notes.slice(1)}),/未逐项补齐/);
  assert.throws(()=>validateReview(q,{...original,notes:original.notes.map(()=>original.notes[0])}),/重复/);
  assert.throws(()=>validateReview(q,{...original,notes:original.notes.map(()=> '目前没有足够依据解释这一取舍，暂不编写猜测性理由。')}),/兜底/);
  await assert.rejects(()=>loadReviewSources(bank,text+' '),/题干、选项或答案已变/);
  assert.equal(Object.keys(reviews).length,1396);
  assert.equal(data.questionSha256,sha256(text));
});

test('补充术语不能继续挂在泛化课程引用下，来源均可追溯', () => {
  for (const id of ['nccl','adagrad','tfidf','rouge','mmlu']) {
    const c = data.glossary[id];
    assert.equal(c.sourceKind, 'supplement');
    for (const eid of c.evidence) { const ref=data.references[eid]; assert.equal(ref.kind, 'supplement'); assert.match(ref.url,/^https:\/\//); assert.ok(ref.reason); }
  }
  for (const id of ['lora','rag','mcp','seed','penalty','relevancy']) assert.equal(data.glossary[id].sourceKind, 'course');
  for (const c of Object.values(data.glossary)) {
    assert.ok(c.evidence.length);
    for (const eid of c.evidence) assert.ok(data.references[eid]);
  }
});

test('新规范与按需 RAG 题不再误用部署、流式输出主题', () => {
  const get = n => data.questions[bank[n-1].id];
  assert.ok(get(6).conceptIds.includes('rag'));
  assert.ok(get(8).conceptIds.includes('intent'));
  assert.match(get(6).optionNotes.find(n=>n.key==='C').text, /不能代替.*获取/);
  assert.match(get(8).optionNotes.find(n=>n.key==='D').text, /违反/);
  assert.match(get(29).optionNotes[0].text, /检索阶段/);
  assert.match(get(27).optionNotes[3].text, /代码.*稳定性/);
  assert.match(get(1).optionNotes[1].text, /不是语法无效/);
});

test('课程路径按项目根解析，环境变量可覆盖，不依赖启动目录', async () => {
  const dir = await mkdtemp(path.join(tmpdir(),'acp-config-'));
  try {
    const config=path.join(dir,'config.json'); await writeFile(config,JSON.stringify({courseRoot:'../course'}));
    assert.equal(await resolveCourseRoot({env:{},configURL:new URL('file://'+config),base:dir}),path.resolve(dir,'../course'));
    assert.equal(await resolveCourseRoot({env:{ACP_COURSE_ROOT:'/tmp/another-course'},configURL:new URL('file://'+config),base:dir}),'/tmp/another-course');
  } finally { await rm(dir,{recursive:true,force:true}); }
});

// 覆盖实际知识边界，数量完整不能替代这些语义回归。
test('反向题、合取选项、数学边界与加载对象的理由不迎合错误答案', () => {
  const get=n=>data.questions[bank[n-1].id];
  assert.match(get(98).summary,/错误|rank|过拟合/);
  assert.match(get(100).optionNotes[0].text,/合理|格式/);
  assert.match(get(100).optionNotes[3].text,/前三项|A.*B.*C/);
  assert.match(get(124).summary,/8天|8 天|第8天/);
  assert.match(get(303).optionNotes[1].text,/半监督.*属于/);
  assert.match(get(607).summary,/Document/);
  assert.match(get(632).optionNotes[3].text,/重复|拼接/);
  assert.match(get(988).optionNotes[3].text,/角色/);
  assert.match(get(1052).notice,/PDF|图片/);
});

test('可能风险不以并非必然排除，MCP不被解释为自动修复业务接口', () => {
  const get=n=>data.questions[bank[n-1].id];
  assert.match(get(39).optionNotes[3].text,/确实可能|可能.*降低/);
  assert.match(get(39).notice,/D|可能/);
  assert.match(get(681).optionNotes[2].text,/Server.*(封装|适配)/);
  assert.match(get(681).notice,/不自动|仍需/);
  for (const n of [460,900]) {
    const text=get(n).summary+get(n).optionNotes.map(x=>x.text).join('')+get(n).notice;
    assert.match(text,/150\s*MB/);
    assert.ok(get(n).evidence.some(id=>data.references[id].url?.includes('quotas-and-limits')));
  }
});

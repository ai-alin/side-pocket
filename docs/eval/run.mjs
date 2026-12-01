// 拿真实窗口的样本跑一遍整理逻辑，对红线。不启动 Chrome。
// 用法：
//   node docs/eval/run.mjs <样本.json>                         只跑本地层，并把要发给模型的请求写到 --request 指定的文件
//   SP_KEY=… SP_BASE=https://api.deepseek.com SP_MODEL=deepseek-flash node docs/eval/run.mjs <样本.json>   直接调模型
//   node docs/eval/run.mjs <样本.json> --answer <模型原始回答.txt>   用已经拿到的回答
// 样本里的 rules 支持：
//   { "together": ["网址片段", …] }            这些标签必须在同一个组里
//   { "apart": ["网址片段 A", "网址片段 B"] }   这两批标签不能同组
//   { "in": "网址片段", "group": "组名" }       这些标签必须在这个名字的组里
//   { "notIn": "网址片段", "group": "组名" }    这些标签不能在这个名字的组里
//   { "noGroup": "组名" }                       不能出现这个名字的组
import fs from 'node:fs/promises';
import * as O from '../../organize.js';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const answerFile = flag('--answer');
const requestFile = flag('--request');
const lang = flag('--lang') || 'zh';
const sample = JSON.parse(await fs.readFile(args[0], 'utf8'));
const tabs = sample.tabs.map((t, index) => ({ id: index + 1, index, title: t.title, url: t.url, groupId: -1 }));

const { groups: localGroups, rest: allRest } = O.groupBySite(tabs, { lang });
const { tabs: rest } = O.capTabs(allRest);
const request = O.buildRequest({ tabs: rest, localGroups, lang, model: process.env.SP_MODEL || 'deepseek-flash' });
if (requestFile) await fs.writeFile(requestFile, JSON.stringify(request));

let answer = answerFile ? await fs.readFile(answerFile, 'utf8') : null;
if (answer == null && process.env.SP_KEY) {
  const base = O.normalizeBase(process.env.SP_BASE || O.DEFAULT_BASE);
  const r = await fetch(`${base}/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.SP_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  answer = (await r.json()).choices[0].message.content;
}

let groups = localGroups;
if (answer != null) groups = O.nameBySite(O.parseResult(answer, { validIds: rest.map((t) => t.id), localGroups }).groups, tabs, lang);
const takenIds = new Set(groups.flatMap((g) => g.tabIds));
groups = O.gatherBySite(groups, tabs.filter((t) => !takenIds.has(t.id)), lang).filter((g) => g.tabIds.length >= O.MIN_MODEL_GROUP);
const groupOf = new Map(groups.flatMap((g) => g.tabIds.map((id) => [id, g.title])));
const short = (t) => `${t.title.replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 44)}  ‹${new URL(t.url).host}›`;

console.log(`${tabs.length} 个标签，本地成组 ${localGroups.length} 个，发给模型 ${rest.length} 个${answer == null ? '（没调模型）' : ''}\n`);
for (const g of groups) {
  console.log(`## ${g.title}（${g.tabIds.length}）${g.site ? ' [本地]' : ''}`);
  for (const id of g.tabIds) console.log(`  - ${short(tabs[id - 1])}`);
}
const loose = tabs.filter((t) => !groupOf.has(t.id));
console.log(`## 组外（${loose.length}）`);
for (const t of loose) console.log(`  - ${short(t)}`);

const pick = (frag) => tabs.filter((t) => t.url.includes(frag));
const names = (list) => [...new Set(list.map((t) => groupOf.get(t.id) ?? '组外'))];
let failed = 0;
console.log('\n红线：');
for (const rule of sample.rules || []) {
  let ok, detail = '';
  if (rule.together) { const n = names(rule.together.flatMap(pick)); ok = n.length === 1 && n[0] !== '组外'; detail = n.join(' / '); }
  else if (rule.apart) { const [a, b] = rule.apart.map((f) => names(pick(f))); ok = !a.some((x) => x !== '组外' && b.includes(x)); detail = `${a.join('、')} 对 ${b.join('、')}`; }
  else if (rule.in) { const n = names(pick(rule.in)); ok = n.length === 1 && n[0] === rule.group; detail = n.join(' / '); }
  else if (rule.notIn) { const n = names(pick(rule.notIn)); ok = !n.includes(rule.group); detail = n.join(' / '); }
  else if (rule.noGroup) { ok = !groups.some((g) => g.title === rule.noGroup); }
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${rule.why || JSON.stringify(rule)}${detail ? `（实际：${detail}）` : ''}`);
}
console.log(failed ? `\n${failed} 条红线没过` : '\n红线全过');
process.exitCode = failed ? 1 : 0;

// 拿样本横向比几个模型：红线通过数、几次结果是否一致、耗时。
// 用法：SP_KEY=… SP_BASE=https://openrouter.ai/api/v1 node docs/eval/bench.mjs --models a,b,c --runs 3 [--out 目录] 样本1.json 样本2.json
import fs from 'node:fs/promises';
import path from 'node:path';
import * as O from '../../organize.js';

const args = process.argv.slice(2);
const flag = (name, d) => { const i = args.indexOf(name); return i < 0 ? d : args.splice(i, 2)[1]; };
const models = flag('--models', '').split(',').filter(Boolean);
const runs = Number(flag('--runs', 3));
const out = flag('--out', null);
const lang = flag('--lang', 'zh');
const base = O.normalizeBase(process.env.SP_BASE || O.DEFAULT_BASE);

function prepare(sample) {
  const tabs = sample.tabs.map((t, index) => ({ id: index + 1, index, title: t.title, url: t.url, groupId: -1 }));
  const { groups: localGroups, rest: allRest } = O.groupBySite(tabs, { lang });
  const { tabs: rest } = O.capTabs(allRest);
  return { tabs, localGroups, rest, rules: sample.rules || [] };
}

function judge({ tabs, localGroups, rest, rules }, answer) {
  let groups = O.nameBySite(O.parseResult(answer, { validIds: rest.map((t) => t.id), localGroups }).groups, tabs, lang);
  const taken = new Set(groups.flatMap((g) => g.tabIds));
  groups = O.gatherBySite(groups, tabs.filter((t) => !taken.has(t.id)), lang).filter((g) => g.tabIds.length >= O.MIN_MODEL_GROUP);
  const groupOf = new Map(groups.flatMap((g) => g.tabIds.map((id) => [id, g.title])));
  const pick = (frag) => tabs.filter((t) => t.url.includes(frag));
  const names = (list) => [...new Set(list.map((t) => groupOf.get(t.id) ?? '组外'))];
  const failed = [];
  for (const rule of rules) {
    let ok;
    if (rule.together) { const n = names(rule.together.flatMap(pick)); ok = n.length === 1 && n[0] !== '组外'; }
    else if (rule.apart) { const [a, b] = rule.apart.map((f) => names(pick(f))); ok = !a.some((x) => x !== '组外' && b.includes(x)); }
    else if (rule.in) { const n = names(pick(rule.in)); ok = n.length === 1 && n[0] === rule.group; }
    else if (rule.notIn) ok = !names(pick(rule.notIn)).includes(rule.group);
    else if (rule.noGroup) ok = !groups.some((g) => g.title === rule.noGroup);
    if (!ok) failed.push(rule.why);
  }
  // 成员归属的指纹：不看组名，只看谁和谁在一起。
  const signature = groups.map((g) => [...g.tabIds].sort((a, b) => a - b).join(',')).sort().join('|');
  return { failed, signature, names: groups.map((g) => `${g.title}(${g.tabIds.length})`), loose: tabs.length - groupOf.size };
}

async function ask(model, prepared) {
  const request = O.buildRequest({ tabs: prepared.rest, localGroups: prepared.localGroups, lang, model });
  const t0 = Date.now();
  const r = await fetch(`${base}/chat/completions`, { method: 'POST', signal: AbortSignal.timeout(120000),
    headers: { Authorization: `Bearer ${process.env.SP_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${text.slice(0, 120)}`);
  const body = JSON.parse(text);
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content) throw new Error(`空回答 ${text.slice(0, 120)}`);
  return { content, ms: Date.now() - t0, usage: body.usage };
}

const samples = await Promise.all(args.map(async (file) => ({ name: path.basename(file, '.json'), prepared: prepare(JSON.parse(await fs.readFile(file, 'utf8'))) })));
if (out) await fs.mkdir(out, { recursive: true });
const results = await Promise.all(models.map(async (model) => {
  const rows = [];
  for (const { name, prepared } of samples) {
    const row = { model, sample: name, rules: prepared.rules.length, runs: [] };
    for (let n = 1; n <= runs; n++) {
      try {
        const { content, ms, usage } = await ask(model, prepared);
        if (out) await fs.writeFile(path.join(out, `${model.replaceAll('/', '_')}-${name}-${n}.txt`), content);
        row.runs.push({ ms, usage, ...judge(prepared, content) });
      } catch (e) {
        row.runs.push({ error: e.message.slice(0, 140) });
      }
    }
    rows.push(row);
  }
  return rows;
}));
if (out) await fs.writeFile(path.join(out, 'results.json'), JSON.stringify(results.flat(), null, 1));
for (const row of results.flat()) {
  const ok = row.runs.filter((r) => !r.error);
  const secs = ok.map((r) => (r.ms / 1000).toFixed(0)).join('/');
  const passed = row.runs.map((r) => r.error ? '错' : row.rules - r.failed.length).join('/');
  const distinct = new Set(ok.map((r) => r.signature)).size;
  console.log(`${row.model.padEnd(34)} ${row.sample.slice(-8)}  红线 ${passed} (共 ${row.rules})  分法 ${ok.length ? distinct : '-'} 种  耗时 ${secs || '-'} 秒`);
  for (const r of row.runs) if (r.error) console.log(`    错误：${r.error}`); else if (r.failed.length) console.log(`    没过：${r.failed.join('；')}`);
}

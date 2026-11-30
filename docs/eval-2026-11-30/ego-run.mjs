// 用法：先写 current.txt（例：A 1 open / A 1 organize / A 1 ungroup / A 1 close），再 ego-browser nodejs < ego-run.mjs
const fs = await import("node:fs/promises");
const DIR = "/Users/rongshi/Code/side-pocket/docs/eval-2026-11-30";
const [setKey, round, action] = (await fs.readFile(`${DIR}/current.txt`, "utf8")).trim().split(/\s+/);
const sets = JSON.parse(await fs.readFile(`${DIR}/sets.json`, "utf8"));
const set = sets[setKey];
const task = await taskSpace(3);
const panel = task.page("p1");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = async () => panel.evaluate(async () => {
  const w = await chrome.windows.getCurrent();
  const tabs = (await chrome.tabs.query({ windowId: w.id })).filter((t) => !(t.url || "").includes("/sidepanel.html")).sort((a, b) => a.index - b.index);
  const groups = await chrome.tabGroups.query({ windowId: w.id });
  const morph = document.querySelector("#organize-morph");
  return { windowId: w.id, tabs: tabs.map((t) => ({ id: t.id, index: t.index, title: t.title, url: t.url, groupId: t.groupId, status: t.status })),
    groups: groups.map((g) => ({ id: g.id, title: g.title, color: g.color, collapsed: g.collapsed })),
    status: morph && !morph.hidden ? morph.textContent.trim() : "" , organizing: document.querySelector("#organize")?.disabled };
});
let out = { setKey, round, action, at: new Date().toISOString() };
if (action === "open") {
  await panel.evaluate(async (urls) => {
    const w = await chrome.windows.getCurrent();
    for (const url of urls) await chrome.tabs.create({ windowId: w.id, url, active: false });
  }, set.urls);
  for (let i = 0; i < 30; i++) { await sleep(2000); const s = await state(); if (s.tabs.every((t) => t.status === "complete")) break; }
  await sleep(3000);
  out.state = await state();
} else if (action === "organize") {
  const before = await state();
  const t0 = Date.now();
  await panel.click("#organize", { label: "点魔棒整理" });
  await sleep(1500);
  // 重复标签提示：选「直接整理」，和真实用户最常见的选择一致
  const dup = await panel.evaluate(() => { const b = [...document.querySelectorAll("#status button")].find((x) => x.textContent.trim() === "直接整理"); if (b) { b.click(); return true; } return false; });
  out.duplicatesPrompt = dup;
  if (dup) await sleep(1500);
  let s;
  for (let i = 0; i < 90; i++) { await sleep(1000); s = await state(); if (!s.organizing && s.status) break; }
  out.ms = Date.now() - t0; out.before = before; out.state = s;
} else if (action === "ungroup") {
  await panel.evaluate(async () => {
    const w = await chrome.windows.getCurrent();
    const ids = (await chrome.tabs.query({ windowId: w.id })).filter((t) => t.groupId !== -1).map((t) => t.id);
    if (ids.length) await chrome.tabs.ungroup(ids);
  });
  await sleep(1500);
  out.state = await state();
} else if (action === "close") {
  await panel.evaluate(async () => {
    const w = await chrome.windows.getCurrent();
    const ids = (await chrome.tabs.query({ windowId: w.id })).filter((t) => !(t.url || "").includes("/sidepanel.html")).map((t) => t.id);
    if (ids.length) await chrome.tabs.remove(ids);
  });
  await sleep(1000);
  out.state = await state();
} else if (action === "state") {
  out.state = await state();
}
await fs.appendFile(`${DIR}/ego-log.jsonl`, JSON.stringify(out) + "\n");
const s = out.state;
const byGroup = {};
for (const t of s.tabs) (byGroup[t.groupId] ||= []).push(`${t.title.slice(0, 40)} <${new URL(t.url).host}>`);
console.log(JSON.stringify({ setKey, round, action, ms: out.ms, status: s.status, tabs: s.tabs.length, groups: s.groups.map((g) => `${g.title}(${g.color})`) }));
for (const g of s.groups) console.log(`\n## ${g.title} [${g.color}]`), byGroup[g.id]?.forEach((x) => console.log("  - " + x));
if (byGroup[-1]) console.log("\n## 组外"), byGroup[-1].forEach((x) => console.log("  - " + x));

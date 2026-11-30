#!/bin/bash
# 用法：tabbit-run.sh <套> <轮> <open|state|ungroup|close>
set -u
DIR=/Users/rongshi/Code/side-pocket/docs/eval-2026-11-30
export TABBIT_PLAYWRIGHT_INSTANCE=51BF6A20D2E6FD53
CLI="$HOME/.local/bin/tabbit-cli"
SET=$1; ROUND=$2; ACTION=$3
URLS=$(python3 -I -c "import json,sys;print(json.dumps(json.load(open('$DIR/sets.json'))['$SET']['urls']))")
"$CLI" nodejs --task "整理评测" --timeout-ms 120000 <<JS 2>/dev/null
const urls = $URLS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = async () => tabbit.evaluate(async () => {
  const win = await chrome.windows.getLastFocused({ populate: false });
  const tabs = (await chrome.tabs.query({ windowId: win.id })).sort((a, b) => a.index - b.index);
  const groups = await chrome.tabGroups.query({ windowId: win.id });
  return { windowId: win.id, tabs: tabs.map((t) => ({ id: t.id, index: t.index, title: t.title, url: t.url, groupId: t.groupId, status: t.status })), groups: groups.map((g) => ({ id: g.id, title: g.title, color: g.color })) };
});
let out = { setKey: "$SET", round: "$ROUND", action: "$ACTION", at: new Date().toISOString(), browser: "tabbit" };
if ("$ACTION" === "open") {
  for (const u of urls) { const p = await context.newPage(); await p.goto(u, { waitUntil: "commit", timeout: 15000 }).catch(() => {}); }
  for (let i = 0; i < 30; i++) { await sleep(2000); const s = await state(); if (s.tabs.every((t) => t.status === "complete")) break; }
  await sleep(3000);
} else if ("$ACTION" === "ungroup") {
  const s = await state();
  const ids = s.tabs.filter((t) => t.groupId !== -1).map((t) => t.id);
  if (ids.length) await tabbit.evaluate(async (ids) => chrome.tabs.ungroup(ids), ids);
  await sleep(1500);
} else if ("$ACTION" === "close") {
  for (const p of pages()) { try { await p.close(); } catch {} }
  await sleep(1000);
}
out.state = await state();
return out;
JS

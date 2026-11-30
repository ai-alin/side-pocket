// 从 ego lite 里导出一个真实窗口的标签，做回归样本。
// 用法：ego-browser nodejs < docs/eval/collect.mjs
// 之后在 docs/eval/samples/<日期>-<序号>.json 里补 expected（你希望的分组）和 rules（必过的红线）。
// 只记标题和去掉查询参数、片段的网址；不想给的标签先关掉再导。
const fs = await import("node:fs/promises");
const DIR = "/Users/rongshi/Code/side-pocket/docs/eval/samples";
const EXT = "pgeikeimedlgaailnbgdecbkhdneaccb";
const task = await taskSpace("导出标签样本");
const page = task.page("p1");
await page.goto(`chrome-extension://${EXT}/sidepanel.html`);
const windows = await page.evaluate(async () => {
  const self = chrome.runtime.id;
  const all = await chrome.windows.getAll({ populate: true, windowTypes: ["normal"] });
  return all.map((w) => ({
    windowId: w.id,
    focused: w.focused,
    tabs: w.tabs.filter((t) => !(t.url || "").includes(self) && /^https?:/.test(t.url || "")).sort((a, b) => a.index - b.index).map((t) => {
      const u = new URL(t.url);
      return { title: t.title, url: u.origin + u.pathname, pinned: t.pinned, groupId: t.groupId };
    }),
  })).filter((w) => w.tabs.length >= 5);
});
await fs.mkdir(DIR, { recursive: true });
const stamp = new Date().toISOString().slice(0, 10);
let n = 1;
for (const w of windows) {
  const file = `${DIR}/${stamp}-${n++}.json`;
  await fs.writeFile(file, JSON.stringify({ collectedAt: new Date().toISOString(), note: "", tabs: w.tabs, expected: [], rules: [] }, null, 2) + "\n");
  console.log(file, w.tabs.length, "个标签", w.focused ? "（当前窗口）" : "");
}
await task.finish({ keep: [] });

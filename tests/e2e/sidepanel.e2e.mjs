// 端到端测试：用完整 Chromium 加载真实插件。
// 运行：npx playwright install chromium && node tests/e2e/sidepanel.e2e.mjs
// （会把插件复制到 /tmp/ext-sidepanel）
//
// 测试工具看不到 Chrome 侧边栏里的页面，所以界面部分在一个普通标签页里打开 sidepanel.html 来测
// （它所在的窗口就是「这个窗口」）；侧边栏本身只检查「Chrome 确实把我们的页面放进了侧边栏」。
// 测试浏览器没有登录 Google 账号，「其他电脑」用直接往 storage.sync 里写一台假设备的清单来模拟。
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';

const EXT = '/tmp/ext-sidepanel';
// EXT_SRC：从这个目录加载插件（比如 npm run pack 打出来的包解压后的目录），不给就用当前源码
const SRC = process.env.EXT_SRC || '.';
execSync(`rm -rf ${EXT} && mkdir -p ${EXT} && cd "${SRC}" && cp -r manifest.json *.js *.html *.css icons _locales ${EXT}/`);
if (process.env.EXT_SRC) console.log('加载的是 ' + SRC);
const PROF = '/tmp/prof-sidepanel-' + Date.now();
const launch = () =>
  chromium.launchPersistentContext(PROF, {
    channel: 'chromium', headless: true, viewport: { width: 1100, height: 700 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
let ctx = await launch();
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker');
const extId = new URL(sw.url()).host;
// 下面的断言都是中文：不管这台电脑的浏览器是什么语言，先固定成中文（书签里的置顶文件夹也改回「置顶」）
await new Promise((r) => setTimeout(r, 1000));
await sw.evaluate(async () => {
  await chrome.storage.local.set({ 'ui.lang': 'zh' });
  for (const b of await chrome.bookmarks.search({ title: 'Pinned' })) if (!b.url) await chrome.bookmarks.update(b.id, { title: '置顶' });
});
const page = (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset=utf-8><title>${new URL(r.request().url()).pathname.slice(1)}</title><p>正文</p>` });
const route = async (c) => {
  await c.route('http://site.test/**', page);
  await c.route('http://other.test/**', page);
  await c.route(/^http:\/\/org-[a-z-]+\.test\//, page);
};
await route(ctx);

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + name, ok ? '' : extra); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn().catch(() => null);
    if (v) return v;
    await sleep(300);
  }
  return null;
};

console.log('安装后');
const shortcut = await sw.evaluate(async () => (await chrome.commands.getAll()).find((c) => c.name === '_execute_action')?.shortcut || '');
check('快捷键已注册（默认 Command+Shift+Y / Ctrl+Shift+Y，不和网页里的加粗抢 Command+B）', /Y$/.test(shortcut) && !/\+B$/.test(shortcut), JSON.stringify(shortcut));
const behavior = await sw.evaluate(() => chrome.sidePanel.getPanelBehavior());
check('点工具栏图标 / 按快捷键：打开或关闭侧边栏', behavior.openPanelOnActionClick === true, JSON.stringify(behavior));
const manifest = await sw.evaluate(() => chrome.runtime.getManifest());
check('名字是 Side Pocket', manifest.name === 'Side Pocket' && ['打开或关闭 Side Pocket', 'Open or close Side Pocket'].includes(manifest.action.default_title) && manifest.default_locale === 'en' && !manifest.description.includes('__MSG'), manifest.name);
check('不申请「读取和修改所有网站」，不往网页里注入', !manifest.host_permissions && !manifest.content_scripts && !manifest.permissions.includes('scripting'));
check('可选接口权限只支持 HTTPS 和两个本机 HTTP 地址', JSON.stringify([...(manifest.optional_host_permissions || [])].sort()) === JSON.stringify(['http://127.0.0.1/*', 'http://localhost/*', 'https://*/*']));
check('只申请用得到的权限', JSON.stringify([...manifest.permissions].sort()) === JSON.stringify(['alarms', 'bookmarks', 'favicon', 'fontSettings', 'sidePanel', 'storage', 'tabGroups', 'tabs']), JSON.stringify(manifest.permissions));

const site = await ctx.newPage();
await site.goto('http://site.test/a');
const panel = await ctx.newPage();
panel.on('pageerror', (e) => console.log('pageerror', e.message));
await panel.goto(`chrome-extension://${extId}/sidepanel.html`);
await sleep(1200);
check('侧栏页面标题是 Side Pocket', (await panel.title()) === 'Side Pocket', await panel.title());

console.log('这个窗口：和 Chrome 标签栏一模一样');
const panelWin = await panel.evaluate(async () => (await chrome.windows.getCurrent()).id);
/** Chrome 里这个窗口的标签（不含侧栏页面自己），按标签栏顺序 */
const chromeTabs = () => sw.evaluate(async (w) => (await chrome.tabs.query({ windowId: w })).filter((t) => !(t.url || '').includes('/sidepanel.html')).sort((a, b) => a.index - b.index).map((t) => String(t.id)), panelWin);
const shownTabs = () => panel.locator('#tabs .row.tab').evaluateAll((rows) => rows.map((r) => r.dataset.tab));
const same = async () => JSON.stringify(await shownTabs()) === JSON.stringify(await chromeTabs());
check('一开始：条数和顺序都一样', await same(), JSON.stringify([await shownTabs(), await chromeTabs()]));
await sw.evaluate(async (w) => { await chrome.tabs.create({ windowId: w, url: 'http://site.test/a', active: false }); await chrome.tabs.create({ windowId: w, active: false }); await chrome.tabs.create({ windowId: w, url: 'chrome://settings/', active: false }); }, panelWin);
await sleep(1500);
check('同一网址开两个、新标签页、设置页：全都显示，顺序一样', (await same()) && (await shownTabs()).length === 5, JSON.stringify([await shownTabs(), await chromeTabs()]));
const titlesShown = await panel.locator('#tabs .row.tab .title').allTextContents();
check('新标签页显示为「新标签页」', titlesShown.includes('新标签页'), JSON.stringify(titlesShown));
for (const u of ['http://site.test/a1', 'http://site.test/a2']) { await site.goto(u); await sleep(500); }
await sleep(800);
check('标签里跳转：只是这一行变了，条数不变', (await same()) && (await panel.locator('#tabs .row.tab[title="http://site.test/a2"]').count()) === 1, JSON.stringify(await panel.locator('#tabs .row.tab').evaluateAll((r) => r.map((x) => x.title))));
const ids = await chromeTabs();
await sw.evaluate(async (id) => chrome.tabs.move(Number(id), { index: -1 }), ids[0]);
await sleep(1000);
check('在 Chrome 里拖动标签：侧栏顺序跟着变', (await same()) && (await shownTabs()).at(-1) === ids[0], JSON.stringify([await shownTabs(), await chromeTabs()]));
const last = (await shownTabs()).at(-2);
await panel.locator(`#tabs .row.tab[data-tab="${last}"]`).hover();
await panel.locator(`#tabs .row.tab[data-tab="${last}"] [data-act=close]`).click();
await sleep(1000);
check('点 ✕：关掉这个标签，侧栏少一行', (await same()) && !(await chromeTabs()).includes(last), JSON.stringify([await shownTabs(), await chromeTabs()]));
await panel.screenshot({ path: (process.env.OUT || '/tmp/') + 'sidepanel-window.png' });
await panel.bringToFront();
await panel.evaluate(() => {
  const orig = navigator.clipboard.writeText.bind(navigator.clipboard);
  window.__clip = [];
  navigator.clipboard.writeText = (t) => orig(t).then(() => { window.__clip.push('ok:' + t); }, (e) => { window.__clip.push('err:' + e.message); throw e; });
});
await panel.locator('#tabs .row.tab[title="http://site.test/a2"]').first().click({ button: 'right' });
await panel.locator('#menu button', { hasText: '复制链接' }).click();
await sleep(500);
const clip = await panel.evaluate(() => window.__clip);
check('右键「复制链接」：不申请剪贴板权限也能复制', JSON.stringify(clip) === '["ok:http://site.test/a2"]' && (await panel.locator('#status').textContent()) === '已复制链接', JSON.stringify(clip));

console.log('这个窗口：Chrome 标签组');
const groupTabs = (await chromeTabs()).slice(0, 2).map(Number);
const groupId = await sw.evaluate(async (tabIds) => {
  const id = await chrome.tabs.group({ tabIds });
  await chrome.tabGroups.update(id, { title: '测试组', color: 'cyan' });
  return id;
}, groupTabs);
await sleep(1500);
const groupWell = panel.locator(`#tabs .group-well[data-group-well="${groupId}"]`);
const groupHead = groupWell.locator('.row.group-head');
check('Chrome 建组：侧栏显示组名和颜色', (await groupHead.count()) === 1 && (await groupHead.locator('.title').textContent()) === '测试组' && (await groupWell.getAttribute('style'))?.includes('var(--c-cyan)'));
const groupRows = await groupWell.locator('.group-children .row.tab').evaluateAll((rows) => rows.map((r) => Number(r.dataset.tab)));
check('组内标签在组容器里，所有标签的顺序仍和 Chrome 一样', JSON.stringify(groupRows) === JSON.stringify(groupTabs) && (await same()), JSON.stringify([groupRows, groupTabs]));
await sw.evaluate((id) => chrome.tabGroups.update(id, { collapsed: true }), groupId);
await sleep(1500);
check('Chrome 折叠：侧栏组容器和组头同步折叠', (await panel.locator('#tabs .group-well.collapsed').count()) === 1 && (await groupHead.getAttribute('aria-expanded')) === 'false');
await sw.evaluate((ids) => chrome.tabs.ungroup(ids), groupTabs);
await sleep(1500);
check('Chrome 解散：组头消失，标签和顺序仍和 Chrome 一样', (await panel.locator('#tabs .row.group-head').count()) === 0 && (await same()));

{
  const fold = panel.locator('#fold-all');
  check('没有标签组时隐藏「全部折叠」', await fold.isHidden());
  const [a, b, c, d] = (await chromeTabs()).map(Number);
  const tab = (id) => panel.locator(`#tabs .row.tab[data-tab="${id}"]`);
  const head = (id) => panel.locator(`#tabs .row.group-head[data-group="${id}"]`);
  const groupOf = (id) => sw.evaluate(async (id) => (await chrome.tabs.get(id)).groupId, id);
  const membersOf = (groupId) => sw.evaluate(async (groupId) => (await chrome.tabs.query({ groupId })).map((t) => t.id), groupId);
  const menu = (name) => panel.getByRole('button', { name, exact: true }).and(panel.locator('#menu button'));
  await tab(a).click({ button: 'right' });
  await menu('添加到新组').click();
  const first = await until(async () => { const id = await groupOf(a); return id !== -1 && id; }, 4000);
  const rename = head(first).locator('input.rename');
  check('右键添加到新组：Chrome 建单成员组，侧栏进入重命名', first !== -1 && JSON.stringify(await membersOf(first)) === JSON.stringify([a]) && !!(await until(async () => (await rename.count()) === 1 && await rename.evaluate((x) => x === document.activeElement))));
  await rename.fill('手动组');
  await rename.press('Enter');
  await until(async () => (await head(first).locator('.title').textContent()) === '手动组');
  await tab(b).click({ button: 'right' });
  await menu('添加到组 ›').click();
  const offeredGroup = menu('手动组');
  check('添加到组的子菜单带组名和颜色', (await offeredGroup.locator('.menu-ico svg').count()) === 1 && (await offeredGroup.getAttribute('style')).includes('--c-'));
  await offeredGroup.click();
  check('右键添加到组：加入已有的 Chrome 组', !!(await until(async () => await groupOf(b) === first)));
  await tab(b).locator('..').and(panel.locator('.group-children')).waitFor();
  await tab(b).click({ button: 'right' });
  check('已有组的标签只在有别的组时显示添加到组', (await menu('添加到组 ›').count()) === 0 && (await menu('添加到新组').count()) === 0);
  await panel.keyboard.press('Escape');

  const gap = await sw.evaluate(async (id) => {
    const { windowId, index } = await chrome.tabs.get(id);
    return (await chrome.tabs.create({ windowId, index, active: false })).id;
  }, d);
  await tab(gap).waitFor();
  const before = (await chromeTabs()).map(Number);
  await tab(c).dragTo(tab(d));
  const second = await until(async () => { const id = await groupOf(d); return id !== -1 && id; }, 4000);
  const targetIndex = before.filter((id) => id !== c).indexOf(d);
  check('标签拖到未分组标签中段：在目标位置建组并进入重命名', !!second && await groupOf(c) === second && !!(await until(async () => (await head(second).locator('input.rename').count()) === 1 && (await chromeTabs()).map(Number).findIndex((id) => id === c || id === d) === targetIndex)));
  if (!second) throw new Error('没能建第二个标签组');
  await panel.keyboard.press('Escape');
  const secondHead = await head(second).boundingBox();
  await head(first).dragTo(head(second), { targetPosition: { x: 45, y: secondHead.height - 3 } });
  check('拖组头到另一个组头下沿：整组移到目标组之后', !!(await until(async () => {
    const ids = (await chromeTabs()).map(Number);
    return ids.indexOf(a) > ids.indexOf(c) && ids.indexOf(b) > ids.indexOf(d) && await groupOf(b) === first && await groupOf(c) === second;
  })));

  const folds = () => sw.evaluate(async (windowId) => Object.fromEntries((await chrome.tabGroups.query({ windowId })).map((g) => [g.id, g.collapsed])), panelWin);
  check('有组时显示全部折叠，按钮在魔棒左边', await fold.isVisible() && (await fold.getAttribute('title')) === '全部折叠' && await fold.evaluate((x) => x.nextElementSibling.id === 'organize'));
  await fold.click();
  check('全部折叠：Chrome 的组都折叠，窗口区保持展开', !!(await until(async () => (await fold.getAttribute('title')) === '全部展开')) && Object.values(await folds()).every(Boolean) && (await panel.locator('#window-section .sec-head').getAttribute('aria-expanded')) === 'true');
  await fold.click();
  check('再点一次：Chrome 的组全部展开', !!(await until(async () => (await fold.getAttribute('title')) === '全部折叠')) && Object.values(await folds()).every((x) => !x));
  await sw.evaluate(async ([windowId, groupId]) => {
    const tabIds = (await chrome.tabs.query({ windowId, groupId: -1 })).map((t) => t.id);
    await chrome.tabs.group({ groupId, tabIds });
  }, [panelWin, first]);
  await fold.click();
  check('每个标签都在组里：保留当前标签所在的组，没有报错', !!(await until(async () => { const states = await folds(); return !states[first] && states[second]; })) && (await panel.locator('#status.warn:not([hidden])').count()) === 0);
  await sw.evaluate(async (windowId) => {
    const tabIds = (await chrome.tabs.query({ windowId })).filter((t) => t.groupId !== -1).map((t) => t.id);
    await chrome.tabs.ungroup(tabIds);
  }, panelWin);
  await sw.evaluate((id) => chrome.tabs.remove(id), gap);
  await until(() => fold.isHidden());
}

console.log('当前标签自动滚进视野');
check('侧栏里没有自己的关闭按钮（Chrome 侧边栏标题栏上已经有 ✕）', (await panel.locator('#toggle-collapse').count()) === 0);
const extra = await sw.evaluate(async (w) => { const out = []; for (let i = 0; i < 24; i++) out.push((await chrome.tabs.create({ windowId: w, url: 'http://site.test/many' + i, active: false })).id); return out; }, panelWin);
await sleep(1500);
// 测试里侧栏是一个普通标签页，切到别的标签它就到后台了；真正的侧边栏一直看得见，这里装成那样
await panel.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => false }); document.hasFocus = () => false; document.querySelector('#scroll').scrollTop = 0; });
// 鼠标不在侧栏里（在网页上）
const mouseOut = () => panel.evaluate(() => document.documentElement.dispatchEvent(new MouseEvent('mouseleave')));
await sleep(1600);
await mouseOut();
const inView = (id) => panel.evaluate((id) => {
  const r = document.querySelector(`#tabs .row.tab[data-tab="${id}"]`)?.getBoundingClientRect();
  const s = document.querySelector('#scroll').getBoundingClientRect();
  return !!r && r.top >= s.top && r.bottom <= s.bottom;
}, id);
const lastTab = extra.at(-1);
check('标签很多时，最后一个标签一开始在屏幕外', !(await inView(lastTab)));
await sw.evaluate((id) => chrome.tabs.update(id, { active: true }), lastTab);
check('在 Chrome 里切到它：侧栏自动把它滚进视野，并标成当前', !!(await until(async () => (await inView(lastTab)) && (await panel.locator(`#tabs .row.tab.active[data-tab="${lastTab}"]`).count()) === 1, 5000)));
const scrollTop = () => panel.evaluate(() => document.querySelector('#scroll').scrollTop);
// 鼠标在侧栏里、焦点已经被 Chrome 交给网页：就是「点了上面的收藏，它的标签在最下面」的情形
await panel.evaluate(() => { document.querySelector('#scroll').scrollTop = 0; document.documentElement.dispatchEvent(new MouseEvent('mouseenter')); });
await sw.evaluate((id) => chrome.tabs.update(id, { active: true }), extra.at(-2));
await sleep(1200);
check('鼠标在侧栏里时（刚点了上面的收藏）：不自动滚动，哪怕焦点已经到了网页', (await scrollTop()) === 0);
await mouseOut();
await panel.evaluate(() => { document.hasFocus = () => true; });
await sw.evaluate((id) => chrome.tabs.update(id, { active: true }), extra.at(-3));
await sleep(1200);
check('侧栏有焦点时：不自动滚动', (await scrollTop()) === 0);
// 当前标签的置顶已经亮着并且看得见：不用滚到下面那一行
await panel.evaluate(() => { document.hasFocus = () => false; });
await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'side-pocket:op', op: 'saveTab', args: { url: 'http://site.test/many23', title: 'many23', parent: 'pinned' } }));
await sleep(1000);
await sw.evaluate((id) => chrome.tabs.update(id, { active: true }), lastTab);
await sleep(1200);
check('在 Chrome 里切到一个标签，它的置顶在上面亮着：不滚到下面去', (await scrollTop()) === 0 && (await panel.locator('#pinned .tile.active').count()) === 1, String(await scrollTop()));
await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'side-pocket:op', op: 'remove', args: { id: document.querySelector('#pinned .tile').dataset.id } }));
await sleep(800);
await sw.evaluate((ids) => chrome.tabs.remove(ids), extra);
await panel.bringToFront();
await panel.evaluate(() => { delete document.hidden; delete document.hasFocus; });
await sleep(1200);
check('关掉这些标签后，侧栏和 Chrome 还是一样', await same(), JSON.stringify([await shownTabs(), await chromeTabs()]));

console.log('其他电脑：上传本机清单');
const selfId = await sw.evaluate(async () => (await chrome.storage.local.get('deviceId')).deviceId);
const mine = await until(() => sw.evaluate(async (id) => {
  const all = await chrome.storage.sync.get(null);
  const m = all['dv:' + id];
  return m && m.n ? { meta: m, tabs: all[`dt:${id}:0`] } : null;
}, selfId));
check('标签变化后十几秒内，本机清单写进了同步存储', !!mine, JSON.stringify(mine));
check('清单只有普通网页，同网址只留一个，没有新标签页和设置页', !!mine && mine.tabs.every((t) => /^http/.test(t[0])) && new Set(mine.tabs.map((t) => t[0])).size === mine.tabs.length, JSON.stringify(mine?.tabs));
check('本机自己不出现在「其他电脑」里', (await panel.locator('#devices .device-head').count()) === 0);

console.log('其他电脑：显示别的电脑的清单');
await sw.evaluate(() => chrome.storage.sync.set({
  'dv:devfake1': { nm: '公司', at: Date.now() - 3 * 60e3, n: 1, tot: 2, sk: 0 },
  'dt:devfake1:0': [['http://site.test/a', 'A 页面'], ['http://site.test/remote1', '公司那边的网页']],
}));
await sleep(1200);
check('显示设备名和「3 分钟前」', (await panel.locator('#devices .device-head .title').textContent()) === '公司' && (await panel.locator('#devices .device-head .when').textContent()) === '3 分钟前', await panel.locator('#devices').innerText());
check('两个网页都显示', (await panel.locator('#devices .row.remote').count()) === 2);
check('本机已经开着的标「已开着」', (await panel.locator('#devices .row.remote[title="http://site.test/a"] .tag').textContent()) === '已开着');
const before = (await chromeTabs()).length;
await panel.locator('#devices .row.remote[title="http://site.test/remote1"]').click();
await sleep(1500);
check('点一下：在这台电脑打开', (await chromeTabs()).length === before + 1 && (await panel.locator('#tabs .row.tab[title="http://site.test/remote1"]').count()) === 1);
check('打开后那一行也标上「已开着」', (await panel.locator('#devices .row.remote[title="http://site.test/remote1"] .tag').count()) === 1);
await panel.screenshot({ path: (process.env.OUT || '/tmp/') + 'sidepanel-devices.png' });
await panel.locator('#devices .device-head').click();
await sleep(300);
check('点设备名：折叠这台电脑的清单', (await panel.locator('#devices .row.remote').count()) === 0);
await panel.locator('#devices .device-head').click();
const sendOp = (op, args) => panel.evaluate(([op, args]) => chrome.runtime.sendMessage({ type: 'side-pocket:op', op, args }), [op, args]);
await sendOp('removeDevice', { id: 'devfake1' });
await sleep(800);
const fakeLeft = await sw.evaluate(async () => Object.keys(await chrome.storage.sync.get(null)).filter((k) => k.includes('devfake1')));
check('移除这台设备：同步存储里它的清单删掉，侧栏也没了', fakeLeft.length === 0 && (await panel.locator('#devices .device-head').count()) === 0, JSON.stringify(fakeLeft));

console.log('设置');
await panel.locator('#open-settings').click();
await sleep(400);
check('设置里显示当前快捷键', (await panel.locator('#shortcut-key').textContent()) === shortcut);
check('这台电脑的名字有默认值', /·/.test(await panel.locator('#device-name').inputValue()), await panel.locator('#device-name').inputValue());
await panel.locator('#device-name').fill('家里');
await panel.locator('#device-name').press('Enter');
await sleep(1200);
const nm = await sw.evaluate(async (id) => (await chrome.storage.sync.get('dv:' + id))['dv:' + id]?.nm, selfId);
check('改名后马上同步出去', nm === '家里', nm);
console.log('外观：字体、粗细、字号');
const lookOf = () => panel.evaluate(async () => {
  const b = getComputedStyle(document.body);
  return { family: b.fontFamily, size: b.fontSize, weight: b.fontWeight, strong: getComputedStyle(document.querySelector('#saved-section .sec-head')).fontWeight, rowH: getComputedStyle(document.querySelector('#new-tab')).height, saved: (await chrome.storage.local.get('ui.font'))['ui.font'] };
});
const look0 = await lookOf();
check('默认：系统字体、13px、普通 400、强调 500', look0.family.startsWith('system-ui') && look0.size === '13px' && look0.weight === '400' && look0.strong === '500' && !look0.saved, JSON.stringify(look0));
const fontIds = await panel.locator('#font-family option').evaluateAll((o) => o.map((x) => x.value));
check('字体下拉里是「跟随系统」加这台电脑已安装的字体', fontIds[0] === '' && fontIds.length > 5, String(fontIds.length));
const pickFont = fontIds[Math.floor(fontIds.length / 2)];
await panel.locator('#font-family').selectOption(pickFont);
await panel.locator('#font-weight').selectOption('300');
await panel.locator('#font-strong').selectOption('700');
await panel.locator('#font-size').selectOption('l');
await sleep(400);
const look1 = await lookOf();
check('选了字体、粗细、字号：马上生效', look1.family.replace(/"/g, '').startsWith(pickFont) && look1.size === '15px' && look1.weight === '300' && look1.strong === '700' && look1.rowH === '36px' && look1.saved?.family === pickFont && look1.saved.weight === 300 && look1.saved.strong === 700 && look1.saved.size === 'l', JSON.stringify(look1));
await panel.screenshot({ path: (process.env.OUT || '/tmp/') + 'sidepanel-look.png' });
await panel.reload();
await sleep(1200);
const look2 = await lookOf();
check('重新打开侧栏：外观还是刚才选的', look2.family.replace(/"/g, '').startsWith(pickFont) && look2.size === '15px' && look2.strong === '700', JSON.stringify(look2));
await panel.locator('#open-settings').click();
await sleep(500);
check('设置里选中的是当前值', (await panel.locator('#font-family').inputValue()) === pickFont && (await panel.locator('#font-strong').inputValue()) === '700' && (await panel.locator('#font-size').inputValue()) === 'l');
await panel.locator('#reset-look').click();
await sleep(400);
const look3 = await lookOf();
check('恢复默认外观', look3.family.startsWith('system-ui') && look3.size === '13px' && look3.weight === '400' && look3.strong === '500' && !look3.saved && (await panel.locator('#font-family').inputValue()) === '', JSON.stringify(look3));

console.log('语言：中文 / English');
const textsOf = () => panel.evaluate(() => ({
  lang: document.documentElement.lang,
  heads: [...document.querySelectorAll('#browse .sec-head > span:first-child')].map((x) => x.textContent),
  ph: document.querySelector('#search').placeholder,
  sync: document.querySelector('#sync-state').textContent,
  empty: getComputedStyle(document.querySelector('#pinned'), '::before').content,
  setting: document.querySelector('#settings-pop .settings-title').textContent,
  weight: document.querySelector('#font-weight').selectedOptions[0].textContent,
  newTab: document.querySelector('#new-tab').textContent.trim(),
  // 界面上我们自己写的文字：去掉字体下拉框（系统给的字体名）、标签标题（网页自己的标题）
  all: (() => {
    for (const x of document.querySelectorAll('#font-family, #tabs .row .title')) x.dataset.skip = '1';
    const out = [...document.body.querySelectorAll('*')].filter((x) => !x.closest('[data-skip]') && !x.children.length && !['SCRIPT', 'STYLE'].includes(x.tagName)).map((x) => x.textContent.trim()).filter(Boolean);
    for (const x of document.querySelectorAll('[data-skip]')) delete x.dataset.skip;
    return out.join('\n');
  })(),
}));
const zh0 = await textsOf();
check('中文界面', zh0.lang === 'zh-CN' && JSON.stringify(zh0.heads) === '["置顶","收藏","这个窗口","其他电脑"]' && zh0.sync === '同步已开启' && zh0.setting === '外观' && zh0.empty.includes('把网站拖到这里置顶'), JSON.stringify({ ...zh0, all: 0 }));
await panel.locator('#lang').selectOption('en');
await sleep(800);
const en = await textsOf();
check('切到 English：区块标题、搜索框、底栏、设置都变成英文', en.lang === 'en' && JSON.stringify(en.heads) === '["Pinned","Saved","This window","Other computers"]' && en.ph.startsWith('Search') && en.sync === 'Sync on' && en.setting === 'Appearance' && en.weight === 'Regular' && en.newTab === 'New tab' && en.empty.includes('Drag a site here'), JSON.stringify({ ...en, all: 0 }));
const zhLeft = en.all.split('\n').filter((l) => /[\u4e00-\u9fff]/.test(l) && l.trim() !== '中文');
check('英文界面里没有漏翻的中文（除了语言选项「中文」）', zhLeft.length === 0, JSON.stringify(zhLeft));
await panel.locator('#sync-state').click(); // 点一下别处，收起设置（设置面板高，窗口矮的时候会盖住搜索框）
await sleep(300);
await panel.locator('#tabs .row.tab').first().click({ button: 'right' });
await sleep(300);
const menuEn = await panel.locator('#menu').innerText();
check('右键菜单是英文', /Copy link/.test(menuEn) && /Close tab/.test(menuEn) && !/[\u4e00-\u9fff]/.test(menuEn), menuEn);
await panel.keyboard.press('Escape');
await panel.screenshot({ path: (process.env.OUT || '/tmp/') + 'sidepanel-en.png' });
const bgEn = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'side-pocket:op', op: 'saveTab', args: { url: 'javascript:alert(1)', title: 'x' } }));
check('后台的出错提示也跟着换成英文', bgEn?.ok === false && !/[\u4e00-\u9fff]/.test(bgEn.error), JSON.stringify(bgEn));
await panel.locator('#open-settings').click();
await sleep(400);
await panel.locator('#lang').selectOption('zh');
await sleep(800);
const zh1 = await textsOf();
check('切回中文', zh1.lang === 'zh-CN' && JSON.stringify(zh1.heads) === JSON.stringify(zh0.heads) && zh1.sync === '同步已开启' && zh1.weight === '常规', JSON.stringify({ ...zh1, all: 0 }));

const myKeys = () => sw.evaluate(async (id) => Object.keys(await chrome.storage.sync.get(null)).filter((k) => k === 'dv:' + id || k.startsWith(`dt:${id}:`)), selfId);
check('上传开关默认是开的', (await panel.locator('#share-tabs').isChecked()) && (await myKeys()).length >= 2, JSON.stringify(await myKeys()));
await panel.locator('#share-tabs').uncheck();
await sleep(1200);
check('关掉上传：本机清单从同步存储里删掉，底栏显示「未开启同步」', (await myKeys()).length === 0 && (await panel.locator('#sync-state').textContent()) === '未开启同步', JSON.stringify([await myKeys(), await panel.locator('#sync-state').textContent()]));
await sw.evaluate(async (w) => chrome.tabs.create({ windowId: w, url: 'http://site.test/while-off', active: false }), panelWin);
await sleep(13000);
check('关着的时候开新网页：不上传', (await myKeys()).length === 0, JSON.stringify(await myKeys()));
await panel.locator('#share-tabs').check();
await sleep(1200);
const backTabs = await sw.evaluate(async (id) => (await chrome.storage.sync.get(`dt:${id}:0`))[`dt:${id}:0`], selfId);
check('重新打开：马上整份上传，底栏回到「同步已开启」', (await myKeys()).length >= 2 && backTabs?.some((t) => t[0] === 'http://site.test/while-off') && (await panel.locator('#sync-state').textContent()) === '同步已开启', JSON.stringify([await myKeys(), backTabs]));

console.log('关掉共享时清单删不掉（比如被 Chrome 限流）');
// 让同步存储的删除一直失败，直到下面放行：换掉后台里的 chrome.storage.sync.remove
await sw.evaluate(() => {
  const real = chrome.storage.sync.remove.bind(chrome.storage.sync);
  self.__failed = 0; self.__fail = true;
  chrome.storage.sync.remove = (...a) => (self.__fail ? (self.__failed++, Promise.reject(new Error('MAX_WRITE_OPERATIONS_PER_MINUTE'))) : real(...a));
  self.__restore = () => { chrome.storage.sync.remove = real; };
});
const metaAt = () => sw.evaluate(async (id) => (await chrome.storage.sync.get('dv:' + id))['dv:' + id]?.at ?? null, selfId);
const atBefore = await metaAt();
await panel.locator('#share-tabs').uncheck();
await sleep(1200);
const pend = await sw.evaluate(async () => ({ failed: self.__failed, share: (await chrome.storage.local.get('devices.share'))['devices.share'], last: (await chrome.storage.local.get('devices.last'))['devices.last'] ?? null }));
const pendText = await panel.locator('#status .status-text').textContent();
check('删除失败：界面不说「已删掉」，说的是已停止共享、稍后重试', pend.failed === 1 && pendText === '已停止共享。之前同步出去的清单暂时没删掉，稍后自动重试' && !pendText.includes('已从同步里删掉'), JSON.stringify([pend, pendText]));
check('关闭的选择保持：开关是关的，底栏显示「未开启同步」并说明清单还没删掉', pend.share === false && !pend.last?.off && !(await panel.locator('#share-tabs').isChecked()) && (await panel.locator('#sync-state').textContent()) === '未开启同步' && (await panel.locator('#sync-state').getAttribute('title')).includes('还没删掉'), JSON.stringify([pend, await panel.locator('#sync-state').getAttribute('title')]));
check('清单确实还在同步存储里（没有假装删掉）', (await myKeys()).length >= 2 && (await metaAt()) === atBefore, JSON.stringify(await myKeys()));
await sw.evaluate(async (w) => chrome.tabs.create({ windowId: w, url: 'http://site.test/while-pending', active: false }), panelWin);
await sleep(13000);
const pendTabs = await sw.evaluate(async (id) => (await chrome.storage.sync.get(`dt:${id}:0`))[`dt:${id}:0`], selfId);
const failedNow = await sw.evaluate(() => self.__failed);
check('删除一直失败期间开新网页：不上传，留着的清单没有被更新，共享没有被重新打开', failedNow >= 1 && (await metaAt()) === atBefore && !pendTabs?.some((t) => t[0].includes('while-pending')) && (await sw.evaluate(async () => (await chrome.storage.local.get('devices.share'))['devices.share'])) === false, JSON.stringify([await metaAt(), atBefore, pendTabs]));
// 放行，再重试（平时由一分钟后的闹钟或下一次标签变化触发，这里直接触发同一条路径）
await sw.evaluate(() => { self.__fail = false; });
await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'side-pocket:upload' }));
await sleep(1200);
const done2 = await sw.evaluate(async () => ({ last: (await chrome.storage.local.get('devices.last'))['devices.last'], share: (await chrome.storage.local.get('devices.share'))['devices.share'] }));
check('重试成功：清单删掉，状态更新，这时才提示已删掉；共享仍然是关的', (await myKeys()).length === 0 && done2.last?.off === true && done2.share === false && (await panel.locator('#status .status-text').textContent()) === '已关闭：这台电脑的网页清单已从同步里删掉' && !(await panel.locator('#sync-state').getAttribute('title')).includes('还没删掉'), JSON.stringify([await myKeys(), done2, await panel.locator('#status').textContent()]));
await sw.evaluate(() => self.__restore());
await panel.locator('#share-tabs').check();
await sleep(1200);
check('再打开：恢复上传', (await myKeys()).length >= 2 && (await panel.locator('#sync-state').textContent()) === '同步已开启', JSON.stringify(await myKeys()));
await panel.screenshot({ path: (process.env.OUT || '/tmp/') + 'sidepanel-settings.png' });
const opened = ctx.waitForEvent('page', { timeout: 3000 }).catch(() => null);
await panel.locator('#edit-shortcut').click();
const sp = await opened;
check('「修改快捷键」打开 Chrome 的快捷键设置页', sp?.url() === 'chrome://extensions/shortcuts', sp?.url());
await sp?.close();

console.log('Chrome 侧边栏');
await panel.bringToFront();
await panel.evaluate(async () => {
  const w = await chrome.windows.getCurrent(); // 先拿到窗口 id：点击处理里不能先 await，否则不算用户点击
  const b = document.createElement('button');
  b.id = 'test-open';
  b.textContent = 'open';
  b.style.cssText = 'position:fixed;left:0;top:0;z-index:99';
  b.onclick = () => chrome.sidePanel.open({ windowId: w.id });
  document.body.append(b);
});
await panel.locator('#test-open').click();
await sleep(1000);
const contexts = await sw.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).map((c) => c.documentUrl));
check('侧边栏里加载的是我们的侧栏', contexts.length === 1 && contexts[0].endsWith('/sidepanel.html'), JSON.stringify(contexts));
await sw.evaluate(async () => { const w = await chrome.windows.getLastFocused(); await chrome.sidePanel.close({ windowId: w.id }); });
await sleep(500);

console.log('置顶和收藏（Chrome 书签）');
const bmList = (w = sw) => w.evaluate(async () => {
  const top = await chrome.bookmarks.getChildren('0');
  const other = top.find((b) => b.folderType === 'other') || top.find((b) => b.id === '2');
  const root = (await chrome.bookmarks.getChildren(other.id)).find((b) => b.title === 'Side Pocket' && !b.url);
  if (!root) return null;
  const [t] = await chrome.bookmarks.getSubTree(root.id);
  const out = [];
  const walk = (b, path) => {
    for (const c of b.children || []) {
      if (c.url) out.push(path + c.url);
      else { out.push(path + c.title + '/'); walk(c, path + c.title + '/'); }
    }
  };
  walk(t, '');
  return out;
});
const row = panel.locator('#tabs .row.tab[title="http://site.test/remote1"]');
await row.hover();
await row.locator('[data-act=save]').click();
await sleep(1000);
let list = await bmList();
check('标签上点「收藏」：变成书签，标签照常开着', list.includes('http://site.test/remote1') && (await row.count()) === 1, JSON.stringify(list));
check('收藏上显示「开着」', (await panel.locator('#saved .row.link.open[title="http://site.test/remote1"]').count()) === 1);
const bkmId = await panel.locator('#saved .row.link[title="http://site.test/remote1"]').getAttribute('data-id');
await sendOp('pin', { id: bkmId });
await sleep(800);
list = await bmList();
check('置顶：书签挪进「置顶」文件夹', list.includes('置顶/http://site.test/remote1'), JSON.stringify(list));
const fid = (await sendOp('addFolder', { id: 'tmpfold1', title: '工作' }))?.result;
await sendOp('setColor', { id: fid, color: 'green' });
await sleep(800);
list = await bmList();
const colors = await sw.evaluate(async () => (await chrome.storage.sync.get('ui.folderColors'))['ui.folderColors']);
check('新建文件夹：建在书签里，颜色另外记下', list.includes('工作/') && colors?.['工作'] === 'green', JSON.stringify([list, colors]));
const wellBg = (title) => panel.locator('#saved .folder-well', { has: panel.locator('> .row.folder', { hasText: title }) }).first().evaluate((w) => [w.className, getComputedStyle(w).backgroundColor]);
const [wellCls, wellColor] = await wellBg('工作');
check('有颜色的文件夹：整块铺一层这个颜色的淡底', wellCls.includes('tinted') && !/rgba\(0, 0, 0, 0\)|transparent/.test(wellColor), JSON.stringify([wellCls, wellColor]));
const plain = (await sendOp('addFolder', { id: 'tmpfold2', title: '没颜色', parent: fid }))?.result;
await sleep(800);
const [plainCls, plainColor] = await wellBg('没颜色');
const plainIcon = await panel.locator('#saved .row.folder', { hasText: '没颜色' }).locator('.folder-ico').evaluate((x) => getComputedStyle(x).color);
const greenIcon = await panel.locator('#saved .row.folder', { hasText: '工作' }).locator('.folder-ico').evaluate((x) => getComputedStyle(x).color);
check('里面没设颜色的子文件夹：自己不铺底，图标也不跟着外层变色', !plainCls.includes('tinted') && /rgba\(0, 0, 0, 0\)|transparent/.test(plainColor) && plainIcon !== greenIcon, JSON.stringify([plainCls, plainColor, plainIcon, greenIcon]));
await sendOp('remove', { id: plain });
await sleep(600);
check('置顶格子下面显示标题', (await panel.locator('#pinned .tile .tile-label').first().textContent()).length > 0, await panel.locator('#pinned .tile').first().innerHTML());
const letter = await until(async () => (await panel.locator('#pinned .tile img').first().getAttribute('src')).startsWith('data:image/svg'), 5000);
const chromeIcons = await panel.locator('#tabs .row.tab img.fav').evaluateAll((xs) => xs.map((x) => [x.closest('.row').title, x.getAttribute('src')]).filter(([u]) => !/^https?:/.test(u)));
check('没有图标的网站：用「色块 + 标题第一个字」代替一排地球；Chrome 自己的页面照常', !!letter && chromeIcons.every(([, src]) => src.includes('/_favicon/')), JSON.stringify(chromeIcons));
await panel.locator('#devices-section .sec-head').click();
await sleep(300);
const secOff = await panel.evaluate(async () => [document.querySelector('#devices').offsetParent === null, document.querySelector('#devices-section .sec-head').getAttribute('aria-expanded'), (await chrome.storage.local.get('ui.sectionCollapsed'))['ui.sectionCollapsed']]);
check('点区块标题：折叠这个区块，并且记住', secOff[0] && secOff[1] === 'false' && secOff[2]?.devices === true, JSON.stringify(secOff));
await panel.locator('#devices-section .sec-head').focus();
await panel.keyboard.press('Enter');
await sleep(300);
check('键盘：聚焦区块标题按回车展开', await panel.evaluate(() => document.querySelector('#devices').offsetParent !== null && document.querySelector('#devices-section .sec-head').getAttribute('aria-expanded') === 'true'));

console.log('移到顶部');
await panel.bringToFront();
const topIds = await sw.evaluate(async (w) => { const out = []; for (const u of ['top1', 'top2']) out.push(String((await chrome.tabs.create({ windowId: w, url: 'http://site.test/' + u, active: false })).id)); return out; }, panelWin);
await sleep(1500);
const topRow = (id) => panel.locator(`#tabs .row.tab[data-tab="${id}"]`);
const firstShown = async () => (await shownTabs())[0];
const wasFirst = await firstShown();
check('第一个标签上没有「移到顶部」按钮，别的标签有，而且排在收藏按钮左边', (await topRow(wasFirst).locator('[data-act=top]').count()) === 0 && (await topRow(topIds[1]).locator('.actions [data-act]').evaluateAll((b) => b.map((x) => x.dataset.act).join())) === 'top,save,pin,close');
await topRow(topIds[1]).hover();
await topRow(topIds[1]).locator('[data-act=top]').click();
await sleep(1000);
check('点「移到顶部」：这个标签排到这个窗口的第一个，Chrome 标签栏跟着变', (await firstShown()) === topIds[1] && (await chromeTabs())[0] === topIds[1] && (await shownTabs())[1] === wasFirst && (await same()), JSON.stringify([await shownTabs(), await chromeTabs()]));
await sw.evaluate((id) => chrome.tabs.update(Number(id), { pinned: true }), wasFirst); // Chrome 的固定标签
await sleep(1000);
await topRow(wasFirst).click({ button: 'right' });
check('固定标签也可以从右键菜单明确选择添加到新组', (await panel.locator('#menu button').filter({ hasText: /^添加到新组$/ }).count()) === 1);
await panel.keyboard.press('Escape');
await topRow(topIds[0]).click({ button: 'right' });
await panel.locator('#menu button', { hasText: '移到顶部' }).click();
await sleep(1000);
const afterPin = await shownTabs();
check('有 Chrome 固定标签时：普通标签移到固定标签后面的第一个（右键菜单里也有这一项）', afterPin[0] === wasFirst && afterPin[1] === topIds[0] && afterPin[2] === topIds[1] && (await same()) && (await topRow(topIds[0]).locator('[data-act=top]').count()) === 0, JSON.stringify(afterPin));
await sw.evaluate(async ([pin, ids]) => { await chrome.tabs.update(Number(pin), { pinned: false }); await chrome.tabs.remove(ids.map(Number)); }, [wasFirst, topIds]);
await sleep(1200);
check('收拾完：侧栏和 Chrome 还是一样', await same(), JSON.stringify([await shownTabs(), await chromeTabs()]));

console.log('设置：显示搜索框、侧边栏位置');
if (await panel.locator('#settings-pop').isHidden()) await panel.locator('#open-settings').click();
await sleep(500);
check('搜索框默认显示，开关是勾上的', (await panel.locator('.top-bar').isVisible()) && (await panel.locator('#show-search').isChecked()));
await panel.locator('#search').fill('site');
await sleep(300);
if (await panel.locator('#settings-pop').isHidden()) await panel.locator('#open-settings').click();
await sleep(400);
await panel.locator('#show-search').uncheck();
await sleep(500);
check('取消勾选：搜索框不显示，正在搜的内容清掉，回到正常列表', (await panel.locator('.top-bar').isHidden()) && (await panel.locator('#browse').isVisible()) && (await panel.locator('#results-section').isHidden()) && (await sw.evaluate(async () => (await chrome.storage.local.get('ui.showSearch'))['ui.showSearch'])) === false);
await panel.reload();
await sleep(1200);
check('重新打开侧栏：还是不显示', await panel.locator('.top-bar').isHidden());
await panel.locator('#open-settings').click();
await sleep(500);
check('设置里的开关是没勾的', !(await panel.locator('#show-search').isChecked()));
await panel.locator('#show-search').check();
await sleep(500);
check('重新勾上：搜索框回来', (await panel.locator('.top-bar').isVisible()) && (await sw.evaluate(async () => (await chrome.storage.local.get('ui.showSearch'))['ui.showSearch'])) === undefined);
const sideNow = await panel.locator('#side-now').textContent();
check('侧边栏位置：读得到就写「现在在左 / 右侧」，读不到就不写', sideNow === '' || /^现在在[左右]侧。$/.test(sideNow), sideNow);
const sidePage = ctx.waitForEvent('page', { timeout: 3000 }).catch(() => null);
await panel.locator('#edit-side').click();
const sp2 = await sidePage;
check('「去 Chrome 设置里修改」打开 Chrome 的外观设置页', (sp2?.url() || '').startsWith('chrome://settings/appearance'), sp2?.url());
await sp2?.close();
await panel.bringToFront();
await sleep(400);

console.log('收藏时选文件夹，置顶有提示；新建文件夹在「收藏」标题行右边');
await panel.bringToFront();
const [pick1, pick2] = await sw.evaluate(async (w) => { const out = []; for (const u of ['pick1', 'pick2']) out.push((await chrome.tabs.create({ windowId: w, url: 'http://site.test/' + u, active: false })).id); return out; }, panelWin);
await sleep(1500);
const pickRow = (id) => panel.locator(`#tabs .row.tab[data-tab="${id}"]`);
const clickAct = async (id, act) => { await pickRow(id).hover(); await pickRow(id).locator(`[data-act=${act}]`).click(); await sleep(400); };
const statusText = () => panel.evaluate(() => document.querySelector('#organize-morph:not([hidden]) .organize-text')?.textContent
  || document.querySelector('#status .status-text')?.textContent || '');
await clickAct(pick1, 'save');
const pickItems = await panel.locator('#menu button').allTextContents();
check('点「收藏」：弹出菜单，可以选顶层、已有的文件夹或新建文件夹', (await panel.locator('#menu .menu-label').textContent()) === '收藏到' && JSON.stringify(pickItems) === '["收藏顶层","工作","新建文件夹…"]' && !(await bmList()).some((x) => x.includes('pick1')), JSON.stringify(pickItems));
await panel.locator('#menu button', { hasText: '工作' }).click();
await sleep(1000);
list = await bmList();
check('选一个文件夹：存进去，底部提示存到了哪', list.includes('工作/http://site.test/pick1') && (await statusText()) === '已收藏到「工作」', JSON.stringify([list, await statusText()]));
await clickAct(pick1, 'save');
check('已经收藏过的网址：菜单里标出它现在在哪', (await panel.locator('#menu button.current').textContent()) === '工作现在在这', await panel.locator('#menu').innerText());
await panel.locator('#menu button', { hasText: '收藏顶层' }).click();
await sleep(1000);
list = await bmList();
check('选了别处：挪过去不重复建，提示从哪移到了哪', list.includes('http://site.test/pick1') && !list.includes('工作/http://site.test/pick1') && (await statusText()) === '已从「工作」移到「收藏」', JSON.stringify([list, await statusText()]));
await clickAct(pick2, 'pin');
await sleep(800);
list = await bmList();
check('点「置顶」：置顶成功并提示', list.includes('置顶/http://site.test/pick2') && /^已置顶「.+」$/.test(await statusText()), JSON.stringify([list, await statusText()]));
await clickAct(pick2, 'pin');
await sleep(500);
check('已经置顶的再点置顶：提示已经在置顶里了，不重复建', (await statusText()) === '已经在置顶里了' && (await bmList()).filter((x) => x.includes('pick2')).length === 1, await statusText());
await pickRow(pick2).click({ button: 'right' });
await panel.locator('#menu button', { hasText: /^收藏$/ }).click();
await sleep(300);
check('右键菜单里点「收藏」：同样让选文件夹', (await panel.locator('#menu').isVisible()) && (await panel.locator('#menu button.pick').count()) === 3 && (await panel.locator('#menu .menu-label').textContent()) === '收藏到', await panel.locator('#menu').innerText());
await panel.locator('#menu button', { hasText: '新建文件夹…' }).click();
await sleep(2000);
list = await bmList();
check('选「新建文件夹…」：建一个文件夹把它放进去，并进入重命名', list.includes('新文件夹/http://site.test/pick2') && !list.includes('置顶/http://site.test/pick2') && (await panel.locator('#saved input.rename').count()) === 1, JSON.stringify(list));
await panel.keyboard.press('Escape');
await sleep(400);
check('「新建文件夹」不再占列表底部一行，改成「收藏」标题行右边的图标', (await panel.locator('#saved-section .sec-head #new-folder').count()) === 1 && (await panel.locator('#saved-section .ghost-row').count()) === 0 && (await panel.locator('#new-folder').getAttribute('title')) === '新建文件夹');
await panel.locator('#new-folder').click();
await sleep(1200);
const headBox = panel.locator('#saved input.rename');
check('点这个图标：新建文件夹并进入重命名，收藏区不会被折叠', (await headBox.count()) === 1 && (await panel.locator('#saved-section.sec-collapsed').count()) === 0);
await panel.keyboard.type('临时夹');
await panel.keyboard.press('Enter');
await sleep(1000);
check('输入名字回车：文件夹建好', (await bmList()).includes('临时夹/'), JSON.stringify(await bmList()));
// 收拾干净：后面的测试按原来的书签数量断言
await sw.evaluate(async (ids) => {
  for (const u of ['http://site.test/pick1', 'http://site.test/pick2']) for (const b of await chrome.bookmarks.search({ url: u })) await chrome.bookmarks.remove(b.id);
  for (const t of ['新文件夹', '临时夹']) for (const b of await chrome.bookmarks.search({ title: t })) if (!b.url) await chrome.bookmarks.removeTree(b.id);
  await chrome.tabs.remove(ids);
  await chrome.storage.local.remove('ui.lastFolder');
}, [pick1, pick2]);
await sleep(1200);
await panel.evaluate(() => (document.querySelector('#status').hidden = true));

console.log('一键整理标签页');
{
  await sw.evaluate(() => chrome.storage.local.remove('ai.config')); // 上一轮中途失败时可能残留
  // 前面的测试在这个窗口留了好几个 site.test 页面。本地层会把同网站的聚成组，这里把它们挪到各自不同的域名，让后面的断言只看模型路径。
  await ctx.route(/^http:\/\/pre-\d+\.test\//, page);
  await sw.evaluate(async (windowId) => {
    const tabs = (await chrome.tabs.query({ windowId })).filter((t) => /^http:\/\/site\.test\//.test(t.url || '') && !t.pinned);
    await Promise.all(tabs.map((t, i) => chrome.tabs.update(t.id, { url: `http://pre-${i}.test/` })));
  }, panelWin);
  await sleep(800);
  const aiFold = panel.locator('#ai-fold');
  const aiKey = panel.locator('#ai-key');
  const savedFold = () => panel.evaluate(async () => (await chrome.storage.local.get('ui.aiFold'))['ui.aiFold']);
  await panel.locator('#open-settings').click();
  check('AI 配置默认展开，魔棒仍叫「整理标签页」', await aiKey.isVisible() && await aiFold.getAttribute('aria-expanded') === 'true' && await panel.locator('#organize').getAttribute('title') === '整理标签页');
  await aiFold.click();
  check('点 AI 配置标题：只折叠这一节，设置仍打开，状态保存到本机', !!(await until(async () => await aiKey.isHidden() && await savedFold() === true, 3000)) && await aiFold.getAttribute('aria-expanded') === 'false' && await panel.locator('#device-name').isVisible());
  await aiFold.click();
  check('再点 AI 配置标题：重新展开', await aiKey.isVisible() && await aiFold.getAttribute('aria-expanded') === 'true');
  await aiFold.click();
  await until(() => savedFold(), 3000);
  await panel.reload();
  await panel.locator('html:not(.booting)').waitFor({ state: 'attached' });
  await panel.locator('#open-settings').click();
  check('重新打开侧栏：AI 配置仍是折叠的', await aiKey.isHidden() && await aiFold.getAttribute('aria-expanded') === 'false');
  await panel.locator('#sync-state').click();
  const localTabs = await sw.evaluate(async (windowId) => {
    const add = async (url) => (await chrome.tabs.create({ windowId, url, active: false })).id;
    return { a: await add('http://other.test/local-a'), b: await add('http://other.test/local-b'), c: await add('http://other.test/local-c'), d: await add('http://other.test/local-d'), e: await add('http://other.test/local-e'), solo: await add('http://solo.test/one') };
  }, panelWin);
  await ctx.route('http://solo.test/**', page);
  const groupsBefore = await sw.evaluate(async (windowId) => (await chrome.tabGroups.query({ windowId })).map((g) => g.id), panelWin);
  await until(() => sw.evaluate(async (ids) => (await Promise.all(ids.map((id) => chrome.tabs.get(id)))).every((t) => t.status === 'complete' && /^http/.test(t.url)), Object.values(localTabs)), 8000);
  await sleep(500);
  await panel.locator('#organize').click();
  const localDone = await until(async () => /^(补进 \d+ 个|新建 \d+ 组)/.test(await statusText()), 8000);
  const localLayout = await sw.evaluate(async (windowId) => {
    const groups = Object.fromEntries((await chrome.tabGroups.query({ windowId })).map((g) => [g.id, g.title]));
    return Object.fromEntries((await chrome.tabs.query({ windowId })).map((t) => [t.id, groups[t.groupId] ?? null]));
  }, panelWin);
  check('没填 Key：不联网，按网站分组并用网站名，孤立的留在组外', !!localDone && localLayout[localTabs.a] === 'Other' && localLayout[localTabs.b] === 'Other' && localLayout[localTabs.c] === 'Other' && localLayout[localTabs.e] === 'Other' && localLayout[localTabs.solo] === null, JSON.stringify([await statusText(), localLayout]));
  check('新分出来的组是折叠的', await sw.evaluate(async (id) => (await chrome.tabGroups.get((await chrome.tabs.get(id)).groupId)).collapsed, localTabs.a));
  check('没填 Key 时底部提示填 Key 能归类零散标签', !!(await until(async () => (await panel.locator('#status .status-text').textContent()) === '没填 API Key，只按网站分了组。填 Key 后能把零散的标签也归类', 3000)));
  await panel.locator('#status button', { hasText: '去设置' }).click();
  check('去设置：显示 AI 配置，自动展开并聚焦 API Key，没有多余的开关', (await aiFold.locator('[data-i18n="aiSettings"]').textContent()) === 'AI 配置' && await aiFold.getAttribute('aria-expanded') === 'true' && (await aiKey.evaluate((e) => e === document.activeElement && e.type === 'password')) && (await panel.locator('#ai-body input[type=checkbox]').count()) === 0);
  await panel.locator('#sync-state').click();
  await panel.locator('#organize').click({ button: 'right' });
  await panel.locator('#menu:not([hidden]) button').first().waitFor(); // 菜单要先问后台能不能撤销，再显示
  check('右键菜单：没填 Key 时有「撤销上次整理」，没有「按网站整理」', JSON.stringify(await panel.locator('#menu button').allTextContents()) === '["整理（保留现有组）","重新整理全部","撤销上次整理"]', JSON.stringify(await panel.locator('#menu button').allTextContents()));
  await sw.evaluate((id) => chrome.tabs.ungroup(id), localTabs.a); // 手动动过标签
  await sleep(300);
  await panel.locator('#menu button').filter({ hasText: /^撤销上次整理$/ }).click();
  check('整理后手动移过标签：撤销失效并说明', !!(await until(async () => (await panel.locator('#status .status-text').textContent()) === '整理后标签被动过，不能撤销了', 4000)));
  await panel.locator('#organize').click({ button: 'right' });
  await panel.locator('#menu:not([hidden]) button').first().waitFor(); // 菜单要先问后台能不能撤销，再显示
  check('失效后菜单里不再有撤销', JSON.stringify(await panel.locator('#menu button').allTextContents()) === '["整理（保留现有组）","重新整理全部"]', JSON.stringify(await panel.locator('#menu button').allTextContents()));
  await panel.keyboard.press('Escape');
  // 再整理一次，这次不点撤销，直接手动挪标签，看菜单会不会说明原因
  await sw.evaluate(async ([ids, windowId]) => { const fresh = (await chrome.tabs.query({ windowId })).filter((t) => ids.includes(t.id) && t.groupId !== -1).map((t) => t.id); if (fresh.length) await chrome.tabs.ungroup(fresh); }, [Object.values(localTabs), panelWin]);
  await sleep(300);
  await panel.locator('#organize').click();
  await until(async () => /^(补进 \d+ 个|新建 \d+ 组)/.test(await statusText()), 8000);
  await sw.evaluate(async (id) => { const t = await chrome.tabs.get(id); await chrome.tabs.move(id, { index: t.index === 0 ? 1 : 0 }); }, localTabs.solo); // 只重排，不改组
  await sleep(300);
  await panel.locator('#organize').click({ button: 'right' });
  await panel.locator('#menu:not([hidden]) button').first().waitFor(); // 菜单要先问后台能不能撤销，再显示
  check('整理后手动重排：菜单里显示上次整理已不能撤销及原因', JSON.stringify(await panel.locator('#menu button').allTextContents()) === '["整理（保留现有组）","重新整理全部","上次整理已不能撤销（标签被动过）"]', JSON.stringify(await panel.locator('#menu button').allTextContents()));
  await panel.keyboard.press('Escape');
  await sw.evaluate(async ([ids, keep, windowId]) => {
    await chrome.tabs.remove(ids);
    const fresh = (await chrome.tabs.query({ windowId })).filter((t) => t.groupId !== -1 && !keep.includes(t.groupId)).map((t) => t.id);
    if (fresh.length) await chrome.tabs.ungroup(fresh);
  }, [Object.values(localTabs), groupsBefore, panelWin]);
  await ctx.unroute('http://solo.test/**');
  await panel.evaluate(() => { document.querySelector('#organize-morph').hidden = true; document.querySelector('#status').hidden = true; });
  await sleep(400);
  await panel.locator('#open-settings').click();
  await aiKey.waitFor({ state: 'visible' });

  // 无头 Chromium 的原生授权弹窗无法用 Playwright 点击。只替换授权结果，后台 fetch 仍走真实网络栈再由 ctx.route 拦截。
  await panel.evaluate(() => {
    const real = chrome.permissions.request;
    window.aiPerms = [];
    chrome.permissions.request = async ({ origins }) => {
      window.aiPerms.push({ origins, gesture: navigator.userActivation.isActive });
      return window.aiGrant === true;
    };
    window.restoreAiPermissions = () => { chrome.permissions.request = real; };
  });
  const api = 'https://api.example.test/v1/chat/completions';
  const originPattern = 'https://api.example.test/*';
  await sw.evaluate((origin) => {
    const real = chrome.permissions.contains.bind(chrome.permissions);
    chrome.permissions.contains = (p) => p.origins?.length === 1 && p.origins[0] === origin ? Promise.resolve(true) : real(p);
    self.restoreAiPermissions = () => { chrome.permissions.contains = real; };
  }, originPattern);
  const addTabs = await sw.evaluate(async (windowId) => {
    const add = async (url, pinned = false) => (await chrome.tabs.create({ windowId, url, active: false, pinned })).id;
    const pinned = await add('http://org-pinned.test/', true);
    const a = await add('http://org-a.test/?private=yes#part');
    const ignored = await add('chrome://version/');
    const b = await add('http://org-b.test/');
    const c = await add('http://org-c.test/');
    const d = await add('http://org-d.test/');
    const dup = await add('http://org-a.test/?private=yes#duplicate');
    const e = await add('http://org-e.test/');
    const f = await add('http://org-f.test/');
    const lockA = await add('http://org-lock-a.test/');
    const lockB = await add('http://org-lock-b.test/');
    const group = async (tabIds, title, color, collapsed) => {
      const groupId = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
      await chrome.tabGroups.update(groupId, { title, color, collapsed });
      return groupId;
    };
    await group([a, c], '旧组', 'purple', true);
    const mixed = await group([ignored, b, dup], '保留组', 'cyan', false);
    await chrome.tabs.move(dup, { index: (await chrome.tabs.get(b)).index }); // 放在原组中间，验证撤销会排回去。
    const locked = await group([lockA, lockB], '锁住的组', 'orange', true);
    return { pinned, a, b, c, d, dup, e, f, ignored, mixed, lockA, lockB, locked };
  }, panelWin);
  const nativeLayout = () => sw.evaluate(async (windowId) => {
    const groups = new Map((await chrome.tabGroups.query({ windowId })).map(({ id, title, color, collapsed }) => [id, { title, color, collapsed }]));
    return (await chrome.tabs.query({ windowId })).sort((a, b) => a.index - b.index).map(({ id, groupId }) => ({ id, group: groups.get(groupId) || null }));
  }, panelWin);
  const duplicateUrl = 'http://org-a.test/?private=yes#duplicate';
  const findTabByUrl = (url) => sw.evaluate(async ([windowId, url]) => (await chrome.tabs.query({ windowId }))
    .find((t) => (t.pendingUrl || t.url) === url), [panelWin, url]);
  const findDuplicate = () => findTabByUrl(duplicateUrl);
  const beforeClose = await nativeLayout();
  const beforeOrganize = beforeClose.filter((t) => t.id !== addTabs.dup);
  const requests = [];
  let modelGroups = [
    { title: '阅读', color: 'blue', tabIds: [addTabs.e, addTabs.f] },
    { title: '工作', color: 'blue', tabIds: [addTabs.a, addTabs.b, addTabs.pinned, addTabs.ignored, addTabs.lockA, addTabs.lockB] },
  ];
  let release;
  let allowAnswer = new Promise((r) => { release = r; });
  let rejectPing = false;
  let rejectOrganize = false;
  let releasePing;
  const allowPing = new Promise((r) => { releasePing = r; });
  await ctx.route(api, async (r) => {
    const req = r.request();
    const body = req.postDataJSON();
    requests.push({ body, auth: (await req.allHeaders()).authorization, worker: !!req.serviceWorker() });
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (body.max_tokens === 5 && rejectPing) {
      await r.fulfill({ status: 429, headers, body: 'x'.repeat(90) });
      return;
    }
    if (body.max_tokens !== 5 && rejectOrganize) {
      await r.fulfill({ status: 500, headers, body: '模拟模型错误' });
      return;
    }
    await (body.max_tokens === 5 ? allowPing : allowAnswer);
    const content = body.max_tokens === 5 ? '12345678901234567890后面的字不显示' : JSON.stringify({ groups: modelGroups });
    await r.fulfill({ headers, json: { choices: [{ message: { content } }] } }).catch(() => {}); // 请求被取消后再回答会失败，不用管
  });
  await panel.locator('#ai-url').fill('api.example.test/v1/');
  await panel.locator('#ai-url').press('Enter');
  check('保存地址时，在用户手势里只申请接口域名，拒绝后有提示', !!(await until(async () => (await statusText()) === '没有授权访问 https://api.example.test，整理用不了', 2500)) && JSON.stringify(await panel.evaluate(() => window.aiPerms)) === JSON.stringify([{ origins: [originPattern], gesture: true }]) && requests.length === 0);
  await panel.locator('#ai-key').fill('test-key');
  await panel.locator('#ai-key').press('Enter');
  await panel.locator('#ai-model').fill('test-model');
  await panel.locator('#ai-model').press('Enter');
  const savedAi = await sw.evaluate(async () => (await chrome.storage.local.get('ai.config'))['ai.config']);
  check('设置在本机以规范化地址保存', savedAi?.base === 'https://api.example.test/v1' && savedAi.key === 'test-key' && savedAi.model === 'test-model' && Object.keys(savedAi).length === 3, JSON.stringify(savedAi));

  await panel.evaluate(() => { window.aiGrant = true; });
  const test = panel.locator('#ai-test');
  const morph = panel.locator('#organize-morph');
  const undo = morph.getByRole('button', { name: '撤销' });
  await panel.locator('#ai-url').fill('http://api.example.test/v1');
  await test.click();
  check('拒绝远程 HTTP，测试连接不会改用上一次保存的地址', (await statusText()).includes('接口需要用 HTTPS') && requests.length === 0);
  await panel.locator('#ai-url').fill('https://api.example.test/v1');
  await panel.locator('#ai-url').press('Enter');
  await test.click();
  try {
    check('测试中：按钮禁用且文字跟随语言', await test.isDisabled() && (await test.textContent()) === '测试中…');
    await panel.locator('#lang').selectOption('en');
    check('测试还没结束时切到英文：按钮还是测试中', !!(await until(async () => (await test.textContent()) === 'Testing…', 1500)) && await test.isDisabled());
  } finally {
    releasePing();
  }
  check('测试连接只发 ping，提示截到 20 个字', !!(await until(async () => (await statusText()) === '12345678901234567890', 5000)) && requests[0]?.worker && requests[0].auth === 'Bearer test-key' && JSON.stringify(requests[0].body) === JSON.stringify({ model: 'test-model', messages: [{ role: 'user', content: 'ping' }], max_tokens: 5 }));
  check('成功药丸不带撤销，按钮变成绿色对勾', await morph.isVisible() && await morph.locator('button').isHidden() && await test.evaluate((b) => !b.disabled && b.textContent === '✓ Connected' && b.classList.contains('test-ok')));
  await panel.locator('#lang').selectOption('zh');
  check('成功时切回中文：先翻译成功状态，两秒后恢复中文默认文案', !!(await until(async () => (await test.textContent()) === '✓ 连接正常', 1500)) && !!(await until(async () => (await test.textContent()) === '测试连接', 3000)) && !(await test.evaluate((b) => b.classList.contains('test-ok'))));
  rejectPing = true;
  await test.click();
  check('测试失败：红色药丸保留 HTTP 状态和正文前 80 字，按钮立即恢复', !!(await until(async () => (await statusText()) === '连接失败：HTTP 429：' + 'x'.repeat(80), 5000)) && await morph.locator('button').isHidden() && await morph.evaluate((m) => getComputedStyle(m).getPropertyValue('--mix') === getComputedStyle(m).getPropertyValue('--danger')) && await test.evaluate((b) => !b.disabled && b.textContent === '测试连接'));
  check('药丸在设置之上，右键菜单在药丸之上', await morph.evaluate((m) => {
    const z = (e) => Number(getComputedStyle(e).zIndex);
    return z(document.querySelector('#settings-pop')) < z(m.parentElement) && z(m.parentElement) < z(document.querySelector('#menu'));
  }));

  await panel.locator('#sync-state').click();
  const lockedHead = panel.locator(`#tabs .row.group-head[data-group="${addTabs.locked}"]`);
  await lockedHead.click({ button: 'right' });
  await panel.locator('#menu button').filter({ hasText: /^锁定组$/ }).click();
  const sessionLocks = () => sw.evaluate(async (windowId) => (await chrome.storage.session.get('groups.locked'))['groups.locked']?.[windowId], panelWin);
  check('锁定组：组头显示锁，状态记在当前会话', !!(await until(async () => (await lockedHead.locator('.group-lock').count()) === 1)) && (await lockedHead.getAttribute('title')).endsWith('（已锁定）') && JSON.stringify(await sessionLocks()) === JSON.stringify([addTabs.locked]));
  const rebuild = async () => {
    await panel.locator('#organize').click({ button: 'right' });
  await panel.locator('#menu:not([hidden]) button').first().waitFor(); // 菜单要先问后台能不能撤销，再显示
    await panel.locator('#menu button').filter({ hasText: /^重新整理全部$/ }).click();
  };
  await panel.locator('#organize').click({ button: 'right' });
  await panel.locator('#menu:not([hidden]) button').first().waitFor(); // 菜单要先问后台能不能撤销，再显示
  check('魔棒右键菜单提供增量整理、重新整理全部和按网站整理', JSON.stringify(await panel.locator('#menu button').allTextContents()) === '["整理（保留现有组）","重新整理全部","按网站整理（不用 AI）"]', JSON.stringify(await panel.locator('#menu button').allTextContents()));
  await panel.keyboard.press('Escape');
  await rebuild();
  const actions = panel.locator('#status .status-act');
  const canvas = panel.locator('canvas#organize-fx');
  check('发现重复标签：给出两个动作，选择前没有发请求', (await panel.locator('#status .status-text').textContent()) === '有 1 个标签是重复打开的，关掉它们再整理？' && JSON.stringify(await actions.allTextContents()) === '["关掉再整理","直接整理"]' && requests.length === 2);
  await panel.evaluate(() => {
    const raf = window.requestAnimationFrame;
    window.organizeFrames = 0;
    window.requestAnimationFrame = (callback) => raf((now) => { window.organizeFrames++; callback(now); });
    window.restoreRaf = () => { window.requestAnimationFrame = raf; };
  });
  await actions.filter({ hasText: '关掉再整理' }).click();
  try {
    check('整理等待时列表不可点，圆圈和点阵画布可见', !!(await until(async () => await panel.locator('#organize').isDisabled()
      && await panel.locator('#tabs[inert]').count() === 1 && await morph.isVisible() && await canvas.isVisible(), 5000)));
    const pendingTab = await sw.evaluate(async (windowId) => (await chrome.tabs.create({ windowId, active: false })).id, panelWin);
    await sleep(300);
    check('整理期间收到 Chrome 标签事件，窗口列表保持原样', !(await shownTabs()).includes(String(pendingTab)));
    await sw.evaluate((id) => chrome.tabs.remove(id), pendingTab);
  } finally {
    release();
  }
  const done = await until(async () => /新建 2 组/.test(await statusText()) && await undo.isVisible(), 8000);
  check('整理完成后药丸可见，并有撤销按钮', !!done && await morph.isVisible());
  const sent = requests[2]?.body.messages[1] && JSON.parse(requests[2].body.messages[1].content);
  check('模型只收到散标签的 id、标题、裁过的网址和网站，不带收藏文件夹名', !!sent && !('folders' in sent) && sent.tabs.find((t) => t.id === addTabs.a)?.url === 'http://org-a.test/' && sent.tabs.find((t) => t.id === addTabs.a)?.site === 'org-a.test' && sent.tabs.every((t) => ![addTabs.pinned, addTabs.ignored, addTabs.dup].includes(t.id) && !t.url.startsWith('chrome')), JSON.stringify(sent));
  const afterOrganize = await nativeLayout();
  const resultTabs = afterOrganize.filter((t) => t.group?.title === '工作');
  check('整理写进 Chrome 原生组并采用收藏颜色，原组的 Chrome 页面留在原组', !!done && resultTabs.length === 2 && resultTabs.every((t) => [addTabs.a, addTabs.b].includes(t.id) && t.group.color === 'green') && afterOrganize.find((t) => t.id === addTabs.ignored).group?.title === '保留组' && (await chromeTabs()).every((id) => Number(id) !== addTabs.dup), JSON.stringify([await statusText(), afterOrganize]));
  const lockedProps = () => sw.evaluate((id) => chrome.tabGroups.get(id), addTabs.locked);
  const lock = await lockedProps();
  check('重新整理全部：模型没收到锁定组的标签，Chrome 里的锁定组原样保留', !!sent && !sent.existingGroups && sent.tabs.every((t) => ![addTabs.lockA, addTabs.lockB].includes(t.id)) && lock.title === '锁住的组' && lock.color === 'orange' && lock.collapsed && JSON.stringify(afterOrganize.filter((t) => t.group?.title === lock.title).map((t) => t.id)) === JSON.stringify([addTabs.lockA, addTabs.lockB]));
  const leftOrder = beforeOrganize.filter((t) => !t.group && ![addTabs.pinned, addTabs.e, addTabs.f].includes(t.id)).map((t) => t.id);
  check('整理顺序：固定标签、新组按模型顺序、旧组保持相对顺序、散落标签最后', JSON.stringify(afterOrganize.slice(0, 8).map((t) => t.id)) === JSON.stringify([addTabs.pinned, addTabs.e, addTabs.f, addTabs.a, addTabs.b, addTabs.ignored, addTabs.lockA, addTabs.lockB]) && JSON.stringify(afterOrganize.slice(8).map((t) => t.id)) === JSON.stringify([addTabs.c, ...leftOrder].sort((a, b) => beforeOrganize.findIndex((t) => t.id === a) - beforeOrganize.findIndex((t) => t.id === b))), JSON.stringify(afterOrganize));
  const settled = await until(async () => await canvas.isHidden() && await same() && await panel.locator('#tabs').evaluate((list) =>
    !list.classList.contains('reflowing') && ![...list.querySelectorAll('.row.tab, .group-well, .group-head')].some((el) =>
      el.style.transform || el.style.opacity || el.style.getPropertyValue('--wa'))), 3000);
  check('重排后和 Chrome 同顺序，画布隐藏，临时样式已清理', !!settled);
  const frameCount = () => panel.evaluate(() => window.organizeFrames);
  const idleFrames = await until(async () => {
    const n = await frameCount();
    await sleep(150);
    return (await frameCount()) === n;
  }, 2500);
  check('药丸停留时，静止后不再请求动画帧', !!idleFrames && await morph.isVisible());
  await panel.evaluate(() => window.restoreRaf());
  await sw.evaluate((id) => chrome.tabs.remove(id), addTabs.d);
  if (done) await undo.click();
  check('点击撤销立即收掉整理药丸', await morph.isHidden());
  const restored = await until(async () => (await statusText()) === '已恢复，重新打开了 1 个标签' && await findDuplicate(), 5000);
  const expected = beforeClose.filter((t) => t.id !== addTabs.d)
    .map((t) => t.id === addTabs.dup ? { ...t, id: restored?.id } : t);
  check('撤销恢复组名、颜色、折叠和原顺序，跳过后来手动关闭的标签', !!restored && JSON.stringify(await nativeLayout()) === JSON.stringify(expected), JSON.stringify([await statusText(), expected, await nativeLayout()]));
  check('关掉再整理后撤销：按完整网址重开，回到原组中间，且不抢焦点', !!restored && restored.id !== addTabs.dup && restored.groupId === addTabs.mixed && !restored.active, JSON.stringify(restored));
  if (restored) await sw.evaluate((id) => chrome.tabs.remove(id), restored.id);
  const withoutDuplicate = expected.filter((t) => t.id !== restored?.id && t.id !== addTabs.dup);

  // 模拟创建了新组、但还没改完组名时遇到 Chrome 错误。
  await sw.evaluate(() => {
    const real = chrome.tabGroups.update.bind(chrome.tabGroups);
    chrome.tabGroups.update = (id, changes) => changes.title === '工作' ? Promise.reject(new Error('模拟写组失败')) : real(id, changes);
    self.restoreGroupUpdate = () => { chrome.tabGroups.update = real; };
  });
  await rebuild();
  const rollback = await until(async () => (await statusText()) === '整理失败：模拟写组失败', 8000);
  check('新组写到一半失败：回滚后才提示出错', !!rollback && JSON.stringify(await nativeLayout()) === JSON.stringify(withoutDuplicate), JSON.stringify([await statusText(), await nativeLayout()]));
  const workGroup = await sw.evaluate(async (old) => {
    self.restoreGroupUpdate();
    const { groupId } = await chrome.tabs.get(old);
    await chrome.tabGroups.update(groupId, { title: '工作' });
    return groupId;
  }, addTabs.a);
  const beforeMerge = await nativeLayout();
  modelGroups = [{ title: ' 工作 ', color: 'green', tabIds: [addTabs.a, addTabs.b, addTabs.e] }];
  await panel.locator(`#tabs > .row.tab[data-tab="${addTabs.e}"]`).waitFor();
  await panel.emulateMedia({ reducedMotion: 'reduce' });
  allowAnswer = new Promise((r) => { release = r; });
  await panel.locator('#organize').click();
  try {
    check('减少动态效果时，整理等待期间画布始终隐藏', !!(await until(async () => requests.length === 5 && await morph.isVisible()
      && await panel.locator('#tabs[inert]').count() === 1, 5000)) && await canvas.isHidden());
  } finally {
    release();
  }
  const merged = await until(async () => (await statusText()).startsWith('补进 1 个'), 8000);
  const mergeSent = requests[4]?.body.messages[1] && JSON.parse(requests[4].body.messages[1].content);
  const members = await sw.evaluate(async ([inWork, other]) => {
    const { title, color, collapsed } = await chrome.tabGroups.get(inWork);
    return { title, color, collapsed, ids: (await chrome.tabs.query({ groupId: inWork })).map((t) => t.id), other: (await chrome.tabs.get(other)).groupId };
  }, [workGroup, addTabs.b]);
  check('魔棒左键增量整理：只把新标签补进「工作」的原组，保留组名、颜色、折叠和旧成员', !!merged && members.title === '工作' && members.color === 'purple' && members.collapsed && members.ids.includes(addTabs.e) && members.ids.includes(addTabs.a) && members.ids.includes(addTabs.c) && members.other === addTabs.mixed, JSON.stringify([await statusText(), members, mergeSent]));
  check('增量请求带已有组和成员，省略锁定组和它的标签', mergeSent?.existingGroups.some((g) => g.id === workGroup && g.title === '工作' && g.color === 'purple' && g.tabIds.includes(addTabs.a)) && mergeSent.existingGroups.every((g) => g.id !== addTabs.locked) && mergeSent.tabs.every((t) => ![addTabs.lockA, addTabs.lockB].includes(t.id)), JSON.stringify(mergeSent));
  if (merged) await undo.click();
  await panel.emulateMedia({ reducedMotion: null });
  const mergeRestored = await until(async () => (await statusText()) === '已恢复'
    && JSON.stringify(await nativeLayout()) === JSON.stringify(beforeMerge), 5000);
  check('撤销增量整理：新成员回到组外原位，已有组 ID 保持', !!mergeRestored && await sw.evaluate(async (id) => (await chrome.tabs.get(id)).groupId, addTabs.a) === workGroup, JSON.stringify(await nativeLayout()));
  // 模型迟迟不回：15 秒后提示是模型慢，可以取消；取消后标签不动。
  allowAnswer = new Promise((r) => { release = r; });
  const beforeCancel = await nativeLayout();
  await panel.locator('#organize').click();
  const slowText = '模型还没有回应。整理快慢取决于你选的模型，可以继续等，也可以取消';
  const slow = await until(async () => (await panel.locator('#status .status-text').textContent().catch(() => '')) === slowText && await panel.locator('#status').isVisible(), 22000);
  check('等了 15 秒模型还没回：提示快慢取决于模型，并给取消按钮', !!slow && JSON.stringify(await panel.locator('#status .status-act').allTextContents()) === '["取消"]' && await panel.locator('#organize').isDisabled());
  await panel.locator('#status .status-act').click();
  const cancelledOk = await until(async () => (await statusText()) === '已取消整理，标签没有动' && !(await panel.locator('#organize').isDisabled()), 5000);
  check('点取消：立刻停下，标签和组都没动，提示条收起', !!cancelledOk && JSON.stringify(await nativeLayout()) === JSON.stringify(beforeCancel) && await panel.locator('#status').evaluate((x) => x.hidden), JSON.stringify([await statusText(), await nativeLayout()])); // 提示条收起有淡出动画，看 hidden 标记
  release();
  await sleep(300);
  const failedDuplicateId = await sw.evaluate(async ([windowId, url, groupId, before]) => {
    const { id } = await chrome.tabs.create({ windowId, url, active: false });
    await chrome.tabs.group({ tabIds: id, groupId });
    await chrome.tabs.move(id, { index: (await chrome.tabs.get(before)).index });
    return id;
  }, [panelWin, duplicateUrl, addTabs.mixed, addTabs.b]);
  const soloUrl = 'http://org-f.test/#solo-duplicate';
  const soloId = await sw.evaluate(async ([windowId, url]) => {
    const { id } = await chrome.tabs.create({ windowId, url, active: false });
    await chrome.tabs.group({ tabIds: id, createProperties: { windowId } });
    return id;
  }, [panelWin, soloUrl]);
  const beforeFailedOrganize = await nativeLayout();
  await until(async () => await same() && (await findDuplicate())?.url === duplicateUrl && (await findTabByUrl(soloUrl))?.url === soloUrl, 5000);
  rejectOrganize = true;
  await rebuild();
  await actions.filter({ hasText: '关掉再整理' }).click();
  const failedOrganize = await until(async () => (await statusText()) === '整理失败：HTTP 500：模拟模型错误' && await undo.isVisible(), 5000);
  check('模型报 500：重复标签确实关了，失败药丸仍能撤销', !!failedOrganize && !(await findDuplicate()) && !(await findTabByUrl(soloUrl)));
  if (failedOrganize) await undo.click();
  const restoredOnError = await until(async () => (await statusText()) === '已恢复，重新打开了 2 个标签' && await findDuplicate(), 5000);
  const restoredSolo = await findTabByUrl(soloUrl);
  const expectedOnError = beforeFailedOrganize.map((t) => t.id === failedDuplicateId ? { ...t, id: restoredOnError?.id }
    : t.id === soloId ? { id: restoredSolo?.id, group: null } : t);
  check('撤销失败的整理：重开原网址，其他标签和组都不动', !!restoredOnError && restoredOnError.id !== failedDuplicateId
    && restoredOnError.groupId === addTabs.mixed && JSON.stringify(await nativeLayout()) === JSON.stringify(expectedOnError), JSON.stringify([await statusText(), expectedOnError, await nativeLayout()]));
  check('被关标签的原组已经消失：重开后留在组外', !!restoredSolo && restoredSolo.id !== soloId && restoredSolo.groupId === -1);
  for (const t of [await findDuplicate(), restoredSolo]) if (t) await sw.evaluate((id) => chrome.tabs.remove(id), t.id);
  await ctx.unroute(api);
  await panel.evaluate(() => { window.restoreAiPermissions(); document.querySelector('#status').hidden = true; });
  await sw.evaluate(async (ids) => {
    self.restoreAiPermissions();
    await chrome.tabs.remove(ids);
    await chrome.storage.local.remove('ai.config');
  }, [addTabs.pinned, addTabs.a, addTabs.b, addTabs.c, addTabs.e, addTabs.f, addTabs.ignored, addTabs.lockA, addTabs.lockB]);
  check('Chrome 删除组后清除会话锁定记录', !!(await until(async () => !(await sessionLocks()))));
  await sleep(400);
}

console.log('置顶可以重命名');
await panel.bringToFront();
const firstTile = panel.locator('#pinned .tile').first();
const firstUrl = await firstTile.evaluate((x) => x.title.split('\n')[0]) && await panel.evaluate(async () => { const id = document.querySelector('#pinned .tile').dataset.id.slice(3); return (await chrome.bookmarks.get(id))[0].url; });
await firstTile.click({ button: 'right' });
await panel.locator('#menu button', { hasText: '重命名' }).click();
await sleep(400);
const renameBox = panel.locator('#pinned .tile input.rename');
check('右键置顶点「重命名」：格子里出现输入框，已选中原来的名字', (await renameBox.count()) === 1 && (await renameBox.evaluate((x) => document.activeElement === x && x.selectionEnd - x.selectionStart === x.value.length && x.value.length > 0)));
const tabsBefore = (await chromeTabs()).length;
await renameBox.click();
await panel.keyboard.press('ControlOrMeta+a');
await panel.keyboard.type('新 名字');
await panel.keyboard.press('Enter');
await sleep(1000);
const renamed = await sw.evaluate(async (u) => (await chrome.bookmarks.search({ url: u })).map((b) => b.title), firstUrl);
check('输入新名字按回车：格子标题和书签都改了，不会误打开网页', (await firstTile.locator('.tile-label').textContent()) === '新 名字' && renamed.includes('新 名字') && (await panel.locator('#pinned input.rename').count()) === 0 && (await chromeTabs()).length === tabsBefore, JSON.stringify([renamed, await firstTile.innerHTML()]));
await firstTile.click({ button: 'right' });
await panel.locator('#menu button', { hasText: '重命名' }).click();
await sleep(300);
await panel.keyboard.type('不要这个');
await panel.keyboard.press('Escape');
await sleep(500);
check('按 Esc：取消，名字不变', (await firstTile.locator('.tile-label').textContent()) === '新 名字');

console.log('删除后可以撤销');
await sendOp('saveTab', { url: 'http://site.test/in-folder', title: '文件夹里的网页', parent: fid });
await sendOp('setCollapsed', { id: fid, collapsed: true });
await sleep(800);
await panel.bringToFront();
await panel.locator('#saved .row.folder', { hasText: '工作' }).click({ button: 'right' });
await panel.locator('#menu button', { hasText: '删除文件夹（含 1 项）' }).click();
await sleep(1000);
list = await bmList();
check('删除文件夹：书签里没了，出现「撤销」', !list.includes('工作/') && (await panel.locator('#status .status-act').textContent()) === '撤销' && (await panel.locator('#status').textContent()).includes('已删除文件夹「工作」（含 1 项）'), JSON.stringify([list, await panel.locator('#status').textContent()]));
await panel.screenshot({ path: (process.env.OUT || '/tmp/') + 'sidepanel-undo.png' });
await panel.locator('#status .status-act').click();
await sleep(1200);
list = await bmList();
const colors2 = await sw.evaluate(async () => (await chrome.storage.sync.get('ui.folderColors'))['ui.folderColors']);
const backRow = panel.locator('#saved .row.folder', { hasText: '工作' });
check('点撤销：文件夹和里面的网页回来了，位置不变', list.includes('工作/') && list.includes('工作/http://site.test/in-folder') && list.indexOf('工作/') === list.length - 2, JSON.stringify(list));
check('撤销后颜色和折叠状态还在', colors2?.['工作'] === 'green' && (await backRow.getAttribute('style'))?.includes('green') && (await backRow.getAttribute('class')).includes('is-collapsed'), JSON.stringify([colors2, await backRow.getAttribute('style'), await backRow.getAttribute('class')]));
await sendOp('undoRemove', {});
await sleep(500);
check('撤销只能用一次，不会重复建', JSON.stringify(await bmList()) === JSON.stringify(list));
const linkRow = panel.locator('#saved .row.link[title^="http://site.test/in-folder"]');
await backRow.click(); // 展开
await sleep(500);
await linkRow.click(); // 打开并认领
await sleep(1200);
const claimedTab = await sw.evaluate(async (w) => (await chrome.tabs.query({ windowId: w, active: true }))[0], panelWin);
await sw.evaluate((id) => chrome.tabs.update(id, { url: 'http://other.test/moved-away' }), claimedTab.id);
await sleep(1200);
await panel.bringToFront(); await sleep(400);
await linkRow.click({ button: 'right' });
await panel.locator('#menu button', { hasText: /^删除$/ }).click();
await sleep(1000);
await panel.locator('#status .status-act').click();
await sleep(1200);
check('删掉一个认领着标签的收藏再撤销：标签还是它的', (await linkRow.getAttribute('class')).includes('open') && (await panel.locator(`#tabs .row.tab[data-tab="${claimedTab.id}"] .claim-ico`).count()) === 1, await linkRow.getAttribute('class'));
await sw.evaluate((id) => chrome.tabs.remove(id), claimedTab.id);
await sleep(600);

console.log('点置顶：一个置顶在这个窗口只对应一个标签');
await sendOp('saveTab', { url: 'http://site.test/pinA', title: 'PinA', parent: 'pinned' });
await sleep(800);
const tile = panel.locator('#pinned .tile[title^="PinA"]');
const winInfo = () => sw.evaluate(async (w) => {
  const ts = (await chrome.tabs.query({ windowId: w })).filter((t) => !(t.url || '').includes('/sidepanel.html'));
  return { n: ts.length, active: ts.find((t) => t.active)?.id, ids: ts.map((t) => t.id), urls: Object.fromEntries(ts.map((t) => [t.id, t.url || t.pendingUrl])) };
}, panelWin);
const clickTile = async () => { await panel.bringToFront(); await sleep(500); await tile.click(); await sleep(1200); };
let w0 = await winInfo();
await clickTile();
let w1 = await winInfo();
const a1 = w1.ids.find((id) => !w0.ids.includes(id));
check('第一次点：在这个窗口新开 A1', w1.n === w0.n + 1 && a1 && w1.active === a1, JSON.stringify([w0, w1]));
await sw.evaluate((id) => chrome.tabs.update(id, { url: 'http://other.test/elsewhere' }), a1);
await sleep(1200);
await panel.bringToFront(); await sleep(600);
check('A1 跳到别的网站：置顶 A 还亮着', (await tile.getAttribute('class')).includes('open'), await tile.getAttribute('class'));
check('悬停提示「现在：…」', (await tile.getAttribute('title')).includes('现在：'), await tile.getAttribute('title'));
check('这个窗口里 A1 前面有小图钉', (await panel.locator(`#tabs .row.tab[data-tab="${a1}"] .claim-ico`).count()) === 1);
const a2 = await sw.evaluate(async (w) => (await chrome.tabs.create({ windowId: w, url: 'http://site.test/pinA', active: false })).id, panelWin);
await sleep(800);
w0 = await winInfo();
await clickTile();
w1 = await winInfo();
check('手动开了 A2 后再点 A：还是切到 A1，不新开', w1.n === w0.n && w1.active === a1, JSON.stringify([w0, w1, a1, a2]));
await sw.evaluate((id) => chrome.tabs.remove(id), a1);
await sleep(800);
w0 = await winInfo();
await clickTile();
w1 = await winInfo();
check('关掉 A1 再点 A：认领开着的 A2，不新开', w1.n === w0.n && w1.active === a2, JSON.stringify([w0, w1, a2]));
await sw.evaluate((id) => chrome.tabs.update(id, { url: 'http://other.test/away' }), a2);
await sleep(1000);
await panel.bringToFront(); await sleep(600);
await tile.click({ button: 'right' });
await sleep(300);
await panel.locator('#menu button', { hasText: '回到原网址' }).click();
await sleep(1200);
w1 = await winInfo();
check('右键「回到原网址」：A2 回到置顶的网址', w1.urls[a2] === 'http://site.test/pinA' && w1.n === w0.n, JSON.stringify(w1));

await sw.evaluate(async (w) => { const t = (await chrome.tabs.query({ windowId: w })).find((x) => (x.url || '').includes('/sidepanel.html')); await chrome.tabs.update(t.id, { active: true }); }, panelWin);
await panel.bringToFront(); await sleep(600);
await tile.focus();
await panel.keyboard.press('Enter');
await sleep(1200);
w1 = await winInfo();
check('键盘：聚焦置顶按回车，和点击一样切到它的标签', w1.active === a2 && w1.n === w0.n, JSON.stringify([w1, a2]));

console.log('两个窗口各自独立');
const p2Promise = ctx.waitForEvent('page');
const win2 = await sw.evaluate(async (u) => (await chrome.windows.create({ url: u })).id, `chrome-extension://${extId}/sidepanel.html`);
const panelB = await p2Promise;
await sleep(1500);
const tileB = panelB.locator('#pinned .tile[title^="PinA"]');
check('另一个窗口里 A 是灰的（A2 在第一个窗口）', !(await tileB.getAttribute('class')).includes('open'), await tileB.getAttribute('class'));
await tileB.click();
await sleep(1200);
const inWin2 = await sw.evaluate(async (w) => (await chrome.tabs.query({ windowId: w })).filter((t) => (t.url || t.pendingUrl || '').includes('pinA')).length, win2);
w1 = await winInfo();
check('在另一个窗口点 A：在那个窗口新开，第一个窗口的 A2 不动', inWin2 === 1 && w1.ids.includes(a2), JSON.stringify([inWin2, w1]));
await sw.evaluate((w) => chrome.windows.remove(w), win2);
await sleep(500);

console.log('从旧版本升级');
// 写入 0.9.x 的旧数据（今日 + 一个收藏 + 本机副本），重启浏览器
await sw.evaluate(async () => {
  await chrome.storage.sync.set({
    'n:oldtody1': { k: 'l', ti: '旧今日', p: 'today', o: 0, t: 1, u: 'https://old-today.test/' },
    'n:oldsave1': { k: 'l', ti: '旧收藏', p: 'root', o: 5, t: 1, u: 'https://old-saved.test/' },
    'd:devold01': { oldgone1: [1, 1] },
  });
  await chrome.storage.local.set({ state2: { nodes: {}, pending: {} }, tabBindings: {} });
});
await sleep(300);
await ctx.close();
ctx = await launch();
await route(ctx);
[sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker');
await sleep(2500);
const afterUp = await sw.evaluate(async () => ({
  sync: Object.keys(await chrome.storage.sync.get(null)),
  local: Object.keys(await chrome.storage.local.get(null)),
}));
list = await bmList();
check('旧的「今日」数据全部删掉', !afterUp.sync.some((k) => k.startsWith('n:') || k.startsWith('d:')) && !afterUp.local.includes('state2'), JSON.stringify(afterUp));
check('旧数据里的收藏搬进书签，旧今日没有进书签', list.includes('https://old-saved.test/') && !list.includes('https://old-today.test/'), JSON.stringify(list));
check('删之前在本机留了备份', afterUp.local.includes('backup.before0100'));
await sw.evaluate(() => chrome.storage.sync.set({ 'n:oldsave2': { k: 'l', ti: '旧版电脑新写的收藏', p: 'root', o: 6, t: 1, u: 'https://old-saved2.test/' }, 'n:oldtody2': { k: 'l', ti: '旧版电脑的今日', p: 'today', o: 0, t: 1, u: 'https://old-today2.test/' } }));
await sleep(3000);
list = await bmList();
const keys2 = await sw.evaluate(async () => Object.keys(await chrome.storage.sync.get(null)).filter((k) => k.startsWith('n:')));
check('旧版电脑运行中写回来的收藏：搬进书签；它的今日先不动', list.includes('https://old-saved2.test/') && JSON.stringify(keys2) === '["n:oldtody2"]', JSON.stringify([list, keys2]));

console.log('模拟卸载重装：插件自己的数据全部清空');
await sw.evaluate(async () => { await chrome.storage.local.clear(); await chrome.storage.sync.clear(); });
await sleep(500);
await ctx.close();
ctx = await launch();
[sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker');
await sleep(1500);
const panel2 = await ctx.newPage();
await panel2.goto(`chrome-extension://${extId}/sidepanel.html`);
await sleep(1500);
check('置顶还在（两个）', (await panel2.locator('#pinned .tile[title]').count()) === 2, String(await panel2.locator('#pinned .tile[title]').count()));
check('收藏还在（文件夹和网址）', (await panel2.locator('#saved .row').count()) >= 3, String(await panel2.locator('#saved .row').count()));
list = await bmList();
check('没有重复建 Side Pocket 文件夹', list.filter((x) => x === '置顶/').length === 1, JSON.stringify(list));

console.log(`\n通过 ${pass}，失败 ${fail}`);
await ctx.close();
process.exit(fail ? 1 : 0);

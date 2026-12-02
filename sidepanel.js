// 侧栏界面。放在 Chrome 侧边栏里，每个窗口一个。分四块，各读各的数据：
//   置顶、收藏   Chrome 书签（bookmarks.js）；修改发给后台
//   这个窗口     直接读 chrome.tabs 和 chrome.tabGroups，顺序和折叠状态跟随 Chrome 标签栏
//   其他电脑     读 chrome.storage.sync 里别的电脑上传的清单（devices.js），只读
// 置顶 / 收藏和标签的对应关系见 claims.js：只看这个窗口，每个最多认领一个标签，认领后跟着标签走。
// 其他电脑的网页：网址在这个窗口里开着，就标「已开着」。
// 整理标签时由侧栏申请接口权限、传入本次会话的锁定组，后台请求模型并改 Chrome 标签组。

import * as M from './model.js';
import * as B from './bookmarks.js';
import * as D from './devices.js';
import * as C from './claims.js';
import * as O from './organize.js';
import Motion from './motion.js';
import organizeMotion from './organize-motion.js';
import { tr, getLang, setLang, LANG_KEY } from './i18n.js';

const $ = (sel) => document.querySelector(sel);
const SELF_PREFIX = chrome.runtime.getURL('');
const DEV_COLLAPSE_KEY = 'ui.deviceCollapsed'; // storage.local：{ 设备 id: true }
const SEC_KEY = 'ui.sectionCollapsed'; // storage.local：{ pinned | saved | window | devices: true }，折叠着的区块
const AI_FOLD_KEY = 'ui.aiFold'; // storage.local：true = 折叠 AI 配置，默认展开
const NO_GROUP = chrome.tabGroups.TAB_GROUP_ID_NONE;

let state = M.emptyState(); // 置顶和收藏
let v = M.view(state);
let tabs = []; // 所有窗口的标签（不含侧栏自己）
let winTabs = []; // 这个窗口的标签，按标签栏顺序
let winGroups = new Map(); // 这个窗口的标签组，按组 id 查找
let lockedGroupIds = new Set(); // 只给整理用，手动操作照常
let winId = null; // 侧栏所在窗口
let winUrls = new Set(); // 这个窗口开着的网址
let claimsRaw = {}; // 这个窗口的认领记录 { 节点 id: 标签 id }
let idx = C.buildIndex([], []); // 置顶 / 收藏 ↔ 这个窗口的标签
let devices = []; // 其他电脑
let selfId = '';
let devCollapsed = {};
let renaming = null; // 正在重命名的收藏 id（字符串）或标签组 id（数字）
let renameNewGroup = null; // 等 Chrome 刷新出新建的组，再显示重命名输入框
let drag = null; // { kind: 'node', id } | { kind: 'tab', tabId } | { kind: 'remote', url, title } | { kind: 'group', groupId }
let inflight = 0; // 已在本地生效、后台还没确认的操作数
let stale = false;
let rendering = false;
let syncStatus = 'saved';
let query = ''; // 搜索词
let selected = 0; // 搜索结果里键盘选中的下标
let results = []; // 当前搜索结果

/* ---------- 工具 ---------- */

function favicon(url, size = 32) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', url || 'chrome://newtab/');
  u.searchParams.set('size', String(size));
  return u.toString();
}

const SVG = {
  folder: '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M2.75 5.6c0-.97.78-1.75 1.75-1.75h3.05l1.65 1.8h6.3c.97 0 1.75.78 1.75 1.75v7.1c0 .97-.78 1.75-1.75 1.75h-11c-.97 0-1.75-.78-1.75-1.75z" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  caret: '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M4.2 2.5 7.7 6 4.2 9.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  more: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.3" fill="currentColor"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/><circle cx="12.5" cy="8" r="1.3" fill="currentColor"/></svg>',
  save: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 2.5h7a1 1 0 0 1 1 1v10l-4.5-3-4.5 3v-10a1 1 0 0 1 1-1z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  top: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 2.8h9M8 13.4V6M4.8 9 8 5.8 11.2 9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pin: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9.6 2.2 13.8 6.4l-1.5.4-2.6 2.6.2 2.8-1.2 1.2-2.4-2.4-3 3M5.1 7.1 4 8.3l1.2 1.2M5.1 7.1l2.6-2.6.4-1.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  groupDot: '<svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="currentColor"/></svg>',
  lock: '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true"><rect x="2.5" y="5" width="7" height="5.5" rx="1" stroke="currentColor" stroke-width="1.2"/><path d="M4 5V3.5a2 2 0 0 1 4 0V5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  collapseAll: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 2.5h10M3 13.5h10M6 4.5l2 2 2-2M6 11.5l2-2 2 2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  expandAll: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 2.5h10M3 13.5h10M6 6.5l2-2 2 2M6 9.5l2 2 2-2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function svgIcon(svg, className) {
  const s = el('span', { class: className, 'aria-hidden': 'true' });
  s.innerHTML = svg; // 常量 SVG，不含用户数据
  return s;
}

function actBtn(act, title, svg) {
  const b = el('button', { type: 'button', 'data-act': act, title, 'aria-label': title });
  b.innerHTML = svg; // 常量 SVG
  return b;
}


function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, val] of Object.entries(attrs)) {
    if (val == null || val === false) continue;
    if (k === 'class') e.className = val;
    else if (k === 'style' || k.startsWith('data-') || k.startsWith('aria-') || ['title', 'draggable', 'src', 'type', 'role', 'tabindex', 'alt'].includes(k)) e.setAttribute(k, val);
    else e[k] = val;
  }
  for (const c of children) if (c != null) e.append(c);
  return e;
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function displayTitle(n) {
  return n.title || hostOf(n.url);
}

const tabUrl = (t) => t.url || t.pendingUrl || '';
const tabTitle = (t) => t.title || (tabUrl(t).startsWith('chrome://newtab') ? tr('newTab') : tabUrl(t)) || tr('newTab');
const isSelf = (t) => tabUrl(t).startsWith(SELF_PREFIX);

/** 置顶 / 收藏对应的标签：{ tab, own } 或 null（own=false 表示点了会认领这个已开着的标签） */
const savedTab = (n) => (n?.type === 'link' ? idx.tabFor(n.id) : null);

/** 置顶 / 收藏：开着 = 点它会切到一个已开着的标签；高亮 = 那个标签就是当前标签 */
function openCls(n) {
  const r = savedTab(n);
  return (r ? ' open' : '') + (r?.tab.active ? ' active' : '');
}

/** 认领的标签已经跳到别的网址时，提示「现在：xxx」 */
function savedTip(n) {
  const r = savedTab(n);
  if (r?.own && M.normUrl(tabUrl(r.tab)) !== M.normUrl(n.url)) return `${n.url}\n${tr('nowAt', tabTitle(r.tab))}`;
  return n.url;
}

/** 这个窗口里开着这个网址的标签（其他电脑的网页用） */
function findWinTab(url) {
  const u = M.normUrl(url);
  return winTabs.find((t) => t.active && M.normUrl(tabUrl(t)) === u) || winTabs.find((t) => M.normUrl(tabUrl(t)) === u) || null;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = el('textarea', { value: text });
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  showStatus(tr('copied'), 'info', 1500);
}

let statusTimer;
/** action：一个或多个 { label, run }，在提示右边加按钮（比如「撤销」） */
function showStatus(text, kind = 'info', ms = 0, action = null) {
  const s = $('#status');
  clearTimeout(statusTimer);
  s.replaceChildren(el('span', { class: 'status-text' }, text));
  if (action) {
    s.append(
      ...[].concat(action).map((a) => el('button', {
        type: 'button', class: 'status-act', onclick: (e) => { e.stopPropagation(); s.hidden = true; a.run(); },
      }, a.label)),
    );
  }
  s.className = 'status' + (kind === 'warn' ? ' warn' : '');
  s.hidden = false;
  if (ms) statusTimer = setTimeout(() => (s.hidden = true), ms);
}

const showOpError = (e) => showStatus(tr('opFailed', e?.message || e), 'warn', 3000);

const syncMsg = (st) => (['quota', 'rate', 'error'].includes(st) ? tr('sync_' + st) : '');

function showSync(st) {
  if (!st) return;
  const badge = $('#sync-state');
  const off = st === 'off' || st === 'offPending';
  badge.textContent = off ? tr('syncOff') : syncMsg(st) ? tr('syncBad') : tr('syncOk');
  badge.classList.toggle('warn', !!syncMsg(st));
  badge.classList.toggle('off', off);
  badge.title = st === 'offPending' ? tr('syncOffPendingTip') : off ? tr('syncOffTip') : syncMsg(st) || tr('syncOkTip');
  if (st === syncStatus) return;
  const was = syncStatus;
  syncStatus = st;
  // 之前没删掉的清单，重试后删掉了
  if (was === 'offPending' && st === 'off') return showStatus(tr('shareOff'), 'info', 3500);
  if (syncMsg(st)) showStatus(syncMsg(st), 'warn', 8000);
  else if ($('#status').classList.contains('warn')) $('#status').hidden = true;
}

/* ---------- 数据 ---------- */

/** 置顶和收藏直接读 Chrome 书签（只读，不建文件夹，建由后台负责） */
async function loadSaved() {
  const [d, sync, ids] = await Promise.all([
    chrome.storage.local.get(B.COLLAPSE_KEY),
    chrome.storage.sync.get(B.COLOR_KEY),
    B.resolveRoot(chrome.bookmarks).catch(() => null),
  ]);
  const nodes = await B.loadNodes(chrome.bookmarks, ids, { colors: sync[B.COLOR_KEY], collapsed: d[B.COLLAPSE_KEY] }).catch((e) => {
    console.warn('[side-pocket] 读取书签失败', e);
    return {};
  });
  state = { nodes };
  if (typeof renaming === 'string' && !state.nodes[renaming]) renaming = null;
}

async function loadDevices() {
  const [all, local] = await Promise.all([chrome.storage.sync.get(null), chrome.storage.local.get(['deviceId', DEV_COLLAPSE_KEY])]);
  selfId = local.deviceId || '';
  devCollapsed = local[DEV_COLLAPSE_KEY] || {};
  devices = D.parseDevices(all, selfId);
}

async function resolveWindowId() {
  try {
    const cur = await chrome.windows.getCurrent();
    if (cur?.id != null) return cur.id;
  } catch (e) {
    console.warn('[side-pocket] 取窗口失败', e);
  }
  return null;
}

let tabReadVersion = 0;

/** 这个窗口的标签、标签组和认领记录 */
async function loadTabs() {
  const version = ++tabReadVersion;
  const key = C.keyOf(winId);
  const [all, groups, s] = await Promise.all([
    chrome.tabs.query({}),
    winId == null ? [] : chrome.tabGroups.query({ windowId: winId }),
    chrome.storage.session.get([key, O.LOCKED_GROUPS_KEY]),
  ]);
  if (version !== tabReadVersion) return;
  tabs = all.filter((t) => !isSelf(t));
  winTabs = tabs.filter((t) => t.windowId === winId).sort((a, b) => a.index - b.index);
  winGroups = new Map(groups.map((g) => [g.id, g]));
  lockedGroupIds = new Set(s[O.LOCKED_GROUPS_KEY]?.[winId]);
  if (typeof renaming === 'number' && !winGroups.has(renaming)) renaming = null;
  if (winGroups.has(renameNewGroup)) {
    renaming = renameNewGroup;
    renameNewGroup = null;
  }
  winUrls = new Set(winTabs.map((t) => M.normUrl(tabUrl(t))));
  claimsRaw = s[key] || {};
}

// 哪几块数据变了，下次刷新只重新读这几块：标签一直在变，不用每次都重读书签和其他电脑的清单
const PARTS = ['tabs', 'saved', 'devices'];
const dirty = new Set(PARTS);
const LOADERS = { tabs: loadTabs, saved: loadSaved, devices: loadDevices };
let tabsRefreshPaused = false;

/** force：侧栏暂时看不见时也刷新（第一次加载） */
async function refresh({ force = false, organizeResult = false } = {}) {
  if (!organizeResult && (inflight || (document.hidden && !force))) {
    stale = true;
    return;
  }
  if (!organizeResult) stale = false;
  const need = organizeResult ? ['tabs'] : [...dirty].filter((k) => k !== 'tabs' || !tabsRefreshPaused);
  if (tabsRefreshPaused && !need.length) return;
  need.forEach((k) => dirty.delete(k));
  try {
    if (winId == null) winId = await resolveWindowId();
    await Promise.all(need.map((k) => LOADERS[k]()));
  } catch (e) {
    need.forEach((k) => dirty.add(k)); // 没读成的下次再读
    throw e;
  }
  render(organizeResult);
}

let refreshTimer;
/** parts：哪几块变了（'tabs' | 'saved' | 'devices'），不给就是全部 */
function refreshSoon(parts = PARTS, ms = 60) {
  const keys = [].concat(parts);
  for (const k of keys) dirty.add(k);
  if (tabsRefreshPaused && keys.every((k) => k === 'tabs')) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, ms);
}

/** 先在本地副本上执行（立即显示），再交给后台执行（权威结果）；返回后台的执行结果 */
async function op(name, args = {}) {
  try {
    M.applyOp(state, name, args);
  } catch (e) {
    console.warn('[side-pocket]', e);
    return null;
  }
  render();
  inflight++;
  try {
    const r = await chrome.runtime.sendMessage({ type: 'side-pocket:op', op: name, args });
    if (!r?.ok) showStatus(tr('opFailed', r?.error || tr('unknownError')), 'warn', 4000);
    return r?.ok ? r.result : null;
  } catch (e) {
    showStatus(tr('opFailed', e?.message || e), 'warn', 4000);
    return null;
  } finally {
    inflight--;
    if (!inflight) {
      PARTS.forEach((k) => dirty.add(k));
      refresh();
    }
  }
}

function buildIdx() {
  const links = Object.values(state.nodes).filter((n) => n.type === 'link');
  idx = C.buildIndex(links, winTabs, claimsRaw);
}

/** 记下「这个标签归这个置顶 / 收藏」。由后台排队写，和后台自己处理的标签事件不会互相盖掉 */
async function claimTab(nid, tid) {
  claimsRaw = C.claim(claimsRaw, nid, tid);
  const r = await chrome.runtime.sendMessage({ type: 'side-pocket:claim', winId, nid, tid }).catch(() => null);
  if (r?.ok && r.result) {
    claimsRaw = r.result;
    return;
  }
  // 后台没接住：自己写
  const key = C.keyOf(winId);
  const cur = (await chrome.storage.session.get(key))[key] || {};
  claimsRaw = C.claim(cur, nid, tid);
  await chrome.storage.session.set({ [key]: claimsRaw });
}

/**
 * 点置顶 / 收藏：有自己的标签 → 切过去；没有 → 认领这个窗口里匹配的已开标签；都没有 → 在这个窗口新开并认领。
 * 已经在它的标签上时不动（想回到原网址用右键菜单）。
 */
async function openSaved(n) {
  const r = savedTab(n);
  if (r) {
    if (!r.own) await claimTab(n.id, r.tab.id);
    if (!r.tab.active) await activateTab(r.tab);
    else refreshSoon('tabs');
    return;
  }
  const t = await chrome.tabs.create({ url: n.url, windowId: winId ?? undefined, active: true });
  await claimTab(n.id, t.id);
}

/** 右键「回到原网址」：让它的标签重新打开置顶 / 收藏的网址 */
async function backToOrigin(n) {
  const r = savedTab(n);
  if (!r) return openSaved(n);
  if (!r.own) await claimTab(n.id, r.tab.id);
  await chrome.tabs.update(r.tab.id, { url: n.url, active: true });
}

/** 打开网址（其他电脑的网页）：这个窗口已经开着就切过去，否则在这个窗口新开 */
async function openUrl(url) {
  const t = findWinTab(url);
  if (t) return activateTab(t);
  await chrome.tabs.create({ url, windowId: winId ?? undefined });
}

async function activateTab(t) {
  await chrome.tabs.update(t.id, { active: true });
}

const LAST_FOLDER_KEY = 'ui.lastFolder'; // storage.local：上次收藏进去的文件夹节点 id
let lastFolder = null;
const savable = (url) => /^(https?|file|ftp|chrome):/i.test(url || '');

/** 已经收藏 / 置顶过这个网址的那一条 */
function findSaved(url) {
  const u = M.normUrl(url);
  return Object.values(state.nodes).find((n) => n.type === 'link' && M.normUrl(n.url) === u) || null;
}

const placeName = (p) => (p === M.PINNED ? tr('secPinned') : p === M.ROOT ? tr('secSaved') : state.nodes[p]?.title || '');

/**
 * 把一个网页存进收藏 / 置顶，存完在底部提示存到了哪。已收藏过的网址会挪过去，不重复建，并提示从哪挪到了哪。
 * quiet：拖拽时用——放在哪是自己拖的，不用提示；但把别处已有的那一条挪过来了还是要说。
 */
async function saveUrl(url, title, parent = M.ROOT, index, quiet = false) {
  if (!savable(url)) return showStatus(tr('cantSave'), 'warn', 2500);
  const exist = findSaved(url);
  const from = exist ? v.parent[exist.id] : null;
  const to = placeName(parent);
  if (exist && from === parent && index == null) {
    if (!quiet) showStatus(parent === M.PINNED ? tr('alreadyPinned') : tr('alreadyIn', to), 'info', 2500);
    return true;
  }
  const fromName = exist ? placeName(from) : '';
  const name = exist ? displayTitle(exist) : M.cleanTitle(title) || hostOf(url);
  const r = exist ? await op('move', { id: exist.id, parent, index }) : await op('saveTab', { url, title: M.cleanTitle(title), parent, index });
  if (!r) return r;
  if (parent !== M.ROOT && parent !== M.PINNED) {
    lastFolder = parent;
    chrome.storage.local.set({ [LAST_FOLDER_KEY]: parent });
  }
  if (exist && from !== parent) showStatus(tr('movedTo', fromName, to), 'info', 3000);
  else if (!quiet) showStatus(parent === M.PINNED ? tr('pinnedOk', name) : parent === M.ROOT ? tr('savedTop') : tr('savedTo', to), 'info', 2500);
  return r;
}

/** 点「收藏」时弹出的菜单：顶层、所有文件夹（按层级缩进）、新建文件夹。一个文件夹都没有时返回 null */
function savePicker(url, title) {
  const exist = findSaved(url);
  const cur = exist ? v.parent[exist.id] : null;
  const item = (id, label, depth = 0) => {
    const n = state.nodes[id];
    return { pick: true, icon: n ? SVG.folder : SVG.save, color: n?.color, depth, label, current: cur === id, run: () => saveUrl(url, title, id) };
  };
  const folders = [];
  const walk = (parent, depth) => {
    for (const id of v.order[parent]) {
      if (state.nodes[id].type !== 'folder') continue;
      folders.push(item(id, state.nodes[id].title, depth));
      walk(id, depth + 1);
    }
  };
  walk(M.ROOT, 0);
  if (!folders.length) return null;
  const items = [{ heading: tr('saveTo') }];
  // 上次用过的文件夹排在最前面
  const last = state.nodes[lastFolder];
  if (last?.type === 'folder' && folders.length > 1) items.push(item(last.id, (last.path || last.title).split('/').join(' / ')), '-');
  items.push(item(M.ROOT, tr('saveTop')), ...folders, '-', {
    pick: true,
    icon: SVG.folder,
    label: tr('newFolderDots'),
    run: async () => {
      const id = await newFolder();
      // 新文件夹要等重新读过书签才在本地有：等到了再往里存
      for (let i = 0; id && i < 40 && !state.nodes[id]; i++) await new Promise((r) => setTimeout(r, 50));
      if (id && state.nodes[id]) saveUrl(url, title, id);
    },
  });
  return items;
}

/** 点「收藏」：有文件夹就让人选放哪，没有就直接放顶层。show(菜单项) 负责把菜单显示在合适的位置 */
function pickSave(url, title, show) {
  if (!savable(url)) return showStatus(tr('cantSave'), 'warn', 2500);
  const items = savePicker(url, title);
  if (!items) return saveUrl(url, title);
  show(items);
}

/** 新建文件夹并进入重命名。文件夹建在书签里，真正的 id 由后台返回，先用临时 id 显示 */
async function newFolder(parent = M.ROOT, index) {
  const tmp = M.newId();
  if (parent !== M.ROOT && state.nodes[parent]?.collapsed) op('setCollapsed', { id: parent, collapsed: false });
  renaming = tmp;
  const id = await op('addFolder', { id: tmp, parent, index });
  if (renaming === tmp) {
    renaming = typeof id === 'string' ? id : null;
    render();
  }
  return typeof id === 'string' ? id : null;
}

function startRename(id) {
  renaming = id;
  render();
}

/** 删除置顶 / 收藏 / 文件夹，删完给几秒钟可以撤销 */
async function removeSaved(id) {
  const n = state.nodes[id];
  if (!n) return;
  const count = n.type === 'folder' ? M.countDescendants(v, id) : 0;
  const name = displayTitle(n);
  const ok = await op('remove', { id });
  if (!ok) return;
  showStatus(tr('deleted', n.type === 'folder', name, count), 'info', 8000, {
    label: tr('undo'),
    run: async () => {
      const back = await op('undoRemove');
      if (!back) showStatus(tr('undoGone'), 'warn', 3000);
    },
  });
}

/* ---------- 渲染 ---------- */

function render(organizeResult = false) {
  v = M.view(state);
  buildIdx();
  const old = document.querySelector('input.rename');
  const draft = old && old.dataset.id === String(renaming) ? { value: old.value, start: old.selectionStart, end: old.selectionEnd } : null;
  rendering = true;
  try {
    const searching = !!query;
    $('#browse').hidden = searching;
    $('#results-section').hidden = !searching;
    if (searching) renderResults();
    else {
      renderPinned();
      renderSaved();
      if (!tabsRefreshPaused || organizeResult) renderWindow(organizeResult);
      renderDevices();
    }
  } finally {
    rendering = false;
  }
  const input = document.querySelector('input.rename');
  if (!input) return;
  if (draft) {
    // 重命名途中数据刷新了：保留已输入的内容和光标
    input.value = draft.value;
    input.focus();
    input.setSelectionRange(draft.start, draft.end);
  } else if (document.activeElement !== input) {
    input.focus();
    input.select();
  }
}

/* ---------- 增量更新 DOM ---------- */
// 每次渲染先生成新节点，再和页面上已有的对比，只改有变化的地方：
// 有 key 的条目复用原来的元素，
// 网站图标不会重新加载，鼠标下面的那一行也不会闪；拖拽中的元素也不会被换掉。

const KEY_ATTRS = ['data-id', 'data-folder', 'data-tab', 'data-remote', 'data-device', 'data-group', 'data-group-well'];

function keyOf(n) {
  if (n.nodeType !== 1) return null;
  for (const a of KEY_ATTRS) {
    const id = n.getAttribute(a);
    if (id != null) return n.nodeName + '#' + a + '#' + id;
  }
  return null;
}

/** 输入框（重命名、设备名）不复用：它带着自己的事件和草稿 */
const canPatch = (o, n) => o.nodeType === n.nodeType && o.nodeName === n.nodeName && o.nodeName !== 'INPUT';

function patchNode(o, n) {
  if (o.nodeType !== 1) {
    if (o.data !== n.data) o.data = n.data;
    return o;
  }
  for (const a of [...o.attributes]) if (!n.hasAttribute(a.name)) o.removeAttribute(a.name);
  for (const a of n.attributes) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
  patchChildren(o, [...n.childNodes]);
  return o;
}

/** 把 parent 的子节点更新成 next：有 key 的按 key 对应，没 key 的按出现顺序对应 */
function patchChildren(parent, next) {
  const keyed = new Map();
  const loose = [];
  for (const o of parent.childNodes) {
    const k = keyOf(o);
    if (k) keyed.set(k, o);
    else loose.push(o);
  }
  let li = 0;
  const out = next.map((n) => {
    const k = keyOf(n);
    let o = null;
    if (k) {
      o = keyed.get(k) || null;
      keyed.delete(k);
    } else if (li < loose.length) {
      o = loose[li++];
    }
    return o && canPatch(o, n) ? patchNode(o, n) : n;
  });
  out.forEach((node, i) => {
    if (parent.childNodes[i] !== node) parent.insertBefore(node, parent.childNodes[i] || null);
  });
  while (parent.childNodes.length > out.length) parent.lastChild.remove();
}

/* ---------- 没有图标的网站：用标题第一个字做图标 ---------- */
// Chrome 没存过图标的网站（内网系统、没打开过的网页）给的都是同一个地球，一排地球分不清谁是谁。
// 把图标画出来和「默认地球」逐像素比较，一样的就换成「色块 + 标题第一个字」。

const blank = new Map(); // 图标地址 -> true（是默认地球）| false
const blankSig = new Map(); // 尺寸 -> 默认地球的像素
const checking = new Set();
const LETTER_COLORS = ['#5F6368', '#1A73E8', '#C5221F', '#B06000', '#188038', '#B80672', '#8430CE', '#007B83'];

async function pixels(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const ctx = new OffscreenCanvas(16, 16).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 16, 16);
  return ctx.getImageData(0, 0, 16, 16).data.join();
}

let letterTimer;
async function checkBlank(src, size) {
  if (checking.has(src)) return;
  checking.add(src);
  try {
    if (!blankSig.has(size)) blankSig.set(size, pixels(favicon('http://no-such-site.side-pocket.invalid/', size)));
    const [mine, none] = await Promise.all([pixels(src), blankSig.get(size)]);
    blank.set(src, mine === none);
    if (mine === none) {
      clearTimeout(letterTimer);
      letterTimer = setTimeout(() => !drag && render(), 50);
    }
  } catch {
    blank.set(src, false); // 比不了就照常用 Chrome 给的图标
  } finally {
    checking.delete(src);
  }
}

const letterIcons = new Map();
function letterIcon(title, host) {
  const ch = ((title || '').match(/[\p{L}\p{N}]/u)?.[0] || host.replace(/^www\./, '')[0] || '?').toUpperCase();
  let h = 0;
  for (const c of host) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const key = ch + h;
  if (!letterIcons.has(key)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${LETTER_COLORS[h % LETTER_COLORS.length]}"/><text x="16" y="22.5" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,PingFang SC,Microsoft YaHei,sans-serif" font-size="18" font-weight="500" fill="#fff">${ch.replace(/[<&]/g, '')}</text></svg>`;
    letterIcons.set(key, 'data:image/svg+xml,' + encodeURIComponent(svg));
  }
  return letterIcons.get(key);
}

function favImg(url, cls, size = 32, title = '') {
  let src = favicon(url, size);
  if (/^(https?|file):/i.test(url || '')) {
    if (blank.get(src)) src = letterIcon(title, hostOf(url));
    else if (!blank.has(src)) checkBlank(src, size);
  }
  return el('img', { class: cls, src, alt: '', draggable: 'false' });
}

// 网站的图标到了（第一次打开的网页）：重新比一次
chrome.tabs.onUpdated.addListener((_id, info, tab) => {
  if (info.favIconUrl) for (const size of [32, 64]) blank.delete(favicon(tab.url, size));
});
// 浅色 / 深色切换后 Chrome 的默认地球可能换颜色：全部重新比
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  blank.clear();
  blankSig.clear();
  render();
});

function renderPinned() {
  patchChildren(
    $('#pinned'),
    v.order[M.PINNED].map((id) => {
      const n = state.nodes[id];
      return el(
        'div',
        { class: 'tile' + openCls(n), title: savedTip(n) === n.url ? displayTitle(n) : `${displayTitle(n)}\n${tr('nowAt', tabTitle(savedTab(n).tab))}`, draggable: 'true', 'data-id': id, role: 'button', tabindex: '0' },
        favImg(n.url, '', 64, displayTitle(n)),
        // 重命名时标题换成输入框（和收藏那一行用同一个）
        renaming === id ? titleNode(n) : el('span', { class: 'tile-label' }, displayTitle(n)),
      );
    }),
  );
}

/** 文件夹里（含子文件夹）一共几个网站、其中几个开着 */
function folderStats(id) {
  let total = 0;
  let open = 0;
  for (const c of v.order[id] || []) {
    const n = state.nodes[c];
    if (n.type === 'folder') {
      const s = folderStats(c);
      total += s.total;
      open += s.open;
    } else {
      total++;
      if (savedTab(n)) open++;
    }
  }
  return { total, open };
}

function renderSaved() {
  const walk = (parent) =>
    v.order[parent].map((id) => {
      const n = state.nodes[id];
      if (n.type !== 'folder') return linkRow(n);
      // 始终渲染子容器，靠 .collapsed + grid 过渡做展开/折叠动画；子项的树形连线由 CSS 画
      const kids = walk(id);
      if (!kids.length) kids.push(el('div', { class: 'empty' }, tr('emptyFolder')));
      return el(
        'div',
        // 有颜色的文件夹：整块（文件夹名 + 里面的内容）铺一层这个颜色的淡底
        { class: 'folder-well' + (n.collapsed ? ' collapsed' : '') + (n.color ? ' tinted' : ''), style: n.color ? `--fc:var(--c-${n.color})` : null, 'data-folder': n.id },
        folderRow(n),
        el('div', { class: 'folder-children-wrap' }, el('div', { class: 'folder-children' }, ...kids)),
      );
    });
  const rows = walk(M.ROOT);
  if (!rows.length) rows.push(el('div', { class: 'empty' }, tr('emptySaved')));
  patchChildren($('#saved'), rows);
}

function titleNode(n, title = displayTitle(n), rename = (t) => t ? op('rename', { id: n.id, title: t }) : render()) {
  if (renaming !== n.id) return el('span', { class: 'title' }, title);
  const input = el('input', { class: 'rename', value: n.title || '', 'data-id': n.id });
  let done = false;
  const finish = (ok) => {
    if (done || rendering) return;
    done = true;
    renaming = null;
    const t = input.value.trim();
    if (ok && t !== (n.title || '')) rename(t);
    else render();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
    e.stopPropagation();
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  return input;
}

function linkRow(n) {
  const open = !!savedTab(n);
  return el(
    'div',
    { class: 'row link' + openCls(n), draggable: 'true', 'data-id': n.id, title: savedTip(n) },
    favImg(n.url, 'fav', 32, displayTitle(n)),
    titleNode(n),
    el(
      'span',
      { class: 'actions' },
      open ? actBtn('close-tab', tr('closeTabKeep'), SVG.x) : null,
      actBtn('menu', tr('more'), SVG.more),
    ),
  );
}

function folderRow(n) {
  const { total, open } = folderStats(n.id);
  return el(
    'div',
    {
      class: 'row folder' + (n.collapsed ? ' is-collapsed' : ''),
      style: n.color ? `--fc:var(--c-${n.color})` : null,
      draggable: 'true',
      'data-id': n.id,
    },
    svgIcon(SVG.folder, 'folder-ico'),
    titleNode(n),
    el(
      'span',
      { class: 'cnt', title: tr('folderCount', total, open) },
      open ? el('span', { class: 'o' }, String(open)) : null,
      el('span', { class: 'n' }, String(total)),
    ),
    el('span', { class: 'actions' }, actBtn('menu', tr('more'), SVG.more)),
    svgIcon(SVG.caret, 'caret'),
  );
}

/**
 * 「移到顶部」：组内移到本组开头，普通标签移到固定标签之后，固定标签移到窗口开头。
 */
function topSpot(t) {
  const first = t.groupId !== NO_GROUP ? winTabs.find((x) => x.groupId === t.groupId)
    : t.pinned ? winTabs[0] : winTabs.find((x) => !x.pinned);
  return first && first.id !== t.id ? first : null;
}

const moveTopLabel = (t) => tr(t.groupId === NO_GROUP ? 'moveToTop' : 'moveToGroupTop');

function moveToTop(t) {
  const first = topSpot(t);
  if (!first) return;
  return chrome.tabs.move(t.id, { index: first.index }).catch(showOpError);
}

function updateGroup(id, changes) {
  return chrome.tabGroups.update(id, changes).catch(showOpError);
}

function toggleGroup(g) {
  return updateGroup(g.id, { collapsed: !g.collapsed });
}

async function createGroup(tabIds, index) {
  const id = await chrome.tabs.group({ tabIds, createProperties: { windowId: winId } });
  renameNewGroup = id;
  refreshSoon('tabs');
  if (index == null) return;
  const members = await chrome.tabs.query({ windowId: winId, groupId: id });
  if (Math.min(...members.map((t) => t.index)) !== index) await chrome.tabGroups.move(id, { index });
}

async function setGroupLock(groupId, locked) {
  const r = await chrome.runtime.sendMessage({ type: 'side-pocket:group-lock', windowId: winId, groupId, locked });
  if (!r?.ok) throw new Error(r?.error || tr('noResponse'));
  if (locked) lockedGroupIds.add(groupId);
  else lockedGroupIds.delete(groupId);
  render();
}

const foldAllButton = $('#fold-all');
let foldAction;

foldAllButton.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (foldAllButton.disabled) return;
  foldAllButton.disabled = true;
  try {
    const [groups, current] = await Promise.all([chrome.tabGroups.query({ windowId: winId }), chrome.tabs.query({ windowId: winId })]);
    const collapsed = groups.some((g) => !g.collapsed);
    // 没有组外标签时，给当前标签留一个展开的组。
    const keepOpen = current.every((t) => t.groupId !== NO_GROUP) ? current.find((t) => t.active)?.groupId : undefined;
    for (const g of groups) {
      if (g.collapsed !== collapsed && !(collapsed && g.id === keepOpen)) await chrome.tabGroups.update(g.id, { collapsed });
    }
  } catch (e) {
    showOpError(e);
  } finally {
    foldAllButton.disabled = false;
  }
});

async function leaveGroup(t) {
  try {
    await chrome.tabs.ungroup(t.id);
    // Chrome 可能已经挪过标签，按移出之后的位置计算。
    const current = (await chrome.tabs.query({ windowId: t.windowId })).sort((a, b) => a.index - b.index);
    const tab = current.find((x) => x.id === t.id);
    const last = current.findLast((x) => x.groupId === t.groupId);
    if (tab && last) await moveNextTo(tab, last, true);
  } catch (e) {
    showOpError(e);
  }
}

function tabRow(t) {
  const url = tabUrl(t);
  const web = /^(https?|file|ftp):/i.test(url);
  const owner = state.nodes[idx.ownerOf(t.id)];
  return el(
    'div',
    {
      class: 'row tab open' + (t.active ? ' active' : ''),
      draggable: 'true',
      'data-tab': String(t.id),
      title: owner ? `${url}\n${tr('belongsTo', v.parent[owner.id] === M.PINNED, displayTitle(owner))}` : url,
    },
    favImg(url, 'fav', 32, tabTitle(t)),
    owner ? svgIcon(SVG.pin, 'claim-ico') : null,
    el('span', { class: 'title' }, tabTitle(t)),
    el(
      'span',
      { class: 'actions' },
      topSpot(t) ? actBtn('top', moveTopLabel(t), SVG.top) : null,
      web ? actBtn('save', tr('save'), SVG.save) : null,
      web ? actBtn('pin', tr('pin'), SVG.pin) : null,
      actBtn('close', tr('closeTab'), SVG.x),
    ),
  );
}

function groupWell(g, members) {
  const name = g.title || tr('untitledGroup');
  const locked = lockedGroupIds.has(g.id);
  return el(
    'div',
    { class: 'group-well' + (g.collapsed ? ' collapsed' : ''), 'data-group-well': g.id, style: `--fc:var(--c-${g.color})` },
    el(
      'div',
      {
        class: 'row group-head' + (g.collapsed ? ' is-collapsed' : '') + (g.title ? '' : ' untitled') + (locked ? ' locked' : ''),
        'data-group': g.id,
        draggable: 'true',
        title: tr('groupTip', name) + (locked ? tr('lockedSuffix') : ''),
        'aria-expanded': String(!g.collapsed),
      },
      el('span', { class: 'group-dot' }),
      titleNode(g, name, (title) => {
        render();
        updateGroup(g.id, { title });
      }),
      locked ? svgIcon(SVG.lock, 'group-lock') : null,
      el('span', { class: 'cnt' }, el('span', { class: 'n' }, String(members.length))),
      el('span', { class: 'actions' }, actBtn('group-menu', tr('more'), SVG.more)),
      svgIcon(SVG.caret, 'caret'),
    ),
    el('div', { class: 'group-children-wrap', inert: g.collapsed }, el('div', { class: 'group-children' }, ...members.map(tabRow))),
  );
}

let shownActive; // 上次渲染时的当前标签 id；undefined = 还没渲染过，null = 那时没有当前标签

// 人是不是正在用侧栏：鼠标在侧栏里，或者刚刚在侧栏里点过、按过键。
// 不能只看侧栏有没有焦点：点收藏切标签的那一下，Chrome 会把焦点交给网页。
let pointerIn = false;
let lastTouch = 0;
document.documentElement.addEventListener('mouseenter', () => (pointerIn = true));
document.documentElement.addEventListener('mouseleave', () => (pointerIn = false));
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
  document.addEventListener(ev, () => { pointerIn = ev !== 'keydown' || pointerIn; lastTouch = Date.now(); }, { capture: true, passive: true });
}
const usingPanel = () => pointerIn || document.hasFocus() || Date.now() - lastTouch < 1500;

/** 当前标签在侧栏里已经有一处亮着的看得见（置顶格子、收藏那一行或标签那一行） */
function activeShown() {
  const box = $('#scroll').getBoundingClientRect();
  return [...document.querySelectorAll('#pinned .tile.active, #saved .row.active, #tabs .row.active')].some((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.top >= box.top && r.bottom <= box.bottom;
  });
}

function renderWindow(organizeResult) {
  $('#tab-count').textContent = winTabs.length ? String(winTabs.length) : '';
  foldAllButton.hidden = !winGroups.size;
  const action = [...winGroups.values()].some((g) => !g.collapsed) ? 'collapseAll' : 'expandAll';
  if (foldAction !== action) {
    foldAction = action;
    foldAllButton.innerHTML = SVG[action];
  }
  foldAllButton.title = tr(action);
  foldAllButton.setAttribute('aria-label', foldAllButton.title);
  const rows = [];
  let i = 0;
  while (i < winTabs.length) {
    const t = winTabs[i++];
    const group = winGroups.get(t.groupId);
    if (!group) {
      rows.push(tabRow(t));
      continue;
    }
    const members = [t];
    while (i < winTabs.length && winTabs[i].groupId === group.id) members.push(winTabs[i++]);
    rows.push(groupWell(group, members));
  }
  const before = organizeResult ? organizeMotion.captureReflow() : null;
  patchChildren($('#tabs'), rows);
  if (organizeResult) organizeMotion.playReflow(before);
  else organizeMotion.paintReflow();
  // 当前标签换了（在 Chrome 标签栏里点的、快捷键切的）：把它那一行滚进视野。不滚的情况：
  // - 刚打开侧栏（先看到最上面的置顶和收藏）
  // - 人正在用侧栏（点了上面的收藏，列表不该从手底下跑掉）
  // - 它的置顶 / 收藏已经亮着并且看得见（不用再滚到下面那一行去）
  const active = winTabs.find((t) => t.active)?.id ?? null;
  if (active === shownActive) return;
  const first = shownActive === undefined;
  shownActive = active;
  if (active == null || first || organizing || drag || usingPanel() || activeShown()) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.visibilityState !== 'visible';
  document.querySelector(`#tabs .row.tab[data-tab="${active}"]`)?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
}

function remoteRow(dev, i) {
  const t = dev.tabs[i];
  const open = winUrls.has(M.normUrl(t.url));
  return el(
    'div',
    { class: 'row remote' + (open ? ' local-open' : ''), draggable: 'true', 'data-remote': `${dev.id}|${i}`, title: t.url },
    favImg(t.url, 'fav', 32, t.title),
    el('span', { class: 'title' }, t.title || hostOf(t.url)),
    open ? el('span', { class: 'tag' }, tr('alreadyOpen')) : null,
    el('span', { class: 'actions' }, actBtn('save', tr('save'), SVG.save), actBtn('pin', tr('pin'), SVG.pin)),
  );
}

/** 其他电脑：按设备分组，只读；点一下在这台电脑打开 */
function renderDevices() {
  const out = [];
  for (const dev of devices) {
    const collapsed = !!devCollapsed[dev.id];
    out.push(
      el(
        'div',
        { class: 'row device-head' + (collapsed ? ' is-collapsed' : ''), 'data-device': dev.id, title: tr('lastUpdated', dev.name, new Date(dev.at).toLocaleString(getLang() === 'zh' ? 'zh-CN' : 'en-US')) },
        svgIcon(SVG.caret, 'caret'),
        el('span', { class: 'title' }, dev.name),
        el('span', { class: 'when' }, D.relTime(dev.at)),
        el('span', { class: 'cnt' }, el('span', { class: 'n' }, String(dev.tabs.length))),
        el('span', { class: 'actions' }, actBtn('device-menu', tr('more'), SVG.more)),
      ),
    );
    if (collapsed) continue;
    dev.tabs.forEach((_, i) => out.push(remoteRow(dev, i)));
    if (!dev.tabs.length) out.push(el('div', { class: 'empty', 'data-device': dev.id + '-empty' }, tr('deviceNoTabs')));
    if (dev.skipped) out.push(el('div', { class: 'empty', 'data-device': dev.id + '-more' }, tr('deviceSkipped', dev.skipped)));
  }
  if (!devices.length) out.push(el('div', { class: 'empty' }, tr('noDevices')));
  patchChildren($('#devices'), out);
}

/* ---------- 搜索 ---------- */

/** 收藏所在位置，显示在搜索结果右侧 */
function whereOf(id) {
  const names = [];
  let p = v.parent[id];
  while (state.nodes[p]?.type === 'folder') {
    names.unshift(state.nodes[p].title);
    p = v.parent[p];
  }
  if (p === M.PINNED) return tr('secPinned');
  return names.length ? names.join(' / ') : tr('secSaved');
}

function renderResults() {
  const q = query.toLowerCase();
  const hit = (title, url) => (title || '').toLowerCase().includes(q) || (url || '').toLowerCase().includes(q);
  const all = [];
  for (const t of winTabs) if (hit(tabTitle(t), tabUrl(t))) all.push({ attr: { 'data-tab': String(t.id) }, url: tabUrl(t), title: tabTitle(t), where: tr('secWindow'), rank: 0 });
  for (const n of Object.values(state.nodes)) {
    if (n.type === 'link' && hit(n.title, n.url)) all.push({ attr: { 'data-id': n.id }, url: n.url, title: displayTitle(n), where: whereOf(n.id), rank: 1 });
  }
  for (const dev of devices) {
    dev.tabs.forEach((t, i) => {
      if (hit(t.title, t.url)) all.push({ attr: { 'data-remote': `${dev.id}|${i}` }, url: t.url, title: t.title || hostOf(t.url), where: dev.name, rank: 2 });
    });
  }
  // 标题命中优先，其次本窗口 → 收藏 → 其他电脑
  const tHit = (r) => (r.title.toLowerCase().includes(q) ? 0 : 1);
  results = all.sort((a, b) => tHit(a) - tHit(b) || a.rank - b.rank).slice(0, 60);
  selected = Math.min(selected, Math.max(results.length - 1, 0));
  $('#result-count').textContent = results.length ? String(results.length) : '';
  const rows = results.map((r, i) =>
    el(
      'div',
      { class: 'row link' + (r.rank === 1 ? openCls(state.nodes[r.attr['data-id']]) : r.rank === 2 && winUrls.has(M.normUrl(r.url)) ? ' open' : '') + (i === selected ? ' selected' : ''), title: r.url, ...r.attr },
      favImg(r.url, 'fav', 32, r.title),
      el('span', { class: 'title' }, r.title),
      el('span', { class: 'where' }, r.where),
    ),
  );
  if (!rows.length) rows.push(el('div', { class: 'empty' }, tr('notFound', query)));
  patchChildren($('#results'), rows);
}

function setQuery(q) {
  query = q.trim();
  selected = 0;
  $('#scroll').scrollTop = 0;
  render();
}

/* ---------- 菜单 ---------- */

let lastMenu = { x: 0, y: 0, row: null }; // 上一个菜单的位置：菜单里点「收藏」后，选文件夹的菜单显示在同一个地方
const reshow = (items) => showMenu(lastMenu.x, lastMenu.y, items, lastMenu.row);

function showMenu(x, y, entries, row) {
  lastMenu = { x, y, row };
  const m = $('#menu');
  m.replaceChildren(
    ...entries.map((e) => {
      if (e === '-') return el('hr');
      if (e.heading) return el('div', { class: 'menu-label' }, e.heading);
      if (e.colors) return colorPicker(e.colors);
      const onclick = () => { hideMenu(); e.run(); };
      if (!e.pick) return el('button', { type: 'button', class: e.danger ? 'danger' : '', onclick }, e.label);
      const style = (e.color ? `--fc:var(--c-${e.color});` : '') + (e.depth ? `padding-left:${10 + e.depth * 16}px` : '');
      return el(
        'button',
        { type: 'button', class: 'pick' + (e.current ? ' current' : ''), style: style || null, onclick },
        svgIcon(e.icon, 'menu-ico'),
        el('span', { class: 'menu-text' }, e.label),
        e.current ? el('span', { class: 'menu-cur' }, tr('currentPlace')) : null,
      );
    }),
  );
  m.hidden = false;
  document.querySelectorAll('.menu-open').forEach((r) => r.classList.remove('menu-open'));
  row?.classList.add('menu-open');
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
  m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
}

/** 文件夹和标签组共用 Chrome 的 9 色，文件夹还可以选「无颜色」 */
function colorPicker({ current, label, setColor, allowNone }) {
  const pick = (color) => () => {
    hideMenu();
    setColor(color);
  };
  return el(
    'div',
    { class: 'menu-colors', role: 'group', 'aria-label': label },
    ...M.FOLDER_COLORS.map((c) =>
      el('button', {
        type: 'button',
        class: 'swatch',
        style: `--sw:var(--c-${c})`,
        title: tr('colors')[c],
        'aria-label': tr('colors')[c],
        'aria-pressed': String(current === c),
        onclick: pick(c),
      }),
    ),
    allowNone ? el('button', { type: 'button', class: 'swatch none', title: tr('noColor'), 'aria-label': tr('noColor'), 'aria-pressed': String(!current), onclick: pick(null) }) : null,
  );
}

function hideMenu() {
  if ($('#menu').hidden) return;
  $('#menu').hidden = true;
  document.querySelectorAll('.menu-open').forEach((r) => r.classList.remove('menu-open'));
}

function nodeMenu(id) {
  const n = state.nodes[id];
  const parent = v.parent[id];
  const after = () => v.order[parent].indexOf(id) + 1;
  if (n.type === 'folder') {
    const count = M.countDescendants(v, id);
    return [
      { label: tr('rename'), run: () => startRename(id) },
      { label: tr('newSubfolder'), run: () => newFolder(id) },
      { label: tr('newFolder'), run: () => newFolder(parent, after()) },
      '-',
      { heading: tr('color') },
      { colors: { current: n.color, label: tr('folderColor'), setColor: (color) => op('setColor', { id, color }), allowNone: true } },
      '-',
      { label: tr('deleteFolder', count), danger: true, run: () => removeSaved(id) },
    ];
  }
  const r = savedTab(n);
  const moved = r?.own && M.normUrl(tabUrl(r.tab)) !== M.normUrl(n.url);
  const items = [
    { label: r ? tr('switchToTab') : tr('open'), run: () => openSaved(n) },
    { label: tr('rename'), run: () => startRename(id) },
    moved ? { label: tr('backToOrigin'), run: () => backToOrigin(n) } : null,
    { label: tr('copyLink'), run: () => copyText(n.url) },
    parent === M.PINNED ? { label: tr('unpin'), run: () => op('unpin', { id }) } : { label: tr('pin'), run: () => op('pin', { id }) },
  ];
  if (parent !== M.PINNED) items.push({ label: tr('newFolder'), run: () => newFolder(parent, after()) });
  if (r) items.push({ label: tr('closeTab'), run: () => chrome.tabs.remove(r.tab.id) });
  items.push('-', { label: tr('del'), danger: true, run: () => removeSaved(id) });
  return items.filter(Boolean);
}

function tabMenu(t) {
  const url = tabUrl(t);
  const items = [];
  if (!t.active) items.push({ label: tr('switchToTab'), run: () => activateTab(t) });
  if (topSpot(t)) items.push({ label: moveTopLabel(t), run: () => moveToTop(t) });
  if (t.groupId !== NO_GROUP) items.push({ label: tr('leaveGroup'), run: () => leaveGroup(t) });
  else items.push({ label: tr('addToNewGroup'), run: () => createGroup([t.id]).catch(showOpError) });
  const groups = [...winGroups.values()].filter((g) => g.id !== t.groupId).map((g) => ({
    pick: true, icon: SVG.groupDot, color: g.color, label: g.title || tr('untitledGroup'),
    run: () => chrome.tabs.group({ tabIds: [t.id], groupId: g.id }).catch(showOpError),
  }));
  if (groups.length) items.push({ label: `${tr('addToGroup')} ›`, run: () => reshow([{ heading: tr('addToGroup') }, ...groups]) });
  if (/^(https?|file|ftp):/i.test(url)) {
    items.push({ label: tr('save'), run: () => pickSave(url, t.title, reshow) }, { label: tr('pin'), run: () => saveUrl(url, t.title, M.PINNED) });
  }
  items.push({ label: tr('copyLink'), run: () => copyText(url) }, '-', { label: tr('closeTab'), danger: true, run: () => chrome.tabs.remove(t.id) });
  return items;
}

async function applyToGroupTabs(groupId, apply) {
  try {
    const members = await chrome.tabs.query({ windowId: winId, groupId });
    if (members.length) await apply(members.map((t) => t.id));
  } catch (e) {
    showOpError(e);
  }
}

function groupMenu(g) {
  const locked = lockedGroupIds.has(g.id);
  return [
    { label: tr('renameGroup'), run: () => startRename(g.id) },
    { heading: tr('color') },
    { colors: { current: g.color, label: tr('groupColor'), setColor: (color) => updateGroup(g.id, { color }) } },
    { label: tr(g.collapsed ? 'expandGroup' : 'collapseGroup'), run: () => toggleGroup(g) },
    { label: tr(locked ? 'unlockGroup' : 'lockGroup'), run: () => setGroupLock(g.id, !locked).catch(showOpError) },
    '-',
    { label: tr('ungroup'), run: () => applyToGroupTabs(g.id, (ids) => chrome.tabs.ungroup(ids)) },
    { label: tr('closeGroupTabs'), danger: true, run: () => applyToGroupTabs(g.id, (ids) => chrome.tabs.remove(ids)) },
  ];
}

function remoteMenu(r) {
  const open = winUrls.has(M.normUrl(r.url));
  return [
    { label: open ? tr('switchToTab') : tr('openHere'), run: () => openUrl(r.url) },
    { label: tr('save'), run: () => pickSave(r.url, r.title, reshow) },
    { label: tr('pin'), run: () => saveUrl(r.url, r.title, M.PINNED) },
    { label: tr('copyLink'), run: () => copyText(r.url) },
  ];
}

function deviceMenu(dev) {
  return [
    { heading: tr('deviceHeading', dev.name, D.relTime(dev.at)) },
    {
      label: tr('removeDevice'),
      danger: true,
      run: async () => {
        await op('removeDevice', { id: dev.id });
        showStatus(tr('deviceRemoved', dev.name), 'info', 4000);
      },
    },
  ];
}

/* ---------- 交互事件 ---------- */

/** 点到的是哪一行：{ kind: 'node' | 'tab' | 'group' | 'remote' | 'device', row, ... } */
function targetOf(e) {
  const row = e.target.closest?.('[data-id], [data-tab], [data-group], [data-remote], [data-device]');
  if (!row) return {};
  if (row.dataset.id != null) {
    const node = state.nodes[row.dataset.id];
    return node ? { kind: 'node', row, node } : {};
  }
  if (row.dataset.tab != null) {
    const tab = tabs.find((t) => String(t.id) === row.dataset.tab);
    return tab ? { kind: 'tab', row, tab } : {};
  }
  if (row.dataset.group != null) {
    const group = winGroups.get(Number(row.dataset.group));
    return group ? { kind: 'group', row, group } : {};
  }
  if (row.dataset.remote != null) {
    const [id, i] = row.dataset.remote.split('|');
    const r = devices.find((d) => d.id === id)?.tabs[Number(i)];
    return r ? { kind: 'remote', row, remote: r } : {};
  }
  const dev = devices.find((d) => d.id === row.dataset.device);
  return dev ? { kind: 'device', row, dev } : {};
}

function toggleDevice(id) {
  devCollapsed = { ...devCollapsed, [id]: !devCollapsed[id] };
  if (!devCollapsed[id]) delete devCollapsed[id];
  chrome.storage.local.set({ [DEV_COLLAPSE_KEY]: devCollapsed });
  render();
}

document.addEventListener('click', (e) => {
  // 用事件路径判断：菜单项点了以后可能换出下一级菜单（选文件夹），被点的那个按钮已经不在页面上了
  if (!e.composedPath().includes($('#menu'))) hideMenu();
  if (e.target.closest('input.rename, #settings-pop')) return;
  if (e.target.closest('#new-folder')) {
    if (secCollapsed.saved) toggleSection('saved'); // 收藏区折叠着：先展开，不然新文件夹看不见
    return newFolder();
  }
  const head = e.target.closest('.sec-head[data-sec]');
  if (head) return toggleSection(head.dataset.sec);
  if (e.target.closest('#new-tab')) return chrome.tabs.create({ windowId: winId ?? undefined });
  const t = targetOf(e);
  if (!t.kind) return;
  const act = e.target.closest('[data-act]')?.dataset.act;
  const menuAt = (items) => {
    const r = e.target.getBoundingClientRect();
    showMenu(r.left, r.bottom + 2, items, t.row);
  };
  if (t.kind === 'device') return act === 'device-menu' ? menuAt(deviceMenu(t.dev)) : toggleDevice(t.dev.id);
  if (t.kind === 'group') return act === 'group-menu' ? menuAt(groupMenu(t.group)) : toggleGroup(t.group);
  if (t.kind === 'tab') {
    const url = tabUrl(t.tab);
    if (act === 'top') return moveToTop(t.tab);
    if (act === 'save') return pickSave(url, t.tab.title, menuAt);
    if (act === 'pin') return saveUrl(url, t.tab.title, M.PINNED);
    if (act === 'close') return chrome.tabs.remove(t.tab.id);
    return activateTab(t.tab);
  }
  if (t.kind === 'remote') {
    if (act === 'save') return pickSave(t.remote.url, t.remote.title, menuAt);
    if (act === 'pin') return saveUrl(t.remote.url, t.remote.title, M.PINNED);
    return openUrl(t.remote.url);
  }
  const node = t.node;
  if (act === 'menu') return menuAt(nodeMenu(node.id));
  if (act === 'close-tab') {
    const x = savedTab(node);
    if (x) chrome.tabs.remove(x.tab.id);
    return;
  }
  if (node.type === 'folder') return op('setCollapsed', { id: node.id, collapsed: !node.collapsed });
  return openSaved(node);
});

document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('input')) return;
  e.preventDefault();
  const t = targetOf(e);
  const at = (items) => showMenu(e.clientX, e.clientY, items, t.row);
  if (t.kind === 'node') at(nodeMenu(t.node.id));
  else if (t.kind === 'tab') at(tabMenu(t.tab));
  else if (t.kind === 'group') at(groupMenu(t.group));
  else if (t.kind === 'remote') at(remoteMenu(t.remote));
  else if (t.kind === 'device') at(deviceMenu(t.dev));
  else if (e.target.closest('#saved-section')) showMenu(e.clientX, e.clientY, [{ label: tr('newFolder'), run: () => newFolder() }]);
  else hideMenu();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return hideMenu();
  // 键盘：聚焦在置顶格子、区块标题上按回车或空格，和点击一样
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.tile, .sec-head[data-sec]')) {
    e.preventDefault();
    e.target.click();
  }
});

/* ---------- 区块折叠 ---------- */

let secCollapsed = {};

function applySections() {
  for (const h of document.querySelectorAll('.sec-head[data-sec]')) {
    const off = !!secCollapsed[h.dataset.sec];
    h.closest('.section').classList.toggle('sec-collapsed', off);
    h.setAttribute('aria-expanded', String(!off));
  }
}

function toggleSection(key) {
  secCollapsed = { ...secCollapsed, [key]: !secCollapsed[key] };
  if (!secCollapsed[key]) delete secCollapsed[key];
  chrome.storage.local.set({ [SEC_KEY]: secCollapsed });
  applySections();
}

/** 搜索结果里按回车 */
function openResult(r) {
  const tid = r.attr['data-tab'];
  if (tid != null) {
    const t = tabs.find((x) => String(x.id) === tid);
    if (t) return activateTab(t);
  }
  const nid = r.attr['data-id'];
  if (nid != null && state.nodes[nid]) return openSaved(state.nodes[nid]);
  return openUrl(r.url);
}

const searchInput = $('#search');
searchInput.addEventListener('input', () => setQuery(searchInput.value));
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.stopPropagation();
    if (searchInput.value) {
      searchInput.value = '';
      setQuery('');
    } else searchInput.blur();
    return;
  }
  if (!query || !results.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
    renderResults();
    document.querySelector('#results .row.selected')?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    openResult(results[selected]);
  }
});
window.addEventListener('blur', hideMenu);

/* ---------- 拖拽 ---------- */
// 收藏 ↔ 收藏：移动书签；标签 / 其他电脑的网页 → 收藏、置顶：新建书签（标签照常开着）；
// 这个窗口里上下拖：移动真实标签，放到组内就加入组；收藏 / 其他电脑的网页 → 这个窗口：在那个位置打开。
// 放到未分组标签的中段会建组。拖组头时整组移动，只能落在组外。

const dropLine = () => $('#drop-line');
const dropInMiddle = (ratio) => ratio > 0.28 && ratio < 0.72;

function clearDropMarks() {
  document.querySelectorAll('.drop-before, .drop-after, .drop-into, .drop-zone').forEach((x) => x.classList.remove('drop-before', 'drop-after', 'drop-into', 'drop-zone'));
  const line = dropLine();
  if (line) line.hidden = true;
}

function showInsertLine(target, after, horizontal = false) {
  const line = dropLine();
  if (!line || !target) return;
  const r = target.getBoundingClientRect();
  line.hidden = false;
  if (horizontal) {
    line.className = 'drop-line horizontal';
    Object.assign(line.style, { left: (after ? r.right - 1 : r.left - 1) + 'px', top: r.top + 'px', width: '2px', height: r.height + 'px' });
  } else {
    line.className = 'drop-line';
    Object.assign(line.style, { left: r.left + 'px', width: r.width + 'px', height: '2px', top: (after ? r.bottom - 1 : r.top - 1) + 'px' });
  }
}

/** 正在拖的东西是网址（标签、其他电脑的网页、收藏里的链接）时返回 { url, title } */
function dragLink() {
  if (!drag) return null;
  if (drag.kind === 'remote') return { url: drag.url, title: drag.title };
  if (drag.kind === 'tab') {
    const t = tabs.find((x) => x.id === drag.tabId);
    return t ? { url: tabUrl(t), title: t.title } : null;
  }
  const n = drag.kind === 'node' ? state.nodes[drag.id] : null;
  return n?.type === 'link' ? { url: n.url, title: n.title } : null;
}

/**
 * 返回放下的位置或 null：
 *   { zone: 'window', anchorId: 目标标签 id（没有 = 末尾）, groupId, el, cls, after? }
 *   { zone: 'saved', parent, index: 移动前目标列表里的下标, el, cls, after?, horizontal? }
 */
function dropTarget(e) {
  if (!drag) return null;
  const under = document.elementFromPoint(e.clientX, e.clientY) || e.target;
  if (!under || under.closest?.('#menu, #drop-line, .side-footer, #status, #devices-section')) return null;
  const link = dragLink();
  const dragNode = drag.kind === 'node' ? state.nodes[drag.id] : null;
  const isFolder = dragNode?.type === 'folder';

  // 这个窗口
  if (under.closest('#window-section')) {
    const movingGroup = drag.kind === 'group';
    if (!link && !movingGroup) return null;
    const source = drag.kind === 'tab' ? winTabs.find((t) => t.id === drag.tabId) : null;
    if (drag.kind === 'tab' && !source) return null;
    const row = under.closest('#tabs .row.tab[data-tab], #tabs .row.group-head[data-group]');
    if (!row) {
      if (under.closest('.group-well')) return null;
      if (movingGroup && (!under.closest('.sec-inner') || e.clientY < $('#tabs').lastElementChild?.getBoundingClientRect().bottom)) return null;
      return { zone: 'window', groupId: NO_GROUP, el: $('#tabs'), cls: 'drop-zone' };
    }
    const r = row.getBoundingClientRect();
    const ratio = (e.clientY - r.top) / Math.max(r.height, 1);
    const after = ratio >= 0.5;
    const spot = { zone: 'window', el: row, cls: after ? 'drop-after' : 'drop-before', after };
    if (row.dataset.group != null) {
      const groupId = Number(row.dataset.group);
      if (movingGroup) {
        if (groupId === drag.groupId || dropInMiddle(ratio)) return null;
        return { ...spot, anchorGroupId: groupId, afterAnchor: after };
      }
      if (source?.pinned && after) return null;
      const first = winTabs.find((t) => t.groupId === groupId && (after || t.id !== source?.id));
      const anchorId = first?.id ?? (source?.groupId === groupId ? source.id : null);
      if (anchorId == null || (after && anchorId === source?.id)) return null;
      // 上下沿的提示线都相对组头画，实际位置都在组的第一个成员前。
      return { ...spot, anchorId, groupId: after ? groupId : NO_GROUP };
    }
    const target = winTabs.find((t) => String(t.id) === row.dataset.tab);
    if (!target || target.id === source?.id) return null;
    if (movingGroup) {
      if (target.groupId !== NO_GROUP || dropInMiddle(ratio)) return null;
      if (target.pinned && (!after || winTabs.some((t) => t.pinned && t.index > target.index))) return null;
      return { ...spot, anchorId: target.id, afterAnchor: after };
    }
    const group = winGroups.get(target.groupId);
    if (group?.collapsed || (source?.pinned && target.groupId !== NO_GROUP)) return null;
    if (target.groupId === NO_GROUP && !target.pinned && !source?.pinned && dropInMiddle(ratio)) {
      return { ...spot, anchorId: target.id, intoNewGroup: true, cls: 'drop-into' };
    }
    return { ...spot, anchorId: target.id, groupId: target.groupId, afterAnchor: after };
  }

  if (drag.kind !== 'node' && !link) return null;
  const valid = (parent) => !(isFolder && (parent === M.PINNED || M.isInside(v, parent, drag.id)));
  const self = (id) => drag.kind === 'node' && id === drag.id;

  // 文件夹的空白处 / 子容器 → 放进文件夹
  const well = under.closest('.folder-well[data-folder]');
  if (well && !under.closest('.row[data-id], .tile[data-id]')) {
    const id = well.dataset.folder;
    if (self(id)) return null;
    return valid(id) ? { zone: 'saved', parent: id, index: null, el: well, cls: 'drop-into' } : null;
  }

  const row = under.closest('#saved .row[data-id], #pinned .tile[data-id]');
  if (row) {
    const id = row.dataset.id;
    const n = state.nodes[id];
    if (self(id) || !n) return null;
    const r = row.getBoundingClientRect();
    const parent = v.parent[id];
    const idx = v.order[parent].indexOf(id);
    if (row.classList.contains('tile')) {
      if (isFolder) return null;
      const after = e.clientX > r.left + r.width / 2;
      return { zone: 'saved', parent, index: idx + (after ? 1 : 0), el: row, cls: after ? 'drop-after' : 'drop-before', after, horizontal: true };
    }
    const ratio = (e.clientY - r.top) / Math.max(r.height, 1);
    // 文件夹中段：放进去；上下沿：同级重排
    if (n.type === 'folder' && dropInMiddle(ratio)) {
      return valid(id) ? { zone: 'saved', parent: id, index: null, el: row, cls: 'drop-into' } : null;
    }
    const after = ratio >= 0.5;
    return valid(parent) ? { zone: 'saved', parent, index: idx + (after ? 1 : 0), el: row, cls: after ? 'drop-after' : 'drop-before', after } : null;
  }

  if (under.closest('#pinned-section')) {
    return valid(M.PINNED) ? { zone: 'saved', parent: M.PINNED, index: null, el: $('#pinned'), cls: 'drop-zone' } : null;
  }
  if (under.closest('#saved-section')) return { zone: 'saved', parent: M.ROOT, index: null, el: $('#saved'), cls: 'drop-zone' };
  return null;
}

function markDrop(t) {
  clearDropMarks();
  if (!t) return;
  t.el.classList.add(t.cls);
  if (t.cls === 'drop-before' || t.cls === 'drop-after') showInsertLine(t.el, !!t.after, !!t.horizontal);
}

function moveNextTo(tab, anchor, after) {
  if (anchor?.id === tab.id) return tab;
  const boundary = anchor ? anchor.index + Number(after) : -1;
  // tabs.move 的下标是移动后的位置，先扣掉原来在前面的自己。
  const index = boundary - Number(boundary >= 0 && tab.index < boundary);
  return index === tab.index ? tab : chrome.tabs.move(tab.id, { index, windowId: tab.windowId });
}

async function dropInWindow(d, link, { anchorId, anchorGroupId, afterAnchor = false, groupId, intoNewGroup }) {
  const read = async () => (await chrome.tabs.query({ windowId: winId })).sort((a, b) => a.index - b.index);
  let current = await read();
  let tab = current.find((t) => t.id === d.tabId);
  let anchor = current.find((t) => t.id === anchorId);
  if ((d.kind === 'tab' && !tab) || (anchorId != null && !anchor)) return;
  if (d.kind === 'group') {
    if (anchorGroupId != null) {
      const matches = (t) => t.groupId === anchorGroupId;
      anchor = afterAnchor ? current.findLast(matches) : current.find(matches);
      if (!anchor) return;
    } else if (anchor && anchor.groupId !== NO_GROUP) return;
    const members = current.filter((t) => t.groupId === d.groupId);
    if (!members.length) return;
    const boundary = anchor ? anchor.index + Number(afterAnchor) : -1;
    if (boundary >= 0 && current.some((t) => t.pinned && t.index >= boundary)) return;
    // 组向后移时，原来占的位置会腾出来，目标下标要扣掉整组的长度。
    const index = boundary - (members[0].index < boundary ? members.length : 0);
    if (index !== members[0].index) await chrome.tabGroups.move(d.groupId, { index });
    return;
  }
  if (intoNewGroup) {
    if (anchor.pinned || anchor.groupId !== NO_GROUP || tab?.pinned) return;
    const index = anchor.index - Number(!!tab && tab.index < anchor.index);
    if (!tab) tab = await chrome.tabs.create({ url: link.url, windowId: winId, active: false });
    await createGroup([tab.id, anchor.id], index);
    return;
  }
  if (groupId !== NO_GROUP && (tab?.pinned || anchor?.groupId !== groupId)) return;
  if (tab) {
    if (groupId === NO_GROUP && tab.groupId !== NO_GROUP) {
      await chrome.tabs.ungroup(tab.id);
      current = await read();
      tab = current.find((t) => t.id === d.tabId);
      anchor = current.find((t) => t.id === anchorId);
      if (!tab || (anchorId != null && !anchor)) return;
    }
    tab = await moveNextTo(tab, anchor, afterAnchor);
  } else {
    const index = anchor ? anchor.index + Number(afterAnchor) : undefined;
    tab = await chrome.tabs.create({ url: link.url, windowId: winId ?? undefined, index, active: true });
  }
  if (groupId === NO_GROUP) {
    if (tab.groupId !== NO_GROUP) await chrome.tabs.ungroup(tab.id);
    return;
  }
  await chrome.tabs.group({ tabIds: tab.id, groupId });
  // 加组时 Chrome 可能再挪一次，目标行的位置也要重新读。
  current = await read();
  const grouped = current.find((t) => t.id === tab.id);
  anchor = current.find((t) => t.id === anchorId);
  if (grouped?.groupId === groupId && anchor?.groupId === groupId) await moveNextTo(grouped, anchor, afterAnchor);
}

document.addEventListener('dragstart', (e) => {
  if (e.target.closest?.('button, input, a, [data-act]')) {
    e.preventDefault(); // 操作按钮不启动拖拽
    return;
  }
  const t = targetOf(e);
  if (!t.kind || t.kind === 'device' || renaming != null) return e.preventDefault();
  let text = '';
  if (t.kind === 'node') {
    drag = { kind: 'node', id: t.node.id };
    text = t.node.url || t.node.title;
  } else if (t.kind === 'tab') {
    drag = { kind: 'tab', tabId: t.tab.id };
    text = tabUrl(t.tab);
  } else if (t.kind === 'group') {
    drag = { kind: 'group', groupId: t.group.id };
    text = t.group.title;
  } else {
    drag = { kind: 'remote', url: t.remote.url, title: t.remote.title };
    text = t.remote.url;
  }
  e.dataTransfer.effectAllowed = 'copyMove';
  e.dataTransfer.setData('text/plain', text || 'move');
  const row = t.row;
  const ghost = row.cloneNode(true);
  Object.assign(ghost.style, { width: row.offsetWidth + 'px', position: 'absolute', top: '-9999px', opacity: '0.9' });
  if (t.kind === 'group') ghost.style.setProperty('--fc', `var(--c-${t.group.color})`);
  document.body.appendChild(ghost);
  e.dataTransfer.setDragImage(ghost, 16, 16);
  setTimeout(() => ghost.remove(), 0);
  row.classList.add('dragging');
  document.body.classList.add('is-dragging');
  hideMenu();
});

document.addEventListener('dragover', (e) => {
  const t = dropTarget(e);
  if (!t) return clearDropMarks();
  e.preventDefault();
  e.dataTransfer.dropEffect = drag.kind === 'group' || (drag.kind === 'node' && t.zone === 'saved') ? 'move' : 'copy';
  markDrop(t);
});

document.addEventListener('drop', async (e) => {
  const t = dropTarget(e);
  clearDropMarks();
  if (!t || !drag) return;
  e.preventDefault();
  const d = drag;
  const link = dragLink();
  drag = null;
  document.body.classList.remove('is-dragging');
  try {
    if (t.zone === 'saved') {
      if (d.kind === 'node') op('move', { id: d.id, parent: t.parent, index: t.index });
      else saveUrl(link.url, link.title, t.parent, t.index, true);
    } else {
      await dropInWindow(d, link, t);
    }
  } catch (err) {
    console.warn('[side-pocket] 拖拽操作失败', err);
    showOpError(err);
  }
});

document.addEventListener('dragend', () => {
  drag = null;
  clearDropMarks();
  document.body.classList.remove('is-dragging');
  document.querySelectorAll('.dragging').forEach((x) => x.classList.remove('dragging'));
});

/* ---------- 监听 ---------- */

for (const ev of ['onCreated', 'onRemoved', 'onUpdated', 'onActivated', 'onMoved', 'onAttached', 'onDetached', 'onReplaced']) {
  chrome.tabs[ev].addListener(() => refreshSoon('tabs'));
}

for (const ev of ['onCreated', 'onUpdated', 'onRemoved', 'onMoved']) {
  chrome.tabGroups[ev].addListener(() => refreshSoon('tabs'));
}

// 书签变了（包括在 Chrome 书签管理器里改的、从别的电脑同步来的）
for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
  chrome.bookmarks[ev]?.addListener(() => refreshSoon('saved'));
}

chrome.storage.onChanged.addListener((changes, area) => {
  const keys = Object.keys(changes);
  if (area === 'sync' && keys.includes(B.COLOR_KEY)) refreshSoon('saved', 150);
  if (area === 'sync' && keys.some((k) => k.startsWith(D.META) || k.startsWith(D.CHUNK))) refreshSoon('devices', 150);
  if (area === 'local' && changes[B.COLLAPSE_KEY]) refreshSoon('saved');
  if (area === 'local' && changes[SEC_KEY]) {
    secCollapsed = changes[SEC_KEY].newValue || {};
    applySections();
  }
});

chrome.storage.session.onChanged.addListener((changes) => {
  if (winId != null && (changes[C.keyOf(winId)] || changes[O.LOCKED_GROUPS_KEY])) refreshSoon('tabs', 30);
  if (changes[D.VIEW_KEY]) showSync(changes[D.VIEW_KEY].newValue?.status);
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && stale) refresh();
});

// 「3 分钟前」这类时间每分钟更新一次
setInterval(() => {
  if (!document.hidden && !query && devices.length && !drag) renderDevices();
}, 60e3);

/* ---------- 语言 ---------- */

let langPref = ''; // 设置里选的语言：'' = 跟随浏览器

/** 把页面上写死的文字（区块标题、设置里的说明等）换成当前语言 */
function applyI18n() {
  document.documentElement.lang = getLang() === 'zh' ? 'zh-CN' : 'en';
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = tr(e.dataset.i18n);
  for (const e of document.querySelectorAll('[data-i18n-ph]')) e.placeholder = tr(e.dataset.i18nPh);
  for (const e of document.querySelectorAll('[data-i18n-label]')) e.setAttribute('aria-label', tr(e.dataset.i18nLabel));
  for (const e of document.querySelectorAll('[data-i18n-title]')) {
    e.title = tr(e.dataset.i18nTitle);
    e.setAttribute('aria-label', e.title);
  }
  $('#pinned').dataset.empty = tr('pinnedEmpty');
}

/* ---------- 外观：字体、粗细、字号 ---------- */
// 只存在这台电脑（storage.local）：每台电脑装的字体不一样。样式里用 --ff-user / --fw / --fw-strong 和 data-size。

const FONT_KEY = 'ui.font'; // { family: 字体名（'' = 跟随系统）, weight: 普通文字粗细, strong: 强调文字粗细, size: 's' | 'm' | 'l' }
const WEIGHTS = [300, 400, 500];
const STRONGS = [400, 500, 600, 700];
const SIZES = ['s', 'm', 'l'];
let look = { family: '', weight: 400, strong: 500, size: 'm' };
let fontList = null; // 这台电脑已安装的字体，打开设置时才读

function cleanLook(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  return {
    family: typeof o.family === 'string' ? o.family.replace(/["'\\;{}<>]/g, '').trim().slice(0, 100) : '',
    weight: WEIGHTS.includes(o.weight) ? o.weight : 400,
    strong: STRONGS.includes(o.strong) ? o.strong : 500,
    size: SIZES.includes(o.size) ? o.size : 'm',
  };
}

function applyLook(raw) {
  look = cleanLook(raw);
  const root = document.documentElement;
  if (look.family) root.style.setProperty('--ff-user', `"${look.family}"`);
  else root.style.removeProperty('--ff-user');
  root.style.setProperty('--fw', String(look.weight));
  root.style.setProperty('--fw-strong', String(look.strong));
  root.dataset.size = look.size;
}

function saveLook(patch) {
  applyLook({ ...look, ...patch });
  chrome.storage.local.set({ [FONT_KEY]: look });
}

/** 设置里「外观」那几个下拉框：选项的文字跟着语言走，选中的是当前值 */
async function fillLookUi() {
  const opt = (value, label) => el('option', { value: String(value) }, label);
  const fill = (sel, options, cur) => {
    $(sel).replaceChildren(...options);
    $(sel).value = String(cur);
  };
  fill('#font-weight', WEIGHTS.map((w) => opt(w, tr('weights')[w])), look.weight);
  fill('#font-strong', STRONGS.map((w) => opt(w, tr('weights')[w])), look.strong);
  fill('#font-size', SIZES.map((k) => opt(k, tr('sizes')[k])), look.size);
  fill('#lang', [opt('', tr('langAuto')), opt('zh', '中文'), opt('en', 'English')], langPref);
  if (!fontList) fontList = (await chrome.fontSettings?.getFontList?.().catch(() => null)) || [];
  const fonts = fontList.map((f) => [f.fontId, f.displayName || f.fontId]);
  if (look.family && !fonts.some(([id]) => id === look.family)) fonts.unshift([look.family, look.family]);
  fill('#font-family', [opt('', tr('fontSystem')), ...fonts.map(([id, name]) => opt(id, name))], look.family);
}

const SEARCH_KEY = 'ui.showSearch'; // storage.local：false = 不显示顶部的搜索框（默认显示）

function applySearchBar(show) {
  $('.top-bar').hidden = !show;
  $('#show-search').checked = show;
  if (!show && query) {
    searchInput.value = '';
    setQuery('');
  }
}

function setupLookUi() {
  $('#show-search').addEventListener('change', (e) => {
    if (e.target.checked) chrome.storage.local.remove(SEARCH_KEY);
    else chrome.storage.local.set({ [SEARCH_KEY]: false });
  });
  $('#font-family').addEventListener('change', (e) => saveLook({ family: e.target.value }));
  $('#font-weight').addEventListener('change', (e) => saveLook({ weight: Number(e.target.value) }));
  $('#font-strong').addEventListener('change', (e) => saveLook({ strong: Number(e.target.value) }));
  $('#font-size').addEventListener('change', (e) => saveLook({ size: e.target.value }));
  $('#reset-look').addEventListener('click', async () => {
    applyLook(null);
    await chrome.storage.local.remove(FONT_KEY);
    fillLookUi();
  });
  // 换语言：存下来，下面的 storage 监听负责让这个窗口和别的窗口的侧栏、后台都换过去
  $('#lang').addEventListener('change', (e) => {
    if (e.target.value) chrome.storage.local.set({ [LANG_KEY]: e.target.value });
    else chrome.storage.local.remove(LANG_KEY);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[SEARCH_KEY]) applySearchBar(changes[SEARCH_KEY].newValue !== false);
    if (changes[FONT_KEY]) {
      applyLook(changes[FONT_KEY].newValue);
      if (!$('#settings-pop').hidden) fillLookUi();
    }
    if (changes[LANG_KEY]) {
      langPref = changes[LANG_KEY].newValue || '';
      setLang(langPref);
      applyI18n();
      showSync(syncStatus);
      render();
      if (!$('#settings-pop').hidden) refreshSettingsUi();
    }
  });
}

/* ---------- 整理标签 ---------- */

let aiConfig;
let aiSave;
let organizing = false;
const aiBaseInput = $('#ai-url');
const aiKeyInput = $('#ai-key');
const aiModelInput = $('#ai-model');
const organizeButton = $('#organize');
const pendingPermissions = new Map();

function fillAiUi(config) {
  const previous = aiConfig;
  aiConfig = config || {};
  for (const [input, field] of [[aiBaseInput, 'base'], [aiKeyInput, 'key'], [aiModelInput, 'model']]) {
    if (document.activeElement !== input && (!previous || previous[field] !== aiConfig[field])) input.value = aiConfig[field] || '';
  }
}

function saveAiConfig(patch) {
  // useFolders、folderColors 是 0.13 开发版的旧开关，现在同名配色固定开启，保存时顺手丢掉。
  const { useFolders, folderColors, ...rest } = aiConfig || {};
  aiConfig = { base: '', key: '', model: '', ...rest, ...patch };
  aiSave = chrome.storage.local.set({ [O.AI_KEY]: aiConfig });
  return aiSave;
}

// Chrome 会跳过已授权的地址。这里直接在手势里 request，不能先等 storage.get 或 permissions.contains。
async function requestAiPermission(base, { notify = true } = {}) {
  const origin = new URL(base).origin;
  let pending = pendingPermissions.get(origin);
  if (!pending) {
    pending = chrome.permissions.request(O.aiPermission(base)).catch(() => false).finally(() => pendingPermissions.delete(origin));
    pendingPermissions.set(origin, pending);
  }
  if (await pending) return true;
  if (notify) showStatus(tr('aiNoPermission', origin), 'warn', 6000);
  return false;
}

async function aiOp(op, args) {
  const r = await chrome.runtime.sendMessage({ type: 'side-pocket:organize', op, args });
  if (!r?.ok) throw new Error(r?.error || tr('noResponse'));
  return r.result;
}

async function undoOrganize() {
  try {
    const result = await aiOp('aiUndo', { windowId: winId });
    if (!result) return showStatus(tr('aiUndoGone'), 'warn', 3500);
    if (result.stale) return showStatus(tr('aiUndoStale'), 'warn', 4000);
    showStatus(result.reopened ? tr('aiReopened', result.reopened) : tr('aiRestored'), 'info', 2500);
  } catch (e) {
    showOpError(e);
  } finally {
    refreshSoon('tabs');
  }
}

const pickOrganizeTabs = (tabs, locked) => O.pickTabs(tabs).filter((t) => !locked.has(t.groupId));

// 保留已有组时，重复标签里也只关组外的。
function organizeDuplicates(tabs, mode) {
  const duplicates = O.findDuplicates(tabs);
  return mode === 'merge' ? duplicates.filter((id) => tabs.find((t) => t.id === id).groupId === NO_GROUP) : duplicates;
}

async function organizeTabs(mode = 'merge', closeIds = [], { useModel = !!aiConfig.key } = {}) {
  if (organizing) return;
  organizing = true;
  organizeButton.disabled = true;
  const list = $('#tabs');
  let resumeTimer;
  let slowTimer;
  let cancelled = false;
  let closedTabs = [];
  try {
    // 只按网站整理时不碰接口地址：地址填错了也不该挡住本地分组。
    let base;
    if (useModel) {
      base = O.normalizeBase(aiBaseInput.value.trim() || O.DEFAULT_BASE);
      const saving = aiSave;
      if (!(await requestAiPermission(base))) return;
      await saving;
    }

    const locked = new Set(lockedGroupIds);
    const current = await chrome.tabs.query({ windowId: winId });
    const tabs = pickOrganizeTabs(current.filter((t) => !isSelf(t)), locked);
    if (tabs.length < O.MIN_MODEL_GROUP) return showStatus(tr('aiTooFew'), 'info', 3500);
    // 提示出现以后标签可能关掉或跳转，只关仍然参与且仍然重复的项。
    const confirmed = closeIds.length ? new Set(organizeDuplicates(tabs, mode).filter((id) => closeIds.includes(id))) : new Set();
    const orderBeforeClose = confirmed.size ? [...current].sort((a, b) => a.index - b.index).map((t) => t.id) : undefined;
    closedTabs = (await Promise.all(tabs.filter((t) => confirmed.has(t.id)).map(async ({ id, url, index, groupId }) => {
      try {
        await chrome.tabs.remove(id);
        return { id, url, index, groupId, pinned: false };
      } catch {
        return null; // 点下去时已经关了的标签，不算这次操作关掉的。
      }
    }))).filter(Boolean);
    const closed = new Set(closedTabs.map((t) => t.id));
    const remaining = tabs.filter((t) => !closed.has(t.id));
    // 文件夹名只在本机用来配色，不发给模型。
    const folders = Object.values(state.nodes)
      .filter((n) => n.type === 'folder').map(({ title, color }) => ({ title, color }));
    // Chrome 会在写组的每一步发事件。等整批写完，再一次性换成最新的列表。
    tabsRefreshPaused = true;
    tabReadVersion++; // 丢掉暂停前还在路上的读取
    dirty.add('tabs');
    resumeTimer = setTimeout(() => {
      tabsRefreshPaused = false;
      refreshSoon('tabs', 0);
    }, 160_000);
    list.inert = true;
    // 等久了说明原因并让用户能取消：快慢取决于模型，不是卡住了。
    if (useModel) slowTimer = setTimeout(() => showStatus(tr('aiSlow'), 'info', 0, { label: tr('aiCancel'), run: () => {
      cancelled = true;
      aiOp('aiCancel', { windowId: winId }).catch(() => {});
    } }), O.SLOW_HINT_MS);
    if (secCollapsed.window) toggleSection('window');
    $('#window-section > .sec-head').scrollIntoView({ block: 'start', behavior: Motion.reduce ? 'auto' : 'smooth' });
    organizeMotion.begin(tr('aiWorking', remaining.length));
    const result = await aiOp('aiOrganize', { base, windowId: winId, tabs: remaining, folders, lang: getLang(), mode,
      lockedGroupIds: [...locked], closedTabs, orderBeforeClose, useModel });
    await refresh({ organizeResult: true }).catch((e) => console.warn('[side-pocket] 整理后读取标签失败', e));
    // 三项都是 0 时什么都没动，撤销按钮没有意义；关过重复标签的除外，撤销能把它们开回来。
    const changed = result.groups || result.ungrouped || result.added || closedTabs.length;
    organizeMotion.showResult(tr('aiDone', result.groups, result.ungrouped, result.added), { undo: !!changed });
    if (result.dropped) showStatus(tr('aiTooMany', result.dropped, O.MAX_ORGANIZE_TABS), 'info', 6000);
    else if (!result.usedModel && !aiConfig.key && result.ungrouped) showStatus(tr('aiNoKeyHint'), 'info', 8000, { label: tr('aiGoSettings'), run: openAiSettings });
    else if (result.ungrouped * 2 > result.participating) showStatus(tr('aiManyLeft', result.ungrouped), 'info', 6000);
  } catch (e) {
    organizeMotion.showResult(cancelled ? tr('aiCancelled') : tr('aiFailed', e.message), { failed: true, undo: closedTabs.length > 0 });
  } finally {
    clearTimeout(resumeTimer);
    clearTimeout(slowTimer);
    if ($('#status .status-text')?.textContent === tr('aiSlow')) $('#status').hidden = true;
    tabsRefreshPaused = false;
    organizing = false;
    organizeButton.disabled = false;
    list.inert = false;
    if (dirty.size) refreshSoon([...dirty]);
  }
}

function openAiSettings() {
  setAiFold(false);
  setSettingsOpen(true);
  aiKeyInput.focus();
}

// 没填 key 时只按网站分组，不联网。
function startOrganize(mode, { useModel = !!aiConfig.key } = {}) {
  if (document.documentElement.classList.contains('booting')) return;
  setSettingsOpen(false);
  hideMenu();
  const tabs = pickOrganizeTabs(winTabs, lockedGroupIds);
  if (tabs.length < O.MIN_MODEL_GROUP) return showStatus(tr('aiTooFew'), 'info', 3500);
  const duplicates = organizeDuplicates(tabs, mode);
  if (duplicates.length) return showStatus(tr('aiDuplicates', duplicates.length), 'info', 20000, [
    { label: tr('aiCloseDuplicates'), run: () => organizeTabs(mode, duplicates, { useModel }) },
    { label: tr('aiKeepDuplicates'), run: () => organizeTabs(mode, [], { useModel }) },
  ]);
  organizeTabs(mode, [], { useModel });
}

function setupAiUi() {
  const test = $('#ai-test');
  let testReset;
  const setTestLabel = (key) => {
    test.dataset.i18n = key; // 切换语言时，也翻译当前状态而不是改回默认文案。
    test.textContent = tr(key);
    test.classList.toggle('test-ok', key === 'aiTestOk');
  };
  for (const input of [aiBaseInput, aiKeyInput, aiModelInput]) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) input.blur();
      e.stopPropagation();
    });
  }
  aiBaseInput.addEventListener('blur', async () => {
    const value = aiBaseInput.value.trim();
    if (value === (aiConfig.base || '')) return;
    try {
      const base = value ? O.normalizeBase(value) : '';
      aiBaseInput.value = base;
      const permission = base && requestAiPermission(base);
      await saveAiConfig({ base });
      await permission;
    } catch (e) {
      showStatus(e.message, 'warn', 6000);
    }
  });
  for (const [input, field] of [[aiKeyInput, 'key'], [aiModelInput, 'model']]) {
    input.addEventListener('blur', () => {
      input.value = input.value.trim();
      if (input.value !== (aiConfig[field] || '')) saveAiConfig({ [field]: input.value }).catch(showOpError);
    });
  }
  chrome.storage.local.onChanged.addListener((changes) => {
    if (changes[O.AI_KEY]) fillAiUi(changes[O.AI_KEY].newValue);
  });

  test.addEventListener('click', async () => {
    if (!aiConfig.key) return showStatus(tr('aiMissingKey'), 'warn', 5000);
    clearTimeout(testReset);
    test.disabled = true;
    setTestLabel('aiTesting');
    try {
      const base = O.normalizeBase(aiBaseInput.value.trim() || O.DEFAULT_BASE);
      const saving = aiSave;
      if (!(await requestAiPermission(base, { notify: false }))) throw new Error(tr('aiNoPermission', new URL(base).origin));
      await saving;
      const answer = await aiOp('aiTest', { base });
      organizeMotion.showResult(answer || tr('aiConnected'), { undo: false });
      setTestLabel('aiTestOk');
      testReset = setTimeout(() => setTestLabel('aiTest'), 2000);
    } catch (e) {
      const status = e.message.match(/^HTTP \d+：/)?.[0] || '';
      organizeMotion.showResult(tr('aiTestFailed', status + [...e.message.slice(status.length)].slice(0, 80).join('')), { failed: true, undo: false, tone: 'danger' });
      setTestLabel('aiTest');
    } finally {
      test.disabled = false;
    }
  });

  organizeButton.addEventListener('click', (e) => {
    e.stopPropagation();
    organizeMotion.pressWand();
    startOrganize('merge');
  });
  organizeMotion.undoButton.addEventListener('click', (e) => {
    e.stopPropagation();
    organizeMotion.hideResult();
    undoOrganize();
  });
  organizeButton.addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (organizing) return;
    setSettingsOpen(false);
    const undoState = await aiOp('aiCanUndo', { windowId: winId }).catch(() => 'none');
    if (organizing) return; // 查询期间开始了整理
    showMenu(e.clientX, e.clientY, [
      { label: tr('organizeMerge'), run: () => startOrganize('merge') },
      { label: tr('organizeRebuild'), run: () => startOrganize('rebuild') },
      ...(aiConfig.key ? [{ label: tr('organizeBySite'), run: () => startOrganize('merge', { useModel: false }) }] : []),
      ...(undoState === 'ok' ? [{ label: tr('organizeUndoLast'), run: () => { organizeMotion.hideResult(); undoOrganize(); } }] : []),
      ...(undoState === 'stale' ? [{ label: tr('organizeUndoStale'), run: () => showStatus(tr('aiUndoStale'), 'warn', 4000) }] : []),
    ]);
  });
}

/* ---------- 设置 ---------- */

function setAiFold(folded, { save = true } = {}) {
  const fold = $('#ai-fold');
  const expanded = String(!folded);
  if (fold.getAttribute('aria-expanded') === expanded) return;
  fold.setAttribute('aria-expanded', expanded);
  $('#ai-settings').classList.toggle('sec-collapsed', folded);
  const body = $('#ai-body');
  // 收起时立刻禁止交互；内容高度收完以后才隐藏。
  body.inert = folded;
  body.firstElementChild.hidden = folded;
  if (save) chrome.storage.local.set({ [AI_FOLD_KEY]: folded }).catch(showOpError);
}

/** 设置里显示当前快捷键和这台电脑的名字 */
async function refreshSettingsUi() {
  fillLookUi();
  // 侧边栏现在在哪一边（Chrome 140 起才读得到；读不到就不显示这一句）
  const side = (await chrome.sidePanel.getLayout?.().catch(() => null))?.side;
  $('#side-now').textContent = side === 'left' || side === 'right' ? tr('sidePosNow', side === 'left') : '';
  const [cmds, info] = await Promise.all([
    chrome.commands.getAll().catch(() => []),
    chrome.runtime.sendMessage({ type: 'side-pocket:info' }).catch(() => null),
  ]);
  const key = cmds.find((c) => c.name === '_execute_action')?.shortcut || '';
  const k = $('#shortcut-key');
  k.textContent = key || tr('notSet');
  k.classList.toggle('warn', !key);
  $('#shortcut-hint').hidden = !!key;
  const input = $('#device-name');
  if (document.activeElement !== input && info?.ok) input.value = info.result.name;
  if (info?.ok) $('#share-tabs').checked = info.result.share !== false;
}

function setSettingsOpen(open) {
  const pop = $('#settings-pop');
  if (pop.hidden === !open) return;
  pop.hidden = !open;
  if (open) refreshSettingsUi();
}

function setupChromeUi() {
  const pop = $('#settings-pop');
  $('#open-settings').addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    setSettingsOpen(pop.hidden);
  });
  pop.addEventListener('click', (e) => e.stopPropagation());
  $('#ai-fold').addEventListener('click', (e) => setAiFold(e.currentTarget.getAttribute('aria-expanded') === 'true'));
  document.addEventListener('click', () => setSettingsOpen(false));

  // 扩展不能自己改快捷键，只能打开 Chrome 的快捷键设置页
  // 侧边栏放左边还是右边：扩展改不了，只能打开 Chrome 的外观设置页
  $('#edit-side').addEventListener('click', () => {
    setSettingsOpen(false);
    chrome.tabs.create({ url: 'chrome://settings/appearance', windowId: winId ?? undefined });
  });
  $('#edit-shortcut').addEventListener('click', () => {
    setSettingsOpen(false);
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts', windowId: winId ?? undefined });
  });

  const nameInput = $('#device-name');
  let lastName = null;
  const saveName = async () => {
    const name = nameInput.value.trim();
    if (name === lastName) return;
    lastName = name;
    const r = await chrome.runtime.sendMessage({ type: 'side-pocket:op', op: 'setDeviceName', args: { name } }).catch(() => null);
    if (r?.ok) {
      nameInput.value = r.result;
      lastName = r.result;
      showStatus(tr('deviceNamed', r.result), 'info', 2500);
    }
  };
  nameInput.addEventListener('focus', () => (lastName = nameInput.value.trim()));
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') nameInput.blur();
    e.stopPropagation();
  });
  nameInput.addEventListener('blur', saveName);

  // 关掉后：这台电脑开着的网页不再上传，已经上传的清单从同步存储里删掉；别的电脑的清单照常能看
  const share = $('#share-tabs');
  share.addEventListener('change', async () => {
    const on = share.checked;
    const r = await chrome.runtime.sendMessage({ type: 'side-pocket:op', op: 'setShare', args: { on } }).catch(() => null);
    if (!r?.ok) {
      share.checked = !on;
      return showStatus(tr('shareFailed', r?.error || tr('noResponse')), 'warn', 3000);
    }
    if (on) showStatus(tr('shareOn'), 'info', 3500);
    else if (r.result?.cleared) showStatus(tr('shareOff'), 'info', 3500);
    else showStatus(tr('shareOffPending'), 'warn', 6000); // 已停止上传，但清单没删掉：不能说删掉了
  });

  // 从设置页改完回来，侧栏重新拿到焦点时更新显示
  window.addEventListener('focus', () => !pop.hidden && refreshSettingsUi());
}

async function init() {
  const saved = await chrome.storage.local.get([SEC_KEY, AI_FOLD_KEY, FONT_KEY, LANG_KEY, LAST_FOLDER_KEY, SEARCH_KEY, O.AI_KEY]);
  lastFolder = saved[LAST_FOLDER_KEY] || null;
  langPref = saved[LANG_KEY] || '';
  setLang(langPref);
  applyI18n();
  applyLook(saved[FONT_KEY]);
  applySearchBar(saved[SEARCH_KEY] !== false);
  setupChromeUi();
  setupLookUi();
  fillAiUi(saved[O.AI_KEY]);
  setupAiUi();
  secCollapsed = saved[SEC_KEY] || {};
  applySections();
  setAiFold(saved[AI_FOLD_KEY] === true, { save: false });
  const s = await chrome.storage.session.get(D.VIEW_KEY);
  showSync(s[D.VIEW_KEY]?.status);
  try {
    await refresh({ force: true });
  } finally {
    // 第一屏摆好以后才放开动画（用计时器不用 requestAnimationFrame：侧栏在后台时后者不触发）
    setTimeout(() => document.documentElement.classList.remove('booting'), 60);
  }
}

init();

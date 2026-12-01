// 后台 service worker。分四块，互不干涉：
// 1. 置顶 / 收藏：侧栏发来的操作改 Chrome 书签（bookmarks.js）。
// 2. 其他电脑：把本机开着的网页清单上传到 chrome.storage.sync（devices.js），别的电脑只读。
//    标签有变化 2 秒后上传，两次上传至少隔 10 秒（Chrome 限制同步写入频率）；每 30 分钟心跳一次，
//    让别的电脑看到「最后更新」时间。关窗口、退出浏览器时不上传，清单保留最后的样子。
//    设置里可以关掉上传：关掉后把本机清单从同步存储里删掉，别的电脑的清单照常能看。
// 3. 升级清理：0.9.x 及以前的「今日」数据全部删掉，旧数据里的置顶 / 收藏搬进书签（legacy.js）。
// 4. 整理标签：按用户设置请求模型，分组和撤销都写回 Chrome 标签栏。锁定状态只记在本次会话里。
// 本机标签平时由侧栏直接读 chrome.tabs。
// 写标签组和撤销走串行队列。等模型时，队列可以继续处理其他操作。

import * as M from './model.js';
import * as B from './bookmarks.js';
import * as D from './devices.js';
import * as L from './legacy.js';
import * as C from './claims.js';
import * as O from './organize.js';
import { tr, loadLang, setLang, LANG_KEY } from './i18n.js';

const SELF_PREFIX = chrome.runtime.getURL('');
const UPLOAD_ALARM = 'side-pocket-upload';
const HEARTBEAT_ALARM = 'side-pocket-heartbeat';
const OLD_ALARMS = ['side-pocket-flush', 'arc-flush'];
const UPLOAD_DELAY = 2000;
const UPLOAD_GAP = 10000;
const HEARTBEAT_MIN = 30;
const LAST_KEY = 'devices.last'; // storage.local：上次上传的内容摘要、块数、每一块的内容；{ off: true } = 已停止上传并删掉了清单
const SHARE_KEY = 'devices.share'; // storage.local：false = 不上传这台电脑开着的网页（默认上传）
const UNDO_KEY = 'undo.removed'; // storage.session：刚删掉的置顶 / 收藏，撤销时照着重建
const ORGANIZE_UNDO = 'organize.undo'; // storage.session：整理前的标签顺序、分组和关掉的重复标签
const NO_GROUP = chrome.tabGroups.TAB_GROUP_ID_NONE;
const NAME_KEY = 'deviceName'; // storage.local：这台电脑的名字
const BACKUP_KEY = 'backup.before0100'; // storage.local：升级到 0.10.0 删除旧数据前的完整备份

const bm = chrome.bookmarks;
let deviceId = null;
let ready = null;
let status = 'saved'; // saved | quota | rate | error | off（已停止上传，清单已删）| offPending（已停止上传，清单还没删掉，会重试）
let published = null;
let ids = null; // { root, pinned }：书签里 Side Pocket 和置顶文件夹的 id
let saved = {}; // 书签换算成的侧栏节点
let chain = Promise.resolve();

const isSelf = (t) => (t.url || t.pendingUrl || '').startsWith(SELF_PREFIX);

/* ---------- 串行队列 ---------- */

function run(fn) {
  const p = chain.then(async () => {
    await ensureReady();
    const out = await fn();
    await publish();
    return out;
  });
  chain = p.catch((e) => console.error('[side-pocket]', e));
  return p;
}

async function ensureReady() {
  if (!ready) {
    ready = init().catch((e) => {
      ready = null;
      throw e;
    });
  }
  await ready;
}

async function init() {
  ({ deviceId } = await chrome.storage.local.get('deviceId'));
  if (!D.isDeviceId(deviceId)) {
    deviceId = M.newId();
    await chrome.storage.local.set({ deviceId });
  }
  await loadLang(); // 界面语言：出错提示、默认电脑名、新建置顶文件夹时的名字都跟着它
  if (!(await shareOn())) status = (await chrome.storage.local.get(LAST_KEY))[LAST_KEY]?.off ? 'off' : 'offPending';
  await reloadSaved();
  // 清理失败不能拖垮其他功能：旧数据还在原处、也有备份，下次启动再试
  await cleanupLegacy({ full: true }).catch((e) => console.error('[side-pocket] 清理旧数据失败', e));
  chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: HEARTBEAT_MIN });
  scheduleUpload();
}

/** 通知侧栏同步状态（只在变化时） */
async function publish() {
  if (status === published) return;
  published = status;
  await chrome.storage.session.set({ [D.VIEW_KEY]: { at: Date.now(), status } });
}

/* ---------- 置顶和收藏（Chrome 书签） ---------- */

const isSaved = (id) => typeof id === 'string' && id.startsWith('bkm');
const validParent = (p) => p == null || p === M.ROOT || p === M.PINNED || isSaved(p);
const bookmarkable = (u) => typeof u === 'string' && u.length <= 8000 && /^(https?|file|ftp|chrome):/i.test(u);

/** 重新读取书签；Side Pocket 文件夹被删掉了就重新建一个空的 */
async function reloadSaved() {
  ids = await B.resolveRoot(bm, { create: true, pinnedTitle: tr('pinnedFolder') });
  saved = await B.loadNodes(bm, ids);
}

async function getColors() {
  return (await chrome.storage.sync.get(B.COLOR_KEY))[B.COLOR_KEY] || {};
}

async function setFolderColor(id, color) {
  const n = saved[id];
  if (n?.type !== 'folder') return false;
  const cur = await getColors();
  if (M.FOLDER_COLORS.includes(color)) cur[n.path] = color;
  else delete cur[n.path];
  await chrome.storage.sync.set({ [B.COLOR_KEY]: cur });
  return true;
}

async function setFolderCollapsed(id, on) {
  if (saved[id]?.type !== 'folder') return false;
  const cur = (await chrome.storage.local.get(B.COLLAPSE_KEY))[B.COLLAPSE_KEY] || {};
  if (on) cur[id] = true;
  else delete cur[id];
  await chrome.storage.local.set({ [B.COLLAPSE_KEY]: cur });
  return true;
}

async function savedOp(op, a) {
  if (!validParent(a.parent)) throw new Error(tr('errInvalid'));
  if (a.id != null && !isSaved(a.id) && !(op === 'addFolder' && M.isValidId(a.id))) throw new Error(tr('errInvalid'));
  await reloadSaved();
  if (op === 'setColor') return setFolderColor(a.id, a.color);
  if (op === 'setCollapsed') return setFolderCollapsed(a.id, a.collapsed);
  const v = M.view({ nodes: saved });
  const before = B.folderPaths(saved);
  let result = false;
  if (op === 'addFolder') result = await B.addFolder(bm, ids, saved, v, a);
  else if (op === 'rename') result = await B.rename(bm, saved, a.id, a.title);
  else if (op === 'remove') {
    const snap = await B.snapshot(bm, saved, a.id, await getColors()).catch(() => null);
    result = await B.removeSaved(bm, saved, a.id);
    if (result && snap) await chrome.storage.session.set({ [UNDO_KEY]: snap });
  } else if (op === 'undoRemove') result = await undoRemove();
  else if (op === 'unpin') result = v.parent[a.id] === M.PINNED && (await B.moveSaved(bm, ids, saved, v, a.id, M.ROOT));
  else if (op === 'move') result = await B.moveSaved(bm, ids, saved, v, a.id, a.parent ?? M.ROOT, a.index);
  else if (op === 'pin') result = saved[a.id]?.type === 'link' && (await B.moveSaved(bm, ids, saved, v, a.id, M.PINNED, a.index));
  else if (op === 'saveTab') {
    // 把一个标签（本机的、或其他电脑清单里的）存成收藏 / 置顶。已经收藏过的网址：挪过去，不重复建
    if (!bookmarkable(a.url)) throw new Error(tr('cantSave'));
    const parent = a.parent ?? M.ROOT;
    const exist = Object.values(saved).find((n) => n.type === 'link' && M.normUrl(n.url) === M.normUrl(a.url));
    if (exist) result = await B.moveSaved(bm, ids, saved, v, exist.id, parent, a.index);
    else result = !!(await B.createLink(bm, ids, saved, v, { title: a.title, url: a.url }, parent, a.index));
  } else throw new Error(tr('errInvalid') + ': ' + op);
  await reloadSaved();
  const next = B.carryColors(await getColors(), before, B.folderPaths(saved));
  if (next) await chrome.storage.sync.set({ [B.COLOR_KEY]: next });
  return result;
}

/** 撤销刚才的删除：照着删除前记下的样子重建书签，颜色、折叠状态、认领的标签都接回去 */
async function undoRemove() {
  const snap = (await chrome.storage.session.get(UNDO_KEY))[UNDO_KEY];
  if (!snap) return false;
  await chrome.storage.session.remove(UNDO_KEY);
  const { map, inPlace } = await B.restore(bm, ids, snap);
  const idMap = Object.fromEntries(Object.entries(map).map(([o, n]) => [B.toId(o), B.toId(n)]));
  const remap = (obj) => {
    let changed = false;
    const out = {};
    for (const [k, val] of Object.entries(obj || {})) {
      if (idMap[k]) changed = true;
      out[idMap[k] || k] = val;
    }
    return changed ? out : null;
  };
  if (inPlace && Object.keys(snap.colors || {}).length) {
    await chrome.storage.sync.set({ [B.COLOR_KEY]: { ...(await getColors()), ...snap.colors } });
  }
  const folded = remap((await chrome.storage.local.get(B.COLLAPSE_KEY))[B.COLLAPSE_KEY]);
  if (folded) await chrome.storage.local.set({ [B.COLLAPSE_KEY]: folded });
  await claimRun(async () => {
    const all = await chrome.storage.session.get(null);
    const set = {};
    for (const [k, val] of Object.entries(all)) {
      const next = k.startsWith(C.keyOf('')) ? remap(val) : null;
      if (next) set[k] = next;
    }
    if (Object.keys(set).length) await chrome.storage.session.set(set);
  });
  return true;
}

/* ---------- 其他电脑：上传本机清单 ---------- */

async function shareOn() {
  return (await chrome.storage.local.get(SHARE_KEY))[SHARE_KEY] !== false;
}

/**
 * 关掉上传后：把本机清单从同步存储里删掉（只做一次）。返回清单是不是已经删掉了。
 * 删不掉（比如被 Chrome 限流）时不会重新打开上传：保持关闭，状态记成 offPending，一分钟后再试。
 */
async function stopSharing(last) {
  if (last.off) {
    status = 'off';
    return true;
  }
  try {
    const keys = D.deviceKeys(await chrome.storage.sync.get(null), deviceId);
    if (keys.length) await chrome.storage.sync.remove(keys);
  } catch (e) {
    status = 'offPending';
    chrome.alarms.create(UPLOAD_ALARM, { delayInMinutes: 1 });
    return false;
  }
  status = 'off';
  await chrome.storage.local.set({ [LAST_KEY]: { off: true } });
  chrome.alarms.clear(UPLOAD_ALARM);
  return true;
}

async function getName() {
  const d = await chrome.storage.local.get(NAME_KEY);
  if (d[NAME_KEY]) return d[NAME_KEY];
  const os = (await chrome.runtime.getPlatformInfo().catch(() => ({})))?.os;
  return D.defaultName(os, deviceId);
}

function classify(e) {
  const m = String(e?.message || e);
  if (/MAX_WRITE_OPERATIONS|MaxWriteOperations|MAX_SUSTAINED|MaxSustained/i.test(m)) return 'rate';
  if (/quota|MAX_ITEMS|MaxItems/i.test(m)) return 'quota';
  return 'error';
}

let lastUpload = 0;

/**
 * force：内容没变也上传（心跳、改名后），用来更新「最后更新」时间，并且每一块都重写一遍
 * （万一同步存储里的块和本机记的不一致，最多半小时后自己恢复）。
 * 平时只写内容变了的块。
 */
async function upload({ force = false } = {}) {
  lastUpload = Date.now();
  const last = (await chrome.storage.local.get(LAST_KEY))[LAST_KEY] || {};
  if (!(await shareOn())) return stopSharing(last);
  const tabs = (await chrome.tabs.query({})).filter((t) => !isSelf(t));
  const items = D.buildSnapshot(tabs);
  const name = await getName();
  const hash = JSON.stringify([name, items]);
  if (!force && last.hash === hash && status === 'saved') return false;
  const write = async (opts = {}) => {
    const plan = D.writePlan(deviceId, name, Date.now(), items, last.chunks || 0, opts);
    await chrome.storage.sync.set(plan.set);
    if (plan.remove.length) await chrome.storage.sync.remove(plan.remove);
    return plan;
  };
  let plan;
  try {
    plan = await write(force ? {} : { sent: last.sent });
    status = 'saved';
  } catch (e) {
    const kind = classify(e);
    if (kind !== 'quota') {
      status = kind;
      chrome.alarms.create(UPLOAD_ALARM, { delayInMinutes: 1 });
      return false;
    }
    try {
      plan = await write({ maxChunks: 1 }); // 空间不够：只传第一块
      status = 'quota';
    } catch (e2) {
      status = classify(e2);
      return false;
    }
  }
  await chrome.storage.local.set({ [LAST_KEY]: { hash, chunks: plan.chunks, sent: plan.sent, at: Date.now() } });
  chrome.alarms.clear(UPLOAD_ALARM);
  return true;
}

let uploadTimer = null;
/** 合并 UPLOAD_DELAY 内的标签事件；不重置计时，标题一直在变的页面也不会让上传无限推迟 */
function scheduleUpload() {
  if (uploadTimer) return;
  const wait = Math.max(UPLOAD_DELAY, lastUpload + UPLOAD_GAP - Date.now());
  uploadTimer = setTimeout(() => {
    uploadTimer = null;
    run(upload);
  }, wait);
  // service worker 在计时器触发前被回收时，由闹钟兜底
  chrome.alarms.create(UPLOAD_ALARM, { delayInMinutes: 0.5 });
}

chrome.tabs.onCreated.addListener(() => scheduleUpload());
chrome.tabs.onMoved.addListener(() => scheduleUpload());
chrome.tabs.onAttached.addListener(() => scheduleUpload());
chrome.tabs.onDetached.addListener(() => scheduleUpload());
chrome.tabs.onReplaced.addListener(() => scheduleUpload());
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (info.url || info.title) scheduleUpload();
});
chrome.tabs.onRemoved.addListener((_id, info) => {
  // 关整个窗口 / 退出浏览器：不上传，别的电脑看到的清单保留最后的样子
  if (!info?.isWindowClosing) scheduleUpload();
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === UPLOAD_ALARM) run(upload);
  else if (a.name === HEARTBEAT_ALARM) run(() => upload({ force: true }));
  else if (OLD_ALARMS.includes(a.name)) chrome.alarms.clear(a.name);
});

async function deviceOp(op, a) {
  if (op === 'setDeviceName') {
    const name = D.cleanName(a.name);
    if (name) await chrome.storage.local.set({ [NAME_KEY]: name });
    else await chrome.storage.local.remove(NAME_KEY); // 清空 = 恢复默认名
    await upload({ force: true });
    return getName();
  }
  if (op === 'setShare') {
    if (a.on === false) await chrome.storage.local.set({ [SHARE_KEY]: false });
    else await chrome.storage.local.remove(SHARE_KEY);
    await chrome.storage.local.remove(LAST_KEY);
    const done = await upload({ force: true });
    // cleared：关掉时，这台电脑的清单是不是已经从同步存储里删掉了（没删掉会自动重试）
    return { on: a.on !== false, cleared: a.on === false ? done === true : null };
  }
  if (op === 'removeDevice') {
    if (!D.isDeviceId(a.id) || a.id === deviceId) throw new Error(tr('errInvalid'));
    const keys = D.deviceKeys(await chrome.storage.sync.get(null), a.id);
    if (keys.length) await chrome.storage.sync.remove(keys);
    return keys.length > 0;
  }
  throw new Error(tr('errInvalid') + ': ' + op);
}

/* ---------- 置顶 / 收藏认领的标签：跟着标签走 ---------- */
// 认领记录由侧栏写（claims.js），这里只处理侧栏顾不到的：标签拖到别的窗口、窗口关闭。

const moving = new Map(); // 标签 id -> 拖出来时它属于的节点 id

// 认领记录的每次「读出来、改、写回去」排队做：侧栏点击和这里的标签事件同时改时不会互相盖掉
let claimChain = Promise.resolve();
function claimRun(fn) {
  const p = claimChain.then(fn);
  claimChain = p.catch((e) => console.error('[side-pocket]', e));
  return p;
}

async function getClaims(winId) {
  return (await chrome.storage.session.get(C.keyOf(winId)))[C.keyOf(winId)] || {};
}

chrome.tabs.onDetached.addListener((tabId, info) =>
  claimRun(async () => {
    const { next, nodes } = C.release(await getClaims(info.oldWindowId), tabId);
    if (!nodes.length) return;
    moving.set(tabId, nodes);
    await chrome.storage.session.set({ [C.keyOf(info.oldWindowId)]: next });
  }),
);

chrome.tabs.onAttached.addListener((tabId, info) =>
  claimRun(async () => {
    const nodes = moving.get(tabId);
    moving.delete(tabId);
    if (!nodes?.length) return;
    // 新窗口里这个置顶 / 收藏还没有自己的标签，才归它；已经有了就变成普通标签
    let cur = await getClaims(info.newWindowId);
    const here = new Set((await chrome.tabs.query({ windowId: info.newWindowId })).map((t) => t.id));
    for (const nid of nodes) if (!here.has(cur[nid])) cur = C.claim(cur, nid, tabId);
    await chrome.storage.session.set({ [C.keyOf(info.newWindowId)]: cur });
  }),
);

// 标签被换掉（预加载等）：认领跟着换到新标签
chrome.tabs.onReplaced.addListener((added, removed) =>
  claimRun(async () => {
    const tab = await chrome.tabs.get(added).catch(() => null);
    if (!tab) return;
    const cur = await getClaims(tab.windowId);
    const { next, nodes } = C.release(cur, removed);
    if (!nodes.length) return;
    for (const nid of nodes) next[nid] = added;
    await chrome.storage.session.set({ [C.keyOf(tab.windowId)]: next });
  }),
);

/** 侧栏发来的认领：记下「这个窗口里，这个标签归这个置顶 / 收藏」，返回这个窗口最新的认领记录 */
function claimOp(a) {
  if (!Number.isInteger(a.winId) || !Number.isInteger(a.tid) || typeof a.nid !== 'string' || !a.nid || a.nid.length > 64) {
    return Promise.reject(new Error(tr('errInvalid')));
  }
  return claimRun(async () => {
    const next = C.claim(await getClaims(a.winId), a.nid, a.tid);
    await chrome.storage.session.set({ [C.keyOf(a.winId)]: next });
    return next;
  });
}

chrome.windows.onRemoved.addListener((winId) => {
  chrome.storage.session.remove(C.keyOf(winId)).catch(() => {});
  run(() => writeGroupLock(winId));
});

chrome.tabGroups.onRemoved.addListener(({ id, windowId }) => run(() => writeGroupLock(windowId, id, false)));

/** 锁定、解锁和清理都排队写，两个窗口同时操作时不会覆盖对方。 */
async function writeGroupLock(windowId, groupId, locked) {
  if (locked && (await chrome.tabGroups.get(groupId)).windowId !== windowId) throw new Error(tr('errInvalid'));
  const key = O.LOCKED_GROUPS_KEY;
  const all = (await chrome.storage.session.get(key))[key] || {};
  const ids = new Set(all[windowId]);
  if (groupId == null) ids.clear();
  else if (locked) ids.add(groupId);
  else ids.delete(groupId);
  if (ids.size === (all[windowId]?.length || 0)) return;
  if (ids.size) all[windowId] = [...ids];
  else delete all[windowId];
  await chrome.storage.session.set({ [key]: all });
}

/* ---------- 升级清理 ---------- */

/**
 * full：删掉所有旧格式数据（升级后、每次启动）。
 * 否则只搬旧版电脑刚写回来的置顶 / 收藏，不碰它的今日（免得两边来回删写）。
 */
async function cleanupLegacy({ full = false } = {}) {
  const all = await chrome.storage.sync.get(null);
  const local = full ? await chrome.storage.local.get([...L.LOCAL_KEYS, BACKUP_KEY]) : {};
  const syncKeys = full ? L.legacySyncKeys(all) : L.savedKeys(all);
  const hasLocal = L.LOCAL_KEYS.some((k) => local[k] != null);
  if (!syncKeys.length && !hasLocal) return;
  if (full && !local[BACKUP_KEY]) {
    const old = Object.fromEntries(L.legacySyncKeys(all).map((k) => [k, all[k]]));
    await chrome.storage.local.set({ [BACKUP_KEY]: { at: Date.now(), sync: old, local: local.state2 || null } });
  }
  const nodes = L.savedNodes(all, full ? local.state2 : null);
  if (Object.keys(nodes).length) {
    const r = await B.importNodes(bm, ids, nodes);
    if (Object.keys(r.colors).length) await chrome.storage.sync.set({ [B.COLOR_KEY]: { ...r.colors, ...(await getColors()) } });
    if (Object.keys(r.collapsed).length) {
      const cur = (await chrome.storage.local.get(B.COLLAPSE_KEY))[B.COLLAPSE_KEY] || {};
      await chrome.storage.local.set({ [B.COLLAPSE_KEY]: { ...cur, ...r.collapsed } });
    }
    await reloadSaved();
  }
  if (syncKeys.length) await chrome.storage.sync.remove(syncKeys);
  if (full) {
    await chrome.storage.local.remove(L.LOCAL_KEYS);
    await chrome.storage.session.remove(L.SESSION_KEYS);
    for (const a of OLD_ALARMS) chrome.alarms.clear(a);
  }
}

let legacyTimer = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  // 还没升级的旧版电脑写回来了置顶 / 收藏
  // 别的电脑把这台电脑从「其他电脑」里移除了：忘掉上次传过什么，下次有变化时整份重传
  if (Object.entries(changes).some(([k, c]) => k.startsWith(D.META) && c.newValue === undefined)) {
    run(async () => {
      if (changes[D.metaKey(deviceId)] && (await shareOn())) await chrome.storage.local.remove(LAST_KEY);
    });
  }
  const back = Object.entries(changes).some(([k, c]) => k.startsWith('n:') && c.newValue && c.newValue.p !== 'today');
  if (!back) return;
  clearTimeout(legacyTimer);
  legacyTimer = setTimeout(() => run(() => cleanupLegacy({ full: false })), 1000);
});

// 用户在设置里换了语言
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[LANG_KEY]) setLang(changes[LANG_KEY].newValue);
});

/* ---------- 整理标签 ---------- */

async function aiConfig(base) {
  const config = (await chrome.storage.local.get(O.AI_KEY))[O.AI_KEY] || {};
  if (!config.key) throw new Error(tr('aiMissingKey'));
  const savedBase = O.normalizeBase(config.base || O.DEFAULT_BASE);
  if (base !== savedBase) throw new Error(tr('aiConfigChanged'));
  if (!(await chrome.permissions.contains(O.aiPermission(savedBase)))) throw new Error(tr('aiNoPermission', new URL(savedBase).origin));
  return { base: savedBase, key: config.key, model: config.model || O.DEFAULT_MODEL };
}

const organizeAborts = new Map(); // 窗口 id → 正在等模型的那次整理的 AbortController

async function chat({ base, key }, body, { timeout = O.chatTimeout(), cancelKey } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  if (cancelKey != null) organizeAborts.set(cancelKey, controller);
  // 侧栏关掉后也让这次请求跑完。Chrome 30 秒没收到扩展 API 调用可能会回收后台。
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  const redact = (value) => value.replaceAll(key, '••••');
  let response, text;
  try {
    response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: 'error',
      credentials: 'omit',
    });
    text = await response.text();
  } catch {
    throw new Error(tr(controller.signal.reason === 'cancel' ? 'aiCancelled' : controller.signal.aborted ? 'aiTimeout' : 'aiNetworkError'));
  } finally {
    clearTimeout(timer);
    clearInterval(keepAlive);
    if (organizeAborts.get(cancelKey) === controller) organizeAborts.delete(cancelKey);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}：${redact(text).slice(0, 200)}`);
  let answer;
  try {
    answer = JSON.parse(text)?.choices?.[0]?.message?.content;
  } catch {
    throw new Error(tr('aiBadResponse'));
  }
  return typeof answer === 'string' ? answer : '';
}

async function aiTest({ base }) {
  const config = await aiConfig(base);
  const answer = await chat(config, { model: config.model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 5 });
  return [...answer.replaceAll(config.key, '••••').trim()].slice(0, 20).join('');
}

const windowTabs = async (windowId) => (await chrome.tabs.query({ windowId })).sort((a, b) => a.index - b.index);
const groupProps = ({ title, color, collapsed }) => ({ title: title || '', color, collapsed });

// 按目标顺序从左往右放。不能挪的标签或组当作锚点，把挡在前面的标签挪到后面。
async function moveIntoOrder(items, start, move) {
  const fixed = items.filter((item) => item.fixed);
  const wanted = [...items].sort((a, b) => a.rank - b.rank).map((item) => item.fixed ? fixed.shift() : item);
  let index = start;
  for (const [i, item] of wanted.entries()) {
    if (item.fixed) {
      while (items[i] !== item) {
        await move(items[i], -1);
        items.push(items.splice(i, 1)[0]);
      }
    } else if (items[i] !== item) {
      await move(item, index);
      items.splice(items.indexOf(item), 1);
      items.splice(i, 0, item);
    }
    index += item.size;
  }
}

function tabBlocks(tabs) {
  const blocks = [];
  for (const t of tabs) {
    if (t.groupId !== NO_GROUP && blocks.at(-1)?.[0].groupId === t.groupId) blocks.at(-1).push(t);
    else blocks.push([t]);
  }
  return blocks;
}

const moveBlock = ({ tab }, index) => tab.groupId === NO_GROUP
  ? chrome.tabs.move(tab.id, { index }) : chrome.tabGroups.move(tab.groupId, { index });

async function reopenOrganizeTabs(windowId, closedTabs) {
  const reopened = new Map();
  const rejoined = new Set();
  if (!closedTabs.length) return { reopened, rejoined };
  const groupIds = new Set((await chrome.tabGroups.query({ windowId })).map((g) => g.id));
  for (const { id, url, index, groupId, pinned } of closedTabs) {
    const tab = await chrome.tabs.create({ windowId, url, index, active: false, pinned });
    reopened.set(id, tab.id);
    if (groupIds.has(groupId)) {
      if (tab.groupId !== groupId) await chrome.tabs.group({ tabIds: tab.id, groupId });
      rejoined.add(groupId);
    } else if (tab.groupId !== NO_GROUP) {
      // 创建时 Chrome 可能自动加到插入位置所在的组，原组不在了就留在组外。
      await chrome.tabs.ungroup(tab.id);
    }
  }
  return { reopened, rejoined };
}

async function restoreOrganize({ windowId, tabs = [], groups = [], order, closedTabs = [], lockedGroupIds = [], collapsedMergeGroupId }) {
  if (closedTabs.length) closedTabs = [...closedTabs].sort((a, b) => a.index - b.index);
  const closedOnly = !order;
  if (closedOnly) {
    // 模型没成功，没有改过分组。把关掉的标签按原下标插回撤销时的顺序。
    order = (await windowTabs(windowId)).map((t) => t.id);
    for (const { id, index } of closedTabs) order.splice(index, 0, id);
  }
  const { reopened, rejoined } = await reopenOrganizeTabs(windowId, closedTabs);
  const current = await windowTabs(windowId);
  const byId = new Map(current.map((t) => [t.id, t]));
  const locked = new Set(lockedGroupIds);
  const returning = tabs.filter((t) => {
    const now = byId.get(t.id);
    return now && !now.pinned && !locked.has(now.groupId);
  });
  const ids = new Set([...returning.map((t) => t.id), ...reopened.values()]);
  const changed = returning.filter((t) => byId.get(t.id).groupId !== t.groupId);
  const grouped = changed.filter((t) => byId.get(t.id).groupId !== NO_GROUP).map((t) => t.id);
  if (grouped.length) await chrome.tabs.ungroup(grouped);

  // 原组里还有没参与整理的标签时，接回这个组，保留它的 id 和成员。
  const remainingGroups = new Map((await chrome.tabGroups.query({ windowId })).map((g) => [g.id, g]));
  const restored = rejoined;
  for (const g of groups) {
    const tabIds = changed.filter((t) => t.groupId === g.id).map((t) => t.id);
    if (!tabIds.length) {
      if (g.id === collapsedMergeGroupId && remainingGroups.get(g.id)?.collapsed === false) {
        await chrome.tabGroups.update(g.id, { collapsed: true });
      }
      continue;
    }
    const id = await chrome.tabs.group(remainingGroups.has(g.id) ? { tabIds, groupId: g.id } : { tabIds, createProperties: { windowId } });
    await chrome.tabGroups.update(id, groupProps(g));
    restored.add(id);
  }

  // 创建和加组都会挪动标签；原下标只是插入起点，最后按换成新 id 的快照顺序排一遍。
  const ranks = new Map(order.map((id, index) => [reopened.get(id) ?? id, index]));
  const rank = (t) => t.pinned ? -1 : ranks.get(t.id) ?? order.length + t.index;
  const blocks = tabBlocks(await windowTabs(windowId));
  for (const members of blocks) {
    if (!restored.has(members[0].groupId) || members.length < 2) continue;
    const start = members[0].index;
    const items = members.map((t) => ({ id: t.id, fixed: !ids.has(t.id), rank: rank(t), size: 1 }));
    await moveIntoOrder(items, start, ({ id }, index) => chrome.tabs.move(id, { index: index < 0 ? start + members.length - 1 : index }));
  }
  const items = blocks.map((members) => {
    const tab = members[0];
    // 失败时只挪重开的标签，已有的组继续以原本就在窗口里的成员为准。
    const staying = closedOnly ? members.filter((t) => !ids.has(t.id)) : [];
    return {
      tab,
      fixed: tab.pinned || locked.has(tab.groupId) || staying.length > 0,
      rank: Math.min(...(staying.length ? staying : members).map(rank)),
      size: members.length,
    };
  });
  await moveIntoOrder(items, 0, moveBlock);
  return reopened.size;
}

/** 当前窗口被锁定的组（storage.session 里的实时值；整理等待期间用户可能新锁了组） */
async function lockedGroupsOf(windowId, fallback = []) {
  const saved = (await chrome.storage.session.get(O.LOCKED_GROUPS_KEY))[O.LOCKED_GROUPS_KEY]?.[windowId] || [];
  return new Set([...fallback, ...saved]);
}

async function aiOrganize({ base, windowId, tabs, folders = [], lang, mode = 'merge', lockedGroupIds = [], closedTabs = [], orderBeforeClose, useModel = true }) {
  // 每次整理一个操作 id。侧栏已经关了重复标签时先记下能重开的信息，权限检查或模型失败时也能撤销；
  // 没关的话也把上一次的撤销记录清掉，「撤销上次整理」只对最近一次有效。
  const opId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const closedOnly = closedTabs.length ? { opId, windowId, closedTabs } : null;
  await run(() => closedOnly ? chrome.storage.session.set({ [ORGANIZE_UNDO]: closedOnly }) : chrome.storage.session.remove(ORGANIZE_UNDO));
  const config = useModel ? await aiConfig(base) : null;
  const locked = await lockedGroupsOf(windowId, lockedGroupIds);
  const requested = new Set(O.pickTabs(tabs).map((t) => t.id));
  const eligible = (current, lockedNow) => O.pickTabs(current).filter((t) => requested.has(t.id) && !isSelf(t) && !lockedNow.has(t.groupId));
  const initial = await windowTabs(windowId);
  const participating = eligible(initial, locked);
  const urls = new Map(participating.map((t) => [t.id, t.url]));
  const groupAtStart = new Map(participating.map((t) => [t.id, t.groupId]));
  const existingGroups = [];
  if (mode === 'merge') {
    const groups = new Map((await chrome.tabGroups.query({ windowId })).map((g) => [g.id, g]));
    for (const members of tabBlocks(initial)) {
      const g = groups.get(members[0].groupId);
      const tabIds = members.filter((t) => urls.has(t.id)).map((t) => t.id);
      if (g && tabIds.length) existingGroups.push({ id: g.id, title: g.title || '', color: g.color, tabIds, urls: members.map((t) => t.url) });
    }
  }
  // 本地层：先往用户已有的组补同网站的，再把同网站够数的聚成组。剩下的散标签才问模型。
  const loose = mode === 'merge' ? participating.filter((t) => t.groupId === NO_GROUP) : participating;
  if (loose.length < O.MIN_MODEL_GROUP && !existingGroups.length) throw new Error(tr('aiTooFew'));
  const { joined, rest: afterJoin } = O.joinBySite(loose, existingGroups);
  const { groups: localGroups, rest: allRest } = O.groupBySite(afterJoin, { lang });
  // 150 个的上限只管发给模型的散标签；本地分组看全部。
  const { tabs: rest, dropped } = O.capTabs(allRest);
  const canJoin = localGroups.length > 0 || existingGroups.length > 0;
  // 有散标签要归类，或者有本地组的名字是从域名硬拼的、要请模型起名。
  const askModel = config && ((rest.length >= 1 && (rest.length >= O.MIN_MODEL_GROUP || canJoin)) || localGroups.some((g) => g.guess));
  const answer = askModel
    ? await chat(config, O.buildRequest({ tabs: rest, localGroups, existingGroups, lang, model: config.model }), { timeout: O.chatTimeout(rest.length), cancelKey: windowId })
    : null;
  return run(async () => {
    // 等模型时标签可能关掉、固定、换组、换网址，用户也可能新锁了组。写入前重新确认。
    const lockedNow = await lockedGroupsOf(windowId, locked);
    const current = await windowTabs(windowId);
    const before = eligible(current, lockedNow).filter((t) => urls.get(t.id) === t.url
      && (mode === 'merge' ? t.groupId === NO_GROUP : t.groupId === groupAtStart.get(t.id)));
    const valid = new Set(before.map((t) => t.id));
    const keep = (ids) => [...new Set(ids)].filter((id) => valid.has(id));
    const sentIds = new Set(rest.map((t) => t.id));
    const siteGroups = O.reviewSiteGroups(localGroups, valid);
    let parsed;
    if (answer != null) {
      try {
        // 模型只能分配发给它的那些标签；本地已经补进组或聚成组的，它不能抢。
        parsed = O.parseResult(answer, { validIds: [...valid].filter((id) => sentIds.has(id)), existingGroups, localGroups: siteGroups });
      } catch {
        throw new Error(tr('aiBadResult'));
      }
    } else {
      parsed = { groups: siteGroups };
    }
    // 本地补入和模型补入合到同一个已有组里；锁定的组不收。
    const joinedById = new Map();
    const addJoin = (groupId, ids) => {
      if (lockedNow.has(groupId)) return;
      joinedById.set(groupId, keep([...(joinedById.get(groupId) || []), ...ids]));
    };
    for (const j of joined) addJoin(j.groupId, j.tabIds);
    const groups = [];
    // 模型新建的组如果全是同一个网站的，改用网站名。
    for (const g of O.nameBySite(parsed.groups, before, lang)) {
      const tabIds = keep(g.tabIds);
      if (g.groupId != null) addJoin(g.groupId, tabIds);
      else if (tabIds.length) groups.push({ ...g, tabIds });
    }
    for (const [groupId, tabIds] of joinedById) {
      const g = existingGroups.find((x) => x.id === groupId);
      if (g && tabIds.length) groups.unshift({ title: g.title, color: g.color, groupId, tabIds });
    }
    // 每个标签只能进一个组：先到先得。
    const taken = new Set();
    for (const g of groups) g.tabIds = g.tabIds.filter((id) => !taken.has(id) && taken.add(id));
    // 兜底：还在组外的标签里同网站够 2 个的，按网站成组。
    const gathered = O.gatherBySite(groups, before.filter((x) => !taken.has(x.id)), lang);
    for (const g of gathered) for (const id of g.tabIds) taken.add(id);
    const finalGroups = gathered.filter((g) => g.tabIds.length && (g.groupId != null || g.tabIds.length >= O.MIN_MODEL_GROUP));
    const result = { groups: O.assignColors(finalGroups, folders), ungrouped: before.filter((t) => !taken.has(t.id)).map((t) => t.id) };
    const out = await applyOrganize({ opId, windowId, current, before, result, mode, locked: lockedNow, closedOnly, orderBeforeClose, usedModel: answer != null });
    return { ...out, dropped };
  });
}

/** 把分组结果写进 Chrome 标签组（走串行队列，和撤销不交错）；写之前存快照 */
async function applyOrganize({ opId, windowId, current, before, result, mode, locked, closedOnly, orderBeforeClose, usedModel }) {
  const previousGroups = await chrome.tabGroups.query({ windowId });
  const previousIds = new Set(previousGroups.map((g) => g.id));
  const assignments = result.groups.filter((g) => g.groupId == null || previousIds.has(g.groupId));
  const assignedTabs = new Set(assignments.flatMap((g) => g.tabIds));
  const grouped = mode === 'merge' ? [] : before.filter((t) => t.groupId !== NO_GROUP).map((t) => t.id);
  const modified = new Set([...grouped, ...assignedTabs]);
  const activeId = current.find((t) => t.active)?.id;
  const activeMergeGroup = assignments.find((g) => g.groupId != null && g.tabIds.includes(activeId))?.groupId;
  // 等模型期间另一份侧栏可能已经撤销并重开了关掉的标签，那就不再记它们，免得撤销时重开两次。
  const stored = (await chrome.storage.session.get(ORGANIZE_UNDO))[ORGANIZE_UNDO];
  const closedStill = closedOnly && stored?.opId === opId ? closedOnly.closedTabs : [];
  const snapshot = {
    opId,
    windowId,
    at: Date.now(),
    phase: 'writing', // writing：改到一半；done：写完并记了落点
    tabs: before.filter((t) => modified.has(t.id)).map(({ id, index, groupId }) => ({ id, index, groupId })),
    groups: previousGroups.map((g) => ({ id: g.id, ...groupProps(g) })),
    order: (closedStill.length && orderBeforeClose) || current.map((t) => t.id),
    closedTabs: closedStill,
    lockedGroupIds: [...locked],
    // Chrome 把当前标签补进折叠的组时会展开它，撤销时再折回去。
    collapsedMergeGroupId: previousGroups.find((g) => g.collapsed && g.id === activeMergeGroup)?.id ?? null,
  };
  await chrome.storage.session.set({ [ORGANIZE_UNDO]: snapshot });
  try {
    if (grouped.length) await chrome.tabs.ungroup(grouped);
    const organized = new Map();
    for (const { title, color, tabIds, groupId } of assignments) {
      const id = await chrome.tabs.group(groupId == null ? { tabIds, createProperties: { windowId } } : { tabIds, groupId });
      if (groupId == null) await chrome.tabGroups.update(id, { title, color });
      if (!organized.has(id)) organized.set(id, organized.size);
    }
    // 固定标签在前，接着是这次排好的组、其余旧组、散落的标签。同类保持原顺序。
    const items = tabBlocks(await windowTabs(windowId)).map((members, index, blocks) => {
      const tab = members[0];
      const oldGroupRank = organized.size + index;
      const looseRank = oldGroupRank + blocks.length;
      const rank = tab.pinned ? -1 : organized.get(tab.groupId) ?? (tab.groupId === NO_GROUP ? looseRank : oldGroupRank);
      return { tab, rank, size: members.length, fixed: tab.pinned || locked.has(tab.groupId) };
    });
    await moveIntoOrder(items, 0, moveBlock);
    // 新建的组折起来，只留当前标签所在的那个展开：分完组以后列表要变短才算整理过。用户原有的组不动。
    const activeGroup = (await chrome.tabs.get(activeId).catch(() => null))?.groupId;
    for (const id of organized.keys()) {
      if (!previousIds.has(id) && id !== activeGroup) await chrome.tabGroups.update(id, { collapsed: true });
    }
    // 整理后整个窗口的样子。撤销前核对：标签被关、被移组、被重排，或中间插了新标签，就不再撤销。
    snapshot.after = (await windowTabs(windowId)).filter((t) => !t.pinned).map(({ id, groupId }) => ({ id, groupId }));
    snapshot.phase = 'done';
    await chrome.storage.session.set({ [ORGANIZE_UNDO]: snapshot });
  } catch (e) {
    // 自动回滚已写的分组。关掉的标签只在用户点撤销时重开；回滚失败就保留 writing 阶段的快照。
    await restoreOrganize({ ...snapshot, order: current.map((t) => t.id), closedTabs: [] }).then(() => closedStill.length
      ? chrome.storage.session.set({ [ORGANIZE_UNDO]: { opId, windowId, closedTabs: closedStill } })
      : chrome.storage.session.remove(ORGANIZE_UNDO)).catch(() => {});
    throw e;
  }
  const created = assignments.filter((g) => g.groupId == null);
  return {
    groups: created.length,
    ungrouped: result.ungrouped.length + result.groups.filter((g) => !assignments.includes(g)).reduce((n, g) => n + g.tabIds.length, 0),
    added: assignments.filter((g) => g.groupId != null).reduce((n, g) => n + g.tabIds.length, 0),
    participating: before.length,
    usedModel,
  };
}

/**
 * 撤销还能不能用。三种快照：只关了重复标签（没有 order）、写到一半回滚也失败了（writing）、写完了（done）。
 * done 的要求：这次整理动过的标签都还在；整理完时窗口里的标签，还在的那些相对顺序和分组没变。
 * 关掉没动过的标签、新开标签都不影响。另两种只要求涉及的标签还在。
 */
async function undoState(windowId) {
  const snapshot = (await chrome.storage.session.get(ORGANIZE_UNDO))[ORGANIZE_UNDO];
  if (!snapshot || snapshot.windowId !== windowId) return { snapshot: null, stale: false };
  const now = (await windowTabs(windowId)).filter((t) => !t.pinned);
  const nowIds = new Set(now.map((t) => t.id));
  const touched = new Set((snapshot.tabs || []).map((t) => t.id));
  if ([...touched].some((id) => !nowIds.has(id))) return { snapshot, stale: true };
  if (snapshot.phase !== 'done') return { snapshot, stale: false };
  const afterIds = new Set(snapshot.after.map((t) => t.id));
  const survivors = snapshot.after.filter((t) => nowIds.has(t.id));
  const nowSeq = now.filter((t) => afterIds.has(t.id));
  const same = nowSeq.length === survivors.length && nowSeq.every((t, i) => t.id === survivors[i].id && t.groupId === survivors[i].groupId);
  return { snapshot, stale: !same };
}

function aiUndo({ windowId, opId }) {
  return run(async () => {
    const { snapshot, stale } = await undoState(windowId);
    if (!snapshot || (opId && snapshot.opId !== opId)) return false;
    if (stale) {
      await chrome.storage.session.remove(ORGANIZE_UNDO);
      return { stale: true };
    }
    const reopened = await restoreOrganize(snapshot);
    await chrome.storage.session.remove(ORGANIZE_UNDO);
    return { reopened };
  });
}

/** 右键菜单用：'ok' 能撤销，'stale' 有记录但标签被动过，'none' 没有记录。走队列，和正在写的整理不交错。 */
function aiCanUndo({ windowId }) {
  return run(async () => {
    const { snapshot, stale } = await undoState(windowId);
    if (stale) await chrome.storage.session.remove(ORGANIZE_UNDO); // 原因只提示一次，下次菜单就干净了
    return !snapshot ? 'none' : stale ? 'stale' : 'ok';
  });
}

/* ---------- 侧栏发来的操作 ---------- */

const SAVED_OPS = new Set(['addFolder', 'rename', 'remove', 'move', 'pin', 'unpin', 'setColor', 'setCollapsed', 'saveTab', 'undoRemove']);
const DEVICE_OPS = new Set(['setDeviceName', 'removeDevice', 'setShare']);
/** 用户不想等了：掐掉这个窗口正在等的模型请求。标签还没被动过，关掉的重复标签仍可撤销。 */
function aiCancel({ windowId }) {
  const controller = organizeAborts.get(windowId);
  controller?.abort('cancel');
  return !!controller;
}

const AI_OPS = { aiTest, aiOrganize, aiUndo, aiCanUndo, aiCancel };

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg.type !== 'string') return false;
  // 只接受扩展自己页面（侧栏）发来的操作
  if (!(sender.url || '').startsWith(SELF_PREFIX)) return false;
  const reply = (p) => {
    p.then(
      (result) => sendResponse({ ok: true, result: result ?? null }),
      (e) => sendResponse({ ok: false, error: String(e?.message || e) }),
    );
    return true;
  };
  if (msg.type === 'side-pocket:op') {
    const a = msg.args || {};
    if (SAVED_OPS.has(msg.op)) return reply(run(() => savedOp(msg.op, a)));
    if (DEVICE_OPS.has(msg.op)) return reply(run(() => deviceOp(msg.op, a)));
    return reply(Promise.reject(new Error(tr('errInvalid'))));
  }
  if (msg.type === 'side-pocket:organize' && Object.hasOwn(AI_OPS, msg.op)) {
    // 模型请求可能要等几十秒，不进串行队列，免得书签操作跟着排队；写标签组那一步在 aiOrganize 里自己进队列。
    // 错误正文可能带服务商回显的请求内容，只给侧栏提示，不写日志。
    return reply(AI_OPS[msg.op](msg.args || {}));
  }
  if (msg.type === 'side-pocket:upload') return reply(run(() => upload({ force: true })));
  if (msg.type === 'side-pocket:claim') return reply(claimOp(msg));
  if (msg.type === 'side-pocket:group-lock') return reply(run(() => writeGroupLock(msg.windowId, msg.groupId, msg.locked)));
  if (msg.type === 'side-pocket:info') return reply(run(async () => ({ deviceId, name: await getName(), share: await shareOn() })));
  return false;
});

/* ---------- 侧栏放在 Chrome 侧边栏里 ---------- */

/** 点工具栏图标 / 按快捷键：由 Chrome 打开或关闭侧边栏 */
async function setupSidePanel() {
  await chrome.sidePanel.setOptions({ enabled: true, path: 'sidepanel.html' }).catch(() => {});
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(async () => {
  await setupSidePanel();
  // 0.5.x / 0.6.0 浮出侧栏用过的本机状态
  await chrome.storage.local.remove(['ui.pinned', 'nativePanelOpen', 'ui.peekHandoff']).catch(() => {});
});
chrome.runtime.onStartup.addListener(() => setupSidePanel());

// 每次 service worker 启动：读书签、清理旧数据、上传本机清单（内容没变时不写）
run(() => {});

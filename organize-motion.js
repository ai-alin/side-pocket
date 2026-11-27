// 整理动画只读取侧栏的 DOM。真实标签和分组由 Chrome 管，动画结束会清掉临时样式。
// 点阵只画窗口列表看得见的部分；系统要求减少动态效果时不启用画布，重排只淡入。
import Motion from './motion.js';

const { S, step, clamp, moving, wake, after, cancel } = Motion;
const list = document.querySelector('#tabs');
const scroll = document.querySelector('#scroll');
const wand = document.querySelector('#organize svg');
const canvas = document.querySelector('#organize-fx');
const morph = document.querySelector('#organize-morph');
const spin = morph.querySelector('.organize-spin');
const working = morph.querySelector('.organize-working');
const done = morph.querySelector('.organize-done');
const mark = done.querySelector('path');
const message = done.querySelector('.organize-text');
const undoButton = done.querySelector('button');

const W = S(0, 300, 22), A = S(0, 300, 28), P = S(0, 300, 28);
const D = S(0, 220, 20), G = S(0, 200, 30), K = S(0, 120, 20);
const B = S(1, 520, 16), R = S(0, 300, 28);
const morphSprings = [W, A, P, D, G, K];
const TICK = 'M5 12.5l4.5 4.5L19 7.5';
const CROSS = 'M7 7l10 10M17 7L7 17';
const darkMode = matchMedia('(prefers-color-scheme: dark)');
const rowMem = new Map();
let ctx, matrixTime = 0, rotation = 0;
let matrixTimer, markTimer, holdTimer, leaveTimer;

function stopMatrix() {
  cancel(matrixTimer);
  canvas.hidden = true;
  if (ctx) {
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  R.x = R.t = R.v = 0;
  rowMem.clear();
}

function hideResult() {
  cancel(markTimer);
  cancel(holdTimer);
  cancel(leaveTimer);
  morph.hidden = true;
  done.inert = true;
  undoButton.hidden = true;
  working.textContent = message.textContent = message.title = '';
  for (const s of morphSprings) s.x = s.t = s.v = 0;
}

function pressWand() {
  if (document.documentElement.classList.contains('booting')) return;
  B.x = 0.82;
  B.v = 0;
  wand.style.transform = 'scale(0.82)';
  wake();
}

function begin(text) {
  hideResult();
  stopMatrix();
  morph.hidden = false;
  morph.classList.remove('bad');
  paintMorph();
  working.textContent = text;
  rotation = 0;
  A.t = P.t = 1;
  if (!Motion.reduce && !document.documentElement.classList.contains('booting')) {
    ctx ||= canvas.getContext('2d');
    matrixTime = 0;
    canvas.hidden = false;
    R.t = 1;
  }
  wake();
}

function showResult(text, { failed = false, undo = !failed, tone = failed ? 'warn' : 'ok' } = {}) {
  if (P.t === 0) hideResult(); // 没有等待中的圆圈时，重新进场
  if (!canvas.hidden) {
    R.t = 0;
    cancel(matrixTimer);
    matrixTimer = after(0.46, stopMatrix);
  }
  morph.hidden = false;
  morph.classList.toggle('bad', failed);
  morph.style.setProperty('--mix', `var(--${tone})`);
  working.textContent = '';
  mark.setAttribute('d', failed ? CROSS : TICK);
  message.textContent = message.title = text;
  undoButton.hidden = !undo;
  P.t = 0;
  A.t = W.t = G.t = D.t = 1;
  markTimer = after(0.15, () => { K.t = 1; });
  holdTimer = after(failed ? 8 : 10, () => {
    done.inert = true;
    D.t = G.t = K.t = W.t = 0;
    leaveTimer = after(0.25, () => {
      A.t = 0;
      leaveTimer = after(0.5, hideResult);
    });
  });
  paintMorph();
  wake();
}

function paintMorph() {
  const a = clamp(A.x, 0, 1);
  const d = clamp(D.x, 0, 1);
  morph.style.opacity = a;
  morph.style.transform = `translateY(${(1 - a) * 8}px)`;
  morph.style.setProperty('--wide', W.x);
  morph.style.setProperty('--tint', clamp(G.x, 0, 1));
  spin.style.opacity = clamp(P.x, 0, 1);
  spin.style.transform = Motion.reduce ? '' : `rotate(${rotation % 360}deg)`;
  done.style.opacity = d;
  done.style.transform = `translateY(${(1 - d) * 10}px)`;
  done.inert = D.t === 0 || d < 0.8 || W.x < 0.85;
  mark.style.strokeDashoffset = 1 - clamp(K.x, 0, 1);
}

Motion.register({
  active: () => moving(B) || !canvas.hidden
    || (!morph.hidden && (morphSprings.some(moving) || (!Motion.reduce && P.t === 1))),
  frame(dt) {
    if (!Motion.reduce && P.t === 1) rotation += dt * 360 * 1.4;
    if (!canvas.hidden) matrixTime += dt;
    for (const s of morphSprings) step(s, dt);
    step(B, dt);
    step(R, dt);
  },
  render() {
    wand.style.transform = moving(B) ? `scale(${B.x})` : '';
    if (!morph.hidden) paintMorph();
    if (canvas.hidden) return;
    if (Motion.reduce) stopMatrix();
    else drawMatrix(clamp(R.x, 0, 1));
  },
});

const PAL_DARK = [[255, 61, 216], [247, 168, 232], [198, 155, 255], [62, 201, 255], [94, 215, 247]];
const PAL_LIGHT = [[242, 42, 202], [235, 118, 212], [162, 110, 245], [34, 178, 245], [22, 194, 224]];

/** 在环形色盘上平滑取色，避免跳色。 */
function sampleRGB(u, dark) {
  const pal = dark ? PAL_DARK : PAL_LIGHT;
  const pos = ((u % 1 + 1) % 1) * pal.length;
  const i = Math.floor(pos);
  const f = pos - i;
  const s = f * f * (3 - 2 * f);
  const a = pal[i], b = pal[(i + 1) % pal.length];
  return a.map((channel, j) => channel + (b[j] - channel) * s);
}

const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;
// 开场稍亮，长时间等待时渐渐柔和。
const calmEnergy = (t) => (0.58 + 0.42 * Math.exp(-t / 2.4)) * (0.91 + 0.09 * Math.sin(t * 1.15));

function prepCanvas() {
  const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { w, h, dark: darkMode.matches };
}

/** 坐标以侧栏视口为准。先排除屏外的组和行，再给能看见的行和图标取精确坐标。 */
function getListGeo(h) {
  const sr = scroll.getBoundingClientRect();
  const lr = list.getBoundingClientRect();
  const clipTop = Math.max(lr.top - 4, sr.top, 0);
  const clipBottom = Math.min(lr.bottom + 4, sr.bottom, h);
  const rows = [];
  const geo = { clipTop, clipBottom, listTop: lr.top, rows };
  if (!lr.height || clipBottom <= clipTop) return geo;
  const visible = (top, height) => top + height > clipTop && top < clipBottom;
  function readRow(el, parentTop) {
    if (!visible(parentTop + el.offsetTop, el.offsetHeight)) return;
    const r = el.getBoundingClientRect();
    if (!visible(r.top, r.height)) return;
    const f = el.querySelector('.fav').getBoundingClientRect();
    rows.push({ id: el.dataset.tab, midY: (r.top + r.bottom) / 2, favX: (f.left + f.right) / 2, favY: (f.top + f.bottom) / 2 });
  }
  for (const item of list.children) {
    if (item.matches('.row.tab')) {
      readRow(item, lr.top);
    } else if (!item.classList.contains('collapsed') && visible(lr.top + item.offsetTop, item.offsetHeight)) {
      const children = item.querySelector('.group-children');
      const top = lr.top + item.offsetTop + children.offsetTop;
      for (const row of children.children) readRow(row, top);
    }
  }
  return geo;
}

/** 方向一：点阵波澜 —— 还原参考图细腻点阵 + 不规则丝绸光折，波峰扫过顺带点亮图标与行首细标 */
function drawMatrix(prog) {
  const { w, h, dark } = prepCanvas();
  const { clipTop, clipBottom, listTop, rows } = getListGeo(h);
  if (clipBottom <= clipTop || prog <= 0.002) return;
  const t = matrixTime;
  const energy = calmEnergy(t);
  const span = Math.max(clipBottom - clipTop, 200);

  ctx.save();
  ctx.beginPath(); ctx.rect(0, clipTop, w, clipBottom - clipTop); ctx.clip();

  // 1. 细腻点阵场：只在弯曲游走的液态波峰里绽放，空白处保持 100% 纯底色
  const step = 5.5;
  const yStart = Math.floor(clipTop / step) * step + step * 0.5;
  for (let y = yStart; y <= clipBottom; y += step) {
    const ny = (y - listTop) / span;
    // 判断该像素行是靠近行缝还是文字中心，文字中心略收敛半径和透明度保证字迹锐利
    let nearTextY = 0;
    for (let k = 0; k < rows.length; k++) {
      const dy = Math.abs(y - rows[k].midY);
      if (dy < 9.5) { nearTextY = 1 - dy / 9.5; break; }
    }
    for (let x = 14; x <= w - 12; x += step) {
      const nx = x / w;
      // 双频相位扭曲，形成不规则的丝绸波褶
      const warp = 0.15 * Math.sin(ny * 4.3 - t * 1.15 + nx * 2.2)
                 + 0.09 * Math.cos(nx * 5.2 + t * 0.85 - ny * 2.8);
      const w1 = Math.pow(0.5 + 0.5 * Math.cos((ny * 1.28 + warp - t * 0.44) * Math.PI * 2), 2.5);
      const w2 = Math.pow(0.5 + 0.5 * Math.cos((ny * 0.82 - nx * 0.58 - warp * 0.7 - t * 0.28 + 0.36) * Math.PI * 2), 3.1);
      const raw = Math.min(1, w1 * 0.88 + w2 * 0.56);
      if (raw < 0.17) continue;
      const v = (raw - 0.17) / 0.83;
      // 标题文字密集带（x: 38~275 的行中心）柔和退让，右侧留白与行缝保持饱满点阵光感
      const inTitleX = x > 38 && x < 275 ? Math.sin(clamp((x - 38) / 237, 0, 1) * Math.PI) : 0;
      const textMask = nearTextY * inTitleX;
      const textAtten = 1 - (dark ? 0.72 : 0.58) * textMask;
      const r = (0.42 + 1.38 * v * (0.62 + 0.38 * textAtten)) * prog;
      if (r < 0.25) continue;
      const u = nx * 0.62 + ny * 0.36 + warp * 0.9 - t * 0.11;
      const col = sampleRGB(u, dark);
      // 仅在非文字核心区微提亮出参考球般的珍珠高光，确保深色底白字始终锐利
      if (dark && v > 0.62 && textMask < 0.28) {
        const hi = (v - 0.62) * 0.55;
        col[0] += (255 - col[0]) * hi; col[1] += (255 - col[1]) * hi; col[2] += (255 - col[2]) * hi;
      }
      const alpha = v * energy * prog * textAtten * (dark ? 0.70 : 0.60);
      ctx.fillStyle = rgba(col, alpha);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. 语义关联：波峰经过的标签行会留下渐退的「已扫读」行首细标与图标轻光环
  for (const row of rows) {
    const nx = row.favX / w;
    const ny = (row.midY - listTop) / span;
    const warp = 0.15 * Math.sin(ny * 4.3 - t * 1.15 + nx * 2.2) + 0.09 * Math.cos(nx * 5.2 + t * 0.85 - ny * 2.8);
    const hit = Math.pow(0.5 + 0.5 * Math.cos((ny * 1.28 + warp - t * 0.44) * Math.PI * 2), 3.0);
    const u = nx * 0.62 + ny * 0.36 + warp * 0.9 - t * 0.11;
    const prev = rowMem.get(row.id) || { v: 0, u };
    // 被扫到时快速亮起，随后平缓沉降保留淡淡余晖
    const nextV = hit > prev.v ? prev.v + (hit - prev.v) * 0.35 : Math.max(0.16, prev.v * 0.985);
    const nextU = hit > 0.55 ? u : prev.u;
    rowMem.set(row.id, { v: nextV, u: nextU });
    const col = sampleRGB(nextU, dark);
    const barH = 14 * prog * (0.65 + 0.35 * nextV);
    // 行首 2.5px 圆角细标
    ctx.fillStyle = rgba(col, nextV * energy * prog * (dark ? 0.92 : 0.84));
    ctx.beginPath();
    ctx.roundRect(row.favX - 15.5, row.midY - barH / 2, 2.5, barH, 1.5);
    ctx.fill();
    // 波峰正中时，在图标旁画一圈细光。
    if (hit > 0.35) {
      const halo = (hit - 0.35) / 0.65;
      ctx.strokeStyle = rgba(col, halo * energy * prog * (dark ? 0.72 : 0.56));
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(row.favX, row.favY, 10.5 + halo * 1.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------- 列表重排 ---------- */

let flips = [], enters = [];
let fade;

function clearReflow() {
  for (const { row } of flips) row.style.removeProperty('transform');
  for (const { well, head } of enters) {
    well.style.removeProperty('--wa');
    head.style.removeProperty('opacity');
    head.style.removeProperty('transform');
  }
  flips = [];
  enters = [];
  fade?.cancel();
  fade = null;
  list.classList.remove('reflowing');
}

const tabRows = () => list.querySelectorAll('.row.tab');
const groupWells = () => list.querySelectorAll('.group-well');

// 用标签 id 配对。移入或移出组时 patchChildren 会换节点，旧节点只用来读坐标。
function captureReflow() {
  clearReflow();
  if (!list.offsetHeight || document.hidden || document.documentElement.classList.contains('booting')) return null;
  if (Motion.reduce) return { reduced: true };
  const tops = new Map();
  for (const row of tabRows()) {
    if (!row.closest('.group-well.collapsed')) tops.set(row.dataset.tab, row.getBoundingClientRect().top);
  }
  return { tops, groups: new Set([...groupWells()].map((well) => well.dataset.groupWell)) };
}

function playReflow(before) {
  if (!before || !list.offsetHeight) return;
  if (Motion.reduce || before.reduced) {
    const animation = list.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    fade = animation;
    animation.onfinish = () => { if (fade === animation) fade = null; };
    return;
  }
  for (const row of tabRows()) {
    const oldTop = before.tops.get(row.dataset.tab);
    if (oldTop == null || row.closest('.group-well.collapsed')) continue;
    const dy = oldTop - row.getBoundingClientRect().top;
    if (Math.abs(dy) >= 0.5) {
      const s = S(dy, 260, 21);
      s.t = 0;
      flips.push({ row, s });
    }
  }
  for (const well of groupWells()) {
    if (before.groups.has(well.dataset.groupWell)) continue;
    enters.push({ well, head: well.querySelector('.group-head'), s: S(0, 420, 32), delay: 0.08 + enters.length * 0.045 });
  }
  paintReflow();
  wake();
}

// 增量渲染可能重写 style；在同一轮里给仍在列表的节点补回动画样式。
function paintReflow() {
  if (!flips.length && !enters.length) return;
  flips = flips.filter(({ row, s }) => {
    const active = list.contains(row) && !row.closest('.group-well.collapsed') && moving(s);
    if (active) row.style.transform = `translateY(${s.x}px)`;
    else row.style.removeProperty('transform');
    return active;
  });
  enters = enters.filter(({ well, head, s, delay }) => {
    if (list.contains(well) && (delay > 0 || moving(s))) {
      const x = clamp(s.x, 0, 1);
      well.style.setProperty('--wa', x);
      head.style.opacity = x;
      head.style.transform = `translateY(${(1 - x) * 6}px)`;
      return true;
    }
    well.style.removeProperty('--wa');
    head.style.removeProperty('opacity');
    head.style.removeProperty('transform');
    return false;
  });
  list.classList.toggle('reflowing', flips.length > 0);
}

Motion.register({
  active: () => flips.length > 0 || enters.length > 0,
  frame(dt) {
    for (const { s } of flips) step(s, dt);
    for (const entry of enters) {
      entry.delay -= dt;
      if (entry.delay > 0) continue;
      entry.s.t = 1;
      step(entry.s, dt);
    }
  },
  render() {
    if (Motion.reduce) clearReflow();
    else paintReflow();
  },
});

export default { pressWand, begin, showResult, hideResult, undoButton, captureReflow, playReflow, paintReflow };

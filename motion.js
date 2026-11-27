// 侧栏的弹簧共用一条逐帧循环，每帧分四小步。静止时停帧，有新目标或效果才唤醒。
// 延时走真实时间，药丸停留和错峰进场不受帧率影响，也不用空转等计时器。
const preference = matchMedia('(prefers-reduced-motion: reduce)');
let reduce = preference.matches;
const components = [];
let frameId = null;
let last = 0;

const S = (x, k, c) => ({ x, v: 0, t: x, k, c });
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const moving = (s) => s.x !== s.t || s.v !== 0;

function step(s, dt) {
  if (!moving(s)) return;
  const damping = reduce ? 2 * Math.sqrt(s.k) : s.c;
  s.v += (-s.k * (s.x - s.t) - damping * s.v) * dt;
  s.x += s.v * dt;
  if (Math.abs(s.x - s.t) < 0.001 && Math.abs(s.v) < 0.01) {
    s.x = s.t;
    s.v = 0;
  }
}

function loop(now) {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 1 / 30);
  last = now;
  const working = components.filter((component) => component.active());
  for (let i = 0; i < 4; i++) {
    for (const component of working) component.frame(dt / 4);
  }
  for (const component of working) component.render();
  frameId = components.some((component) => component.active()) ? requestAnimationFrame(loop) : null;
}

function wake() {
  if (frameId != null || !components.some((component) => component.active())) return;
  last = performance.now();
  frameId = requestAnimationFrame(loop);
}

function after(seconds, fn) {
  return setTimeout(() => {
    fn();
    wake();
  }, seconds * 1000);
}

preference.addEventListener('change', (e) => {
  reduce = e.matches;
  wake();
});

export default {
  S, step, clamp, moving, wake, after, cancel: clearTimeout,
  register(component) { components.push(component); wake(); },
  get reduce() { return reduce; },
};

// 屏幕坐标下的增量旋转。在相机的右、上方向上转，不改变摄影棚。
import { Quaternion, Vector3 } from 'three';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Only the projected object takes the gesture. Empty canvas stays scrollable.
export function turnPad(parent) {
  const el = document.createElement('span');
  el.className = 'turn-pad';
  Object.assign(el.style, {
    position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
    clipPath: 'circle(50%)', touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none',
    webkitTouchCallout: 'none', cursor: 'grab',
  });
  parent.append(el);
  return el;
}

export class Turn {
  constructor(node, width, change, accept, incline = 0) {
    this.q = new Quaternion();
    this.axis = new Vector3();
    this.speed = 0;
    this.held = null;
    const move = (x, y, t) => {
      const h = this.held;
      if (!h.drag && Math.hypot(x - h.x, y - h.y) < 3) return;
      const dx = x - h.x, dy = y - h.y, length = Math.hypot(dx, dy);
      if (!length) return;
      h.drag = true;
      const r = Math.PI * length / Math.max(1, h.width);
      this.axis.set(dy, dx * Math.cos(incline), dx * Math.sin(incline)).normalize();
      this.rotate(r);
      this.speed = Math.min(h.touch ? 7 : 12, r * 1000 / Math.max(8, t - h.t));
      Object.assign(h, { x, y, t });
      change('drag');
    };
    // Keep the non-passive fallback local to a captured drag on touch WebKit.
    node.addEventListener('touchmove', e => {
      if (this.held && e.cancelable) e.preventDefault();
    }, { passive: false });
    node.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || this.held || !accept(e)) return;
      const touch = e.pointerType === 'touch';
      this.held = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, width: width(), drag: false, touch };
      this.coastTime = touch ? 0.09 : 0.19;
      this.speed = 0;
      node.setPointerCapture(e.pointerId);
    });
    node.addEventListener('pointermove', e => {
      if (this.held?.id === e.pointerId) move(e.clientX, e.clientY, e.timeStamp);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, e => {
      const h = this.held;
      if (h?.id !== e.pointerId) return;
      const up = type === 'pointerup';
      if (up) move(e.clientX, e.clientY, e.timeStamp);
      this.held = null;
      if (!up || calm.matches || e.timeStamp - h.t > 68 || this.speed < 1.8) this.speed = 0;
      if (up && !h.drag) {
        const a = this.tap;
        if (a && e.timeStamp - a.t < 340 && Math.hypot(h.x - a.x, h.y - a.y) < 22) {
          this.tap = null;
          this.q.identity();
          change('reset');
          return;
        }
        this.tap = h;
        change('pick');
      } else { this.tap = null; change('end'); }
    });
  }
  rotate(angle) {
    this.q.premultiply(new Quaternion().setFromAxisAngle(this.axis, angle)).normalize();
  }
  step(dt) {
    if (this.held || !this.speed) return false;
    const decay = Math.exp(-dt / this.coastTime);
    this.rotate(this.speed * this.coastTime * (1 - decay));
    this.speed *= decay;
    if (this.speed < 0.07 || calm.matches) this.speed = 0;
    return true;
  }
}

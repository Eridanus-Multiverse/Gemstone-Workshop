// 自适应分辨率（model-viewer 的 render scale、drei 的 AdaptiveDpr、Babylon 的 hardware scaling 同一个办法）：
// 动着的时候量帧时间，跟不上屏幕就一级级降像素比，跟得上了再试着升回去；停稳了用满分辨率，累积抗锯齿（accum.js）把清晰补回来。
// 预算是这台设备自己量出来的：屏幕刷一帧多久，取见过的最短帧间隔（空闲时 rAF 就跟着屏幕走），不按机型猜；但不低于 60 赫兹那一帧（16.67 毫秒）：
//   120 赫兹的屏照它自己算，动着时要追 120 帧，分辨率会为这个一路降下去，而转一颗石头 60 帧已经够顺；比 60 赫兹慢的屏（省电模式的 30 赫兹）照它自己的帧间隔。
// 每帧更新，平滑后的间隔超过预算 1.5 倍（掉到刷新率三分之二以下）就降一级；回到预算 1.15 倍以内、离上次降级过了 wait 毫秒就升一级，
// 升上去约一秒内又掉下来，wait 翻倍（最多 32 秒），免得在两级之间来回跳。
const STEPS = [1, 0.79, 0.63, 0.5, 0.4];   // 每级像素少约四成；最低四成像素比：再低石头的刻面糊成一片
const KEY = 'gem-render-level';

export class Scaler {
  constructor() {
    Object.assign(this, { level: 0, avg: null, P: Infinity, wait: 2000, since: 0, upAt: -1e9 });   // P：见过的最短帧间隔
    try {
      const level = Number(sessionStorage.getItem(KEY));
      if (Number.isInteger(level) && level >= 0 && level < STEPS.length) this.level = level;
    } catch {}   // 禁用存储时只记本页
  }
  get scale() { return STEPS[this.level]; }
  // 每帧报一次：dt 毫秒（两帧 rAF 时间戳之差），moving 这一帧在不在动；返回现在该用的倍数（停着是 1）
  tick(dt, moving) {
    if (dt > 0 && dt < 250) this.P = Math.min(this.P, dt);   // 切走页面回来那一大下不算
    const P = Math.max(1000 / 60, this.P);
    if (!moving) { this.avg = null; return 1; }
    if (dt <= 0 || dt >= 250) return this.scale;
    this.since += dt;
    this.avg ??= P;
    this.avg += Math.max(-5, Math.min(5, 0.2 * (dt - this.avg)));
    if (this.avg > 1.5 * P && this.level < STEPS.length - 1) {
      if (this.since - this.upAt < 60 * P) this.wait = Math.min(32000, this.wait * 2);   // 刚升上去就掉回来：下回多等一倍
      this.level++; this.since = 0; this.upAt = -1e9;
    } else if (this.avg < 1.15 * P && this.level > 0 && this.since > this.wait) {
      this.level--; this.since = 0; this.upAt = 0;
    } else return this.scale;
    this.avg = 1.325 * P;   // 换级后从两条阈值的中间重新量
    try { sessionStorage.setItem(KEY, String(this.level)); } catch {}
    return this.scale;
  }
}

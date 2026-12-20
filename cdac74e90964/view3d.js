// Khối 3D trên canvas: kéo để nhìn quanh, chụm hoặc lăn chuột để phóng to, vuốt ô để xoay lớp.
import * as cube from './cube.mjs';

export const EMPTY = '#5b6472';
const pair = (text) => text.split(',').map(Number);
const ease = (t) => t * t * (3 - 2 * t);
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class CubeView {
  constructor(canvas, { puzzle, state, colors, letters = false, interactive = true, onTap, onTurn } = {}) {
    Object.assign(this, { canvas, puzzle, state, colors, letters, onTap, onTurn });
    this.context = canvas.getContext('2d');
    this.home = pair(cube.homeAngle(puzzle));
    [this.yaw, this.pitch] = this.home;
    this.zoom = 1; this.sway = [0, 0, 1]; this.move = ''; this.progress = 0; this.hint = ''; this.marked = [];
    this.alive = true; this.run = 0;
    this.sizes = new ResizeObserver(() => this.draw()); this.sizes.observe(canvas);
    if (interactive) this.listen();
  }

  destroy() { this.alive = false; this.run++; this.sizes.disconnect(); }

  set(values) { Object.assign(this, values); this.draw(); }

  get angle() { return [this.yaw + this.sway[0], Math.max(-88, Math.min(88, this.pitch + this.sway[1])), this.zoom * this.sway[2]]; }

  /** Gộp nhiều lần yêu cầu trong một khung hình thành một lần vẽ. Đứng yên thì không vẽ. */
  draw() {
    if (this.waiting || !this.alive) return;
    this.waiting = requestAnimationFrame(() => {
      this.waiting = 0;
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2.5);
      if (!w || !h || !this.alive) return;
      if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(h * ratio)) {
        this.canvas.width = Math.round(w * ratio); this.canvas.height = Math.round(h * ratio);
      }
      this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const glow = this.marked.length && !calm.matches ? 0.72 + 0.28 * Math.sin(performance.now() / 210) : 1;
      cube.draw(this.context, this.puzzle, this.state, ...this.angle, w, h, this.move, this.progress, this.hint, this.marked.join(','), glow, this.letters, [...this.colors, EMPTY].join(','));
      if (this.marked.length && !calm.matches) this.draw();
    });
  }

  box() { return [this.puzzle, ...this.angle, this.canvas.clientWidth, this.canvas.clientHeight]; }

  // Chạm để giành quyền điều khiển góc nhìn, không ngắt nước giải đang phát.
  takeControl() {
    if (this.cameraRun === this.run) this.run++;
  }

  resetView() {
    this.takeControl();
    [this.yaw, this.pitch] = this.home;
    this.zoom = 1;
    if (this.resetButton) this.resetButton.hidden = true;
    this.draw();
  }

  listen() {
    const c = this.canvas, fingers = new Map();
    this.resetButton = c.parentElement?.querySelector('.reset-view');
    this.resetButton?.addEventListener('click', () => this.resetView());
    const adjusted = () => { if (this.resetButton) this.resetButton.hidden = false; };
    let sticker = -1, from = null, moved = false, used = false, spread = 0, lastTap = null;
    c.addEventListener('pointerdown', (e) => {
      this.takeControl();
      c.setPointerCapture(e.pointerId); fingers.set(e.pointerId, e);
      if (fingers.size === 1) { sticker = this.onTap || this.onTurn ? cube.pick(...this.box(), e.offsetX, e.offsetY) : -1; from = e; moved = used = false; }
      else { used = moved = true; spread = this.gap(fingers); }
    });
    c.addEventListener('pointermove', (e) => {
      const last = fingers.get(e.pointerId);
      if (!last) return;
      fingers.set(e.pointerId, e);
      if (fingers.size > 1) {
        const now = this.gap(fingers);
        if (spread) this.set({ zoom: Math.max(0.6, Math.min(2.2, this.zoom * now / spread)) });
        adjusted(); spread = now; return;
      }
      const dx = e.offsetX - from.offsetX, dy = e.offsetY - from.offsetY, far = Math.hypot(dx, dy);
      if (far > 7) moved = true;
      if (!moved || used) return;
      if (this.onTurn && sticker >= 0) {
        if (far > 16) { const move = cube.swipe(...this.box(), sticker, dx, dy); used = true; if (move) this.onTurn(move); }
      } else {
        adjusted();
        const k = 220 / Math.min(c.clientWidth, c.clientHeight);
        this.set({ yaw: this.yaw - (e.offsetX - last.offsetX) * k, pitch: Math.max(-88, Math.min(88, this.pitch + (e.offsetY - last.offsetY) * k)) });
      }
    });
    const up = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      const previous = lastTap;
      lastTap = null;
      if (e.type === 'pointerup' && !moved) {
        if (this.onTap && sticker >= 0) this.onTap(sticker);
        else if (previous && e.timeStamp - previous.timeStamp < 320 && Math.hypot(e.clientX - previous.clientX, e.clientY - previous.clientY) < 28) this.resetView();
        else lastTap = e;
      }
      if (fingers.size === 0) sticker = -1;
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.takeControl(); adjusted(); this.set({ zoom: Math.max(0.6, Math.min(2.2, this.zoom * Math.exp(-e.deltaY / 900))) }); }, { passive: false });
  }

  gap(fingers) { const [a, b] = [...fingers.values()]; return Math.hypot(a.offsetX - b.offsetX, a.offsetY - b.offsetY); }

  /** Chạy [step] từ 0 đến 1 trong [millis]. Trả về false nếu bị việc khác chen ngang. */
  animate(millis, step, run = ++this.run) {
    return new Promise((done) => {
      const start = performance.now();
      const frame = (now) => {
        if (run !== this.run || !this.alive) return done(false);
        const t = Math.min(1, Math.max(0, (now - start) / millis));
        step(t); this.draw();
        if (t < 1) requestAnimationFrame(frame); else done(true);
      };
      if (millis <= 0) { step(1); this.draw(); done(true); } else requestAnimationFrame(frame);
    });
  }

  face(index) {
    const [yaw, pitch] = pair(cube.faceAngle(this.puzzle, index)), y = this.yaw, p = this.pitch;
    this.home = [yaw, pitch];
    this.cameraRun = ++this.run;
    const turn = ((yaw - y) % 360 + 540) % 360 - 180;
    return this.animate(calm.matches ? 0 : 320, (t) => { this.yaw = y + turn * ease(t); this.pitch = p + (pitch - p) * ease(t); }, this.cameraRun);
  }

  spin() {
    const y = this.yaw;
    if (calm.matches) return;
    this.cameraRun = ++this.run;
    this.animate(9000, (t) => { this.yaw = y + 360 * ease(t); }, this.cameraRun);
  }

  /** Dừng mọi chuyển động và bỏ nước đang xoay dở. */
  halt() { this.run++; this.move = ''; this.progress = 0; this.sway = [0, 0, 1]; }

  async turn(move, speed = 1) {
    const angle = Math.abs(cube.degrees(this.puzzle, move)), run = ++this.run;
    this.move = move; this.progress = 0;
    const ok = await this.animate(calm.matches ? 0 : 350 / speed * (angle > 150 ? 1.7 : angle > 100 ? 1.2 : 1), (t) => { this.progress = t; }, run);
    if (ok) { this.state = cube.apply(this.state, move); this.move = ''; this.draw(); }
    return ok;
  }

  /** Trộn như cầm trên tay: khối xoay đủ một vòng, nghiêng qua lại, các nước nhanh chậm không đều. */
  async shuffle(moves, end, onStep) {
    this.halt();
    const run = ++this.run, n = moves.length;
    if (calm.matches || !n) { this.set({ state: end }); onStep?.(-1); return true; }
    this.state = cube.solvedState(this.puzzle);
    const average = Math.min(3200, Math.max(900, n * 135)) / n;
    for (let i = 0; i < n; i++) {
      const edge = i < 2 || i >= n - 2 ? 1.35 : 1, half = Math.abs(cube.degrees(this.puzzle, moves[i])) > 150 ? 1.3 : 1;
      onStep?.(i); this.move = moves[i];
      const ok = await this.animate(average * (0.7 + Math.random() * 0.5) * edge * half, (t) => {
        this.progress = t;
        const all = (i + t) / n, rise = Math.min(1, Math.min(all, 1 - all) * 5);
        this.sway = [360 * ease(all) + rise * 16 * Math.sin(6 * Math.PI * all), rise * (14 * Math.sin(4 * Math.PI * all) - 4), 1 - 0.07 * rise];
      }, run);
      if (!ok) { if (this.alive) onStep?.(-1); return false; }
      this.state = cube.apply(this.state, moves[i]); this.move = '';
    }
    this.sway = [0, 0, 1]; this.set({ state: end }); onStep?.(-1);
    return true;
  }
}

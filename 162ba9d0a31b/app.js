// Solve My Cube bản web. Mọi phép tính (hình học, kiểm tra màu, bộ giải) là đúng mã Kotlin của app Android, biên dịch sang WebAssembly.
import * as cube from './cube.mjs';
import { CubeView, EMPTY, calm } from './view3d.js';
import { STORE } from './config.js';
import { LANGUAGES, STANDARD, bright, button, clock, confirm, h, icon, install, installed, loadWords, offerApp, result, save, sheet, store, t, tick, toast, tool } from './kit.js';

const KINDS = Object.fromEntries(JSON.parse(cube.puzzles()).map((p) => [p.id, p]));
const NAMES = {
  222: '2×2', 333: '3×3', 444: '4×4', 555: '5×5', pyram: 'Pyraminx', skewb: 'Skewb', ivy: 'Ivy', dino: 'Dino', 223: 'Tower 2×2×3', 332: 'Domino 3×3×2', 331: 'Floppy 3×3×1',
  void: 'Void 3×3', 666: '6×6', 777: '7×7', minx: 'Megaminx', sq1: 'Square-1', clock: 'Clock',
};
const GROUPS = [['group_cubes', ['222', '333', '444', '555', 'void']], ['group_cuboids', ['223', '332', '331']], ['group_shapes', ['pyram', 'skewb', 'ivy', 'dino']], ['group_timer_only', ['666', '777', 'minx', 'sq1', 'clock']]];
const FACES = { U: 'face_up', R: 'face_right', F: 'face_front', D: 'face_down', L: 'face_left', B: 'face_back' };
const COLORS = ['color_white', 'color_red', 'color_green', 'color_yellow', 'color_orange', 'color_blue'];
const main = document.getElementById('main');

const kind = (id = store.puzzle) => KINDS[id];
const current = () => KINDS[store.puzzle]?.solvable ? store.puzzle : '333';
const palette = (id) => KINDS[id].palette.map((i) => store.colors[i]);
const faceCount = (id) => KINDS[id].sizes.length;
const start = (id, face) => KINDS[id].sizes.slice(0, face).reduce((a, b) => a + b, 0);
const faceOf = (id, index) => { let f = 0; while (index >= KINDS[id].sizes[f]) index -= KINDS[id].sizes[f++]; return f; };
const faceName = (id, face) => t(FACES[(id === 'pyram' ? 'FLRD' : 'URFDLB')[face]]);
const colorName = (id, color) => color < 0 ? t('color_empty') : t(COLORS[KINDS[id].palette[color]]);
const cells = (state) => [...state.slice(state.indexOf(':') + 1)].map((c) => c === '.' ? -1 : parseInt(c, 16));
const pack = (id, list) => `${id}:${list.map((c) => c < 0 ? '.' : c.toString(16)).join('')}`;
const blank = (id) => { const list = Array(start(id, faceCount(id))).fill(-1); KINDS[id].centers.forEach((i, face) => { list[i] = face; }); return list; };
const layout = (() => { const cache = {}; return (id, face) => cache[`${id}${face}`] ??= JSON.parse(cube.faceLayout(id, face)); })();

/** Nói nước xoay bằng lời, giống hệt app Android. */
function describe(id, move) {
  if ('xyz'.includes(move[0])) return t('turn_whole');
  const depth = /\d/.test(move[0]) ? Number(move[0]) : 0, letter = depth ? move[1] : move[0], box = ['CUBE', 'CUBOID'].includes(KINDS[id].family);
  const layer = 'MES'.includes(letter) ? t('layer_middle')
    : !box ? t(id === 'pyram' && letter === letter.toLowerCase() ? 'tip_named' : 'corner_named', id === 'pyram' ? letter.toUpperCase() : letter)
    : move.includes('w') ? t('layer_wide', t(FACES[letter]), depth || 2) : depth ? t('layer_inner', t(FACES[letter]), depth) : t(FACES[letter]);
  return `${layer} · ${t(move.endsWith('2') ? 'turn_half' : move.endsWith("'") ? 'turn_ccw' : 'turn_cw')}`;
}

// ---------- Bộ giải ở Worker ----------
/** Hai luồng riêng: dựng bảng cho 5×5 mất vài giây, không được làm nút Trộn phải đợi. */
const workers = {}, waiting = new Map();
let jobs = 0;
function ask(message, reply) {
  const name = message.type === 'scramble' ? 'scramble' : 'solve', id = ++jobs;
  if (!workers[name]) {
    const w = workers[name] = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    // Worker chưa nạp xong thì tin nhắn gửi tới sẽ mất, nên giữ lại cho tới khi nó báo sẵn sàng.
    w.early = [];
    w.onmessage = ({ data }) => {
      if (data.kind === 'ready') { w.early.forEach((m) => w.postMessage(m)); w.early = null; } else waiting.get(data.id)?.(data);
    };
    w.onerror = (e) => { console.error('worker', e.message); waiting.forEach((f) => f({ kind: 'failed', json: 'ERROR' })); };
  }
  if (reply) waiting.set(id, reply);
  const w = workers[name], full = { id, ...message };
  w.early ? w.early.push(full) : w.postMessage(full);
  return () => waiting.delete(id);
}
/** Không có [turns] thì trộn theo luật thi đấu. Có thì trộn để chơi: đúng bấy nhiêu nước, 0 là trộn kỹ. */
const scramble = (puzzle, turns) => new Promise((done, fail) => { const stop = ask({ type: 'scramble', puzzle, turns }, (r) => { stop(); r.kind === 'scramble' ? done(r) : fail(new Error(r.message)); }); });

// ---------- Điều hướng ----------
const TABS = [['solve', 'solve', 'nav_solve'], ['play', 'hand', 'nav_play'], ['timer', 'timer', 'nav_timer'], ['learn', 'school', 'nav_learn']];
let leave = () => {}; // việc dọn dẹp khi rời màn hiện tại
const go = (hash) => { location.hash === `#${hash}` ? show() : location.hash = hash; };
/** Dữ liệu đi kèm giữa các màn: khối đang nhập, khối cần giải. Giữ trong phiên để tải lại trang không mất. */
const flow = JSON.parse(sessionStorage.getItem('flow') || '{}');
const keep = (values) => { Object.assign(flow, values); sessionStorage.setItem('flow', JSON.stringify(flow)); };

function frame(title, { back, actions = [] } = {}) {
  document.getElementById('title').textContent = title;
  const b = document.getElementById('back');
  b.hidden = !back; b.replaceChildren(icon('back', true)); b.setAttribute('aria-label', t('action_back')); b.onclick = back || null;
  document.getElementById('actions').replaceChildren(...actions);
}

function show() {
  leave(); leave = () => {};
  document.body.classList.remove('immersive');
  const name = location.hash.slice(1) || 'solve';
  const screen = { solve: home, input, scan, solution, play, timer, stats: statsScreen, history: historyScreen, learn, lesson, cases: caseList, demo }[name] || home;
  const tab = { play: 'play', timer: 'timer', stats: 'timer', learn: 'learn', lesson: 'learn', cases: 'learn', demo: 'learn' }[name] || 'solve';
  document.getElementById('tabs').replaceChildren(...TABS.map(([id, image, label]) =>
    h('button', { type: 'button', id: `tab-${id}`, 'aria-current': id === tab ? 'page' : null, onclick: () => go(id) }, h('span', icon(image)), t(label))));
  main.scrollTop = 0;
  screen();
}

const settingsButton = () => tool('settings', t('screen_settings'), settings, { id: 'open-settings' });
const stage = () => {
  const canvas = h('canvas', { role: 'img', 'aria-label': NAMES[current()] });
  const reset = h('button.icon.reset-view', { type: 'button', hidden: true, 'aria-label': t('view_reset'), title: t('view_reset') }, icon('focus'));
  return [h('div.stage', canvas, reset), canvas];
};

/** Ảnh nhỏ của một khối, vẽ một lần. */
function thumb(id, state, size = 64) {
  const canvas = h('canvas', { 'aria-hidden': 'true' }), ratio = Math.min(devicePixelRatio || 1, 2), c = canvas.getContext('2d');
  canvas.width = canvas.height = size * ratio; c.scale(ratio, ratio);
  const [yaw, pitch] = cube.homeAngle(id).split(',').map(Number);
  cube.draw(c, id, state || cube.solvedState(id), yaw, pitch, 1, size, size, '', 0, '', '', 1, false, [...palette(id), EMPTY].join(','));
  return canvas;
}

function picker(onPick, all = false) {
  const id = all ? store.puzzle : current();
  return h('button.picker', { type: 'button', id: 'picker', 'aria-label': `${t('home_choose')}: ${NAMES[id]}`, onclick: () => {
    const close = sheet(h('h2', t('home_choose')), ...GROUPS.filter(([, ids]) => all || KINDS[ids[0]].solvable).flatMap(([title, ids]) => [h('h3', t(title)), h('div.kinds', ids.map((p) =>
      h('button', { type: 'button', id: `kind-${p}`, 'aria-pressed': String(p === id), onclick: () => { close(); save({ puzzle: p }); onPick(p); } },
        KINDS[p].solvable ? thumb(p) : h('span.blank', icon('timer')), NAMES[p])))]));
  } }, kind(id).solvable ? thumb(id, '', 44) : icon('timer'), h('span', NAMES[id]), icon('down'));
}

// ---------- Màn đầu ----------
function home() {
  const id = current(), [box, canvas] = stage();
  frame(t('app_name'), { actions: [settingsButton()] });
  main.replaceChildren(h('div.view.split', box, h('div.panel', picker(show),
    button('.main', 'camera', t('screen_scan'), () => go('scan'), { id: 'scan-start' }),
    button('', 'edit', t('screen_input'), () => { if (flow.board?.split(':')[0] !== id || flow.solved || flow.goal) keep({ board: pack(id, blank(id)), doubt: [], solved: false, goal: '' }); go('input'); }, { id: 'input-start' }),
    button('', 'history', t('screen_history'), () => go('history')), installed() ? null : button('', 'add', t('install_button'), install, { id: 'install' }))));
  const view = new CubeView(canvas, { puzzle: id, state: cube.solvedState(id), colors: palette(id), letters: store.letters });
  view.spin(); leave = () => view.destroy();
}

// ---------- Nhập màu ----------
function faceSvg(id, face, list, marked = [], live = false) {
  const l = layout(id, face), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), centers = KINDS[id].centers, m = live ? (centers.length ? 0.075 : 0.02) : 0.02, colors = palette(id);
  svg.setAttribute('viewBox', `${-m} ${-m} ${l.w + 2 * m} ${l.h + 2 * m}`);
  const shape = (cell, scale, cls, fill) => {
    const p = document.createElementNS(ns, 'polygon'), points = [];
    for (let i = 0; i < cell.p.length; i += 2) points.push(`${cell.cx + (cell.p[i] - cell.cx) * scale},${cell.cy + (cell.p[i + 1] - cell.cy) * scale}`);
    p.setAttribute('points', points.join(' ')); if (cls) p.setAttribute('class', cls);
    p.setAttribute('fill', fill); p.setAttribute('stroke', fill); p.setAttribute('stroke-width', scale === 1 ? 0.022 : 0.016); p.setAttribute('stroke-linejoin', 'round'); svg.append(p); return p;
  };
  l.cells.forEach((c) => shape(c, 1, '', '#12161f'));
  l.cells.forEach((c, k) => {
    const color = list[c.i], p = shape(c, 0.86, 'cell', color < 0 ? EMPTY : colors[color]);
    p.dataset.i = c.i;
    if (marked.includes(c.i)) { p.setAttribute('stroke', '#fff'); p.setAttribute('stroke-width', 0.03); const q = shape(c, 0.86, '', 'none'); q.setAttribute('stroke', '#000'); q.setAttribute('stroke-width', 0.012); q.style.pointerEvents = 'none'; }
    if (live) { p.setAttribute('role', 'button'); p.setAttribute('tabindex', '0'); p.setAttribute('aria-label', t('sticker_description', faceName(id, face), k + 1, colorName(id, color))); }
    if (live && store.letters && color >= 0) {
      const text = document.createElementNS(ns, 'text'); text.textContent = (id === 'pyram' ? 'FLRD' : 'URFDLB')[color]; text.setAttribute('x', c.cx); text.setAttribute('y', c.cy);
      text.setAttribute('font-size', 0.32 / Math.sqrt(l.cells.length)); text.setAttribute('text-anchor', 'middle'); text.setAttribute('dominant-baseline', 'central'); text.setAttribute('font-weight', 700);
      text.setAttribute('fill', bright(colors[color]) ? '#14213d' : '#fff'); text.style.pointerEvents = 'none'; svg.append(text);
    }
  });
  if (live && centers.length) l.neighbors.forEach((face2, side) => { // dải màu của mặt kề, để biết đang cầm khối hướng nào
    const line = document.createElementNS(ns, 'line'), x = [l.w / 2, l.w + 0.05, l.w / 2, -0.05][side], y = [-0.05, l.h / 2, l.h + 0.05, l.h / 2][side], dx = side % 2 ? 0 : l.w * 0.3, dy = side % 2 ? l.h * 0.3 : 0;
    for (const [w, c] of [[0.036, '#12161f'], [0.024, colors[list[centers[face2]]] || EMPTY]]) {
      const e = line.cloneNode(); Object.entries({ x1: x - dx, y1: y - dy, x2: x + dx, y2: y + dy, stroke: c, 'stroke-width': w, 'stroke-linecap': 'round' }).forEach(([k, v]) => e.setAttribute(k, v)); svg.append(e);
    }
  });
  return svg;
}

function input() {
  if (!flow.board) keep({ board: pack(current(), blank(current())), doubt: [] });
  const id = flow.board.split(':')[0], [box, canvas] = stage(), undo = [];
  let list = cells(flow.board), color = 0, issues = null, touched = false;
  const nextEmpty = (after) => { const n = faceCount(id); for (let k = 1; k <= n; k++) { const f = (after + k) % n, a = start(id, f); if (list.slice(a, a + KINDS[id].sizes[f]).includes(-1)) return f; } return -1; };
  let face = Math.max(0, nextEmpty((id === 'pyram' ? 0 : 2) - 1));
  const faces = h('div.faces'), board = h('div.board'), colors = h('div.palette'), status = h('div');
  const solveButton = button('.main', 'solve', t('action_solve'), () => { keep({ start: flow.board, method: 'SHORTEST' }); go('solution'); }, { id: 'solve' });
  const undoButton = tool('undo', t('action_undo'), () => { const last = undo.pop(); if (last) { list = last; changed(); } }, { id: 'undo' });
  const view = new CubeView(canvas, { puzzle: id, state: flow.board, colors: palette(id), letters: store.letters, onTap: (i) => { pickFace(faceOf(id, i)); paint(i); } });
  const marks = () => issues?.length ? issues[0].stickers : !touched && flow.doubt?.length ? flow.doubt : [];

  function pickFace(f) { if (f === face) return; face = f; view.face(f); render(); }
  function paint(i) {
    if (list[i] === color) return;
    const before = list, f = faceOf(id, i), a = start(id, f), n = KINDS[id].sizes[f];
    undo.push(before); list = [...before]; list[i] = color; touched = true;
    const full = before[i] < 0 && !list.slice(a, a + n).includes(-1), to = full ? nextEmpty(f) : -1;
    if (to >= 0) { face = to; view.face(to); } // mặt vừa đủ màu thì sang mặt còn trống
    changed();
  }
  function changed() {
    keep({ board: pack(id, list), solved: false });
    issues = list.includes(-1) ? null : JSON.parse(cube.validate(flow.board));
    const first = issues?.[0];
    if (first && first.stickers.length <= 12) { const f = faceOf(id, first.fix[0]?.[0] ?? first.stickers[0]); if (f !== face) { face = f; view.face(f); } }
    render();
  }
  function render() {
    const left = list.filter((c) => c < 0).length, marked = marks(), n = faceCount(id), first = issues?.[0];
    view.set({ state: flow.board, marked });
    faces.replaceChildren(...Array.from({ length: n }, (_, f) => h('button', { type: 'button', id: `face-${f}`, 'aria-pressed': String(f === face), 'aria-label': faceName(id, f), onclick: () => pickFace(f) }, faceSvg(id, f, list, marked))));
    board.replaceChildren(faceSvg(id, face, list, marked, true));
    colors.replaceChildren(...Array.from({ length: n }, (_, c) => { const hex = palette(id)[c], more = KINDS[id].sizes[c] - list.filter((x) => x === c).length;
      return h('button', { type: 'button', id: `color-${c}`, 'aria-pressed': String(c === color), 'aria-label': `${colorName(id, c)}, ${more}`, style: `background:${hex};color:${bright(hex) ? '#14213d' : '#fff'}`, onclick: () => { color = c; render(); } }, more); }));
    undoButton.disabled = !undo.length; solveButton.disabled = !issues || issues.length > 0;
    const physical = first && ['TWISTED_CORNER', 'FLIPPED_EDGE', 'SWAPPED_PIECES'].includes(first.kind);
    status.replaceChildren(first
      ? h('div.issue', { id: 'issue' }, h('p', explain(first)), first.fix.length && !physical ? button('', 'check', t('input_fix'), () => { undo.push(list); list = [...list]; first.fix.forEach(([i, c]) => { list[i] = c; }); touched = true; changed(); }, { id: 'fix' }) : null)
      : h(issues ? 'p.ok' : 'p.dim', { id: 'status' }, marked.length ? t('scan_review') : issues ? t('input_ready') : touched || left < start(id, n) - KINDS[id].centers.length ? t('input_left', left) : t('input_tip')));
  }
  const explain = (i) => ({
    WRONG_COLOR_COUNT: () => t('issue_count', colorName(id, i.color), i.actual, i.expected), DUPLICATE_CENTER: () => t('issue_center'), IMPOSSIBLE_PIECE: () => t('issue_impossible'),
    DUPLICATE_PIECE: () => t('issue_duplicate'), TWISTED_CORNER: () => t('issue_twisted'), FLIPPED_EDGE: () => t('issue_flipped'), SWAPPED_PIECES: () => t('issue_swapped'),
  })[i.kind]?.() ?? t('error_invalid_state');

  // Kéo qua nhiều ô để tô liền tay.
  let drawing = false;
  const hit = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('polygon.cell')?.dataset.i;
  board.addEventListener('pointerdown', (e) => { const i = hit(e); if (i === undefined) return; e.preventDefault(); drawing = true; paint(Number(i)); });
  board.addEventListener('pointermove', (e) => { if (!drawing) return; const i = hit(e); if (i !== undefined && faceOf(id, Number(i)) === face) paint(Number(i)); });
  const end = () => { drawing = false; };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  board.addEventListener('keydown', (e) => { const i = e.target.dataset?.i; if (i !== undefined && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); paint(Number(i)); } });
  leave = () => { view.destroy(); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };

  frame(NAMES[id], { back: () => go('solve'), actions: [undoButton, tool('trash', t('action_clear'), () => confirm(t('input_clear_question'), t('action_clear'), () => { undo.push(list); list = blank(id); face = id === 'pyram' ? 0 : 2; touched = true; keep({ doubt: [] }); changed(); view.face(face); }), { id: 'clear' })] });
  main.replaceChildren(h('div.view.split', box, h('div.panel', { style: 'flex:2 1 auto' }, faces, board, colors, status, solveButton)));
  ask({ type: 'prepare', puzzle: id });
  changed(); view.face(face);
}

// ---------- Lời giải ----------
const PHASES = {
  TIPS: ['phase_tips', 'info_tips'], CENTERS: ['phase_centers', 'info_centers'], EDGE_PAIRING: ['phase_edges', 'info_edges'], WHOLE_SOLUTION: ['screen_solution'], CROSS: ['phase_cross', 'info_cross'],
  FIRST_LAYER: ['phase_first_layer', 'info_first_layer'], SECOND_LAYER: ['phase_second_layer', 'info_second_layer'], LAST_LAYER_CROSS: ['phase_top_cross', 'info_top_cross'], LAST_LAYER_EDGES: ['phase_top_edges', 'info_top_edges'],
  LAST_LAYER_CORNERS: ['phase_top_corners', 'info_top_corners'], LAST_LAYER_TWIST: ['phase_top_twist', 'info_top_twist'], F2L_1: ['phase_f2l', 'info_f2l'], F2L_2: ['phase_f2l', 'info_f2l'], F2L_3: ['phase_f2l', 'info_f2l'],
  F2L_4: ['phase_f2l', 'info_f2l'], OLL: ['phase_oll', 'info_oll'], PLL: ['phase_pll', 'info_pll'],
};

/** Phát một chuỗi nước xoay: tới, lùi, nhảy, tự chạy. Dùng cho lời giải, bài học, công thức và hình mẫu. */
class Player {
  constructor(view, id, from, moves, onChange) { Object.assign(this, { view, id, moves, onChange, at: 0, playing: false, busy: 0, turning: false }); let s = from; this.states = [s, ...moves.map((m) => (s = cube.apply(s, m)))]; }
  get finished() { return this.at === this.moves.length; }
  /** Nước đang nói tới: nước sắp xoay, hoặc nước đang xoay dở. */
  get shown() { return this.turning && !this.reversing ? this.at - 1 : this.at; }
  async step(delta, auto = false) {
    if (!auto) this.playing = false;
    const move = delta > 0 ? this.moves[this.at] : this.moves[this.at - 1]; if (!move) return false;
    const run = ++this.busy, view = this.view; view.halt(); view.state = this.states[this.at];
    this.at += delta; this.turning = true; this.reversing = delta < 0; tick(); this.change();
    const ok = await view.turn(delta > 0 ? move : cube.inverse(move), store.speed), mine = ok && run === this.busy;
    if (mine) { this.turning = false; this.change(); }
    return mine;
  }
  jump(to) { this.playing = false; this.busy++; this.turning = false; this.view.halt(); this.at = Math.max(0, Math.min(this.moves.length, to)); this.change(); }
  async toggle() {
    if (this.playing) { this.playing = false; return this.change(); }
    if (this.finished) this.jump(0);
    this.playing = true; this.change();
    while (this.playing && !this.finished) { if (!await this.step(1, true)) return; await new Promise((r) => setTimeout(r, 170 / store.speed)); }
    this.playing = false; this.change();
  }
  stop() { this.playing = false; this.busy++; }
  change() {
    this.view.set(this.turning ? { hint: '', marked: [] } : { state: this.states[this.at], hint: this.playing ? '' : this.moves[this.at] || '', marked: [] });
    this.onChange(this);
  }
  /**
   * Ký hiệu to, câu mô tả, dãy nước, thanh kéo và ba nút. Tạo một lần rồi chỉ sửa tại chỗ:
   * thanh kéo mà bị thay giữa lúc đang kéo thì đứt ngay sau nấc đầu tiên.
   */
  controls() {
    const { moves, at, shown } = this, ui = this.ui ??= Player.build(this);
    const move = this.turning && this.reversing ? cube.inverse(moves[shown]) : moves[Math.min(shown, moves.length - 1)];
    if (ui.moves !== moves) { ui.moves = moves; ui.seek.max = moves.length; ui.strip.replaceChildren(...moves.map((m, i) => h('button', { type: 'button', onclick: () => ui.owner.jump(i) }, m))); }
    ui.line.replaceChildren(...(this.finished && !this.turning ? [icon('check'), h('span', t('action_done'))] : [h('b', { id: 'move' }, move), h('span', describe(this.id, move) + (kind(this.id).family === 'CUBE' && move.endsWith('2') ? ' · 90° × 2' : ''))]));
    [...ui.strip.children].forEach((b, i) => { b.className = i === shown ? 'now' : i < shown ? 'done' : ''; });
    const now = ui.strip.children[Math.min(shown, moves.length - 1)]; if (now) setTimeout(() => ui.strip.scrollTo({ left: now.offsetLeft - ui.strip.offsetLeft - 120 }));
    ui.seek.value = at; ui.seek.setAttribute('aria-label', `${at} / ${moves.length}`); ui.count.textContent = `${at} / ${moves.length}`;
    ui.prev.disabled = at === 0; ui.next.disabled = this.finished;
    if (ui.playing !== this.playing) { ui.playing = this.playing; ui.play.setAttribute('aria-label', t(this.playing ? 'action_pause' : 'action_play')); ui.play.replaceChildren(icon(this.playing ? 'pause' : 'play')); }
    return ui.parts;
  }
  static build(owner) {
    const ui = { owner, line: h('div.move'), strip: h('div.strip'), seek: h('input', { type: 'range', min: 0, max: 0, oninput: (e) => ui.owner.jump(Number(e.target.value)) }), count: h('span', { id: 'count' }),
      prev: h('button', { type: 'button', id: 'prev', 'aria-label': t('action_previous'), onclick: () => ui.owner.step(-1) }, icon('prev')),
      play: h('button.play', { type: 'button', id: 'play', onclick: () => ui.owner.toggle() }),
      next: h('button.next', { type: 'button', id: 'next', 'aria-label': t('action_next'), onclick: () => ui.owner.step(1) }, icon('next')) };
    ui.parts = [ui.line, ui.strip, h('div.seek', ui.seek, ui.count), h('div.steps', ui.prev, ui.play, ui.next)];
    return ui;
  }
  /** Nhận lại bộ nút của lời giải trước khi có lời giải ngắn hơn. */
  adopt(old) { if (old?.ui) { this.ui = old.ui; this.ui.owner = this; } return this; }
}

/** Đặt nội dung mới mà không gỡ phần tử đang có sẵn ra khỏi trang. */
function place(parent, ...nodes) {
  for (const e of [...parent.childNodes]) if (!nodes.includes(e)) e.remove();
  nodes.forEach((e, i) => { if (parent.childNodes[i] !== e) parent.insertBefore(e, parent.childNodes[i] || null); });
}

/** Phím mũi tên và phím cách điều khiển bộ phát. Trả về hàm gỡ. */
function playerKeys(get) {
  const keys = (e) => {
    const p = get(); if (!p || document.querySelector('dialog[open]') || e.target.matches?.('input,select,textarea') || (e.key === ' ' && e.target.matches?.('button'))) return;
    const act = { ArrowRight: () => p.step(1), ArrowLeft: () => p.step(-1), ' ': () => p.toggle() }[e.key]; if (act) { e.preventDefault(); act(); }
  };
  addEventListener('keydown', keys); return () => removeEventListener('keydown', keys);
}

function solution() {
  if (!flow.start) return go('solve');
  const from = flow.start, id = from.split(':')[0], [box, canvas] = stage(), count = (p) => p.moves.split(' ').filter(Boolean).length;
  let phases = null, player = null, holding = false, improving = true, ready = null;
  const view = new CubeView(canvas, { puzzle: id, state: from, colors: palette(id), letters: store.letters });
  const head = h('div'), panel = h('div.panel');
  const copyButton = tool('copy', t('action_copy'), () => navigator.clipboard.writeText(player.moves.join(' ')).then(() => toast(t('status_copied'))), { id: 'copy' });
  const chips = id === '333' && !flow.goal ? h('div.chips', [['SHORTEST', 'method_shortest'], ['BEGINNER', 'method_beginner'], ['CFOP', 'method_cfop']].map(([m, label]) =>
    h('button.chip', { type: 'button', id: `method-${m}`, 'aria-pressed': String(m === flow.method), onclick: () => { keep({ method: m }); show(); } }, t(label)))) : null;
  const turns = () => player.moves.filter((m) => !'xyz'.includes(m[0])).length;

  function receive(r) {
    if (r.kind === 'preparing') return phases || working(r.value);
    if (r.kind === 'failed') { panel.replaceChildren(h('p.center', t(r.json === 'INVALID_STATE' ? 'error_invalid_state' : 'error_solver_unavailable')), button('', null, t('action_back'), () => window.history.back())); return; }
    if (player?.at > 0) { improving = false; return; } // đã bắt đầu xoay thì không đổi lời giải nữa
    phases = JSON.parse(r.json); improving = r.kind === 'found';
    player = new Player(view, id, from, phases.flatMap((p) => p.moves.split(' ').filter(Boolean)), render).adopt(player);
    if (!improving && turns() && !flow.goal) save({ history: [{ start: from, method: flow.method, turns: turns(), at: Date.now() }, ...store.history.filter((e) => e.start !== from || e.method !== flow.method)].slice(0, 100) });
    render();
  }
  function working(progress) { panel.replaceChildren(h('progress', { max: 1, value: progress ?? undefined }), h('p.center', { id: 'working' }, t('status_solving'))); }
  function render() {
    const { at, moves, turning, playing, finished } = player;
    let end = 0; const found = phases.findIndex((p) => (end += count(p)) > player.shown), now = found < 0 ? phases.length - 1 : found;
    const phase = phases[now], first = phases.slice(0, now).reduce((a, p) => a + count(p), 0);
    copyButton.disabled = !moves.length;
    if (!holding) view.set({ state: from, hint: '' }); else if (phases.length > 1 && at === first && !turning && !playing) view.set({ marked: phase.focus });
    const [title, info] = PHASES[phase?.id] || ['screen_solution'];
    head.replaceChildren(...(phases.length > 1 ? [h('h2', { id: 'phase' }, `${now + 1}/${phases.length} · ${t(title)}${/F2L/.test(phase.id) ? ` (${phase.id.slice(-1)}/4)` : ''}`), info ? h('p.dim', t(info)) : ''] : []));
    if (!moves.length) return panel.replaceChildren(h('p.center', h('b', t('solve_already'))), button('.main', null, t('solve_another'), another));
    const better = improving && at === 0 ? [h('div.row', h('span.spin.small'), h('span', { style: 'flex:1' }, `${t('solve_improving')} ${t('turns_count', turns())}`))] : [];
    if (!holding) {
      const c = KINDS[id].centers, list = cells(from), usual = store.colors.join() === STANDARD.join();
      return place(panel, ...better, ready ??= h('div.card.panel', h('div', h('h2', t('hold_title')), h('p', c.length && usual ? t('hold_colors', colorName(id, list[c[0]]), colorName(id, list[c[2]])) : t('hold_picture'))),
        button('.main', 'play', t('action_start'), () => { holding = true; player.change(); }, { id: 'hold-ready' })));
    }
    if (finished && !turning) {
      keep({ solved: true }); party(box);
      return panel.replaceChildren(h('div.move', { id: 'solved', style: 'color:var(--ok)' }, icon('check'), h('span', { style: 'font-size:1.4rem' }, t('solve_done'))), h('p.center', t('turns_count', turns())),
        button('.main', null, t('solve_another'), another, { id: 'another' }), button('', 'reset', t('solve_again'), () => player.jump(0)));
    }
    place(panel, ...better, ...player.controls());
  }
  const another = () => { keep({ solved: true, board: '', goal: '' }); go('solve'); };
  const unbind = playerKeys(() => holding && player);
  const stop = ask({ type: 'solve', state: from, method: flow.method || 'SHORTEST', goal: flow.goal || '', budget: 1800 }, receive);
  let lock; navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
  leave = () => { player?.stop(); stop(); view.destroy(); unbind(); lock?.release(); };
  frame(NAMES[id], { back: () => window.history.back(), actions: [copyButton] }); copyButton.disabled = true;
  working();
  main.replaceChildren(h('div.view.split', box, h('div.panel', chips, head, panel)));
}

// ---------- Học ----------
const LESSONS = JSON.parse(cube.lessons()), PATTERNS = JSON.parse(cube.patterns()), SOLVED = cube.solvedState('333');
const SETS = { F2L: ['phase_f2l', 'info_f2l'], OLL: ['phase_oll', 'info_oll'], PLL: ['phase_pll', 'info_pll'] };
const cases = (() => { const cache = {}; return (set) => cache[set] ??= JSON.parse(cube.algorithms(set)); })();
const before = (moves) => cube.apply(SOLVED, `z2 ${cube.inverse(moves)}`); // khối trước khi làm công thức, vàng ở trên
const patternName = (p) => { const same = PATTERNS.filter((x) => x.name === p.name); return t(p.name) + (same.length > 1 ? ` ${same.indexOf(p) + 1}` : ''); };

function learn() {
  frame(t('nav_learn'), { actions: [settingsButton()] });
  const row = (id, title, info, image, open, done) => h('li', h('button.open', { type: 'button', id, onclick: open }, h('span.row', image, h('span', { style: 'flex:1' }, h('b', title), h('div.dim', info)), done && h('span.ok', { role: 'img', 'aria-label': t('action_done') }, icon('check')))));
  main.replaceChildren(h('div.view', h('h2', `${t('learn_lessons')} · 3×3`),
    h('ol.list', LESSONS.map((l, i) => row(`lesson-${l.id}`, `${i + 1}. ${t(l.title)}`, t(l.summary), null, () => { keep({ lesson: l.id, page: 0 }); go('lesson'); }, store.learned.includes(l.id)))),
    h('h2', t('learn_library')), h('ul.list', Object.entries(SETS).map(([set, [title, info]]) => row(`set-${set}`, `${t(title)} · ${cases(set).length}`, t(info), thumb('333', before(cases(set)[0][1]), 60), () => { keep({ set }); go('cases'); }))),
    h('h2', t('screen_patterns')), h('div.kinds', { id: 'patterns' }, PATTERNS.map((p) => h('button', { type: 'button', id: `pattern-${p.id}`, onclick: () => { keep({ demo: { title: patternName(p), from: SOLVED, moves: p.moves, pattern: true } }); go('demo'); } }, thumb('333', cube.apply(SOLVED, p.moves)), patternName(p)))),
    current() !== '333' ? h('p.dim', t('learn_other')) : ''));
}

/** Khung chung của bài học, công thức và hình mẫu: khối 3D, lời giảng, bộ phát, nút cuối. */
function demoScreen(title, back, from, moves, above, below) {
  const [box, canvas] = stage(), view = new CubeView(canvas, { puzzle: '333', state: from, colors: palette('333'), letters: store.letters }), panel = h('div.panel');
  const player = new Player(view, '333', from, moves.split(' ').filter(Boolean), (p) => place(panel, ...p.controls())), unbind = playerKeys(() => player);
  leave = () => { player.stop(); view.destroy(); unbind(); };
  frame(title, { back });
  main.replaceChildren(h('div.view.split', box, h('div.panel', above, panel, below)));
  player.change(); main.scrollTop = 0;
}

function lesson() {
  const l = LESSONS.find((x) => x.id === flow.lesson); if (!l) return go('learn');
  const page = Math.min(flow.page || 0, l.steps.length - 1), step = l.steps[page], last = page === l.steps.length - 1, order = LESSONS.indexOf(l), from = step.setup ? cube.apply(SOLVED, step.setup) : SOLVED;
  const turn = (to) => { keep({ page: to }); leave(); lesson(); };
  const next = () => {
    if (!last) return turn(page + 1);
    if (!store.learned.includes(l.id)) save({ learned: [...store.learned, l.id] });
    // Xong bài này thì sang bài kế tiếp, hết bài thì về danh sách.
    const after = LESSONS[order + 1]; if (after) { keep({ lesson: after.id, page: 0 }); leave(); lesson(); } else go('learn');
  };
  demoScreen(`${order + 1}. ${t(l.title)}`, () => go('learn'), from, step.demo, h('div', h('p.dim', `${page + 1} / ${l.steps.length}`), h('p', { id: 'lesson-text', style: 'font-size:1.25rem;line-height:1.35' }, t(step.text))),
    h('div.row', button('', null, t('action_previous'), () => turn(page - 1), { disabled: page === 0 }), button('.main', null, t(last && order === LESSONS.length - 1 ? 'action_done' : 'action_next'), next, { id: 'lesson-next' })));
}

function caseList() {
  const set = SETS[flow.set] ? flow.set : 'PLL', open = ([name, moves]) => { keep({ demo: { title: `${set} ${name}`, from: before(moves), moves } }); go('demo'); };
  frame(t(SETS[set][0]), { back: () => go('learn'), actions: [tool('shuffle', t('learn_random'), () => open(cases(set)[Math.floor(Math.random() * cases(set).length)]))] });
  main.replaceChildren(h('div.view', h('p.dim', t(SETS[set][1])), h('div.kinds', { id: 'cases' }, cases(set).map((c) => h('button', { type: 'button', id: `case-${c[0]}`, onclick: () => open(c) }, thumb('333', before(c[1])), c[0])))));
}

function demo() {
  const d = flow.demo; if (!d) return go('learn');
  demoScreen(d.title, () => window.history.back(), d.from, d.moves, h('p.center', { dir: 'ltr', id: 'formula' }, h('b', d.moves)), d.pattern
    ? button('.main', 'edit', t('patterns_from_mine'), () => { keep({ board: pack('333', blank('333')), goal: cube.apply(SOLVED, d.moves), doubt: [], solved: false }); go('input'); }, { id: 'from-mine' })
    : button('.main', 'hand', t('learn_practice'), () => { save({ puzzle: '333' }); keep({ play: d.from, mixed: true, game: null }); go('play'); }, { id: 'practice' }));
}

/** Pháo giấy ngắn, không chặn thao tác. */
function party(box) {
  if (calm.matches || box.querySelector('.party')) return;
  const canvas = h('canvas.party', { style: 'pointer-events:none' }), c = canvas.getContext('2d'); box.append(canvas);
  const w = canvas.width = box.clientWidth, hh = canvas.height = box.clientHeight, bits = Array.from({ length: 80 }, () => Array.from({ length: 5 }, Math.random)), from = performance.now();
  const frame = (now) => {
    const s = (now - from) / 1400; c.clearRect(0, 0, w, hh);
    if (s >= 1) return canvas.remove();
    bits.forEach((b, i) => { c.save(); c.globalAlpha = Math.min(1, (1 - s) * 2); c.fillStyle = store.colors[i % 6]; c.translate(w * (0.5 + (b[0] - 0.5) * (0.4 + 1.4 * s)), hh * (0.45 - (0.35 + b[1] * 0.4) * s * 2.2 + 1.9 * s * s)); c.rotate(b[2] * 6 + s * 9 * (b[3] - 0.5)); c.fillRect(-5, -3, 8 + b[4] * 5, 6); c.restore(); });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// ---------- Chơi ----------
const LEVELS = ['AUTO', 'EASY', 'MEDIUM', 'HARD', 'FULL'];
/** Cột sóng: càng nhiều cột đậm thì càng khó, khỏi cần đọc chữ. */
const bars = (n) => h('span.bars', { 'aria-hidden': 'true' }, [1, 2, 3, 4].map((i) => h(i <= n ? 'i.on' : 'i')));
/** Năm mức nằm sẵn trên một hàng, chạm một lần là chọn. */
function levelPicker(onPick) {
  const row = h('div.levels', { role: 'radiogroup', 'aria-label': t('level_title') }, LEVELS.map((name, i) =>
    h('button', { type: 'button', role: 'radio', id: `level-${name}`, onclick: () => { save({ level: name }); mark(); onPick(); } }, i ? bars(i) : icon('star'), t(`level_${name.toLowerCase()}`))));
  const mark = () => [...row.children].forEach((b, i) => b.setAttribute('aria-checked', LEVELS[i] === store.level));
  mark();
  return row;
}
const mixLength = (turns) => turns ? t('level_turns', turns) : t('level_full_tip');

function play() {
  const id = current(), [box, canvas] = stage();
  let board = flow.play?.split(':')[0] === id ? flow.play : cube.solvedState(id), done = [], undone = [], mixed = flow.mixed && board === flow.play, from = 0, spent = 0, mixing = false, queue = Promise.resolve();
  // Lần trộn đang chơi: số nước, có phải mức Tự động không, và sau đó bậc lên hay xuống.
  let game = mixed ? flow.game : null, asked = false, generation = 0;
  const view = new CubeView(canvas, { puzzle: id, state: board, colors: palette(id), letters: store.letters, onTurn: (m) => push(m) });
  const turns = h('b', { id: 'turns' }), time = h('b', { style: 'font-variant-numeric:tabular-nums' }), note = h('b.ok', { id: 'play-solved' }), tip = h('p.dim.center', { id: 'play-message' });
  const undoButton = tool('undo', t('action_undo'), () => { const m = done.pop(); if (m) { undone.push(m); apply(cube.inverse(m)); } }, { id: 'undo' });
  const redoButton = tool('redo', t('action_redo'), () => { const m = undone.pop(); if (m) { done.push(m); apply(m); } }, { id: 'redo' });
  const mix = button('.main', 'shuffle', t('play_scramble'), mixUp, { id: 'scramble' }), levels = levelPicker(() => { asked = true; refresh(); });
  const solveButton = button('', 'bulb', t('play_solution'), () => { judge(false, true); keep({ start: board, method: 'SHORTEST', goal: '' }); go('solution'); }, { id: 'play-solution' });
  const timer = setInterval(() => { if (from) { spent = performance.now() - from; time.textContent = clock(spent); } }, 80);

  const made = () => done.filter((m) => !'xyz'.includes(m[0])).length, nextTurns = () => cube.levelTurns(id, store.level, store.skills[id] ?? -1);
  /** Chấm lần trộn vừa chơi ở mức Tự động, mỗi lần trộn chỉ chấm một lần. */
  function judge(solved, helped) {
    if (!game?.auto || game.change !== undefined) return;
    const [next, change] = cube.levelAfter(id, game.turns, made(), solved, helped).split(',').map(Number);
    if (!change && !solved && !helped) return;
    game.change = change; keep({ game });
    save({ skills: { ...store.skills, [id]: next } });
  }
  function message() {
    if (asked) return store.level === 'AUTO' ? t('level_auto_tip') : mixLength(nextTurns());
    if (game?.change > 0 && cube.isSolved(board)) return t('level_up');
    if (game?.change < 0 && !cube.isSolved(board)) return t('level_down');
    return made() ? '' : game ? mixLength(game.turns) : t('play_tip');
  }

  function push(m) { if (!mixing) { undone = []; done.push(m); apply(m); } }
  function apply(m) {
    board = cube.apply(board, m); asked = false; keep({ play: board, mixed });
    const solved = cube.isSolved(board);
    if (mixed && !solved && !from) from = performance.now() - spent;
    if (mixed && solved) { judge(true, false); from = 0; mixed = false; note.textContent = t('solve_done'); party(box); } else if (!solved) note.textContent = '';
    tick(); refresh();
    const batch = generation;
    queue = queue.then(() => batch === generation && view.alive && !mixing && view.turn(m, 1.9)); // hình xoay đuổi theo, dữ liệu đã đổi ngay
  }
  function refresh() {
    resetButton.disabled = mixing;
    if (mix.disabled !== mixing) main.querySelectorAll('.keys button').forEach((key) => { key.disabled = mixing; });
    turns.textContent = t('turns_count', made()); time.textContent = clock(spent);
    undoButton.disabled = !done.length || mixing; redoButton.disabled = !undone.length || mixing; mix.disabled = mixing; solveButton.disabled = mixing || cube.isSolved(board); tip.textContent = message(); tip.hidden = !tip.textContent;
  }
  function clear(state) { generation++; done = []; undone = []; from = 0; spent = 0; note.textContent = ''; board = state; view.halt(); queue = Promise.resolve(); keep({ play: board, mixed, game }); }
  async function mixUp() {
    mixing = true; refresh();
    try {
      judge(false, false);
      const auto = store.level === 'AUTO', turns = nextTurns(), fresh = await scramble(id, turns); if (!view.alive) return;
      mixed = true; asked = false; game = { turns, auto }; clear(fresh.state); refresh();
      await view.shuffle(fresh.text.split(' '), fresh.state, (i) => { if (i >= 0) tick(); });
    } catch (e) { console.error(e); toast(t('error_timed_out')); }
    mixing = false; if (view.alive) refresh();
  }
  const columns = Object.values(Object.groupBy ? Object.groupBy(KINDS[id].moves, (m) => m.replace(/['2]$/, '')) : KINDS[id].moves.reduce((a, m) => ((a[m.replace(/['2]$/, '')] ??= []).push(m), a), {}))
    .sort((a, b) => Number(/w|[a-z]/.test(a[0])) - Number(/w|[a-z]/.test(b[0])));
  const expand = tool('enlarge', t('large_board'), () => {
    const large = box.parentElement.classList.toggle('large');
    expand.setAttribute('aria-pressed', String(large));
    expand.replaceChildren(icon(large ? 'shrink' : 'enlarge'));
    if (!large) levels.querySelector('[aria-checked=true]').scrollIntoView({ block: 'nearest', inline: 'center' });
  }, { id: 'large-board', 'aria-pressed': 'false' });
  box.append(expand);
  const keys = (e) => { // gõ chữ để xoay: r là R, Shift+r là R'
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && box.parentElement.classList.contains('large')) { expand.click(); return; }
    const m = e.key.length === 1 && KINDS[id].moves.find((x) => x === e.key.toUpperCase() + (e.shiftKey ? "'" : ''));
    if (m) push(m);
  };
  addEventListener('keydown', keys);
  leave = () => { clearInterval(timer); view.destroy(); removeEventListener('keydown', keys); };
  const resetButton = tool('reset', t('play_reset'), () => { judge(false, false); mixed = false; game = null; asked = false; clear(cube.solvedState(id)); view.set({ state: board }); refresh(); }, { id: 'reset' });
  frame(t('nav_play'), { actions: [undoButton, redoButton, resetButton, settingsButton()] });
  main.replaceChildren(h('div.view.split.play', box, h('div.panel', picker(show), h('div.row', { style: 'justify-content:space-between' }, turns, note, time), tip,
    h('div.keys', columns.map((c) => h('div', c.map((m) => h('button', { type: 'button', 'data-move': m, 'aria-label': describe(id, m), onclick: () => push(m) }, m))))), h('div.dock', levels, h('div.row', mix, solveButton)))));
  levels.querySelector('[aria-checked=true]').scrollIntoView({ block: 'nearest', inline: 'center' });
  refresh(); ask({ type: 'prepare', puzzle: id });
}

// ---------- Bấm giờ ----------
const times = () => store.times[store.puzzle] ||= [];
const tally = (list = times()) => JSON.parse(cube.statistics(list.map((r) => `${r.t}:${r.p}`).join(';')));
const value = (r) => r.p === 'DNF' ? -1 : r.t + (r.p === 'PLUS_TWO' ? 2000 : 0);
const figure = (name, ms) => h('div', h('small', name), h('b', ms === undefined ? '–' : result(ms)));
let mixture = null; // kiểu trộn đang hiện, giữ lại khi đổi tab

function timer() {
  const id = store.puzzle, solvable = KINDS[id].solvable;
  let phase = 'idle', since = 0, penalty = 'NONE', held = false, hold = 0, loop = 0, last = null, record = false, view = null;
  const text = h('div.text', { id: 'scramble-text' }), again = tool('reset', t('timer_new_scramble'), () => renew(), { id: 'new-scramble' });
  const card = h('div.card.mix', text, again), digits = h('div.clock', { id: 'clock' }), note = h('div'), tip = h('p.dim'), pad = h('div.pad', { id: 'pad', role: 'button', tabindex: 0 }, note, digits, tip), extra = h('div.chips', { style: 'justify-content:center' }), summary = h('div.figures');
  if (solvable) { const canvas = h('canvas', { role: 'img', 'aria-label': NAMES[id] }); card.insertBefore(canvas, again); view = new CubeView(canvas, { puzzle: id, state: cube.solvedState(id), colors: palette(id), letters: store.letters, interactive: false }); }

  async function renew(animate = true) {
    again.classList.add('spinning'); again.disabled = true;
    if (animate) { mixture = null; try { mixture = { puzzle: id, ...await scramble(id) }; } catch (e) { console.error(e); } }
    if (!text.isConnected || !mixture) return again.classList.remove('spinning');
    const words = mixture.text.split(/(\s+)/); text.classList.toggle('long', mixture.text.length > 130);
    text.replaceChildren(...words.map((w) => h('span', w)));
    const spans = [...text.children].filter((s) => s.textContent.trim());
    const mark = (i) => spans.forEach((s, k) => { s.style.cssText = k === i ? 'background:var(--amber);color:var(--navy);border-radius:4px' : ''; });
    if (view && animate) await view.shuffle(mixture.text.split(' '), mixture.state, (i) => { mark(i); if (i >= 0) tick(); }); else view?.set({ state: mixture.state });
    again.classList.remove('spinning'); again.disabled = false;
  }
  function render() {
    const running = phase === 'running', inspecting = phase === 'inspect';
    document.body.classList.toggle('immersive', phase !== 'idle'); pad.classList.toggle('full', phase !== 'idle'); pad.classList.toggle('held', held);
    if (phase === 'idle') digits.textContent = last ? result(value(last)) : '0.00';
    tip.textContent = t(running ? 'timer_stop' : held ? 'timer_ready' : phase === 'idle' && store.inspection ? 'timer_inspect' : 'timer_hold');
    note.replaceChildren(...(inspecting ? [h('b', t('timer_inspection'))] : record && phase === 'idle' ? [h('div.badge', t('timer_new_best'))] : []));
    extra.replaceChildren(...(last && phase === 'idle' ? [['NONE', 'OK'], ['PLUS_TWO', '+2'], ['DNF', 'DNF']].map(([p, label]) => h('button.chip', { type: 'button', id: `penalty-${p}`, 'aria-pressed': String(last.p === p), onclick: () => { last.p = p; record = false; save(); render(); } }, label))
      .concat(h('button.chip', { type: 'button', onclick: () => { store.times[id] = times().filter((r) => r !== last); last = null; record = false; save(); render(); } }, t('action_delete'))) : []));
    const s = tally(); summary.replaceChildren(figure(t('stat_best'), s.best), figure('ao5', s.ao5), figure('ao12', s.ao12));
  }
  function ticking() {
    const now = performance.now();
    if (phase === 'running') digits.textContent = clock(now - since);
    if (phase === 'inspect') { const spent = Math.floor((now - since) / 1000), left = store.inspection - spent; digits.textContent = left > 0 ? left : left > -2 ? '+2' : 'DNF'; if (store.inspection === 15 && (spent === 8 || spent === 12) && ticking.said !== spent) { ticking.said = spent; tick(); } }
    loop = phase === 'idle' ? 0 : requestAnimationFrame(ticking);
  }
  function enter(next) { phase = next; since = performance.now(); held = false; record = false; render(); cancelAnimationFrame(loop); ticking(); }
  function press() {
    if (phase === 'running') { // dừng ngay lúc chạm xuống
      const t0 = Math.round(performance.now() - since), best = tally().best; phase = 'idle';
      last = { t: t0, p: penalty, s: mixture?.text || '', n: '', at: Date.now() }; store.times[id] = [last, ...times()]; save();
      record = penalty !== 'DNF' && best > 0 && Math.floor(value(last) / 10) < Math.floor(best / 10);
      press.stopped = true; render(); renew(); return;
    }
    press.stopped = false;
    if (phase === 'idle' && store.inspection) return;
    hold = setTimeout(() => { held = true; render(); }, 300);
  }
  function release() {
    clearTimeout(hold);
    if (press.stopped) { press.stopped = false; return; }
    if (phase === 'idle' && store.inspection) return enter('inspect');
    if (!held) return;
    const over = phase === 'inspect' ? performance.now() - since - store.inspection * 1000 : -1; penalty = over > 2000 ? 'DNF' : over > 0 ? 'PLUS_TWO' : 'NONE';
    enter('running');
  }
  let down = false;
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); down = true; press(); });
  pad.addEventListener('pointerup', () => { if (down) { down = false; release(); } });
  pad.addEventListener('pointercancel', () => { down = false; clearTimeout(hold); held = false; render(); });
  pad.addEventListener('contextmenu', (e) => e.preventDefault());
  const keyDown = (e) => {
    if (document.querySelector('dialog[open]') || e.target.matches('input,textarea,select')) return;
    if (phase === 'running' && !e.repeat) { e.preventDefault(); down = true; return press(); }
    if (e.key === 'Escape' && phase !== 'idle') { phase = 'idle'; held = false; clearTimeout(hold); render(); }
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat && !down) { down = true; press(); } }
  };
  const keyUp = (e) => { if (down && (e.code === 'Space' || press.stopped)) { e.preventDefault(); down = false; release(); } };
  addEventListener('keydown', keyDown); addEventListener('keyup', keyUp);
  leave = () => { phase = 'idle'; clearTimeout(hold); cancelAnimationFrame(loop); view?.destroy(); removeEventListener('keydown', keyDown); removeEventListener('keyup', keyUp); };
  frame(t('nav_timer'), { actions: [tool('history', t('screen_statistics'), () => go('stats'), { id: 'open-stats' }), settingsButton()] });
  main.replaceChildren(h('div.view', picker(show, true), card, pad, extra, summary));
  render(); renew(mixture?.puzzle !== id);
}

function statsRow(r, refresh) {
  const dates = new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: 'short', timeStyle: 'short' });
  return h('li', h('button.open', { type: 'button', onclick: () => {
    const field = h('input', { type: 'text', value: r.n || '', maxlength: 200 });
    const close = sheet(h('h2', result(value(r))), h('div.chips', [['NONE', 'OK'], ['PLUS_TWO', '+2'], ['DNF', 'DNF']].map(([p, label]) => h('button.chip', { type: 'button', 'aria-pressed': String(r.p === p), onclick: () => { r.p = p; save(); close(); refresh(); } }, label))),
      h('p', { dir: 'ltr' }, r.s), h('label.field', t('timer_note'), field), button('.main', null, t('action_save'), () => { r.n = field.value.trim(); save(); close(); refresh(); }));
  } }, h('b', result(value(r)) + (r.p === 'PLUS_TWO' ? ' (+2)' : '')), h('div.dim', { style: 'font-size:.85rem' }, [dates.format(r.at), r.n].filter(Boolean).join(' · '))),
    tool('trash', t('action_delete'), () => { store.times[store.puzzle] = times().filter((x) => x !== r); save(); refresh(); toast(t('status_deleted')); }));
}

function statsChart(list) {
  const v = [...list].reverse().map(value).filter((x) => x >= 0).slice(-100); if (v.length < 2) return null;
  const low = Math.min(...v), span = Math.max(1, Math.max(...v) - low), points = v.map((x, i) => `${i / (v.length - 1) * 300},${84 - (x - low) / span * 78}`).join(' ');
  const box = h('div.card', { dir: 'ltr' }, h('small.dim', clock(low + span)));
  box.insertAdjacentHTML('beforeend', `<svg viewBox="-4 0 308 90" style="width:100%;display:block" aria-hidden="true"><polyline points="${points}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`);
  box.append(h('small.dim', clock(low))); return box;
}

function statsScreen() {
  const list = times(), s = tally();
  frame(`${t('screen_statistics')} · ${NAMES[store.puzzle]}`, { back: () => go('timer'), actions: [tool('export', t('timer_export'), exportCsv, { id: 'export', disabled: !list.length }), tool('trash', t('action_clear'), () => confirm(t('timer_delete_session'), t('action_delete'), () => { store.times[store.puzzle] = []; save(); show(); }), { disabled: !list.length })] });
  main.replaceChildren(h('div.view', h('div.card.panel', h('div.figures', h('div', h('small', t('stat_count')), h('b', { id: 'stat-count' }, s.count)), figure(t('stat_best'), s.best), figure(t('stat_worst'), s.worst), figure(t('stat_mean'), s.mean)),
    h('h3', t('stat_current')), h('div.figures', figure('ao5', s.ao5), figure('ao12', s.ao12), figure('ao100', s.ao100)), h('h3', t('stat_best')), h('div.figures', figure('ao5', s.bestAo5), figure('ao12', s.bestAo12))),
  statsChart(list) || '', list.length ? h('ul.list', list.map((r) => statsRow(r, statsScreen))) : h('p.center.dim', { style: 'padding:30px' }, t('timer_empty'))));
}
function exportCsv() {
  const cell = (x) => `"${String(x || '').replaceAll('"', '""').replaceAll('\n', ' ')}"`;
  const rows = times().map((r) => [new Date(r.at).toISOString(), (Math.floor(r.t / 10) / 100).toFixed(2), r.p, cell(r.s), cell(r.n)].join(','));
  const url = URL.createObjectURL(new Blob(['\uFEFFdate,time_seconds,penalty,scramble,note\n' + rows.join('\n') + '\n'], { type: 'text/csv' }));
  h('a', { href: url, download: `times-${store.puzzle}.csv` }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- Lịch sử ----------
function historyScreen() {
  const dates = new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: 'medium', timeStyle: 'short' });
  frame(t('screen_history'), { back: () => go('solve'), actions: [tool('trash', t('action_clear'), () => confirm(t('history_clear_question'), t('action_delete'), () => { save({ history: [] }); show(); }), { disabled: !store.history.length })] });
  main.replaceChildren(h('div.view', store.history.length ? h('ul.list', store.history.map((e) => { const id = e.start.split(':')[0];
    return h('li', thumb(id, e.start, 60), h('button.open', { type: 'button', onclick: () => { keep({ start: e.start, method: e.method, goal: '' }); go('solution'); } }, h('b', `${NAMES[id]} · ${t('turns_count', e.turns)}`), h('div.dim', { style: 'font-size:.85rem' }, dates.format(e.at))),
      tool('trash', t('action_delete'), () => { save({ history: store.history.filter((x) => x !== e) }); historyScreen(); })); })) : h('p.center.dim', { style: 'padding:40px' }, t('history_empty'))));
}

// ---------- Quét bằng camera ----------
function scan() {
  const id = current(), order = id === 'pyram' ? [0, 2, 1, 3] : [2, 1, 5, 4, 0, 3], done = new Set();
  let face = order[0], stream = null, alive = true, steady = 0, before = null, last = null, pause = 0, reading = null, list = Array(start(id, faceCount(id))).fill(-1), finished = false;
  const video = h('video', { playsinline: '', muted: true, autoplay: '' }), over = h('canvas'), box = h('div.camera', video, over, h('span.spin')), shot = document.createElement('canvas'), pixels = shot.getContext('2d', { willReadFrequently: true });
  const mini = h('canvas.mini'), title = h('h2', { id: 'scan-face' }), tip = h('p.dim'), faces = h('div.faces'), capture = button('.main', 'camera', t('scan_capture'), () => keepFace(), { id: 'capture', disabled: true });
  const view = new CubeView(mini, { puzzle: id, state: pack(id, list), colors: palette(id), interactive: false });
  const byHand = () => { keep({ board: pack(id, blank(id)), doubt: [], solved: false, goal: '' }); go('input'); };
  const corners = (w, hh) => { const l = layout(id, face), unit = 0.74 * Math.min(w, hh), a = unit * l.w / w, b = unit * l.h / hh, x = 0.5 - a / 2, y = 0.5 - b / 2; return id === 'pyram' ? [0.5, y, x + a, y + b, x, y + b] : [x, y, x + a, y, x + a, y + b, x, y + b]; };
  const near = (rgb) => { // màu gần nhất, chỉ để vẽ hình nhỏ. Kết quả thật tính lại khi đủ mặt
    const s = [rgb >> 16, rgb >> 8 & 255, rgb & 255]; let best = 0, low = 9;
    palette(id).forEach((hex, c) => { const n = parseInt(hex.slice(1), 16), p = [n >> 16, n >> 8 & 255, n & 255], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], angle = 1 - dot(s, p) ** 2 / (dot(s, s) * dot(p, p) + 1), k = dot(s, p) / dot(p, p), d = angle + 0.05 * (1 - k) ** 2; if (d < low) { low = d; best = c; } });
    return best;
  };
  const alike = (a, b) => a && b && a.length === b.length && a.every((x, i) => Math.abs((x >> 16) - (b[i] >> 16)) + Math.abs((x >> 8 & 255) - (b[i] >> 8 & 255)) + Math.abs((x & 255) - (b[i] & 255)) < 60);

  function label() {
    title.textContent = `${Math.min(done.size + 1, order.length)}/${order.length} · ${faceName(id, face)}`; tip.textContent = t(steady ? 'scan_hold' : 'scan_match');
    faces.replaceChildren(...order.map((f) => h('button', { type: 'button', 'aria-pressed': String(f === face), 'aria-label': `${t('scan_retake')}: ${faceName(id, f)}`, onclick: () => { done.delete(f); face = f; steady = 0; view.face(f); label(); } }, faceSvg(id, f, list))));
  }
  function keepFace() {
    if (finished) return;
    cube.scanKeep(face); done.add(face); last = reading?.colors; before = null; steady = 0; pause = performance.now() + 900; if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(40); tick();
    const next = order.find((f) => !done.has(f));
    if (next === undefined) { finished = true; const [state, doubt] = cube.scanFinish(id, store.colors.join(',')).split(';'); keep({ board: state, doubt: doubt ? doubt.split(',').map(Number) : [], solved: false, goal: '' }); return go('input'); }
    face = next; view.face(next); label();
  }
  function look() {
    if (!alive || finished) return;
    const w = video.videoWidth, hh = video.videoHeight;
    if (w && hh) {
      const k = 480 / Math.min(w, hh), sw = Math.round(w * k), sh = Math.round(hh * k); if (shot.width !== sw) { shot.width = sw; shot.height = sh; }
      pixels.drawImage(video, 0, 0, sw, sh);
      const guide = corners(sw, sh), answer = cube.scanRead(id, face, pixels.getImageData(0, 0, sw, sh).data, sw, sh, guide.join(','));
      const was = steady > 0;
      if (answer) { const [stable, at, rgb] = answer.split(';'); reading = { stable: Number(stable), at: at.split(',').map(Number), colors: rgb.split(',').map(Number) }; } else reading = null;
      const ready = reading && reading.stable >= 0.55 && performance.now() > pause && !alike(last, reading.colors);
      steady = ready && (!before || alike(before, reading.colors)) ? steady + 1 : 0; before = reading?.colors;
      if (reading) { reading.colors.forEach((c, i) => { list[start(id, face) + i] = near(c); }); view.set({ state: pack(id, list) }); }
      if (was !== steady > 0) label();
      paintOver(w, hh, guide); capture.disabled = false;
      if (steady >= 6) keepFace();
    }
    setTimeout(look, 90);
  }
  function paintOver(w, hh, guide) {
    over.width = w; over.height = hh; const c = over.getContext('2d'), l = layout(id, face), line = Math.min(w, hh) / 160, at = reading?.at || guide;
    const spot = (g, x, y) => { const u = x / l.w, v = y / l.h; return g.length === 6 ? [(g[0] + ((g[2] + g[4]) / 2 - g[0]) * v + (g[2] - g[4]) * (u - 0.5)) * w, (g[1] + (g[3] - g[1]) * v) * hh] : [(g[0] + (g[2] - g[0]) * u) * w, (g[1] + (g[7] - g[1]) * v) * hh]; };
    const ring = (g) => { c.beginPath(); for (let i = 0; i < g.length; i += 2) c.lineTo(g[i] * w, g[i + 1] * hh); c.closePath(); };
    c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(0, 0, w, hh); c.save(); ring(guide); c.clip(); c.clearRect(0, 0, w, hh); c.restore(); c.lineJoin = 'round';
    l.cells.forEach((cell, k) => {
      c.beginPath(); for (let i = 0; i < cell.p.length; i += 2) c.lineTo(...spot(at, cell.p[i], cell.p[i + 1])); c.closePath(); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = line * 0.6; c.stroke();
      if (reading) { const [x, y] = spot(at, cell.cx, cell.cy); for (const [r, fill] of [[3.4, '#fff'], [2.6, `#${reading.colors[k].toString(16).padStart(6, '0')}`]]) { c.beginPath(); c.arc(x, y, r * line, 0, 7); c.fillStyle = fill; c.fill(); } }
    });
    ring(guide); c.strokeStyle = reading ? '#ffb703' : '#fff'; c.lineWidth = line * (1 + steady * 0.4); c.stroke();
  }
  let opening = false; // quyền đã có sẵn thì tự mở, người dùng bấm thêm cũng không mở lần hai
  async function open() {
    if (opening) return;
    opening = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } } });
      if (!alive) return stream.getTracks().forEach((x) => x.stop());
      main.replaceChildren(h('div.view.split', box, h('div.panel', h('div.row', mini, h('div', title, tip)), faces, capture)));
      video.srcObject = stream; await video.play(); box.querySelector('.spin')?.remove(); cube.scanReset(); label(); view.face(face); look();
    } catch (e) { console.warn('camera', e.name); opening = false; stream?.getTracks().forEach((x) => x.stop()); if (alive) gate(t('scan_denied')); }
  }
  function gate(message) {
    main.replaceChildren(h('div.view', { style: 'justify-content:center;max-width:460px' }, h('div', { style: 'display:grid;place-items:center' }, thumb(id, '', 150)), h('p.center', h('b', message)),
      button('.main', 'camera', t('scan_allow'), open, { id: 'allow-camera' }), button('', 'edit', t('screen_input'), byHand, { id: 'by-hand' })));
  }
  leave = () => { alive = false; view.destroy(); stream?.getTracks().forEach((x) => x.stop()); };
  frame(NAMES[id], { back: () => go('solve'), actions: [tool('edit', t('screen_input'), byHand)] });
  ask({ type: 'prepare', puzzle: id }); gate(t('camera_rationale'));
  navigator.permissions?.query({ name: 'camera' }).then((p) => { if (p.state === 'granted' && alive) open(); }).catch(() => {});
}

// ---------- Cài đặt ----------
function settings() {
  const toggle = (key, label, info) => h('label.toggle', h('span', label, info && h('div.dim', { style: 'font-weight:400;font-size:.88rem' }, info)), h('input', { type: 'checkbox', checked: store[key], id: `set-${key}`, onchange: (e) => { save({ [key]: e.target.checked }); } }));
  const chips = (key, options) => h('div.chips', options.map(([v, label]) => h('button.chip', { type: 'button', id: `${key}-${v || 'auto'}`, 'aria-pressed': String(store[key] === v), onclick: async () => { save({ [key]: v }); await loadWords(); settings(); } }, label)));
  const dialog = document.getElementById('dialog'), language = h('select', { id: 'language', 'aria-label': t('settings_language'), onchange: async (e) => { save({ lang: e.target.value }); await loadWords(); settings(); } }, h('option', { value: '' }, t('settings_theme_system')), LANGUAGES.map(([v, name]) => h('option', { value: v, selected: store.lang === v }, name)));
  if (dialog.open) dialog.close();
  const close = sheet(h('h2', t('screen_settings')), h('label.field', t('settings_language'), language), h('b', t('settings_theme')), chips('theme', [['', t('settings_theme_system')], ['light', t('settings_theme_light')], ['dark', t('settings_theme_dark')]]),
    h('b', t('settings_colors')), h('div.swatches', store.colors.map((c, i) => h('input', { type: 'color', value: c, 'aria-label': t(COLORS[i]), onchange: (e) => save({ colors: store.colors.map((x, k) => k === i ? e.target.value : x) }) }))),
    store.colors.join() !== STANDARD.join() ? button('', null, t('settings_colors_reset'), () => { save({ colors: STANDARD }); settings(); }) : null,
    toggle('letters', t('settings_letters'), t('settings_letters_info')), toggle('sound', t('settings_sound')),
    h('b', t('settings_speed')), chips('speed', [0.5, 1, 1.5, 2, 3].map((v) => [v, `${v}×`])), installed() ? null : button('', 'add', t('install_button'), install),
    h('a.btn', { id: 'store-link', href: STORE, target: '_blank', rel: 'noopener' }, icon('play'), h('span', t('get_title'))),
    h('b', t('settings_inspection')), chips('inspection', [[0, t('settings_off')], [8, t('settings_seconds', 8)], [15, t('settings_seconds', 15)]]),
    h('p.dim', t('privacy_local')), h('p.dim', t('camera_rationale')), button('.main', null, t('action_done'), () => close(), { id: 'settings-done' }));
  dialog.addEventListener('close', show, { once: true });
}

await loadWords();
Object.assign(window, { onhashchange: show });
show();
offerApp();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1')) navigator.serviceWorker.register('sw.js').catch(() => {});

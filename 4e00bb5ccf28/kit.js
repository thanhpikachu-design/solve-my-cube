// Những thứ dùng chung: chữ theo ngôn ngữ, dữ liệu lưu trên máy, biểu tượng, tiếng, dựng phần tử.

import { STORE } from './config.js';

// ---------- Dữ liệu lưu trên máy, không gửi đi đâu ----------
export const STANDARD = ['#f8f9fa', '#d62839', '#1fa355', '#ffd23f', '#ff7a1a', '#1f5fd6'];
const KEY = 'solve-my-cube';
const blank = { puzzle: '333', lang: '', theme: '', letters: false, sound: true, speed: 1, inspection: 0, colors: STANDARD, times: {}, history: [], learned: [], level: 'AUTO', skills: {} };
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const store = { ...blank, ...read() };

export function save(values) {
  Object.assign(store, values);
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* Chế độ ẩn danh có thể cấm lưu. App vẫn chạy. */ }
}
// Mở trang mới thì luôn bắt đầu ở khối 3×3. Tải lại trong cùng thẻ thì giữ khối đang chọn.
try { if (!sessionStorage.getItem('opened')) { save({ puzzle: '333' }); sessionStorage.setItem('opened', '1'); } } catch { save({ puzzle: '333' }); }

// ---------- Ngôn ngữ ----------
export const LANGUAGES = [
  ['en', 'English'], ['en-IN', 'English (India)'], ['hi', 'हिन्दी'], ['ur', 'اردو'], ['bn', 'বাংলা'], ['in', 'Bahasa Indonesia'], ['tl', 'Filipino'], ['vi', 'Tiếng Việt'],
  ['es', 'Español'], ['pt-BR', 'Português (Brasil)'], ['pt', 'Português'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['ru', 'Русский'], ['tr', 'Türkçe'],
  ['ar', 'العربية'], ['sw', 'Kiswahili'], ['am', 'አማርኛ'], ['ne', 'नेपाली'], ['si', 'සිංහල'], ['my', 'မြန်မာ'], ['km', 'ខ្មែរ'], ['th', 'ไทย'],
  ['ja', '日本語'], ['ko', '한국어'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'],
];
let words = {};

/** Đổi mã ngôn ngữ của trình duyệt sang tên tệp chuỗi. */
function match(tag) {
  const low = tag.toLowerCase(), base = low.split('-')[0];
  if (low === 'en-in') return 'en-IN';
  if (base === 'en') return low === 'en' || low === 'en-us' ? 'en' : 'en-001';
  if (base === 'zh') return /tw|hk|mo|hant/.test(low) ? 'zh-TW' : 'zh-CN';
  if (base === 'pt') return low === 'pt-br' ? 'pt-BR' : 'pt';
  if (base === 'id') return 'in';
  if (base === 'fil') return 'tl';
  return LANGUAGES.find(([code]) => code === base)?.[0];
}

export async function loadWords() {
  const wanted = store.lang || (navigator.languages || [navigator.language]).map(match).find(Boolean) || 'en';
  words = await (await fetch(new URL(`i18n/${wanted}.json`, import.meta.url))).json();
  document.documentElement.lang = { in: 'id', tl: 'fil', 'en-001': 'en' }[wanted] || wanted;
  document.documentElement.dir = wanted === 'ar' || wanted === 'ur' ? 'rtl' : 'ltr';
  document.documentElement.dataset.theme = store.theme;
  document.title = t('app_name');
}

export function t(key, ...args) {
  return (words[key] ?? key).replace(/%(\d)\$[sd]/g, (_, n) => args[n - 1]);
}

// ---------- Dựng phần tử ----------
/** h('button.btn.main', { onclick }, 'chữ', phần tử con…) */
export function h(spec, props, ...children) {
  if (props instanceof Node || typeof props !== 'object' || props === null || Array.isArray(props)) { children.unshift(props); props = {}; }
  const [tag, ...classes] = spec.split('.');
  const e = document.createElement(tag || 'div');
  if (classes.length) e.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter((c) => c !== undefined && c !== null && c !== false).map((c) => c instanceof Node ? c : String(c)));
  return e;
}

const PATHS = {
  back: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z',
  settings: 'M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.3 7.3 0 0 0-1.7-1L15 3.5h-4l-.4 2.5c-.6.2-1.2.6-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.8 1.7 1l.4 2.5h4l.3-2.5c.6-.2 1.2-.6 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z',
  camera: 'M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3zm3 14.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  edit: 'M3 17.2V21h3.8L17.8 10l-3.8-3.8zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8L19 8.9z',
  undo: 'M12.5 8c-2.6 0-5 1-6.9 2.6L2 7v9h9l-3.6-3.6A8 8 0 0 1 20 16l2.4-.8A10.5 10.5 0 0 0 12.5 8z',
  redo: 'M18.4 10.600A10.5 10.5 0 0 0 1.6 15.200L4 16a8 8 0 0 1 12.6-3.600L13 16h9V7z',
  trash: 'M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM8 9h8v10H8zm7.5-5-1-1h-5l-1 1H5v2h14V4z',
  copy: 'M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14c0 1.1.900 2 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11z',
  prev: 'M6 6h2v12H6zm3.5 6 8.5 6V6z', next: 'M6 18l8.5-6L6 6zM16 6v12h2V6z', play: 'M8 5v14l11-7z', pause: 'M6 19h4V5H6zm8-14v14h4V5z',
  shuffle: 'M10.6 9.2 5.4 4 4 5.400l5.2 5.200zM14.5 4l2 2L4 18.6 5.4 20 18 7.500l2 2V4zm.300 9.4-1.4 1.4 3.1 3.2-2 2H20v-5.500l-2 2z',
  bulb: 'M9 21c0 .600.4 1 1 1h4c.600 0 1-.400 1-1v-1H9zm3-19a7 7 0 0 0-4 12.700V17c0 .600.4 1 1 1h6c.600 0 1-.400 1-1v-2.300A7 7 0 0 0 12 2z',
  enlarge: 'M14 3h7v7h-2V6.4l-5.3 5.3-1.4-1.4L17.6 5H14zM3 14h2v3.6l5.3-5.3 1.4 1.4L6.4 19H10v2H3z',
  shrink: 'M12 5h2v3.6l5.3-5.3 1.4 1.4L15.4 10H19v2h-7zM5 12h7v7h-2v-3.6l-5.3 5.3-1.4-1.4L8.6 14H5z',
  focus: 'M3 3h6v2H5v4H3zm12 0h6v6h-2V5h-4zM3 15h2v4h4v2H3zm16 0h2v6h-6v-2h4zM8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  reset: 'M17.7 6.300A8 8 0 1 0 19.7 14h-2.100A6 6 0 1 1 12 6c1.7 0 3.1.700 4.2 1.800L13 11h7V4z',
  solve: 'M12 2 3 7v10l9 5 9-5V7zm0 2.300L18 7.6 12 11 6 7.600zM5 9.300l6 3.300v6.700l-6-3.300zm8 10v-6.700l6-3.300V16z',
  hand: 'M9 11.200V7.500a2.5 2.5 0 0 1 5 0v3.700a4.5 4.5 0 1 0-5 0zm9.8 4.7-4.5-2.300c-.200 0-.400-.100-.500-.100H13v-6a1.5 1.5 0 0 0-3 0v10.700l-3.4-.700h-.300c-.300 0-.600.1-.800.300l-.800.8 5 5c.300.2.600.4 1 .400h6.800c.800 0 1.3-.500 1.5-1.300l.700-5.200V17c0-.500-.400-1-.900-1.100z',
  timer: 'M15 1H9v2h6zm-4 13h2V8h-2zm8-6.6 1.4-1.400L19 4.6 17.6 6A9 9 0 1 0 19 7.400zM12 20a7 7 0 1 1 0-14 7 7 0 0 1 0 14z',
  history: 'M13 3a9 9 0 0 0-9 9H1l3.9 3.900L9 12H6a7 7 0 1 1 2 4.900l-1.4 1.500A9 9 0 1 0 13 3zm-1 5v5l4.3 2.5.700-1.2-3.5-2V8z',
  down: 'M7.4 8.6 12 13.200l4.6-4.600L18 10l-6 6-6-6z', check: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2 15-5-5 1.4-1.400L10 14.200l7.6-7.600L19 8z',
  export: 'M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z',
  // Giống nút Chia sẻ và dòng Thêm vào màn hình chính trên iPhone, để người dùng nhìn là nhận ra.
  share: 'M12 2 7.6 6.4 9 7.8l2-2V15h2V5.8l2 2 1.4-1.4zM6 9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2.5v2H18v9H6v-9h2.5V9z',
  more: 'M6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', menu: 'M3 5h18v2.2H3zm0 5.9h18v2.2H3zM3 17h12v2.2H3z', toggle: 'M17 6H7a6 6 0 0 0 0 12h10a6 6 0 0 0 0-12zm0 10a4 4 0 1 1 0-8 4 4 0 0 1 0 8z',
  school: 'M5 13.2v4L12 21l7-3.8v-4L12 17zM12 3 1 9l11 6 9-4.9V17h2V9z', star: 'm12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7z',
  add: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H5V5h14zm-8-3h2v-3h3v-2h-3V8h-2v3H8v2h3z',
};
export function icon(name, flip = false) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', flip ? 'i flip' : 'i'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', PATHS[name]); s.append(p); return s;
}
export const button = (cls, name, text, onclick, more = {}) => h(`button.btn${cls}`, { type: 'button', onclick, ...more }, name && icon(name), h('span', text));
export const tool = (name, label, onclick, more = {}) => h('button.icon', { type: 'button', 'aria-label': label, title: label, onclick, ...more }, icon(name, name === 'back' || name === 'undo' || name === 'redo'));

// ---------- Hộp thoại, thông báo ngắn ----------
const dialog = document.getElementById('dialog');
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
export function sheet(...content) { dialog.classList.remove('big'); dialog.replaceChildren(h('div.panel', ...content)); dialog.showModal(); return () => dialog.close(); }
export function confirm(question, action, yes) {
  const close = sheet(h('p', h('b', question)), h('div.row', button('', null, t('action_cancel'), () => close()), button('.main', null, action, () => { close(); yes(); })));
}
let toastTimer;
export function toast(text) {
  const e = document.getElementById('toast');
  e.replaceChildren(text); e.classList.add('on'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => e.classList.remove('on'), 2200);
}

// ---------- Thêm vào màn hình chính ----------
let prompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; dispatchEvent(new Event('installable')); });
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * Safari đổi chỗ nút Chia sẻ theo từng đời iOS, xem hướng dẫn của Apple:
 * iOS 18 trở về trước có sẵn nút Chia sẻ, iOS 26 nằm trong nút •••, iOS 27 nằm trong nút menu trang (ba gạch).
 * Số đời lấy từ `Version/…` vì từ iOS 26, phần `iPhone OS` trong tên trình duyệt đứng yên ở 18.
 * Không nhận ra đời nào thì dùng các bước của bản mới nhất.
 */
const NEWEST_IOS = 27;
const otherBrowser = (agent) => /CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|Zalo|Line\/|MicroMessenger/.test(agent);
function iosVersion(agent) {
  const safari = otherBrowser(agent) ? 0 : Number(agent.match(/Version\/(\d+)/)?.[1] || 0), system = Number(agent.match(/OS (\d+)_/)?.[1] || 0);
  return safari || (system && system < 18 ? system : NEWEST_IOS);
}
export function iosGuide(agent = navigator.userAgent) {
  const version = iosVersion(agent);
  const add = [['add', t('install_add', t('ios_home_label'))]], last = ['check', t('install_done', t('ios_add_label'))];
  if (version < 26) return [['share', t('install_share')], ...add, last];
  return [[version === 26 ? 'more' : 'menu', t(version === 26 ? 'ios_26' : 'ios_27'), t('ios_skip')], ['share', t('ios_tap', t('ios_share_label'))], ...add, ['toggle', t('ios_keep', t('ios_web_label'))], last];
}

/** Android và máy tính: hỏi cài luôn. iPhone không cho trang web tự cài, nên chỉ từng bước kèm đúng hình nút. */
export async function install() {
  if (prompt && !apple) { const p = prompt; prompt = null; p.prompt(); return; }
  // Mở trong Facebook, Zalo, Chrome… thì thêm bước chuyển sang Safari, nên số thứ tự các bước sau lùi một.
  const steps = otherBrowser(navigator.userAgent) ? [['reset', t('install_safari')], ...iosGuide().map(([image, text, more]) => [image, text, more?.replace('3', '4')])] : iosGuide();
  const close = sheet(h('div.row', h('img', { src: 'icon-192.png', alt: '', width: 64, height: 64, style: 'border-radius:15px' }), h('div', h('h2', t('install_button')), h('p.dim', t('install_info')))),
    apple ? h('ol.guide', { id: 'guide-ios' }, steps.map(([image, text, more]) => h('li', h('span.tile', icon(image)), h('div', h('b', text), more && h('div.dim', more))))) : h('p', { id: 'guide-other' }, t('install_other')),
    button('.main', null, t('action_done'), () => close()));
}

/** Khách Android: mời cài app từ Google Play bằng cửa sổ lớn, mỗi lần ghé trang hiện một lần. Đóng lại thì vẫn dùng web bình thường. */
export function offerApp() {
  if (!STORE || !/Android/.test(navigator.userAgent) || installed() || sessionStorage.getItem('offered')) return;
  sessionStorage.setItem('offered', '1');
  const close = sheet(h('div.offer', { id: 'offer' }, h('img', { src: 'icon-512.png', alt: '', width: 168, height: 168 }), h('h2', t('get_title')), h('p.dim', t('get_info')),
    h('a.btn.main', { id: 'offer-install', href: STORE, target: '_blank', rel: 'noopener', onclick: () => close() }, icon('play'), h('span', t('get_button'))),
    button('', null, t('get_later'), () => close(), { id: 'offer-later' })));
  document.getElementById('dialog').classList.add('big');
}

// ---------- Tiếng "tách", tự tạo nên không cần tệp âm thanh ----------
let audio, click;
export function tick() {
  if (!store.sound) return;
  try {
    audio ??= new AudioContext();
    if (!click) {
      click = audio.createBuffer(1, audio.sampleRate / 16, audio.sampleRate);
      const d = click.getChannelData(0);
      for (let i = 0; i < d.length; i++) { const s = i / audio.sampleRate; d[i] = 0.09 * Math.sin(2 * Math.PI * 420 * s) * Math.exp(-s * 130) + 0.1 * (Math.random() * 2 - 1) * Math.exp(-s * 210); }
    }
    const source = audio.createBufferSource(); source.buffer = click; source.connect(audio.destination); source.start();
  } catch { /* Trình duyệt chặn tiếng thì thôi. */ }
}

export const clock = (ms) => {
  const c = Math.floor(ms / 10), m = Math.floor(c / 6000), s = `${Math.floor(c / 100) % 60}.${String(c % 100).padStart(2, '0')}`;
  return m ? `${m}:${s.padStart(5, '0')}` : s;
};
export const result = (ms) => ms === null ? '–' : ms < 0 ? 'DNF' : clock(ms);
export const bright = (hex) => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114 > 143; };

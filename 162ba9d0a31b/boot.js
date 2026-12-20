// Kiểm tra trình duyệt trước khi nạp app. Bộ giải cần WebAssembly GC: Safari 18.2, Chrome 119, Firefox 120 trở lên.
import { h, loadWords, t } from './kit.js';

const modern = (() => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 95, 1, 120, 0])); } catch { return false; } })();
const sorry = async () => { await loadWords(); document.getElementById('main').replaceChildren(h('div.view', { style: 'justify-content:center' }, h('p.center', h('b', { id: 'old-browser' }, t('old_browser'))))); };
if (modern) import('./app.js').catch((e) => { console.error(e); sorry(); }); else sorry();

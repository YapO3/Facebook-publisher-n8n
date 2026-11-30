// === public/js/icons.js（Lucide 风格 · 跨平台一致） ===
const ICONS = {
  home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  settings:'<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1-2.1"/>',
  link:'<path d="M10 13.5a4 4 0 0 0 5.7.1l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.5 1.5"/><path d="M14 10.5a4 4 0 0 0-5.7-.1l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  chevronDown:'<path d="m6 9 6 6 6-6"/>',
  chevronLeft:'<path d="m15 5-7 7 7 7"/>',
  chevronRight:'<path d="m9 5 7 7-7 7"/>',
  moreVertical:'<circle cx="12" cy="5" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.7" fill="currentColor" stroke="none"/>',
  chevronUp:'<path d="m6 15 6-6 6 6"/>',
  car:'<path d="m5 17-1-5 2-5h12l2 5-1 5"/><path d="M4 12h16M7 17h.01M17 17h.01"/>',
  package:'<path d="m4 7 8-4 8 4v10l-8 4-8-4z"/><path d="M4 7l8 4 8-4M12 11v10"/>',
  mapPin:'<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  tag:'<path d="M3 5v6l10 10 7-7L10 4H4a1 1 0 0 0-1 1z"/><circle cx="7" cy="7" r="1"/>',
  upload:'<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 20h16"/>',
  monitor:'<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/>',
  rocket:'<path d="M14 4c3-2 6-2 6-2s0 3-2 6l-5 5-4 1-1-4z"/><path d="m8 13-4 1 3 3M11 16l-1 4 3-3"/><circle cx="16.5" cy="7.5" r="1"/>',
  flask:'<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6A2 2 0 0 0 19 18l-5-9V3"/><path d="M7 16h10"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/>',
  scroll:'<path d="M14 3v5h5"/><path d="M6 3h8l5 5v13H6z"/><path d="M9 13h6M9 17h4"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
  range:'<path d="M8 8 4 12l4 4M16 8l4 4-4 4M4 12h16"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  grid:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  check:'<path d="m4 12.5 5 5L20 7"/>',
  checkCircle:'<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 5-5.5"/>',
  xCircle:'<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
  refresh:'<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
  ban:'<circle cx="12" cy="12" r="9"/><path d="M5.5 5.5l13 13"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  sparkles:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
  image:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m5 19 5-5 3 3 4-4 2 2"/>',
  users:'<circle cx="9" cy="9" r="3.5"/><path d="M2.5 20c.7-3.5 3.4-5.5 6.5-5.5s5.8 2 6.5 5.5"/><circle cx="17" cy="10" r="3"/><path d="M16 14.7c2.8.3 5 2.2 5.6 5.3"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4.5 21c.9-4 4-6.5 7.5-6.5s6.6 2.5 7.5 6.5"/>',
  pin:'<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  download:'<path d="M12 3v12M6 11l6 6 6-6"/><path d="M4 21h16"/>',
  board:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M12 11v5"/>',
  warn:'<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17h.01"/>',
  lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  zap:'<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
  cursor:'<path d="m5 4 6 16 2-7 7-2z"/>',
  cart:'<circle cx="9" cy="20" r="1.6"/><circle cx="17" cy="20" r="1.6"/><path d="M3 4h2l2.5 12h10L20 8H6"/>',
  pencil:'<path d="M4 20l4-1L20 7l-3-3L5 16z"/>',
  play:'<path d="m8 6 10 6-10 6z"/>',
    checkSquare: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12.5 2.5 2.5 5-5.5"/>',
  sun:  '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  moon: '<path d="M20 12.5A8 8 0 1 1 11.5 4a6.5 6.5 0 0 0 8.5 8.5z"/>',
  power: '<path d="M12 2v10"/><path d="M18.36 5.64a9 9 0 1 1-12.72 0"/>',
};
function icon(n, s){
  s = s || 16;
  return '<svg class="ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>';
}
function iconText(n, text, s){
  return icon(n, s || 16) + '<span>' + text + '</span>';
}
/* 🌟 静态 HTML 用 data-icon 自动水合（含 partial 异步注入） */
(function hydrateIcons(){
  function run(){
    document.querySelectorAll('[data-icon]').forEach(el => {
      if (el.dataset.iconDone) return;
      el.dataset.iconDone = '1';
      el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, Number(el.dataset.size || 16)));
    });
  }
  run();
  if (document.body) new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
})();

/* ===== 🚀 上传加速：图片前端压缩（视频原样） ===== */
function compressFile(f, maxSide, quality){
  maxSide = maxSide || 1280; quality = quality == null ? 0.82 : quality;
  return new Promise(res => {
    if (!/image\//.test(f.type)) {
      const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.readAsDataURL(f);
      return;
    }
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const sc = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', quality).split(',')[1]);
    };
    img.onerror = () => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.readAsDataURL(f); };
    img.src = url;
  });
}

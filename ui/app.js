'use strict';
(() => {
/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const root = document.documentElement, body = document.body;
const send = (cmd, extra) => window.ipc?.postMessage(JSON.stringify({ cmd, ...extra }));
const APP = window.APP || { version: '' };
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}

const ICONS = {
  home: '<path d="M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  browse: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
  gift: '<path d="M4.500 11.500h15V20h-15zM3 7.500h18v4H3zM12 7.500V20M12 7.500C8.500 7.500 7 6.300 7 4.900 7 3.700 7.900 3 9 3c1.800 0 3 2 3 4.500zM12 7.500c3.500 0 5-1.200 5-2.600C17 3.700 16.100 3 15 3c-1.800 0-3 2-3 4.500z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.8 1.17V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 7.1 19.7l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3.1 14H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.3 7.1l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.8 1.17l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.9 10H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" transform="translate(12 12) scale(.86) translate(-12 -12)"/>',
  left: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>', right: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7M20 3.5v4.3h-4.3"/>',
  chat: '<path d="M4 5.5h16v11h-8.5L7 20.5v-4H4z"/>',
  away: '<path d="M4.500 5v14M8.500 12H20M15 7l5 5-5 5"/>',
  back: '<path d="M19.500 5v14M15.500 12H4M9 7l-5 5 5 5"/>',
  send: '<path d="M4 12 20 4.500 15 20l-3.500-6.500zM11.500 13.500 20 4.500"/>',
  bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4"/>', nobell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4M4 4l16 16"/>',
  play: '<path class="f" d="M7 4.5v15l12.5-7.5z"/>', pause: '<path class="f" d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/>',
  prev: '<path class="f" d="M12 6v12l-8-6zM20.5 6v12l-8-6z"/>', next: '<path class="f" d="M12 6v12l8-6zM3.5 6v12l8-6z"/>',
  vol: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4zM16 9.5l5 5M21 9.5l-5 5"/>',
  theatre: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M15.5 5.5v13"/>',
  float: '<path d="M20.500 10.500V5.500h-17v13h7"/><rect class="f" x="12.500" y="13" width="8.500" height="6" rx="1.200"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  quality: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  down: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
  out: '<path d="M13 5h6v6M19 5l-9 9M10 6H5v13h13v-5"/>', trash: '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13"/>',
  star: '<path class="f" d="m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.200L3 9.600l6.300-.8z"/>',
  staro: '<path d="m12 3.800 2.500 5.300 5.800.7-4.300 4 1.100 5.700L12 16.700l-5.100 2.800L8 13.800l-4.300-4 5.800-.7z"/>',
  sword: '<path d="M5 19 19 5M5 13l6 6"/>', cam: '<path class="f" d="M3 7h12v10H3zM16 11l5-3v8l-5-3z"/>', gem: '<path class="f" d="M7 5h10l4 5-9 10L3 10z"/>',
};
const icon = (name, cls = '') => {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name].replaceAll('class="f"', 'fill="currentColor" stroke="none"')}</svg>`;
  return t.content.firstChild;
};
const setIcon = (el, name, cls) => el.replaceChildren(icon(name, cls));

let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), Math.max(2400, text.length * 55));
}

/* ---------- saved state ---------- */
const NAME = /^[a-z0-9_]{2,25}$/i;
const STARTERS = ['Caedrel', 'jynxzi', 'Gaules', 'LIRIK', 'ESLCS', 'LofiGirl', 'summit1g', 'shroud', 'tarik', 'xQc', 'ibai', 'KaiCenat'];
const DEFAULTS = {
  quality: 'auto', startMuted: false, miniPlayer: true, pauseMinimized: false, volume: 60,
  chatOpens: true, chatSize: 14, chatTimes: false, chatAnimated: true, chatBadges: true, chatEvents: true,
  accent: '#a970ff', blur: 18, tint: 50, refraction: 70, ambient: true, glass: true, calm: false,
  startPage: 'home', onTop: false, details: true, refresh: 2, meter: true, narrow: false, design: 'glass', miniAt: null, autoUpdate: true,
  notify: true, quiet: [], background: true, told: false, adSound: 'quiet', adOver: true,
  perVolume: true, volumes: {}, duck: 'off', dropsAlert: false, dropsTold: [], keysOn: true, keys: null,
  favs: [], emotes: true, raids: 'ask',
};
const saved = window.SAVED || {};
const S = { ...DEFAULTS, ...(saved.settings || {}) };
if (!Array.isArray(S.quiet)) S.quiet = [];
if (!Array.isArray(S.dropsTold)) S.dropsTold = [];
if (!Array.isArray(S.favs)) S.favs = [];
if (!S.volumes || typeof S.volumes !== 'object') S.volumes = {};
let channels = Array.isArray(saved.channels) ? saved.channels.filter(c => NAME.test(c)) : [...STARTERS];
const avatars = saved.avatars || {};
let clientId = typeof saved.clientId === 'string' ? saved.clientId : '';
let auth = null;             // {access, refresh, expires, user: {id, login, name}}
let follows = new Map();     // login -> name, from Twitch
let followsAt = 0, signing = null;
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => send('save', { state: { v: 1, settings: S, channels, avatars, clientId } }), 250);
}
const id = name => name.toLowerCase();
const isSaved = login => channels.some(c => id(c) === login);
const everyone = () => [...new Set([...follows.keys(), ...channels.map(id)])];
const nameOf = login => follows.get(login) || channels.find(c => id(c) === login) || info[login]?.name || login;

/* ---------- live data ---------- */
const info = {};            // login -> {live, title, game, viewers, stamp, name}
let refreshing = false, slowDownUntil = 0;
const thumb = (login, w, hh) => `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-${w}x${hh}.jpg?t=${info[login]?.stamp || 0}`;
const boxart = game => `https://static-cdn.jtvnw.net/ttv-boxart/${encodeURIComponent(game)}-285x380.jpg`;
const viewers = n => n == null ? '' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(1).replace('.0', '') + 'K' : String(n);

async function decapi(what, login) {
  if (Date.now() < slowDownUntil) return null;
  try {
    const r = await fetch(`https://decapi.me/twitch/${what}/${login}`, { signal: AbortSignal.timeout(12000) });
    if (r.status === 429) { slowDownUntil = Date.now() + 60000; return null; }
    const text = (await r.text()).trim();
    return r.ok && !/^\[?error|user not found|is offline$/i.test(text) ? text : null;
  } catch { return null; }
}

async function loadChannel(login) {
  if (auth) { try { await loadSigned([login]); await loadAvatars([login]); } catch {} paintSoon(); return; }
  const c = info[login] ||= {};
  try {
    // Twitch redirects the preview to a placeholder when a channel is offline.
    const r = await fetch(`https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-440x248.jpg?t=${Date.now()}`, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(12000) });
    c.live = r.type !== 'opaqueredirect' && r.ok;
    r.body?.cancel();
    c.stamp = Date.now(); c.failed = false;
  } catch { c.failed = true; }
  paintSoon();
  if (!S.details) return;
  if (!avatars[login] || Date.now() - avatars[login].t > 14 * 864e5) {
    const url = await decapi('avatar', login);
    if (url?.startsWith('https://static-cdn.jtvnw.net/')) { avatars[login] = { url, t: Date.now() }; save(); }
  }
  if (c.live) {
    const [title, game, count] = await Promise.all(['title', 'game', 'viewercount'].map(w => decapi(w, login)));
    if (title != null) c.title = title;
    if (game != null) c.game = game;
    if (count != null && /^\d+$/.test(count)) c.viewers = +count;
  }
  paintSoon();
}

let refreshedAt = 0;
async function refresh() {
  if (refreshing) return;
  refreshedAt = Date.now(); refreshing = true; body.classList.add('busy');
  if (loading()) paintSoon();
  if (auth) {
    try { await refreshSigned(); } catch { for (const l of everyone()) if (info[l]?.live == null) (info[l] ||= {}).failed = true; }
    refreshing = false; body.classList.remove('busy'); loaded = true; paint(); announce();
    return;
  }
  const queue = channels.map(id);
  if (current && !queue.includes(current)) queue.push(current);
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await loadChannel(queue.shift()); }));
  refreshing = false; body.classList.remove('busy'); loaded = true; paint(); announce();
}
// Until we know who is live, pages and the sidebar show a skeleton instead of claiming there are no channels.
let loaded = false;
const loading = () => !loaded || (!!auth && !followsAt && refreshing);
let refreshTimer;
function scheduleRefresh() { clearInterval(refreshTimer); refreshTimer = setInterval(refresh, S.refresh * 60000); }

/* ---------- notifications ---------- */
const seen = new Map();      // login -> {live, at: when it was last live}
const wantsNews = login => S.notify && !S.quiet.includes(login);
function announce() {
  const now = Date.now(), fresh = [];
  for (const l of everyone()) {
    const c = info[l], was = seen.get(l); if (c?.live == null || c.failed) continue;
    // A stream that drops out for a few minutes and comes back isn't news.
    if (c.live && was && !was.live && now - was.at > 10 * 60000 && l !== current && wantsNews(l)) fresh.push(l);
    seen.set(l, { live: c.live, at: c.live ? now : was?.at || 0 });
  }
  if (!fresh.length || (!auth && String(channels) === String(STARTERS))) return;   // nobody chose the starter channels
  if (fresh.length === 1) return tellLive(fresh[0]);
  const names = fresh.sort(byViewers).map(nameOf), more = names.length - 4;
  send('notify', { title: names.length + ' channels just went live', text: more > 0 ? names.slice(0, 4).join(', ') + ` and ${more} more` : names.slice(0, -1).join(', ') + ' and ' + names.at(-1), go: '' });
}
async function tellLive(login) {
  const c = info[login] || {};
  send('notify', { title: nameOf(login) + ' is live', text: [c.title, c.game].filter(Boolean).join('\n') || 'Click to watch', go: login, icon: APP.mac ? undefined : await face(login) });
}
// The streamer's picture, round and small, for the notification.
async function face(login) {
  try {
    const r = await fetch(avatars[login].url, { signal: AbortSignal.timeout(5000) }), cv = new OffscreenCanvas(96, 96), g = cv.getContext('2d');
    g.arc(48, 48, 48, 0, 7); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(await createImageBitmap(await r.blob()), 0, 0, 96, 96);
    return [...new Uint8Array(await (await cv.convertToBlob()).arrayBuffer())];
  } catch { return undefined; }
}
window.onNotified = login => { if (login === '#drops') { dropsTab = 'inventory'; go('drops'); } else if (NAME.test(login || '')) go('watch', login); else go('home'); };
function setQuiet(login, quiet) { change('quiet', quiet ? [...S.quiet, login] : S.quiet.filter(l => l !== login)); drawInfo(); }

const byViewers = (a, b) => (info[b].viewers || 0) - (info[a].viewers || 0);
const isFav = login => S.favs.includes(login);
const favsFirst = list => [...list.filter(isFav), ...list.filter(l => !isFav(l))];
const liveList = () => favsFirst(everyone().filter(l => info[l]?.live).sort(byViewers));
const offlineList = () => favsFirst(everyone().filter(l => !info[l]?.live));
function toggleFav(login) {
  const on = !isFav(login);
  S.favs = on ? [...S.favs, login] : S.favs.filter(l => l !== login); save();
  toast(on ? `${nameOf(login)} now stays at the top` : `${nameOf(login)} is no longer a favorite`);
  if (on) $('#side-list').scrollTop = 0;   // where it went
  paint(); if (route.page === 'settings' && tab === 'Channels') drawPage(true);
}
const favText = login => isFav(login) ? 'Remove from favorites' : 'Keep at the top of your channels';
const favButton = login => h('button', { class: 'icon-btn star' + (isFav(login) ? ' on' : ''), 'data-key': 'star-' + login, title: favText(login), 'aria-label': favText(login), 'aria-pressed': String(isFav(login)), onclick: () => toggleFav(login) }, icon(isFav(login) ? 'star' : 'staro'));
// For the mouse, inside rows and cards that are buttons themselves. The button above does the same for the keyboard.
const favSpot = login => h('span', { class: 'fav' + (isFav(login) ? ' on' : ''), title: favText(login), 'aria-hidden': 'true', onclick: e => { e.stopPropagation(); toggleFav(login); } }, icon(isFav(login) ? 'star' : 'staro'));

// Replacing a button between press and release makes the browser drop the click, so redraws wait for the release.
let held = false; const waiting = new Set();
const afterPress = fn => held && (waiting.add(fn), true);
const release = () => setTimeout(() => { held = false; const run = [...waiting]; waiting.clear(); run.forEach(f => f()); });
const onBar = e => floating() && e.target.closest('.mini-bar') && !e.target.closest('button');   // dragging the window swallows the release
addEventListener('pointerdown', e => { if (!e.target.closest('#edges, #titlebar :not(button)') && e.target.id !== 'titlebar' && !onBar(e)) held = true; }, true);
for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, release, true);
addEventListener('pointermove', e => { if (held && !e.buttons) release(); }, true);
// A clicked button shouldn't keep the keyboard, or Space would press it again instead of pausing.
addEventListener('click', e => { if (e.detail) e.target.closest('button')?.blur(); });

let paintTimer;
function paintSoon() { clearTimeout(paintTimer); paintTimer = setTimeout(paint, 180); }
function paint() {
  if (hidden || afterPress(paint)) return;
  const all = everyone(); if (all.length && all.every(l => info[l]?.live != null || info[l]?.failed)) loaded = true;
  drawSidebar(); drawInfo(); drawNow(); drawAmbient();
  if (!['home', 'channels', 'browse'].includes(route.page)) return;
  const was = $('#view .skel'); if (was && loading()) return;
  drawPage(true);
  if (was) { $('#view').firstChild.classList.add('fresh'); giveBack(); }
}

/* ---------- shared pieces ---------- */
function avatar(login) {
  const url = avatars[login]?.url, el = h('span.avatar', { 'aria-hidden': 'true' });
  if (url) el.append(h('img', { src: url, alt: '', loading: info[login]?.live ? null : 'lazy' })); else el.textContent = nameOf(login)[0].toUpperCase();
  return el;
}
function card(login) {
  const c = info[login];
  return h('button.card', { 'data-key': 'card-' + login, onclick: () => go('watch', login) },
    h('div.shot', null, h('img', { src: thumb(login, 440, 248), alt: '' }), h('span.tag', null, 'Live'),
      c.viewers != null && h('span.count', null, viewers(c.viewers) + ' viewers'), favSpot(login)),
    h('div.meta', null, avatar(login), h('div', null,
      h('div.t.clip', { title: c.title }, c.title || nameOf(login)),
      h('div.s.clip', null, nameOf(login)), c.game && h('div.s.clip', null, c.game))));
}
function channelRow(login, key) {
  const c = info[login] || {};
  return h('button', { 'data-key': key + login, class: 'chan' + (c.live ? '' : ' off') + (current === login ? ' on' : ''), title: nameOf(login), onclick: () => go('watch', login) },
    avatar(login), h('div.txt', null, h('div.n.clip', null, nameOf(login)), h('div.g.clip', null, c.live ? c.game || 'Live' : 'Offline')),
    favSpot(login), c.live && h('span.v', null, viewers(c.viewers)));
}

/* ---------- navigation ---------- */
let route = { page: S.startPage === 'channels' ? 'channels' : 'home' }, trail = [route], at = 0;
function go(page, arg) {
  if (page === route.page && arg === route.arg) return;
  trail = trail.slice(0, at + 1); trail.push({ page, arg }); at++;
  show(trail[at]);
}
function step(n) { if (trail[at + n]) { at += n; show(trail[at]); } }
function show(r) {
  const before = route; route = r;
  body.classList.toggle('on-drops', r.page === 'drops');
  if (before.page === 'drops' && r.page !== 'drops') { dropsAt = ''; send('drops-close'); giveBack(); }
  body.classList.toggle('watch', r.page === 'watch');
  if (r.page === 'watch') watch(r.arg);
  else {
    setFloat(false);
    if (before.page === 'watch') { setTheatre(false); setFull(false); if (!S.miniPlayer) stop(); }
    drawPage();
  }
  $('#back').disabled = at === 0; $('#fwd').disabled = at === trail.length - 1;
  closePops(); drawSidebar(); layout(); syncKeys();
}

function drawPage(keep) {
  const view = $('#view'), top = view.scrollTop, key = view.contains(document.activeElement) && document.activeElement.dataset.key;
  view.replaceChildren(({ home, channels: channelsPage, browse, drops, settings })[route.page]());
  view.scrollTop = keep ? top : 0;
  if (key) view.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

/* ---------- pages ---------- */
let slideAt = null;
function carousel(list) {
  if (!list.includes(slideAt)) slideAt = list[0];
  const n = list.length;
  const stage = h('div.stage');
  const place = () => {
    const i = list.indexOf(slideAt);
    slides.forEach((s, j) => {
      let d = ((j - i) % n + n) % n; if (d > n / 2) d -= n;
      s.className = 'slide ' + (Math.abs(d) <= 2 ? 'at' + d : 'away');
      s.tabIndex = d === 0 ? 0 : -1;
    });
  };
  const move = d => { slideAt = list[(list.indexOf(slideAt) + d + n) % n]; place(); drawAmbient(); };
  const slides = list.map(login => {
    const c = info[login];
    return h('button.slide', { 'data-key': 'slide-' + login, 'aria-label': `Watch ${nameOf(login)}`, onclick: () => { if (slideAt === login) go('watch', login); else { slideAt = login; place(); drawAmbient(); } } },
      h('img.pic', { src: thumb(login, 880, 495), alt: '' }), h('span.tag', null, 'Live'),
      h('div.about', null,
        h('div.who', null, avatar(login), h('div', { style: 'min-width:0' }, h('b.clip', null, nameOf(login)), h('div.s.clip', null, c.game || ''))),
        h('div.title', null, c.title || ''),
        c.viewers != null && h('div.s', null, `${c.viewers.toLocaleString()} watching`),
        h('span.btn.main.cta', null, icon('play'), 'Watch')));
  });
  stage.append(...slides);
  if (n > 1) stage.append(
    h('button.arrow.l', { 'data-key': 'arr-l', 'aria-label': 'Previous stream', onclick: () => move(-1) }, icon('left')),
    h('button.arrow.r', { 'data-key': 'arr-r', 'aria-label': 'Next stream', onclick: () => move(1) }, icon('right')));
  place();
  return stage;
}
function categories(list) {
  const map = new Map();
  for (const l of list) if (info[l].game) map.set(info[l].game, [...(map.get(info[l].game) || []), l]);
  return [...map].map(([game, who]) => ({ game, who, total: who.reduce((t, l) => t + (info[l].viewers || 0), 0) })).sort((a, b) => b.total - a.total);
}
const catGrid = list => h('div.cats', null, categories(list).map(c =>
  h('button.cat', { 'data-key': 'cat-' + c.game, onclick: () => go('browse', c.game) },
    h('img', { src: boxart(c.game), alt: '' }), h('div.t.clip', null, c.game), h('div.s', null, c.who.length === 1 ? '1 channel live' : `${c.who.length} channels live`))));
const block = (title, content) => h('section.block', null, h('h2', null, title), content);

const cantReach = () => h('div.empty', null, h('h2', null, 'Can\'t reach Twitch'), h('p', null, 'Check your internet connection, then try again.'),
  h('button.btn.main', { onclick: () => { refresh(); drawPage(true); } }, icon('refresh'), 'Try again'));
const line = w => h('span.sk.line', { style: 'width:' + w + '%' });
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
function skeleton(title) {
  const cards = n => h('div.grid', null, times(n, i => h('div.card', null, h('div.shot.sk'), h('div.meta', null, h('span.avatar.sk'), h('div', null, line(88 - i % 3 * 12), line(46 + i % 2 * 10))))));
  return h('div.page.skel', { role: 'status', 'aria-label': 'Loading your channels' }, h('h1', null, title),
    route.page === 'browse' ? h('div.cats', null, times(12, i => h('div.cat', null, h('div.sk.art'), line(80 - i % 3 * 10)))) :
    route.page === 'channels' ? cards(8) :
    h('div.stage', null, [-2, 2, -1, 1, 0].map(d => h('div.slide.at' + d, null, h('div.pic.sk'), h('div.about', null, h('div.who', null, h('span.avatar.sk'), h('div', { style: 'flex:1' }, line(90), line(60))), h('div', null, line(100), line(94), line(70)))))),
    route.page === 'home' && h('section.block', null, h('h2', null, 'Live channels'), cards(8)));
}
function emptyNote() {
  if (auth && !followsAt) return cantReach();
  if (!everyone().length) return h('div.empty', null, h('h2', null, 'Add your first channel'), h('p', null, 'Type a streamer\'s name in the search bar, then save them with the heart.'),
    h('button.btn.main', { onclick: () => q.focus() }, icon('search'), 'Find a channel'));
  const known = everyone().map(l => info[l]);
  if (known.some(c => !c || (c.live == null && !c.failed))) return h('div.empty', null, h('h2', null, 'Checking who\'s live'));
  if (known.every(c => c.failed)) return cantReach();
  return h('div.empty', null, h('h2', null, 'No one is live right now'), h('p', null, 'Your channels show up here as soon as they start streaming.'));
}
function home() {
  const live = liveList(), hour = new Date().getHours();
  const hello = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  if (loading()) return skeleton(hello);
  const page = h('div.page', null, h('h1', null, hello));
  if (!live.length) { page.append(emptyNote()); return page; }
  page.append(carousel(live.slice(0, 7)), block('Live channels', h('div.grid', null, live.map(card))));
  if (categories(live).length) page.append(block('Categories your channels are in', catGrid(live)));
  return page;
}
function channelsPage() {
  if (loading()) return skeleton('Your channels');
  const live = liveList(), off = offlineList();
  const page = h('div.page', null, h('h1', null, 'Your channels'));
  if (!everyone().length) { page.append(emptyNote()); return page; }
  if (live.length) page.append(h('div.grid', null, live.map(card)));
  if (off.length) page.append(block('Offline', h('div.offline-row', null, off.map(l => channelRow(l, 'off-')))));
  return page;
}
function browse() {
  if (loading()) return skeleton(route.arg || 'Browse');
  const live = liveList(), game = route.arg;
  if (game) {
    const list = live.filter(l => info[l].game === game);
    return h('div.page', null, h('h1', null, game),
      list.length ? h('div.grid', null, list.map(card)) : h('div.empty', null, h('h2', null, 'None of your channels are in this category now')),
      h('button.btn', { style: 'margin-top:28px', onclick: () => send('open', { url: 'https://www.twitch.tv/search?term=' + encodeURIComponent(game) }) }, icon('out'), 'See more on twitch.tv'));
  }
  return h('div.page', null, h('h1', null, 'Browse'), categories(live).length ? catGrid(live) : emptyNote());
}

/* ---------- drops ---------- */
let dropsTab = 'inventory', dropsAt = '';
function drops() {
  const tabs = [['inventory', 'My progress'], ['campaigns', 'Available drops']];
  return h('div.page', null,
    h('div.drops-head', null, h('h1', null, 'Drops'), h('div.seg', { role: 'group', 'aria-label': 'Drops' }, tabs.map(([t, text]) =>
      h('button', { 'data-key': 'drops-' + t, 'aria-pressed': String(dropsTab === t), onclick: () => { if (dropsTab === t) return; dropsTab = t; drawPage(true); layout(); } }, text)))),
    h('div.panel.drops-frame', null, h('div', { id: 'drops-box' }, dropsWait())));
}
const dropsWait = () => h('div.grid.skel', { role: 'status', 'aria-label': 'Loading your drops' }, times(6, i => h('div.card', null, h('div.shot.sk'), h('div.meta', null, h('div', null, line(80 - i % 3 * 12), line(100))))));
// Twitch's page is a separate view above ours, so it has to stay clear of the search list and the mini player.
function placeDrops() {
  const box = $('#drops-box'); if (!box) return;
  const frame = box.parentNode, view = $('#view').getBoundingClientRect(), head = $('.drops-head').getBoundingClientRect();
  const mini = current && $('#player').getBoundingClientRect(), wide = $('.drops-head').offsetWidth;
  const down = suggest.hidden ? 0 : Math.max(0, suggest.getBoundingClientRect().bottom + 8 - head.bottom - 16);
  // Beside or above the mini player, whichever leaves more room
  const room = view.bottom - 118 - head.bottom - 16 - down, beside = mini && (wide - mini.width - 16) * room > wide * (mini.top - 12 - head.bottom - 16 - down);
  frame.style.marginTop = down + 'px'; frame.style.width = beside ? wide - mini.width - 16 + 'px' : '';
  const bottom = mini && !beside ? mini.top - 12 : current ? view.bottom - 94 - 24 : view.bottom - 20;
  box.style.height = Math.max(80, bottom - head.bottom - 16 - down - 28) + 'px';
  const b = box.getBoundingClientRect(), at = JSON.stringify([dropsTab, b.left, b.top, b.width, b.height]);
  if (at !== dropsAt) { dropsAt = at; send('drops', { page: dropsTab, light: S.design === 'daylight', x: b.left, y: b.top, w: b.width, h: b.height }); }
}
window.onDrops = (what, name) => {
  if (what === 'watch' && NAME.test(name)) go('watch', id(name));
  else if (what === 'ready') $('#drops-box')?.replaceChildren();   // covered now, so stop its animation
  else if (what === 'failed') $('#drops-box')?.replaceChildren(h('div.empty', null, h('h2', null, 'Couldn\'t open your drops here'), h('p', null, 'You can still see them on Twitch.'),
    h('button.btn.main', { onclick: () => send('open', { url: 'https://www.twitch.tv/drops/' + dropsTab }) }, icon('out'), 'Open in my browser')));
};

/* ---------- settings ---------- */
let tab = 'Playback';
const row = (label, desc, control) => h('div.row', null, h('div.l', null, h('b', null, label), desc && h('p', null, desc)), control);
function change(key, value) { S[key] = value; save(); apply(key); }
const press = btn => { for (const b of btn.parentNode.children) b.setAttribute('aria-pressed', b === btn); };
const toggle = (key, label, desc) => row(label, desc, h('button.sw', { role: 'switch', 'aria-checked': String(S[key]), 'aria-label': label,
  onclick: e => { change(key, !S[key]); e.currentTarget.setAttribute('aria-checked', S[key]); } }));
const choice = (key, label, desc, options) => row(label, desc, h('div.seg', { role: 'group', 'aria-label': label }, options.map(([v, text]) =>
  h('button', { 'aria-pressed': String(S[key] === v), onclick: e => { change(key, v); press(e.currentTarget); } }, text))));
const fillRange = i => i.style.setProperty('--p', (i.value - i.min) / (i.max - i.min) * 100 + '%');
const range = (key, label, desc, min, max, unit = '') => {
  const out = h('output', null, S[key] + unit);
  const input = h('input', { type: 'range', min, max, value: S[key], 'aria-label': label, oninput: () => { fillRange(input); out.textContent = input.value + unit; change(key, +input.value); } });
  fillRange(input);
  return row(label, desc, h('div.slide-in', null, input, out));
};
const ACCENTS = { Violet: '#a970ff', Blue: '#6aa8ff', Mint: '#4fe0b0', Rose: '#ff7eb0', Amber: '#ffb84d' };

const DESIGNS = {
  glass: ['Liquid Glass', 'Clear panels that bend the stream behind them'],
  classic: ['Classic', 'Flat and docked, close to the website'],
  midnight: ['Midnight', 'True black for OLED screens and dark rooms'],
  daylight: ['Daylight', 'Bright frosted glass'],
  arcade: ['Arcade', 'Chunky outlines and buttons that press'],
};
const glassy = () => S.design === 'glass' || S.design === 'daylight';
const designPicker = () => h('div.designs', { role: 'group', 'aria-label': 'Design' }, Object.entries(DESIGNS).map(([key, [name, about]]) =>
  h('button.design', { 'data-key': 'design-' + key, 'aria-pressed': String(S.design === key), onclick: () => { change('design', key); drawPage(true); } },
    h('div.mock', { 'data-design': key, 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('b', null, name), h('small', null, about))));

const TABS = {
  Account: accountRows,
  Playback: () => [
    choice('quality', 'Preferred quality', 'Used when a stream starts, if the streamer offers it.', [['auto', 'Auto'], ['source', 'Source'], ['720', '720p'], ['480', '480p'], ['160', '160p']]),
    toggle('startMuted', 'Start streams muted'),
    toggle('perVolume', 'Volume per streamer', 'Remembers how loud you like each channel.'),
    choice('adSound', 'Sound during ads', 'Goes back to normal when the stream returns, or when you change the volume yourself.', [['same', 'Normal'], ['quiet', 'Quieter'], ['mute', 'Muted']]),
    toggle('adOver', 'Tell me when an ad is over', 'If you switch to another window during an ad, a notification brings you back.'),
    ...(APP.mac ? [] : [choice('duck', 'When someone talks in Discord', 'Turns the stream down until they stop. Discord\'s other sounds count too.', [['off', 'Off'], ['some', 'Quieter'], ['more', 'Much quieter']])]),
    toggle('miniPlayer', 'Mini player', 'Keep watching in a corner while you look around. When off, leaving a stream stops it.'),
    toggle('pauseMinimized', 'Pause when minimized'),
    choice('raids', 'When your streamer raids someone', auth ? 'Raids send everyone watching to another stream.' : 'Raids send everyone watching to another stream. This needs your Twitch sign-in.', [['ask', 'Ask me'], ['go', 'Go along'], ['off', 'Nothing']]),
  ],
  Chat: () => [
    toggle('chatOpens', 'Open chat with streams', 'Also opens it again after full screen. A closed chat is disconnected, which saves memory.'),
    range('chatSize', 'Text size', '', 12, 22, 'px'),
    toggle('chatTimes', 'Timestamps'),
    toggle('chatBadges', 'Badges', 'Marks the streamer, moderators, VIPs and subscribers.'),
    toggle('chatAnimated', 'Animated emotes'),
    toggle('emotes', '7TV, BTTV and FFZ emotes', 'Loaded from those three services. They can see which channel the emotes are for, but not your Twitch account.'),
    toggle('chatEvents', 'Subs and raids', 'Show announcements between messages.'),
  ],
  Notifications: () => {
    const list = [...liveList(), ...offlineList()], all = quiet => { change('quiet', quiet ? list : []); drawPage(true); };
    return [
      row('Tell me when someone goes live', `Checks every ${S.refresh === 1 ? 'minute' : S.refresh + ' minutes'}. Click a notification to watch.`, h('button.sw', { role: 'switch', 'data-key': 'notify', 'aria-checked': String(S.notify), 'aria-label': 'Tell me when someone goes live', onclick: () => { change('notify', !S.notify); drawPage(true); } })),
      row('Try it', APP.mac ? 'The first time, macOS asks whether Rustream may do this.' : 'If nothing appears, Windows may be holding notifications back for a game or Do Not Disturb.', h('button.btn', { onclick: () => list.length ? tellLive(list[0]) : send('notify', { title: 'Rustream', text: 'Notifications work', go: '' }) }, 'Show an example')),
      toggle('dropsAlert', 'Tell me when a drop is ready', 'While you watch, Rustream looks at your progress on Twitch every 10 minutes. That takes some memory for a moment. You need to be signed in on the Drops page, and you claim the drop yourself.'),
      ...(S.notify && list.length ? [
        row('Channels', 'New ones start switched on.', h('div.acts', null, h('button.btn', { onclick: () => all(false) }, 'All on'), h('button.btn', { onclick: () => all(true) }, 'All off'))),
        ...list.map(l => h('div.row', { style: 'min-height:56px;padding:9px 0' }, avatar(l), h('div.l', null, h('b', null, nameOf(l))),
          h('button.sw', { role: 'switch', 'data-key': 'bell-' + l, 'aria-checked': String(!S.quiet.includes(l)), 'aria-label': 'Notify me about ' + nameOf(l), onclick: e => { setQuiet(l, !S.quiet.includes(l)); e.currentTarget.setAttribute('aria-checked', !S.quiet.includes(l)); } }))),
      ] : []),
    ];
  },
  Shortcuts: () => [
    row('Shortcuts in other apps and games', 'Work while a stream is open, whatever is in front.', h('button.sw', { role: 'switch', 'data-key': 'keysOn', 'aria-checked': String(S.keysOn), 'aria-label': 'Shortcuts in other apps and games', onclick: () => { change('keysOn', !S.keysOn); drawPage(true); } })),
    ...(S.keysOn ? [...KEYS.map(([name, label], i) => row(label, taken.has(i) ? 'Another app already uses this one. Choose a different one.' : '', h('div.acts', null,
      h('button', { class: 'btn key' + (recording === name ? ' on' : ''), 'data-key': 'key-' + name, 'aria-label': label + ': ' + (recording === name ? 'press the keys you want' : keyText(keyOf(name))), onclick: () => record(recording === name ? null : name) }, recording === name ? 'Press the keys…' : keyText(keyOf(name))),
      h('button.icon-btn', { title: 'Remove', 'aria-label': 'Remove the shortcut for ' + label, disabled: !keyOf(name), onclick: () => setKey(name, 0) }, icon('x'))))),
      row('Start over', 'Brings back the shortcuts Rustream came with.', h('button.btn', { onclick: () => { recording = null; change('keys', null); drawPage(true); } }, 'Reset'))] : []),
  ],
  Appearance: () => [
    designPicker(),
    row('Accent color', '', h('div.sws', null, Object.entries(ACCENTS).map(([name, c]) => h('button', { 'aria-label': name, title: name, 'aria-pressed': String(S.accent === c), style: `background:${c}`,
      onclick: e => { change('accent', c); press(e.currentTarget); } })))),
    ...(glassy() ? [
    toggle('glass', 'Transparent panels', 'Turn off for solid panels and lighter graphics use.'),
    ...(APP.mac ? [] : [range('refraction', 'Edge refraction', 'How strongly panel edges bend what is behind them.', 0, 100, '%')]),
    range('blur', 'Frost', 'How much panels blur what is behind them.', 2, 40, 'px'),
    range('tint', 'Panel opacity', '', 15, 85, '%'),
    toggle('ambient', 'Ambient background', 'Color the window from the stream you are on.'),
    ] : []),
    toggle('calm', 'Reduce motion'),
  ],
  Channels: () => {
    const input = h('input', { placeholder: 'Streamer\'s name or twitch.tv link', 'aria-label': 'Channel to add', spellcheck: 'false' });
    return [
      h('form.addbar', { onsubmit: e => { e.preventDefault(); const n = parseName(input.value); if (!n) return toast('That isn\'t a valid channel name'); if (isSaved(id(n))) return toast(`${n} is already saved`); addChannel(n); drawPage(true); $('.addbar input').focus(); } },
        input, h('button.btn.main', null, 'Add channel')),
      ...channels.map(c => h('div.row', { style: 'min-height:56px;padding:9px 0' }, avatar(id(c)), h('div.l', null, h('b', null, c)),
        favButton(id(c)), h('button.icon-btn', { 'aria-label': `Remove ${c}`, title: `Remove ${c}`, onclick: () => { removeChannel(id(c)); drawPage(true); } }, icon('trash')))),
    ];
  },
  App: () => [
    choice('startPage', 'Open on', '', [['home', 'Home'], ['channels', 'Your channels']]),
    toggle('background', 'Keep running when closed', APP.mac ? 'Closing the window stops the stream, but you still hear when someone goes live. Click Rustream in the Dock to open it again.' : 'Closing the window stops the stream, but you still hear when someone goes live. Click Rustream\'s icon by the clock to open it again.'),
    row(APP.mac ? 'Open at login' : 'Start with Windows', 'Starts in the background, without a window.', h('button.sw', { role: 'switch', 'aria-checked': String(!!APP.autostart), 'aria-label': APP.mac ? 'Open at login' : 'Start with Windows',
      onclick: e => { APP.autostart = !APP.autostart; send('autostart', { on: APP.autostart }); e.currentTarget.setAttribute('aria-checked', APP.autostart); if (APP.autostart && !S.background) { change('background', true); drawPage(true); } } })),
    toggle('onTop', 'Always on top', 'Keep Rustream above other windows.'),
    toggle('meter', 'Memory and CPU meter', 'Shows in the title bar what Rustream and its web engine use together.'),
    choice('refresh', 'Check who\'s live every', '', [[1, '1 min'], [2, '2 min'], [5, '5 min'], [10, '10 min']]),
    toggle('details', 'Stream details', 'Gets titles, categories, viewer counts and pictures from decapi.me, a third-party service. It is sent channel names only. Not used while you are signed in.'),
    row('App data', APP.mac ? 'Settings are stored here. Your Twitch sign-in is in your Mac\'s keychain.' : 'Settings and your Twitch sign-in are stored beside the app.', h('button.btn', { onclick: () => send('data') }, 'Open folder')),
    row('Reset settings', 'Your saved channels and favorites are kept.', h('button.btn', { onclick: () => { Object.assign(S, DEFAULTS, { favs: S.favs }); save(); apply(); drawPage(true); toast('Settings reset'); } }, 'Reset')),
    row('Quit Rustream', 'Also stops it in the background.', h('button.btn', { onclick: () => send('quit') }, 'Quit')),
  ],
  About: () => [
    aboutBox(),
    ...(APP.updates ? [toggle('autoUpdate', 'Check when Rustream opens', 'Asks GitHub for the newest version. Nothing is installed until you click Update.')] : []),
    h('section.news', null, h('h3', null, 'What\'s new'), NEWS.map(([version, ...lines]) => h('div', null, h('b', null, version), h('ul', null, lines.map(l => h('li', null, l)))))),
  ],
};
// Newest first. release.ps1 refuses a version that isn't in here.
const NEWS = [
  ['0.6.0', 'Floating player: a small window that stays on top of your other apps', '7TV, BTTV and FFZ emotes in chat', 'Go along when your streamer raids someone', 'Favorites stay at the top of your channels'],
  ['0.5.6', 'Changes so Windows Defender has less reason to mistake Rustream for a virus'],
  ['0.5.5', 'A button inside the player that opens the chat in full screen'],
  ['0.5.4', 'No more bar beside the video in full screen. Press C there to open the chat'],
  ['0.5.3', 'Chat starts open, and opens again after full screen', 'A button beside the video that opens the chat'],
  ['0.5.2', 'A button to close the chat, like on Twitch'],
  ['0.5.1', 'What\'s new, here in About'],
  ['0.5.0', 'Shortcuts that work in other apps and games', 'Volume per streamer', 'Quieter ads, and a notification when an ad is over', 'Turn the stream down while someone talks in Discord (Windows)', 'Drops alerts'],
  ['0.4.0', 'Notifications when someone goes live', 'Send chat messages', 'Keeps running when closed', 'Uses less memory', 'Fixes for streams that stayed paused and for the full screen button'],
  ['0.3.0', 'Rustream for Mac'],
  ['0.2.0', 'Drops page', 'Updates from inside the app'],
];

/* ---------- updates ---------- */
let update = { state: 'idle' };
const UPDATE = {
  idle: () => '', checking: () => 'Checking for updates…', latest: () => 'Rustream is up to date',
  available: () => `Version ${update.version} is available`, downloading: () => `Downloading ${update.version}. Rustream will restart`, error: () => update.text,
  opened: () => `Your browser is downloading ${update.version}. Unzip it and drag Rustream into Applications`,
};
const checkUpdate = () => { if (['checking', 'downloading'].includes(update.state)) return; setUpdate({ state: 'checking' }); send('update-check'); };
const installUpdate = () => { if (update.state === 'downloading') return; setUpdate({ state: 'downloading', version: update.version }); send('update-install'); };
function aboutBox() {
  const status = UPDATE[update.state](), working = update.state === 'checking' || update.state === 'downloading';
  return h('div.app-about', null, h('h2', null, 'About Rustream'),
    h('p.state', { role: 'status' }, 'Version ' + APP.version + (status && '  ·  ' + status)),
    APP.updates && (update.version
      ? h('button.btn.main', { 'data-key': 'update', disabled: working, class: working ? 'btn main busy' : 'btn main', onclick: installUpdate }, icon(working ? 'refresh' : 'down'), working ? 'Updating' : 'Update to ' + update.version)
      : h('button.btn', { 'data-key': 'update', disabled: working, class: working ? 'btn busy' : 'btn', onclick: checkUpdate }, icon('refresh'), 'Check for updates')),
    h('p', null, 'Rustream is an unofficial viewer, independent of Twitch Interactive, Inc.'));
}
function setUpdate(next) {
  update = next;
  $('.app-about')?.replaceWith(aboutBox());
  const b = $('#update'), working = update.state === 'downloading';
  b.hidden = !update.version; b.disabled = working; b.title = update.version ? 'Install version ' + update.version + ' and restart' : '';
  b.replaceChildren(icon('down'), h('span', null, working ? 'Updating' : 'Update'));
}
window.onUpdate = msg => {
  const wanted = update.version;                       // a failed download can be tried again
  setUpdate({ state: msg.state, text: msg.text, version: msg.version || (msg.state === 'error' ? wanted : undefined) });
  if (msg.state === 'error' && wanted && !$('.app-about')) toast(msg.text);
  if (msg.state === 'opened' && !$('.app-about')) toast('Your browser is downloading the update. Unzip it and drag Rustream into Applications');
};
/* ---------- shortcuts that also work in games ---------- */
const KEYS = [['play', 'Play or pause'], ['mute', 'Mute or unmute'], ['down', 'Volume down'], ['up', 'Volume up'], ['next', 'Next live channel'], ['float', 'Floating player on or off']];
// The Mac wants the place of a key on the keyboard, Windows the key itself.
const MAC_KEYS = Object.fromEntries(`KeyA0 KeyS1 KeyD2 KeyF3 KeyH4 KeyG5 KeyZ6 KeyX7 KeyC8 KeyV9 KeyB11 KeyQ12 KeyW13 KeyE14 KeyR15 KeyY16 KeyT17 Digit1:18 Digit2:19 Digit3:20 Digit4:21 Digit6:22 Digit5:23 Equal24 Digit9:25 Digit7:26 Minus27 Digit8:28 Digit0:29 BracketRight30 KeyO31 KeyU32 BracketLeft33 KeyI34 KeyP35 KeyL37 KeyJ38 Quote39 KeyK40 Semicolon41 Backslash42 Comma43 Slash44 KeyN45 KeyM46 Period47 Space49 Backquote50 NumpadDecimal65 NumpadMultiply67 NumpadAdd69 NumpadDivide75 NumpadEnter76 NumpadSubtract78 Numpad0:82 Numpad1:83 Numpad2:84 Numpad3:85 Numpad4:86 Numpad5:87 Numpad6:88 Numpad7:89 Numpad8:91 Numpad9:92 F5:96 F6:97 F7:98 F3:99 F8:100 F9:101 F11:103 F13:105 F16:106 F14:107 F10:109 F12:111 F15:113 Home115 PageUp116 F4:118 End119 F2:120 PageDown121 F1:122 ArrowLeft123 ArrowRight124 ArrowDown125 ArrowUp126`.split(' ').map(x => x.includes(':') ? x.split(':') : x.match(/(\D+)(\d+)/).slice(1)).map(([k, v]) => [k, +v]));
const FIRST_KEYS = APP.mac
  ? { play: { mods: 'ca', key: 35, name: 'P' }, mute: { mods: 'ca', key: 46, name: 'M' }, down: { mods: 'ca', key: 125, name: '↓' }, up: { mods: 'ca', key: 126, name: '↑' }, next: { mods: 'ca', key: 124, name: '→' }, float: { mods: 'ca', key: 3, name: 'F' } }
  : { play: { mods: 'cs', key: 118, name: 'F7' }, mute: { mods: 'cs', key: 119, name: 'F8' }, down: { mods: 'cs', key: 120, name: 'F9' }, up: { mods: 'cs', key: 121, name: 'F10' }, next: { mods: 'cs', key: 122, name: 'F11' }, float: { mods: 'cs', key: 117, name: 'F6' } };
let recording = null, taken = new Set(), keysAt = '';
const keyOf = name => { const k = S.keys?.[name]; return k === 0 ? null : k?.name && Number.isInteger(k.key) ? k : FIRST_KEYS[name]; };
const keyText = k => k ? [...[['c', APP.mac ? '⌃' : 'Ctrl'], ['a', APP.mac ? '⌥' : 'Alt'], ['s', APP.mac ? '⇧' : 'Shift'], ['m', APP.mac ? '⌘' : 'Win']].filter(([m]) => k.mods.includes(m)).map(([, t]) => t), k.name].join(APP.mac ? ' ' : ' + ') : 'Not set';
// Only taken from other apps while they can do something, or while you are choosing them.
function syncKeys() {
  if (route.page !== 'settings' || tab !== 'Shortcuts') recording = null;
  const wanted = S.keysOn && !recording && (current || (route.page === 'settings' && tab === 'Shortcuts' && !hidden));
  const list = wanted ? KEYS.map(([name]) => { const k = keyOf(name); return k ? { mods: k.mods, key: k.key } : { mods: '', key: 0 }; }) : [], at = JSON.stringify(list);
  if (at !== keysAt) { keysAt = at; send('keys', { list }); }
}
window.onKeysTaken = list => {
  const now = new Set(list.filter(i => KEYS[i] && keyOf(KEYS[i][0]))); if (String([...now]) === String([...taken])) return;
  taken = now; if (route.page === 'settings' && tab === 'Shortcuts') drawPage(true);
};
window.onKey = i => {
  if (!current) return;
  ({ play: playPause, mute: () => setMuted(!silent()), down: () => louder(-5), up: () => louder(5), next: () => hop(1), float: () => setFloat(!floating()) })[KEYS[i]?.[0]]?.();
};
function setKey(name, key) {
  const same = key && KEYS.map(([n]) => n).find(n => n !== name && keyOf(n)?.key === key.key && keyOf(n).mods === key.mods);
  recording = null; change('keys', { ...S.keys, [name]: key, ...(same ? { [same]: 0 } : {}) }); drawPage(true);
  if (same) toast(`${KEYS.find(([n]) => n === same)[1]} no longer has a shortcut`);
}
function record(name) { recording = name; syncKeys(); drawPage(true); }
addEventListener('keydown', e => {
  if (!recording) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.key === 'Escape') return record(null);
  if (e.repeat || ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock', 'Dead', 'Unidentified', 'Process'].includes(e.key) && !/^(Key|Digit)/.test(e.code)) return;
  const mods = (e.ctrlKey ? 'c' : '') + (e.altKey ? 'a' : '') + (e.shiftKey ? 's' : '') + (e.metaKey ? 'm' : ''), alone = /^(F\d+|Numpad.+|Pause|ScrollLock|Insert)$/.test(e.code);
  if (!alone && !/[cam]/.test(mods)) return toast(`Hold ${APP.mac ? '⌃, ⌥ or ⌘' : 'Ctrl or Alt'} as well, so you can still type`);
  if (e.code === 'F12' && !mods && !APP.mac) return toast('Windows keeps F12 for itself. Hold another key as well.');
  const key = APP.mac ? MAC_KEYS[e.code] : e.keyCode; if (key == null || (!APP.mac && (key < 8 || key > 254 || key === 229))) return toast('That key can\'t be used');
  const named = { Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[e.code] || (/^(F\d+|Home|End|PageUp|PageDown|Insert|Delete|Pause|Tab|Enter|Backspace)$/.test(e.code) ? e.code : e.code.startsWith('Numpad') ? 'Num ' + ({ Add: '+', Subtract: '-', Multiply: '*', Divide: '/', Decimal: '.' }[e.code.slice(6)] || e.code.slice(6))
    : !APP.mac && key >= 48 && key <= 90 ? String.fromCharCode(key) : /^(Key|Digit)/.test(e.code) ? e.code.at(-1) : e.key.length === 1 ? e.key.toUpperCase() : e.code);
  setKey(recording, { mods, key, name: named });
}, true);
addEventListener('mousedown', e => { if (recording && !e.target.closest('.key')) record(null); });

function settings() {
  return h('div.page', null, h('h1', null, 'Settings'), h('div.set', null,
    h('div.set-nav', null, Object.keys(TABS).map(t => h('button', { 'data-key': 'tab-' + t, class: t === tab ? 'on' : '', 'aria-current': t === tab ? 'true' : null, onclick: () => { tab = t; drawPage(); syncKeys(); } }, t))),
    h('div.panel', null, TABS[tab]())));
}

function apply(key) {
  const st = root.style;
  st.setProperty('--accent', S.accent); st.setProperty('--blur', S.blur + 'px'); st.setProperty('--tint', S.tint / 100); st.setProperty('--chat-size', S.chatSize + 'px');
  const c = body.classList;
  if (!DESIGNS[S.design]) S.design = 'glass';
  root.dataset.design = S.design;
  c.toggle('flat', !glassy()); c.toggle('solid', glassy() && !S.glass); c.toggle('no-ambient', !S.ambient); c.toggle('calm', S.calm);
  if (!key || ['glass', 'refraction', 'blur', 'design'].includes(key)) lenses.forEach(fitLens);
  if (!key || key === 'onTop') send('top', { on: S.onTop });
  if (!key || key === 'background') { send('stay', { on: S.background }); $('.d-close').title = S.background ? 'Close, and keep running in the background' : ''; }
  if (key === 'notify') drawInfo();
  if (!key || key === 'refresh') scheduleRefresh();
  if (!key || key === 'meter') { $('#usage').hidden = true; measure(); }
  if (key === 'quality') applyQuality();
  if (['keys', 'keysOn'].includes(key) || !key) syncKeys();
  if (key === 'duck' || !key) listen();
  if (key === 'dropsAlert') lookForDrops();
  if (key === 'raids') raidSync();
  if (key === 'emotes') loadEmotes();
  if (key === 'perVolume' && S.perVolume && current) keepVolume();
  if (key === 'adSound') { lifted = false; sound(); drawTools(); }
  if (key === 'details' && S.details) refresh();
  if (!key || key === 'chatOpens') setChat(S.chatOpens);
  if (key === 'design') { chatSync(); drawTools(); layout(); }
  if (key === 'ambient') drawAmbient();
}

/* ---------- channels ---------- */
const NAME_IN_LINK = /(?:^|\.|\/\/)twitch\.tv\/(?:popout\/)?([a-z0-9_]{2,25})/i;
function parseName(text) {
  const t = text.trim().replace(/^@/, ''), m = t.match(NAME_IN_LINK);
  return m ? m[1] : NAME.test(t) ? t : null;
}
function addChannel(name) {
  channels.push(name); save(); loadChannel(id(name)); drawSidebar(); drawInfo(); drawNow(); toast(`Saved ${name}`);
}
function removeChannel(login) {
  const name = nameOf(login);
  (info[login] ||= {}).name = name;
  channels = channels.filter(c => id(c) !== login); if (!follows.has(login)) S.favs = S.favs.filter(l => l !== login);
  save(); drawSidebar(); drawInfo(); drawNow(); toast(`Removed ${name}`);
}
const toggleSaved = login => follows.has(login) ? toast(`You follow ${nameOf(login)} on Twitch, so they stay in your list`) : isSaved(login) ? removeChannel(login) : addChannel(nameOf(login));

/* ---------- sidebar ---------- */
const NAV = [['home', 'home', 'Home'], ['channels', 'heart', 'Your channels'], ['browse', 'browse', 'Browse'], ['drops', 'gift', 'Drops']];
function drawSidebar() {
  $('#nav').replaceChildren(...NAV.map(([p, i, label]) => h('button', { class: 'nav-item' + (route.page === p ? ' on' : ''), title: label, 'aria-current': route.page === p ? 'page' : null, onclick: () => go(p) }, icon(i), h('span', null, label))));
  const s = $('#nav-settings');
  s.className = 'nav-item' + (route.page === 'settings' ? ' on' : ''); s.title = 'Settings'; s.replaceChildren(icon('gear'), h('span', null, 'Settings'));
  const list = $('#side-list'), top = list.scrollTop;
  if (loading()) { if (!list.querySelector('.skel')) list.replaceChildren(...times(8, i => h('div.chan.off.skel', null, h('span.avatar.sk'), h('div.txt', null, line(70 - i % 3 * 12), line(48 + i % 2 * 14))))); return; }
  list.replaceChildren(...favsFirst([...liveList(), ...offlineList().slice(0, 60)]).map(l => channelRow(l, 'side-')));
  list.scrollTop = top;
}

/* ---------- search ---------- */
const q = $('#q'), suggest = $('#suggest');
let pick = 0;
function drawSuggest() {
  const text = q.value.trim(), name = parseName(text);
  const hits = everyone().map(nameOf).filter(c => id(c).includes(id(name || text))).slice(0, 6);
  if (!text || (!hits.length && !name)) { hideSuggest(); return; }
  const rows = hits.map(c => [id(c), c, info[id(c)]?.live ? info[id(c)].game || 'Live' : 'Offline']);
  if (name && !hits.some(c => id(c) === id(name))) rows.push([id(name), name, 'Open channel']);
  pick = clamp(pick, 0, rows.length - 1);
  suggest.replaceChildren(...rows.map(([login, label, sub], i) => h('button', { class: i === pick ? 'sel' : '', tabindex: -1, onmousedown: e => { e.preventDefault(); openSearch(login, label); } }, h('span.avatar', null, avatars[login] ? h('img', { src: avatars[login].url, alt: '' }) : label[0].toUpperCase()), h('div', null, h('div.t', null, label), h('div.s', null, sub)))));
  suggest.rows = rows;
  const r = $('#search').getBoundingClientRect();
  Object.assign(suggest.style, { left: r.left + 'px', top: r.bottom + 8 + 'px', width: r.width + 'px' });
  suggest.style.maxHeight = ''; suggest.style.overflowY = 'auto'; suggest.hidden = false;
  const mini = body.classList.contains('mini') && $('#player').getBoundingClientRect();
  if (mini && mini.left < r.right + 10) suggest.style.maxHeight = Math.max(120, mini.top - r.bottom - 24) + 'px';
  layout();
}
const hideSuggest = () => { if (!suggest.hidden) { suggest.hidden = true; layout(); } };
function openSearch(login, label) { (info[login] ||= {}).name ||= label; q.value = ''; q.blur(); suggest.hidden = true; go('watch', login); }
q.addEventListener('input', () => { pick = 0; drawSuggest(); });
q.addEventListener('focus', drawSuggest);
q.addEventListener('blur', hideSuggest);
$('#search').addEventListener('mousedown', e => { if (e.target !== q) { e.preventDefault(); q.focus(); } });
q.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pick += e.key === 'ArrowDown' ? 1 : -1; drawSuggest(); }
  if (e.key === 'Escape') q.blur();
});
$('#search').addEventListener('submit', e => {
  e.preventDefault();
  if (!suggest.hidden && suggest.rows?.[pick]) openSearch(...suggest.rows[pick]);
  else if (q.value.trim()) toast('That isn\'t a valid channel name');
});
function closePops() { hideSuggest(); if (qualities) { qualities = false; drawTools(); } }

/* ---------- player ---------- */
let chatOpen = S.chatOpens;    // right now; the setting says how it starts
let current = null, player = null, paused = false, muted = S.startMuted, startedAt = null, ready = false, script;
const loadPlayer = () => script ||= new Promise((ok, no) => {
  const s = h('script', { src: 'https://player.twitch.tv/js/embed/v1.js', onload: ok, onerror: () => { script = null; s.remove(); no(); } });
  document.head.append(s);
});
async function watch(login) {
  if (current === login) return;
  if (!current) showChat(S.chatOpens);   // switching channels keeps the chat as it is
  raid = null; current = login; paused = true; startedAt = null;   // until Twitch reports it is playing
  steady = 0; chosen = null; due = true; clearTimeout(backTimer); send('memory', { low: false }); backTimer = setTimeout(freeUp, 60000);
  body.classList.add('playing'); $('#mini-name').textContent = nameOf(login);
  drawDock(); drawInfo(); layout(); chatSync(); drawAmbient(); raidSync(); drawRaid();
  loadChannel(login).then(() => { if (info[login]?.live) seen.set(login, { live: true, at: Date.now() }); });   // you know already
  if (S.details && !auth) decapi('uptime', login).then(t => {
    if (!t || current !== login) return;
    const sec = [...t.matchAll(/(\d+) (day|hour|minute|second)/g)].reduce((a, [, n, u]) => a + n * { day: 86400, hour: 3600, minute: 60, second: 1 }[u], 0);
    if (sec) { startedAt = Date.now() - sec * 1000; tick(); }
  });
  try { await loadPlayer(); } catch {
    toast('Couldn\'t load the Twitch player. Check your connection.');
    if (current === login) { stop(); if (route.page === 'watch') go('home'); }
    return;
  }
  if (current !== login) return;
  if (S.perVolume && Number.isFinite(S.volumes[login])) S.volume = clamp(S.volumes[login], 0, 100);
  adOff(); sound(); drawTools(); begin(); syncKeys(); listen(); lookForDrops();
  if (player) { player.setChannel(login); return; }
  player = new Twitch.Player('tw', { channel: login, width: '100%', height: '100%', parent: [location.hostname], autoplay: true, muted });
  const p = player, on = (ev, fn) => p.addEventListener(Twitch.Player[ev], () => p === player && fn());
  // The list of qualities isn't known yet. A wrong guess is ignored and put right once the stream is on.
  on('READY', () => { p.setQuality({ auto: 'auto', source: 'chunked', 720: '720p60' }[S.quality] || S.quality + 'p30'); sound(); setTimeout(() => { ready = p === player; }, 1500); });   // give it time to apply before we read it back
  on('PLAYING', () => { paused = false; drawKeys(); });
  on('PLAY', () => { paused = false; steady = 0; due = true; drawKeys(); });   // Twitch forgets the quality after a pause
  on('PAUSE', () => { paused = true; drawKeys(); });
}
function stop() {
  setFloat(false, true); raid = null; settle(); ad = lifted = away = false;
  current = null; player = null; startedAt = null; ready = false;
  $('#tw').replaceChildren();
  body.classList.remove('playing', 'mini');
  chatSync(); raidSync(); drawSidebar(); drawAmbient(); giveBack(); layout(); syncKeys(); listen(); lookForDrops();
}
const playPause = () => { settle(); if (player) { if (paused) player.play(); else player.pause(); } };
// Twitch sometimes loads a stream but leaves it paused. Press play until it has really started,
// unless you paused it yourself or Twitch is asking whether you want to see it.
let starter = 0, looks = 0, going = 0, clear = 0;
function settle() { clearInterval(starter); starter = 0; }
function begin() {
  settle(); looks = going = clear = 0;
  starter = setInterval(() => {
    if (!player || ++looks > 25) return settle();
    tellFrame({ rustream: 'ask' });
  }, 1000);
}
const tellFrame = what => $('#tw iframe')?.contentWindow.postMessage(what, 'https://player.twitch.tv');
// Full screen has no room beside the video, so there the button to open the chat is in the player's own row (frame.js).
const chatButton = () => tellFrame({ rustream: 'chat-button', on: body.classList.contains('full') && !chatOpen });
addEventListener('message', e => {
  if (e.origin !== 'https://player.twitch.tv' || e.source !== $('#tw iframe')?.contentWindow) return;
  const said = e.data?.rustream;
  if (said === 'full') setFull(!body.classList.contains('full'));
  else if (said === 'chat') setChat(true);
  else if (said === 'hello') chatButton();
  else if (said === 'touch') settle();
  else if (said === 'asking') looks = clear = going = 0;
  else if (said === 'clear' && starter) {
    if (player.isPaused()) { going = 0; if (++clear > 1) player.play(); }
    else {
      sound(); looks = 0;   // Twitch mutes a stream that is waiting to start
      if (player.getDuration() === 0) going = 0; else if (++going > 2) settle();   // an ad isn't the stream yet
    }
  }
});
function hop(d) {
  const list = liveList(); if (!list.length) return;
  const i = list.indexOf(current);
  go('watch', list[(i < 0 ? 0 : i + d + list.length) % list.length]);
}
function setMuted(m) { muted = m; lifted = ad; sound(); drawTools(); }

// Ads play as they are, but quieter if you like. Touching the volume during an ad brings the sound back for that ad.
let ad = false, lifted = false, away = false, soundAt = 0, heard = 100;   // heard: the volume Twitch last played at
const adSound = () => ad && !lifted ? S.adSound : 'same', silent = () => muted || adSound() === 'mute', loud = () => S.volume * (adSound() === 'quiet' ? .2 : 1) * voice;
function sound() { if (player) { soundAt = Date.now(); player.setMuted(silent()); player.setVolume(loud() / 100); if (!silent()) heard = loud(); } }
const keepVolume = () => { if (S.perVolume && current) S.volumes = { ...S.volumes, [current]: S.volume }; save(); };
function louder(by) {
  S.volume = clamp(Math.round(S.volume) + by, 0, 100); if (by > 0) muted = false;
  lifted = ad; sound(); keepVolume(); drawTools();
}

// Someone is talking in Discord (voice.rs), so the stream makes room.
let voice = 1, voiceTimer;
function listen() { const on = !APP.mac && !!current && ['some', 'more'].includes(S.duck); send('voice', { on }); if (!on || voice < 1) window.onVoice(false); }
window.onVoice = on => {
  const to = on && current ? { some: .5, more: .2 }[S.duck] || 1 : 1; clearInterval(voiceTimer); if (to === voice) return;
  const step = (to - voice) / (on ? 3 : 8);   // down at once, back up gently
  voiceTimer = setInterval(() => { voice += step; if ((step < 0) === (voice <= to + .001) || Math.abs(voice - to) < .01) { voice = to; clearInterval(voiceTimer); } sound(); }, 60);
};
function adOff() { if (!ad) return; ad = lifted = away = false; sound(); drawTools(); }
setInterval(() => {
  if (!player || player.isPaused()) return;
  if (player.getDuration() === 0) {   // only an ad has no length
    if (!ad && player.getCurrentTime() > 0) { ad = true; sound(); drawTools(); }
  } else if (ad) {
    const left = away, login = current; adOff();
    if (left && S.adOver) setTimeout(() => {   // unless another ad follows, or you are back already
      if (ad || current !== login || paused || document.hasFocus()) return;
      send('notify', { title: nameOf(login) + ' is back', text: 'The ad is over', go: login });
    }, 1500);
  }
}, 500);
// Changing the quality while an ad plays freezes the ad for good, and the stream never starts.
// The player's length is 0 during an ad, so wait until it has been the stream for a moment.
let steady = 0, chosen = null, due = true;
function applyQuality(force) {
  chosen = force || null; due = true;
  if (steady > 1) setQuality(); else if (force) toast('The quality changes when the ad is over');
}
function setQuality() {
  const list = player?.getQualities?.() || [], force = chosen; if (!list.length) return;
  if (player.getDuration() === 0) { steady = 0; return; }
  due = false;
  let want = force;
  if (!want) {
    if (S.quality === 'auto') want = 'auto';
    else if (S.quality === 'source') want = 'chunked';
    else {
      const height = x => parseInt(x.name) || 0;
      const options = list.filter(x => height(x)).sort((a, b) => height(b) - height(a));
      want = (options.find(x => height(x) <= +S.quality) || options.at(-1))?.group;
    }
  }
  if (want && player.getQuality() !== want) player.setQuality(want);
}
// Follow volume changes made on Twitch's own controls.
setInterval(() => {
  if (!ready) return;
  try {
    if (player.getDuration() === 0 || !player.getCurrentTime()) steady = 0; else steady++;
    if (due && steady > 1) setQuality();
    if (document.activeElement?.id === 'vol') return;
    const v = Math.round(player.getVolume() * 100), m = player.getMuted();
    if (player.isPaused() !== paused) { paused = !paused; drawKeys(); }
    if (starter || paused || Date.now() - soundAt < 1000) return;
    // While muted, Twitch keeps the volume it had, which can still be a quieter one.
    const flipped = m !== silent(), moved = !m && Number.isFinite(v) && Math.abs(v - loud()) > 1 && !(flipped && Math.abs(v - heard) <= 1);
    if (moved || flipped) { if (moved) { S.volume = v; voice = 1; clearInterval(voiceTimer); } muted = m; lifted = ad; sound(); keepVolume(); drawTools(); }
  } catch {}
}, 2000);

/* ---------- dock ---------- */
function drawDock() {
  $('#dock').replaceChildren(h('div.now'), h('div.mid', null, h('div.keys'), h('div.since')), h('div.tools'));
  drawNow(); drawKeys(); drawTools(); tick();
}
function drawNow() {
  const el = $('#dock .now'); if (!el || !current) return;
  if (raid) {
    el.replaceChildren(avatar(raid.to), h('div.txt', null, h('b.clip', null, `${nameOf(current)} is raiding ${nameOf(raid.to)}`), h('div.s.clip', null, raid.viewers > 1 ? `With ${raid.viewers.toLocaleString()} viewers` : 'Want to go along?')),
      h('button.btn.main', { onclick: followRaid }, 'Go along'), h('button.icon-btn', { title: 'Stay here', 'aria-label': 'Stay here', onclick: endRaid }, icon('x')));
    return;
  }
  const c = info[current] || {}, kept = isSaved(current) || follows.has(current), label = follows.has(current) ? 'Following on Twitch' : kept ? 'Remove from your channels' : 'Save channel';
  el.replaceChildren(
    c.live ? h('img.shot', { src: thumb(current, 440, 248), alt: '' }) : avatar(current),
    h('div.txt', null, h('b.clip', null, nameOf(current)), h('div.s.clip', { title: c.title }, c.title || (c.live === false ? 'Offline' : ''))),
    h('button', { class: 'icon-btn' + (kept ? ' on' : ''), 'aria-label': label, title: label, onclick: () => toggleSaved(current) }, icon('heart', kept ? 'fill' : '')));
}
/* ---------- raids ---------- */
// Twitch tells signed-in viewers' apps when a streamer sends everyone to another channel.
let raid = null, raidEnd, raidFor = null, raidSock = null, raidRetry, raidTries = 0;   // raid: {to, viewers}
function raidSync() {
  const want = auth && current && S.raids !== 'off' ? current : null; if (want === raidFor) return;
  raidFor = want; raidTries = 0; clearTimeout(raidRetry);
  const old = raidSock; raidSock = null; old?.close();
  if (want) raidListen(want);
}
function raidListen(login) {
  const ws = raidSock = new WebSocket('wss://eventsub.wss.twitch.tv/ws');
  ws.onmessage = async e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (ws !== raidSock) return;
    const type = m.metadata?.message_type;
    if (type === 'session_welcome') {
      try {
        const from = (await helix('users?login=' + login)).data[0].id; if (ws !== raidSock) return;
        await helix('eventsub/subscriptions', { type: 'channel.raid', version: '1', condition: { from_broadcaster_user_id: from }, transport: { method: 'websocket', session_id: m.payload.session.id } });
        raidTries = 0;
      } catch {}   // Twitch closes the connection, and we try again
    } else if (type === 'notification') onRaid(login, m.payload?.event);
    else if (type === 'session_reconnect') ws.close();
  };
  ws.onclose = () => { if (ws === raidSock && raidTries < 9) raidRetry = setTimeout(() => { if (ws === raidSock) raidListen(login); }, Math.min(60000, 2000 * 2 ** raidTries++)); };
}
async function onRaid(from, event) {
  const to = event?.to_broadcaster_user_login; if (from !== current || !NAME.test(to || '') || to === from) return;
  (info[to] ||= {}).name ||= event.to_broadcaster_user_name;
  raid = { to, viewers: +event.viewers || 0 }; clearTimeout(raidEnd); raidEnd = setTimeout(endRaid, 5 * 60000);
  if (S.raids === 'go') { const text = `${nameOf(from)} raided ${nameOf(to)}`; followRaid(); return toast(text); }
  drawRaid(); await loadChannel(to); if (raid?.to !== to) return;
  drawRaid();
  // The button isn't on screen then
  if (floating() || minimized || body.classList.contains('full') || !document.hasFocus()) send('notify', { title: `${nameOf(from)} is raiding ${nameOf(to)}`, text: 'Click to go along', go: to, icon: APP.mac ? undefined : await face(to) });
}
function followRaid() { if (raid) go('watch', raid.to); }
function endRaid() { raid = null; drawRaid(); }
function drawRaid() {
  const b = $('#mini-raid'); b.hidden = !raid || !floating(); b.textContent = raid ? 'Raid: ' + nameOf(raid.to) : ''; b.title = raid ? 'Go along to ' + nameOf(raid.to) : '';
  drawNow();
}
$('#mini-raid').onclick = followRaid;

function drawKeys() {
  if (afterPress(drawKeys)) return;
  const small = $('#mini-play'); setIcon(small, paused ? 'play' : 'pause'); small.title = paused ? 'Play' : 'Pause'; small.setAttribute('aria-label', small.title);
  $('#dock .keys')?.replaceChildren(
    h('button.icon-btn', { title: 'Previous live channel', 'aria-label': 'Previous live channel', onclick: () => hop(-1) }, icon('prev')),
    h('button.big', { title: paused ? 'Play' : 'Pause', 'aria-label': paused ? 'Play' : 'Pause', onclick: playPause }, icon(paused ? 'play' : 'pause')),
    h('button.icon-btn', { title: 'Next live channel', 'aria-label': 'Next live channel', onclick: () => hop(1) }, icon('next')));
}
let qualities = false;       // the dock is showing quality choices
function drawTools() {
  if (afterPress(drawTools)) return;
  const small = $('#mini-mute'); setIcon(small, silent() ? 'mute' : 'vol'); small.title = silent() ? 'Unmute' : 'Mute'; small.setAttribute('aria-label', small.title);
  const el = $('#dock .tools'); if (!el) return;
  const list = qualities && player?.getQualities?.();
  if (list?.length) {
    const now = player.getQuality();
    el.replaceChildren(h('div.quals', { role: 'group', 'aria-label': 'Quality' }, list.map(x => h('button', { 'aria-pressed': String(x.group === now), title: x.name, onclick: () => { applyQuality(x.group); qualities = false; drawTools(); } }, x.group === 'auto' ? 'Auto' : x.name.replace(/ *\(source\)/i, ''))),
      h('button.icon-btn', { title: 'Close quality', 'aria-label': 'Close quality', onclick: () => { qualities = false; drawTools(); } }, icon('x'))));
    return;
  }
  const vol = h('input', { id: 'vol', type: 'range', min: 0, max: 100, value: silent() ? 0 : S.volume, 'aria-label': 'Volume',
    oninput: () => {
      S.volume = +vol.value; fillRange(vol); lifted = ad;
      if (muted && S.volume) muted = false;
      sound(); setIcon(el.firstChild, silent() ? 'mute' : 'vol');
      keepVolume();
    }, onchange: () => vol.blur() });
  fillRange(vol);
  const theatre = body.classList.contains('theatre');
  const b = (name, label, fn, on) => h('button', { class: 'icon-btn' + (on ? ' on' : ''), title: label, 'aria-label': label, onclick: fn }, icon(name));
  el.replaceChildren(b(silent() ? 'mute' : 'vol', silent() ? 'Unmute (M)' : 'Mute (M)', () => setMuted(!silent())), vol,
    b('quality', 'Quality', openQuality), b('chat', chatOpen ? 'Hide chat (C)' : 'Show chat (C)', () => setChat(!chatOpen), chatOpen),
    b('theatre', 'Theatre mode (T)', () => { if (route.page !== 'watch') go('watch', current); setTheatre(!theatre); }, theatre), b('float', 'Floating player (P)', () => setFloat(true)), b('full', 'Full screen (F)', () => setFull(true)));
}
function openQuality() {
  if (!player?.getQualities?.()?.length) { toast('Quality options appear once the stream is playing'); return; }
  qualities = true; drawTools();
}
function tick() {
  const el = $('#dock .since'); if (!el) return;
  const live = info[current]?.live, since = info[current]?.started || startedAt;
  if (!since || live === false) { el.replaceChildren(...(live ? [h('span.dot'), 'Live'] : [])); return; }
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000)), two = n => String(n).padStart(2, '0');
  el.replaceChildren(h('span.dot'), `Live for ${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`);
}
setInterval(() => { if (current) tick(); }, 1000);

/* ---------- layout of the floating player ---------- */
const infoBar = h('div', { id: 'info' }); body.append(infoBar);
function drawInfo() {
  if (!current) return;
  const c = info[current] || {}, login = current, following = follows.has(login), kept = following || isSaved(login);
  infoBar.classList.toggle('live', !!c.live);
  infoBar.replaceChildren(avatar(login),
    h('div.txt', null, h('b', null, nameOf(login)), h('div.title.clip', { title: c.title }, c.title || (c.live === false ? 'This channel is offline' : '')),
      h('div.sub', null, c.game && h('em.clip', null, c.game), c.live && c.viewers != null && h('span', null, `${c.viewers.toLocaleString()} watching`))),
    kept && favButton(login),
    kept && S.notify && h('button.icon-btn', { title: wantsNews(login) ? 'Don\'t tell me when they go live' : 'Tell me when they go live', 'aria-label': 'Tell me when they go live', 'aria-pressed': String(wantsNews(login)), onclick: () => { setQuiet(login, wantsNews(login)); toast(wantsNews(login) ? `You'll hear when ${nameOf(login)} goes live` : `No more notifications about ${nameOf(login)}`); } }, icon(wantsNews(login) ? 'bell' : 'nobell')),
    h('button', { class: 'btn' + (kept ? '' : ' main'), title: following ? 'Following on Twitch' : kept ? 'Remove from your channels' : 'Save channel', onclick: () => toggleSaved(login) }, icon('heart', kept ? 'fill' : ''), h('span', null, following ? 'Following' : kept ? 'Saved' : 'Save channel')),
    h('button.btn', { title: 'Open on twitch.tv', onclick: () => send('open', { url: 'https://www.twitch.tv/' + login }) }, icon('out'), h('span', null, 'Twitch')));
}
function layout() {
  body.classList.toggle('narrow', S.narrow || innerWidth < 1080);
  const W = innerWidth, H = innerHeight, p = $('#player').style, on = route.page === 'watch';
  body.classList.toggle('mini', !on && !!current);
  if (route.page === 'drops') setTimeout(placeDrops);
  const put = (l, t, w, hh) => Object.assign(p, { left: l + 'px', top: t + 'px', width: w + 'px', height: hh + 'px' });
  if (!current) return;
  if (floating()) {
    put(0, 0, W, H); clearTimeout(fitTimer);
    // Without this, the video would get black bars after resizing
    fitTimer = setTimeout(() => { if (floating() && !growing && !body.classList.contains('max') && Math.abs(innerHeight - ((innerWidth - 10) * 9 / 16 + 45)) > 2) send('float-fit'); }, 300);
    return;
  }
  if (body.classList.contains('full')) { put(0, 0, chatOpen ? W - 372 - 24 : W, H); return; }
  if (!on) { 
    // Twitch pauses a player much narrower than 300px
    const w = clamp(W * .27, 320, 440), hh = w * 9 / 16 + 40, m = route.page !== 'drops' && S.miniAt || { right: 22, bottom: 122 };
    put(clamp(W - w - m.right, 12, W - w - 12), clamp(H - hh - m.bottom, 44, H - hh - 114), w, hh); return;
  }
  const theatre = body.classList.contains('theatre'), chatW = chatOpen ? 372 + 20 : 58;
  const left = theatre ? 14 : (body.classList.contains('narrow') ? 68 : 264) + 30, top = theatre ? 39 : 98 + (suggest.hidden ? 0 : suggest.offsetHeight + 8), below = theatre ? 0 : 88;
  const aw = W - left - chatW, ah = H - top - 94 - 24 - below;
  const w = Math.min(aw, ah * 16 / 9), hh = theatre ? ah : w * 9 / 16;
  const x = left + (aw - w) / 2;
  put(theatre ? left : x, top, theatre ? aw : w, hh);
  Object.assign($('#chat-open').style, { left: (theatre ? left + aw : x + w) + 10 + 'px', top: top + 'px' });
  Object.assign(infoBar.style, { left: x + 4 + 'px', top: top + hh + 10 + 'px', width: w - 8 + 'px' });
  body.classList.toggle('narrow-info', w < 700);
}
function setTheatre(on) { body.classList.toggle('theatre', on); drawTools(); layout(); }
// The window itself shrinks to the video and stays above other apps, so the same stream simply keeps playing.
let fitTimer, growing = 0;
const floating = () => body.classList.contains('float');
function setFloat(on, now) {
  if (growing) { if (!on && !now) return; grown(); }
  if (on === floating() || (on && !current)) return;
  if (on) { setFull(false); if (route.page !== 'watch') go('watch', current); }
  send('float', { on, top: S.onTop });
  // The normal page in a window that is still small would squeeze the video, and Twitch pauses it then.
  if (on || now || innerWidth > 900) placeFloat(on); else growing = setTimeout(grown, 800);
}
function grown() { clearTimeout(growing); growing = 0; placeFloat(false); }
function placeFloat(on) {
  body.classList.toggle('float', on);
  $('#mini-open').title = on ? 'Back to the whole window (P)' : 'Watch'; $('#mini-close').title = !on ? 'Stop stream' : S.background ? 'Close' : 'Quit Rustream';
  closePops(); chatSync(); drawRaid(); layout();
}
function setFull(on) {
  if (on && floating()) return setFloat(false);   // the player's own full screen button, in the small window
  if (on === body.classList.contains('full') || (on && !current)) return;
  if (on && route.page !== 'watch') go('watch', current);
  body.classList.toggle('full', on); send('fullscreen', { on }); window.focus(); layout(); chatButton();
  if (!on && S.chatOpens) setChat(true);
}
// The Twitch player's own full screen button toggles ours (frame.js), so there is one full screen mode.
// This is for anything that still gets past it.
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) document.exitFullscreen().then(() => setFull(!body.classList.contains('full'))); });
// Clicking the video moves the keyboard into Twitch's frame. Take it back so shortcuts keep working.
addEventListener('blur', () => setTimeout(() => { if ($('#tw').contains(document.activeElement)) { document.activeElement.blur(); window.focus(); } }, 300));
addEventListener('blur', () => setTimeout(() => { if (ad && !document.hasFocus()) away = true; }, 300));
addEventListener('focus', () => { away = false; });
addEventListener('resize', () => { if (growing && innerWidth > 900) grown(); layout(); hideSuggest(); });
// Asks the web engine to release memory it isn't using: soon after starting up or closing a stream, and
// every few minutes while watching, which stops it from slowly growing. The video doesn't drop frames from it.
let backTimer;
const freeUp = () => { send('memory', { low: true }); backTimer = setTimeout(() => send('memory', { low: false }), 2000); };
function giveBack() {
  clearTimeout(backTimer);
  backTimer = setTimeout(() => { if (!current) freeUp(); }, 3000);
}
setInterval(() => { if (current && !minimized && !hidden) freeUp(); }, 5 * 60000);
let minimized = false, hidden = !!APP.hidden, meterTimer;
function measure() { clearTimeout(meterTimer); if (S.meter && !minimized && !hidden) { send('usage'); meterTimer = setTimeout(measure, 2000); } }
window.onUsage = (bytes, cpu) => {
  if (!S.meter) return;
  $('#usage').textContent = `${Math.round(bytes / 1048576)} MB  ·  ${cpu < 9.95 ? cpu.toFixed(1) : Math.round(cpu)}% CPU`; $('#usage').hidden = false;
};
let resumeOnRestore = false;
window.onWindowState = (min, max) => {
  minimized = min; measure();
  body.classList.toggle('max', max);
  if (min && S.pauseMinimized && player && !paused) { resumeOnRestore = true; settle(); player.pause(); }
  if (!min && resumeOnRestore) { resumeOnRestore = false; player?.play(); }
};

// Closed, but still running in the background: no stream, nothing drawn, only checking who is live.
window.onHidden = on => {
  if (on) {
    setFull(false); if (current) stop();
    if (['watch', 'drops'].includes(route.page)) go('home');
    giveBack();
    if (!S.told) {
      S.told = true; save();
      send('notify', { title: 'Rustream is still running', text: APP.mac ? 'You\'ll hear when someone goes live. To stop it, choose Quit from the Rustream menu.' : 'You\'ll hear when someone goes live. To stop it, right-click its icon by the clock and choose Quit.', go: '' });
    }
  }
  hidden = on; measure();
  if (!on) { paint(); if (Date.now() - refreshedAt > S.refresh * 60000) refresh(); }
};

/* ---------- finished drops ---------- */
// Drops only move while you watch, so that is the only time to look.
let dropsTimer = 0, dropsEnd, dropsAsked = false;
function lookForDrops() {
  if (!S.dropsAlert || !current) { clearInterval(dropsTimer); dropsTimer = 0; return; }
  dropsTimer ||= setInterval(() => {
    if (route.page === 'drops') return;
    send('drops-check'); clearTimeout(dropsEnd); dropsEnd = setTimeout(() => send('drops-check-end'), 60000);
  }, 10 * 60000);
}
window.onDropsFound = list => {
  clearTimeout(dropsEnd);
  let found; try { found = JSON.parse(decodeURIComponent(list)); } catch { return; }
  if (found?.out && !dropsAsked) { dropsAsked = true; toast('Sign in on the Drops page to hear when a drop is ready'); }
  const fresh = (Array.isArray(found?.ready) ? found.ready : []).filter(d => typeof d?.id === 'string' && !S.dropsTold.includes(d.id)); if (!fresh.length) return;
  S.dropsTold = [...S.dropsTold, ...fresh.map(d => d.id)].slice(-60); save();
  send('notify', { title: fresh.length > 1 ? `${fresh.length} drops are ready to claim` : 'A drop is ready to claim', text: fresh.map(d => [d.name, d.game].filter(Boolean).join(', ')).filter(Boolean).slice(0, 3).join('\n') || 'Click to see it', go: '#drops' });
};

/* ---------- ambient background ---------- */
let ambientUrl = '';
function drawAmbient() {
  const login = current || slideAt || liveList()[0];
  if (!S.ambient || !login || !info[login]?.live) return;
  const url = thumb(login, 320, 180); if (url === ambientUrl) return;
  ambientUrl = url;
  const img = new Image();
  img.onload = () => {
    if (url !== ambientUrl) return;
    const [a, b] = $('#ambient').children, next = a.classList.contains('show') ? b : a;
    next.style.backgroundImage = `url("${url}")`;
    a.classList.toggle('show', next === a); b.classList.toggle('show', next === b);
  };
  img.src = url;
}

/* ---------- chat ---------- */
const chatBody = $('#chat-body');
function showChat(on) { chatOpen = on; body.classList.toggle('chatting', on); }
function setChat(on) { showChat(on); chatSync(); drawTools(); layout(); chatButton(); }
$('#chat-open').onclick = () => setChat(true);
let sock = null, chatFor = null, room = '', sending = false, official = false, tries = 0, retry, pending = [], stick = true, frame = 0;
function chatSync() {
  const want = chatOpen && current && !floating() ? current + (official ? '#o' + (S.design === 'daylight') : '') : null;
  if (want === chatFor) return;
  chatFor = want; tries = 0; clearTimeout(retry);
  if (sock) { const old = sock; sock = null; old.close(); }
  room = ''; pending = []; chatBody.replaceChildren(); stick = true; $('#chat-resume').hidden = true;
  body.classList.toggle('official-chat', official); chatBody.classList.toggle('official', official);
  const m = $('#chat-mode'); setIcon(m, official ? 'chat' : 'out'); m.title = official ? 'Back to Rustream chat' : 'Use Twitch\'s own chat'; m.setAttribute('aria-label', m.title);
  if (!want) return;
  if (official) chatBody.append(h('iframe', { src: `https://www.twitch.tv/embed/${current}/chat?${S.design === 'daylight' ? '' : 'darkpopout&'}parent=${location.hostname}`, title: 'Twitch chat' }));
  else connect(current);
}
function connect(login) {
  const ws = sock = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
  ws.onopen = () => { ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands'); ws.send('PASS SCHMOOPIIE'); ws.send('NICK justinfan' + (10000 + Math.floor(Math.random() * 80000))); ws.send('JOIN #' + login); };
  ws.onmessage = e => { if (ws === sock) for (const line of e.data.split('\r\n')) if (line) onLine(ws, line); };
  ws.onclose = () => { if (ws !== sock) return; if (!tries) note('Chat disconnected. Reconnecting.'); retry = setTimeout(() => { if (ws === sock) connect(login); }, Math.min(30000, 1000 * 2 ** tries++)); };
}
const unescapeTag = v => v.replace(/\\(.)/g, (_, c) => ({ s: ' ', ':': ';', n: ' ', r: ' ' })[c] ?? c);
function onLine(ws, line) {
  if (line.startsWith('PING')) { ws.send('PONG' + line.slice(4)); return; }
  const m = line.match(/^(?:@(\S+) )?(?::(\S+) )?(\S+)(?: ([^:].*?))?(?: :(.*))?$/); if (!m) return;
  const tags = Object.fromEntries((m[1] || '').split(';').map(t => { const i = t.indexOf('='); return [t.slice(0, i), t.slice(i + 1)]; }));
  const text = m[5] || '';
  if (m[3] === '366') { tries = 0; note(`Connected to ${nameOf(current)}'s chat`); }
  else if (m[3] === 'ROOMSTATE') { if (tags['room-id'] && tags['room-id'] !== room) { room = tags['room-id']; loadEmotes(); } }
  else if (m[3] === 'PRIVMSG') { if (tags['source-room-id'] && tags['room-id'] !== tags['source-room-id']) return; push(message(tags, m[2]?.split('!')[0] || '', text)); }
  else if (m[3] === 'USERNOTICE' && S.chatEvents) push(h('div.msg.event', null, unescapeTag(tags['system-msg'] || '') || tags['display-name'] || '', text && h('div', null, content(text, tags.emotes))));
  else if (m[3] === 'CLEARMSG') strike(e => e.dataset.id === tags['target-msg-id']);
  else if (m[3] === 'CLEARCHAT') { if (text) strike(e => e.dataset.user === text); else { pending = []; chatBody.replaceChildren(); note('Chat was cleared by a moderator'); } }
  else if (m[3] === 'RECONNECT') ws.close();
}
const strike = test => [...chatBody.children, ...pending].filter(test).forEach(e => e.classList.add('gone'));
const note = text => push(h('div.msg.note', null, text));
const BADGES = { broadcaster: ['cam', '#e33b3b', 'Streamer'], moderator: ['sword', '#12a150', 'Moderator'], vip: ['gem', '#d53fa8', 'VIP'], subscriber: ['star', '#7f4bdb', 'Subscriber'], founder: ['star', '#7f4bdb', 'Founder'] };
const FALLBACK = ['#ff8f8f', '#7fb4ff', '#79e08d', '#ffc36b', '#c79bff', '#ff9ed2', '#74dfe0'];
function readable(hex, name) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return FALLBACK[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % FALLBACK.length];
  let rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const lum = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  for (let i = 0; i < 12 && lum(rgb) < 150; i++) rgb = rgb.map(v => v + (255 - v) * .16);
  return `rgb(${rgb.map(Math.round)})`;
}
function message(tags, login, text) {
  const name = tags['display-name'] || login, action = text.match(/^\x01ACTION (.*)\x01$/);
  const el = h('div.msg', { 'data-id': tags.id, 'data-user': login });
  if (S.chatTimes) el.append(h('time', null, new Date(+tags['tmi-sent-ts'] || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
  if (S.chatBadges) for (const b of (tags.badges || '').split(',')) { const d = BADGES[b.split('/')[0]]; if (d) el.append(h('span.bdg', { style: `background:${d[1]}`, title: d[2] }, icon(d[0]))); }
  el.append(h('b', { style: `--c:${readable(tags.color, name)}` }, name), action ? ' ' : ': ', ...content(action ? action[1] : text, tags.emotes));
  return el;
}
function content(text, emotes) {
  const chars = [...text], cuts = [], out = [];           // emote offsets count code points
  for (const part of (emotes || '').split('/')) {
    const [eid, spots] = part.split(':'); if (!spots) continue;
    for (const s of spots.split(',')) { const [a, b] = s.split('-').map(Number); cuts.push([a, b, eid]); }
  }
  cuts.sort((x, y) => x[0] - y[0]);
  let pos = 0;
  for (const [a, b, eid] of cuts) {
    out.push(...links(chars.slice(pos, a).join('')));
    const word = chars.slice(a, b + 1).join('');
    out.push(h('img', { src: `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(eid)}/${S.chatAnimated ? 'default' : 'static'}/dark/2.0`, alt: word, title: word }));
    pos = b + 1;
  }
  return withEmotes([...out, ...links(chars.slice(pos).join(''))]);
}
// Emotes from 7TV, BetterTTV and FrankerFaceZ are plain words in chat that those services have pictures for.
const own = { room: '', here: [], all: [] };   // lists of word -> {src, still, over}, the most important first
const ask = async url => { try { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); return r.ok ? await r.json() : null; } catch { return null; } };
const listOf = (items, make) => { const map = new Map(); for (const i of Array.isArray(items) ? items : []) { const [word, e] = make(i) || []; if (word && e) map.set(word, e); } return map; };
const SAFE = /^[\w-]+$/;
const from7tv = set => listOf(set?.emotes, e => SAFE.test(e.id) && [e.name, { src: `https://cdn.7tv.app/emote/${e.id}/2x.webp`, still: e.data?.animated && `https://cdn.7tv.app/emote/${e.id}/2x_static.webp`, over: !!(e.flags & 1 || e.data?.flags & 256) }]);
const fromBttv = list => listOf(list, e => SAFE.test(e.id) && [e.code, { src: `https://cdn.betterttv.net/emote/${e.id}/2x.webp`, still: e.animated && `https://cdn.betterttv.net/emote/${e.id}/static/2x.webp` }]);
const fromFfz = sets => listOf(Object.values(sets || {}).flatMap(s => s.emoticons || []), e => {
  const pick = u => [u?.[2], u?.[1]].find(x => x?.startsWith('https://cdn.frankerfacez.com/')), still = pick(e.urls); return still && !e.hidden && [e.name, { src: pick(e.animated) || still, still }];
});
async function loadEmotes() {
  if (!S.emotes || !room) return;
  const at = room;
  if (own.room !== at) { own.room = at; own.here = []; } else if (own.here.length) return;
  const put = (where, i, map) => { if (map.size && (where === own.all || own.room === at)) where[i] = map; }, here = own.here;
  if (!own.all.length) {
    ask('https://7tv.io/v3/emote-sets/global').then(d => put(own.all, 0, from7tv(d)));
    ask('https://api.betterttv.net/3/cached/emotes/global').then(d => put(own.all, 1, fromBttv(d)));
    ask('https://api.frankerfacez.com/v1/set/global').then(d => put(own.all, 2, fromFfz(Object.fromEntries((d?.default_sets || []).map(n => [n, d.sets?.[n] || {}])))));
  }
  ask('https://7tv.io/v3/users/twitch/' + at).then(d => put(here, 0, from7tv(d?.emote_set)));
  ask('https://api.betterttv.net/3/cached/users/twitch/' + at).then(d => put(here, 1, fromBttv([...(d?.channelEmotes || []), ...(d?.sharedEmotes || [])])));
  ask('https://api.frankerfacez.com/v1/room/id/' + at).then(d => put(here, 2, fromFfz(d?.sets)));
}
function emoteFor(word) {
  for (const list of own.here) if (list?.has(word)) return list.get(word);
  for (const list of own.all) if (list?.has(word)) return list.get(word);
}
function withEmotes(parts) {
  if (!S.emotes || (!own.here.length && !own.all.length)) return parts;
  const out = []; let base = -1;               // where the last emote is, for the ones that go on top of it
  const text = t => { if (typeof out.at(-1) === 'string') out[out.length - 1] += t; else out.push(t); };
  for (const part of parts) {
    if (typeof part !== 'string') { out.push(part); base = part.tagName === 'IMG' ? out.length - 1 : -1; continue; }
    for (const word of part.split(/(\s+)/)) {
      if (!word) continue;
      const e = word.trim() && emoteFor(word);
      if (!e) { text(word); if (word.trim()) base = -1; continue; }
      const img = h('img', { src: !S.chatAnimated && e.still || e.src, alt: word, title: word });
      if (e.over && base >= 0) {
        if (out[base].tagName === 'IMG') out[base] = h('span.stack', null, out[base]);
        out[base].append(img); out.length = base + 1;
      } else { out.push(img); base = out.length - 1; }
    }
  }
  return out;
}
const links = text => text.split(/(https:\/\/[^\s]+)/).filter(Boolean).map(t => t.startsWith('https://') ? h('a', { href: t, onclick: e => { e.preventDefault(); send('open', { url: t }); } }, t) : t);
function push(el) { pending.push(el); if (pending.length > 200) pending.shift(); frame ||= setTimeout(flush, 120); }
function flush() {
  frame = 0;
  chatBody.append(...pending); pending = [];
  if (stick) { while (chatBody.children.length > 200) chatBody.firstChild.remove(); chatBody.scrollTop = chatBody.scrollHeight; }
  else { while (chatBody.children.length > 600) chatBody.firstChild.remove(); $('#chat-resume').hidden = false; }
}
chatBody.addEventListener('scroll', () => { if (official) return; stick = chatBody.scrollHeight - chatBody.scrollTop - chatBody.clientHeight < 60; if (stick) $('#chat-resume').hidden = true; });
chatBody.addEventListener('load', () => { if (stick && !official) chatBody.scrollTop = chatBody.scrollHeight; }, true);
$('#chat-resume').onclick = () => { stick = true; flush(); $('#chat-resume').hidden = true; };
$('#chat-mode').onclick = () => { official = !official; chatSync(); };
$('#chat-signin').onclick = () => { openAccount(); if (auth) signIn(false); };
// Sign-ins from before 0.4.0 can't send messages, so those need a new one.
function drawChatBox() {
  body.classList.toggle('can-chat', !!auth?.chat);
  $('#chat-signin').textContent = auth ? 'Sign in again to chat here' : 'Sign in to send messages';
}
$('#chat-send').addEventListener('submit', async e => {
  e.preventDefault();
  const box = $('#chat-text'), text = box.value.trim(), login = current;
  if (!text || sending || !login) return;
  if (/^[/][a-z]/i.test(text)) return toast('Commands only work in Twitch\'s own chat. Switch to it with the arrow above the chat.');
  sending = true; box.value = '';
  try {
    const to = room || (await helix('users?login=' + login)).data[0].id;
    const sent = (await helix('chat/messages', { broadcaster_id: to, sender_id: auth.user.id, message: text })).data[0];
    if (!sent.is_sent) throw { say: sent.drop_reason?.message };
    stick = true;                                       // your message comes back through the chat itself
  } catch (err) {
    if (current === login && !box.value) box.value = text;
    toast(err.say || 'Your message wasn\'t sent. Check your connection and try again.');
  }
  sending = false;
});
// Click a name to answer that person.
chatBody.addEventListener('click', e => {
  const name = auth?.chat && e.target.closest('.msg > b'), box = $('#chat-text'); if (!name) return;
  box.value = (box.value.trimEnd() + ' @' + name.textContent + ' ').trimStart(); box.focus();
});
$('#chat-close').onclick = () => setChat(false);

/* ---------- Twitch account ---------- */
const SCOPES = 'user:read:follows user:write:chat';
const post = async (path, fields) => {
  const r = await fetch('https://id.twitch.tv/oauth2/' + path, { method: 'POST', body: new URLSearchParams({ client_id: clientId, ...fields }), signal: AbortSignal.timeout(15000) });
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
};
const keepTokens = d => { auth = { ...auth, access: d.access_token, refresh: d.refresh_token, expires: Date.now() + d.expires_in * 1000, chat: (d.scope || []).includes('user:write:chat') }; };
const saveAuth = () => send('auth-save', { data: JSON.stringify(auth) });
let renewing = null;
// Refresh tokens work once, so only one renewal may run at a time and the new one is stored at once.
const renew = () => renewing ||= (async () => {
  const r = await post('token', { grant_type: 'refresh_token', refresh_token: auth.refresh });
  if (r.ok) { keepTokens(r.data); saveAuth(); }
  else { if (r.status === 400 || r.status === 401) { forget(); toast('Your Twitch sign-in expired. Sign in again.'); } throw new Error('renew failed'); }
})().finally(() => { renewing = null; });

async function helix(path, message) {
  if (auth && Date.now() > auth.expires - 60000) await renew();
  const ask = () => { if (!auth) throw new Error('signed out'); return fetch('https://api.twitch.tv/helix/' + path, { ...(message && { method: 'POST', body: JSON.stringify(message) }), headers: { Authorization: 'Bearer ' + auth.access, 'Client-Id': clientId, ...(message && { 'Content-Type': 'application/json' }) }, signal: AbortSignal.timeout(15000) }); };
  let r = await ask();
  if (r.status === 401) { await renew(); r = await ask(); }
  if (!r.ok) throw Object.assign(new Error('helix ' + r.status), message && { say: { 401: 'Sign in again to send messages.', 403: 'This channel doesn\'t let you chat.', 429: 'You\'re sending messages too quickly.' }[r.status] || 'Twitch had a problem. Try again.' });
  return r.json();
}
async function pages(path, limit) {
  const all = []; let after = '';
  for (let i = 0; i < limit; i++) {
    const r = await helix(path + (after && '&after=' + encodeURIComponent(after)));
    all.push(...r.data); after = r.pagination?.cursor;
    if (!after || !r.data.length) break;
  }
  return all;
}
const chunks = list => Array.from({ length: Math.ceil(list.length / 100) }, (_, i) => list.slice(i * 100, i * 100 + 100));
const putLive = s => { info[s.user_login] = { ...info[s.user_login], live: true, failed: false, title: s.title, game: s.game_name, viewers: s.viewer_count, started: Date.parse(s.started_at), stamp: Date.now(), name: s.user_name }; };
const putOffline = l => { info[l] = { ...info[l], live: false, failed: false, started: null }; };

async function loadSigned(logins) {
  for (const part of chunks(logins)) {
    const { data } = await helix('streams?first=100&' + part.map(l => 'user_login=' + l).join('&'));
    const on = new Set(data.map(s => s.user_login));
    data.forEach(putLive); part.filter(l => !on.has(l)).forEach(putOffline);
  }
}
async function loadAvatars(logins) {
  for (const part of chunks(logins.filter(l => !avatars[l] || Date.now() - avatars[l].t > 14 * 864e5))) {
    const { data } = await helix('users?' + part.map(l => 'login=' + l).join('&'));
    for (const u of data) if (u.profile_image_url.startsWith('https://static-cdn.jtvnw.net/')) avatars[u.login] = { url: u.profile_image_url, t: Date.now() };
    save(); paintSoon();
  }
}
async function refreshSigned() {
  if (Date.now() - followsAt > 10 * 60000) {
    const list = await pages('channels/followed?first=100&user_id=' + auth.user.id, 20);
    follows = new Map(list.map(f => [f.broadcaster_login, f.broadcaster_name])); followsAt = Date.now();
  }
  const live = await pages('streams/followed?first=100&user_id=' + auth.user.id, 20), on = new Set(live.map(s => s.user_login));
  live.forEach(putLive); [...follows.keys()].filter(l => !on.has(l)).forEach(putOffline);
  paintSoon();
  await loadSigned([...new Set([...channels.map(id), current])].filter(l => l && !follows.has(l)));
  paintSoon();
  await loadAvatars([...liveList(), ...offlineList()]);
  if (route.page === 'settings' && tab === 'Account') drawPage(true);
}

async function signIn(inBrowser) {
  const me = signing = { status: 'Contacting Twitch' }; redrawAccount();
  const fail = text => { if (signing === me) { signing = null; redrawAccount(); toast(text); } };
  let win;
  try {
    const d = await post('device', { scopes: SCOPES });
    if (signing !== me) return;
    if (!d.ok) return fail(/client/i.test(d.data.message || '') ? 'Twitch doesn\'t recognize that Client ID. Check it and try again.' : 'Twitch couldn\'t start the sign-in. Try again.');
    const url = d.data.verification_uri;
    if (!url?.startsWith('https://www.twitch.tv/')) return fail('Twitch sent an unexpected sign-in address, so it wasn\'t opened.');
    Object.assign(me, { code: d.data.user_code, url, status: 'Approve the sign-in on Twitch, then close that window.' });
    if (inBrowser) send('open', { url }); else win = window.open(url, '_blank', 'width=560,height=780');
    redrawAccount();
    const until = Date.now() + d.data.expires_in * 1000;
    while (signing === me && Date.now() < until) {
      await new Promise(r => setTimeout(r, Math.max(1, d.data.interval) * 1000));
      if (signing !== me) return;
      let t; try { t = await post('token', { scopes: SCOPES, device_code: d.data.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }); } catch { continue; }
      if (signing !== me) return;
      if (!t.ok) { if (/pending|slow/i.test(t.data.message || '') || t.status >= 500) continue; return fail('The sign-in wasn\'t approved. Try again.'); }
      keepTokens(t.data);
      const u = (await helix('users')).data[0];
      auth.user = { id: u.id, login: u.login, name: u.display_name };
      avatars[u.login] = { url: u.profile_image_url, t: Date.now() };
      saveAuth(); signing = null; followsAt = 0;
      try { win?.close(); } catch {}
      // The starter channels were only placeholders; keep the list if it was edited.
      if (String(channels) === String(STARTERS)) channels = [];
      save(); drawAccount(); redrawAccount(); toast('Signed in as ' + u.display_name);
      while (refreshing) await new Promise(r => setTimeout(r, 200));
      refresh();
      return;
    }
    fail('The sign-in code expired. Try again.');
  } catch { if (!auth?.user) auth = null; fail('Couldn\'t reach Twitch. Check your connection and try again.'); }
}
function forget() {
  auth = null; follows = new Map(); followsAt = 0; signing = null;
  if (!channels.length) channels = [...STARTERS];
  send('auth-clear'); save(); drawAccount(); redrawAccount(); paintSoon();
}
async function signOut() {
  const token = auth?.access; forget(); toast('Signed out');
  if (token) post('revoke', { token }).catch(() => {});
  while (refreshing) await new Promise(r => setTimeout(r, 200));
  refresh();
}
function drawAccount() {
  const b = $('#account'); b.classList.toggle('in', !!auth);
  b.title = auth ? 'Signed in as ' + auth.user.name : 'Show the channels you follow'; b.setAttribute('aria-label', auth ? b.title : 'Sign in');
  b.replaceChildren(auth ? avatar(auth.user.login) : 'Sign in'); drawChatBox(); raidSync();
}
function openAccount() { tab = 'Account'; if (route.page === 'settings') drawPage(); else go('settings'); }
function redrawAccount() { if (route.page === 'settings' && tab === 'Account') drawPage(true); }
const ADS = () => row('Ads', 'Twitch decides when ads play. Twitch Turbo and most channel subscriptions remove them, as long as you signed in here and not through your browser.', h('button.btn', { onclick: () => send('open', { url: 'https://www.twitch.tv/turbo' }) }, 'About Turbo'));
function accountRows() {
  if (signing) return [
    h('div.row', null, h('div.l', null, h('b', null, signing.status), signing.code && h('p', null, 'Check that Twitch shows this code:'), signing.code && h('div.code', null, signing.code))),
    h('div.row', null, h('div.l'), h('div.acts', null,
      signing.url && h('button.btn', { onclick: () => send('open', { url: signing.url }) }, 'Open in my browser'),
      h('button.btn', { onclick: () => { signing = null; drawPage(true); } }, 'Cancel'))),
  ];
  if (auth) {
    const face = avatar(auth.user.login); face.classList.add('lg');
    return [
      h('div.row', null, face, h('div.l', null, h('b', null, auth.user.name), h('p', null, followsAt ? `Following ${follows.size} channels. ${[...follows.keys()].filter(l => info[l]?.live).length} live now.` : 'Loading the channels you follow')), h('button.btn', { onclick: signOut }, 'Sign out')),
      !auth.chat && row('Chat', 'Your sign-in is from an older version, which couldn\'t send messages. Sign in again to chat in Rustream.', h('button.btn.main', { onclick: () => signIn(false) }, 'Sign in again')),
      ADS(),
    ];
  }
  const input = h('input', { value: clientId, placeholder: 'Client ID', 'aria-label': 'Twitch Client ID', spellcheck: 'false', autocomplete: 'off' });
  const start = inBrowser => {
    const v = input.value.trim();
    if (!/^[a-z0-9]{20,40}$/i.test(v)) { toast('Paste the Client ID from the Twitch developer console'); input.focus(); return; }
    clientId = v; save(); signIn(inBrowser);
  };
  return [
    row('Show the channels you follow', 'Sign in on Twitch\'s own page. The app never sees your password. It can only see who you follow and send the chat messages you write.'),
    h('div.row', { style: 'display:block' }, h('b', null, 'One-time setup'), h('p.s', { style: 'margin:2px 0 12px' }, 'Twitch asks every app for a free Client ID.'),
      h('ol.steps', null,
        h('li', null, 'Open the developer console and sign in. Twitch requires two-factor authentication on your account for this.'),
        h('li', null, 'Name it anything unique without the word Twitch. Set the redirect URL to ', h('b', null, 'http://localhost'), ', pick any category, and set the client type to ', h('b', null, 'Public'), '.'),
        h('li', null, 'Choose Create, then Manage, and copy the Client ID into the box below.')),
      h('button.btn', { onclick: () => send('open', { url: 'https://dev.twitch.tv/console/apps/create' }) }, icon('out'), 'Open developer console')),
    h('form', { onsubmit: e => { e.preventDefault(); start(false); } }, h('div.addbar', null, input, h('button.btn.main', null, 'Sign in with Twitch')),
      h('div', { style: 'padding-bottom:16px' }, h('button.btn', { type: 'button', onclick: () => start(true) }, 'Use my browser instead'), h('p.s', { style: 'margin-top:8px' }, 'Your browser is quicker if you are already signed in there. Signing in here also signs you in to Twitch\'s own chat and Drops.'))),
    ADS(),
  ];
}

/* ---------- liquid glass: a real refraction map per panel ---------- */
const lenses = [];
function makeLens(el) {
  const ns = 'http://www.w3.org/2000/svg', n = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const lid = 'lens' + lenses.length;
  const f = n('filter', { id: lid, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', x: 0, y: 0, 'color-interpolation-filters': 'sRGB' });
  const img = n('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'map' });
  const bend = n('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'G' });
  f.append(img, bend); $('#lenses defs').append(f);
  const lens = { el, f, img, bend, id: lid, r: +el.dataset.r, w: 0, h: 0 };
  lenses.push(lens);
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => fitLens(lens), 60); }).observe(el);
}
function fitLens(l) {
  const w = l.el.offsetWidth, hh = l.el.offsetHeight; if (!w || !hh) return;
  // Safari can't bend a backdrop
  if (APP.mac || !glassy() || !S.glass || !S.refraction) { l.el.style.backdropFilter = ''; return; }
  if (w !== l.w || hh !== l.h) {
    l.w = w; l.h = hh;
    const k = w * hh > 60000 ? .5 : 1, cw = Math.ceil(w * k), ch = Math.ceil(hh * k);
    const cv = h('canvas', { width: cw, height: ch }), g = cv.getContext('2d'), d = g.createImageData(cw, ch), px = d.data;
    const r = Math.min(l.r, w / 2, hh / 2), bezel = Math.min(30, hh / 2);
    for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i += 4) {
      const cx = (x + .5) / k - w / 2, cy = (y + .5) / k - hh / 2;
      const qx = Math.abs(cx) - w / 2 + r, qy = Math.abs(cy) - hh / 2 + r;
      const depth = r - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
      let dx = 0, dy = 0;
      if (depth < bezel) {
        const t = 1 - clamp(depth, 0, bezel) / bezel, amount = 1 - Math.sqrt(1 - t * t);   // curvature of a rounded lip
        if (qx > 0 && qy > 0) { const len = Math.hypot(qx, qy); dx = qx / len; dy = qy / len; } else if (qx > qy) dx = 1; else dy = 1;
        dx *= -Math.sign(cx) * amount; dy *= -Math.sign(cy) * amount;
      }
      px[i] = 128 + dx * 127; px[i + 1] = 128 + dy * 127; px[i + 2] = 128; px[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    for (const e of [l.f, l.img]) { e.setAttribute('width', w); e.setAttribute('height', hh); }
    l.img.setAttribute('href', cv.toDataURL());
  }
  l.bend.setAttribute('scale', Math.min(S.refraction * 1.8, hh * 1.6));
  l.el.style.backdropFilter = `blur(${S.blur * .45}px) url(#${l.id}) blur(${S.blur * .3}px) saturate(1.5)`;
}

/* ---------- wiring ---------- */
$('.mini-bar').addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('button') || route.page === 'drops' || floating()) return;
  const bar = e.currentTarget, box = $('#player').getBoundingClientRect(), dx = e.clientX - box.left, dy = e.clientY - box.top;
  bar.setPointerCapture(e.pointerId);
  const move = m => {
    S.miniAt = { right: innerWidth - box.width - (m.clientX - dx), bottom: innerHeight - box.height - (m.clientY - dy) };
    layout();
  };
  const done = () => {
    bar.removeEventListener('pointermove', move);
    const now = $('#player').getBoundingClientRect();
    if (S.miniAt) S.miniAt = { right: innerWidth - now.right, bottom: innerHeight - now.bottom };
    save();
  };
  bar.addEventListener('pointermove', move); bar.addEventListener('lostpointercapture', done, { once: true });
});
$('.mini-bar').addEventListener('mousedown', e => { if (e.button || !onBar(e)) return; if (e.detail === 2) setFloat(false); else send('drag'); });
$('#mini-play').onclick = playPause; $('#mini-mute').onclick = () => setMuted(!silent());
document.querySelectorAll('[data-win]').forEach(b => { b.onclick = () => send(b.dataset.win); });
$('#titlebar').addEventListener('mousedown', e => { if (e.button || e.target.closest('button')) return; send(e.detail === 2 ? 'max' : 'drag'); });
document.querySelectorAll('#edges b').forEach(b => b.addEventListener('mousedown', e => { if (!e.button) send('resize', { dir: b.dataset.dir }); }));
for (const [sel, name] of Object.entries({ '#collapse': 'left', '#add': 'plus', '#back': 'left', '#fwd': 'right', '.s-icon': 'search', '#refresh': 'refresh', '#chat-close': 'away', '#chat-open': 'back', '#mini-open': 'full', '#mini-close': 'x', '#fs-exit': 'shrink', '#chat-send button': 'send' })) setIcon($(sel), name);
$('#collapse').onclick = () => { S.narrow = !S.narrow; save(); layout(); };
$('#add').onclick = () => q.focus();
$('#nav-settings').onclick = () => go('settings');
$('#account').onclick = openAccount; $('#update').onclick = installUpdate;
$('#back').onclick = () => step(-1); $('#fwd').onclick = () => step(1);
$('#refresh').onclick = () => { refresh(); if (route.page === 'drops') send('drops-reload'); };
$('#mini-open').onclick = () => floating() ? setFloat(false) : go('watch', current); $('#mini-close').onclick = () => floating() ? send('close') : stop();
$('#fs-exit').onclick = () => setFull(false);
addEventListener('mouseup', e => { if (e.button === 3) step(-1); if (e.button === 4) step(1); });
addEventListener('contextmenu', e => { if (!e.target.closest('input,#chat-body')) e.preventDefault(); });
addEventListener('keydown', e => {
  if (e.target.closest('input:not([type=range])') || e.ctrlKey || e.altKey || e.metaKey) return;
  const onButton = e.target.closest('button');
  if (e.key === '/') { e.preventDefault(); q.focus(); }
  else if (e.key === 'Escape') { if (floating()) setFloat(false); else if (body.classList.contains('full')) setFull(false); else if (body.classList.contains('theatre')) setTheatre(false); else closePops(); }
  else if (!current) return;
  else if (e.key === 'k' || (e.key === ' ' && !onButton)) { e.preventDefault(); playPause(); }
  else if (e.key === 'm') setMuted(!silent());
  else if (e.key === 'p') setFloat(!floating());
  else if (floating()) { if (e.key === 'f') setFloat(false); }
  else if (e.key === 'c') setChat(!chatOpen);
  else if (e.key === 'f') setFull(!body.classList.contains('full'));
  else if (e.key === 't' && route.page === 'watch') setTheatre(!body.classList.contains('theatre'));
});

document.querySelectorAll('.glass').forEach(makeLens);
apply();
drawAccount();
show(route);
window.onAuth = text => {
  window.onAuth = null;
  try { const a = JSON.parse(text); if (a?.refresh && a.user?.id && clientId) auth = a; } catch {}
  drawAccount(); refresh();
};
if (APP.updated) toast('Updated to Rustream ' + APP.version);
const lookForUpdate = () => { if (APP.updates && S.autoUpdate && !update.version) checkUpdate(); };
setTimeout(lookForUpdate, 4000); setInterval(lookForUpdate, 12 * 3600e3);   // it may run for days now
send('window');
if (window.ipc) send('auth-load'); else window.onAuth(null);
})();

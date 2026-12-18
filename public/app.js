import { GifWriter, newHistogram, addToHistogram, buildPalette, quantizeFrame } from '/gif.js';
const $ = id => document.getElementById(id);
let loggedIn = false;
async function api(url, opts = {}) {
  const r = await fetch(url, opts);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
async function load() {
  const photos = await api('/api/photos');
  const g = $('gallery');
  g.replaceChildren();
  $('empty').hidden = photos.length > 0;
  for (const p of photos) {
    const f = document.createElement('figure');
    const img = document.createElement('img');
    img.src = p.image; img.alt = p.alt || p.caption || ''; img.loading = 'lazy'; img.tabIndex = 0; img.className = 'zoomable';
    img.onclick = () => openLightbox(p.image, img.alt, p.caption);
    img.onkeydown = e => { if (e.key === 'Enter') img.click(); };
    const c = document.createElement('figcaption');
    c.textContent = p.caption;
    const w = document.createElement('div'); w.className = 'imgwrap'; w.append(img);
    f.append(w, c);
    if (loggedIn) {
      const a = document.createElement('div'); a.className = 'actions';
      const e = document.createElement('button'); e.textContent = 'Edit caption';
      e.onclick = async () => {
        const caption = prompt('Caption', p.caption);
        if (caption === null) return;
        const fd = new FormData(); fd.set('caption', caption); fd.set('alt', p.alt || '');
        try { await api('/api/photos/' + p.id, { method: 'PATCH', body: fd }); load(); } catch (x) { alert(x.message); }
      };
      const d = document.createElement('button'); d.textContent = 'Delete'; d.className = 'danger';
      d.onclick = async () => {
        if (!confirm('Delete this photo?')) return;
        try { await api('/api/photos/' + p.id, { method: 'DELETE' }); load(); } catch (x) { alert(x.message); }
      };
      a.append(e, d); f.append(a);
    }
    g.append(f);
    addEffects(f);
  }
}
function render() {
  $('authBtn').textContent = loggedIn ? 'LOG OUT' : 'ADMIN';
  $('uploadForm').hidden = !loggedIn;
  if (loggedIn) $('loginForm').hidden = true;
  load();
}
$('authBtn').onclick = async () => {
  if (loggedIn) { await api('/api/logout', { method: 'POST' }); loggedIn = false; render(); }
  else $('loginForm').hidden = !$('loginForm').hidden;
};
$('loginForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  try {
    await api('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: f.username.value, password: f.password.value }) });
    loggedIn = true; f.reset(); $('loginMsg').textContent = ''; render();
  } catch (x) { $('loginMsg').textContent = x.message; }
};
$('uploadForm').onsubmit = async e => {
  e.preventDefault();
  try {
    await api('/api/photos', { method: 'POST', body: new FormData(e.target) });
    e.target.reset(); $('uploadMsg').textContent = ''; load();
  } catch (x) { $('uploadMsg').textContent = x.message; }
};
api('/api/session').then(s => { loggedIn = s.loggedIn; render(); });

function openLightbox(src, alt, caption) {
  const o = document.createElement('div'); o.className = 'lightbox';
  const i = document.createElement('img'); i.src = src; i.alt = alt;
  const c = document.createElement('p'); c.textContent = caption || '';
  const close = () => { o.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  o.onclick = close; document.addEventListener('keydown', onKey);
  o.append(i, c); document.body.append(o);
}

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;
const io = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { threshold: .1 });
function addEffects(f) {
  io.observe(f);
  if (reduce || !fine) return;
  f.addEventListener('mousemove', e => {
    const r = f.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    f.classList.add('tilt');
    f.style.setProperty('--mx', x * 100 + '%'); f.style.setProperty('--my', y * 100 + '%');
    f.style.transform = `rotateY(${(x - .5) * 12}deg) rotateX(${(.5 - y) * 12}deg) translateY(-4px)`;
  });
  f.addEventListener('mouseleave', () => { f.style.transform = ''; });
}
addEventListener('scroll', () => $('nav').classList.toggle('scrolled', scrollY > 10), { passive: true });
if (!reduce && fine) {
  const glow = document.querySelector('.glow');
  const orbs = [...document.querySelectorAll('.orb')];
  addEventListener('mousemove', e => {
    glow.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
    const dx = e.clientX / innerWidth - .5, dy = e.clientY / innerHeight - .5;
    orbs.forEach(o => { const d = +o.dataset.depth; o.style.transform = `translate(${dx * d * 3}px,${dy * d * 3}px)`; });
  });
  document.querySelectorAll('button, .cta').forEach(b => {
    b.addEventListener('mousemove', e => {
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .25}px,${(e.clientY - r.top - r.height / 2) * .25}px)`;
    });
    b.addEventListener('mouseleave', () => { b.style.transform = ''; });
  });
}

document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
  for (const id of ['galleryView', 'gifView']) $(id).hidden = id !== t.dataset.tab;
  if (t.dataset.tab === 'gifView') document.querySelector('main').scrollIntoView({ behavior: 'smooth' });
}));
const loadImg = file => new Promise((res, rej) => {
  const url = URL.createObjectURL(file), i = new Image();
  i.onload = () => { URL.revokeObjectURL(url); res(i); };
  i.onerror = () => rej(new Error('Could not read ' + file.name));
  i.src = url;
});
const loadVideo = file => new Promise((res, rej) => {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.onloadeddata = () => res(v);
  v.onerror = () => rej(new Error('Could not read this video (format not supported by your browser).'));
  v.src = URL.createObjectURL(file);
});
const seek = (v, t) => new Promise(res => { v.onseeked = () => res(); v.currentTime = t; });
const tick = () => new Promise(r => setTimeout(r));
function show(bytes, w, h, n) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/gif' }));
  const out = $('gifOut');
  if (out.dataset.url) URL.revokeObjectURL(out.dataset.url);
  out.dataset.url = url; out.src = url; out.hidden = false;
  $('gifDl').href = url; $('gifDl').hidden = false;
  $('gifMsg').textContent = `Done: ${n} frame(s), ${w}x${h}, ${(bytes.length / 1048576).toFixed(1)} MB.`;
}
async function photosToGif(files) {
  const imgs = [];
  for (const f of files) imgs.push(await loadImg(f));
  const first = imgs[0];
  const req = +$('gifWidth').value;
  const w = Math.max(16, Math.min(4096, req || first.naturalWidth));
  const h = Math.round(w * first.naturalHeight / first.naturalWidth);
  if (w * h * imgs.length > 150e6) throw new Error('Too large for the browser: use fewer photos or a smaller width.');
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const gw = new GifWriter(w, h, null);
  const delay = +$('gifDelay').value || 800;
  for (let i = 0; i < imgs.length; i++) {
    $('gifMsg').textContent = `Encoding photo ${i + 1} of ${imgs.length}...`;
    const im = imgs[i];
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    const s = Math.min(w / im.naturalWidth, h / im.naturalHeight);
    const dw = im.naturalWidth * s, dh = im.naturalHeight * s;
    ctx.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const data = ctx.getImageData(0, 0, w, h).data;
    const hist = newHistogram(); addToHistogram(hist, data, Math.max(1, Math.floor(w * h / 400000)));
    const pal = buildPalette(hist);
    gw.addFrame(quantizeFrame(data, w, h, pal), delay, pal);
    await tick();
  }
  show(gw.finish(), w, h, imgs.length);
}
async function videoToGif(file) {
  const v = await loadVideo(file);
  const req = +$('gifWidth').value;
  const w = Math.max(16, Math.min(4096, req || v.videoWidth));
  const h = Math.round(w * v.videoHeight / v.videoWidth);
  const fps = Math.max(1, Math.min(30, +$('gifFps').value || 15));
  const dur = Math.min(v.duration || 0, Math.max(1, +$('gifSecs').value || 10));
  const n = Math.max(1, Math.floor(dur * fps));
  if (w * h * n > 400e6) throw new Error('Too large for the browser: lower the width, fps or seconds.');
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  const grab = async i => { await seek(v, Math.min(i / fps, Math.max(0, v.duration - 0.05))); ctx.drawImage(v, 0, 0, w, h); return ctx.getImageData(0, 0, w, h).data; };
  // Pass 1: one shared palette from the whole clip (avoids flicker).
  const hist = newHistogram();
  for (let i = 0; i < n; i++) {
    $('gifMsg').textContent = `Analysing colours ${i + 1}/${n}...`;
    addToHistogram(hist, await grab(i), Math.max(1, Math.floor(w * h / 60000)));
  }
  const pal = buildPalette(hist);
  const gw = new GifWriter(w, h, pal);
  for (let i = 0; i < n; i++) {
    $('gifMsg').textContent = `Encoding frame ${i + 1}/${n}...`;
    gw.addFrame(quantizeFrame(await grab(i), w, h, pal), 1000 / fps, null);
    await tick();
  }
  URL.revokeObjectURL(v.src);
  show(gw.finish(), w, h, n);
}
$('gifGo').onclick = async () => {
  const files = [...$('gifFiles').files];
  const msg = $('gifMsg');
  if (!files.length) { msg.textContent = 'Choose a photo or video.'; return; }
  $('gifGo').disabled = true;
  try {
    const video = files.find(f => f.type.startsWith('video/'));
    if (video) await videoToGif(video);
    else {
      const imgs = files.filter(f => f.type.startsWith('image/'));
      if (!imgs.length) throw new Error('Unsupported file type.');
      if (imgs.length > 30) throw new Error('Up to 30 photos.');
      await photosToGif(imgs);
    }
  } catch (e) { msg.textContent = e.message; }
  $('gifGo').disabled = false;
};
document.querySelector('.cta').addEventListener('click', () => document.querySelector('[data-tab="galleryView"]').click());

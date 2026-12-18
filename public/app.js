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
    f.append(img, c);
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

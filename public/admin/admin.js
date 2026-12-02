/* ==========================================================================
   Admin — gestion des shaders et du contenu du site
   ========================================================================== */
(() => {
  'use strict';
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const clone = o => JSON.parse(JSON.stringify(o));
  const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'shader';
  const uid = () => Math.random().toString(36).slice(2, 9);
  // Textes bilingues { en, no } (accepte aussi l'ancien format chaîne simple)
  const LANGS = [['en', 'EN — English'], ['no', 'NO — Norsk']];
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const i18n = v => isObj(v) ? { en: v.en ?? '', no: v.no ?? '' } : { en: v ?? '', no: '' };

  const DEFAULT_CODE = `// New shader — paste the code from Shadertoy's "Image" tab here
void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 uv = fragCoord / iResolution.xy;
    vec3 col = 0.5 + 0.5 * cos(iTime + uv.xyx + vec3(0.0, 2.0, 4.0));
    fragColor = vec4(col, 1.0);
}
`;
  const ICONS = {
    star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/></svg>',
    dup: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    drag: '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>'
  };

  // ------------------------------------------------------------ API
  async function api(path, opts = {}) {
    const r = await fetch(path, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin'
    });
    let j = null;
    try { j = await r.json(); } catch { }
    if (!r.ok) {
      if (r.status === 401 && !opts.noRedirect) showLogin();
      throw new Error((j && j.error) || 'Erreur ' + r.status);
    }
    return j;
  }

  let toastT;
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('err', !!err);
    t.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('is-on'), 2600);
  }

  // ------------------------------------------------------------ état
  const st = { data: null, saved: '', tab: 'shaders', defaultPassword: false };
  function markDirty() {
    const d = JSON.stringify(st.data) !== st.saved;
    $('#dirty').classList.toggle('is-on', d);
    $('#save').disabled = !d;
    $('[data-count]').textContent = st.data.shaders.length;
    $('[data-site-name]').textContent = st.data.settings.siteName || 'Studio';
    return d;
  }
  const isDirty = () => st.data && JSON.stringify(st.data) !== st.saved;

  async function load() {
    st.data = await api('/api/site');
    st.data.settings = st.data.settings || {};
    st.data.shaders = st.data.shaders || [];
    st.saved = JSON.stringify(st.data);
    document.documentElement.style.setProperty('--accent', st.data.settings.accent || '#d4ff3a');
    markDirty();
    renderCards();
    renderSettings();
  }

  async function save() {
    if (!isDirty()) return;
    const btn = $('#save');
    btn.disabled = true;
    try {
      const r = await api('/api/site', { method: 'PUT', body: st.data });
      st.data.updatedAt = r.updatedAt;
      st.saved = JSON.stringify(st.data);
      markDirty();
      toast('Enregistré ✓ — le site est à jour');
      if (st.tab === 'security') loadBackups();
    } catch (e) {
      toast(e.message, true);
      markDirty();
    }
  }

  // ------------------------------------------------------------ scènes WebGL
  const thumbs = new ShaderStage($('#thumbs'), { fixed: true, maxDpr: 1, scale: 0.75, clearColor: [12 / 255, 12 / 255, 14 / 255, 1] });
  const edStage = new ShaderStage($('#edCanvas'), { maxDpr: 1.5, clearColor: [0, 0, 0, 1] });
  let loginStage = null;
  let mode = 'login';

  function loop(now) {
    if (mode === 'editor') edStage.render(now);
    else if (mode === 'app') thumbs.render(now);
    else if (mode === 'login' && loginStage) loginStage.render(now);
    if (mode === 'editor') {
      $('#edFps').textContent = Math.round(edStage.frameRate) + ' fps';
      if (ed.view) $('#edRestart').textContent = '↺ ' + ed.view.time.toFixed(2);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ------------------------------------------------------------ connexion
  async function showLogin() {
    mode = 'login';
    $('#app').hidden = true;
    $('#editor').hidden = true;
    $('#login').hidden = false;
    if (!loginStage) {
      loginStage = new ShaderStage($('#loginBg'), { maxDpr: 1, scale: 0.6 });
      try {
        const pub = await api('/api/site', { noRedirect: true });
        const s = pub.shaders.find(x => x.id === pub.settings.heroShaderId) || pub.shaders[0];
        if (s && loginStage.supported) loginStage.add({ el: $('#loginBg'), key: 'bg', code: s.code, channels: s.channels });
      } catch { }
    }
    setTimeout(() => $('#login input').focus(), 50);
  }
  $('#login form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, err = $('.login__err');
    err.textContent = '';
    try {
      const r = await api('/api/login', { method: 'POST', body: { password: f.password.value }, noRedirect: true });
      st.defaultPassword = r.defaultPassword;
      f.reset();
      enterApp();
    } catch (ex) {
      err.textContent = ex.message;
      f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
    }
  });
  $('#logout').addEventListener('click', async () => {
    if (isDirty() && !confirm('Des modifications ne sont pas enregistrées. Se déconnecter quand même ?')) return;
    await api('/api/logout', { method: 'POST' }).catch(() => { });
    st.saved = JSON.stringify(st.data); // évite l'alerte beforeunload
    showLogin();
  });

  async function enterApp() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    if (loginStage) { loginStage.clear(); }
    mode = 'app';
    $('#pwBanner').hidden = !st.defaultPassword;
    await load();
    setTab(st.tab);
  }

  // ------------------------------------------------------------ onglets
  const TABS = {
    shaders: ['Shaders', 'Ajoutez, modifiez, réordonnez vos shaders Shadertoy.'],
    settings: ['Contenu du site', 'Tous les textes, couleurs et réglages de la page publique.'],
    security: ['Sécurité & sauvegardes', 'Mot de passe, export et restauration.']
  };
  function setTab(t) {
    st.tab = t;
    $$('.side__nav button').forEach(b => b.classList.toggle('is-active', b.dataset.tab === t));
    $$('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== t);
    $('#tabTitle').textContent = TABS[t][0];
    $('#tabSub').textContent = TABS[t][1];
    if (t === 'security') loadBackups();
    window.scrollTo(0, 0);
  }
  $$('.side__nav button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) setTab(g.dataset.goto); });

  // ------------------------------------------------------------ cartes shaders
  const compileState = new Map(); // id -> ok/erreurs
  function renderCards() {
    thumbs.clear();
    const q = $('#search').value.trim().toLowerCase();
    const wrap = $('#cards');
    const hero = st.data.settings.heroShaderId;
    const list = st.data.shaders.map((s, i) => ({ s, i })).filter(({ s }) => !q || [s.title, ...Object.values(i18n(s.subtitle)), ...(s.tags || [])].join(' ').toLowerCase().includes(q));
    wrap.innerHTML = list.map(({ s, i }) => `
      <article class="card" draggable="${q ? 'false' : 'true'}" data-i="${i}">
        <div class="card__thumb" data-thumb="${i}">
          <div class="card__badges">
            <span>${s.id === hero ? '<span class="badge">Fond accueil</span>' : ''}</span>
            <span>${s.published === false ? '<span class="badge badge--draft">Brouillon</span>' : ''}<span class="badge badge--err" data-err="${i}" hidden>Erreur</span></span>
          </div>
        </div>
        <div class="card__body">
          <span class="card__num">${pad(i + 1)}</span>
          <span class="card__name" title="${esc(s.title)}">${esc(s.title || 'Sans titre')}</span>
          <div class="card__acts">
            <button class="icon-btn ${s.featured ? 'is-on' : ''}" data-act="star" title="Mettre en avant sur l'accueil">${ICONS.star}</button>
            <button class="icon-btn" data-act="pub" title="${s.published === false ? 'Publier' : 'Passer en brouillon'}">${s.published === false ? ICONS.eyeOff : ICONS.eye}</button>
            <button class="icon-btn" data-act="dup" title="Dupliquer">${ICONS.dup}</button>
            ${q ? '' : `<span class="icon-btn card__drag" title="Glisser pour réordonner">${ICONS.drag}</span>`}
          </div>
        </div>
      </article>`).join('') + (q ? '' : '<button class="card card--new" id="newCard">+ Ajouter un shader</button>');
    if (!list.length && q) wrap.innerHTML = '<p class="empty">Aucun résultat.</p>';

    list.forEach(({ s, i }) => {
      const el = $(`[data-thumb="${i}"]`, wrap);
      if (!thumbs.supported) { el.style.background = s.color || '#333'; return; }
      thumbs.add({
        el, key: 's' + s.id + ':' + hash(s.code), code: s.code, channels: s.channels || [],
        onCompile(r) { const b = $(`[data-err="${i}"]`); if (b) b.hidden = r.ok; }
      });
      const known = thumbs.programs.get('s' + s.id + ':' + hash(s.code));
      if (known) $(`[data-err="${i}"]`, wrap).hidden = known.ok;
    });
    $('#newCard')?.addEventListener('click', () => openEditor(null));
  }
  function hash(str) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return h.toString(36); }

  $('#search').addEventListener('input', renderCards);
  $('#newBtn').addEventListener('click', () => openEditor(null));

  $('#cards').addEventListener('click', e => {
    const card = e.target.closest('.card[data-i]');
    if (!card) return;
    const i = +card.dataset.i, s = st.data.shaders[i];
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (e.target.closest('.card__drag')) return;
    if (act === 'star') { s.featured = !s.featured; renderCards(); markDirty(); return; }
    if (act === 'pub') { s.published = s.published === false; renderCards(); markDirty(); return; }
    if (act === 'dup') {
      const c = clone(s); c.id = uid(); c.title = s.title + ' (copie)'; c.slug = uniqueSlug(slugify(c.title)); c.featured = false; c.published = false;
      st.data.shaders.splice(i + 1, 0, c); renderCards(); markDirty(); toast('Shader dupliqué (en brouillon)'); return;
    }
    openEditor(i);
  });

  // Glisser-déposer
  let dragI = null;
  const cardsEl = $('#cards');
  cardsEl.addEventListener('dragstart', e => {
    const c = e.target.closest('.card[data-i]'); if (!c) return;
    dragI = +c.dataset.i; c.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragI));
  });
  cardsEl.addEventListener('dragover', e => {
    const c = e.target.closest('.card[data-i]'); if (dragI === null || !c) return;
    e.preventDefault();
    $$('.drop-before, .drop-after', cardsEl).forEach(x => x.classList.remove('drop-before', 'drop-after'));
    const r = c.getBoundingClientRect();
    c.classList.add(e.clientX < r.left + r.width / 2 ? 'drop-before' : 'drop-after');
  });
  cardsEl.addEventListener('drop', e => {
    const c = e.target.closest('.card[data-i]'); if (dragI === null || !c) return;
    e.preventDefault();
    let to = +c.dataset.i;
    if (c.classList.contains('drop-after')) to++;
    const [m] = st.data.shaders.splice(dragI, 1);
    if (dragI < to) to--;
    st.data.shaders.splice(to, 0, m);
    dragI = null; renderCards(); markDirty();
  });
  cardsEl.addEventListener('dragend', () => { dragI = null; $$('.dragging, .drop-before, .drop-after', cardsEl).forEach(x => x.classList.remove('dragging', 'drop-before', 'drop-after')); });

  function uniqueSlug(base, exceptId) {
    let s = base, n = 2;
    while (st.data.shaders.some(x => x.slug === s && x.id !== exceptId)) s = `${base}-${n++}`;
    return s;
  }

  // ------------------------------------------------------------ éditeur
  const ed = { i: null, s: null, view: null, ver: 0, key: null, lastOk: true, slugAuto: false, initial: '' };
  const codeEl = $('#edCode'), gutter = $('#edGutter');

  function openEditor(i, preset) {
    const isNew = i === null;
    ed.i = i;
    ed.s = isNew ? Object.assign({
      id: uid(), slug: '', title: '', subtitle: '', description: '', tags: [], year: new Date().getFullYear(),
      code: DEFAULT_CODE, shadertoyUrl: '', author: '', featured: false, published: true,
      channels: ['noise', 'noise', 'noise', 'noise'], color: '#8a7dff', createdAt: new Date().toISOString()
    }, preset || {}) : clone(st.data.shaders[i]);
    ed.s.channels = (ed.s.channels || []).concat(['noise', 'noise', 'noise', 'noise']).slice(0, 4);
    ed.s.subtitle = i18n(ed.s.subtitle);
    ed.s.description = i18n(ed.s.description);
    ed.slugAuto = isNew || !ed.s.slug;
    ed.initial = JSON.stringify(ed.s);
    $('#edDelete').hidden = isNew;
    $('#editor').hidden = false;
    document.body.style.overflow = 'hidden';
    mode = 'editor';
    buildEdForm();
    codeEl.value = ed.s.code;
    updateGutter([]);
    edStage.clear();
    ed.view = edStage.supported ? edStage.add({ el: $('#edCanvas'), key: '', code: '', channels: ed.s.channels }) : null;
    compileNow();
    codeEl.scrollTop = 0;
    $('#edName').textContent = ed.s.title || 'Nouveau shader';
  }

  function closeEditor(force) {
    syncFromForm();
    if (!force && JSON.stringify(ed.s) !== ed.initial && !confirm('Fermer sans valider les modifications de ce shader ?')) return;
    $('#editor').hidden = true;
    document.body.style.overflow = '';
    edStage.clear();
    if (ed.key) edStage.dispose(ed.key);
    ed.view = null; ed.key = null;
    mode = 'app';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  }

  function applyEditor() {
    syncFromForm();
    const s = ed.s;
    if (!s.title.trim()) { toast('Donnez un titre au shader', true); $('[name=title]', $('#edForm')).focus(); return false; }
    if (!ed.lastOk && !confirm('Le code contient des erreurs de compilation. Valider quand même ?')) return false;
    s.slug = uniqueSlug(slugify(s.slug || s.title), s.id);
    if (ed.i === null) st.data.shaders.unshift(s); else st.data.shaders[ed.i] = s;
    if (ed.hero) st.data.settings.heroShaderId = s.id;
    else if (st.data.settings.heroShaderId === s.id) st.data.settings.heroShaderId = '';
    closeEditor(true);
    renderCards(); renderSettings(); markDirty();
    toast('Shader validé — pensez à enregistrer');
    return true;
  }

  function buildEdForm() {
    const s = ed.s;
    const isHero = st.data.settings.heroShaderId === s.id;
    const chOpt = v => ['noise', 'none'].includes(v) ? v : 'url';
    $('#edForm').innerHTML = `
      <div class="grid2">
        <label class="field"><span>Titre</span><input name="title" value="${esc(s.title)}" placeholder="Ex : Liquid Chrome"></label>
        <label class="field"><span>Adresse (slug)</span><input name="slug" value="${esc(s.slug)}" placeholder="auto"><small>/work/<b data-slug>${esc(s.slug || slugify(s.title))}</b></small></label>
      </div>
      <div class="field"><span>Sous-titre</span><div class="grid2">
        ${LANGS.map(([l, n]) => `<label class="field i18n"><span>${n}</span><input name="subtitle_${l}" value="${esc(s.subtitle[l])}" placeholder="${l === 'en' ? 'A short phrase' : 'En kort setning'}"></label>`).join('')}
      </div></div>
      <div class="field"><span>Description <small>(*mot* = italique)</small></span><div class="grid2">
        ${LANGS.map(([l, n]) => `<label class="field i18n"><span>${n}</span><textarea name="description_${l}" rows="5">${esc(s.description[l])}</textarea></label>`).join('')}
      </div></div>
      <div class="grid3">
        <label class="field"><span>Tags (virgules)</span><input name="tags" value="${esc((s.tags || []).join(', '))}" placeholder="3D, Raymarching"></label>
        <label class="field"><span>Année</span><input name="year" type="number" value="${esc(s.year)}"></label>
        <label class="field"><span>Auteur</span><input name="author" value="${esc(s.author)}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Lien Shadertoy</span><input name="shadertoyUrl" type="url" value="${esc(s.shadertoyUrl)}" placeholder="https://www.shadertoy.com/view/…"></label>
        <label class="field"><span>Couleur de secours</span><div class="inline"><input type="color" name="color" value="${esc(s.color || '#8a7dff')}"><small>si WebGL indisponible</small></div></label>
      </div>
      <div class="field"><span>Textures iChannel0 – 3</span>
        <div class="channels">
          ${s.channels.map((c, k) => `
            <div class="field">
              <select name="ch${k}">
                <option value="noise" ${chOpt(c) === 'noise' ? 'selected' : ''}>iChannel${k} · Bruit RGBA</option>
                <option value="none" ${chOpt(c) === 'none' ? 'selected' : ''}>iChannel${k} · Noir</option>
                <option value="url" ${chOpt(c) === 'url' ? 'selected' : ''}>iChannel${k} · Image (URL)</option>
              </select>
              <input name="chu${k}" placeholder="/images/texture.jpg ou https://…" value="${chOpt(c) === 'url' ? esc(c) : ''}" ${chOpt(c) === 'url' ? '' : 'hidden'}>
            </div>`).join('')}
        </div>
      </div>
      <div class="inline" style="gap:1.6rem;flex-wrap:wrap">
        <label class="switch"><input type="checkbox" name="published" ${s.published !== false ? 'checked' : ''}> Publié</label>
        <label class="switch"><input type="checkbox" name="featured" ${s.featured ? 'checked' : ''}> Mis en avant</label>
        <label class="switch"><input type="checkbox" name="hero" ${isHero ? 'checked' : ''}> Fond de l'accueil</label>
      </div>`;
  }

  function syncFromForm() {
    if (!ed.s) return;
    const f = $('#edForm'), s = ed.s, v = n => f.elements[n]?.value ?? '';
    if (!f.elements.title) return;
    s.title = v('title').trim();
    s.slug = v('slug').trim() ? slugify(v('slug')) : (s.title ? slugify(s.title) : '');
    s.subtitle = { en: v('subtitle_en').trim(), no: v('subtitle_no').trim() };
    s.description = { en: v('description_en'), no: v('description_no') };
    s.tags = v('tags').split(',').map(t => t.trim()).filter(Boolean);
    s.year = parseInt(v('year'), 10) || '';
    s.author = v('author').trim();
    s.shadertoyUrl = v('shadertoyUrl').trim();
    s.color = v('color');
    s.published = f.elements.published.checked;
    s.featured = f.elements.featured.checked;
    s.channels = [0, 1, 2, 3].map(k => { const o = v('ch' + k); return o === 'url' ? (v('chu' + k).trim() || 'noise') : o; });
    s.code = codeEl.value;
    ed.hero = f.elements.hero.checked;
  }

  $('#edForm').addEventListener('input', e => {
    const f = $('#edForm');
    if (e.target.name === 'slug') ed.slugAuto = !e.target.value;
    if (e.target.name === 'title') {
      $('#edName').textContent = e.target.value || 'Nouveau shader';
      if (ed.slugAuto) f.elements.slug.value = '';
    }
    if (/^ch\d$/.test(e.target.name)) f.elements['chu' + e.target.name[2]].hidden = e.target.value !== 'url';
    $('[data-slug]', f).textContent = slugify(f.elements.slug.value || f.elements.title.value);
    if (/^chu?\d$/.test(e.target.name) && ed.view) { syncFromForm(); ed.view.channels = ed.s.channels; }
  });
  $('#edForm').addEventListener('submit', e => e.preventDefault());

  // ---- compilation
  let compT;
  function compileNow() {
    if (!edStage.supported) { setStatus('err', 'WebGL2 indisponible'); return; }
    const code = codeEl.value;
    const key = 'ed' + (++ed.ver);
    const r = edStage.compile(key, code);
    if (r.ok) {
      if (ed.key) edStage.dispose(ed.key);
      ed.key = key;
      ed.view.key = key; ed.view.code = code;
      ed.lastOk = true;
      setStatus('ok', 'Compilé');
      $('#edErrors').innerHTML = '';
      updateGutter([]);
    } else {
      edStage.dispose(key);
      ed.lastOk = false;
      setStatus('err', r.errors.length + ' erreur' + (r.errors.length > 1 ? 's' : ''));
      $('#edErrors').innerHTML = r.errors.slice(0, 8).map(er => `<button class="err-line" data-line="${er.line}"><b>${er.line ? 'L' + er.line : '!'}</b>${esc(er.message)}</button>`).join('');
      updateGutter(r.errors.map(e => e.line));
    }
  }
  function setStatus(cls, txt) { const s = $('#edStatus'); s.className = 'status ' + cls; s.textContent = txt; }
  function updateGutter(errLines) {
    const n = codeEl.value.split('\n').length, set = new Set(errLines);
    let h = '';
    for (let i = 1; i <= n; i++) h += set.has(i) ? `<span class="e">${i}</span>\n` : i + '\n';
    gutter.innerHTML = h;
    gutter.scrollTop = codeEl.scrollTop;
  }
  codeEl.addEventListener('input', () => {
    setStatus('wait', '…');
    updateGutter([]);
    clearTimeout(compT);
    compT = setTimeout(compileNow, 450);
  });
  codeEl.addEventListener('scroll', () => { gutter.scrollTop = codeEl.scrollTop; });
  codeEl.addEventListener('keydown', e => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const { selectionStart: a, selectionEnd: b, value } = codeEl;
      if (a !== b && value.slice(a, b).includes('\n')) {
        // indentation de bloc
        const ls = value.lastIndexOf('\n', a - 1) + 1;
        const block = value.slice(ls, b);
        const nb = e.shiftKey ? block.replace(/^( {1,4}|\t)/gm, '') : block.replace(/^/gm, '    ');
        codeEl.setRangeText(nb, ls, b, 'select');
      } else if (!e.shiftKey) codeEl.setRangeText('    ', a, b, 'end');
      codeEl.dispatchEvent(new Event('input'));
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); clearTimeout(compT); compileNow();
    } else if (e.key === 'Enter') {
      // conserve l'indentation
      e.preventDefault();
      const a = codeEl.selectionStart, v = codeEl.value;
      const ls = v.lastIndexOf('\n', a - 1) + 1;
      let ind = (v.slice(ls, a).match(/^\s*/) || [''])[0];
      if (/\{\s*$/.test(v.slice(ls, a))) ind += '    ';
      codeEl.setRangeText('\n' + ind, a, codeEl.selectionEnd, 'end');
      codeEl.dispatchEvent(new Event('input'));
    }
  });
  $('#edErrors').addEventListener('click', e => {
    const b = e.target.closest('[data-line]'); if (!b) return;
    const line = +b.dataset.line; if (!line) return;
    const lines = codeEl.value.split('\n');
    const pos = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    codeEl.focus();
    codeEl.setSelectionRange(pos, pos + (lines[line - 1] || '').length);
    codeEl.scrollTop = Math.max(0, (line - 6) * parseFloat(getComputedStyle(codeEl).lineHeight));
  });

  // ---- contrôles aperçu
  $('#edPause').addEventListener('click', e => { if (!ed.view) return; ed.view.paused = !ed.view.paused; e.target.textContent = ed.view.paused ? 'Lecture' : 'Pause'; });
  $('#edRestart').addEventListener('click', () => { if (ed.view) { ed.view.time = 0; ed.view.frame = 0; } });
  $('#edRatio').addEventListener('change', e => { $('#edPreviewWrap').style.aspectRatio = e.target.value; });
  $('#edFull').addEventListener('click', () => { const w = $('#edPreviewWrap'); document.fullscreenElement ? document.exitFullscreen() : w.requestFullscreen?.(); });
  $('#edClose').addEventListener('click', () => closeEditor());
  $('#edApply').addEventListener('click', applyEditor);
  $('#edDelete').addEventListener('click', () => {
    if (ed.i === null || !confirm(`Supprimer définitivement « ${ed.s.title} » ?`)) return;
    const [rm] = st.data.shaders.splice(ed.i, 1);
    if (st.data.settings.heroShaderId === rm.id) st.data.settings.heroShaderId = st.data.shaders[0]?.id || '';
    closeEditor(true); renderCards(); renderSettings(); markDirty();
    toast('Shader supprimé — pensez à enregistrer');
  });

  // ------------------------------------------------------------ import Shadertoy
  const dlg = $('#importDlg');
  $('#importBtn').addEventListener('click', () => {
    dlg.querySelector('[name=key]').value = localStorage.getItem('stKey') || '';
    $('#importMsg').textContent = '';
    dlg.showModal();
  });
  $('#importGo').addEventListener('click', async e => {
    e.preventDefault();
    const f = dlg.querySelector('form'), msg = $('#importMsg');
    const raw = f.id.value.trim(), key = f.key.value.trim();
    const id = (raw.match(/view\/([A-Za-z0-9]+)/) || [, raw])[1];
    if (!id || !key) { msg.className = 'msg err'; msg.textContent = 'ID et clé requis.'; return; }
    localStorage.setItem('stKey', key);
    msg.className = 'msg'; msg.textContent = 'Import en cours…';
    try {
      const j = await api('/api/shadertoy?id=' + encodeURIComponent(id) + '&key=' + encodeURIComponent(key));
      const sh = j.Shader, passes = sh.renderpass || [];
      const img = passes.find(p => p.type === 'image');
      const common = passes.find(p => p.type === 'common');
      const buffers = passes.filter(p => p.type === 'buffer' || p.type === 'cubemap');
      if (!img) throw new Error('Pas de passe Image');
      const channels = ['noise', 'noise', 'noise', 'noise'];
      (img.inputs || []).forEach(inp => {
        const k = inp.channel ?? inp.id; if (k == null || k > 3) return;
        const src = inp.src || inp.filepath;
        if ((inp.ctype || inp.type) === 'texture' && src) channels[k] = src.startsWith('http') ? src : 'https://www.shadertoy.com' + src;
      });
      const desc = String(sh.info.description || '').replace(/<[^>]+>/g, '').replace(/\[\/?[a-z]+[^\]]*\]/gi, '').trim();
      dlg.close();
      openEditor(null, {
        title: sh.info.name, slug: '', description: desc, tags: (sh.info.tags || []).slice(0, 5),
        author: sh.info.username || '', shadertoyUrl: 'https://www.shadertoy.com/view/' + sh.info.id,
        code: (common ? '// ---- Common ----\n' + common.code + '\n// ---- Image ----\n' : '') + img.code,
        channels, year: sh.info.date ? new Date(+sh.info.date * 1000).getFullYear() : new Date().getFullYear()
      });
      if (buffers.length) toast(`Attention : ce shader utilise ${buffers.length} buffer(s), seule la passe Image est rendue.`, true);
    } catch (ex) {
      msg.className = 'msg err'; msg.textContent = ex.message;
    }
  });

  // ------------------------------------------------------------ réglages
  function renderSettings() {
    const S = st.data.settings;
    const shaderOpts = st.data.shaders.map(s => `<option value="${esc(s.id)}" ${S.heroShaderId === s.id ? 'selected' : ''}>${esc(s.title)}</option>`).join('');
    const BI = new Set(['tagline', 'heroTitle', 'heroSubtitle', 'introText', 'marqueeText', 'aboutTitle', 'aboutText', 'aboutSkills', 'contactTitle']);
    const F = (key, label, opts = {}) => {
      const val = S[key] ?? '';
      const hint = opts.hint ? `<small>${opts.hint}</small>` : '';
      if (BI.has(key)) {
        const o = i18n(val);
        const one = l => {
          const x = Array.isArray(o[l]) ? o[l].join('\n') : (o[l] ?? '');
          return opts.area
            ? `<textarea data-k="${key}" data-lang="${l}" rows="${opts.rows || 3}">${esc(x)}</textarea>`
            : `<input data-k="${key}" data-lang="${l}" value="${esc(x)}">`;
        };
        return `<div class="field"><span>${label}</span><div class="grid2">${LANGS.map(([l, n]) => `<label class="field i18n"><span>${n}</span>${one(l)}</label>`).join('')}</div>${hint}</div>`;
      }
      if (opts.area) return `<label class="field"><span>${label}</span><textarea data-k="${key}" rows="${opts.rows || 3}">${esc(Array.isArray(val) ? val.join('\n') : val)}</textarea>${hint}</label>`;
      return `<label class="field"><span>${label}</span><input data-k="${key}" type="${opts.type || 'text'}" value="${esc(val)}" placeholder="${esc(opts.ph || '')}">${hint}</label>`;
    };
    $('#settingsForm').innerHTML = `
      <div class="panel">
        <h3>Identité<small>Nom, logo et couleur d'accent.</small></h3>
        <div class="grid3">
          ${F('siteName', 'Nom du site')}
          ${F('logoText', 'Texte du logo')}
          <label class="field"><span>Couleur d'accent</span><div class="inline"><input type="color" data-k="accent" value="${esc(S.accent || '#d4ff3a')}"><input data-k="accent" value="${esc(S.accent || '#d4ff3a')}"></div></label>
        </div>
        ${F('tagline', 'Accroche (au-dessus du titre)')}
        ${F('footerText', 'Texte du pied de page')}
      </div>
      <div class="panel">
        <h3>Accueil<small>Le grand écran d'ouverture et le manifeste.</small></h3>
        <label class="field"><span>Shader de fond (hero)</span><select data-k="heroShaderId"><option value="">— Premier de la liste —</option>${shaderOpts}</select></label>
        ${F('heroTitle', 'Grand titre', { area: true, rows: 3, hint: 'Une ligne = une ligne à l\'écran. Entourez un mot d\'astérisques pour l\'italique : *computed*' })}
        ${F('heroSubtitle', 'Sous-titre', { area: true, rows: 2 })}
        ${F('introText', 'Manifeste (révélé mot par mot au scroll)', { area: true, rows: 4 })}
        ${F('marqueeText', 'Bandeau défilant', { hint: 'Le caractère · devient une étoile ✦' })}
      </div>
      <div class="panel">
        <h3>À propos</h3>
        ${F('aboutTitle', 'Titre', { area: true, rows: 2, hint: '*mot* = italique' })}
        ${F('aboutText', 'Texte', { area: true, rows: 6, hint: 'Ligne vide = nouveau paragraphe' })}
        ${F('aboutSkills', 'Savoir-faire (un par ligne)', { area: true, rows: 5 })}
      </div>
      <div class="panel">
        <h3>Contact & réseaux</h3>
        ${F('contactTitle', 'Titre de contact', { area: true, rows: 2 })}
        ${F('contactEmail', 'E-mail', { type: 'email' })}
        <div class="field"><span>Réseaux sociaux</span>
          <div class="socials" id="socials">
            ${(S.socials || []).map((x, k) => `<div class="social"><input data-soc="${k}" data-f="label" value="${esc(x.label)}" placeholder="Nom"><input data-soc="${k}" data-f="url" value="${esc(x.url)}" placeholder="https://"><button type="button" class="btn btn--ghost btn--sm" data-socdel="${k}">Retirer</button></div>`).join('')}
          </div>
          <div><button type="button" class="btn btn--ghost btn--sm" id="socAdd">+ Ajouter un réseau</button></div>
        </div>
      </div>
      <div class="panel">
        <h3>Performance<small>Résolution de rendu des shaders sur le site (baissez si la page saccade).</small></h3>
        <div class="inline"><input type="range" min="0.4" max="1" step="0.05" data-k="quality" value="${esc(S.quality ?? 0.85)}"><span class="mono" id="qVal">${Math.round((S.quality ?? 0.85) * 100)}%</span></div>
      </div>`;
  }
  $('#settingsForm').addEventListener('input', e => {
    const S = st.data.settings, t = e.target;
    if (t.dataset.k) {
      const k = t.dataset.k;
      let v = t.value;
      if (k === 'aboutSkills') v = v.split('\n').map(x => x.trim()).filter(Boolean);
      if (k === 'quality') { v = parseFloat(v); $('#qVal').textContent = Math.round(v * 100) + '%'; }
      if (t.dataset.lang) { const o = isObj(S[k]) ? S[k] : { en: S[k] ?? '', no: '' }; o[t.dataset.lang] = v; S[k] = o; }
      else S[k] = v;
      if (k === 'accent') {
        $$('[data-k="accent"]').forEach(x => { if (x !== t) x.value = v; });
        document.documentElement.style.setProperty('--accent', v);
      }
      if (k === 'heroShaderId') renderCards();
    }
    if (t.dataset.soc) S.socials[+t.dataset.soc][t.dataset.f] = t.value;
    markDirty();
  });
  $('#settingsForm').addEventListener('click', e => {
    const S = st.data.settings;
    if (e.target.id === 'socAdd') { (S.socials = S.socials || []).push({ label: '', url: '' }); renderSettings(); markDirty(); }
    if (e.target.dataset.socdel) { S.socials.splice(+e.target.dataset.socdel, 1); renderSettings(); markDirty(); }
  });

  // ------------------------------------------------------------ sécurité
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, m = $('#pwMsg');
    try {
      await api('/api/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } });
      m.className = 'msg ok'; m.textContent = 'Mot de passe modifié ✓';
      f.reset(); st.defaultPassword = false; $('#pwBanner').hidden = true;
    } catch (ex) { m.className = 'msg err'; m.textContent = ex.message; }
  });
  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(st.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `shaders-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#importFile').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!d.settings || !Array.isArray(d.shaders)) throw new Error('Fichier non reconnu');
      if (!confirm(`Remplacer le contenu actuel par ce fichier (${d.shaders.length} shaders) ? Vous pourrez encore annuler avant d'enregistrer.`)) return;
      st.data = d; renderCards(); renderSettings(); markDirty();
      toast('Import chargé — cliquez sur Enregistrer pour publier');
    } catch (ex) { toast(ex.message, true); }
    e.target.value = '';
  });
  async function loadBackups() {
    try {
      const list = await api('/api/backups');
      $('#backups').innerHTML = list.length ? list.map(f => {
        const m = f.match(/site-(\d{4})-(\d\d)-(\d\d)T(\d\d)-(\d\d)-(\d\d)/);
        const label = m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`).toLocaleString('fr-FR') : f;
        return `<li><span>${esc(label)}</span><button class="btn btn--ghost btn--sm" data-restore="${esc(f)}">Restaurer</button></li>`;
      }).join('') : '<li><span>Aucune sauvegarde pour l\'instant.</span></li>';
    } catch { }
  }
  $('#backups').addEventListener('click', async e => {
    const f = e.target.dataset.restore; if (!f) return;
    if (!confirm('Restaurer cette version ? L\'état actuel sera lui-même sauvegardé.')) return;
    try { await api('/api/restore', { method: 'POST', body: { file: f } }); await load(); loadBackups(); toast('Version restaurée ✓'); }
    catch (ex) { toast(ex.message, true); }
  });

  // ------------------------------------------------------------ global
  $('#save').addEventListener('click', save);
  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (mode === 'editor') { if (applyEditor()) save(); }
      else if (mode === 'app') save();
    }
    if (e.key === 'Escape' && mode === 'editor' && !document.fullscreenElement && !dlg.open) closeEditor();
  });
  addEventListener('beforeunload', e => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

  // Démarrage
  (async () => {
    try {
      const me = await api('/api/me', { noRedirect: true });
      st.defaultPassword = me.defaultPassword;
      if (me.authed) enterApp(); else showLogin();
    } catch {
      showLogin();
      $('.login__err').textContent = 'Serveur injoignable — lancez « node server.js ».';
    }
  })();
})();

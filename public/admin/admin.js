/* ==========================================================================
   MetaGLSL admin — shaders, media, content, publication, security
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
  const en = v => (v && typeof v === 'object' && !Array.isArray(v)) ? (v.en ?? '') : (v ?? '');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

  // ------------------------------------------------------------ language (5.4)
  let lang = localStorage.getItem('adminLang') || 'fr';
  const t = s => lang === 'en' ? (EN[s] ?? s) : (FR_ERRORS[s] ?? s);
  function translateDOM(root = document) {
    $$('[data-t]', root).forEach(el => { el.textContent = t(el.dataset.t); });
    $$('[data-t-ph]', root).forEach(el => { el.placeholder = t(el.dataset.tPh); });
    $$('[data-t-title]', root).forEach(el => { el.title = t(el.dataset.tTitle); });
    document.documentElement.lang = lang;
    $$('[data-lang-toggle]').forEach(b => { b.textContent = lang === 'fr' ? 'English' : 'Français'; });
  }
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-lang-toggle]')) return;
    lang = lang === 'fr' ? 'en' : 'fr';
    localStorage.setItem('adminLang', lang);
    translateDOM();
    if (st.user) $('#whoami').textContent = `${st.user.name} · ${st.user.role === 'admin' ? t('administrateur') : t('éditeur')}`;
    if (st.data) { setTab(st.tab); renderCards(); renderSettings(); renderMedia(); renderSecurity(); if (mode === 'editor') { buildEdForm(); renderPassUI(); } }
  });

  const DEFAULT_CODE = `// New shader — paste the code from Shadertoy's "Image" tab here
void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 uv = fragCoord / iResolution.xy;
    vec3 col = 0.5 + 0.5 * cos(iTime + uv.xyx + vec3(0.0, 2.0, 4.0));
    fragColor = vec4(col, 1.0);
}
`;
  const TEMPLATES = {
    common: '// Common: shared functions and #defines, prepended to every pass\n\n',
    buffer: n => `// Buffer ${n} — reads its own previous frame through iChannel0
void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 uv = fragCoord / iResolution.xy;
    vec4 prev = texture(iChannel0, uv);
    fragColor = mix(prev, vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0), 0.05);
}
`,
    sound: `// Sound: returns the stereo sample (left, right) at a given time
vec2 mainSound(int samp, float time)
{
    return vec2(sin(6.2831 * 440.0 * time) * exp(-3.0 * fract(time)) * 0.2);
}
`
  };
  const ICONS = {
    star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/></svg>',
    dup: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    drag: '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>'
  };

  // ------------------------------------------------------------ API (CSRF, L.2)
  let csrf = '';
  async function api(path, opts = {}) {
    const method = opts.method || 'GET';
    const headers = {};
    if (opts.body) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
    const r = await fetch(path, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
    let j = null;
    try { j = await r.json(); } catch { }
    if (!r.ok) {
      if (r.status === 401 && !opts.noRedirect) showLogin();
      const err = new Error((j && j.error) || t('Erreur') + ' ' + r.status);
      err.data = j; err.status = r.status;
      throw err;
    }
    return j;
  }

  let toastT;
  function toast(msg, err) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.toggle('err', !!err);
    el.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('is-on'), 3200);
  }

  // ------------------------------------------------------------ state, undo / redo (5.8), autosave (1.2)
  const st = { data: null, saved: '', tab: 'shaders', user: null, defaultPassword: false, uploads: [] };
  const hist = { stack: [], i: -1, lock: false };
  const isDirty = () => st.data && JSON.stringify(st.data) !== st.saved;
  let snapT;
  // updatedAt is set by the server at each save: it is not an editing step
  const snapStr = () => JSON.stringify({ ...st.data, updatedAt: undefined });
  function snap() {
    if (hist.lock || !st.data) return;
    const s = snapStr();
    if (hist.stack[hist.i] === s) return;
    hist.stack = hist.stack.slice(0, hist.i + 1);
    hist.stack.push(s);
    if (hist.stack.length > 120) hist.stack.shift();
    hist.i = hist.stack.length - 1;
    updUndo();
  }
  function updUndo() { $('#undoBtn').disabled = hist.i <= 0; $('#redoBtn').disabled = hist.i >= hist.stack.length - 1; }
  function restoreSnap(i) {
    if (i < 0 || i >= hist.stack.length) return;
    hist.lock = true;
    hist.i = i;
    const updatedAt = st.data.updatedAt;
    st.data = JSON.parse(hist.stack[i]);
    st.data.updatedAt = updatedAt;
    renderCards(); renderSettings(); markDirty(false);
    hist.lock = false;
    updUndo();
  }
  const undo = () => { clearTimeout(snapT); snap(); restoreSnap(hist.i - 1); };
  const redo = () => restoreSnap(hist.i + 1);
  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);

  function markDirty(record = true) {
    const d = isDirty();
    $('#dirty').classList.toggle('is-on', d);
    $('#save').disabled = !d;
    $('[data-count]').textContent = st.data.shaders.length;
    $('[data-site-name]').textContent = st.data.settings.siteName || 'MetaGLSL';
    if (record) { clearTimeout(snapT); snapT = setTimeout(snap, 350); }
    if (d) localStorage.setItem('metaglsl-unsaved', JSON.stringify({ at: Date.now(), base: st.saved.length, data: st.data }));
    else localStorage.removeItem('metaglsl-unsaved');
    return d;
  }

  async function load() {
    st.data = await api('/api/admin/site');
    st.data.settings = st.data.settings || {};
    st.data.shaders = st.data.shaders || [];
    st.saved = JSON.stringify(st.data);
    hist.stack = [snapStr()]; hist.i = 0; updUndo();
    document.documentElement.style.setProperty('--accent', st.data.settings.accent || '#d4ff3a');
    markDirty(false);
    renderCards();
    renderSettings();
    loadUploads();
    // unsaved work from a previous session (crash, closed tab)
    try {
      const u = JSON.parse(localStorage.getItem('metaglsl-unsaved') || 'null');
      if (u && JSON.stringify(u.data) !== st.saved) offerRestore(t('Des modifications non enregistrées du') + ' ' + new Date(u.at).toLocaleString(lang) + ' ' + t('ont été retrouvées.'), () => { st.data = u.data; renderCards(); renderSettings(); markDirty(); });
    } catch { }
    try {
      const d = JSON.parse(localStorage.getItem('metaglsl-draft') || 'null');
      if (d && d.s && !st.data.shaders.some(s => s.id === d.s.id)) offerRestore(t('Un nouveau shader non validé') + ` « ${d.s.title || t('Sans titre')} » ` + t('a été retrouvé.'), () => openEditor(null, d.s));
    } catch { }
  }
  function offerRestore(text, yes) {
    $('#restoreText').textContent = text;
    $('#restoreBanner').hidden = false;
    $('#restoreYes').onclick = () => { $('#restoreBanner').hidden = true; yes(); };
    $('#restoreNo').onclick = () => { $('#restoreBanner').hidden = true; localStorage.removeItem('metaglsl-unsaved'); localStorage.removeItem('metaglsl-draft'); };
  }

  async function save() {
    if (!isDirty()) return true;
    const btn = $('#save');
    btn.disabled = true;
    try {
      const r = await api('/api/site', { method: 'PUT', body: st.data });
      st.data.updatedAt = r.updatedAt;
      st.saved = JSON.stringify(st.data);
      markDirty(false);
      toast(t('Enregistré ✓'));
      if (st.tab === 'security') loadBackups();
      return true;
    } catch (e) {
      toast(e.data && e.data.errors ? e.data.errors.slice(0, 2).join(' · ') : e.message, true);
      markDirty(false);
      return false;
    }
  }

  // ------------------------------------------------------------ WebGL stages
  const thumbs = new ShaderStage($('#thumbs'), { fixed: true, maxDpr: 1, scale: 0.75, budget: 12, clearColor: [12 / 255, 12 / 255, 14 / 255, 1] });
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
  const shaderSpec = s => ({ code: s.code || '', common: s.common || '', buffers: s.buffers || [], channels: s.channels || [], params: s.params || null });

  // ------------------------------------------------------------ login (2FA)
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
        if (s && loginStage.supported) loginStage.add({ el: $('#loginBg'), key: 'bg', ...shaderSpec(s) });
      } catch { }
    }
    setTimeout(() => $('#login [name=password]').focus(), 50);
  }
  $('#login form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, err = $('.login__err');
    err.textContent = '';
    try {
      const r = await api('/api/login', { method: 'POST', body: { username: f.username.value.trim().toLowerCase(), password: f.password.value, code: f.code.value }, noRedirect: true });
      csrf = r.csrf; st.user = r.user; st.defaultPassword = r.defaultPassword;
      f.password.value = ''; f.code.value = ''; $('#codeField').hidden = true;
      enterApp();
    } catch (ex) {
      if (ex.data && ex.data.need2fa) { $('#codeField').hidden = false; f.code.focus(); }
      err.textContent = t(ex.message);
      f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
    }
  });
  $('#logout').addEventListener('click', async () => {
    if (isDirty() && !confirm(t('Des modifications ne sont pas enregistrées. Se déconnecter quand même ?'))) return;
    await api('/api/logout', { method: 'POST' }).catch(() => { });
    st.saved = JSON.stringify(st.data);
    localStorage.removeItem('metaglsl-unsaved');
    showLogin();
  });

  async function enterApp() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    if (loginStage) loginStage.clear();
    mode = 'app';
    $('#pwBanner').hidden = !st.defaultPassword;
    $('#whoami').textContent = `${st.user.name} · ${st.user.role === 'admin' ? t('administrateur') : t('éditeur')}`;
    document.body.classList.toggle('role-editor', st.user.role !== 'admin');
    await load();
    setTab(st.tab);
  }

  // ------------------------------------------------------------ tabs
  const TABS = {
    shaders: ['Shaders', 'Ajoutez, modifiez, réordonnez vos shaders Shadertoy.'],
    media: ['Médias', 'Images et sons utilisés comme textures, musiques ou couvertures.'],
    settings: ['Contenu du site', 'Tous les textes, couleurs et réglages de la page publique.'],
    publish: ['Publication', 'Mettre le site en ligne sur GitHub Pages en un clic.'],
    security: ['Sécurité & sauvegardes', 'Mot de passe, double authentification, comptes, export et restauration.']
  };
  function setTab(tab) {
    if (st.user && st.user.role !== 'admin' && tab === 'publish') tab = 'shaders';
    st.tab = tab;
    $$('.side__nav button').forEach(b => b.classList.toggle('is-active', b.dataset.tab === tab));
    $$('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== tab);
    $('#tabTitle').textContent = t(TABS[tab][0]);
    $('#tabSub').textContent = t(TABS[tab][1]);
    if (tab === 'security') { loadBackups(); renderSecurity(); }
    if (tab === 'media') loadUploads();
    if (tab === 'publish') loadPublish();
    window.scrollTo(0, 0);
  }
  $$('.side__nav button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-goto]'); if (g) setTab(g.dataset.goto);
    const c = e.target.closest('dialog [data-close]'); if (c) c.closest('dialog').close();
  });

  // ------------------------------------------------------------ shader cards
  function hash(str) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return h.toString(36); }
  const fullHash = s => hash((s.code || '') + (s.common || '') + JSON.stringify(s.buffers || []) + JSON.stringify(s.channels || []));
  function renderCards() {
    thumbs.clear();
    const q = $('#search').value.trim().toLowerCase();
    const wrap = $('#cards');
    const hero = st.data.settings.heroShaderId;
    const list = st.data.shaders.map((s, i) => ({ s, i })).filter(({ s }) => !q || [s.title, en(s.subtitle), s.series, ...(s.tags || [])].join(' ').toLowerCase().includes(q));
    wrap.innerHTML = list.map(({ s, i }) => `
      <article class="card" draggable="${q ? 'false' : 'true'}" data-i="${i}" tabindex="0" aria-label="${esc(s.title)}">
        <div class="card__thumb" data-thumb="${i}">
          <div class="card__badges">
            <span>${s.id === hero ? `<span class="badge">${t('Fond accueil')}</span>` : ''}${(s.buffers || []).length ? `<span class="badge">${(s.buffers || []).length + 1} ${t('passes')}</span>` : ''}</span>
            <span>${s.heavy ? `<span class="badge">${t('Lourd')}</span>` : ''}${s.published === false ? `<span class="badge badge--draft">${t('Brouillon')}</span>` : ''}<span class="badge badge--err" data-err="${i}" hidden>${t('Erreur')}</span></span>
          </div>
        </div>
        <div class="card__body">
          <span class="card__num">${pad(i + 1)}</span>
          <span class="card__name" title="${esc(s.title)}">${esc(s.title || t('Sans titre'))}</span>
          <div class="card__acts">
            <button class="icon-btn ${s.featured ? 'is-on' : ''}" data-act="star" title="${t('Mettre en avant sur l\'accueil')}" aria-pressed="${!!s.featured}">${ICONS.star}</button>
            <button class="icon-btn" data-act="pub" title="${s.published === false ? t('Publier') : t('Passer en brouillon')}">${s.published === false ? ICONS.eyeOff : ICONS.eye}</button>
            <button class="icon-btn" data-act="dup" title="${t('Dupliquer')}">${ICONS.dup}</button>
            ${q ? '' : `<span class="icon-btn card__drag" title="${t('Glisser pour réordonner')}">${ICONS.drag}</span>`}
          </div>
        </div>
      </article>`).join('') + (q ? '' : `<button class="card card--new" id="newCard">${t('+ Ajouter un shader')}</button>`);
    if (!list.length && q) wrap.innerHTML = `<p class="empty">${t('Aucun résultat.')}</p>`;
    list.forEach(({ s, i }) => {
      const el = $(`[data-thumb="${i}"]`, wrap);
      if (!thumbs.supported) { el.style.background = s.thumb ? `center/cover url(${s.thumb})` : (s.color || '#333'); return; }
      const key = 's' + s.id + ':' + fullHash(s);
      thumbs.add({ el, key, ...shaderSpec(s), onCompile(r) { const b = $(`[data-err="${i}"]`); if (b) b.hidden = r.ok; } });
    });
    $('#newCard')?.addEventListener('click', () => openEditor(null));
  }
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
      const c = clone(s); c.id = uid(); c.title = s.title + ' ' + t('(copie)'); c.slug = uniqueSlug(slugify(c.title)); c.featured = false; c.published = false; delete c.thumb;
      st.data.shaders.splice(i + 1, 0, c); renderCards(); markDirty(); toast(t('Shader dupliqué (en brouillon)')); return;
    }
    openEditor(i);
  });
  $('#cards').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.card[data-i]')) openEditor(+e.target.dataset.i); });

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

  // ------------------------------------------------------------ CodeMirror 6 (5.1)
  const CMX = window.CM;
  const GLSL_WORDS = {
    uniform: 'iResolution iTime iTimeDelta iFrame iFrameRate iMouse iDate iSampleRate iChannel0 iChannel1 iChannel2 iChannel3 iChannelResolution iChannelTime fragCoord fragColor',
    fn: 'radians degrees sin cos tan asin acos atan sinh cosh tanh pow exp log exp2 log2 sqrt inversesqrt abs sign floor ceil trunc round fract mod modf min max clamp mix step smoothstep length distance dot cross normalize faceforward reflect refract matrixCompMult outerProduct transpose determinant inverse lessThan greaterThan equal notEqual any all not texture textureLod textureGrad texelFetch textureSize dFdx dFdy fwidth floatBitsToInt intBitsToFloat mainImage mainSound',
    type: 'float int uint bool void vec2 vec3 vec4 ivec2 ivec3 ivec4 uvec2 uvec3 uvec4 bvec2 bvec3 bvec4 mat2 mat3 mat4 sampler2D sampler3D samplerCube',
    kw: 'const uniform in out inout if else for while do break continue return discard struct switch case default highp mediump lowp precision #define #if #ifdef #endif #else'
  };
  const COMPLETIONS = [
    ...GLSL_WORDS.uniform.split(' ').map(label => ({ label, type: 'variable', detail: 'Shadertoy', boost: 2 })),
    ...GLSL_WORDS.fn.split(' ').map(label => ({ label, type: 'function', apply: label.startsWith('main') ? label : undefined })),
    ...GLSL_WORDS.type.split(' ').map(label => ({ label, type: 'type' })),
    ...GLSL_WORDS.kw.split(' ').map(label => ({ label, type: 'keyword' }))
  ];
  function glslComplete(ctx) {
    const w = ctx.matchBefore(/#?[A-Za-z_]\w*/);
    if (!w || (w.from === w.to && !ctx.explicit)) return null;
    const ids = new Set((ctx.state.doc.toString().match(/\b[A-Za-z_]\w{2,}\b/g) || []));
    const extra = [...ids].filter(x => !COMPLETIONS.some(c => c.label === x)).map(label => ({ label, type: 'text', boost: -1 }));
    return { from: w.from, options: [...COMPLETIONS, ...extra], validFor: /^#?\w*$/ };
  }
  const braceFold = CMX ? CMX.foldService.of((state, from, to) => {
    const line = state.doc.sliceString(from, to), i = line.lastIndexOf('{');
    if (i < 0) return null;
    const doc = state.doc.toString();
    let depth = 0;
    for (let p = from + i; p < doc.length; p++) {
      const c = doc[p];
      if (c === '{') depth++;
      else if (c === '}' && --depth === 0) return p > to ? { from: from + i + 1, to: p } : null;
    }
    return null;
  }) : null;
  const cmTheme = CMX && CMX.EditorView.theme({
    '&': { height: '100%', backgroundColor: 'transparent', color: '#e6e3dc', fontSize: '13px' },
    '.cm-content': { fontFamily: 'var(--mono)', caretColor: 'var(--accent)', padding: '12px 0' },
    '.cm-gutters': { backgroundColor: '#0a0a0c', color: 'rgba(255,255,255,.25)', border: 'none', borderRight: '1px solid var(--line)' },
    '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,.03)' },
    '.cm-activeLineGutter': { backgroundColor: 'rgba(255,255,255,.05)', color: '#fff' },
    '&.cm-focused .cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
    '&.cm-focused .cm-selectionBackground, ::selection, .cm-selectionBackground': { backgroundColor: 'rgba(212,255,58,.22) !important' },
    '.cm-tooltip': { backgroundColor: '#17171b', border: '1px solid var(--line2)', borderRadius: '8px' },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'rgba(212,255,58,.2)', color: '#fff' },
    '.cm-panels': { backgroundColor: '#131316', color: 'var(--fg)', borderTop: '1px solid var(--line)' },
    '.cm-panels input, .cm-panels button': { fontSize: '12px' },
    '.cm-searchMatch': { backgroundColor: 'rgba(255,203,107,.25)' },
    '.cm-foldPlaceholder': { backgroundColor: 'rgba(255,255,255,.08)', border: 'none', color: 'var(--accent)' },
    '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy #ff5a5a', textUnderlineOffset: '3px' },
    '.cm-diagnostic-error': { borderLeftColor: '#ff5a5a' }
  }, { dark: true });
  const cmHighlight = CMX && CMX.HighlightStyle.define([
    { tag: CMX.tags.keyword, color: '#c792ea' },
    { tag: [CMX.tags.typeName, CMX.tags.className], color: '#82aaff' },
    { tag: [CMX.tags.comment, CMX.tags.lineComment, CMX.tags.blockComment], color: '#6b6f7a', fontStyle: 'italic' },
    { tag: [CMX.tags.number, CMX.tags.atom, CMX.tags.bool], color: '#f78c6c' },
    { tag: CMX.tags.meta, color: '#89ddff' },
    { tag: CMX.tags.string, color: '#c3e88d' },
    { tag: CMX.tags.standard(CMX.tags.variableName), color: '#ffcb6b' },
    { tag: CMX.tags.operator, color: '#89ddff' }
  ]);
  let cm = null;
  function cmState(doc) {
    return CMX.EditorState.create({
      doc,
      extensions: [
        CMX.lineNumbers(), CMX.highlightActiveLineGutter(), CMX.highlightSpecialChars(), CMX.history(), CMX.foldGutter(), braceFold,
        CMX.drawSelection(), CMX.dropCursor(), CMX.indentOnInput(), CMX.bracketMatching(), CMX.closeBrackets(),
        CMX.autocompletion({ override: [glslComplete] }), CMX.rectangularSelection(), CMX.crosshairCursor(), CMX.highlightActiveLine(),
        CMX.highlightSelectionMatches(), CMX.lintGutter(), CMX.indentUnit.of('    '),
        CMX.StreamLanguage.define(CMX.shader), CMX.syntaxHighlighting(cmHighlight), cmTheme,
        CMX.keymap.of([
          { key: 'Mod-Enter', run: () => { clearTimeout(compT); compileNow(); return true; } },
          { key: 'Mod-s', run: () => { if (applyEditor()) save(); return true; } },
          ...CMX.closeBracketsKeymap, ...CMX.defaultKeymap, ...CMX.searchKeymap, ...CMX.historyKeymap, ...CMX.foldKeymap, ...CMX.completionKeymap, CMX.indentWithTab
        ]),
        CMX.EditorView.updateListener.of(u => { if (u.docChanged && !ed.loading) onCodeChange(); })
      ]
    });
  }
  function ensureCM() {
    if (cm || !CMX) return;
    cm = new CMX.EditorView({ parent: $('#cmHost'), state: cmState('') });
  }

  // ------------------------------------------------------------ editor
  const ed = { i: null, s: null, view: null, ver: 0, key: null, lastOk: true, errors: [], slugAuto: false, initial: '', pass: 'image', states: {}, loading: false, hero: false };
  const PASS_ORDER = ['common', 'bufA', 'bufB', 'bufC', 'bufD', 'image', 'sound'];
  const passLabel = p => p === 'image' ? 'Image' : p === 'common' ? 'Common' : p === 'sound' ? 'Sound' : 'Buffer ' + p.slice(3);
  const passesOf = s => PASS_ORDER.filter(p => p === 'image' || (p === 'common' && typeof s.common === 'string') || (p === 'sound' && typeof s.sound === 'string') || (p.startsWith('buf') && (s.buffers || []).some(b => 'buf' + b.name === p)));
  function passCode(s, p) {
    if (p === 'image') return s.code || '';
    if (p === 'common') return s.common || '';
    if (p === 'sound') return s.sound || '';
    const b = (s.buffers || []).find(b => 'buf' + b.name === p);
    return b ? b.code || '' : '';
  }
  function setPassCode(s, p, code) {
    if (p === 'image') s.code = code;
    else if (p === 'common') s.common = code;
    else if (p === 'sound') s.sound = code;
    else s.buffers = (s.buffers || []).map(b => 'buf' + b.name === p ? { ...b, code } : b);
  }
  const channelsOf = (s, p) => p === 'image' ? (s.channels || []) : p.startsWith('buf') ? ((s.buffers || []).find(b => 'buf' + b.name === p) || {}).channels || [] : null;
  function setChannels(s, p, ch) {
    if (p === 'image') s.channels = ch;
    else s.buffers = (s.buffers || []).map(b => 'buf' + b.name === p ? { ...b, channels: ch } : b);
  }

  function openEditor(i, preset) {
    const isNew = i === null;
    ed.i = i;
    ed.s = isNew ? Object.assign({
      id: uid(), slug: '', title: '', subtitle: '', description: '', tags: [], year: new Date().getFullYear(),
      code: DEFAULT_CODE, shadertoyUrl: '', author: '', featured: false, published: true,
      channels: ['tex:rgba256', 'tex:rgba256', 'tex:rgba256', 'tex:rgba256'], color: '#8a7dff', createdAt: new Date().toISOString()
    }, preset || {}) : clone(st.data.shaders[i]);
    ed.s.channels = (ed.s.channels || []).concat(['none', 'none', 'none', 'none']).slice(0, 4);
    ed.s.subtitle = en(ed.s.subtitle);
    ed.s.description = en(ed.s.description);
    ed.hero = st.data.settings.heroShaderId === ed.s.id;
    // 1.2: autosaved draft of this shader?
    try {
      const d = JSON.parse(localStorage.getItem('metaglsl-draft') || 'null');
      if (!preset && d && d.s && d.s.id === ed.s.id && JSON.stringify(d.s) !== JSON.stringify(ed.s) &&
        confirm(t('Un brouillon non validé de ce shader existe') + ' (' + new Date(d.at).toLocaleString(lang) + '). ' + t('Le restaurer ?'))) ed.s = d.s;
    } catch { }
    ed.slugAuto = isNew || !ed.s.slug;
    $('#edDelete').hidden = isNew;
    $('#edHistory').hidden = isNew;
    $('#editor').hidden = false;
    document.body.style.overflow = 'hidden';
    mode = 'editor';
    ensureCM();
    buildEdForm();
    syncFromForm();
    ed.initial = JSON.stringify(ed.s);
    ed.states = {}; ed.pass = 'image';
    edStage.clear();
    ed.view = edStage.supported ? edStage.add({ el: $('#edCanvas'), key: '', code: '', channels: ed.s.channels, params: ed.s.params || null }) : null;
    renderPassUI();
    loadPass('image');
    compileNow();
    $('#edName').textContent = ed.s.title || t('Nouveau shader');
    $('#edDraft').textContent = '';
  }

  function closeEditor(force) {
    syncFromForm();
    if (!force && JSON.stringify(ed.s) !== ed.initial && !confirm(t('Fermer sans valider les modifications de ce shader ?'))) return;
    if (!force) localStorage.removeItem('metaglsl-draft');
    $('#editor').hidden = true;
    document.body.style.overflow = '';
    edStage.clear();
    edStage.stopMedia();
    stopSound();
    if (ed.key) edStage.dispose(ed.key);
    ed.view = null; ed.key = null;
    mode = 'app';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  }

  // ---- passes (Common, Buffer A-D, Image, Sound)
  function renderPassUI() {
    const s = ed.s, list = passesOf(s);
    $('#passTabs').innerHTML = list.map(p => `<span class="pass-tab ${p === ed.pass ? 'is-on' : ''}" role="tab" aria-selected="${p === ed.pass}"><button type="button" data-pass="${p}">${passLabel(p)}<i class="pass-err" data-pass-err="${p}" hidden></i></button>${p !== 'image' ? `<button type="button" class="pass-x" data-rmpass="${p}" title="${t('Retirer')}">×</button>` : ''}</span>`).join('');
    const missing = PASS_ORDER.filter(p => !list.includes(p));
    $('#passAdd').innerHTML = `<option value="">${t('+ Passe…')}</option>` + missing.map(p => `<option value="${p}">${passLabel(p)}</option>`).join('');
    $('#passAdd').hidden = !missing.length;
    markPassErrors();
    renderChannels();
    $('#passInfo').textContent = ed.pass === 'sound' ? 'mainSound — GLSL' : ed.pass === 'common' ? 'Common — GLSL' : `mainImage — ${passLabel(ed.pass)}`;
  }
  function loadPass(p) {
    if (!cm) return;
    if (ed.pass && ed.states[ed.pass] !== undefined) ed.states[ed.pass] = cm.state;
    ed.pass = p;
    ed.loading = true;
    cm.setState(ed.states[p] || (ed.states[p] = cmState(passCode(ed.s, p))));
    ed.loading = false;
    applyDiagnostics();
    renderPassUI();
  }
  $('#passTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-pass]');
    if (b) { ed.states[ed.pass] = cm.state; loadPass(b.dataset.pass); return; }
    const r = e.target.closest('[data-rmpass]');
    if (r && confirm(t('Retirer la passe') + ' ' + passLabel(r.dataset.rmpass) + ' ?')) {
      const p = r.dataset.rmpass;
      if (p === 'common') delete ed.s.common;
      else if (p === 'sound') delete ed.s.sound;
      else ed.s.buffers = (ed.s.buffers || []).filter(b => 'buf' + b.name !== p);
      delete ed.states[p];
      if (ed.pass === p) { ed.pass = null; loadPass('image'); } else renderPassUI();
      scheduleCompile();
    }
  });
  $('#passAdd').addEventListener('change', e => {
    const p = e.target.value; if (!p) return;
    if (p === 'common') ed.s.common = TEMPLATES.common;
    else if (p === 'sound') ed.s.sound = TEMPLATES.sound;
    else ed.s.buffers = [...(ed.s.buffers || []), { name: p.slice(3), code: TEMPLATES.buffer(p.slice(3)), channels: [p, 'none', 'none', 'none'] }]
      .sort((a, b) => a.name.localeCompare(b.name));
    if (ed.pass) ed.states[ed.pass] = cm.state;
    loadPass(p);
    scheduleCompile();
  });

  // ---- channels (2.4, 2.5) — per pass
  const isUrlSrc = src => !ShaderStage.SOURCES.some(o => o.id === src) && src !== 'noise';
  function renderChannels() {
    const chs = channelsOf(ed.s, ed.pass), bar = $('#chBar');
    if (!chs) { bar.innerHTML = `<p class="muted small">${ed.pass === 'common' ? t('Common : code partagé, ajouté au début de chaque passe.') : t('Sound : rendu en audio (bouton ♪ de l\'aperçu).')}</p>`; return; }
    const groups = {};
    ShaderStage.SOURCES.forEach(o => (groups[o.group] = groups[o.group] || []).push(o));
    const imgs = st.uploads.filter(u => /\.(png|jpe?g|webp|gif)$/i.test(u.name));
    bar.innerHTML = [0, 1, 2, 3].map(k => {
      const c = ShaderStage.normChannel(chs[k]);
      const url = isUrlSrc(c.src);
      return `<div class="ch" data-ch="${k}">
        <span class="mono ch__n">iChannel${k}</span>
        <select data-f="src" aria-label="iChannel${k}">
          ${Object.entries(groups).map(([g, os]) => `<optgroup label="${esc(t(g))}">${os.map(o => `<option value="${o.id}" ${!url && o.id === c.src ? 'selected' : ''}>${esc(t(o.label))}</option>`).join('')}</optgroup>`).join('')}
          <optgroup label="${t('Image')}"><option value="__url" ${url ? 'selected' : ''}>${t('Image (URL / médiathèque)')}</option></optgroup>
        </select>
        <div class="ch__url" ${url ? '' : 'hidden'}>
          <input data-f="url" value="${url ? esc(c.src) : ''}" placeholder="/uploads/texture.jpg">
          ${imgs.length ? `<select data-f="pick"><option value="">${t('Médiathèque…')}</option>${imgs.map(u => `<option value="${esc(u.url)}">${esc(u.name)}</option>`).join('')}</select>` : ''}
        </div>
        <div class="ch__opts">
          <select data-f="filter" title="Filter">${['mipmap', 'linear', 'nearest'].map(f => `<option ${c.filter === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
          <select data-f="wrap" title="Wrap">${['repeat', 'clamp'].map(f => `<option ${c.wrap === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
          <label class="ch__flip" title="vflip"><input type="checkbox" data-f="vflip" ${c.vflip ? 'checked' : ''}> vflip</label>
        </div>
      </div>`;
    }).join('');
  }
  $('#chBar').addEventListener('change', e => {
    const cell = e.target.closest('[data-ch]'); if (!cell) return;
    const k = +cell.dataset.ch, f = e.target.dataset.f;
    const chs = [...channelsOf(ed.s, ed.pass)];
    while (chs.length < 4) chs.push('none');
    const c = ShaderStage.normChannel(chs[k]);
    if (f === 'src') {
      if (e.target.value === '__url') { cell.querySelector('.ch__url').hidden = false; cell.querySelector('[data-f=url]').focus(); return; }
      const d = ShaderStage.normChannel(e.target.value); Object.assign(c, d);
    }
    if (f === 'url' || f === 'pick') { const v = e.target.value.trim(); if (!v) return; const d = ShaderStage.normChannel(v); Object.assign(c, d); }
    if (f === 'filter') c.filter = e.target.value;
    if (f === 'wrap') c.wrap = e.target.value;
    if (f === 'vflip') c.vflip = e.target.checked;
    const d = ShaderStage.normChannel(c.src);
    chs[k] = (d.filter === c.filter && d.wrap === c.wrap && d.vflip === c.vflip) ? c.src : c;
    setChannels(ed.s, ed.pass, chs);
    renderChannels();
    updateInputs();
    scheduleCompile(50);
  });

  // ---- compilation + diagnostics
  let compT;
  const scheduleCompile = (ms = 450) => { setStatus('wait', '…'); clearTimeout(compT); compT = setTimeout(compileNow, ms); autosaveDraft(); };
  function onCodeChange() {
    setPassCode(ed.s, ed.pass, cm.state.doc.toString());
    scheduleCompile();
  }
  function compileNow() {
    if (!edStage.supported) { setStatus('err', t('WebGL indisponible')); return; }
    const key = 'ed' + (++ed.ver);
    const r = edStage.compileSpec(key, shaderSpec(ed.s));
    let errors = r.errors;
    if (ed.s.sound && ed.s.sound.trim()) {
      const snd = edStage.renderSound({ sound: ed.s.sound, common: ed.s.common }, 0.02);
      if (snd && snd.errors) errors = errors.concat(snd.errors);
    }
    if (r.ok) {
      const old = ed.key;
      ed.key = key;
      Object.assign(ed.view, shaderSpec(ed.s), { key, params: currentParams() });
      if (old) edStage.dispose(old);
    } else edStage.dispose(key);
    ed.lastOk = !errors.length;
    ed.errors = errors;
    setStatus(errors.length ? 'err' : 'ok', errors.length ? `${errors.length} ${t(errors.length > 1 ? 'erreurs' : 'erreur')}` : t('Compilé'));
    $('#edErrors').innerHTML = errors.slice(0, 10).map(er => `<button class="err-line" data-line="${er.line}" data-epass="${er.pass}"><b>${passLabel(er.pass)}${er.line ? ' L' + er.line : ''}</b>${esc(er.message)}</button>`).join('');
    applyDiagnostics();
    markPassErrors();
    renderParams();
    updateInputs();
  }
  function setStatus(cls, txt) { const s = $('#edStatus'); s.className = 'status ' + cls; s.textContent = txt; }
  function applyDiagnostics() {
    if (!cm) return;
    const doc = cm.state.doc;
    const diags = ed.errors.filter(e => e.pass === ed.pass && e.line > 0 && e.line <= doc.lines).map(e => {
      const l = doc.line(e.line);
      return { from: l.from, to: Math.max(l.from + 1, l.to), severity: e.type === 'WARNING' ? 'warning' : 'error', message: e.message };
    });
    cm.dispatch(CMX.setDiagnostics(cm.state, diags));
  }
  function markPassErrors() { $$('[data-pass-err]').forEach(i => i.hidden = !ed.errors.some(e => e.pass === i.dataset.passErr)); }
  $('#edErrors').addEventListener('click', e => {
    const b = e.target.closest('[data-line]'); if (!b) return;
    const p = b.dataset.epass, line = +b.dataset.line;
    if (p !== ed.pass && passesOf(ed.s).includes(p)) { ed.states[ed.pass] = cm.state; loadPass(p); }
    if (!line || line > cm.state.doc.lines) return;
    const l = cm.state.doc.line(line);
    cm.dispatch({ selection: { anchor: l.from, head: l.to }, scrollIntoView: true });
    cm.focus();
  });

  // ---- custom uniforms (5.6)
  function paramList() { return ShaderStage.parseParams((ed.s.common || '') + '\n' + (ed.s.code || '')); }
  function currentParams() {
    const list = paramList(); if (!list.length) return null;
    const o = {};
    list.forEach(p => { o[p.name] = ed.s.params && ed.s.params[p.name] != null ? ed.s.params[p.name] : p.def; });
    return o;
  }
  const hex = a => '#' + a.slice(0, 3).map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
  function renderParams() {
    const list = paramList(), box = $('#edParams');
    if (!list.length) { box.innerHTML = `<p class="muted small">${t('Astuce : déclarez')} <code>uniform float uSpeed; // @slider 0 5 1</code> ${t('ou')} <code>uniform vec3 uTint; // @color #ff8800</code> ${t('pour obtenir des réglages ici et sur la page du shader.')}</p>`; return; }
    const cur = currentParams();
    box.innerHTML = `<div class="params">${list.map(p => p.kind === 'color'
      ? `<label class="param"><span>${esc(p.name)}</span><input type="color" data-param="${esc(p.name)}" value="${hex(cur[p.name])}"></label>`
      : `<label class="param"><span>${esc(p.name)} <output class="mono">${(+cur[p.name]).toFixed(p.step >= 1 ? 0 : 2)}</output></span><input type="range" data-param="${esc(p.name)}" min="${p.min}" max="${p.max}" step="${p.step}" value="${cur[p.name]}"></label>`).join('')}
      <button type="button" class="btn btn--ghost btn--sm" id="paramReset">${t('Valeurs par défaut')}</button></div>`;
  }
  $('#edParams').addEventListener('input', e => {
    const inp = e.target.closest('[data-param]'); if (!inp) return;
    const name = inp.dataset.param;
    const v = inp.type === 'color' ? [1, 3, 5].map(k => parseInt(inp.value.slice(k, k + 2), 16) / 255) : parseFloat(inp.value);
    ed.s.params = { ...(ed.s.params || {}), [name]: v };
    if (inp.type !== 'color') inp.previousElementSibling.querySelector('output').textContent = (+v).toFixed(+inp.step >= 1 ? 0 : 2);
    if (ed.view) ed.view.params = currentParams();
    autosaveDraft();
  });
  $('#edParams').addEventListener('click', e => { if (e.target.id === 'paramReset') { delete ed.s.params; renderParams(); if (ed.view) ed.view.params = currentParams(); } });

  // ---- inputs (webcam, mic, sound pass)
  function updateInputs() {
    const inp = ShaderStage.inputsOf(ed.s);
    $('#edCam').hidden = !inp.webcam; $('#edMic').hidden = !inp.mic; $('#edSound').hidden = !inp.sound;
  }
  $('#edCam').addEventListener('click', () => edStage.requestMedia('webcam').catch(() => toast(t('Accès à la caméra refusé'), true)));
  $('#edMic').addEventListener('click', () => edStage.requestMedia('mic').catch(() => toast(t('Accès au micro refusé'), true)));
  let audio = null;
  function stopSound() { if (audio) { try { audio.src.stop(); } catch { } audio.ctx.close(); audio = null; } $('#edSound').textContent = '♪'; }
  $('#edSound').addEventListener('click', () => {
    if (audio) return stopSound();
    const r = edStage.renderSound({ sound: ed.s.sound, common: ed.s.common }, 30);
    if (!r || r.errors) return toast(t('La passe Sound ne compile pas'), true);
    const ctx = new AudioContext(), buf = ctx.createBuffer(2, r.left.length, r.sampleRate);
    buf.copyToChannel(r.left, 0); buf.copyToChannel(r.right, 1);
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(ctx.destination); src.start();
    if (ed.view) { ed.view.time = 0; ed.view.frame = 0; }
    audio = { ctx, src }; $('#edSound').textContent = '■ ♪';
  });

  // ---- form
  function buildEdForm() {
    const s = ed.s;
    const series = [...new Set(st.data.shaders.map(x => x.series).filter(Boolean))];
    const steps = s.process || [];
    $('#edForm').innerHTML = `
      <div class="grid2">
        <label class="field"><span>${t('Titre')}</span><input name="title" value="${esc(s.title)}" placeholder="Liquid Chrome"></label>
        <label class="field"><span>${t('Adresse (slug)')}</span><input name="slug" value="${esc(s.slug)}" placeholder="auto"><small>/work/<b data-slug>${esc(s.slug || slugify(s.title))}</b></small></label>
      </div>
      <label class="field"><span>${t('Sous-titre')}</span><input name="subtitle" value="${esc(s.subtitle)}" placeholder="A short phrase"></label>
      <label class="field"><span>${t('Description')} <small>(*${t('mot')}* = ${t('italique')})</small></span><textarea name="description" rows="5">${esc(s.description)}</textarea></label>
      <div class="grid3">
        <label class="field"><span>${t('Tags (virgules)')}</span><input name="tags" value="${esc((s.tags || []).join(', '))}" placeholder="3D, Raymarching"></label>
        <label class="field"><span>${t('Année')}</span><input name="year" type="number" value="${esc(s.year)}"></label>
        <label class="field"><span>${t('Auteur')}</span><input name="author" value="${esc(s.author)}"></label>
      </div>
      <div class="grid3">
        <label class="field"><span>${t('Série')}</span><input name="series" list="seriesList" value="${esc(s.series || '')}" placeholder="${t('aucune')}"><datalist id="seriesList">${series.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
        <label class="field"><span>${t('Vignette à (secondes)')}</span><input name="thumbTime" type="number" step="0.5" min="0" value="${esc(s.thumbTime ?? 3)}"></label>
        <label class="field"><span>${t('Couleur de secours')}</span><input type="color" name="color" value="${esc(s.color || '#8a7dff')}"></label>
      </div>
      <label class="field"><span>${t('Lien Shadertoy')}</span><input name="shadertoyUrl" type="url" value="${esc(s.shadertoyUrl)}" placeholder="https://www.shadertoy.com/view/…"></label>
      <div class="inline" style="gap:1.4rem;flex-wrap:wrap">
        <label class="switch"><input type="checkbox" name="published" ${s.published !== false ? 'checked' : ''}> ${t('Publié')}</label>
        <label class="switch"><input type="checkbox" name="featured" ${s.featured ? 'checked' : ''}> ${t('Mis en avant')}</label>
        <label class="switch"><input type="checkbox" name="hero" ${ed.hero ? 'checked' : ''}> ${t('Fond de l\'accueil')}</label>
        <label class="switch" title="${t('Image fixe sur mobile, rendu live seulement au survol')}"><input type="checkbox" name="heavy" ${s.heavy ? 'checked' : ''}> ${t('Shader lourd')}</label>
      </div>
      ${s.thumb ? `<div class="thumb-prev"><img src="${esc(s.thumb)}" alt=""><span class="muted small">${t('Vignette actuelle (régénérée à chaque validation)')}</span></div>` : ''}
      <fieldset class="steps-ed">
        <legend>${t('Making-of (page Process)')}</legend>
        <p class="muted small">${t('Chaque étape garde une copie du code Image. Elles apparaissent sur la page du shader avec un curseur avant / après.')}</p>
        ${steps.map((p, k) => `<div class="step-ed" data-step="${k}">
          <span class="mono">${pad(k + 1)}</span>
          <input data-sf="title" value="${esc(p.title || '')}" placeholder="${t('Titre de l\'étape')}">
          <textarea data-sf="text" rows="2" placeholder="${t('Explication')}">${esc(p.text || '')}</textarea>
          <div class="row-btns"><span class="muted small">${(p.code || '').split('\n').length} ${t('lignes')}</span>
            <button type="button" class="btn btn--ghost btn--sm" data-step-act="update">${t('Remplacer par le code actuel')}</button>
            <button type="button" class="btn btn--ghost btn--sm" data-step-act="view">${t('Voir dans l\'aperçu')}</button>
            <button type="button" class="btn btn--ghost btn--sm btn--danger" data-step-act="del">${t('Supprimer')}</button></div>
        </div>`).join('')}
        <button type="button" class="btn btn--ghost btn--sm" data-step-act="add">${t('+ Ajouter une étape (code Image actuel)')}</button>
      </fieldset>`;
  }
  function syncFromForm() {
    if (!ed.s) return;
    const f = $('#edForm'), s = ed.s, v = n => f.elements[n]?.value ?? '';
    if (!f.elements.title) return;
    s.title = v('title').trim();
    s.slug = v('slug').trim() ? slugify(v('slug')) : (s.title ? slugify(s.title) : '');
    s.subtitle = v('subtitle').trim();
    s.description = v('description');
    s.tags = v('tags').split(',').map(x => x.trim()).filter(Boolean);
    s.year = parseInt(v('year'), 10) || '';
    s.author = v('author').trim();
    s.series = v('series').trim(); if (!s.series) delete s.series;
    s.thumbTime = Math.max(0, parseFloat(v('thumbTime')) || 0);
    s.shadertoyUrl = v('shadertoyUrl').trim();
    s.color = v('color');
    s.published = f.elements.published.checked;
    s.featured = f.elements.featured.checked;
    s.heavy = f.elements.heavy.checked; if (!s.heavy) delete s.heavy;
    $$('.step-ed', f).forEach(row => { const p = s.process[+row.dataset.step]; p.title = row.querySelector('[data-sf=title]').value; p.text = row.querySelector('[data-sf=text]').value; });
    ed.hero = f.elements.hero.checked;
  }
  $('#edForm').addEventListener('input', e => {
    const f = $('#edForm');
    if (e.target.name === 'slug') ed.slugAuto = !e.target.value;
    if (e.target.name === 'title') { $('#edName').textContent = e.target.value || t('Nouveau shader'); if (ed.slugAuto) f.elements.slug.value = ''; }
    $('[data-slug]', f).textContent = slugify(f.elements.slug.value || f.elements.title.value);
    autosaveDraft();
  });
  $('#edForm').addEventListener('click', e => {
    const b = e.target.closest('[data-step-act]'); if (!b) return;
    syncFromForm();
    const s = ed.s, k = +b.closest('[data-step]')?.dataset.step, act = b.dataset.stepAct;
    s.process = s.process || [];
    if (act === 'add') s.process.push({ title: t('Étape') + ' ' + (s.process.length + 1), text: '', code: s.code });
    if (act === 'update') s.process[k].code = s.code;
    if (act === 'del' && confirm(t('Supprimer cette étape ?'))) s.process.splice(k, 1);
    if (act === 'view' && ed.view) {
      const key = 'edstep' + (++ed.ver), r = edStage.compileSpec(key, { ...shaderSpec(s), code: s.process[k].code });
      if (r.ok) { Object.assign(ed.view, { key, code: s.process[k].code }); toast(t('Aperçu de l\'étape — modifiez le code pour revenir')); } else toast(t('Cette étape ne compile pas'), true);
      return;
    }
    if (!s.process.length) delete s.process;
    buildEdForm(); autosaveDraft();
  });
  $('#edForm').addEventListener('submit', e => e.preventDefault());

  // ---- autosave of the open shader (1.2)
  let draftT;
  function autosaveDraft() {
    clearTimeout(draftT);
    draftT = setTimeout(() => {
      if (!ed.s || mode !== 'editor') return;
      syncFromForm();
      localStorage.setItem('metaglsl-draft', JSON.stringify({ at: Date.now(), i: ed.i, s: ed.s }));
      $('#edDraft').textContent = t('brouillon auto') + ' ' + new Date().toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }, 700);
  }

  // ---- apply (thumbnail 4.1)
  function applyEditor() {
    syncFromForm();
    const s = ed.s;
    if (!s.title.trim()) { toast(t('Donnez un titre au shader'), true); $('[name=title]', $('#edForm')).focus(); return false; }
    if (!ed.lastOk && !confirm(t('Le code contient des erreurs de compilation. Valider quand même ?'))) return false;
    s.slug = uniqueSlug(slugify(s.slug || s.title), s.id);
    const names = new Set(paramList().map(p => p.name));
    if (s.params) { Object.keys(s.params).forEach(k => { if (!names.has(k)) delete s.params[k]; }); if (!Object.keys(s.params).length) delete s.params; }
    if (s.common !== undefined && !s.common.trim()) delete s.common;
    if (s.sound !== undefined && !s.sound.trim()) delete s.sound;
    if (s.buffers && !s.buffers.length) delete s.buffers;
    s.updatedAt = new Date().toISOString();
    let thumb = null;
    if (ed.lastOk && edStage.supported) {
      try { const c = edStage.capture({ ...shaderSpec(s), id: s.id }, { width: 1200, height: 630, time: s.thumbTime ?? 3 }); thumb = c && c.toDataURL('image/jpeg', 0.85); } catch (e) { console.warn(e); }
    }
    // the thumbnail address is known in advance: no extra undo step when the upload finishes
    if (thumb) s.thumb = `/thumbs/${s.id}.jpg?v=${Date.now().toString(36)}`;
    if (ed.i === null) st.data.shaders.unshift(s); else st.data.shaders[ed.i] = s;
    if (ed.hero) st.data.settings.heroShaderId = s.id;
    else if (st.data.settings.heroShaderId === s.id) st.data.settings.heroShaderId = '';
    localStorage.removeItem('metaglsl-draft');
    closeEditor(true);
    renderCards(); renderSettings(); markDirty();
    toast(t('Shader validé — pensez à enregistrer'));
    if (thumb) api('/api/thumb', { method: 'POST', body: { id: s.id, data: thumb } })
      .catch(e => toast(t('Vignette non enregistrée :') + ' ' + e.message, true));
    return true;
  }

  // ---- preview controls
  $('#edPause').addEventListener('click', e => { if (!ed.view) return; ed.view.paused = !ed.view.paused; e.target.textContent = ed.view.paused ? t('Lecture') : t('Pause'); });
  $('#edRestart').addEventListener('click', () => { if (ed.view) { ed.view.time = 0; ed.view.frame = 0; } });
  $('#edRatio').addEventListener('change', e => { $('#edPreviewWrap').style.aspectRatio = e.target.value; });
  $('#edFull').addEventListener('click', () => { const w = $('#edPreviewWrap'); document.fullscreenElement ? document.exitFullscreen() : w.requestFullscreen?.(); });
  $('#edClose').addEventListener('click', () => closeEditor());
  $('#edApply').addEventListener('click', applyEditor);
  $('#edDelete').addEventListener('click', () => {
    if (ed.i === null || !confirm(`${t('Supprimer définitivement')} « ${ed.s.title} » ?`)) return;
    const [rm] = st.data.shaders.splice(ed.i, 1);
    if (st.data.settings.heroShaderId === rm.id) st.data.settings.heroShaderId = st.data.shaders[0]?.id || '';
    localStorage.removeItem('metaglsl-draft');
    closeEditor(true); renderCards(); renderSettings(); markDirty();
    toast(t('Shader supprimé — pensez à enregistrer'));
  });

  // ---- history (5.3)
  const diffLines = (a, b) => {
    const A = String(a).split('\n'), B = String(b).split('\n'), n = A.length, m = B.length;
    if (n * m > 4e6) return [...A.map(s => ({ t: '-', s })), ...B.map(s => ({ t: '+', s }))];
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (A[i] === B[j]) { out.push({ t: ' ', s: A[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: '-', s: A[i++] }); else out.push({ t: '+', s: B[j++] }); }
    while (i < n) out.push({ t: '-', s: A[i++] }); while (j < m) out.push({ t: '+', s: B[j++] });
    return out;
  };
  let histVersions = [], histSel = 0;
  $('#edHistory').addEventListener('click', async () => {
    try { histVersions = (await api('/api/history/' + ed.s.id)).reverse(); } catch (e) { return toast(e.message, true); }
    if (!histVersions.length) return toast(t('Pas encore d\'historique : il se remplit à chaque enregistrement.'));
    $('#histList').innerHTML = histVersions.map((v, k) => `<li><button type="button" data-hv="${k}">${new Date(v.at).toLocaleString(lang)}<small>${esc(v.user || '')} · ${(v.code || '').split('\n').length} ${t('lignes')}</small></button></li>`).join('');
    showVersion(0);
    $('#historyDlg').showModal();
  });
  function showVersion(k) {
    histSel = k;
    const v = histVersions[k];
    $$('[data-hv]').forEach(b => b.classList.toggle('is-on', +b.dataset.hv === k));
    const passes = ['image', ...(v.common ? ['common'] : []), ...(v.buffers || []).map(b => 'buf' + b.name), ...(v.sound ? ['sound'] : [])];
    const cur = $('#histPass').value;
    $('#histPass').innerHTML = passes.map(p => `<option value="${p}" ${p === cur ? 'selected' : ''}>${passLabel(p)}</option>`).join('');
    renderDiff();
  }
  function renderDiff() {
    const v = histVersions[histSel], p = $('#histPass').value || 'image';
    const old = passCode({ code: v.code, common: v.common, buffers: v.buffers, sound: v.sound }, p);
    const now = passCode(ed.s, p);
    const d = diffLines(old, now);
    const changed = d.some(x => x.t !== ' ');
    $('#histDiff').innerHTML = changed ? d.map(x => `<span class="d${x.t === '+' ? 'a' : x.t === '-' ? 'r' : ''}">${x.t} ${esc(x.s)}</span>`).join('\n') : `<span class="muted">${t('Identique au code actuel.')}</span>`;
  }
  $('#histList').addEventListener('click', e => { const b = e.target.closest('[data-hv]'); if (b) showVersion(+b.dataset.hv); });
  $('#histPass').addEventListener('change', renderDiff);
  $('#histRestore').addEventListener('click', () => {
    const v = histVersions[histSel];
    ed.s.code = v.code; ed.s.buffers = clone(v.buffers || []);
    if (v.common) ed.s.common = v.common; else delete ed.s.common;
    if (v.sound) ed.s.sound = v.sound; else delete ed.s.sound;
    ed.states = {}; ed.pass = null; loadPass('image'); compileNow(); autosaveDraft();
    $('#historyDlg').close();
    toast(t('Version restaurée dans l\'éditeur — validez pour la garder'));
  });

  // ---- preview "as on the site" (5.5)
  $('#edPreviewSite').addEventListener('click', () => {
    syncFromForm();
    const d = clone(st.data), s = clone(ed.s);
    s.slug = uniqueSlug(slugify(s.slug || s.title || 'preview'), s.id); s.published = true;
    const k = d.shaders.findIndex(x => x.id === s.id);
    if (k >= 0) d.shaders[k] = s; else d.shaders.unshift(s);
    localStorage.setItem('metaglsl-preview', JSON.stringify(d));
    $('#pvCard').src = '/work?preview=1';
    $('#pvDetail').src = `/work/${s.slug}?preview=1`;
    $('#pvMobile').src = `/work/${s.slug}?preview=1`;
    $('#previewDlg').showModal();
  });
  $('#previewDlg').addEventListener('close', () => { $$('#previewDlg iframe').forEach(f => f.src = 'about:blank'); });

  // ------------------------------------------------------------ Shadertoy import (2.3, 5.7)
  const BUF_IDS = { '4dXGR8': 'A', 'XsXGR8': 'B', '4sXGR8': 'C', 'XdfGR8': 'D', '257': 'A', '258': 'B', '259': 'C', '260': 'D' };
  async function importMedia(src, copy, warnings) {
    if (!copy) return 'https://www.shadertoy.com' + src;
    try { return (await api('/api/import-media', { method: 'POST', body: { src } })).url; }
    catch (e) { warnings.push(t('Texture non copiée :') + ' ' + src); return 'https://www.shadertoy.com' + src; }
  }
  async function fromShadertoy(j, copyMedia) {
    const sh = j.Shader, passes = sh.renderpass || [], warnings = [];
    const chFrom = async inputs => {
      const ch = ['none', 'none', 'none', 'none'];
      for (const inp of inputs || []) {
        const k = inp.channel; if (k == null || k > 3) continue;
        const type = inp.ctype || inp.type, src = inp.src || inp.filepath || '';
        let s;
        if (type === 'buffer') { const m = src.match(/buffer0?(\d)/); s = 'buf' + (m ? 'ABCD'[+m[1]] : (BUF_IDS[inp.id] || 'A')); }
        else if (type === 'keyboard') s = 'keyboard';
        else if (type === 'webcam') s = 'webcam';
        else if (type === 'mic') s = 'mic';
        else if (type === 'cubemap') { s = 'cube:sky'; warnings.push(t('Cubemap remplacée par « Sky »')); }
        else if (type === 'volume') s = /27012b4e/.test(src) ? 'vol:gray32' : 'vol:rgba32';
        else if (type === 'texture') s = await importMedia(src, copyMedia, warnings);
        else { s = 'tex:rgba256'; warnings.push(`iChannel${k} : ${type} ${t('non pris en charge, remplacé par du bruit')}`); }
        const smp = inp.sampler || {};
        const o = { src: s, filter: ['nearest', 'linear', 'mipmap'].includes(smp.filter) ? smp.filter : ShaderStage.normChannel(s).filter, wrap: smp.wrap === 'clamp' ? 'clamp' : smp.wrap === 'repeat' ? 'repeat' : ShaderStage.normChannel(s).wrap, vflip: String(smp.vflip) !== 'false' };
        const d = ShaderStage.normChannel(s);
        ch[k] = (d.filter === o.filter && d.wrap === o.wrap && d.vflip === o.vflip) ? s : o;
      }
      return ch;
    };
    const img = passes.find(p => p.type === 'image');
    if (!img) throw new Error(t('Pas de passe Image'));
    const common = passes.find(p => p.type === 'common');
    const sound = passes.find(p => p.type === 'sound');
    const buffers = [];
    for (const p of passes.filter(p => p.type === 'buffer')) {
      const name = ((p.name || '').match(/Buf(?:fer)?\s*([A-D])/i) || [])[1] || BUF_IDS[(p.outputs || [])[0]?.id] || 'ABCD'[buffers.length];
      buffers.push({ name: name.toUpperCase(), code: p.code, channels: await chFrom(p.inputs) });
    }
    if (passes.some(p => p.type === 'cubemap')) warnings.push(t('La passe « Cube A » n\'est pas prise en charge.'));
    const desc = String(sh.info.description || '').replace(/<[^>]+>/g, '').replace(/\[\/?[a-z]+[^\]]*\]/gi, '').trim();
    const s = {
      id: uid(), slug: '', title: sh.info.name, subtitle: '', description: desc, tags: (sh.info.tags || []).slice(0, 6),
      author: sh.info.username || '', shadertoyUrl: 'https://www.shadertoy.com/view/' + sh.info.id,
      code: img.code, channels: await chFrom(img.inputs),
      year: sh.info.date ? new Date(+sh.info.date * 1000).getFullYear() : new Date().getFullYear(),
      featured: false, published: true, color: '#8a7dff', createdAt: new Date().toISOString()
    };
    if (common) s.common = common.code;
    if (sound) s.sound = sound.code;
    if (buffers.length) s.buffers = buffers.sort((a, b) => a.name.localeCompare(b.name));
    return { s, warnings };
  }
  const idOf = raw => (String(raw).trim().match(/view\/([A-Za-z0-9]+)/) || [, String(raw).trim()])[1];
  const dlg = $('#importDlg');
  $('#importBtn').addEventListener('click', () => {
    dlg.querySelector('[name=key]').value = localStorage.getItem('stKey') || '';
    $('#importMsg').textContent = '';
    dlg.showModal();
  });
  $('#importGo').addEventListener('click', async e => {
    e.preventDefault();
    const f = dlg.querySelector('form'), msg = $('#importMsg');
    const id = idOf(f.id.value), key = f.key.value.trim();
    if (!id || !key) { msg.className = 'msg err'; msg.textContent = t('ID et clé requis.'); return; }
    localStorage.setItem('stKey', key);
    msg.className = 'msg'; msg.textContent = t('Import en cours…');
    try {
      const j = await api('/api/shadertoy?id=' + encodeURIComponent(id) + '&key=' + encodeURIComponent(key));
      const { s, warnings } = await fromShadertoy(j, f.media.checked);
      if (f.media.checked) loadUploads();
      dlg.close();
      openEditor(null, s);
      if (warnings.length) toast(warnings.join(' · '), true);
    } catch (ex) { msg.className = 'msg err'; msg.textContent = ex.message; }
  });
  const bdlg = $('#batchDlg');
  $('#batchBtn').addEventListener('click', () => { bdlg.querySelector('[name=key]').value = localStorage.getItem('stKey') || ''; $('#batchLog').innerHTML = ''; bdlg.showModal(); });
  $('#batchGo').addEventListener('click', async e => {
    e.preventDefault();
    const f = bdlg.querySelector('form'), log = $('#batchLog'), key = f.key.value.trim();
    const say = (m, cls = '') => { log.insertAdjacentHTML('beforeend', `<li class="${cls}">${esc(m)}</li>`); log.scrollTop = 1e9; };
    if (!key) return say(t('Clé API requise.'), 'err');
    localStorage.setItem('stKey', key);
    let ids = f.ids.value.split(/\s+/).map(idOf).filter(Boolean);
    const user = f.user.value.trim().toLowerCase();
    if (!ids.length && (f.q.value.trim() || user)) {
      try {
        const r = await api(`/api/shadertoy/query?q=${encodeURIComponent(f.q.value.trim() || user)}&key=${encodeURIComponent(key)}`);
        ids = (r.Results || []).slice(0, 60);
        say(`${r.Shaders || ids.length} ${t('résultat(s) Shadertoy')}`);
      } catch (ex) { return say(ex.message, 'err'); }
    }
    if (!ids.length) return say(t('Aucun ID à importer.'), 'err');
    $('#batchGo').disabled = true;
    let n = 0;
    for (const id of ids) {
      try {
        const j = await api('/api/shadertoy?id=' + encodeURIComponent(id) + '&key=' + encodeURIComponent(key));
        if (user && String(j.Shader?.info?.username || '').toLowerCase() !== user) { say(`${id} — ${t('autre auteur, ignoré')}`); continue; }
        if (st.data.shaders.some(x => x.shadertoyUrl && x.shadertoyUrl.endsWith('/' + j.Shader.info.id))) { say(`${j.Shader.info.name} — ${t('déjà présent')}`); continue; }
        const { s, warnings } = await fromShadertoy(j, true);
        s.published = false;
        s.slug = uniqueSlug(slugify(s.title), s.id);
        st.data.shaders.push(s); n++;
        say(`✓ ${s.title}${warnings.length ? ' — ' + warnings.join(', ') : ''}`, 'ok');
      } catch (ex) { say(`${id} — ${ex.message}`, 'err'); }
      await sleep(250);
    }
    $('#batchGo').disabled = false;
    say(`${n} ${t('shader(s) importé(s) en brouillon. Pensez à enregistrer.')}`, 'ok');
    if (n) { renderCards(); markDirty(); loadUploads(); }
  });

  // ------------------------------------------------------------ media library (5.2)
  async function loadUploads() {
    try { st.uploads = await api('/api/uploads'); } catch { st.uploads = []; }
    renderMedia();
    if (st.tab === 'settings') renderSettings();
  }
  function renderMedia() {
    const box = $('#mediaList'); if (!box) return;
    box.innerHTML = st.uploads.length ? st.uploads.map(u => {
      const isImg = /\.(png|jpe?g|webp|gif)$/i.test(u.name);
      return `<figure class="media__item">
        ${isImg ? `<img src="${esc(u.url)}" alt="" loading="lazy">` : `<div class="media__audio">♪<audio controls preload="none" src="${esc(u.url)}"></audio></div>`}
        <figcaption><span class="media__name" title="${esc(u.name)}">${esc(u.name)}</span><span class="mono muted">${fmtSize(u.size)}</span></figcaption>
        <div class="row-btns"><button type="button" class="btn btn--ghost btn--sm" data-copy="${esc(u.url)}">${t('Copier l\'adresse')}</button><button type="button" class="btn btn--ghost btn--sm btn--danger" data-del="${esc(u.name)}">${t('Supprimer')}</button></div>
      </figure>`;
    }).join('') : `<p class="empty">${t('Aucun média pour l\'instant.')}</p>`;
  }
  $('#mediaList').addEventListener('click', async e => {
    const c = e.target.closest('[data-copy]');
    if (c) { navigator.clipboard?.writeText(c.dataset.copy); toast(t('Adresse copiée :') + ' ' + c.dataset.copy); }
    const d = e.target.closest('[data-del]');
    if (d && confirm(t('Supprimer ce fichier ? Les shaders qui l\'utilisent afficheront du bruit à la place.'))) {
      try { await api('/api/uploads/' + encodeURIComponent(d.dataset.del), { method: 'DELETE' }); loadUploads(); } catch (ex) { toast(ex.message, true); }
    }
  });
  async function prepareFile(file) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return file.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9);
  }
  async function uploadFiles(files) {
    for (const file of files) {
      try {
        const data = await prepareFile(file);
        await api('/api/uploads', { method: 'POST', body: { name: file.name, data } });
        toast(`✓ ${file.name}`);
      } catch (ex) { toast(`${file.name} : ${ex.message}`, true); }
    }
    loadUploads();
  }
  $('#mediaFile').addEventListener('change', e => { uploadFiles([...e.target.files]); e.target.value = ''; });
  const dz = $('#dropzone');
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('is-over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('is-over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('is-over'); uploadFiles([...e.dataTransfer.files]); });

  // ------------------------------------------------------------ site content
  function renderSettings() {
    const S = st.data.settings;
    const shaderOpts = st.data.shaders.map(s => `<option value="${esc(s.id)}" ${S.heroShaderId === s.id ? 'selected' : ''}>${esc(s.title)}</option>`).join('');
    const audios = st.uploads.filter(u => /\.(mp3|ogg)$/i.test(u.name));
    const F = (key, label, opts = {}) => {
      const val = en(S[key]);
      const hint = opts.hint ? `<small>${opts.hint}</small>` : '';
      if (opts.area) return `<label class="field"><span>${label}</span><textarea data-k="${key}" rows="${opts.rows || 3}">${esc(Array.isArray(val) ? val.join('\n') : val)}</textarea>${hint}</label>`;
      return `<label class="field"><span>${label}</span><input data-k="${key}" type="${opts.type || 'text'}" value="${esc(val)}" placeholder="${esc(opts.ph || '')}">${hint}</label>`;
    };
    $('#settingsForm').innerHTML = `
      <div class="panel">
        <h3>${t('Identité')}<small>${t('Nom, logo et couleur d\'accent.')}</small></h3>
        <div class="grid3">
          ${F('siteName', t('Nom du site'))}
          ${F('logoText', t('Texte du logo'))}
          <label class="field"><span>${t('Couleur d\'accent')}</span><div class="inline"><input type="color" data-k="accent" value="${esc(S.accent || '#d4ff3a')}"><input data-k="accent" value="${esc(S.accent || '#d4ff3a')}"></div></label>
        </div>
        ${F('tagline', t('Accroche (au-dessus du titre)'))}
        ${F('footerText', t('Texte du pied de page'))}
      </div>
      <div class="panel">
        <h3>${t('Accueil')}<small>${t('Le grand écran d\'ouverture et le manifeste.')}</small></h3>
        <label class="field"><span>${t('Shader de fond (hero)')}</span><select data-k="heroShaderId"><option value="">${t('— Premier de la liste —')}</option>${shaderOpts}</select></label>
        ${F('heroTitle', t('Grand titre'), { area: true, rows: 3, hint: t('Une ligne = une ligne à l\'écran. Entourez un mot d\'astérisques pour l\'italique : *computed*') })}
        ${F('heroSubtitle', t('Sous-titre'), { area: true, rows: 2 })}
        ${F('introText', t('Manifeste (révélé mot par mot au scroll)'), { area: true, rows: 4 })}
        ${F('marqueeText', t('Bandeau défilant'), { hint: t('Le caractère · devient une étoile ✦') })}
      </div>
      <div class="panel">
        <h3>${t('À propos')}</h3>
        ${F('aboutTitle', t('Titre'), { area: true, rows: 2, hint: t('*mot* = italique') })}
        ${F('aboutText', t('Texte'), { area: true, rows: 6, hint: t('Ligne vide = nouveau paragraphe') })}
        ${F('aboutSkills', t('Savoir-faire (un par ligne)'), { area: true, rows: 5 })}
      </div>
      <div class="panel">
        <h3>${t('Contact & réseaux')}</h3>
        ${F('contactTitle', t('Titre de contact'), { area: true, rows: 2 })}
        ${F('contactEmail', t('E-mail'), { type: 'email' })}
        <div class="field"><span>${t('Réseaux sociaux')}</span>
          <div class="socials" id="socials">
            ${(S.socials || []).map((x, k) => `<div class="social"><input data-soc="${k}" data-f="label" value="${esc(x.label)}" placeholder="${t('Nom')}"><input data-soc="${k}" data-f="url" value="${esc(x.url)}" placeholder="https://"><button type="button" class="btn btn--ghost btn--sm" data-socdel="${k}">${t('Retirer')}</button></div>`).join('')}
          </div>
          <div><button type="button" class="btn btn--ghost btn--sm" id="socAdd">${t('+ Ajouter un réseau')}</button></div>
        </div>
      </div>
      <div class="panel">
        <h3>${t('Expérience')}<small>${t('Effets, mode démo et son.')}</small></h3>
        <label class="switch"><input type="checkbox" data-k="postfx" ${S.postfx !== false ? 'checked' : ''}> ${t('Post-process global (grain, aberration, distorsion au défilement)')}</label>
        <div class="grid2">
          ${F('demoSeconds', t('Mode démo : secondes par shader'), { type: 'number', ph: '14' })}
          <label class="field"><span>${t('Mode démo : musique (médiathèque)')}</span><select data-k="demoMusic"><option value="">${t('— Aucune —')}</option>${audios.map(a => `<option value="${esc(a.url)}" ${S.demoMusic === a.url ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        </div>
      </div>
      <div class="panel">
        <h3>${t('Référencement & statistiques')}<small>${t('Adresse publique (aperçus sur X, sitemap) et mesure d\'audience sans cookies.')}</small></h3>
        ${F('siteUrl', t('Adresse publique du site'), { type: 'url', ph: 'https://metaglsl3.github.io/metaglsl' })}
        ${F('goatcounter', t('Code GoatCounter (facultatif)'), { ph: 'metaglsl', hint: t('Créez un compte gratuit sur goatcounter.com, puis indiquez votre code (ex. metaglsl pour metaglsl.goatcounter.com).') })}
        ${F('statsApi', t('Serveur de « j\'aime » et vues (facultatif)'), { type: 'url', ph: 'https://admin.example.com/api', hint: t('Seulement si l\'admin est en ligne (voir DEPLOY.md).') })}
      </div>
      <div class="panel">
        <h3>${t('Performance')}<small>${t('Résolution de rendu des shaders sur le site. La qualité s\'adapte aussi automatiquement si la page ralentit.')}</small></h3>
        <div class="inline"><input type="range" min="0.4" max="1" step="0.05" data-k="quality" value="${esc(S.quality ?? 0.85)}"><span class="mono" id="qVal">${Math.round((S.quality ?? 0.85) * 100)}%</span></div>
      </div>`;
  }
  $('#settingsForm').addEventListener('input', e => {
    const S = st.data.settings, el = e.target;
    if (el.dataset.k) {
      const k = el.dataset.k;
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (k === 'aboutSkills') v = v.split('\n').map(x => x.trim()).filter(Boolean);
      if (k === 'quality') { v = parseFloat(v); $('#qVal').textContent = Math.round(v * 100) + '%'; }
      if (k === 'demoSeconds') v = parseFloat(v) || '';
      if ((k === 'siteUrl' || k === 'statsApi') && v) v = v.trim().replace(/\/+$/, '');
      if (v === '' && ['goatcounter', 'statsApi', 'demoMusic', 'demoSeconds'].includes(k)) delete S[k]; else S[k] = v;
      if (k === 'accent') { $$('[data-k="accent"]').forEach(x => { if (x !== el) x.value = v; }); document.documentElement.style.setProperty('--accent', v); }
      if (k === 'heroShaderId') renderCards();
    }
    if (el.dataset.soc) S.socials[+el.dataset.soc][el.dataset.f] = el.value;
    markDirty();
  });
  $('#settingsForm').addEventListener('click', e => {
    const S = st.data.settings;
    if (e.target.id === 'socAdd') { (S.socials = S.socials || []).push({ label: '', url: '' }); renderSettings(); markDirty(); }
    if (e.target.dataset.socdel) { S.socials.splice(+e.target.dataset.socdel, 1); renderSettings(); markDirty(); }
  });

  // ------------------------------------------------------------ publication (1.3, 1.6)
  let pubPoll = null;
  const PUB_STATE = { idle: 'Pas encore publié depuis le démarrage du serveur.', running: 'Publication en cours…', pushed: 'Envoyé sur GitHub — déploiement en cours (1 à 2 min)…', live: 'En ligne ✓', error: 'Erreur' };
  async function loadPublish() {
    try {
      const j = await api('/api/publish');
      const f = $('#pubCfg');
      ['base', 'branch', 'siteUrl', 'domain'].forEach(k => { if (document.activeElement !== f.elements[k]) f.elements[k].value = j.config[k] || ''; });
      $('#pubSite').href = j.url || (j.config.domain ? `https://${j.config.domain}/` : j.config.siteUrl + '/');
      $('#pubState').className = 'pub-state is-' + j.state;
      $('#pubState').textContent = t(PUB_STATE[j.state] || j.state) + (j.error ? ' — ' + j.error : '') + (j.finishedAt ? ` (${new Date(j.finishedAt).toLocaleTimeString(lang)})` : '');
      $('#pubLog').innerHTML = j.log.map(l => `<li>${esc(l)}</li>`).join('');
      $('#pubGo').disabled = j.state === 'running';
      clearTimeout(pubPoll);
      if ((j.state === 'running' || j.state === 'pushed') && st.tab === 'publish') pubPoll = setTimeout(loadPublish, j.state === 'running' ? 1500 : 5000);
      return j;
    } catch (e) { $('#pubState').textContent = e.message; }
  }
  /** 1.6: every published shader must compile before publishing. */
  function compileCheck() {
    const failures = [];
    for (const s of st.data.shaders.filter(x => x.published !== false)) {
      const key = '__check_' + s.id, r = edStage.compileSpec(key, shaderSpec(s));
      edStage.dispose(key);
      if (!r.ok) failures.push(s.title);
    }
    return { ok: !failures.length && edStage.supported, failures };
  }
  $('#pubGo').addEventListener('click', async () => {
    if (isDirty()) { if (!confirm(t('Des modifications ne sont pas enregistrées. Enregistrer puis publier ?'))) return; if (!(await save())) return; }
    const check = compileCheck();
    if (!check.ok) { $('#pubState').className = 'pub-state is-error'; $('#pubState').textContent = t('Publication refusée : ces shaders publiés ne compilent pas :') + ' ' + check.failures.join(', '); return; }
    try {
      await api('/api/publish', { method: 'POST', body: { message: $('#pubMsg').value, check } });
      $('#pubMsg').value = '';
      loadPublish();
    } catch (e) { toast(e.message, true); }
  });
  $('#pubCfg').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, m = $('#pubCfgMsg');
    try {
      await api('/api/publish/config', { method: 'PUT', body: { base: f.base.value, branch: f.branch.value, siteUrl: f.siteUrl.value, domain: f.domain.value } });
      m.className = 'msg ok'; m.textContent = t('Réglages enregistrés ✓'); loadPublish();
    } catch (ex) { m.className = 'msg err'; m.textContent = ex.message; }
  });

  // ------------------------------------------------------------ security: password, 2FA, accounts
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, m = $('#pwMsg');
    try {
      await api('/api/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } });
      m.className = 'msg ok'; m.textContent = t('Mot de passe modifié ✓');
      f.reset(); st.defaultPassword = false; $('#pwBanner').hidden = true;
    } catch (ex) { m.className = 'msg err'; m.textContent = t(ex.message); }
  });
  function renderSecurity() {
    if (!st.user) return;
    const body = $('#tfaBody');
    body.innerHTML = st.user.totp
      ? `<p class="msg ok">${t('Activée ✓')}</p><form class="inline" id="tfaOff"><input type="password" name="password" placeholder="${t('Mot de passe')}" required autocomplete="current-password"><button class="btn btn--ghost btn--danger" type="submit">${t('Désactiver')}</button></form>`
      : `<button type="button" class="btn btn--ghost" id="tfaSetup">${t('Activer la double authentification')}</button>`;
    $('#usersPanel').hidden = st.user.role !== 'admin';
    if (st.user.role === 'admin') loadUsers();
  }
  $('#tfaBody').addEventListener('click', async e => {
    if (e.target.id !== 'tfaSetup') return;
    try {
      const r = await api('/api/2fa/setup', { method: 'POST' });
      $('#tfaBody').innerHTML = `<ol class="muted small tfa-steps">
          <li>${t('Dans votre application, ajoutez un compte avec cette clé :')}<code class="tfa-key">${esc(r.secret.replace(/(.{4})/g, '$1 ').trim())}</code></li>
          <li>${t('ou ouvrez ce lien sur votre téléphone :')} <a href="${esc(r.url)}">otpauth://…</a></li>
          <li>${t('Puis saisissez le code à 6 chiffres affiché :')}</li></ol>
        <form class="inline" id="tfaOn"><input name="code" inputmode="numeric" placeholder="123456" required autocomplete="one-time-code"><button class="btn btn--accent" type="submit">${t('Vérifier et activer')}</button></form>`;
    } catch (ex) { toast(ex.message, true); }
  });
  $('#tfaBody').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      if (e.target.id === 'tfaOn') { await api('/api/2fa/enable', { method: 'POST', body: { code: e.target.code.value } }); st.user.totp = true; toast(t('Double authentification activée ✓')); }
      if (e.target.id === 'tfaOff') { await api('/api/2fa/disable', { method: 'POST', body: { password: e.target.password.value } }); st.user.totp = false; toast(t('Double authentification désactivée')); }
      renderSecurity();
    } catch (ex) { toast(t(ex.message), true); }
  });
  async function loadUsers() {
    try {
      const list = await api('/api/users');
      $('#users').innerHTML = list.map(u => `<li><span><b>${esc(u.name)}</b> <span class="mono muted">${u.role === 'admin' ? t('administrateur') : t('éditeur')}${u.totp ? ' · 2FA' : ''}</span></span>${u.name !== st.user.name ? `<button type="button" class="btn btn--ghost btn--sm btn--danger" data-deluser="${esc(u.name)}">${t('Supprimer')}</button>` : `<span class="mono muted">${t('vous')}</span>`}</li>`).join('');
    } catch { }
  }
  $('#users').addEventListener('click', async e => {
    const n = e.target.dataset.deluser;
    if (!n || !confirm(t('Supprimer le compte') + ` « ${n} » ?`)) return;
    try { await api('/api/users/' + n, { method: 'DELETE' }); loadUsers(); } catch (ex) { toast(ex.message, true); }
  });
  $('#userAdd').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, m = $('#userMsg');
    try {
      await api('/api/users', { method: 'POST', body: { name: f.name.value.trim().toLowerCase(), password: f.password.value, role: f.role.value } });
      m.className = 'msg ok'; m.textContent = t('Compte créé ✓'); f.reset(); loadUsers();
    } catch (ex) { m.className = 'msg err'; m.textContent = ex.message; }
  });
  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(st.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `metaglsl-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#importFile').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!d.settings || !Array.isArray(d.shaders)) throw new Error(t('Fichier non reconnu'));
      if (!confirm(`${t('Remplacer le contenu actuel par ce fichier')} (${d.shaders.length} shaders) ? ${t('Vous pourrez encore annuler (Ctrl+Z) avant d\'enregistrer.')}`)) return;
      st.data = d; renderCards(); renderSettings(); markDirty();
      toast(t('Import chargé — cliquez sur Enregistrer pour l\'appliquer'));
    } catch (ex) { toast(ex.message, true); }
    e.target.value = '';
  });
  async function loadBackups() {
    try {
      const list = await api('/api/backups');
      $('#backups').innerHTML = list.length ? list.map(f => {
        const m = f.match(/site-(\d{4})-(\d\d)-(\d\d)T(\d\d)-(\d\d)-(\d\d)/);
        const label = m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`).toLocaleString(lang) : f;
        return `<li><span>${esc(label)}</span><button class="btn btn--ghost btn--sm" data-restore="${esc(f)}">${t('Restaurer')}</button></li>`;
      }).join('') : `<li><span>${t('Aucune sauvegarde pour l\'instant.')}</span></li>`;
    } catch { }
  }
  $('#backups').addEventListener('click', async e => {
    const f = e.target.dataset.restore; if (!f) return;
    if (!confirm(t('Restaurer cette version ? L\'état actuel sera lui-même sauvegardé.'))) return;
    try { await api('/api/restore', { method: 'POST', body: { file: f } }); await load(); loadBackups(); toast(t('Version restaurée ✓')); }
    catch (ex) { toast(ex.message, true); }
  });

  // ------------------------------------------------------------ global shortcuts
  $('#save').addEventListener('click', save);
  addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 's') {
      e.preventDefault();
      if (mode === 'editor') { if (applyEditor()) save(); }
      else if (mode === 'app') save();
    }
    const typing = e.target.closest('input, textarea, select, .cm-editor, [contenteditable]');
    if (mode === 'app' && mod && !typing && (k === 'z' || k === 'y')) {
      e.preventDefault();
      if (k === 'y' || (k === 'z' && e.shiftKey)) redo(); else undo();
    }
    if (e.key === 'Escape' && mode === 'editor' && !document.fullscreenElement && !$$('dialog').some(d => d.open)) closeEditor();
  });
  addEventListener('beforeunload', e => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

  // ------------------------------------------------------------ English translations of the admin UI
  const EN = {
    'Utilisateur': 'Username', 'Mot de passe': 'Password', 'Code à 6 chiffres (application d\'authentification)': '6-digit code (authenticator app)', 'Entrer': 'Sign in', '← Retour au site': '← Back to the site',
    'Shaders': 'Shaders', 'Médias': 'Media', 'Contenu du site': 'Site content', 'Publication': 'Publishing', 'Sécurité & sauvegardes': 'Security & backups', 'Voir le site ↗': 'View site ↗', 'Déconnexion': 'Sign out',
    'Annuler (Ctrl+Z)': 'Undo (Ctrl+Z)', 'Rétablir (Ctrl+Y)': 'Redo (Ctrl+Y)', 'Modifications non enregistrées': 'Unsaved changes', 'Enregistrer': 'Save',
    '⚠ Vous utilisez le mot de passe par défaut.': '⚠ You are using the default password.', 'Changez-le maintenant →': 'Change it now →', 'Restaurer': 'Restore', 'Ignorer': 'Dismiss',
    'Rechercher un shader…': 'Search shaders…', 'Import en lot': 'Batch import', 'Importer depuis Shadertoy': 'Import from Shadertoy', '+ Nouveau shader': '+ New shader',
    'Glissez-déposez les cartes pour changer l\'ordre d\'affichage sur le site. ★ = mis en avant sur l\'accueil.': 'Drag and drop the cards to change the order on the site. ★ = featured on the home page.',
    'Déposez des images ou des sons ici': 'Drop images or sounds here', 'ou cliquez pour choisir · PNG, JPEG, WebP, GIF, MP3, OGG · les images de plus de 2048 px sont réduites': 'or click to choose · PNG, JPEG, WebP, GIF, MP3, OGG · images larger than 2048 px are resized',
    'Publier le site': 'Publish the site', 'Génère docs/, vérifie que tout compile, puis commit et push vers GitHub. Le site est en ligne 1 à 2 minutes plus tard.': 'Builds docs/, checks that everything compiles, then commits and pushes to GitHub. The site is live 1–2 minutes later.',
    'Message (facultatif)': 'Message (optional)', 'Ex : nouveau shader Liquid Chrome': 'e.g. new shader Liquid Chrome', 'Publier maintenant': 'Publish now', 'Ouvrir le site en ligne ↗': 'Open the live site ↗',
    'Réglages de publication': 'Publishing settings', 'Dépôt GitHub Pages et nom de domaine.': 'GitHub Pages repository and domain name.', 'Nom du dépôt (base)': 'Repository name (base)', 'Vide si le site est à la racine d\'un domaine.': 'Empty if the site is at the root of a domain.',
    'Branche': 'Branch', 'Adresse publique du site': 'Public site address', 'Nom de domaine personnel (facultatif)': 'Custom domain (optional)', 'Crée le fichier CNAME. Voir README → Nom de domaine.': 'Writes the CNAME file. See README → Custom domain.', 'Enregistrer les réglages': 'Save settings',
    'Mot de passe actuel': 'Current password', 'Nouveau mot de passe (8 caractères min.)': 'New password (8 characters min.)', 'Changer le mot de passe': 'Change password',
    'Double authentification (2FA)': 'Two-factor authentication (2FA)', 'Un code à 6 chiffres d\'une application (Aegis, Google Authenticator, 1Password…) en plus du mot de passe.': 'A 6-digit code from an app (Aegis, Google Authenticator, 1Password…) on top of the password.',
    'Comptes': 'Accounts', 'Administrateur : tout. Éditeur : shaders, médias et contenu (pas de publication ni de sécurité).': 'Administrator: everything. Editor: shaders, media and content (no publishing, no security).',
    'nom': 'name', 'mot de passe (8+)': 'password (8+)', 'Éditeur': 'Editor', 'Administrateur': 'Administrator', 'Ajouter': 'Add', 'Export / import': 'Export / import',
    'Téléchargez tout le contenu (shaders + textes) en JSON, ou restaurez un fichier exporté.': 'Download all the content (shaders + texts) as JSON, or restore an exported file.', 'Exporter le JSON': 'Export JSON', 'Importer un JSON': 'Import JSON',
    'Sauvegardes automatiques': 'Automatic backups', 'Une copie est créée à chaque enregistrement (30 dernières conservées).': 'A copy is made at every save (last 30 kept).',
    '← Retour': '← Back', 'Historique': 'History', 'Aperçu site': 'Site preview', 'Supprimer': 'Delete', 'Valider': 'Apply', 'Pause': 'Pause', 'Lecture': 'Play', 'Caméra': 'Camera', 'Micro': 'Mic',
    'Compilation auto · Ctrl+Entrée = compiler · Ctrl+F = rechercher · Ctrl+Espace = complétion': 'Auto compile · Ctrl+Enter = compile · Ctrl+F = search · Ctrl+Space = completion',
    'Collez le lien ou l\'ID d\'un shader public + API. Il faut une clé API personnelle (gratuite) :': 'Paste the link or ID of a public + API shader. You need a personal (free) API key:', 'Lien ou ID du shader': 'Shader link or ID', 'Clé API Shadertoy': 'Shadertoy API key',
    'Copier les textures dans la médiathèque': 'Copy textures into the media library', 'Annuler': 'Cancel', 'Importer': 'Import', 'Liens ou IDs (un par ligne)': 'Links or IDs (one per line)', '… ou recherche Shadertoy': '… or Shadertoy search', 'Filtrer par utilisateur': 'Filter by user',
    'Les shaders importés arrivent en brouillon : rien n\'est publié sans votre accord.': 'Imported shaders arrive as drafts: nothing is published without your approval.', 'Fermer': 'Close',
    'Historique du code': 'Code history', 'Restaurer cette version': 'Restore this version', 'Aperçu comme sur le site': 'Preview as on the site', 'Données non enregistrées incluses · rien n\'est publié': 'Unsaved data included · nothing is published', 'Carte (page Work)': 'Card (Work page)', 'Page détail': 'Detail page', 'Mobile': 'Mobile',
    'Erreur': 'Error', 'Enregistré ✓': 'Saved ✓', 'Des modifications non enregistrées du': 'Unsaved changes from', 'ont été retrouvées.': 'were found.', 'Un nouveau shader non validé': 'An unapplied new shader', 'a été retrouvé.': 'was found.', 'Sans titre': 'Untitled',
    'Des modifications ne sont pas enregistrées. Se déconnecter quand même ?': 'Some changes are not saved. Sign out anyway?', 'administrateur': 'administrator', 'éditeur': 'editor', 'vous': 'you',
    'Ajoutez, modifiez, réordonnez vos shaders Shadertoy.': 'Add, edit and reorder your Shadertoy shaders.', 'Images et sons utilisés comme textures, musiques ou couvertures.': 'Images and sounds used as textures, music or covers.',
    'Tous les textes, couleurs et réglages de la page publique.': 'All the texts, colours and settings of the public site.', 'Mettre le site en ligne sur GitHub Pages en un clic.': 'Put the site online on GitHub Pages in one click.', 'Mot de passe, double authentification, comptes, export et restauration.': 'Password, two-factor authentication, accounts, export and restore.',
    'Fond accueil': 'Home background', 'passes': 'passes', 'Lourd': 'Heavy', 'Brouillon': 'Draft', 'Mettre en avant sur l\'accueil': 'Feature on the home page', 'Publier': 'Publish', 'Passer en brouillon': 'Make draft', 'Dupliquer': 'Duplicate', 'Glisser pour réordonner': 'Drag to reorder', '+ Ajouter un shader': '+ Add a shader', 'Aucun résultat.': 'No result.',
    '(copie)': '(copy)', 'Shader dupliqué (en brouillon)': 'Shader duplicated (as a draft)', 'Nouveau shader': 'New shader', 'Un brouillon non validé de ce shader existe': 'An unapplied draft of this shader exists', 'Le restaurer ?': 'Restore it?', 'Fermer sans valider les modifications de ce shader ?': 'Close without applying the changes to this shader?',
    'Retirer': 'Remove', '+ Passe…': '+ Pass…', 'Retirer la passe': 'Remove the pass', 'Common : code partagé, ajouté au début de chaque passe.': 'Common: shared code, prepended to every pass.', 'Sound : rendu en audio (bouton ♪ de l\'aperçu).': 'Sound: rendered as audio (♪ button of the preview).',
    'Basic': 'Basic', 'Textures': 'Textures', 'Cubemaps': 'Cubemaps', 'Volumes': 'Volumes', 'Buffers': 'Buffers', 'Inputs': 'Inputs', 'Image': 'Image', 'Image (URL / médiathèque)': 'Image (URL / media library)', 'Médiathèque…': 'Media library…', 'Black': 'Black',
    'WebGL indisponible': 'WebGL unavailable', 'erreurs': 'errors', 'erreur': 'error', 'Compilé': 'Compiled', 'Astuce : déclarez': 'Tip: declare', 'ou': 'or', 'pour obtenir des réglages ici et sur la page du shader.': 'to get controls here and on the shader page.', 'Valeurs par défaut': 'Defaults',
    'Accès à la caméra refusé': 'Camera access denied', 'Accès au micro refusé': 'Microphone access denied', 'La passe Sound ne compile pas': 'The Sound pass does not compile',
    'Titre': 'Title', 'Adresse (slug)': 'Address (slug)', 'Sous-titre': 'Subtitle', 'Description': 'Description', 'mot': 'word', 'italique': 'italic', 'Tags (virgules)': 'Tags (commas)', 'Année': 'Year', 'Auteur': 'Author', 'Série': 'Series', 'aucune': 'none', 'Vignette à (secondes)': 'Thumbnail at (seconds)', 'Couleur de secours': 'Fallback colour', 'Lien Shadertoy': 'Shadertoy link',
    'Publié': 'Published', 'Mis en avant': 'Featured', 'Fond de l\'accueil': 'Home background', 'Image fixe sur mobile, rendu live seulement au survol': 'Still image on mobile, live render on hover only', 'Shader lourd': 'Heavy shader', 'Vignette actuelle (régénérée à chaque validation)': 'Current thumbnail (regenerated at every apply)',
    'Making-of (page Process)': 'Making-of (Process page)', 'Chaque étape garde une copie du code Image. Elles apparaissent sur la page du shader avec un curseur avant / après.': 'Each step keeps a copy of the Image code. They appear on the shader page with a before / after slider.',
    'Titre de l\'étape': 'Step title', 'Explication': 'Explanation', 'lignes': 'lines', 'Remplacer par le code actuel': 'Replace with the current code', 'Voir dans l\'aperçu': 'Show in preview', '+ Ajouter une étape (code Image actuel)': '+ Add a step (current Image code)', 'Étape': 'Step', 'Supprimer cette étape ?': 'Delete this step?',
    'Aperçu de l\'étape — modifiez le code pour revenir': 'Step preview — edit the code to go back', 'Cette étape ne compile pas': 'This step does not compile', 'brouillon auto': 'autosaved',
    'Donnez un titre au shader': 'Give the shader a title', 'Le code contient des erreurs de compilation. Valider quand même ?': 'The code has compile errors. Apply anyway?', 'Shader validé — pensez à enregistrer': 'Shader applied — remember to save', 'Vignette non enregistrée :': 'Thumbnail not saved:',
    'Supprimer définitivement': 'Permanently delete', 'Shader supprimé — pensez à enregistrer': 'Shader deleted — remember to save', 'Pas encore d\'historique : il se remplit à chaque enregistrement.': 'No history yet: it fills up at every save.', 'Identique au code actuel.': 'Same as the current code.', 'Version restaurée dans l\'éditeur — validez pour la garder': 'Version restored in the editor — apply to keep it',
    'Texture non copiée :': 'Texture not copied:', 'Cubemap remplacée par « Sky »': 'Cubemap replaced by “Sky”', 'non pris en charge, remplacé par du bruit': 'not supported, replaced by noise', 'Pas de passe Image': 'No Image pass', 'La passe « Cube A » n\'est pas prise en charge.': 'The “Cube A” pass is not supported.',
    'ID et clé requis.': 'ID and key required.', 'Import en cours…': 'Importing…', 'Clé API requise.': 'API key required.', 'résultat(s) Shadertoy': 'Shadertoy result(s)', 'Aucun ID à importer.': 'No ID to import.', 'autre auteur, ignoré': 'other author, skipped', 'déjà présent': 'already there', 'shader(s) importé(s) en brouillon. Pensez à enregistrer.': 'shader(s) imported as drafts. Remember to save.',
    'Copier l\'adresse': 'Copy address', 'Aucun média pour l\'instant.': 'No media yet.', 'Adresse copiée :': 'Address copied:', 'Supprimer ce fichier ? Les shaders qui l\'utilisent afficheront du bruit à la place.': 'Delete this file? Shaders using it will show noise instead.',
    'Identité': 'Identity', 'Nom, logo et couleur d\'accent.': 'Name, logo and accent colour.', 'Nom du site': 'Site name', 'Texte du logo': 'Logo text', 'Couleur d\'accent': 'Accent colour', 'Accroche (au-dessus du titre)': 'Tagline (above the title)', 'Texte du pied de page': 'Footer text',
    'Accueil': 'Home', 'Le grand écran d\'ouverture et le manifeste.': 'The opening screen and the manifesto.', 'Shader de fond (hero)': 'Background shader (hero)', '— Premier de la liste —': '— First of the list —', 'Grand titre': 'Main title', 'Une ligne = une ligne à l\'écran. Entourez un mot d\'astérisques pour l\'italique : *computed*': 'One line = one line on screen. Wrap a word in asterisks for italics: *computed*',
    'Manifeste (révélé mot par mot au scroll)': 'Manifesto (revealed word by word on scroll)', 'Bandeau défilant': 'Marquee', 'Le caractère · devient une étoile ✦': 'The · character becomes a ✦ star', 'À propos': 'About', '*mot* = italique': '*word* = italic', 'Texte': 'Text', 'Ligne vide = nouveau paragraphe': 'Empty line = new paragraph', 'Savoir-faire (un par ligne)': 'Skills (one per line)',
    'Contact & réseaux': 'Contact & social', 'Titre de contact': 'Contact title', 'E-mail': 'E-mail', 'Réseaux sociaux': 'Social networks', 'Nom': 'Name', '+ Ajouter un réseau': '+ Add a network',
    'Expérience': 'Experience', 'Effets, mode démo et son.': 'Effects, demo mode and sound.', 'Post-process global (grain, aberration, distorsion au défilement)': 'Global post-process (grain, aberration, scroll distortion)', 'Mode démo : secondes par shader': 'Demo mode: seconds per shader', 'Mode démo : musique (médiathèque)': 'Demo mode: music (media library)', '— Aucune —': '— None —',
    'Référencement & statistiques': 'SEO & statistics', 'Adresse publique (aperçus sur X, sitemap) et mesure d\'audience sans cookies.': 'Public address (previews on X, sitemap) and cookie-free analytics.', 'Code GoatCounter (facultatif)': 'GoatCounter code (optional)',
    'Créez un compte gratuit sur goatcounter.com, puis indiquez votre code (ex. metaglsl pour metaglsl.goatcounter.com).': 'Create a free account on goatcounter.com, then enter your code (e.g. metaglsl for metaglsl.goatcounter.com).', 'Serveur de « j\'aime » et vues (facultatif)': 'Likes and views server (optional)', 'Seulement si l\'admin est en ligne (voir DEPLOY.md).': 'Only if the admin is online (see DEPLOY.md).',
    'Performance': 'Performance', 'Résolution de rendu des shaders sur le site. La qualité s\'adapte aussi automatiquement si la page ralentit.': 'Render resolution of the shaders on the site. Quality also adapts automatically when the page slows down.',
    'Pas encore publié depuis le démarrage du serveur.': 'Not published since the server started.', 'Publication en cours…': 'Publishing…', 'Envoyé sur GitHub — déploiement en cours (1 à 2 min)…': 'Pushed to GitHub — deploying (1–2 min)…', 'En ligne ✓': 'Online ✓',
    'Des modifications ne sont pas enregistrées. Enregistrer puis publier ?': 'Some changes are not saved. Save, then publish?', 'Publication refusée : ces shaders publiés ne compilent pas :': 'Publishing refused: these published shaders do not compile:', 'Réglages enregistrés ✓': 'Settings saved ✓',
    'Mot de passe modifié ✓': 'Password changed ✓', 'Activée ✓': 'Enabled ✓', 'Désactiver': 'Disable', 'Activer la double authentification': 'Enable two-factor authentication', 'Dans votre application, ajoutez un compte avec cette clé :': 'In your app, add an account with this key:', 'ou ouvrez ce lien sur votre téléphone :': 'or open this link on your phone:',
    'Puis saisissez le code à 6 chiffres affiché :': 'Then type the 6-digit code shown:', 'Vérifier et activer': 'Verify and enable', 'Double authentification activée ✓': 'Two-factor authentication enabled ✓', 'Double authentification désactivée': 'Two-factor authentication disabled',
    'Supprimer le compte': 'Delete the account', 'Compte créé ✓': 'Account created ✓', 'Fichier non reconnu': 'Unrecognised file', 'Remplacer le contenu actuel par ce fichier': 'Replace the current content with this file', 'Vous pourrez encore annuler (Ctrl+Z) avant d\'enregistrer.': 'You can still undo (Ctrl+Z) before saving.',
    'Import chargé — cliquez sur Enregistrer pour l\'appliquer': 'Import loaded — click Save to apply it', 'Aucune sauvegarde pour l\'instant.': 'No backup yet.', 'Restaurer cette version ? L\'état actuel sera lui-même sauvegardé.': 'Restore this version? The current state will be backed up too.', 'Version restaurée ✓': 'Version restored ✓',
    'Incorrect username or password': 'Incorrect username or password', 'Two-factor code required': 'Two-factor code required'
  };
  const FR_ERRORS = { 'Incorrect username or password': 'Nom d\'utilisateur ou mot de passe incorrect', 'Two-factor code required': 'Code de double authentification requis', 'Invalid two-factor code': 'Code de double authentification invalide', 'Too many attempts, try again later.': 'Trop de tentatives, réessayez plus tard.', 'Current password is incorrect': 'Mot de passe actuel incorrect', '8 characters minimum': '8 caractères minimum', 'Incorrect password': 'Mot de passe incorrect' };

  // ------------------------------------------------------------ start
  translateDOM();
  (async () => {
    try {
      const me = await api('/api/me', { noRedirect: true });
      if (me.authed) { csrf = me.csrf; st.user = me.user; st.defaultPassword = me.defaultPassword; enterApp(); }
      else showLogin();
    } catch {
      showLogin();
      $('.login__err').textContent = t('Serveur injoignable — lancez « node server.js ».');
    }
  })();
})();

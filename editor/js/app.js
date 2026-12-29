/* The editor app: project list, add/edit/delete, cover image, drafts, preview and publish. */
(function () {
  'use strict';
  var C = ZZ.config, gh = ZZ.gh, IM = ZZ.images, K = ZZ.content, D = ZZ.drafts;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  var index = null;          // editor/projects.json
  var mode = null;           // 'new' | 'edit' | 'page'
  var current = null;        // the project (or page) being edited
  var originalHtml = null;   // its page as it was when opened
  var cover = null;          // {source, auto, focus, fit, changed}
  var busy = false, slugTouched = false, draftKey = null, saveTimer = null, loading = false;
  var blocksEl = $('#blocks');

  var catLabel = {};
  C.categories.forEach(function (c) { catLabel[c[0]] = c[1]; });

  /* ================= Views & routing ================= */

  function show(id) {
    $$('.view').forEach(function (v) { v.hidden = v.id !== id; });
    $('#preview-wrap').hidden = true;
    window.scrollTo(0, 0);
  }

  async function route() {
    if (busy) return;
    if (!gh.hasToken()) { show('view-connect'); return; }
    var h = location.hash.replace(/^#\/?/, '');
    try {
      if (h === 'new') await openNew();
      else if (h === 'change') await openChange();
      else if (h.indexOf('edit/') === 0) await openEdit(decodeURIComponent(h.slice(5)));
      else if (h.indexOf('page/') === 0) await openPage(decodeURIComponent(h.slice(5)));
      else await openHome();
    } catch (e) {
      show('view-home');
      homeMsg('Something went wrong: ' + gh.friendlyError(e), 'bad');
    }
  }
  window.addEventListener('hashchange', route);
  // A link to the page you're already on (e.g. "Keep editing") reopens it fresh.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-reopen]');
    if (!a) return;
    e.preventDefault();
    if (location.hash === a.getAttribute('href')) route(); else location.hash = a.getAttribute('href');
  });

  /* ================= Connect ================= */

  $('#connect-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var msg = $('#connect-msg');
    gh.setToken($('#token').value.trim());
    msg.className = 'msg'; msg.textContent = 'Checking…';
    try {
      await gh.checkAccess();
      gh.saveToken();
      $('#token').value = ''; msg.textContent = '';
      connected();
      route();
    } catch (err) {
      msg.className = 'msg bad';
      msg.textContent = err.status === 401 ? 'GitHub didn\'t accept that key. Copy it again and paste the whole thing.' :
        err.status === 404 ? 'That key can\'t see the website repository. Under Repository access, choose ' + C.repo + '.' :
        gh.friendlyError(err);
    }
  });

  function connected() {
    $('#disconnect').hidden = false;
    $('#who').textContent = 'Publishing to ' + C.owner + '/' + C.repo;
  }

  $('#disconnect').addEventListener('click', function (e) {
    e.preventDefault();
    if (!confirm('Remove the access key from this browser? You\'ll need to paste a key again to use the editor here.')) return;
    gh.clearToken();
    location.hash = '#/';
    location.reload();
  });

  /* ================= Project list ================= */

  function homeMsg(text, kind) {
    ['#home-msg', '#change-msg'].forEach(function (id) { var m = $(id); m.className = 'msg ' + (kind || ''); m.textContent = text || ''; });
  }

  async function loadIndex() { index = await gh.readJSON(C.indexPath); return index; }

  // The start screen: two big choices, plus any unpublished work.
  async function openHome() {
    show('view-home');
    homeMsg(sessionStorage.getItem('zz-flash') || '', 'ok');
    sessionStorage.removeItem('zz-flash');
    renderDrafts();
    if (!index) loadIndex().catch(function () {});
  }

  // The list of pages and projects to change.
  async function openChange() {
    show('view-change');
    if (!index) homeMsg('Loading projects…');
    await loadIndex();
    homeMsg('');
    renderPages();
    renderList();
    if (window.innerWidth > 600) $('#search').focus();   // no pop-up keyboard on phones
  }

  function coverThumb(p) {
    var t = p.coverTiles || {};
    return t[ZZ.sizeKey(C.tileDefault)] || t[Object.keys(t)[0]] || p.coverSource || '';
  }

  function renderList() {
    var q = $('#search').value.trim().toLowerCase();
    var ul = $('#project-list');
    ul.innerHTML = '';
    var shown = 0;
    index.projects.forEach(function (p) {
      var cats = p.cats.map(function (c) { return catLabel[c] || c; }).join(', ');
      if (q && (p.title + ' ' + cats + ' ' + p.slug).toLowerCase().indexOf(q) < 0) return;
      shown++;
      var li = document.createElement('li');
      var src = coverThumb(p);
      li.innerHTML =
        (src ? '<img class="pic" alt="" loading="lazy" src="' + K.esc(src) + '">' : '<span class="pic"></span>') +
        '<div class="info"><div class="name">' + K.esc(p.title) +
        (p.home ? '<span class="badge">Homepage</span>' : '') +
        (!src ? '<span class="badge warn">No cover image</span>' : '') + '</div>' +
        '<div class="meta">' + K.esc(cats || 'Not in any category') + '</div></div>' +
        '<div class="acts"><a class="button" href="/' + p.slug + '/" target="_blank" rel="noopener">View</a>' +
        '<a class="button primary" href="#/edit/' + encodeURIComponent(p.slug) + '">Edit</a></div>';
      ul.appendChild(li);
    });
    if (!shown) ul.innerHTML = '<li class="small">No projects match “' + K.esc(q) + '”.</li>';
  }
  $('#search').addEventListener('input', function () { if (index) renderList(); });

  function renderPages() {
    var ul = $('#page-list');
    ul.innerHTML = '';
    (index.pages || []).forEach(function (p) {
      var li = document.createElement('li');
      li.innerHTML = '<div class="info"><div class="name">' + K.esc(p.title) + '</div></div>' +
        '<div class="acts"><a class="button" href="/' + p.slug + '/" target="_blank" rel="noopener">View</a>' +
        '<a class="button primary" href="#/page/' + encodeURIComponent(p.slug) + '">Edit</a></div>';
      ul.appendChild(li);
    });
  }

  async function renderDrafts() {
    var box = $('#drafts');
    var keys = await D.keys();
    box.innerHTML = '';
    box.hidden = !keys.length;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], d = await D.load(k);
      if (!d) continue;
      var href = k === 'new' ? '#/new' : k.indexOf('edit:') === 0 ? '#/edit/' + encodeURIComponent(k.slice(5)) : '#/page/' + encodeURIComponent(k.slice(5));
      var what = k === 'new' ? 'New project' + (d.title ? ': “' + d.title + '”' : '') : 'Changes to “' + (d.title || k.slice(5)) + '”';
      var row = document.createElement('div');
      row.className = 'row between';
      row.innerHTML = '<p>Not published yet: <strong>' + K.esc(what) + '</strong> <span class="small">(saved ' + ago(d.savedAt) + ')</span></p>' +
        '<div class="row"><a class="button primary" href="' + href + '">Continue</a> <button type="button">Throw away</button></div>';
      (function (key) {
        row.querySelector('button').onclick = async function () {
          if (!confirm('Throw away this unpublished work?')) return;
          await D.remove(key); renderDrafts();
        };
      })(k);
      box.appendChild(row);
    }
  }

  function ago(t) {
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    if (h < 24) return h + ' hour' + (h > 1 ? 's' : '') + ' ago';
    return new Date(t).toLocaleDateString();
  }

  /* ================= Opening the form ================= */

  function resetForm() {
    resetAddRow();
    blocksEl.innerHTML = '';
    $('#title').value = ''; $('#slug').value = '';
    $('#slug').readOnly = false; slugTouched = false;
    $$('#cats input').forEach(function (i) { i.checked = false; });
    $('#home').checked = false;
    cover = { source: null, auto: true, focus: { x: 0.5, y: 0.5 }, fit: 'crop', changed: false };
    $$('input[name=fit]').forEach(function (r) { r.checked = r.value === 'crop'; });
    $('#cover-pick').hidden = true;
    hideProgress();
    $('#draft-banner').hidden = true;
    $('#publish-btn').disabled = false;
    ['title-field', 'slug-field', 'cats-field', 'cover-field', 'home-field', 'danger'].forEach(function (id) { $('#' + id).hidden = false; });
  }

  async function openNew() {
    loading = true;
    show('view-form');
    resetForm();
    mode = 'new'; current = null; originalHtml = null; draftKey = 'new';
    $('#form-heading').textContent = 'Add a new project';
    backLink('#/', '← Start');
    $('#form-intro').hidden = false;
    $('#slug-hint').textContent = 'Filled in from the title. Lowercase letters, numbers and dashes only.';
    $('#danger').hidden = true;
    $('#publish-btn').textContent = 'Publish';
    $('#cover-auto').hidden = true;
    addBlock('text');
    if (!index) loadIndex().catch(function () {});
    loading = false;
    await offerDraft();
    refreshCover();
  }

  async function openEdit(slug) {
    loading = true;
    show('view-form');
    resetForm();
    $('#form-heading').textContent = 'Loading…';
    backLink('#/change', '← Back to the list');
    await loadIndex();
    current = index.projects.filter(function (p) { return p.slug === slug; })[0];
    if (!current) { location.hash = '#/change'; return; }
    mode = 'edit'; draftKey = 'edit:' + slug;
    originalHtml = await gh.read(slug + '/index.html');
    $('#form-heading').textContent = 'Edit: ' + current.title;
    $('#form-intro').hidden = true;
    $('#title').value = current.title;
    $('#slug').value = slug; $('#slug').readOnly = true;
    $('#slug-hint').textContent = 'The web address of an existing project can\'t be changed here (links elsewhere point to it).';
    $$('#cats input').forEach(function (i) { i.checked = current.cats.indexOf(i.value) >= 0; });
    $('#home').checked = !!current.home;
    K.parseContent(K.getContent(originalHtml) || '').forEach(function (b) { addBlock(b.type, b); });
    cover = {
      source: current.coverSource || null, auto: !current.coverSource,
      focus: current.focus || { x: 0.5, y: 0.5 }, fit: current.fit || 'crop', changed: false
    };
    $$('input[name=fit]').forEach(function (r) { r.checked = r.value === cover.fit; });
    $('#cover-auto').hidden = cover.auto;
    $('#danger').hidden = false;
    $('#publish-btn').textContent = 'Save changes';
    loading = false;
    await offerDraft();
    refreshCover();
  }

  async function openPage(slug) {
    loading = true;
    show('view-form');
    resetForm();
    backLink('#/change', '← Back to the list');
    await loadIndex();
    current = (index.pages || []).filter(function (p) { return p.slug === slug; })[0];
    if (!current) { location.hash = '#/change'; return; }
    mode = 'page'; draftKey = 'page:' + slug;
    originalHtml = await gh.read(slug + '/index.html');
    $('#form-heading').textContent = 'Edit page: ' + current.title;
    $('#form-intro').hidden = true;
    $('#title').value = current.title;
    ['title-field', 'slug-field', 'cats-field', 'cover-field', 'home-field', 'danger'].forEach(function (id) { $('#' + id).hidden = true; });
    K.parseContent(K.getContent(originalHtml) || '').forEach(function (b) { addBlock(b.type, b); });
    $('#publish-btn').textContent = 'Save changes';
    loading = false;
    await offerDraft();
  }

  function backLink(href, text) { var a = $('#back-link'); a.href = href; a.textContent = text; }

  /* ================= Drafts ================= */

  function scheduleSave() {
    if (loading || !draftKey) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { D.save(draftKey, snapshot()); }, 700);
  }

  function snapshot() {
    return {
      title: $('#title').value, slug: $('#slug').value, slugTouched: slugTouched,
      cats: checkedCats(), home: $('#home').checked,
      blocks: readBlocks().map(function (b) { var c = Object.assign({}, b); delete c._large; return c; }),
      cover: { source: cover.source, auto: cover.auto, focus: cover.focus, fit: cover.fit, changed: cover.changed }
    };
  }

  async function offerDraft() {
    var d = await D.load(draftKey);
    var banner = $('#draft-banner');
    if (!d) { banner.hidden = true; return; }
    banner.innerHTML = '<p>You have unpublished work here from ' + ago(d.savedAt) + '.</p>' +
      '<div class="row"><button type="button" class="primary" id="draft-restore">Bring it back</button>' +
      '<button type="button" id="draft-discard">Start fresh</button></div>';
    banner.hidden = false;
    $('#draft-restore').onclick = function () { applyDraft(d); banner.hidden = true; };
    $('#draft-discard').onclick = function () { D.remove(draftKey); banner.hidden = true; };
  }

  function applyDraft(d) {
    loading = true;
    $('#title').value = d.title || '';
    if (mode === 'new') { $('#slug').value = d.slug || ''; slugTouched = !!d.slugTouched; }
    $$('#cats input').forEach(function (i) { i.checked = (d.cats || []).indexOf(i.value) >= 0; });
    $('#home').checked = !!d.home;
    blocksEl.innerHTML = '';
    (d.blocks || []).forEach(function (b) { addBlock(b.type, b); });
    if (d.cover) {
      cover = d.cover;
      $$('input[name=fit]').forEach(function (r) { r.checked = r.value === cover.fit; });
      $('#cover-auto').hidden = cover.auto;
    }
    loading = false;
    refreshCover();
  }

  /* ================= Blocks ================= */

  function addBlock(type, data) {
    var b = data ? data : { type: type };
    b.type = type;
    var li = $('#tpl-' + type).content.firstElementChild.cloneNode(true);
    li._b = b;
    var tools = $('.tools', li);
    [['↑', 'Move up', -1], ['↓', 'Move down', 1]].forEach(function (t) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.textContent = t[0]; btn.title = t[1]; btn.setAttribute('aria-label', t[1]);
      btn.onclick = function () {
        var lis = $$('#blocks > li'), i = lis.indexOf(li), sib = lis[i + t[2]];
        if (sib) blocksEl.insertBefore(li, t[2] < 0 ? sib : sib.nextSibling);
        changed();
      };
      tools.appendChild(btn);
    });
    var del = document.createElement('button');
    del.type = 'button'; del.textContent = 'Remove';
    del.onclick = function () {
      if ((type === 'html' || (type === 'text' && $('textarea', li).value.trim())) && !confirm('Remove this block?')) return;
      li.remove(); changed();
    };
    tools.appendChild(del);
    setupBlockDrag(li);

    if (type === 'text') { $('textarea', li).value = b.text || ''; setupFormatting(li); }
    if (type === 'image') {
      var im = $('.thumb', li);
      im.src = b.file ? URL.createObjectURL(b.file) : b.url;
      $('.kind', li).textContent = 'Image' + (b.file && b.file.name ? ' · ' + b.file.name : '');
      $('.caption', li).value = b.caption || '';
      $('.alt', li).value = b.alt || '';
      setupImageFields(li);
    }
    if (type === 'video') $('.video-url', li).value = b.url || '';
    if (type === 'html') $('.html-label', li).textContent = b.label || 'Content from the old site';
    if (type === 'slideshow') setupSlideshow(li);

    blocksEl.insertBefore(li, insertAt && insertAt.parentNode === blocksEl ? insertAt : null);
    if (!loading && (type === 'text' || type === 'video')) $('textarea, input', li).focus();
    changed();
    return li;
  }

  function readBlocks() {
    return $$('#blocks > li').map(function (li) {
      var b = li._b;
      if (b.type === 'text') b.text = $('textarea', li).value;
      if (b.type === 'image') { b.caption = $('.caption', li).value.trim(); b.alt = $('.alt', li).value.trim(); }
      if (b.type === 'video') b.url = $('.video-url', li).value.trim();
      if (b.type === 'slideshow') b.shape = $('.ss-shape', li).value;
      return b;
    });
  }

  async function addImages(files) {
    var list = Array.prototype.slice.call(files);
    for (var i = 0; i < list.length; i++) {
      if (await usableImage(list[i], true)) addBlock('image', { file: list[i], caption: '', alt: '' });
    }
    resetAddRow();
  }

  // Can the browser use this picture? Explains in plain words when it can't.
  async function usableImage(f, gifOk) {
    var t = (f.type || '').toLowerCase(), name = f.name || 'That file';
    if (/^image\/(jpeg|png|webp)$/.test(t) || (gifOk && t === 'image/gif')) return true;
    var heic = /^image\/hei[cf]/.test(t) || /\.hei[cf]$/i.test(name);
    if (heic) {
      try { await IM.load(f); return true; } catch (e) { /* this browser can't open HEIC */ }
      alert('"' + name + '" is an iPhone photo in Apple\'s HEIC format, which this browser can\'t open.\n\n' +
        'Easy fixes:\n' +
        '• On a Mac: open it in Preview, then File → Export… → JPEG.\n' +
        '• On Windows: open it in Photos, then ⋯ → Save as → JPG.\n' +
        '• For the future, on the iPhone: Settings → Camera → Formats → Most Compatible. New photos are then JPGs.');
      return false;
    }
    alert('"' + name + '" isn\'t a picture the editor can use. Use JPG, PNG' + (gifOk ? ', GIF' : '') + ' or WebP images.');
    return false;
  }

  /* ----- Text formatting buttons ----- */
  function setupFormatting(li) {
    var ta = $('textarea', li);
    $$('[data-fmt]', li).forEach(function (btn) {
      btn.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep the selection
      btn.addEventListener('click', function () {
        var a = ta.selectionStart, z = ta.selectionEnd, sel = ta.value.slice(a, z), kind = btn.dataset.fmt;
        var lead = sel.match(/^\s*/)[0], trail = sel.match(/\s*$/)[0], word = sel.trim();
        var out;
        if (kind === 'link') {
          var url = prompt('Link to which web address?', 'https://');
          if (!url || url === 'https://') return;
          if (!/^(https?:|mailto:|\/)/.test(url)) url = (/@/.test(url) ? 'mailto:' : 'https://') + url;
          word = word || 'link text';
          out = '[' + word + '](' + url + ')';
        } else {
          var mark = kind === 'b' ? '**' : '*';
          word = word || (kind === 'b' ? 'bold text' : 'italic text');
          out = mark + word + mark;
        }
        ta.focus();
        ta.setRangeText(lead + out + trail, a, z, 'end');
        if (!sel.trim()) {   // select the placeholder words so typing replaces them
          var start = a + lead.length + (kind === 'link' ? 1 : (kind === 'b' ? 2 : 1));
          ta.setSelectionRange(start, start + word.length);
        }
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });
  }

  /* ----- Image caption and description: shown when there is one, or on request ----- */
  function setupImageFields(li) {
    [['caption', '.cap-field', '.show-cap'], ['alt', '.alt-field', '.show-alt']].forEach(function (f) {
      var field = $(f[1], li), link = $(f[2], li), input = $('.' + f[0], li);
      function open(v) { field.hidden = !v; link.hidden = v; }
      open(!!input.value);
      link.onclick = function () { open(true); input.focus(); };
    });
  }

  /* ----- Slideshows ----- */
  function setupSlideshow(li) {
    var b = li._b;
    b.items = b.items || [];
    var input = $('.slides-input', li), shapeSel = $('.ss-shape', li);
    shapeSel.value = b.shape || 'wide';
    shapeSel.onchange = function () { b.shape = shapeSel.value; renderSlides(li); changed(); };
    $('.slides-add', li).onclick = function () { input.click(); };
    input.onchange = function () { addSlides(li, input.files); input.value = ''; };
    li.addEventListener('dragover', function (e) { if (isFileDrag(e)) { e.preventDefault(); li.classList.add('drop-target'); } });
    li.addEventListener('dragleave', function () { li.classList.remove('drop-target'); });
    li.addEventListener('drop', function (e) {
      if (!isFileDrag(e)) return;
      e.preventDefault(); e.stopPropagation();
      li.classList.remove('drop-target'); endFileDrag();
      addSlides(li, e.dataTransfer.files);
    });
    renderSlides(li);
  }

  async function addSlides(li, files) {
    var list = Array.prototype.slice.call(files);
    for (var i = 0; i < list.length; i++) if (await usableImage(list[i], false)) li._b.items.push({ file: list[i] });
    renderSlides(li);
    changed();
  }

  function renderSlides(li) {
    var box = $('.slides', li), items = li._b.items;
    box.innerHTML = '';
    box.className = 'slides shape-' + (li._b.shape || 'wide');
    items.forEach(function (item) {
      var d = document.createElement('div');
      d.className = 'slide'; d.draggable = true; d._item = item;
      var im = document.createElement('img');
      im.src = item.file ? URL.createObjectURL(item.file) : item.url;
      im.alt = item.file ? item.file.name : '';
      var x = document.createElement('button');
      x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove this image');
      x.onclick = function () { li._b.items = li._b.items.filter(function (i) { return i !== item; }); renderSlides(li); changed(); };
      d.appendChild(im); d.appendChild(x);
      d.addEventListener('dragstart', function (e) {
        dragSlide = d; d.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'slide');
        e.stopPropagation();
      });
      d.addEventListener('dragend', function () {
        d.classList.remove('dragging'); dragSlide = null;
        li._b.items = $$('.slide', box).map(function (s) { return s._item; });
        changed();
      });
      box.appendChild(d);
    });
    box.ondragover = function (e) {
      if (!dragSlide || dragSlide.parentNode !== box) return;
      e.preventDefault(); e.stopPropagation();
      var after = $$('.slide', box).filter(function (s) {
        if (s === dragSlide) return false;
        var r = s.getBoundingClientRect();
        return e.clientY < r.top || (e.clientY < r.bottom && e.clientX < r.left + r.width / 2);
      })[0];
      box.insertBefore(dragSlide, after || null);
    };
    $('.kind', li).textContent = 'Slideshow · ' + items.length + ' image' + (items.length === 1 ? '' : 's');
  }

  /* ----- Dragging blocks to reorder ----- */
  var dragLi = null, dragSlide = null;
  function setupBlockDrag(li) {
    var handle = $('.handle', li);
    handle.addEventListener('dragstart', function (e) {
      dragLi = li; li.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', 'block');
      if (e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(li, 20, 20);
    });
    handle.addEventListener('dragend', function () { li.classList.remove('dragging'); dragLi = null; changed(); });
  }
  blocksEl.addEventListener('dragover', function (e) {
    if (!dragLi) return;
    e.preventDefault();
    var after = $$('#blocks > li').filter(function (c) {
      if (c === dragLi) return false;
      var r = c.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    })[0];
    blocksEl.insertBefore(dragLi, after || null);
  });

  /* ----- Dropping files from the computer ----- */
  var dragDepth = 0;
  function isFileDrag(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0; }
  function endFileDrag() { dragDepth = 0; document.body.classList.remove('dropping'); }
  document.addEventListener('dragenter', function (e) {
    if (!$('#view-form').hidden && isFileDrag(e)) { dragDepth++; document.body.classList.add('dropping'); }
  });
  document.addEventListener('dragleave', function (e) { if (isFileDrag(e) && --dragDepth <= 0) endFileDrag(); });
  document.addEventListener('dragover', function (e) { if (isFileDrag(e)) e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    if (!isFileDrag(e)) return;
    e.preventDefault(); endFileDrag();
    if (!$('#view-form').hidden && e.dataTransfer.files.length) addImages(e.dataTransfer.files);
  });

  /* ================= Cover image ================= */

  var coverCache = { key: null, bmp: null }, posterCache = {};

  function checkedCats() { return $$('#cats input:checked').map(function (i) { return i.value; }); }

  function tileSizesFor(cats) {
    var sizes = {};
    (cats.length ? cats : ['']).forEach(function (c) { var s = ZZ.tileSize(c); sizes[ZZ.sizeKey(s)] = s; });
    return sizes;
  }

  // Images on the page that could be the cover: [{source: File|url, thumb}]
  function pageImages() {
    var out = [];
    readBlocks().forEach(function (b) {
      if (b.type === 'image') out.push(b.file ? { source: b.file } : { source: b.url });
      if (b.type === 'slideshow') b.items.forEach(function (i) { out.push(i.file ? { source: i.file } : { source: i.url }); });
    });
    return out;
  }
  function firstVideo() { return readBlocks().filter(function (b) { return b.type === 'video' && K.videoEmbed(b.url || ''); })[0]; }

  // What the cover will be made from: a File, a URL on the site, {video: url}, or null.
  function coverSource() {
    if (!cover.auto && cover.source) return cover.source;
    var imgs = pageImages();
    if (imgs.length) return imgs[0].source;
    var v = firstVideo();
    return v ? { video: v.url } : null;
  }

  var coverTimer = null;
  function refreshCover() {
    if (mode === 'page' || !cover) return;
    clearTimeout(coverTimer);
    coverTimer = setTimeout(drawCover, 150);
  }

  async function sourceBitmap(src) {
    var key = src && (src.video ? 'video:' + src.video : typeof src === 'string' ? src : src);
    if (coverCache.key === key) return coverCache.bmp;
    var bmp = null;
    if (src && src.video) {
      if (!posterCache[src.video]) posterCache[src.video] = IM.videoPoster(src.video);
      bmp = await IM.load(await posterCache[src.video]);
    } else if (src) bmp = await IM.load(src);
    coverCache = { key: key, bmp: bmp };
    return bmp;
  }

  async function drawCover() {
    var src = coverSource();
    var label = $('#cover-label'), cv = $('#cover-canvas'), dot = $('#cover-dot');
    $('#cover-auto').hidden = cover.auto;
    if (!src) {
      label.textContent = 'No image yet. Add an image, slideshow or video, or upload a cover image.';
      cv.width = 480; cv.height = 120; cv.getContext('2d').clearRect(0, 0, 480, 120);
      dot.hidden = true; $('#cover-previews').innerHTML = '';
      return;
    }
    label.textContent = cover.auto ? (src.video ? 'Made from the video\'s picture.' : 'The first image on the page (automatic).') :
      (!cover.changed && mode === 'edit' ? 'The current cover image.' : 'The image you chose.');
    var bmp;
    try { bmp = await sourceBitmap(src); } catch (e) { label.textContent = e.message; return; }
    if (!bmp) return;
    var k = Math.min(1, 480 / bmp.width, 360 / bmp.height);
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    var ctx = cv.getContext('2d');
    ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
    dot.hidden = cover.fit !== 'crop';
    dot.style.left = (cover.focus.x * cv.offsetWidth) + 'px';
    dot.style.top = (cover.focus.y * cv.offsetHeight) + 'px';

    var box = $('#cover-previews');
    box.innerHTML = '';
    var sizes = tileSizesFor(checkedCats());
    Object.keys(sizes).forEach(function (key) {
      var s = sizes[key], scale = 150 / Math.max(s[0], s[1]);
      var c = document.createElement('canvas');
      c.width = Math.round(s[0] * scale); c.height = Math.round(s[1] * scale);
      var x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.imageSmoothingQuality = 'high';
      IM.drawFitted(x, bmp, c.width, c.height, { focus: cover.focus, fit: cover.fit });
      var f = document.createElement('figure');
      var names = checkedCats().filter(function (cat) { return ZZ.sizeKey(ZZ.tileSize(cat)) === key; }).map(function (cat) { return catLabel[cat]; });
      var cap = document.createElement('figcaption');
      cap.textContent = (names.length ? names.join(', ') : 'Grid') + ' tile';
      f.appendChild(c); f.appendChild(cap); box.appendChild(f);
    });
  }

  (function setupCoverStage() {
    var stage = $('#cover-stage'), down = false;
    function setFocus(e) {
      var cv = $('#cover-canvas'), r = cv.getBoundingClientRect();
      if (!r.width) return;
      cover.focus = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
      if (cover.fit !== 'crop') { cover.fit = 'crop'; $$('input[name=fit]').forEach(function (x) { x.checked = x.value === 'crop'; }); }
      cover.changed = true;
      drawCover(); scheduleSave();
    }
    stage.addEventListener('pointerdown', function (e) { down = true; stage.setPointerCapture(e.pointerId); setFocus(e); });
    stage.addEventListener('pointermove', function (e) { if (down) setFocus(e); });
    stage.addEventListener('pointerup', function () { down = false; });
  })();

  $('#cover-from-page').addEventListener('click', function () {
    var box = $('#cover-pick');
    if (!box.hidden) { box.hidden = true; return; }
    box.innerHTML = '';
    var imgs = pageImages();
    if (!imgs.length) { box.innerHTML = '<p class="small">There are no images on the page yet.</p>'; box.hidden = false; return; }
    imgs.forEach(function (it) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var im = document.createElement('img');
      im.src = typeof it.source === 'string' ? it.source : URL.createObjectURL(it.source);
      im.alt = 'Use this image';
      btn.appendChild(im);
      btn.onclick = function () {
        cover.source = it.source; cover.auto = false; cover.changed = true; cover.focus = { x: 0.5, y: 0.5 };
        box.hidden = true; refreshCover(); scheduleSave();
      };
      box.appendChild(btn);
    });
    box.hidden = false;
  });
  $('#cover-upload').addEventListener('click', function () { $('#cover-input').click(); });
  $('#cover-input').addEventListener('change', async function () {
    var f = this.files[0];
    if (f && !(await usableImage(f, false))) f = null;
    if (f) { cover.source = f; cover.auto = false; cover.changed = true; cover.focus = { x: 0.5, y: 0.5 }; refreshCover(); scheduleSave(); }
    this.value = '';
  });
  $('#cover-auto').addEventListener('click', function () {
    cover.auto = true; cover.source = null; cover.changed = true; cover.focus = { x: 0.5, y: 0.5 }; refreshCover(); scheduleSave();
  });
  $$('input[name=fit]').forEach(function (r) {
    r.addEventListener('change', function () { cover.fit = r.value; cover.changed = true; refreshCover(); scheduleSave(); });
  });

  /* ================= Form wiring ================= */

  C.categories.forEach(function (c) {
    var l = document.createElement('label');
    l.innerHTML = '<input type="checkbox" value="' + c[0] + '"> ' + K.esc(c[1]);
    $('#cats').appendChild(l);
  });
  $('#addr-base').textContent = location.host + '/';

  function slugify(s) {
    return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
  }

  $('#title').addEventListener('input', function () { if (mode === 'new' && !slugTouched) $('#slug').value = slugify(this.value); });
  $('#slug').addEventListener('input', function () { slugTouched = true; this.value = this.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'); });
  $('#view-form').addEventListener('input', function (e) {
    if (e.target.name === 'fit') return;
    if (e.target.closest('#cats')) refreshCover();
    scheduleSave();
  });
  $('#view-form').addEventListener('change', function (e) { if (e.target.closest('#cats')) refreshCover(); });

  function changed() { renderInsertPoints(); refreshCover(); scheduleSave(); }

  /* ----- "＋ Add here" between blocks ----- */
  var insertAt = null;   // the block new blocks go in front of (null = at the end)
  var addRow = $('#add-row'), addRowHome = addRow.parentNode;

  function renderInsertPoints() {
    $$('#blocks > .insert-here').forEach(function (b) { b.remove(); });
    var lis = $$('#blocks > li');
    lis.forEach(function (li, i) {
      if (i === 0 && lis.length < 2) return;        // nothing to put it between
      if (insertAt === li) return;                   // the add buttons are already here
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'insert-here'; b.textContent = '＋ Add here';
      b.onclick = function () { placeAddRow(li); };
      blocksEl.insertBefore(b, li);
    });
  }

  function placeAddRow(li) {
    insertAt = li;
    blocksEl.insertBefore(addRow, li);
    addRow.classList.add('placed');
    renderInsertPoints();
    addRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function resetAddRow() {
    if (!insertAt) return;
    insertAt = null;
    addRow.classList.remove('placed');
    addRowHome.appendChild(addRow);
    renderInsertPoints();
  }
  $('#add-cancel').addEventListener('click', resetAddRow);

  $$('[data-add]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = b.dataset.add;
      if (t === 'image') { $('#file-input').click(); return; }   // resetAddRow happens once the images are in
      if (t === 'slideshow') $('.slides-input', addBlock('slideshow', { items: [] })).click();
      else addBlock(t);
      resetAddRow();
    });
  });
  $('#file-input').addEventListener('change', function () { addImages(this.files); this.value = ''; });

  /* ================= Checking ================= */

  function collect() {
    return { title: $('#title').value.trim(), slug: $('#slug').value.trim(), cats: checkedCats(), home: $('#home').checked, blocks: readBlocks() };
  }

  function validate(p, forPreview) {
    if (mode !== 'page') {
      if (!p.title) return 'Give the project a title.';
      if (mode === 'new' && !forPreview) {
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) return 'The web address can only use lowercase letters, numbers and single dashes.';
        if (C.reserved.test(p.slug)) return 'That web address is used by the site itself. Choose another.';
        if (index && index.projects.some(function (x) { return x.slug === p.slug; })) return 'There is already a project at /' + p.slug + '/. Change the web address.';
      }
      if (!p.cats.length) return 'Pick at least one place to show the project.';
      if (!coverSource()) return 'Add at least one image or video, or upload a cover image. It\'s what shows in the category grid.';
    }
    if (!p.blocks.length) return 'Add some text, images or a video.';
    for (var i = 0; i < p.blocks.length; i++) {
      var b = p.blocks[i];
      if (b.type === 'slideshow' && b.items.length < 2) return 'A slideshow needs at least two images.';
      if (b.type === 'video' && !K.videoEmbed(b.url || '')) return 'This video link doesn\'t look like Vimeo or YouTube: ' + (b.url || '(empty)');
    }
    return null;
  }

  /* ================= Building the page ================= */

  function plain(md) { return (md || '').replace(/\*+/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'); }

  // ctx: {dir, stamp, slug, title, files[], uploaded: Map(File -> url), urlFor(path, blob), step()}
  async function buildContent(blocks, ctx) {
    var out = [], imgN = 0, slideN = 0, ssN = 0;
    var total = 0, done = 0;
    blocks.forEach(function (b) {
      if (b.type === 'image' && b.file) total++;
      if (b.type === 'slideshow') b.items.forEach(function (i) { if (i.file || (b.shape || 'wide') !== (b.origShape || 'wide')) total++; });
    });
    function tick() { ctx.step('Preparing images… ' + (++done) + ' of ' + total); }
    function save(path, blob) { ctx.files.push({ path: path, blob: blob }); return ctx.urlFor(path, blob); }
    var base = ctx.dir + ctx.slug + '-' + ctx.stamp;

    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i], unchanged = b.orig && K.sig(b) === b.sig;
      if (b.type === 'text') { out.push(unchanged ? b.orig : K.paragraphs(b.text || '')); continue; }
      if (b.type === 'html') { out.push(b.orig); continue; }
      if (b.type === 'video') { out.push(unchanged ? b.orig : K.videoEmbed(b.url)); continue; }
      if (b.type === 'image') {
        if (b.file) {
          tick();
          var r = await IM.processUpload(b.file), n = String(++imgN).padStart(2, '0');
          r.large.url = save(base + '-' + n + '.' + r.ext, r.large.blob);
          if (r.medium) r.medium.url = save(base + '-' + n + '-' + r.medium.w + 'x' + r.medium.h + '.' + r.ext, r.medium.blob);
          ctx.uploaded.set(b.file, r.large.url);
          out.push(K.figure(r, b.caption, b.alt || plain(b.caption) || ctx.title));
        } else out.push(unchanged ? b.orig : K.updateFigure(b.orig, b.caption, b.alt));
        continue;
      }
      if (b.type === 'slideshow') {
        if (unchanged) { out.push(b.orig); continue; }
        var urls = [];
        for (var j = 0; j < b.items.length; j++) {
          var it = b.items[j];
          var shape = C.slideShapes[b.shape] ? b.shape : 'wide', sh = C.slideShapes[shape];
          if (it.url && shape === (b.origShape || 'wide')) { urls.push(it.url); continue; }   // already this shape
          tick();
          var s = await IM.fitTo(it.file || it.url, sh.size[0], sh.size[1], { fit: sh.fit });
          var u = save(base + '-slide-' + String(++slideN).padStart(2, '0') + '.jpg', s.blob);
          ctx.uploaded.set(it.file, u);
          urls.push(u);
        }
        out.push(K.slideshow(ctx.slug + '-' + ctx.stamp + '-' + (++ssN), urls, b.shape));
      }
    }
    return out.filter(Boolean).join('\n');
  }

  // -> {tiles: {WxH: {url,w,h}}, source: url, changed: bool}
  async function buildCover(p, ctx, entry) {
    var sizes = tileSizesFor(p.cats);
    var have = (entry && entry.coverTiles) || {};
    var missing = Object.keys(sizes).some(function (k) { return !have[k]; });
    if (entry && entry.coverSource && !cover.changed && !missing) {
      var keep = {};
      Object.keys(sizes).forEach(function (k) { keep[k] = { url: have[k], w: sizes[k][0], h: sizes[k][1] }; });
      return { tiles: keep, source: entry.coverSource, changed: false };
    }
    ctx.step('Making the cover image…');
    var src = coverSource(), blob = src, sourceUrl;
    if (src && src.video) {
      blob = await IM.videoPoster(src.video);
      var pv = await IM.resize(blob, C.large);
      sourceUrl = ctx.urlFor(ctx.dir + ctx.slug + '-' + ctx.stamp + '-cover.jpg', pv.blob);
      ctx.files.push({ path: ctx.dir + ctx.slug + '-' + ctx.stamp + '-cover.jpg', blob: pv.blob });
    } else if (typeof src === 'string') {
      sourceUrl = src;
    } else if (ctx.uploaded.has(src)) {
      sourceUrl = ctx.uploaded.get(src);
    } else {
      var rs = await IM.resize(src, C.large);
      var cp = ctx.dir + ctx.slug + '-' + ctx.stamp + '-cover.jpg';
      ctx.files.push({ path: cp, blob: rs.blob });
      sourceUrl = ctx.urlFor(cp, rs.blob);
    }
    var tiles = {};
    for (var k in sizes) {
      var t = await IM.fitTo(blob, sizes[k][0], sizes[k][1], { focus: cover.focus, fit: cover.fit });
      var tp = ctx.dir + ctx.slug + '-' + ctx.stamp + '-tile-' + k + '.jpg';
      ctx.files.push({ path: tp, blob: t.blob });
      tiles[k] = { url: ctx.urlFor(tp, t.blob), w: t.w, h: t.h };
    }
    return { tiles: tiles, source: sourceUrl, changed: true };
  }

  function uploadDir() {
    var d = new Date();
    return 'wp-content/uploads/' + d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/';
  }

  /* ================= Preview ================= */

  $('#preview-btn').addEventListener('click', async function () {
    var p = collect(), err = validate(p, true);
    if (err) { progress(err, 'bad'); return; }
    progress('Building preview…');
    try {
      var urls = [];
      var ctx = { dir: uploadDir(), stamp: 'preview', slug: p.slug || current && current.slug || 'preview', title: p.title,
        files: [], uploaded: new Map(), step: progress,
        urlFor: function (path, blob) { var u = URL.createObjectURL(blob); urls.push(u); return u; } };
      var content = await buildContent(p.blocks, ctx);
      var shell = mode === 'new' ? fillTemplate(await gh.read(C.templatePath), p.title, ctx.slug, content, null)
        : K.setContent(mode === 'edit' ? K.setTitle(originalHtml, p.title) : originalHtml, content);
      $('#preview').srcdoc = shell.replace('<script src="/splash/splash.js"></script>', '');
      $('#preview-wrap').hidden = false;
      $('#preview-wrap').scrollIntoView({ behavior: 'smooth' });
      hideProgress();
    } catch (e) { progress(gh.friendlyError(e), 'bad'); }
  });
  $('#preview-close').addEventListener('click', function () { $('#preview-wrap').hidden = true; });

  function fillTemplate(tpl, title, slug, content, prev) {
    return tpl.split('{{TITLE}}').join(K.esc(title)).split('{{SLUG}}').join(slug)
      .replace('{{NEXTPREV}}', function () { return K.nextPrevHtml(prev, null); })
      .replace('{{CONTENT}}', function () { return content; });
  }

  /* ================= Publish ================= */

  // Reads files once, remembers edits, and works out what actually changed.
  function siteEdits() {
    var orig = {}, now = {};
    return {
      get: async function (path) {
        if (!(path in now)) { orig[path] = await gh.read(path, true); now[path] = orig[path]; }
        return now[path];
      },
      set: function (path, text) { now[path] = text; },
      changes: function () {
        return Object.keys(now).filter(function (p) { return now[p] !== null && now[p] !== orig[p]; })
          .map(function (p) { return { path: p, text: now[p] }; });
      }
    };
  }

  $('#view-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (busy) return;
    var p = collect(), err = validate(p);
    if (err) { progress(err, 'bad'); return; }
    busy = true;
    $('#publish-btn').disabled = true;
    try {
      progress('Checking the site…');
      var files = await gh.listFiles(), fileSet = {};
      files.forEach(function (f) { fileSet[f] = true; });
      var idx = await gh.readJSON(C.indexPath);
      var slug = mode === 'new' ? p.slug : current.slug;
      if (mode === 'new' && (fileSet[slug + '/index.html'] || idx.projects.some(function (x) { return x.slug === slug; }))) {
        throw new Error('There is already a page at /' + slug + '/. Change the web address.');
      }
      var S = siteEdits();
      var ctx = { dir: uploadDir(), stamp: Date.now().toString(36), slug: slug, title: p.title, files: [],
        uploaded: new Map(), step: progress, urlFor: function (path) { return '/' + path; } };
      var content = await buildContent(p.blocks, ctx);
      var pagePath = slug + '/index.html', message;

      if (mode === 'page') {
        S.set(pagePath, K.setContent(await S.get(pagePath), content));
        message = 'Update page: ' + current.title;
      } else {
        var entry = mode === 'edit' ? idx.projects.filter(function (x) { return x.slug === slug; })[0] : null;
        if (mode === 'edit' && !entry) throw new Error('This project isn\'t in the project list any more. Go back to all projects and try again.');
        var cov = await buildCover(p, ctx, entry);
        var titleChanged = !entry || entry.title !== p.title;
        progress('Updating the page, grids and sidebars…');

        // The project page.
        if (mode === 'new') {
          var newest = idx.projects[0] ? idx.projects[0].slug : null;
          S.set(pagePath, fillTemplate(await S.get(C.templatePath), p.title, slug, content, newest ? '/' + newest + '/' : null));
          if (newest && fileSet[newest + '/index.html']) {
            S.set(newest + '/index.html', K.setNeighbour(await S.get(newest + '/index.html'), 'next', '/' + slug + '/'));
          }
        } else {
          var page = await S.get(pagePath);
          if (titleChanged) page = K.setTitle(page, p.title);
          S.set(pagePath, K.setContent(page, content));
        }

        // Category grids.
        var oldCats = entry ? entry.cats : [];
        var allCats = oldCats.concat(p.cats.filter(function (c) { return oldCats.indexOf(c) < 0; }));
        for (var i = 0; i < allCats.length; i++) {
          var c = allCats[i], cp = 'category/' + c + '/index.html';
          if (!fileSet[cp]) continue;
          var h = await S.get(cp), inNew = p.cats.indexOf(c) >= 0;
          var t = K.tile(p.title, slug, cov.tiles[ZZ.sizeKey(ZZ.tileSize(c))]);
          if (inNew && !K.hasTile(h, slug)) h = K.addTile(h, t);
          else if (inNew && (titleChanged || cov.changed)) h = K.replaceTile(h, slug, t);
          else if (!inNew) h = K.removeTile(h, slug);
          S.set(cp, h);
        }

        // "Recent Posts" sidebars.
        for (var j = 0; j < C.recentPostPages.length; j++) {
          var rp = C.recentPostPages[j];
          if (!fileSet[rp]) continue;
          var rh = await S.get(rp);
          if (!K.hasRecent(rh)) continue;
          if (mode === 'new') rh = K.editRecent(rh, function (lis) { return [K.recentItem(p.title, slug)].concat(lis).slice(0, C.recentPostsMax); });
          else if (titleChanged) rh = K.editRecent(rh, function (lis) { return lis.map(function (li) { return li.indexOf('href="/' + slug + '/"') >= 0 ? K.recentItem(p.title, slug) : li; }); });
          S.set(rp, rh);
        }

        // Homepage slideshow.
        var wasHome = !!(entry && entry.home);
        if (p.home || wasHome) {
          var hh = await S.get('index.html');
          if (wasHome && (!p.home || cov.changed)) hh = K.removeHome(hh, slug);
          if (p.home && (!wasHome || cov.changed)) hh = K.addHome(hh, cov.source, slug);
          S.set('index.html', hh);
        }

        // The project list.
        var tiles = {};
        Object.keys(cov.tiles).forEach(function (k) { tiles[k] = cov.tiles[k].url; });
        var updated = {
          slug: slug, title: p.title, cats: p.cats, coverTiles: Object.assign({}, entry ? entry.coverTiles : {}, tiles),
          coverSource: cov.source, home: p.home, editorMade: entry ? !!entry.editorMade : true,
          focus: cover.focus, fit: cover.fit
        };
        if (entry) idx.projects = idx.projects.map(function (x) { return x.slug === slug ? updated : x; });
        else idx.projects.unshift(updated);
        S.set(C.indexPath, JSON.stringify(idx, null, 1) + '\n');
        message = (mode === 'new' ? 'New project: ' : 'Update project: ') + p.title;
      }

      var changes = ctx.files.concat(S.changes());
      var real = changes.filter(function (c) { return c.path !== C.indexPath; });
      if (mode !== 'new' && !real.length) {
        await D.remove(draftKey);
        progress('Nothing has changed, so there was nothing to save.<br><a href="#/">← Back to the start</a>', 'ok', true);
        busy = false;
        $('#publish-btn').disabled = false;
        return;
      }
      await gh.commit(changes, message, progress);
      await D.remove(draftKey);
      index = null;
      var url = location.origin + '/' + slug + '/';
      progress((mode === 'new' ? 'Published! ' : 'Saved! ') + 'It will be live in about a minute at <a href="' + url + '" target="_blank" rel="noopener">' + K.esc(url) + '</a>.' +
        '<br><span id="live-check">' + (mode === 'new' ? 'Checking…' : 'Refresh that page in a minute to see the changes.') + '</span>' +
        '<br><a href="' + (mode === 'page' ? '#/page/' : '#/edit/') + encodeURIComponent(slug) + '" data-reopen>Keep editing this ' + (mode === 'page' ? 'page' : 'project') + '</a>' +
        ' &nbsp;·&nbsp; <a href="#/">← Back to the start</a>', 'ok', true);
      $('#publish-btn').textContent = mode === 'new' ? 'Published ✓' : 'Saved ✓';
      if (mode === 'new') waitForLive(url);
      busy = false;
      return;
    } catch (err2) {
      progress('Not saved: ' + gh.friendlyError(err2), 'bad');
    }
    busy = false;
    $('#publish-btn').disabled = false;
  });

  function waitForLive(url) {
    var tries = 0;
    (function poll() {
      fetch(url + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
        var el = $('#live-check');
        if (!el) return;
        if (r.ok) { el.innerHTML = 'It\'s live now. <a href="' + url + '" target="_blank" rel="noopener">Open the page</a>.'; return; }
        if (++tries < 30) { el.textContent = 'Waiting for GitHub to publish it…'; setTimeout(poll, 10000); }
        else el.textContent = 'Still not showing after 5 minutes. Check the "Actions" tab of the repository on GitHub.';
      }).catch(function () { if (++tries < 30) setTimeout(poll, 10000); });
    })();
  }

  /* ================= Delete ================= */

  $('#delete-btn').addEventListener('click', async function () {
    if (busy || mode !== 'edit') return;
    var answer = prompt('This removes “' + current.title + '” from the website.\n\nType DELETE (in capitals) to confirm.');
    if (answer !== 'DELETE') { if (answer !== null) alert('Not deleted. You need to type DELETE exactly.'); return; }
    busy = true;
    $('#delete-btn').disabled = true;
    try {
      progress('Checking the site…');
      var slug = current.slug;
      var files = await gh.listFiles(), fileSet = {};
      files.forEach(function (f) { fileSet[f] = true; });
      var idx = await gh.readJSON(C.indexPath);
      var entry = idx.projects.filter(function (x) { return x.slug === slug; })[0] || current;
      var S = siteEdits(), removals = [];

      files.forEach(function (f) {
        if (f.indexOf(slug + '/') === 0) removals.push({ path: f, remove: true });
        else if (entry.editorMade && new RegExp('^wp-content/uploads/\\d{4}/\\d{2}/' + slug + '-').test(f)) removals.push({ path: f, remove: true });
      });

      // Point the neighbouring projects' arrows at each other.
      var nb = K.getNeighbours(await S.get(slug + '/index.html'));
      var prevPath = nb.prev && nb.prev.replace(/^\//, '') + 'index.html', nextPath = nb.next && nb.next.replace(/^\//, '') + 'index.html';
      if (prevPath && fileSet[prevPath]) S.set(prevPath, K.setNeighbour(await S.get(prevPath), 'next', nb.next));
      if (nextPath && fileSet[nextPath]) S.set(nextPath, K.setNeighbour(await S.get(nextPath), 'prev', nb.prev));

      progress('Removing it from the grids and sidebars…');
      var catPages = files.filter(function (f) { return /^category\/[^/]+\/index\.html$/.test(f); });
      for (var i = 0; i < catPages.length; i++) {
        var cat = catPages[i].split('/')[1];
        if (entry.cats.indexOf(cat) < 0) continue;
        S.set(catPages[i], K.removeTile(await S.get(catPages[i]), slug));
      }
      for (var j = 0; j < C.recentPostPages.length; j++) {
        var rp = C.recentPostPages[j];
        if (!fileSet[rp]) continue;
        var rh = await S.get(rp);
        if (K.hasRecent(rh)) S.set(rp, K.editRecent(rh, function (lis) { return lis.filter(function (li) { return li.indexOf('href="/' + slug + '/"') < 0; }); }));
      }
      if (entry.home) S.set('index.html', K.removeHome(await S.get('index.html'), slug));

      idx.projects = idx.projects.filter(function (x) { return x.slug !== slug; });
      S.set(C.indexPath, JSON.stringify(idx, null, 1) + '\n');
      S.set(slug + '/index.html', null);  // removed below, not rewritten

      await gh.commit(removals.concat(S.changes()), 'Delete project: ' + current.title, progress);
      await D.remove(draftKey);
      index = null;
      sessionStorage.setItem('zz-flash', 'Deleted “' + current.title + '”. It will disappear from the site in about a minute.');
      busy = false;
      location.hash = '#/';
      return;
    } catch (e) {
      progress('Not deleted: ' + gh.friendlyError(e), 'bad');
    }
    busy = false;
    $('#delete-btn').disabled = false;
  });

  /* ================= Messages ================= */

  function progress(msg, kind, html) {
    var el = $('#progress');
    el.hidden = false;
    el.innerHTML = '';
    var s = document.createElement('span');
    s.className = kind || '';
    if (html) s.innerHTML = msg; else s.textContent = msg;
    el.appendChild(s);
  }
  function hideProgress() { $('#progress').hidden = true; }

  window.addEventListener('beforeunload', function (e) { if (busy) { e.preventDefault(); e.returnValue = ''; } });

  /* ================= Start ================= */
  if (gh.hasToken()) {
    gh.checkAccess().then(function () { connected(); route(); }).catch(function (e) {
      if (e.status === 401 || e.status === 403 || e.status === 404) {
        show('view-connect');
        $('#connect-msg').className = 'msg bad';
        $('#connect-msg').textContent = 'The saved access key no longer works. Connect again.';
      } else { connected(); route(); }
    });
  } else show('view-connect');
})();

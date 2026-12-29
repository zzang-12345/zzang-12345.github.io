/* zebulonzang.com post editor.
 *
 * Builds a new post page from post-template.html, shrinks the images in the browser,
 * adds the post to its category grids and the "Recent Posts" sidebars, and publishes
 * everything to GitHub as one commit. No server and no AI: just the GitHub API.
 */
(function () {
  'use strict';

  var OWNER = 'zzang-12345';
  var REPO = 'zzang-12345.github.io';
  var BRANCH = 'main';
  var TOKEN_KEY = 'zz-editor-token';

  // For testing against a local mock only. Never send the key anywhere but GitHub or this computer.
  var API = 'https://api.github.com';
  var apiParam = new URLSearchParams(location.search).get('api');
  if (apiParam && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(apiParam)) API = apiParam;

  var CATEGORIES = [
    ['art', 'Art'], ['film', 'Film'], ['publications', 'Publications'], ['projects', 'Projects'],
    ['coquit', 'COQUIT'], ['paperweight-biennale', 'Paperweight Biennale'], ['mcas', 'MCAS'],
    ['single-sentence-publishing', 'Single Sentence Publishing'], ['other', 'Other']
  ];
  // Pages whose sidebar has a "Recent Posts" list.
  var RECENT_POST_PAGES = ['work/index.html', 'curation/index.html', 'about/index.html'];
  var RECENT_POSTS_MAX = 5;
  // Folder names a post may not use.
  var RESERVED = /^(wp-content|wp-includes|category|author|page|editor|splash|feed|\d{4}|404|index)$/;

  var LARGE = 2048;   // longest side of the full-size image
  var MEDIUM = 1024;  // longest side of the smaller copy used on the page and in the grid
  var JPEG_QUALITY = 0.86;
  // Grid pictures: one fixed size per category, so every tile in a grid matches.
  var TILE_SIZES = { 'film': [1024, 576], 'publications': [768, 1024] };
  var TILE_DEFAULT = [1024, 683];
  function tileSize(cat) { return TILE_SIZES[cat] || TILE_DEFAULT; }
  function sizeKey(s) { return s[0] + 'x' + s[1]; }
  var SLIDE = [1920, 1200];  // slideshow images: 8:5, like the site's existing slideshows

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var token = localStorage.getItem(TOKEN_KEY) || '';
  var thumbFile = null;      // a separate thumbnail image, if one was chosen
  var dirty = false;
  var busy = false;

  /* ---------- GitHub API ---------- */

  function gh(path, opts) {
    opts = opts || {};
    var headers = {
      'Authorization': 'Bearer ' + token,
      'Accept': opts.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (opts.body) headers['Content-Type'] = 'application/json';
    return fetch(API + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store'
    }).then(function (r) {
      if (r.status === 404 && opts.allow404) return null;
      if (!r.ok) {
        return r.text().then(function (t) {
          var e = new Error('GitHub said ' + r.status + ' for ' + path + ': ' + t.slice(0, 200));
          e.status = r.status;
          throw e;
        });
      }
      return opts.raw ? r.text() : r.json();
    });
  }
  var repoPath = '/repos/' + OWNER + '/' + REPO;

  function encPath(p) { return p.split('/').map(encodeURIComponent).join('/'); }

  function readFile(path, allow404) {
    return gh(repoPath + '/contents/' + encPath(path) + '?ref=' + BRANCH, { raw: true, allow404: allow404 });
  }

  // files: [{path, text} | {path, blob}]
  function commitFiles(files, message, onStep) {
    var baseSha, treeSha;
    return gh(repoPath + '/git/ref/heads/' + BRANCH).then(function (ref) {
      baseSha = ref.object.sha;
      return gh(repoPath + '/git/commits/' + baseSha);
    }).then(function (c) {
      treeSha = c.tree.sha;
      var done = 0;
      // Upload one at a time: kinder to slow connections and to GitHub's rate limits.
      return files.reduce(function (p, f) {
        return p.then(function (acc) {
          return (f.blob ? blobToBase64(f.blob) : Promise.resolve(null)).then(function (b64) {
            var body = b64 !== null ? { content: b64, encoding: 'base64' } : { content: f.text, encoding: 'utf-8' };
            return gh(repoPath + '/git/blobs', { method: 'POST', body: body });
          }).then(function (blob) {
            done++;
            onStep('Uploading files… ' + done + ' of ' + files.length);
            acc.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
            return acc;
          });
        });
      }, Promise.resolve([]));
    }).then(function (tree) {
      onStep('Saving…');
      return gh(repoPath + '/git/trees', { method: 'POST', body: { base_tree: treeSha, tree: tree } });
    }).then(function (t) {
      return gh(repoPath + '/git/commits', { method: 'POST', body: { message: message, tree: t.sha, parents: [baseSha] } });
    }).then(function (c) {
      return gh(repoPath + '/git/refs/heads/' + BRANCH, { method: 'PATCH', body: { sha: c.sha } });
    });
  }

  function blobToBase64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result).split(',')[1]); };
      fr.onerror = function () { rej(fr.error); };
      fr.readAsDataURL(blob);
    });
  }

  /* ---------- Text helpers ---------- */

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Plain text -> HTML: **bold**, *italic*, web addresses become links.
  function inline(s) {
    s = esc(s);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?'"])/g, '$1<a href="$2">$2</a>');
    s = s.replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.-]*\w)/g, '$1<a href="mailto:$2">$2</a>');
    return s;
  }

  function paragraphs(text) {
    return text.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(function (p) { return p.trim(); })
      .filter(Boolean).map(function (p) {
        return '<p class="wp-block-paragraph">' + p.split('\n').map(inline).join('<br>') + '</p>';
      }).join('\n');
  }

  function slugify(s) {
    return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
      .replace(/-+$/, '');
  }

  function videoEmbed(url) {
    var m, src, provider;
    if ((m = url.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/([0-9a-f]+))?/i))) {
      var h = m[2] || (url.match(/[?&]h=([0-9a-f]+)/i) || [])[1];
      src = 'https://player.vimeo.com/video/' + m[1] + '?' + (h ? 'h=' + h + '&amp;' : '') + 'dnt=1';
      provider = 'vimeo';
    } else if ((m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/i))) {
      src = 'https://www.youtube-nocookie.com/embed/' + m[1];
      provider = 'youtube';
    } else {
      return null;
    }
    return '<figure class="wp-block-embed is-type-video is-provider-' + provider + ' wp-block-embed-' + provider +
      ' wp-embed-aspect-16-9 wp-has-aspect-ratio"><div class="wp-block-embed__wrapper">\n' +
      '<iframe src="' + src + '" width="500" height="281" frameborder="0" allow="autoplay; fullscreen; picture-in-picture; clipboard-write" allowfullscreen></iframe>\n' +
      '</div></figure>';
  }

  /* ---------- Images ---------- */

  function loadBitmap(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return loadViaImg(file); });
    }
    return loadViaImg(file);
  }
  function loadViaImg(file) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error('"' + (file.name || 'The image') + '" could not be read. Use a JPG or PNG image.')); };
      img.src = URL.createObjectURL(file);
    });
  }

  function resize(bmp, max) {
    var w = bmp.width, h = bmp.height, k = Math.min(1, max / Math.max(w, h));
    var cw = Math.round(w * k), ch = Math.round(h * k);
    var c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, cw, ch);
    return new Promise(function (res) {
      c.toBlob(function (b) { res({ blob: b, w: cw, h: ch }); }, 'image/jpeg', JPEG_QUALITY);
    });
  }

  // -> {large:{blob,w,h}, medium:{blob,w,h}|null, ext}
  function processImage(file) {
    return loadBitmap(file).then(function (bmp) {
      var w = bmp.width, h = bmp.height;
      // Small animated GIFs are kept as they are, so they keep moving.
      if (file.type === 'image/gif' && file.size < 8e6) {
        return { large: { blob: file, w: w, h: h }, medium: null, ext: 'gif' };
      }
      return resize(bmp, LARGE).then(function (large) {
        if (Math.max(w, h) <= MEDIUM) return { large: large, medium: null, ext: 'jpg' };
        return resize(bmp, MEDIUM).then(function (medium) { return { large: large, medium: medium, ext: 'jpg' }; });
      });
    });
  }

  /* ---------- Page pieces ---------- */

  function imgTag(img, cls) {
    var main = img.medium || img.large;
    var srcset = img.medium ? ' srcset="' + img.medium.url + ' ' + img.medium.w + 'w, ' + img.large.url + ' ' + img.large.w + 'w"' +
      ' sizes="auto, (max-width: 1024px) 100vw, 1024px"' : '';
    return '<img decoding="async" loading="lazy" width="' + main.w + '" height="' + main.h + '" src="' + main.url + '"' +
      (cls ? ' class="' + cls + '"' : '') + ' alt="' + esc(img.alt || '') + '"' + srcset + '>';
  }

  function figure(img) {
    return '<figure class="wp-block-image size-large">' + imgTag(img) +
      (img.caption ? '<figcaption>' + inline(img.caption) + '</figcaption>' : '') + '</figure>';
  }

  // Same markup and settings as the site's existing Cyclone slideshows (standard template).
  function slideshow(id, slides) {
    var sid = 'cycloneslider-' + id;
    return '<div tabindex="0" class="cycloneslider cycloneslider-template-standard cycloneslider-width-responsive" id="' + sid + '" style="max-width:960px">\n' +
      '<div class="cycloneslider-slides cycle-slideshow" data-cycle-allow-wrap="true" data-cycle-dynamic-height="off" data-cycle-auto-height="960:600"' +
      ' data-cycle-auto-height-easing="null" data-cycle-auto-height-speed="250" data-cycle-delay="0" data-cycle-easing="" data-cycle-fx="fade"' +
      ' data-cycle-hide-non-active="true" data-cycle-log="false" data-cycle-next="#' + sid + ' .cycloneslider-next" data-cycle-pager="#' + sid + ' .cycloneslider-pager"' +
      ' data-cycle-pause-on-hover="true" data-cycle-prev="#' + sid + ' .cycloneslider-prev" data-cycle-slides="&gt; div" data-cycle-speed="1000"' +
      ' data-cycle-swipe="1" data-cycle-tile-count="7" data-cycle-tile-delay="100" data-cycle-tile-vertical="true" data-cycle-timeout="4000">\n' +
      slides.map(function (s) {
        return '<div class="cycloneslider-slide cycloneslider-slide-image"> <img decoding="async" src="' + s.url + '" alt=""> </div>';
      }).join('\n') +
      '\n</div>\n<div class="cycloneslider-pager"></div>\n' +
      '<a href="#" class="cycloneslider-prev"> <span class="arrow"></span> </a>\n' +
      '<a href="#" class="cycloneslider-next"> <span class="arrow"></span> </a>\n</div>';
  }

  function tile(title, slug, img) {
    return '\n\t\t\t<div class="item stalac_box">\n\t\t\t\t<span class="stalac_box_img">\n\t\t\t\t\t' +
      imgTag(img, 'attachment-large size-large wp-post-image') +
      '\n\t\t\t\t\t<a class="stalac_box_hover" href="/' + slug + '/">\n' +
      '\t\t\t\t\t\t<span class="stalac_box_hover_inside_tbl">\n' +
      '\t\t\t\t\t\t\t<span class="stalac_box_hover_inside_row"><span class="stalac_box_hover_inside_cell stalac_box_hover_inside_cell2"></span></span>\n' +
      '\t\t\t\t\t\t\t<span class="stalac_box_hover_inside_row">\n' +
      '\t\t\t\t\t\t\t\t<span class="stalac_box_hover_inside_cell stalac_box_hover_inside_cell3"></span>\n' +
      '\t\t\t\t\t\t\t\t<span class="stalac_box_hover_inside_cell"> <h3>' + esc(title) + '</h3> </span>\n' +
      '\t\t\t\t\t\t\t\t<span class="stalac_box_hover_inside_cell stalac_box_hover_inside_cell3"></span>\n' +
      '\t\t\t\t\t\t\t</span>\n' +
      '\t\t\t\t\t\t\t<span class="stalac_box_hover_inside_row"><span class="stalac_box_hover_inside_cell stalac_box_hover_inside_cell2"></span></span>\n' +
      '\t\t\t\t\t\t</span>\n\t\t\t\t\t</a>\n\t\t\t\t</span>\n\t\t\t</div> <!-- //stalac_box -->\n';
  }

  function nextPrev(prevHref, nextHref) {
    return '<div class="next_prev_cont next_prev_cont_top_right">\n' +
      '<div class="left">' + (prevHref ? ' <a href="' + prevHref + '" rel="prev"></a> ' : '') + '</div>\n' +
      '<div class="right">' + (nextHref ? ' <a href="' + nextHref + '" rel="next"></a> ' : '') + '</div>\n' +
      '<div class="clear"></div>\n</div><!--//next_prev_cont-->';
  }

  function fillTemplate(tpl, title, slug, content, prevHref) {
    return tpl.split('{{TITLE}}').join(esc(title))
      .split('{{SLUG}}').join(slug)
      .replace('{{NEXTPREV}}', function () { return nextPrev(prevHref, null); })
      .replace('{{CONTENT}}', function () { return content; });
  }

  function addToGrid(html, tileHtml) {
    var marker = '<div id="stalac_cont">';
    var i = html.indexOf(marker);
    if (i < 0) return null;
    i += marker.length;
    return html.slice(0, i) + tileHtml + html.slice(i);
  }

  var RECENT_RX = /(<h3 class="side_title">Recent Posts<\/h3>\s*<ul>)([\s\S]*?)(<\/ul>)/;

  function newestPost(html) {
    var m = html.match(RECENT_RX);
    if (!m) return null;
    var a = m[2].match(/<a href="([^"]+)">/);
    return a ? a[1] : null;
  }

  function addToRecent(html, title, slug) {
    return html.replace(RECENT_RX, function (all, open, items, close) {
      var lis = items.match(/<li>[\s\S]*?<\/li>/g) || [];
      lis.unshift('<li>\n\t\t\t\t\t<a href="/' + slug + '/">' + esc(title) + '</a>\n\t\t\t\t\t\t</li>');
      return open + '\n\t\t\t\t\t' + lis.slice(0, RECENT_POSTS_MAX).join('\n\t\t\t\t\t') + '\n\t\t\t\t\t' + close;
    });
  }

  function setNextLink(html, nextHref) {
    return html.replace(/(<div class="next_prev_cont[^"]*">[\s\S]*?<div class="right">)[\s\S]*?(<\/div>)/, function (all, a, b) {
      return a + ' <a href="' + nextHref + '" rel="next"></a> ' + b;
    });
  }

  /* ---------- Form state ---------- */

  var blocksEl = $('#blocks');

  function addBlock(type, data) {
    var li = $('#tpl-' + type).content.firstElementChild.cloneNode(true);
    var tools = $('.tools', li);
    [['↑', 'Move up', -1], ['↓', 'Move down', 1]].forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = t[0]; b.title = t[1]; b.setAttribute('aria-label', t[1]);
      b.onclick = function () {
        var sib = t[2] < 0 ? li.previousElementSibling : li.nextElementSibling;
        if (sib) blocksEl.insertBefore(li, t[2] < 0 ? sib : sib.nextElementSibling);
        changed();
      };
      tools.appendChild(b);
    });
    var del = document.createElement('button');
    del.type = 'button'; del.textContent = 'Remove'; del.onclick = function () { li.remove(); changed(); };
    tools.appendChild(del);

    if (type === 'slideshow') {
      li._files = [];
      var input = $('.slides-input', li);
      $('.slides-add', li).onclick = function () { input.click(); };
      input.onchange = function () { addSlides(li, input.files); input.value = ''; };
      li.addEventListener('dragover', function (e) { e.preventDefault(); li.classList.add('drop-target'); });
      li.addEventListener('dragleave', function () { li.classList.remove('drop-target'); });
      li.addEventListener('drop', function (e) {
        e.preventDefault(); e.stopPropagation();
        li.classList.remove('drop-target'); dragDepth = 0; document.body.classList.remove('dropping');
        addSlides(li, e.dataTransfer.files);
      });
      if (data) addSlides(li, data);
    }
    if (type === 'image') {
      li._file = data;
      var im = $('.thumb', li);
      im.src = URL.createObjectURL(data);
      im.alt = data.name;
      $('.kind', li).textContent = 'Image · ' + data.name;
    }
    blocksEl.appendChild(li);
    var focusable = $('textarea, input', li);
    if (focusable && type !== 'image') focusable.focus();
    changed();
    return li;
  }

  function addImages(files) {
    Array.prototype.forEach.call(files, function (f) {
      if (/^image\/(jpeg|png|gif|webp)$/.test(f.type)) addBlock('image', f);
      else alert('"' + f.name + '" isn\'t a JPG, PNG, GIF or WebP image, so it was skipped.');
    });
  }

  function addSlides(li, files) {
    Array.prototype.forEach.call(files, function (f) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { alert('"' + f.name + '" isn\'t a JPG, PNG or WebP image, so it was skipped.'); return; }
      li._files.push(f);
    });
    renderSlides(li);
    changed();
  }

  function renderSlides(li) {
    var box = $('.slides', li);
    box.innerHTML = '';
    li._files.forEach(function (f, i) {
      var d = document.createElement('div');
      d.className = 'slide';
      var im = document.createElement('img');
      im.src = URL.createObjectURL(f); im.alt = f.name; im.title = f.name;
      var x = document.createElement('button');
      x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove ' + f.name);
      x.onclick = function () { li._files.splice(i, 1); renderSlides(li); changed(); };
      d.appendChild(im); d.appendChild(x); box.appendChild(d);
    });
    $('.kind', li).textContent = 'Slideshow · ' + li._files.length + ' image' + (li._files.length === 1 ? '' : 's');
  }

  function changed() { dirty = true; updateThumb(); }

  function firstImageFile() {
    var li = blocksEl.querySelector('.block[data-type=image], .block[data-type=slideshow]');
    if (!li) return null;
    return li.dataset.type === 'image' ? li._file : (li._files[0] || null);
  }

  function updateThumb() {
    var f = thumbFile || firstImageFile();
    var p = $('#thumb-preview');
    if (f) {
      p.src = URL.createObjectURL(f); p.hidden = false;
      $('#thumb-label').textContent = thumbFile ? 'Separate grid picture: ' + f.name : 'First image on the page.';
    } else {
      p.hidden = true;
      $('#thumb-label').textContent = blocksEl.querySelector('.block[data-type=video]') ?
        'Made from the video\'s picture.' : 'No image yet.';
    }
    $('#thumb-reset').hidden = !thumbFile;
  }

  function collect() {
    var title = $('#title').value.trim();
    var slug = $('#slug').value.trim();
    var cats = Array.prototype.map.call(document.querySelectorAll('#cats input:checked'), function (i) { return i.value; });
    var blocks = Array.prototype.map.call(blocksEl.children, function (li) {
      var t = li.dataset.type;
      if (t === 'text') return { type: t, text: $('textarea', li).value };
      if (t === 'image') return { type: t, file: li._file, caption: $('.caption', li).value.trim() };
      if (t === 'slideshow') return { type: t, files: li._files.slice() };
      return { type: t, url: $('.video-url', li).value.trim() };
    });
    return { title: title, slug: slug, cats: cats, blocks: blocks };
  }

  function validate(p) {
    if (!p.title) return 'Give the project a title.';
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) return 'The web address can only use lowercase letters, numbers and dashes.';
    if (RESERVED.test(p.slug)) return 'That web address is used by the site itself. Choose another.';
    if (!p.cats.length) return 'Pick at least one place to show the project.';
    if (!p.blocks.length) return 'Add some text, images or a video.';
    for (var i = 0; i < p.blocks.length; i++) {
      var b = p.blocks[i];
      if (b.type === 'slideshow' && b.files.length < 2) return 'A slideshow needs at least two images.';
      if (b.type === 'video' && !videoEmbed(b.url)) return 'This video link doesn\'t look like Vimeo or YouTube: ' + (b.url || '(empty)');
    }
    if (!thumbFile && !p.blocks.some(function (b) { return b.type !== 'text'; })) {
      return 'Add at least one image or video, or choose a grid picture. It\'s what shows in the category grid.';
    }
    return null;
  }

  // Shrink images and work out their file names. urlFor(path, blob) decides what URL goes in the HTML.
  function prepareImages(p, onStep, urlFor) {
    var now = new Date();
    var dir = 'wp-content/uploads/' + now.getFullYear() + '/' + String(now.getMonth() + 1).padStart(2, '0') + '/';
    var jobs = [];
    p.blocks.forEach(function (b) { if (b.type === 'image') jobs.push(b); });
    var firstVideo = p.blocks.filter(function (b) { return b.type === 'video'; })[0];
    var files = [];
    var n = 0;
    var sizes = {};
    p.cats.forEach(function (c) { sizes[sizeKey(tileSize(c))] = tileSize(c); });
    var slideshows = p.blocks.filter(function (b) { return b.type === 'slideshow'; });
    var total = jobs.length + slideshows.reduce(function (s, b) { return s + b.files.length; }, 0) + 1;
    return jobs.reduce(function (pr, job, idx) {
      return pr.then(function () {
        onStep('Preparing images… ' + (++n) + ' of ' + total);
        return processImage(job.file).then(function (r) {
          var base = dir + p.slug + '-' + String(idx + 1).padStart(2, '0');
          r.large.path = base + '.' + r.ext;
          r.large.url = urlFor(r.large.path, r.large.blob);
          files.push({ path: r.large.path, blob: r.large.blob });
          if (r.medium) {
            r.medium.path = base + '-' + r.medium.w + 'x' + r.medium.h + '.' + r.ext;
            r.medium.url = urlFor(r.medium.path, r.medium.blob);
            files.push({ path: r.medium.path, blob: r.medium.blob });
          }
          r.caption = job.caption;
          r.alt = job.caption ? job.caption.replace(/\*+/g, '') : p.title;
          job.img = r;
        });
      });
    }, Promise.resolve()).then(function () {
      return slideshows.reduce(function (pr, b, si) {
        b.slides = [];
        return b.files.reduce(function (pr2, f, i) {
          return pr2.then(function () {
            onStep('Preparing images… ' + (++n) + ' of ' + total);
            return cropTile(f, SLIDE[0], SLIDE[1]).then(function (img) {
              img.path = dir + p.slug + '-slideshow' + (si + 1) + '-' + String(i + 1).padStart(2, '0') + '.jpg';
              img.url = urlFor(img.path, img.blob);
              files.push({ path: img.path, blob: img.blob });
              b.slides.push(img);
            });
          });
        }, pr);
      }, Promise.resolve());
    }).then(function () {
      onStep('Making the grid picture…');
      if (thumbFile) return thumbFile;
      var first = p.blocks.filter(function (b) { return b.type === 'image' || b.type === 'slideshow'; })[0];
      if (first) return first.type === 'image' ? first.file : first.files[0];
      return videoThumbnail(firstVideo.url);
    }).then(function (source) {
      return Promise.all(Object.keys(sizes).map(function (k) {
        return cropTile(source, sizes[k][0], sizes[k][1]).then(function (img) {
          img.path = dir + p.slug + '-tile-' + k + '.jpg';
          img.url = urlFor(img.path, img.blob);
          files.push({ path: img.path, blob: img.blob });
          return [k, { large: img, medium: null, alt: '' }];
        });
      }));
    }).then(function (tiles) {
      var byKey = {};
      tiles.forEach(function (t) { byKey[t[0]] = t[1]; });
      var ssCount = 0;
      var content = p.blocks.map(function (b) {
        if (b.type === 'text') return paragraphs(b.text);
        if (b.type === 'image') return figure(b.img);
        if (b.type === 'slideshow') return slideshow(p.slug + '-' + (++ssCount), b.slides);
        return videoEmbed(b.url);
      }).filter(Boolean).join('\n');
      return { files: files, content: content, tiles: byKey };
    });
  }

  // The poster image of a Vimeo or YouTube video, as a Blob.
  function videoThumbnail(url) {
    var m;
    if ((m = url.match(/youtu(?:\.be\/|be\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([\w-]{11})/i))) {
      var id = m[1];
      return fetch('https://i.ytimg.com/vi/' + id + '/maxresdefault.jpg').then(function (r) {
        return r.ok ? r.blob() : fetch('https://i.ytimg.com/vi/' + id + '/hqdefault.jpg').then(function (r2) {
          if (!r2.ok) throw new Error('Couldn\'t get a picture from the YouTube video. Choose a grid picture instead.');
          return r2.blob();
        });
      });
    }
    return fetch('https://vimeo.com/api/oembed.json?width=1280&url=' + encodeURIComponent(url)).then(function (r) {
      if (!r.ok) throw new Error('Couldn\'t get a picture from the Vimeo video (is it private?). Choose a grid picture instead.');
      return r.json();
    }).then(function (d) {
      return fetch(d.thumbnail_url);
    }).then(function (r) {
      if (!r.ok) throw new Error('Couldn\'t get a picture from the Vimeo video. Choose a grid picture instead.');
      return r.blob();
    });
  }

  // Grid picture: exactly W x H for its category, cropped from the middle of the image whatever its shape.
  function cropTile(file, TILE_W, TILE_H) {
    return loadBitmap(file).then(function (bmp) {
      var target = TILE_W / TILE_H, ratio = bmp.width / bmp.height;
      var sw = bmp.width, sh = bmp.height, sx = 0, sy = 0;
      if (ratio > target) { sw = Math.round(sh * target); sx = Math.round((bmp.width - sw) / 2); }
      else { sh = Math.round(sw / target); sy = Math.round((bmp.height - sh) / 2); }
      var c = document.createElement('canvas');
      c.width = TILE_W; c.height = TILE_H;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, TILE_W, TILE_H);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, TILE_W, TILE_H);
      return new Promise(function (res) {
        c.toBlob(function (b) { res({ blob: b, w: TILE_W, h: TILE_H }); }, 'image/jpeg', JPEG_QUALITY);
      });
    });
  }

  /* ---------- Preview ---------- */

  var templateCache = null;
  function getTemplate() {
    if (templateCache) return Promise.resolve(templateCache);
    return readFile('editor/post-template.html').then(function (t) { return (templateCache = t); });
  }

  function preview() {
    var p = collect();
    var err = validate(p);
    if (err) { showProgress(err, 'bad'); return; }
    showProgress('Building preview…');
    var blobUrls = [];
    Promise.all([getTemplate(), prepareImages(p, showProgress, function (path, blob) {
      var u = URL.createObjectURL(blob); blobUrls.push(u); return u;
    })]).then(function (r) {
      var html = fillTemplate(r[0], p.title, p.slug, r[1].content, null)
        .replace('<script src="/splash/splash.js"></script>', '');
      $('#preview').srcdoc = html;
      $('#preview-wrap').hidden = false;
      $('#preview-wrap').scrollIntoView({ behavior: 'smooth' });
      hideProgress();
    }).catch(function (e) { showProgress(e.message, 'bad'); });
  }

  /* ---------- Publish ---------- */

  function publish(ev) {
    ev.preventDefault();
    if (busy) return;
    var p = collect();
    var err = validate(p);
    if (err) { showProgress(err, 'bad'); return; }
    busy = true;
    $('#publish-btn').disabled = true;
    var prep, tpl, newest, extra = [];
    showProgress('Checking the web address…');
    readFile(p.slug + '/index.html', true).then(function (existing) {
      if (existing !== null) throw new Error('There is already a page at /' + p.slug + '/. Change the web address.');
      return getTemplate();
    }).then(function (t) {
      tpl = t;
      return prepareImages(p, showProgress, function (path) { return '/' + path; });
    }).then(function (r) {
      prep = r;
      showProgress('Updating the category pages and sidebars…');
      var reads = p.cats.map(function (c) {
        var path = 'category/' + c + '/index.html';
        return readFile(path, true).then(function (html) {
          if (html === null) return;
          var out = addToGrid(html, tile(p.title, p.slug, prep.tiles[sizeKey(tileSize(c))]));
          if (out) extra.push({ path: path, text: out });
        });
      });
      RECENT_POST_PAGES.forEach(function (path) {
        reads.push(readFile(path, true).then(function (html) {
          if (html === null || !RECENT_RX.test(html)) return;
          if (path === RECENT_POST_PAGES[0]) newest = newestPost(html);
          extra.push({ path: path, text: addToRecent(html, p.title, p.slug) });
        }));
      });
      return Promise.all(reads);
    }).then(function () {
      // Link the previous newest post to this one, so its "next" arrow works.
      if (!newest || newest === '/' + p.slug + '/') return;
      var path = newest.replace(/^\//, '') + 'index.html';
      return readFile(path, true).then(function (html) {
        if (html !== null) extra.push({ path: path, text: setNextLink(html, '/' + p.slug + '/') });
      });
    }).then(function () {
      var page = fillTemplate(tpl, p.title, p.slug, prep.content, newest || null);
      var files = [{ path: p.slug + '/index.html', text: page }].concat(prep.files, extra);
      return commitFiles(files, 'New project: ' + p.title, showProgress);
    }).then(function () {
      dirty = false;
      var url = location.origin + '/' + p.slug + '/';
      showProgress('Published. It will be live in about a minute at <a href="' + url + '" target="_blank" rel="noopener">' + esc(url) + '</a>.' +
        '<br><span id="live-check">Checking…</span>', 'ok', true);
      waitForLive(url);
    }).catch(function (e) {
      var msg = e.status === 401 ? 'GitHub didn\'t accept the access key. It may have expired; disconnect and connect again.' :
        e.status === 403 ? 'The access key isn\'t allowed to change the website. Check it has Contents: Read and write.' :
        e.status === 409 || e.status === 422 ? 'Someone else changed the site at the same moment. Click Publish again.' :
        e.message;
      showProgress('Not published: ' + msg, 'bad');
    }).then(function () {
      busy = false;
      $('#publish-btn').disabled = false;
    });
  }

  function waitForLive(url) {
    var tries = 0;
    (function poll() {
      fetch(url + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
        var el = $('#live-check');
        if (!el) return;
        if (r.ok) { el.innerHTML = 'It\'s live now. <a href="' + url + '" target="_blank" rel="noopener">Open the project page</a>.'; return; }
        if (++tries < 30) { el.textContent = 'Waiting for GitHub to publish it…'; setTimeout(poll, 10000); }
        else el.textContent = 'Still not showing after 5 minutes. Check the "Actions" tab of the repository on GitHub.';
      }).catch(function () { if (++tries < 30) setTimeout(poll, 10000); });
    })();
  }

  function showProgress(msg, kind, html) {
    var el = $('#progress');
    el.hidden = false;
    el.className = 'progress';
    if (html) el.innerHTML = '<span class="' + (kind || '') + '">' + msg + '</span>';
    else { el.textContent = ''; var s = document.createElement('span'); s.className = kind || ''; s.textContent = msg; el.appendChild(s); }
  }
  function hideProgress() { $('#progress').hidden = true; }

  /* ---------- Connect ---------- */

  function checkToken() {
    return gh(repoPath).then(function (r) {
      if (!r.permissions || !r.permissions.push) throw new Error('This key can see the repository but can\'t change it. Give it Contents: Read and write.');
      return r;
    });
  }

  function showEditor() {
    $('#connect').hidden = true;
    $('#post').hidden = false;
    $('#disconnect').hidden = false;
    $('#who').textContent = 'Publishing to ' + OWNER + '/' + REPO;
    $('#title').focus();
  }

  $('#connect-form').addEventListener('submit', function (e) {
    e.preventDefault();
    token = $('#token').value.trim();
    var msg = $('#connect-msg');
    msg.className = 'msg'; msg.textContent = 'Checking…';
    checkToken().then(function () {
      localStorage.setItem(TOKEN_KEY, token);
      $('#token').value = '';
      msg.textContent = '';
      showEditor();
    }).catch(function (err) {
      msg.className = 'msg bad';
      msg.textContent = err.status === 401 ? 'GitHub didn\'t accept that key. Copy it again and paste the whole thing.' :
        err.status === 404 ? 'That key can\'t see the website repository. Under Repository access, choose ' + REPO + '.' : err.message;
    });
  });

  $('#disconnect').addEventListener('click', function (e) {
    e.preventDefault();
    if (!confirm('Remove the access key from this browser?')) return;
    localStorage.removeItem(TOKEN_KEY);
    location.reload();
  });

  /* ---------- Wire up ---------- */

  $('#addr-base').textContent = location.host + '/';
  CATEGORIES.forEach(function (c) {
    var l = document.createElement('label');
    l.innerHTML = '<input type="checkbox" value="' + c[0] + '"> ' + esc(c[1]);
    $('#cats').appendChild(l);
  });

  var slugTouched = false;
  $('#title').addEventListener('input', function () {
    if (!slugTouched) $('#slug').value = slugify(this.value);
    dirty = true;
  });
  $('#slug').addEventListener('input', function () { slugTouched = true; this.value = this.value.toLowerCase(); });
  $('#post').addEventListener('input', function () { dirty = true; });

  document.querySelectorAll('[data-add]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.dataset.add === 'image') $('#file-input').click();
      else if (b.dataset.add === 'slideshow') $('.slides-input', addBlock('slideshow')).click();
      else addBlock(b.dataset.add);
    });
  });
  $('#file-input').addEventListener('change', function () { addImages(this.files); this.value = ''; });
  $('#thumb-pick').addEventListener('click', function () { $('#thumb-input').click(); });
  $('#thumb-input').addEventListener('change', function () {
    if (this.files[0]) { thumbFile = this.files[0]; changed(); }
    this.value = '';
  });
  $('#thumb-reset').addEventListener('click', function () { thumbFile = null; changed(); });

  var dragDepth = 0;
  document.addEventListener('dragenter', function (e) {
    if (!$('#post').hidden && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) {
      dragDepth++; document.body.classList.add('dropping');
    }
  });
  document.addEventListener('dragleave', function () { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dropping'); } });
  document.addEventListener('dragover', function (e) { e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    e.preventDefault();
    dragDepth = 0; document.body.classList.remove('dropping');
    if (!$('#post').hidden && e.dataTransfer.files.length) addImages(e.dataTransfer.files);
  });

  $('#preview-btn').addEventListener('click', preview);
  $('#preview-close').addEventListener('click', function () { $('#preview-wrap').hidden = true; });
  $('#post').addEventListener('submit', publish);
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // Start with one text box so the page isn't empty.
  addBlock('text');
  dirty = false;

  if (token) {
    checkToken().then(showEditor).catch(function () {
      $('#connect').hidden = false;
      $('#connect-msg').className = 'msg bad';
      $('#connect-msg').textContent = 'The saved access key no longer works. Connect again.';
    });
  } else {
    $('#connect').hidden = false;
  }

  // Exposed for automated tests only.
  window.__zzEditor = { slugify: slugify, paragraphs: paragraphs, videoEmbed: videoEmbed, addImages: addImages };
})();

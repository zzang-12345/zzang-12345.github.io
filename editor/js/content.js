/* Page content: text <-> HTML, reading an existing page into blocks, writing blocks back,
   and the small text edits to category grids, sidebars, the homepage and next/prev arrows. */
(function () {
  'use strict';

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- Simple text formatting ----------
     *italic*  **bold**  [link text](https://...)  bare web addresses and emails become links. */
  function inline(s) {
    var links = [];
    s = s.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:|\/)[^\s)]+)\)/g, function (m, t, u) {
      links.push('<a href="' + esc(u) + '">' + esc(t) + '</a>');
      return '\u0000' + (links.length - 1) + '\u0000';
    });
    s = esc(s);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)\u0000]+[^\s<).,;:!?'"\u0000])/g, '$1<a href="$2">$2</a>');
    s = s.replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.-]*\w)/g, '$1<a href="mailto:$2">$2</a>');
    s = s.replace(/\u0000(\d+)\u0000/g, function (m, i) {
      return links[+i].replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    });
    return s;
  }

  function paragraphs(text) {
    return text.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(function (p) { return p.trim(); })
      .filter(Boolean).map(function (p) {
        return '<p class="wp-block-paragraph">' + p.split('\n').map(inline).join('<br>') + '</p>';
      }).join('\n');
  }

  // HTML -> the simple text format above. Returns null if the HTML uses anything else.
  function toMarkup(node) {
    var out = '';
    for (var i = 0; i < node.childNodes.length; i++) {
      var n = node.childNodes[i];
      if (n.nodeType === 3) { out += n.nodeValue.replace(/\s+/g, ' ').replace(/\u00a0/g, ' '); continue; }
      if (n.nodeType !== 1) continue;
      var tag = n.tagName, inner;
      if (tag === 'BR') { out += '\n'; continue; }
      inner = toMarkup(n);
      if (inner === null) return null;
      if (tag === 'EM' || tag === 'I') out += '*' + inner + '*';
      else if (tag === 'STRONG' || tag === 'B') out += '**' + inner + '**';
      else if (tag === 'A') {
        var href = n.getAttribute('href') || '';
        var plain = inner.trim();
        if (href === plain || href === 'mailto:' + plain) out += plain;
        else out += '[' + inner + '](' + href + ')';
      } else if (tag === 'SPAN' && !n.attributes.length) out += inner;
      else return null;
    }
    return out;
  }

  /* ---------- Video ---------- */
  function videoEmbed(url) {
    var m, src, provider;
    if ((m = url.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/([0-9a-f]+))?/i))) {
      var h = m[2] || (url.match(/[?&]h=([0-9a-f]+)/i) || [])[1];
      src = 'https://player.vimeo.com/video/' + m[1] + '?' + (h ? 'h=' + h + '&amp;' : '') + 'dnt=1';
      provider = 'vimeo';
    } else if ((m = url.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/i))) {
      src = 'https://www.youtube-nocookie.com/embed/' + m[1];
      provider = 'youtube';
    } else return null;
    return '<figure class="wp-block-embed is-type-video is-provider-' + provider + ' wp-block-embed-' + provider +
      ' wp-embed-aspect-16-9 wp-has-aspect-ratio"><div class="wp-block-embed__wrapper">\n' +
      '<iframe src="' + src + '" width="500" height="281" frameborder="0" allow="autoplay; fullscreen; picture-in-picture; clipboard-write" allowfullscreen></iframe>\n' +
      '</div></figure>';
  }

  // An embed's iframe src -> the normal link people paste.
  function embedToUrl(src) {
    var m;
    if ((m = src.match(/player\.vimeo\.com\/video\/(\d+)(?:\?(?:.*&)?h=([0-9a-f]+))?/i))) {
      return 'https://vimeo.com/' + m[1] + (m[2] ? '/' + m[2] : '');
    }
    if ((m = src.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/i))) return 'https://www.youtube.com/watch?v=' + m[1];
    return src;
  }

  /* ---------- Building pieces of HTML ---------- */
  function imgTag(img, cls, alt) {
    var main = img.medium || img.large;
    var srcset = img.medium ? ' srcset="' + img.medium.url + ' ' + img.medium.w + 'w, ' + img.large.url + ' ' + img.large.w + 'w"' +
      ' sizes="auto, (max-width: 1024px) 100vw, 1024px"' : '';
    return '<img decoding="async" loading="lazy" width="' + main.w + '" height="' + main.h + '" src="' + main.url + '"' +
      (cls ? ' class="' + cls + '"' : '') + ' alt="' + esc(alt || '') + '"' + srcset + '>';
  }

  function figure(img, caption, alt) {
    return '<figure class="wp-block-image size-large">' + imgTag(img, null, alt) +
      (caption ? '<figcaption>' + inline(caption) + '</figcaption>' : '') + '</figure>';
  }

  // Same markup and settings as the site's existing Cyclone slideshows (standard template).
  // shape: a key of ZZ.config.slideShapes (default 'wide').
  function slideshow(id, urls, shape) {
    var sid = 'cycloneslider-' + id, name = shape && ZZ.config.slideShapes[shape] ? shape : 'wide';
    var sh = ZZ.config.slideShapes[name], wpx = sh.width, hpx = Math.round(sh.width * sh.size[1] / sh.size[0]);
    return '<div tabindex="0" class="cycloneslider cycloneslider-template-standard cycloneslider-width-responsive" id="' + sid + '" style="max-width:' + wpx + 'px"' +
      (name !== 'wide' ? ' data-zz-shape="' + name + '"' : '') + '>\n' +
      '<div class="cycloneslider-slides cycle-slideshow" data-cycle-allow-wrap="true" data-cycle-dynamic-height="off" data-cycle-auto-height="' + wpx + ':' + hpx + '"' +
      ' data-cycle-auto-height-easing="null" data-cycle-auto-height-speed="250" data-cycle-delay="0" data-cycle-easing="" data-cycle-fx="fade"' +
      ' data-cycle-hide-non-active="true" data-cycle-log="false" data-cycle-next="#' + sid + ' .cycloneslider-next" data-cycle-pager="#' + sid + ' .cycloneslider-pager"' +
      ' data-cycle-pause-on-hover="true" data-cycle-prev="#' + sid + ' .cycloneslider-prev" data-cycle-slides="&gt; div" data-cycle-speed="1000"' +
      ' data-cycle-swipe="1" data-cycle-tile-count="7" data-cycle-tile-delay="100" data-cycle-tile-vertical="true" data-cycle-timeout="4000">\n' +
      urls.map(function (u) {
        return '<div class="cycloneslider-slide cycloneslider-slide-image"> <img decoding="async" src="' + u + '" alt=""> </div>';
      }).join('\n') +
      '\n</div>\n<div class="cycloneslider-pager"></div>\n' +
      '<a href="#" class="cycloneslider-prev"> <span class="arrow"></span> </a>\n' +
      '<a href="#" class="cycloneslider-next"> <span class="arrow"></span> </a>\n</div>';
  }

  function tile(title, slug, img) {
    var image = img ? '<img width="' + img.w + '" height="' + img.h + '" src="' + img.url +
      '" class="attachment-large size-large wp-post-image" alt="" decoding="async" loading="lazy">' : '';
    return '\n\t\t\t<div class="item stalac_box">\n\t\t\t\t<span class="stalac_box_img">\n\t\t\t\t\t' + image +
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

  /* ---------- Reading an existing page into blocks ---------- */
  function sig(b) {
    if (b.type === 'text') return b.text;
    if (b.type === 'image') return JSON.stringify([b.url, b.caption, b.alt]);
    if (b.type === 'slideshow') return JSON.stringify([b.shape || 'wide'].concat(b.items.map(function (i) { return i.url || '(new)'; })));
    if (b.type === 'video') return b.url;
    return b.html;
  }

  function describe(el) {
    var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    var kind = el.querySelector && el.querySelector('canvas, .vrm360, [class*="vrm"]') ? '3D viewer' :
      el.classList && el.classList.contains('wp-block-gallery') ? 'Image gallery' :
      /^H\d$/.test(el.tagName) ? 'Heading' : el.tagName === 'UL' || el.tagName === 'OL' ? 'List' : 'Other content';
    var imgs = el.querySelectorAll ? el.querySelectorAll('img').length : 0;
    return kind + (imgs ? ' · ' + imgs + ' image' + (imgs > 1 ? 's' : '') : '') + (txt ? ' · “' + txt.slice(0, 80) + (txt.length > 80 ? '…' : '') + '”' : '');
  }

  function parseContent(html) {
    var doc = new DOMParser().parseFromString('<div id="zz-root">' + html + '</div>', 'text/html');
    var root = doc.getElementById('zz-root');
    var blocks = [];
    function push(b) { b.orig = b.orig || ''; b.sig = sig(b); blocks.push(b); }
    Array.prototype.forEach.call(root.childNodes, function (n) {
      if (n.nodeType === 8) return;
      if (n.nodeType === 3) {
        if (n.nodeValue.trim()) push({ type: 'html', html: esc(n.nodeValue.trim()), label: 'Text', orig: esc(n.nodeValue.trim()) });
        return;
      }
      if (n.nodeType !== 1) return;
      var el = n, tag = el.tagName, cls = el.classList;
      if (tag === 'P') {
        var style = el.getAttribute('style'), plainCls = !el.className || el.className === 'wp-block-paragraph';
        var md = plainCls && !style ? toMarkup(el) : null;
        if (md !== null) {
          md = md.replace(/[ \t]+\n/g, '\n').trim();
          var last = blocks[blocks.length - 1];
          if (!md) return;
          if (last && last.type === 'text' && last.fromHtml) {
            last.text += '\n\n' + md; last.orig += '\n' + el.outerHTML; last.sig = last.text;
          } else push({ type: 'text', text: md, orig: el.outerHTML, fromHtml: true });
          return;
        }
      }
      if (tag === 'FIGURE' && cls.contains('wp-block-image')) {
        var imgs = el.querySelectorAll('img'), cap = el.querySelector('figcaption');
        var simple = imgs.length === 1 && imgs[0].parentElement === el;
        var capMd = cap ? toMarkup(cap) : '';
        if (simple && capMd !== null) {
          push({ type: 'image', url: imgs[0].getAttribute('src'), caption: (capMd || '').trim(), alt: imgs[0].getAttribute('alt') || '', orig: el.outerHTML });
          return;
        }
      }
      if (tag === 'DIV' && cls.contains('cycloneslider')) {
        var items = Array.prototype.map.call(el.querySelectorAll('.cycloneslider-slide img'), function (i) { return { url: i.getAttribute('src') }; });
        var shape = el.getAttribute('data-zz-shape') || 'wide';
        if (items.length) { push({ type: 'slideshow', items: items, shape: shape, origShape: shape, orig: el.outerHTML }); return; }
      }
      if (tag === 'FIGURE' && cls.contains('wp-block-embed')) {
        var f = el.querySelector('iframe');
        if (f && /vimeo|youtube/.test(f.getAttribute('src') || '')) { push({ type: 'video', url: embedToUrl(f.getAttribute('src')), orig: el.outerHTML }); return; }
      }
      push({ type: 'html', html: el.outerHTML, label: describe(el), orig: el.outerHTML });
    });
    blocks.forEach(function (b) { delete b.fromHtml; });
    return blocks;
  }

  // An existing <figure> with a new caption/alt, keeping everything else as it was.
  function updateFigure(orig, caption, alt) {
    var doc = new DOMParser().parseFromString('<div id="r">' + orig + '</div>', 'text/html');
    var fig = doc.getElementById('r').firstElementChild;
    fig.querySelector('img').setAttribute('alt', alt || '');
    var cap = fig.querySelector('figcaption');
    if (caption) {
      if (!cap) { cap = doc.createElement('figcaption'); fig.appendChild(cap); }
      cap.innerHTML = inline(caption);
    } else if (cap) cap.remove();
    return fig.outerHTML;
  }

  /* ---------- Editing whole pages (plain text edits, so nothing else on the page changes) ---------- */
  var CONTENT_RX = /(<div class="single_inside_content">)([\s\S]*?)(<\/div>\s*<!--\/\/single_inside_content-->)/;
  var RECENT_RX = /(<h3 class="side_title">Recent Posts<\/h3>\s*<ul>)([\s\S]*?)(<\/ul>)/;
  var NP_RX = /<div class="next_prev_cont[^"]*">[\s\S]*?<!--\/\/next_prev_cont-->/;

  function tileRange(html, slug) {
    var start = 0, open = '<div class="item stalac_box">', close = '<!-- //stalac_box -->';
    while ((start = html.indexOf(open, start)) >= 0) {
      var end = html.indexOf(close, start);
      if (end < 0) return null;
      end += close.length;
      if (html.slice(start, end).indexOf('href="/' + slug + '/"') >= 0) return [start, end];
      start = end;
    }
    return null;
  }

  ZZ.content = {
    esc: esc, inline: inline, paragraphs: paragraphs, videoEmbed: videoEmbed, figure: figure,
    slideshow: slideshow, tile: tile, parseContent: parseContent, updateFigure: updateFigure, sig: sig,

    getContent: function (html) { var m = html.match(CONTENT_RX); return m ? m[2] : null; },
    setContent: function (html, content) {
      return html.replace(CONTENT_RX, function (a, open, old, close) { return open + '\n' + content + '\n' + close; });
    },
    getTitle: function (html) {
      var m = html.match(/<h1 class="single_title">([\s\S]*?)<\/h1>/) || html.match(/<title>([\s\S]*?)(?:\s*«[^<]*)?<\/title>/);
      return m ? new DOMParser().parseFromString(m[1], 'text/html').body.textContent.trim() : '';
    },
    setTitle: function (html, title) {
      return html.replace(/<title>[\s\S]*?<\/title>/, function () { return '<title>' + esc(title) + ' «  Zebulon Zang</title>'; })
        .replace(/(<h1 class="single_title">)[\s\S]*?(<\/h1>)/, function (a, o, c) { return o + esc(title) + c; });
    },

    // Next/previous arrows on a project page.
    getNeighbours: function (html) {
      var m = html.match(NP_RX);
      if (!m) return { prev: null, next: null };
      var l = m[0].match(/<div class="left">[\s\S]*?<a href="([^"]+)"/), r = m[0].match(/<div class="right">[\s\S]*?<a href="([^"]+)"/);
      return { prev: l ? l[1] : null, next: r ? r[1] : null };
    },
    setNeighbour: function (html, side, href) {
      return html.replace(NP_RX, function (block) {
        var rx = new RegExp('(<div class="' + (side === 'prev' ? 'left' : 'right') + '">)[\\s\\S]*?(</div>)');
        return block.replace(rx, function (a, o, c) {
          return o + (href ? ' <a href="' + href + '" rel="' + side + '"></a> ' : '') + c;
        });
      });
    },
    nextPrevHtml: function (prev, next) {
      return '<div class="next_prev_cont next_prev_cont_top_right">\n' +
        '<div class="left">' + (prev ? ' <a href="' + prev + '" rel="prev"></a> ' : '') + '</div>\n' +
        '<div class="right">' + (next ? ' <a href="' + next + '" rel="next"></a> ' : '') + '</div>\n' +
        '<div class="clear"></div>\n</div><!--//next_prev_cont-->';
    },

    // Category grids.
    hasTile: function (html, slug) { return !!tileRange(html, slug); },
    addTile: function (html, tileHtml) {
      var marker = '<div id="stalac_cont">', i = html.indexOf(marker);
      return i < 0 ? html : html.slice(0, i + marker.length) + tileHtml + html.slice(i + marker.length);
    },
    removeTile: function (html, slug) {
      var r = tileRange(html, slug);
      return r ? html.slice(0, r[0]) + html.slice(r[1]) : html;
    },
    replaceTile: function (html, slug, tileHtml) {
      var r = tileRange(html, slug);
      return r ? html.slice(0, r[0]) + tileHtml.trim() + html.slice(r[1]) : html;
    },

    // "Recent Posts" sidebar lists.
    hasRecent: function (html) { return RECENT_RX.test(html); },
    newestRecent: function (html) {
      var m = html.match(RECENT_RX), a = m && m[2].match(/<a href="([^"]+)">/);
      return a ? a[1] : null;
    },
    editRecent: function (html, fn) {
      return html.replace(RECENT_RX, function (all, open, items, close) {
        var lis = items.match(/<li>[\s\S]*?<\/li>/g) || [];
        lis = fn(lis);
        return open + '\n\t\t\t\t\t' + lis.join('\n\t\t\t\t\t') + '\n\t\t\t\t\t' + close;
      });
    },
    recentItem: function (title, slug) { return '<li>\n\t\t\t\t\t<a href="/' + slug + '/">' + esc(title) + '</a>\n\t\t\t\t\t\t</li>'; },

    // Homepage slideshow.
    homeSlide: function (url, slug) {
      return '<li data-background="' + url + '" onclick="location.href=\'/' + slug + '/\';" style="cursor:pointer;"> </li>';
    },
    addHome: function (html, url, slug) {
      return html.replace(/(<div class="flicker-example[^"]*"[^>]*>\s*<ul>)/, function (a) { return a + '\n' + ZZ.content.homeSlide(url, slug); });
    },
    removeHome: function (html, slug) {
      return html.replace(new RegExp('\\s*<li data-background="[^"]*" onclick="location\\.href=\'/' + slug.replace(/[-]/g, '\\-') + '/\';"[^>]*>\\s*</li>', 'g'), '');
    },
    homeCount: function (html) { return (html.match(/<li data-background=/g) || []).length; }
  };
})();

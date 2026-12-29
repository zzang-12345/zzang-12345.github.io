/* Images: read, shrink, crop (with a chosen focus point), and get video poster images. */
(function () {
  'use strict';
  var C = ZZ.config;

  function loadViaImg(src) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error('An image couldn\'t be read. Use a JPG, PNG or WebP image.')); };
      img.src = src;
    });
  }

  // source: File/Blob, or a URL on this site (e.g. /wp-content/uploads/...).
  async function load(source) {
    if (typeof source === 'string') source = await fetchBlob(source);
    if (window.createImageBitmap) {
      try { return await createImageBitmap(source, { imageOrientation: 'from-image' }); } catch (e) { /* fall through */ }
    }
    return loadViaImg(URL.createObjectURL(source));
  }

  async function fetchBlob(url) {
    var r = await fetch(url, { cache: 'force-cache' });
    if (!r.ok) throw new Error('Couldn\'t load ' + url);
    return r.blob();
  }

  function toJpeg(canvas) {
    return new Promise(function (res) {
      canvas.toBlob(function (b) { res({ blob: b, w: canvas.width, h: canvas.height }); }, 'image/jpeg', C.jpegQuality);
    });
  }

  function canvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    return { c: c, ctx: ctx };
  }

  function resizeBitmap(bmp, max) {
    var k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    var k2 = canvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    k2.ctx.drawImage(bmp, 0, 0, k2.c.width, k2.c.height);
    return toJpeg(k2.c);
  }

  // Where to cut a W:H piece out of a bitmap, centred on focus {x,y} (0..1) as far as possible.
  function cropRect(bw, bh, W, H, focus) {
    focus = focus || { x: 0.5, y: 0.5 };
    var target = W / H, sw = bw, sh = bh;
    if (bw / bh > target) sw = bh * target; else sh = bw / target;
    var sx = Math.min(Math.max(focus.x * bw - sw / 2, 0), bw - sw);
    var sy = Math.min(Math.max(focus.y * bh - sh / 2, 0), bh - sh);
    return { sx: sx, sy: sy, sw: sw, sh: sh };
  }

  // Draw bmp into ctx at W x H: 'crop' fills the frame around the focus point,
  // 'contain' shows the whole image on white.
  function drawFitted(ctx, bmp, W, H, opts) {
    opts = opts || {};
    if (opts.fit === 'contain') {
      var k = Math.min(W / bmp.width, H / bmp.height);
      var w = bmp.width * k, h = bmp.height * k;
      ctx.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h);
    } else {
      var r = cropRect(bmp.width, bmp.height, W, H, opts.focus);
      ctx.drawImage(bmp, r.sx, r.sy, r.sw, r.sh, 0, 0, W, H);
    }
  }

  ZZ.images = {
    load: load,
    fetchBlob: fetchBlob,
    drawFitted: drawFitted,

    // An uploaded picture for the page: {large, medium|null, ext}.
    processUpload: async function (file) {
      var bmp = await load(file);
      if (file.type === 'image/gif' && file.size < 8e6) {   // keep small animated GIFs moving
        return { large: { blob: file, w: bmp.width, h: bmp.height }, medium: null, ext: 'gif' };
      }
      var large = await resizeBitmap(bmp, C.large);
      var medium = Math.max(bmp.width, bmp.height) > C.medium ? await resizeBitmap(bmp, C.medium) : null;
      return { large: large, medium: medium, ext: 'jpg' };
    },

    resize: async function (source, max) { return resizeBitmap(await load(source), max); },

    // Exactly W x H. opts: {focus:{x,y}, fit:'crop'|'contain'}
    fitTo: async function (source, W, H, opts) {
      var bmp = await load(source);
      var k = canvas(W, H);
      drawFitted(k.ctx, bmp, W, H, opts);
      return toJpeg(k.c);
    },

    // The poster image of a Vimeo or YouTube video, as a Blob.
    videoPoster: async function (url) {
      var m = url.match(/youtu(?:\.be\/|be\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([\w-]{11})/i);
      if (m) {
        var r = await fetch('https://i.ytimg.com/vi/' + m[1] + '/maxresdefault.jpg');
        if (!r.ok) r = await fetch('https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg');
        if (!r.ok) throw new Error('Couldn\'t get a picture from the YouTube video. Choose a cover image instead.');
        return r.blob();
      }
      var o = await fetch('https://vimeo.com/api/oembed.json?width=1280&url=' + encodeURIComponent(url));
      if (!o.ok) throw new Error('Couldn\'t get a picture from the Vimeo video (is it private?). Choose a cover image instead.');
      var p = await fetch((await o.json()).thumbnail_url);
      if (!p.ok) throw new Error('Couldn\'t get a picture from the Vimeo video. Choose a cover image instead.');
      return p.blob();
    }
  };
})();

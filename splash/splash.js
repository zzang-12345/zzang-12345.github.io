/* Splash intro: replaces the WordPress "Very Simple Splash Page" plugin.
   Shown once per browser session, on whichever page a visitor arrives at.
   To turn it off, delete the <script src="/splash/splash.js"> line from the pages
   (or empty this file). */
(function () {
  var KEY = 'zzSplashSeen';
  try { if (sessionStorage.getItem(KEY)) return; } catch (e) { return; }
  var root = document.documentElement;
  root.classList.add('zz-splash-on');

  var css =
    'html.zz-splash-on,html.zz-splash-on body{overflow:hidden}' +
    'html.zz-splash-on body{visibility:hidden}' +
    '#zz-splash{visibility:visible;position:fixed;inset:0;z-index:2147483647;display:flex;' +
    'align-items:center;justify-content:center;background:#000 url(/splash/BlackBG.jpg) center/cover no-repeat;' +
    'transition:opacity .4s ease}' +
    '#zz-splash video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
    '#zz-splash a{position:relative;color:#fff;background:#0a0a0a;font:bold 14px/1 Lato,Arial,sans-serif;' +
    'padding:20px;border-radius:5px;text-decoration:none;display:inline-block}' +
    '#zz-splash a:hover,#zz-splash a:focus-visible{background:#222;outline:2px solid #fff;outline-offset:2px}';
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  function show() {
    var box = document.createElement('div');
    box.id = 'zz-splash';
    box.innerHTML =
      '<video autoplay muted loop playsinline preload="auto" src="/splash/splash.mp4"></video>' +
      '<a href="#" role="button">Zebulon Zang</a>';
    document.body.appendChild(box);
    var btn = box.querySelector('a');
    btn.focus();
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      try { sessionStorage.setItem(KEY, '1'); } catch (err) {}
      box.style.opacity = '0';
      root.classList.remove('zz-splash-on');
      setTimeout(function () { box.remove(); }, 400);
    });
  }
  if (document.body) show();
  else document.addEventListener('DOMContentLoaded', show);
})();

/* Talking to GitHub: read files, list files, and save many changes as one commit. */
(function () {
  'use strict';
  var C = ZZ.config;
  var TOKEN_KEY = 'zz-editor-token';

  // For testing against a local mock only. The key is never sent anywhere but GitHub or this computer.
  var API = 'https://api.github.com';
  var apiParam = new URLSearchParams(location.search).get('api');
  if (apiParam && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(apiParam)) API = apiParam;

  var token = localStorage.getItem(TOKEN_KEY) || '';
  var repoPath = '/repos/' + C.owner + '/' + C.repo;

  async function call(path, opts) {
    opts = opts || {};
    var headers = {
      'Authorization': 'Bearer ' + token,
      'Accept': opts.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (opts.body) headers['Content-Type'] = 'application/json';
    var r = await fetch(API + path, {
      method: opts.method || 'GET', headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined, cache: 'no-store'
    });
    if (r.status === 404 && opts.allow404) return null;
    if (!r.ok) {
      var t = await r.text();
      var e = new Error('GitHub said ' + r.status + ' for ' + path + ': ' + t.slice(0, 200));
      e.status = r.status;
      throw e;
    }
    return opts.raw ? r.text() : r.json();
  }

  function enc(p) { return p.split('/').map(encodeURIComponent).join('/'); }

  function blobToBase64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result).split(',')[1]); };
      fr.onerror = function () { rej(fr.error); };
      fr.readAsDataURL(blob);
    });
  }

  ZZ.gh = {
    hasToken: function () { return !!token; },
    setToken: function (t) { token = t; },
    saveToken: function () { localStorage.setItem(TOKEN_KEY, token); },
    clearToken: function () { localStorage.removeItem(TOKEN_KEY); token = ''; },

    checkAccess: async function () {
      var r = await call(repoPath);
      if (!r.permissions || !r.permissions.push) {
        var e = new Error('This key can see the repository but can\'t change it. Give it Contents: Read and write.');
        e.status = 403;
        throw e;
      }
      return r;
    },

    // Text of a file on the live branch, or null if it doesn't exist (when allow404).
    read: function (path, allow404) {
      return call(repoPath + '/contents/' + enc(path) + '?ref=' + C.branch, { raw: true, allow404: allow404 });
    },

    readJSON: async function (path) { return JSON.parse(await this.read(path)); },

    // Every file path in the site.
    listFiles: async function () {
      var t = await call(repoPath + '/git/trees/' + C.branch + '?recursive=1');
      return t.tree.filter(function (e) { return e.type === 'blob'; }).map(function (e) { return e.path; });
    },

    // changes: [{path, text} | {path, blob} | {path, remove: true}]
    commit: async function (changes, message, onStep) {
      var ref = await call(repoPath + '/git/ref/heads/' + C.branch);
      var base = ref.object.sha;
      var baseCommit = await call(repoPath + '/git/commits/' + base);
      var tree = [];
      var uploads = changes.filter(function (c) { return !c.remove; });
      for (var i = 0; i < changes.length; i++) {
        var c = changes[i];
        if (c.remove) { tree.push({ path: c.path, mode: '100644', type: 'blob', sha: null }); continue; }
        var body = c.blob ? { content: await blobToBase64(c.blob), encoding: 'base64' } : { content: c.text, encoding: 'utf-8' };
        var b = await call(repoPath + '/git/blobs', { method: 'POST', body: body });
        tree.push({ path: c.path, mode: '100644', type: 'blob', sha: b.sha });
        onStep('Uploading… ' + tree.filter(function (e) { return e.sha; }).length + ' of ' + uploads.length + ' files');
      }
      onStep('Saving…');
      var nt = await call(repoPath + '/git/trees', { method: 'POST', body: { base_tree: baseCommit.tree.sha, tree: tree } });
      var nc = await call(repoPath + '/git/commits', { method: 'POST', body: { message: message, tree: nt.sha, parents: [base] } });
      await call(repoPath + '/git/refs/heads/' + C.branch, { method: 'PATCH', body: { sha: nc.sha } });
      return nc.sha;
    },

    friendlyError: function (e) {
      if (e.status === 401) return 'GitHub didn\'t accept the access key. It may have expired: click "Disconnect this computer" and connect again.';
      if (e.status === 403) return 'The access key isn\'t allowed to change the website. It needs Contents: Read and write.';
      if (e.status === 409 || e.status === 422) return 'The site changed while you were working (maybe from another computer). Try again.';
      if (e instanceof TypeError) return 'Couldn\'t reach GitHub. Check the internet connection and try again.';
      return e.message;
    }
  };
})();

/* Unsaved work is kept in this browser (images included) until it's published or discarded. */
(function () {
  'use strict';
  var DB = 'zz-editor', STORE = 'drafts', dbp = null;

  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }

  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, mode), req = fn(t.objectStore(STORE));
        t.oncomplete = function () { res(req && req.result); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }

  ZZ.drafts = {
    save: function (key, data) { data.savedAt = Date.now(); return tx('readwrite', function (s) { return s.put(data, key); }).catch(function () {}); },
    load: function (key) { return tx('readonly', function (s) { return s.get(key); }).catch(function () { return null; }); },
    remove: function (key) { return tx('readwrite', function (s) { return s.delete(key); }).catch(function () {}); },
    keys: function () { return tx('readonly', function (s) { return s.getAllKeys(); }).catch(function () { return []; }); }
  };
})();

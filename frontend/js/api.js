/** Thin fetch wrapper for the Apps Script Web App. */
(function (root) {
  'use strict';
  var CM = root.CM, cfg = root.APP_CONFIG || {};

  function mk(code, msg) { var e = new Error(msg); e.code = code; return e; }

  function configured() { return cfg.API_URL && cfg.API_URL.indexOf('PASTE_') !== 0; }

  function request(url, init, timeout) {
    if (!configured()) return Promise.reject(mk('NOT_CONFIGURED', 'Set API_URL in frontend/js/config.js'));
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { ctrl.abort(); }, timeout) : null;
    if (ctrl) init.signal = ctrl.signal;

    return fetch(url, init)
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        var j;
        try { j = JSON.parse(txt); } catch (e) {
          throw mk('BAD_RESPONSE', 'Unexpected server response. Check the Apps Script deployment (Execute as: Me, Access: Anyone).');
        }
        if (!j || j.ok === false) throw mk((j && j.code) || 'ERROR', (j && j.error) || 'Request failed');
        return j;
      })
      .then(
        function (j) { if (t) clearTimeout(t); return j; },
        function (e) {
          if (t) clearTimeout(t);
          if (e && e.name === 'AbortError') throw mk('TIMEOUT', 'Request timed out');
          if (e && !e.code) e.code = 'NETWORK';
          throw e;
        }
      );
  }

  root.CMApi = {
    configured: configured,
    list: function () {
      var url = cfg.API_URL + '?action=list&key=' + encodeURIComponent(CM.getKey()) + '&_=' + Date.now();
      return request(url, { method: 'GET', cache: 'no-store', redirect: 'follow' }, 30000);
    },
    // text/plain => "simple" CORS request, no preflight round-trip
    update: function (items) {
      return request(cfg.API_URL, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'update', key: CM.getKey(), items: items })
      }, 30000);
    }
  };
})(window);

/**
 * Trek Check-in – React UI (no build step; React via CDN, cached by the service worker).
 */
(function () {
  'use strict';

  var React = window.React, ReactDOM = window.ReactDOM, CM = window.CM, API = window.CMApi;
  var cfg = window.APP_CONFIG || {};
  var h = React.createElement;
  var useState = React.useState, useEffect = React.useEffect, useMemo = React.useMemo,
      useRef = React.useRef, useCallback = React.useCallback,
      useDeferredValue = React.useDeferredValue, memo = React.memo;

  var PAGE_SIZES = [25, 50, 100];
  var SC = { Present: 'present', Absent: 'absent', '': 'none' };
  function label(s) { return s || 'Not marked'; }

  /* ---------------- icons ---------------- */
  var ICONS = {
    phone: ['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z'],
    pin: ['M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z', 'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
    eye: ['M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
    check: ['M20 6 9 17l-5-5'],
    x: ['M18 6 6 18', 'M6 6l12 12'],
    search: ['M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16z', 'M21 21l-4.3-4.3'],
    refresh: ['M21 12a9 9 0 1 1-3-6.7L21 8', 'M21 3v5h-5'],
    left: ['M15 18l-6-6 6-6'],
    right: ['M9 18l6-6-6-6'],
    alert: ['M12 9v4', 'M12 17h.01', 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z']
  };
  function Icon(p) {
    var size = p.s || 18;
    return h('svg', {
      className: 'ic', width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
      stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
    }, ICONS[p.n].map(function (d, i) { return h('path', { key: i, d: d }); }));
  }

  /* ---------------- candidate card ---------------- */
  var Card = memo(function Card(p) {
    var c = p.c, s = p.status, k = SC[s];
    return h('article', { className: 'card s-' + k },
      h('div', { className: 'card-top' },
        h('h3', { className: 'name' }, c.name || '(No name)'),
        h('span', { className: 'badge b-' + k }, label(s))),
      h('div', { className: 'meta' },
        c.mobile
          ? h('a', { className: 'meta-item', href: 'tel:' + c.mobile.replace(/[^\d+]/g, '') }, h(Icon, { n: 'phone', s: 15 }), c.mobile)
          : h('span', { className: 'meta-item dim' }, h(Icon, { n: 'phone', s: 15 }), 'No mobile'),
        h('span', { className: 'meta-item' }, h(Icon, { n: 'pin', s: 15 }), c.district || '—')),
      h('div', { className: 'actions' },
        h('button', { className: 'btn btn-view', type: 'button', onClick: function () { p.onView(c.id); } },
          h(Icon, { n: 'eye' }), 'View'),
        h('button', {
          className: 'btn btn-present' + (s === 'Present' ? ' is-current' : ''), type: 'button',
          disabled: s === 'Present', onClick: function () { p.onMark(c, 'Present'); }
        }, h(Icon, { n: 'check' }), 'Present'),
        h('button', {
          className: 'btn btn-absent' + (s === 'Absent' ? ' is-current' : ''), type: 'button',
          disabled: s === 'Absent', onClick: function () { p.onMark(c, 'Absent'); }
        }, h(Icon, { n: 'x' }), 'Absent')));
  });

  /* ---------------- details modal ---------------- */
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, URL_RE = /^https?:\/\/\S+$/i;
  function renderValue(val, isMobile) {
    var s = String(val);
    if (isMobile) return h('a', { href: 'tel:' + s.replace(/[^\d+]/g, '') }, s);
    if (EMAIL.test(s.trim())) return h('a', { href: 'mailto:' + s.trim() }, s);
    if (URL_RE.test(s.trim())) return h('a', { href: s.trim(), target: '_blank', rel: 'noopener noreferrer' }, s);
    return s;
  }

  function Modal(p) {
    var c = p.c, s = p.status, headers = p.headers, meta = p.meta, onClose = p.onClose;
    var closeRef = useRef(null);
    useEffect(function () {
      document.body.classList.add('no-scroll');
      function onKey(e) { if (e.key === 'Escape') onClose(); }
      document.addEventListener('keydown', onKey);
      if (closeRef.current) closeRef.current.focus();
      return function () {
        document.body.classList.remove('no-scroll');
        document.removeEventListener('keydown', onKey);
      };
    }, [onClose]);

    var fields = [];
    headers.forEach(function (hd, i) {
      var val = i === meta.internal ? label(s) : c.v[i];
      if (val === '' || val == null) return;
      fields.push(h('div', { className: 'field', key: i },
        h('dt', null, hd || ('Column ' + (i + 1))),
        h('dd', null, renderValue(val, i === meta.mobile))));
    });

    return h('div', { className: 'overlay', onMouseDown: function (e) { if (e.target === e.currentTarget) onClose(); } },
      h('div', { className: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Candidate details' },
        h('div', { className: 'sheet-head' },
          h('div', { className: 'sheet-title' },
            h('h2', null, c.name || '(No name)'),
            h('span', { className: 'badge b-' + SC[s] }, label(s))),
          h('button', { className: 'icon-btn', type: 'button', onClick: onClose, ref: closeRef, 'aria-label': 'Close' }, h(Icon, { n: 'x', s: 22 }))),
        h('dl', { className: 'sheet-body' }, fields),
        h('div', { className: 'sheet-foot' },
          h('button', {
            className: 'btn btn-present' + (s === 'Present' ? ' is-current' : ''), type: 'button',
            disabled: s === 'Present', onClick: function () { p.onMark(c, 'Present'); }
          }, h(Icon, { n: 'check' }), 'Present'),
          h('button', {
            className: 'btn btn-absent' + (s === 'Absent' ? ' is-current' : ''), type: 'button',
            disabled: s === 'Absent', onClick: function () { p.onMark(c, 'Absent'); }
          }, h(Icon, { n: 'x' }), 'Absent'))));
  }

  /* ---------------- small parts ---------------- */
  function Skeleton() {
    var a = [];
    for (var i = 0; i < 6; i++) a.push(h('div', { className: 'card sk', key: i },
      h('div', { className: 'sk-line w60' }), h('div', { className: 'sk-line w40' }), h('div', { className: 'sk-row' })));
    return h('div', { className: 'list', 'aria-busy': 'true' }, a);
  }

  function KeyDialog(p) {
    var st = useState(''), val = st[0], setVal = st[1];
    return h('div', { className: 'overlay center' },
      h('form', {
        className: 'dialog',
        onSubmit: function (e) { e.preventDefault(); if (val.trim()) p.onSubmit(val.trim()); }
      },
        h('h2', null, 'Access key'),
        h('p', { className: 'dim' }, 'Enter the access key shared by the event admin.'),
        h('input', {
          className: 'input', type: 'password', value: val, autoFocus: true, autoComplete: 'off',
          placeholder: 'Access key', onChange: function (e) { setVal(e.target.value); }
        }),
        h('button', { className: 'btn btn-primary', type: 'submit' }, 'Unlock')));
  }

  function Pagination(p) {
    return h('nav', { className: 'pager', 'aria-label': 'Pagination' },
      h('button', { className: 'btn btn-view', type: 'button', disabled: p.page <= 1, onClick: function () { p.onPage(p.page - 1); } },
        h(Icon, { n: 'left' }), 'Prev'),
      h('span', { className: 'pager-info' }, 'Page ', h('b', null, p.page), ' of ', p.pages),
      h('button', { className: 'btn btn-view', type: 'button', disabled: p.page >= p.pages, onClick: function () { p.onPage(p.page + 1); } },
        'Next', h(Icon, { n: 'right' })));
  }

  function fmtTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  /* ---------------- app ---------------- */
  function App() {
    var init = useState(function () { return CM.loadLocal(); })[0];
    var s1 = useState(init ? init.data : null), data = s1[0], setData = s1[1];
    var s2 = useState(init ? init.statuses : {}), statuses = s2[0], setStatuses = s2[1];
    var s3 = useState(!init), loading = s3[0], setLoading = s3[1];
    var s4 = useState(''), error = s4[0], setError = s4[1];
    var s5 = useState(''), query = s5[0], setQuery = s5[1];
    var s6 = useState('all'), filter = s6[0], setFilter = s6[1];
    var s7 = useState(CM.getPageSize(cfg.DEFAULT_PAGE_SIZE || 25)), pageSize = s7[0], setPageSize = s7[1];
    var s8 = useState(1), page = s8[0], setPage = s8[1];
    var s9 = useState(null), modalId = s9[0], setModalId = s9[1];
    var s10 = useState(false), needKey = s10[0], setNeedKey = s10[1];
    var s11 = useState([]), toasts = s11[0], setToasts = s11[1];
    var s12 = useState({ pending: 0, syncing: false, failing: false }), sync = s12[0], setSync = s12[1];
    var s13 = useState(typeof navigator !== 'undefined' ? navigator.onLine !== false : true), online = s13[0], setOnline = s13[1];
    var s14 = useState(init ? init.ts : 0), lastSync = s14[0], setLastSync = s14[1];
    var s15 = useState(false), refreshing = s15[0], setRefreshing = s15[1];

    var serverRef = useRef(init ? init.server : {});
    var lastMark = useRef({});
    var fetching = useRef(false);
    var queueRef = useRef(null);

    var pushToast = useCallback(function (msg, type) {
      var id = Date.now() + Math.random();
      setToasts(function (t) { return t.concat([{ id: id, msg: msg, type: type || 'err' }]).slice(-3); });
      setTimeout(function () { setToasts(function (t) { return t.filter(function (x) { return x.id !== id; }); }); }, 5000);
    }, []);

    /* ----- load / refresh from backend (never blocks the UI) ----- */
    var refresh = useCallback(function (manual) {
      if (fetching.current) return;
      if (!API.configured()) { setLoading(false); setError('Backend URL not set. Edit frontend/js/config.js'); return; }
      fetching.current = true;
      if (manual) setRefreshing(true);
      var startedAt = Date.now();
      API.list().then(function (payload) {
        var built = CM.buildCandidates(payload);
        var q = queueRef.current;
        setData({ headers: built.headers, meta: built.meta, list: built.list });
        setStatuses(function (prev) {
          var next = {};
          for (var i = 0; i < built.list.length; i++) {
            var id = built.list[i].id;
            var keepLocal = (q && q.has(id)) || (lastMark.current[id] && lastMark.current[id] > startedAt);
            next[id] = keepLocal && prev[id] !== undefined ? prev[id] : built.statuses[id];
          }
          CM.saveCache(payload, next);
          return next;
        });
        serverRef.current = built.statuses;
        setLastSync(payload.ts || Date.now());
        setError(''); setNeedKey(false);
      }).catch(function (e) {
        if (e && e.code === 'UNAUTHORIZED') { setNeedKey(true); setError(''); }
        else setError(e && e.message ? e.message : 'Could not load data');
      }).then(function () {
        fetching.current = false; setLoading(false); setRefreshing(false);
      });
    }, []);

    /* ----- sync queue (created once) ----- */
    if (!queueRef.current) {
      queueRef.current = CM.createQueue({
        send: function (items) { return API.update(items); },
        isOnline: function () { return navigator.onLine !== false; },
        onChange: function (snap) { setSync(snap); },
        onAuth: function () { setNeedKey(true); },
        onReject: function (row, msg) {
          var prev = serverRef.current[row] || '';
          setStatuses(function (p) { var n = Object.assign({}, p); n[row] = prev; return n; });
          pushToast((msg || 'Could not save change') + ' – reverted.');
          refresh(false);
        }
      });
    }

    useEffect(function () {
      refresh(false);
      var q = queueRef.current;
      if (q.size()) q.flush();
      var poll = setInterval(function () {
        if (document.visibilityState === 'visible') refresh(false);
      }, cfg.POLL_MS || 30000);
      function onVis() { if (document.visibilityState === 'visible') { refresh(false); q.flush(); } }
      function onOn() { setOnline(true); q.flush(); refresh(false); }
      function onOff() { setOnline(false); }
      document.addEventListener('visibilitychange', onVis);
      window.addEventListener('online', onOn);
      window.addEventListener('offline', onOff);
      return function () {
        clearInterval(poll);
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('online', onOn);
        window.removeEventListener('offline', onOff);
      };
    }, [refresh]);

    // persist statuses (debounced) so a reload shows the latest local state instantly
    useEffect(function () {
      var t = setTimeout(function () { CM.saveStatuses(statuses); }, 400);
      return function () { clearTimeout(t); };
    }, [statuses]);

    /* ----- actions ----- */
    var mark = useCallback(function (c, st) {
      lastMark.current[c.id] = Date.now();
      setStatuses(function (p) {
        if (p[c.id] === st) return p;
        var n = Object.assign({}, p); n[c.id] = st; return n;
      });
      queueRef.current.add({ row: c.id, key: c.key, status: st });
    }, []);
    var view = useCallback(function (id) { setModalId(id); }, []);
    var closeModal = useCallback(function () { setModalId(null); }, []);

    /* ----- derived data ----- */
    var dq = useDeferredValue(query);
    var tokens = useMemo(function () { return CM.tokenize(dq); }, [dq]);
    var textMatches = useMemo(function () { return data ? CM.search(data.list, tokens) : []; }, [data, tokens]);

    var counts = useMemo(function () {
      var n = { all: textMatches.length, pending: 0, Present: 0, Absent: 0 };
      for (var i = 0; i < textMatches.length; i++) {
        var s = statuses[textMatches[i].id] || '';
        if (s === 'Present') n.Present++; else if (s === 'Absent') n.Absent++; else n.pending++;
      }
      return n;
    }, [textMatches, statuses]);

    var filtered = useMemo(function () {
      if (filter === 'all') return textMatches;
      return textMatches.filter(function (c) {
        var s = statuses[c.id] || '';
        return filter === 'pending' ? s === '' : s === filter;
      });
    }, [textMatches, statuses, filter]);

    var pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    var cur = Math.min(page, pages);
    var visible = useMemo(function () {
      return filtered.slice((cur - 1) * pageSize, cur * pageSize);
    }, [filtered, cur, pageSize]);

    var byId = useMemo(function () {
      var m = {};
      if (data) data.list.forEach(function (c) { m[c.id] = c; });
      return m;
    }, [data]);

    function goPage(n) { setPage(n); window.scrollTo(0, 0); }
    function changeSize(e) {
      var n = parseInt(e.target.value, 10);
      setPageSize(n); CM.setPageSize(n); setPage(1);
    }

    /* ----- sync pill ----- */
    var pill;
    if (!online || sync.failing) {
      pill = { cls: 'warn', text: (online ? 'Retrying' : 'Offline') + (sync.pending ? ' · ' + sync.pending + ' pending' : '') };
    } else if (sync.pending) {
      pill = { cls: 'busy', text: 'Saving ' + sync.pending + '…' };
    } else {
      pill = { cls: 'ok', text: lastSync ? 'Synced ' + fmtTime(lastSync) : 'Synced' };
    }

    var modalC = modalId != null ? byId[modalId] : null;

    var chips = [
      ['all', 'All'], ['pending', 'Not marked'], ['Present', 'Present'], ['Absent', 'Absent']
    ].map(function (c) {
      return h('button', {
        key: c[0], type: 'button', className: 'chip' + (filter === c[0] ? ' on' : ''),
        onClick: function () { setFilter(c[0]); setPage(1); }
      }, c[1], h('span', { className: 'chip-n' }, counts[c[0]]));
    });

    var body;
    if (!data && loading) body = h(Skeleton);
    else if (!data) {
      body = h('div', { className: 'state' },
        h(Icon, { n: 'alert', s: 32 }),
        h('p', null, error || 'No data'),
        h('button', { className: 'btn btn-primary', type: 'button', onClick: function () { setLoading(true); refresh(true); } }, 'Try again'));
    } else if (!filtered.length) {
      body = h('div', { className: 'state' },
        h('p', { className: 'big' }, tokens.length || filter !== 'all' ? 'No matching candidates' : 'No candidates yet'),
        (tokens.length || filter !== 'all') && h('button', {
          className: 'btn btn-view', type: 'button',
          onClick: function () { setQuery(''); setFilter('all'); setPage(1); }
        }, 'Clear search & filters'));
    } else {
      body = h('div', { className: 'list' }, visible.map(function (c) {
        return h(Card, { key: c.id, c: c, status: statuses[c.id] || '', onView: view, onMark: mark });
      }));
    }

    return h('div', { className: 'app' },
      h('header', { className: 'top' },
        h('div', { className: 'top-in' },
          h('div', { className: 'top-row' },
            h('h1', null, h('span', { className: 'logo', 'aria-hidden': true }, '⛰'), 'Trek Check-in'),
            h('div', { className: 'top-right' },
              h('span', { className: 'pill ' + pill.cls, role: 'status', 'aria-live': 'polite' }, h('i', null), pill.text),
              h('button', {
                className: 'icon-btn' + (refreshing ? ' spin' : ''), type: 'button', 'aria-label': 'Refresh',
                onClick: function () { refresh(true); }
              }, h(Icon, { n: 'refresh', s: 20 })))),
          h('div', { className: 'search' },
            h(Icon, { n: 'search', s: 18 }),
            h('input', {
              className: 'search-in', type: 'search', inputMode: 'search', enterKeyHint: 'search', autoComplete: 'off',
              placeholder: 'Search name, mobile, email, district…', value: query, 'aria-label': 'Search candidates',
              onChange: function (e) { setQuery(e.target.value); setPage(1); }
            }),
            query && h('button', { className: 'icon-btn sm', type: 'button', 'aria-label': 'Clear search', onClick: function () { setQuery(''); setPage(1); } }, h(Icon, { n: 'x', s: 16 }))),
          h('div', { className: 'chips' }, chips))),

      h('main', { className: 'main' },
        error && data && h('div', { className: 'banner' }, h(Icon, { n: 'alert', s: 16 }), error),
        data && h('div', { className: 'summary' },
          h('span', null, h('b', null, filtered.length), ' candidate' + (filtered.length === 1 ? '' : 's')),
          h('label', { className: 'size' }, 'Show',
            h('select', { value: pageSize, onChange: changeSize },
              PAGE_SIZES.map(function (n) { return h('option', { key: n, value: n }, n); })))),
        body),

      data && filtered.length > 0 && pages > 1 && h(Pagination, { page: cur, pages: pages, onPage: goPage }),

      modalC && h(Modal, {
        c: modalC, status: statuses[modalC.id] || '', headers: data.headers, meta: data.meta,
        onClose: closeModal, onMark: mark
      }),

      needKey && h(KeyDialog, {
        onSubmit: function (k) { CM.setKey(k); setNeedKey(false); queueRef.current.resume(); refresh(true); }
      }),

      h('div', { className: 'toasts', 'aria-live': 'assertive' }, toasts.map(function (t) {
        return h('div', { className: 'toast ' + t.type, key: t.id }, t.msg);
      })));
  }

  ReactDOM.createRoot(document.getElementById('root')).render(h(App));
})();

/* MVISTA 매체 검색 — 첫 화면 = 검색. 검색은 전부 클라이언트에서 처리한다. */
(function () {
  'use strict';
  var CFG = window.MVISTA_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  var S = window.MVSearch;

  var state = { token: null, tokenAt: 0, data: null, user: null, index: null, cat: '전체', sido: '전체', gu: '전체', group: true, favOnly: false,
                view: 'cards', selMode: false, sel: {}, shown: 0, list: [], perf: {}, lastSync: null };
  var PAGE = 36;

  /* ---------- 저장소 (실패해도 앱은 동작) ---------- */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 용량/차단 */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  /* ---------- 유틸 ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return Number(n).toLocaleString('ko-KR') + '원'; }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2600); }
  function hhmm(d) { return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }

  /* ---------- API ---------- */
  function api(action, extra) {
    var body = { idToken: state.token, action: action };
    if (extra) Object.keys(extra).forEach(function (k) { body[k] = extra[k]; });
    return fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body) }).then(function (r) { return r.json(); });
  }

  /* 제안서 작성 화면(builder.js)에서 쓰는 것. CFG.BUILDER 가 켜진 설정에서만 버튼이 보인다. */
  window.MVAPP = { api: api, state: state, esc: esc, toast: toast, enabled: !!CFG.BUILDER,
    reload: function () { return load(); }, openSend: function (m, f) { openSend(m, f); } };

  /* ---------- 데이터 적용 ---------- */
  function setData(res, fromCache) {
    state.data = res; state.user = res.user;
    state.index = S.buildIndex(res.media);
    var counts = {};
    res.media.forEach(function (m) { counts[m.cat] = (counts[m.cat] || 0) + 1; });
    state.cats = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    if (state.cats.indexOf(state.cat) < 0) state.cat = '전체';
    // 지역 칩 = 서울은 상권(강남·홍대·광화문·도산대로·삼성…)을 바로 최상위로, 그 외는 시/도. 미분류는 칩에서 제외.
    var sc = {}, seoulKeys = {};
    res.media.forEach(function (m) {
      var k = regionKeyOf(m) || '미분류'; sc[k] = (sc[k] || 0) + 1; if (m.sido === '서울') seoulKeys[k] = true;
    });
    state.sidoCounts = sc; state.seoulKeys = seoulKeys;
    var byCount = function (a, b) { return sc[b] - sc[a]; };
    var seoulTail = ['서울 전역', '서울 기타'], tail = ['수도권', '전국', '해외'];
    var seoulList = Object.keys(seoulKeys).filter(function (k) { return seoulTail.indexOf(k) < 0; }).sort(byCount)
      .concat(seoulTail.filter(function (k) { return sc[k]; }));
    var others = Object.keys(sc).filter(function (k) { return !seoulKeys[k] && tail.indexOf(k) < 0 && k !== '미분류'; }).sort(byCount);
    state.sidos = seoulList.concat(others, tail.filter(function (k) { return sc[k]; }));
    if (state.sido !== '전체' && !sc[state.sido]) { state.sido = '전체'; state.gu = '전체'; }
    renderCats(); renderRegions();
    $('propBtn').hidden = !(CFG.BUILDER && res.user.canEdit);
    $('gate').hidden = true; $('app').hidden = false;
    $('who').hidden = false; $('who').textContent = res.user.name; $('logout').hidden = false;
    render(true);
    if (!fromCache) { state.lastSync = new Date(); $('sync').textContent = '동기화 ' + hhmm(state.lastSync); }
    else $('sync').textContent = '저장된 데이터';
    setStale(fromCache);
    perf();
  }

  /** 저장된(예전) 데이터를 보는 동안에는 상단의 로그아웃 자리에 로그인 버튼을 보여 준다. */
  function setStale(on) { $('gbtn2').hidden = !on; $('logout').hidden = on; $('sync').classList.toggle('old', on); }

  function showGate(msg) {
    $('gbtn2').hidden = true; $('sync').textContent = '';
    $('app').hidden = true; $('gate').hidden = false; $('who').hidden = true; $('logout').hidden = true;
    $('gate-msg').textContent = msg || '등록된 Google 계정으로 로그인하세요.';
  }

  function load() {
    var t0 = performance.now();
    return api('bootstrap').then(function (res) {
      if (!res.ok) {
        if (res.error === 'NOT_REGISTERED') { store.del('mv_ds'); showGate('등록되지 않은 계정입니다. 관리자에게 문의하세요.'); }
        else if (res.error === 'AUTH_FAILED') { showGate('로그인이 만료되었습니다. 다시 로그인하세요.'); }
        else toast('서버 오류가 발생했습니다.');
        return;
      }
      state.perf.boot = Math.round(performance.now() - t0);
      state.perf.bytes = JSON.stringify(res).length;
      setData(res, false);
      store.set('mv_ds', res);
    }).catch(function () { toast('네트워크 오류 — 저장된 데이터로 계속합니다.'); });
  }

  function poll() {
    if (document.hidden || !state.data) return;
    if (!state.token || Date.now() - state.tokenAt > 50 * 60 * 1000) {            // 토큰 만료 임박 → 조용히 재발급
      setStale(true);
      if (window.google && google.accounts) google.accounts.id.prompt();
      return;
    }
    api('version').then(function (r) {
      if (r.ok && r.version !== state.data.version) { load().then(function () { toast('다른 사용자의 수정 내용을 반영했습니다.'); }); }
      else if (r.ok) { state.lastSync = new Date(); $('sync').textContent = '동기화 ' + hhmm(state.lastSync); }
    }).catch(function () {});
  }

  /* ---------- 로그인 ---------- */
  function onCred(resp) { state.token = resp.credential; state.tokenAt = Date.now(); load(); }

  function initGoogle() {
    if (!CFG.CLIENT_ID || !CFG.API_URL) { $('cfg-warn').hidden = false; return; }
    if (!(window.google && google.accounts && google.accounts.id)) return;
    google.accounts.id.initialize({ client_id: CFG.CLIENT_ID, callback: onCred, auto_select: true, cancel_on_tap_outside: false });
    google.accounts.id.renderButton($('gbtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'ko' });
    google.accounts.id.renderButton($('gbtn2'), { theme: 'outline', size: 'medium', text: 'signin', locale: 'ko' });
    google.accounts.id.prompt();
  }
  window.__gsiReady = initGoogle;

  /* ---------- 즐겨찾기 / 최근 검색 ---------- */
  function favs() { return store.get('mv_fav', []); }
  function isFav(id) { return favs().indexOf(id) >= 0; }
  function toggleFav(id) {
    var f = favs(), i = f.indexOf(id);
    if (i >= 0) f.splice(i, 1); else f.unshift(id);
    store.set('mv_fav', f);
  }
  function pushRecent(q) {
    q = q.trim(); if (q.length < 2) return;
    var r = store.get('mv_recent', []).filter(function (x) { return x !== q; });
    r.unshift(q); store.set('mv_recent', r.slice(0, 8));
    renderRecent();
  }

  /* ---------- 렌더링 ---------- */
  function renderRecent() {
    var r = store.get('mv_recent', []);
    $('recent').innerHTML = r.map(function (x) { return '<button class="chip" data-q="' + esc(x) + '">' + esc(x) + '</button>'; }).join('');
  }
  function renderCats() {
    var all = ['전체'].concat(state.cats);
    $('cats').innerHTML = all.map(function (c) {
      return '<button class="chip" data-cat="' + esc(c) + '" aria-pressed="' + (state.cat === c) + '">' + esc(c) + '</button>';
    }).join('');
  }

  function renderRegions() {
    var chip = function (attr, val, label, n, on) {
      return '<button class="chip" data-' + attr + '="' + esc(val) + '" aria-pressed="' + on + '">' + esc(label) + (n != null ? '<small>' + n + '</small>' : '') + '</button>';
    };
    var h = chip('sido', '전체', '전체 지역', null, state.sido === '전체');
    state.sidos.forEach(function (s) { h += chip('sido', s, s, state.sidoCounts[s], state.sido === s); });
    $('regions').innerHTML = h;

    // 서울 상권이 아닌 시/도를 고르면 그 아래 시/군/구 (해외는 국가)
    var g = '';
    if (state.sido !== '전체' && state.sido !== '미분류' && !state.seoulKeys[state.sido]) {
      var gc = {};
      state.data.media.forEach(function (m) { var s = subOf(m); if (regionKeyOf(m) === state.sido && s) gc[s] = (gc[s] || 0) + 1; });
      var names = Object.keys(gc).sort(function (a, b) { return gc[b] - gc[a]; });
      if (names.length) {
        g = chip('gu', '전체', state.sido === '해외' ? '전체 국가' : '전체 구/시', null, state.gu === '전체');
        names.forEach(function (n) { g += chip('gu', n, n, gc[n], state.gu === n); });
      }
    }
    $('gus').innerHTML = g;
  }

  /** 지역 칩의 키: 서울은 상권(강남·홍대·광화문·도산대로·삼성…), 그 외는 시/도(수도권·전국·해외 포함) */
  function regionKeyOf(m) { return m.sido === '서울' ? (m.area || '서울 기타') : (m.sido || ''); }

  /** 시/도 아래 단계: 시/군/구 (해외는 국가) */
  function subOf(m) { return m.sigungu || ''; }

  /** 결과를 묶는 기준. 지역 전체 보기 → 칩 단위로, 서울 외 시/도 선택 → 시/군/구별, 그 외에는 묶지 않음 */
  function groupOf(m) {
    if (state.sido === '전체') return regionKeyOf(m) || '기타';
    if (state.gu === '전체' && !state.seoulKeys[state.sido]) return subOf(m) || '기타';
    return null;
  }

  function primaryFile(m) {
    var f = (m.files || []).filter(function (x) { return x.type === '대표제안서'; });
    return f[0] || (m.files || [])[0] || null;
  }

  /** PPT 대표 파일의 Google 슬라이드 편집 주소. 열면 같은 Drive 파일에 저장된다. PPT 가 아니면 '' */
  function pptEditUrl(f) {
    if (!f || !/\.pptx?$/i.test(String(f.name || '').trim())) return '';
    var id = String(f.open || '').match(/\/d\/([\w-]+)/);
    if (!id) return '';
    var email = state.user && state.user.email;
    return 'https://docs.google.com/presentation/d/' + id[1] + '/edit' + (email ? '?authuser=' + encodeURIComponent(email) : '');
  }

  function openPptEdit(m, f) {
    var url = pptEditUrl(f);
    if (!url || !state.user || !state.user.canEdit) { toast('수정할 수 없는 파일입니다.'); return; }
    openSheet(
      '<h2>제안서(PPT) 수정</h2><p class="sub2">' + esc(f.name) + '</p>' +
      '<p class="note">Google 슬라이드에서 열립니다. <b>저장 버튼 없이, 고치는 즉시 원본에 저장</b>됩니다.</p>' +
      '<p class="note">카드의 가격은 자동으로 바뀌지 않습니다. 카드의 <b>수정</b> 버튼에서도 고쳐 주세요.</p>' +
      '<a class="btn big primary linkbtn" href="' + esc(url) + '" target="_blank" rel="noopener">PPT 열기</a>' +
      '<button class="btn" data-close="1">닫기</button>');
    $('sheetBox').onclick = null;
  }

  function cardHtml(m) {
    var f = primaryFile(m), canCost = state.user && state.user.canSeeCost;
    var prices = '';
    var raw = String(m.priceRaw || '').trim();
    if (raw) prices += '<div class="pr main rawmain"><span>광고 판매가</span><b class="rawtxt">' + esc(raw) + '</b></div>';
    else if (m.price != null) prices += '<div class="pr main"><span>광고 판매가</span><b>' + won(m.price) + '</b></div>';
    else prices += '<div class="pr main"><span>광고 판매가</span><b class="na">미등록</b></div>';
    var mk = String(m.makeRaw || '').trim();
    if (mk) prices += '<div class="pr rawmain"><span>제작비</span><span class="rawtxt2">' + esc(mk) + '</span></div>';
    if (canCost) {
      prices += '<div class="pr cost"><span>매체 입금가</span>' + (m.cost != null ? '<b>' + won(m.cost) + '</b>' : '<b class="na">미등록</b>') + '</div>';
      prices += '<div class="pr cost"><span>수수료</span>' + (m.fee != null ? '<b>' + won(m.fee) + ' (' + m.feeRate + '%)</b>' : '<b class="na">—</b>') + '</div>';
    }
    var memo = String(m.note || '').trim();
    prices += '<div class="pr memo"><span>비고</span>' + (memo ? '<span class="memotxt">' + esc(memo) + '</span>' : '<b class="na">—</b>') + '</div>';
    var partner = '';
    if (canCost && m.partner && (m.partner.name || m.partner.phone)) {
      var tel = String(m.partner.phone || '').match(/[0-9][0-9-]{6,}/);
      partner = '<div class="partner"><span>매체사</span><span class="ptxt">' + esc(m.partner.name || '') +
        (m.partner.rep ? ' · 대표 ' + esc(m.partner.rep) : '') +
        (m.partner.phone ? ' · ' + (tel ? '<a href="tel:' + esc(tel[0].replace(/-/g, '')) + '">' + esc(m.partner.phone) + '</a>' : esc(m.partner.phone)) : '') + '</span></div>';
    }
    var tags = '';
    if ((m.flags || '').indexOf('매체명추정') >= 0) tags += '<span class="tag">이름 추정</span>';
    var extra = (m.files || []).length > 1 ? ' · 파일 ' + m.files.length + '개' : '';
    var fav = isFav(m.id);
    var pick = '';
    if (state.selMode) pick = '<label class="pick' + (f ? '' : ' off') + '"><input type="checkbox" data-act="pick"' + (state.sel[m.id] ? ' checked' : '') + (f ? '' : ' disabled') + ' aria-label="선택"><span>' + (f ? '선택' : '제안서 없음') + '</span></label>';
    return '<article class="card' + (state.sel[m.id] ? ' picked' : '') + '" data-id="' + esc(m.id) + '">' + pick +
      '<div class="thumb"><span>' + esc(m.cat) + '</span></div>' +
      '<div class="body">' +
        '<div class="row1"><h3 class="name">' + esc(m.name) + '</h3>' +
          '<button class="fav" data-act="fav" aria-pressed="' + fav + '" aria-label="즐겨찾기">' + (fav ? '★' : '☆') + '</button></div>' +
        '<div class="meta">' + esc(m.cat) + (m.region ? ' · ' + esc(m.region) + (m.regionStatus === '추정' ? '(추정)' : '') : '') + (m.sido === '서울' && m.area ? ' · ' + esc(m.area) : '') + (m.addr ? ' · ' + esc(m.addr.length > 60 ? m.addr.slice(0, 60) + '…' : m.addr) : '') + '</div>' +
        '<div class="prices">' + prices + '</div>' + partner +
        '<div class="sub"><span>가격 수정일 ' + (m.priceDate || '—') + '</span>' + tags + '<span>' + esc(f ? (f.ver + ' ' + f.mod + extra) : '제안서 없음') + '</span></div>' +
        '<div class="actions">' +
          '<button class="btn primary" data-act="preview"' + (f ? '' : ' disabled') + '>미리보기</button>' +
          '<button class="btn" data-act="download"' + (f ? '' : ' disabled') + '>다운로드</button>' +
          '<button class="btn" data-act="send"' + (f ? '' : ' disabled') + '>보내기</button>' +
          '<button class="btn" data-act="edit">수정</button>' +
          (state.user && state.user.canEdit && pptEditUrl(f) ? '<button class="btn wide" data-act="ppt">📝 제안서(PPT) 열어서 수정</button>' : '') +
        '</div>' +
      '</div></article>';
  }

  function render(reset) {
    var t0 = performance.now();
    var q = $('q').value;
    var favSet = favs();
    var list = S.search(q, state.data.media, state.index, { filter: function (m) {
      if (state.cat !== '전체' && m.cat !== state.cat) return false;
      if (state.sido !== '전체' && (regionKeyOf(m) || '미분류') !== state.sido) return false;
      if (state.gu !== '전체' && subOf(m) !== state.gu) return false;
      if (state.favOnly && favSet.indexOf(m.id) < 0) return false;
      return true;
    } });
    // 지역별 묶기: 묶음 순서는 건수 순(시/도는 목록 순서), 묶음 안에서는 검색 관련도 순서를 유지
    var counts = null, keyOf = null;
    if (state.group) {
      keyOf = function (i) { return groupOf(state.data.media[i]); };
      counts = {};
      list.forEach(function (i) { var k = keyOf(i); if (k != null) counts[k] = (counts[k] || 0) + 1; });
      var keys = Object.keys(counts);
      if (keys.length > 0) {
        var order = state.sido === '전체' ? state.sidos.concat(['기타'])
          : keys.sort(function (a, b) { return a === '기타' ? 1 : b === '기타' ? -1 : counts[b] - counts[a]; });
        var rank = {}; order.forEach(function (k, n) { rank[k] = n; });
        list = list.map(function (i, n) { var k = keyOf(i); return { i: i, n: n, r: rank[k] == null ? 999 : rank[k] }; })
          .sort(function (a, b) { return a.r - b.r || a.n - b.n; }).map(function (x) { return x.i; });
        order = order.filter(function (k) { return counts[k]; });
        $('breakdown').hidden = order.length < 2;
        $('breakdown').innerHTML = order.slice(0, 14).map(function (k) { return '<b>' + esc(k) + '</b> ' + counts[k]; }).join(' · ') + (order.length > 14 ? ' …' : '');
      } else { $('breakdown').hidden = true; counts = null; }
    } else { $('breakdown').hidden = true; }

    state.perf.search = +(performance.now() - t0).toFixed(1);
    state.list = list;
    if (reset) state.shown = Math.min(PAGE, list.length);
    var html = '', lastKey = null;
    list.slice(0, state.shown).forEach(function (i) {
      if (counts) {
        var k = keyOf(i);
        if (k !== lastKey) {
          var tag = (state.seoulKeys[k] && k.indexOf('서울') !== 0) ? '서울 · ' : '';
          html += '<div class="grp"><b>' + esc(k) + '</b><span>' + tag + counts[k] + '건</span></div>'; lastKey = k;
        }
      }
      html += cardHtml(state.data.media[i]);
    });
    $('results').innerHTML = html || '<div class="empty">검색 결과가 없습니다.</div>';
    $('count').textContent = list.length.toLocaleString('ko-KR') + '건';
    $('more').hidden = state.shown >= list.length;
    $('clear').hidden = !q;
    perf();
  }

  function perf() {
    var p = state.perf, n = state.data ? state.data.media.length : 0;
    $('perf').innerHTML = '<span>매체 ' + n.toLocaleString('ko-KR') + '건</span>' +
      (p.boot ? '<span>로딩 ' + p.boot + 'ms (' + Math.round(p.bytes / 1024) + 'KB)</span>' : '') +
      (p.search != null ? '<span>검색 ' + p.search + 'ms</span>' : '');
  }

  /* ---------- 이벤트 ---------- */
  var raf = 0, recentTimer = 0;
  $('q').addEventListener('input', function () {
    cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { render(true); });
    clearTimeout(recentTimer); recentTimer = setTimeout(function () { if (state.list.length) pushRecent($('q').value); }, 1500);
  });
  $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter') { pushRecent($('q').value); $('q').blur(); } });
  $('clear').addEventListener('click', function () { $('q').value = ''; render(true); $('q').focus(); });
  $('recent').addEventListener('click', function (e) { var b = e.target.closest('[data-q]'); if (b) { $('q').value = b.getAttribute('data-q'); render(true); } });
  $('cats').addEventListener('click', function (e) { var b = e.target.closest('[data-cat]'); if (b) { state.cat = b.getAttribute('data-cat'); renderCats(); render(true); } });
  $('regions').addEventListener('click', function (e) {
    var b = e.target.closest('[data-sido]'); if (!b) return;
    state.sido = b.getAttribute('data-sido'); state.gu = '전체'; renderRegions(); render(true);
  });
  $('gus').addEventListener('click', function (e) {
    var b = e.target.closest('[data-gu]'); if (!b) return;
    state.gu = b.getAttribute('data-gu'); renderRegions(); render(true);
  });
  $('groupToggle').addEventListener('click', function () {
    state.group = !state.group; this.setAttribute('aria-pressed', state.group); store.set('mv_group', state.group); render(true);
  });
  $('favOnly').addEventListener('click', function () { state.favOnly = !state.favOnly; this.setAttribute('aria-pressed', state.favOnly); render(true); });
  $('viewToggle').addEventListener('click', function () {
    state.view = state.view === 'cards' ? 'list' : 'cards';
    $('results').className = 'results ' + state.view; this.textContent = state.view === 'cards' ? '▦ 카드' : '☰ 리스트';
    store.set('mv_view', state.view);
  });
  $('more').addEventListener('click', function () { state.shown = Math.min(state.shown + PAGE, state.list.length); render(false); });
  $('logout').addEventListener('click', function () {
    store.del('mv_ds'); state.token = null; state.data = null;
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    showGate('로그아웃되었습니다.');
  });

  $('results').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]'); if (!btn) return;
    var card = btn.closest('.card'), m = state.data.media.filter(function (x) { return x.id === card.getAttribute('data-id'); })[0];
    var f = primaryFile(m), act = btn.getAttribute('data-act');
    if (act === 'fav') { toggleFav(m.id); btn.setAttribute('aria-pressed', isFav(m.id)); btn.textContent = isFav(m.id) ? '★' : '☆'; if (state.favOnly) render(true); return; }
    if (act === 'pick') {
      if (btn.checked) state.sel[m.id] = 1; else delete state.sel[m.id];
      card.classList.toggle('picked', !!btn.checked); updateSelBar(); return;
    }
    if (act === 'edit') { openEdit(m); return; }
    if (!f) return;
    if (act === 'preview') window.open(f.open, '_blank', 'noopener');
    else if (act === 'download') window.open(f.dl, '_blank', 'noopener');
    else if (act === 'send') openSend(m, f);
    else if (act === 'ppt') openPptEdit(m, f);
  });

  /* ---------- 여러 개 선택 → 한번에 보내기 ---------- */
  var MB = 1024 * 1024, ATTACH_BUDGET = 20 * MB;
  function selMedia() { return state.data.media.filter(function (m) { return state.sel[m.id]; }); }
  function sizeTxt(n) { return n >= MB ? (n / MB).toFixed(1) + 'MB' : Math.round(n / 1024) + 'KB'; }
  function updateSelBar() {
    var list = selMedia(), bytes = 0, unk = 0;
    list.forEach(function (m) { var f = primaryFile(m); if (f && f.size != null) bytes += f.size; else unk++; });
    $('selbar').hidden = !state.selMode;
    $('selinfo').innerHTML = '<b>' + list.length + '개</b> 선택' + (list.length ? ' · 파일 합계 약 ' + sizeTxt(bytes) + (bytes > ATTACH_BUDGET ? ' (20MB 초과분은 링크로 안내)' : '') + (unk ? ' · 용량 미상 ' + unk + '개' : '') : '');
    $('selSend').disabled = !list.length; $('selClear').disabled = !list.length;
    $('selToggle').setAttribute('aria-pressed', state.selMode);
  }
  function setSelMode(on) { state.selMode = on; if (!on) state.sel = {}; updateSelBar(); render(false); }
  $('selToggle').addEventListener('click', function () { setSelMode(!state.selMode); });
  $('selExit').addEventListener('click', function () { setSelMode(false); });
  $('selClear').addEventListener('click', function () { state.sel = {}; updateSelBar(); render(false); });
  $('selSend').addEventListener('click', function () { openBulk(); });

  function linkList(list) { return list.map(function (m) { var f = primaryFile(m); return m.name + '\n' + (f ? f.open : ''); }).join('\n\n'); }

  function openBulk() {
    var list = selMedia(); if (!list.length) return;
    var names = list.map(function (m) { return esc(m.name); });
    openSheet(
      '<h2>한번에 보내기</h2><p class="sub2">' + list.length + '개 선택</p>' +
      '<div class="sendopts">' +
        '<button class="btn big" data-bulk="mail">✉️ 이메일 (파일 첨부)</button>' +
        '<button class="btn big" data-bulk="카카오톡">🟨 카카오톡 (링크 목록)</button>' +
        '<button class="btn big" data-bulk="메시지">💬 문자 (링크 목록)</button>' +
        '<button class="btn big" data-bulk="링크공유">🔗 링크 목록 복사/공유</button>' +
      '</div>' +
      '<details class="items"><summary>선택한 매체 보기</summary><ol>' + names.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ol></details>' +
      '<p class="note">파일 첨부는 <b>이메일</b>만 가능합니다. 카카오톡·문자는 링크 목록만 보냅니다(링크는 Drive 접근 권한이 있는 계정에서만 열립니다).</p>' +
      '<button class="btn" data-close="1">닫기</button>');
    $('sheetBox').onclick = function (e) {
      var b = e.target.closest('[data-bulk]'); if (!b) return;
      var k = b.getAttribute('data-bulk');
      if (k === 'mail') openBulkMail(list); else bulkLinks(k, list);
    };
  }

  function bulkLinks(method, list) {
    var text = '[(주)엠비스타] 제안서 ' + list.length + '건\n\n' + linkList(list);
    var mobile = /Android|iPhone|iPad/i.test(navigator.userAgent), ios = /iPhone|iPad/i.test(navigator.userAgent);
    var copy = function (msg) { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast(msg); }, function () { toast('복사하지 못했습니다.'); }); else toast('복사하지 못했습니다.'); };
    if (method === '카카오톡') { if (navigator.share && mobile) navigator.share({ title: '제안서 ' + list.length + '건', text: text }).catch(function () {}); else copy('내용을 복사했습니다. 카카오톡 대화창에 붙여넣기 하세요.'); }
    else if (method === '메시지') { if (mobile) window.location.href = 'sms:' + (ios ? '&' : '?') + 'body=' + encodeURIComponent(text); else copy('PC에서는 문자 앱을 열 수 없어 내용을 복사했습니다.'); }
    else { if (navigator.share) navigator.share({ title: '제안서 ' + list.length + '건', text: text }).catch(function () {}); else copy('링크 목록을 복사했습니다.'); }
    api('logSend', { ids: list.map(function (m) { return m.id; }), method: method }).catch(function () {});
    closeSheet();
  }

  function openBulkMail(list) {
    var bytes = 0, attach = 0, link = 0, over = [];
    list.forEach(function (m) {
      var f = primaryFile(m), sz = f && f.size != null ? f.size : 0;
      if (bytes + sz > ATTACH_BUDGET) { link++; over.push(m.name); } else { bytes += sz; attach++; }
    });
    var rc = store.get('mv_rcpt', []);
    var body = '안녕하세요, (주)엠비스타입니다.\n요청하신 제안서를 보내드립니다.\n\n' + list.map(function (m) { return '- ' + m.name; }).join('\n') + '\n\n감사합니다.';
    openSheet(
      '<h2>이메일로 보내기</h2><p class="sub2">제안서 ' + list.length + '개 · 첨부 약 ' + sizeTxt(bytes) + '</p>' +
      (link ? '<div class="emsg warn">첨부 한도(20MB)를 넘는 <b>' + link + '개</b>는 파일 대신 링크로 안내됩니다.</div>' : '') +
      '<label class="lbl" for="m-to">받는 사람 (여러 명은 쉼표로 구분, 최대 10명)</label>' +
      '<input id="m-to" type="email" multiple inputmode="email" autocomplete="off" autocapitalize="off" placeholder="name@company.com">' +
      '<div id="m-rc" class="cands">' + rc.map(function (x) { return '<button type="button" class="chip" data-rc="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div>' +
      '<label class="lbl" for="m-sub">제목</label>' +
      '<input id="m-sub" value="' + esc('[(주)엠비스타] 제안서 ' + list.length + '건') + '">' +
      '<label class="lbl" for="m-body">본문</label>' +
      '<textarea id="m-body" rows="8">' + esc(body) + '</textarea>' +
      '<label class="chk"><input type="checkbox" id="m-cc" checked> 나에게도 참조로 보내기</label>' +
      '<p class="note">보내는 사람은 회사 계정으로 표시되고, 답장은 내 이메일로 옵니다. 발송하면 취소할 수 없습니다.</p>' +
      '<div id="e-msg" class="emsg" hidden></div>' +
      '<div class="two"><button class="btn" data-close="1">취소</button><button class="btn primary" id="m-send">발송</button></div>');
    var el = function (i) { return document.getElementById(i); }, reqId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    $('sheetBox').onclick = null;
    el('m-rc').addEventListener('click', function (e) {
      var b = e.target.closest('[data-rc]'); if (!b) return; var v = el('m-to').value.trim();
      el('m-to').value = v ? v.replace(/[,\s]+$/, '') + ', ' + b.getAttribute('data-rc') : b.getAttribute('data-rc');
    });
    el('m-send').addEventListener('click', function () {
      var to = el('m-to').value.split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean), msg = el('e-msg');
      var bad = to.filter(function (x) { return !/^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']+$/.test(x); });
      msg.hidden = false; msg.className = 'emsg';
      if (!to.length) { msg.textContent = '받는 사람 이메일을 입력해 주세요.'; return; }
      if (bad.length) { msg.textContent = '이메일 형식을 확인해 주세요: ' + bad[0]; return; }
      if (to.length > 10) { msg.textContent = '받는 사람은 최대 10명입니다.'; return; }
      if (!window.confirm(to.join(', ') + '\n\n위 ' + to.length + '명에게 제안서 ' + list.length + '개를 발송할까요?\n(발송 후에는 취소할 수 없습니다)')) { msg.hidden = true; return; }
      var btn = el('m-send'); btn.disabled = true; btn.textContent = '발송 중… (최대 1분)'; msg.hidden = true;
      api('sendProposals', { ids: list.map(function (m) { return m.id; }), to: to, subject: el('m-sub').value, body: el('m-body').value, ccMe: el('m-cc').checked, requestId: reqId }).then(function (r) {
        if (r.ok) {
          store.set('mv_rcpt', to.concat(rc).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 8));
          closeSheet(); setSelMode(false);
          toast('발송했습니다. (첨부 ' + r.attached + '개' + (r.linked ? ', 링크 ' + r.linked + '개' : '') + (r.skipped && r.skipped.length ? ', 제안서 없는 ' + r.skipped.length + '개 제외' : '') + ')');
          return;
        }
        btn.disabled = false; btn.textContent = '발송'; msg.hidden = false;
        var t = { FORBIDDEN: '발송 권한이 없습니다.', BAD_RECIPIENT: '받는 사람 이메일을 확인해 주세요.', BAD_INPUT: '입력값을 확인해 주세요.', QUOTA: '오늘 메일 발송 한도를 넘었습니다. 내일 다시 시도해 주세요.',
          BUSY: '다른 발송이 진행 중입니다. 잠시 후 다시 시도해 주세요.', NO_FILES: '보낼 수 있는 제안서 파일이 없습니다.', FETCH_FAILED: '일부 파일을 읽지 못해 발송하지 않았습니다: ' + (r.failed || []).join(', '),
          AUTH_FAILED: '로그인이 만료되었습니다. 새로고침 후 다시 로그인하세요.' }[r.error] || '발송하지 못했습니다.';
        msg.textContent = t;
      }).catch(function () { btn.disabled = false; btn.textContent = '발송'; msg.hidden = false; msg.textContent = '네트워크 오류 — 발송 여부를 확인할 수 없습니다. 받는 사람에게 도착했는지 확인한 뒤, 재시도하면 중복 발송은 방지됩니다.'; });
    });
  }

  /* ---------- 하단 시트 (수정 / 보내기) ---------- */
  function openSheet(html) { $('sheetBox').innerHTML = html; $('sheet').hidden = false; document.body.style.overflow = 'hidden'; }
  function closeSheet() { $('sheet').hidden = true; $('sheetBox').innerHTML = ''; document.body.style.overflow = ''; }
  $('sheet').addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });

  /* ---------- 보내기: 이메일 / 메시지 / 링크 공유 ----------
     파일 자체를 보내거나 Drive 공유 설정을 바꾸지 않는다. 기존 Drive 링크만 사용한다. */
  function openSend(m, f) {
    openSheet(
      '<h2>보내기</h2><p class="sub2">' + esc(m.name) + '</p>' +
      '<div class="sendopts">' +
        '<button class="btn big" data-send="이메일">✉️ 이메일 보내기</button>' +
        '<button class="btn big" data-send="카카오톡">🟨 카카오톡 보내기</button>' +
        '<button class="btn big" data-send="메시지">💬 문자 메시지 보내기</button>' +
        '<button class="btn big" data-send="링크공유">🔗 링크 공유</button>' +
      '</div>' +
      '<p class="note">보내는 것은 제안서 <b>링크</b>입니다. 현재는 Drive 접근 권한이 있는 계정에서만 열립니다. 광고주 등 외부에 보내는 방식(공유 설정·내부정보 없는 PDF)은 3단계에서 승인 후 적용합니다.</p>' +
      '<button class="btn" data-close="1">닫기</button>');
    $('sheetBox').onclick = function (e) {
      var b = e.target.closest('[data-send]'); if (!b) return;
      doSend(b.getAttribute('data-send'), m, f);
    };
  }

  function doSend(method, m, f) {
    var url = f.open, subject = '[엠비스타] ' + m.name + ' 제안서';
    var text = m.name + ' 제안서\n' + url;
    var mobile = /Android|iPhone|iPad/i.test(navigator.userAgent), ios = /iPhone|iPad/i.test(navigator.userAgent);
    var copy = function (msg) {
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast(msg); }, function () { toast(url); });
      else toast(url);
    };
    if (method === '이메일') {
      var body = '안녕하세요, (주)엠비스타입니다.\n' + m.name + ' 제안서 링크를 보내드립니다.\n\n' + url;
      window.location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    } else if (method === '카카오톡') {
      // 카카오톡은 공유 창(시스템 공유)에서 선택. 앱 키 없이 대화방·본문을 직접 지정할 수는 없다.
      if (navigator.share && mobile) navigator.share({ title: subject, text: text }).catch(function () {});
      else copy('카카오톡 PC/웹에서는 직접 열 수 없어 내용을 복사했습니다. 카톡 대화창에 붙여넣기 하세요.');
    } else if (method === '메시지') {
      if (mobile) window.location.href = 'sms:' + (ios ? '&' : '?') + 'body=' + encodeURIComponent(text);
      else copy('PC에서는 문자 앱을 열 수 없어 내용을 복사했습니다.');
    } else {
      var data = { title: m.name, text: m.name + ' 제안서', url: url };
      if (navigator.share) navigator.share(data).catch(function () {});
      else copy('링크를 복사했습니다. (권한 있는 계정에서만 열립니다)');
    }
    if (/^M\d{1,8}$/.test(String(m.id || ''))) api('logSend', { id: m.id, method: method, fileId: f.id }).catch(function () {});   // 앱 카드로 등록 전의 완성 파일은 기록 생략
    closeSheet();
  }

  /* ---------- 수정: 가격 ---------- */
  function openEdit(m) {
    if (!state.user || !state.user.canEdit) { toast('수정 권한이 없습니다.'); return; }
    var canCost = state.user.canSeeCost, P = window.MVPrice;
    openSheet(
      '<h2>가격·비고 수정</h2><p class="sub2">' + esc(m.name) + '</p>' +
      '<label class="lbl" for="e-raw">광고 판매가 (원문 — 카드에 그대로 표시)</label>' +
      '<textarea id="e-raw" rows="4" placeholder="예) LED 7,000,000원 (1구좌, 1개월)">' + esc(m.priceRaw || '') + '</textarea>' +
      '<label class="lbl" for="e-price">대표 금액 (숫자 — 정렬·계산용)</label>' +
      '<input id="e-price" inputmode="numeric" autocomplete="off" placeholder="원문에서 자동 인식" value="' + (m.price != null ? m.price : '') + '">' +
      '<div id="e-cands" class="cands"></div>' +
      '<label class="lbl" for="e-make">제작비</label>' +
      '<textarea id="e-make" rows="2">' + esc(m.makeRaw || '') + '</textarea>' +
      (canCost ? '<label class="lbl" for="e-cost">매체 입금가 (숫자 · 입금가 열람 권한자만)</label>' +
        '<input id="e-cost" inputmode="numeric" autocomplete="off" placeholder="비워 두면 미등록" value="' + (m.cost != null ? m.cost : '') + '">' +
        '<div id="e-fee" class="cands"></div>' : '') +
      '<label class="lbl" for="e-note">비고 (특이사항 — 로그인한 직원 모두에게 보임)</label>' +
      '<textarea id="e-note" rows="3" maxlength="1000" placeholder="예) 12월까지 구좌 마감, 의료광고 불가">' + esc(m.note || '') + '</textarea>' +
      '<label class="lbl" for="e-reason">변경 사유 (선택)</label>' +
      '<input id="e-reason" autocomplete="off" placeholder="예) 2027년 단가 인상">' +
      '<div id="e-msg" class="emsg" hidden></div>' +
      '<div class="two"><button class="btn" data-close="1">취소</button><button class="btn primary" id="e-save">저장</button></div>');
    var el = function (i) { return document.getElementById(i); }, touched = false;
    var digits = function (v) { return String(v).replace(/[^\d]/g, ''); };
    var cands = function () {
      var list = P.extract(el('e-raw').value), cur = digits(el('e-price').value);
      el('e-cands').innerHTML = (list.length > 1 ? '<span class="warnline">금액이 여러 개입니다. 대표 금액을 골라 주세요.</span>' : '') +
        list.map(function (v) { return '<button type="button" class="chip" data-v="' + v + '" aria-pressed="' + (String(v) === cur) + '">' + won(v) + '</button>'; }).join('') +
        (cur ? '<span class="hint2">= ' + won(Number(cur)) + '</span>' : '');
    };
    var fee = function () {
      if (!canCost) return;
      var p = digits(el('e-price').value), c = digits(el('e-cost').value);
      el('e-fee').innerHTML = (p !== '' && c !== '') ? '<span class="hint2">수수료 ' + won(Number(p) - Number(c)) + ' (' + (Number(p) ? Math.round((Number(p) - Number(c)) / Number(p) * 1000) / 10 : 0) + '%)</span>' : '<span class="hint2">수수료 — (판매가·입금가가 모두 있어야 계산)</span>';
    };
    el('e-raw').addEventListener('input', function () {
      if (!touched) { var l = P.extract(el('e-raw').value); el('e-price').value = l.length ? l[0] : ''; }
      cands(); fee();
    });
    el('e-price').addEventListener('input', function () { touched = true; cands(); fee(); });
    if (canCost) el('e-cost').addEventListener('input', fee);
    el('e-cands').addEventListener('click', function (e) {
      var b = e.target.closest('[data-v]'); if (!b) return; el('e-price').value = b.getAttribute('data-v'); touched = true; cands(); fee();
    });
    cands(); fee();
    el('e-save').addEventListener('click', function () { saveEdit(m, el, canCost, digits); });
  }

  function saveEdit(m, el, canCost, digits) {
    var btn = el('e-save'), msg = el('e-msg');
    var p = digits(el('e-price').value), payload = {
      id: m.id, baseRev: m.rev || '', priceRaw: el('e-raw').value, price: p === '' ? null : Number(p),
      makeRaw: el('e-make').value, note: el('e-note').value, reason: el('e-reason').value
    };
    if (canCost) { var c = digits(el('e-cost').value); payload.cost = c === '' ? null : Number(c); }
    btn.disabled = true; btn.textContent = '저장 중…'; msg.hidden = true;
    api('updatePrice', payload).then(function (r) {
      if (r.ok) {
        if (r.item) applyItem(r.item);
        if (r.version) state.data.version = r.version;
        store.set('mv_ds', state.data);
        closeSheet(); toast(r.unchanged ? '변경된 내용이 없습니다.' : '저장했습니다.');
        return;
      }
      btn.disabled = false; btn.textContent = '저장';
      var t = { CONFLICT: '다른 사용자가 먼저 수정했습니다. 최신 값으로 갱신했으니 다시 확인해 주세요.', FORBIDDEN: '수정 권한이 없습니다.', BAD_INPUT: '입력값을 확인해 주세요. (금액은 0 이상의 정수)',
        BUSY: '다른 저장이 진행 중입니다. 잠시 후 다시 시도해 주세요.', NOT_FOUND: '매체를 찾을 수 없습니다.', AUTH_FAILED: '로그인이 만료되었습니다. 새로고침 후 다시 로그인하세요.' }[r.error] || '저장하지 못했습니다.';
      if (r.error === 'CONFLICT' && r.item) { applyItem(r.item); closeSheet(); openEdit(r.item); toast(t); return; }
      msg.hidden = false; msg.textContent = t;
    }).catch(function () { btn.disabled = false; btn.textContent = '저장'; msg.hidden = false; msg.textContent = '네트워크 오류 — 저장되지 않았습니다.'; });
  }

  /** 서버가 돌려준 매체 한 건을 메모리·검색 색인·화면 카드에 반영 */
  function applyItem(item) {
    var arr = state.data.media;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === item.id) { arr[i] = item; break; }
    state.index = S.buildIndex(arr);
    var card = document.querySelector('.card[data-id="' + item.id + '"]');
    if (card) card.outerHTML = cardHtml(item);
  }

  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  setInterval(poll, 60 * 1000);

  /* ---------- 시작 ---------- */
  (function boot() {
    state.view = store.get('mv_view', 'cards');
    state.group = store.get('mv_group', true) !== false;
    $('groupToggle').setAttribute('aria-pressed', state.group);
    $('results').className = 'results ' + state.view;
    $('viewToggle').textContent = state.view === 'cards' ? '▦ 카드' : '☰ 리스트';
    renderRecent();
    var cached = store.get('mv_ds', null);
    if (cached && cached.media && cached.user) { setData(cached, true); }   // 저장된 데이터로 즉시 표시 → 로그인되면 갱신
    else showGate();
    if (window.google && google.accounts) initGoogle();
  })();
})();

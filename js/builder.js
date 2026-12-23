/* 매체 제안서 작성: 검색 → 섬네일로 장 선택 → 추가 → 가격 입력 → 작성 요청. 조립은 맥북이 원본 pptx 로 한다. */
(function () {
  'use strict';
  var A = window.MVAPP, S = window.MVSearch, CFG = window.MVISTA_CONFIG || {};
  if (!A || !A.enabled) return;
  var cur = null, picked = {}, basket = [], cache = {}, box = null, timer = null;

  var css = document.createElement('style');
  css.textContent = '#pb{position:fixed;inset:0;z-index:40;background:#f3f5f9;overflow:auto}#pb header{position:sticky;top:0;z-index:2;background:#13294b;color:#fff;padding:calc(10px + env(safe-area-inset-top)) 14px 10px;display:flex;justify-content:space-between;align-items:center}' +
    '#pb .w{max-width:900px;margin:0 auto;padding:12px}#pb section{background:#fff;border-radius:14px;padding:14px;margin-bottom:12px}#pb input{width:100%;border:1px solid #dfe4ee;border-radius:10px;padding:10px;font-size:16px;margin-top:6px}' +
    '#pb .r{padding:10px 4px;border-bottom:1px solid #eee;cursor:pointer}#pb .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;margin:10px 0}' +
    '#pb figure{margin:0;border:3px solid #dfe4ee;border-radius:8px;cursor:pointer;text-align:center;font-size:13px}#pb figure.on{border-color:#f47b20;background:#fff4ea}#pb img{width:100%;display:block}' +
    '#pb a.btn{display:inline-block;text-decoration:none;line-height:40px;margin-right:6px}#pb .it{border:1px solid #dfe4ee;border-radius:10px;padding:10px;margin-top:8px}#pb .btn{padding:0 16px;width:auto}#pb small{color:#6b778c}';
  document.head.appendChild(css);

  function el(tag, text, cls) { var e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; }
  function btn(text, fn, primary) { var b = el('button', text, 'btn' + (primary ? ' primary' : '')); b.type = 'button'; b.onclick = fn; return b; }
  function q(id) { return box.querySelector('#' + id); }
  function comma(v) { return v.replace(/\d[\d,]*/g, function (m) { return m.replace(/,/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ','); }); }

  function open() {
    box = el('div'); box.id = 'pb';
    box.innerHTML = '<header><b>📝 매체 제안서 작성</b></header><div class="w">' +
      '<section><b>① 매체 검색</b><input id="pbq" type="search" placeholder="매체명 · 지역 · 초성"><div id="pbr"></div></section>' +
      '<section><b>② 장 선택</b> <span id="pbn"></span><div id="pbg" class="g"></div><span id="pba"></span><p id="pbh" style="color:#b4540a"></p></section>' +
      '<section><b>③ 가격 포트폴리오</b><div id="pbb"></div></section>' +
      '<section><b>④ 작성 요청</b><input id="pbt" placeholder="광고주 이름" maxlength="60"><input id="pby" inputmode="numeric" maxlength="4"><input id="pbf" placeholder="파일 제목 앞부분 (비우면 광고주 이름)" maxlength="60"><small id="pbfv"></small><p id="pbs"></p></section>' +
      '<section><b>진행 상황</b><div id="pbl"><small>불러오는 중…</small></div></section></div>';
    box.querySelector('header').appendChild(btn('닫기', close));
    document.body.appendChild(box); document.body.style.overflow = 'hidden';
    q('pby').value = String(new Date().getFullYear() + 1);
    q('pbq').oninput = results;
    q('pbf').oninput = q('pbt').oninput = preview; preview();
    q('pba').appendChild(btn('선택한 장 추가', add));
    q('pbs').appendChild(btn('제안서 작성 요청', send, true));
    if (CFG.WORKER_TOKEN && A.state.user.role === 'admin') A.api('workerRegister', { token: CFG.WORKER_TOKEN }).then(function (r) { if (r.ok) A.toast('이 맥북이 연결됐습니다'); });
    draw(); status(); timer = setInterval(status, 20000);
  }
  function close() { clearInterval(timer); box.remove(); box = null; cur = null; document.body.style.overflow = ''; }

  function preview() {
    var f = (q('pbf').value.trim() || q('pbt').value.trim()).replace(/[\\\/:*?"<>|]/g, ' ').trim().replace(/\s+/g, '_');
    q('pbfv').textContent = '저장 파일 이름: ' + (f || '○○○') + '_매체제안서_엠비스타_v2.pptx';
  }

  function results() {
    var text = q('pbq').value.trim(), out = q('pbr'), data = A.state.data.media;
    out.textContent = '';
    if (!text) return;
    S.search(text, data, A.state.index, {}).slice(0, 30).map(function (x) { return typeof x === 'number' ? data[x] : x; })
      .filter(function (m) { return m.files && m.files.some(function (f) { return f.kind === 'PPTX'; }); })
      .forEach(function (m) { var d = el('div', m.name + ' ', 'r'); d.appendChild(el('small', m.cat)); d.onclick = function () { choose(m); }; out.appendChild(d); });
  }

  function choose(m) {
    cur = m; picked = {}; q('pbn').textContent = m.name; q('pbh').textContent = ''; q('pbr').textContent = '';
    var g = q('pbg'); g.textContent = '섬네일을 불러오는 중…';
    var p = cache[m.id] ? Promise.resolve(cache[m.id]) : A.api('propPages', { mediaId: m.id });
    p.then(function (r) {
      if (!box || cur !== m) return;
      if (!r.ok) { g.textContent = r.error === 'NO_THUMBS' ? '이 매체는 섬네일이 아직 없습니다.' : '불러오지 못했습니다 (' + r.error + ')'; return; }
      cache[m.id] = r; g.textContent = '';
      r.images.forEach(function (im) {
        var f = el('figure'), i = el('img'); i.src = im.src; i.alt = im.n + '번째 장'; f.appendChild(i); f.appendChild(el('figcaption', im.n + '번째 장'));
        f.onclick = function () { if (picked[im.n]) delete picked[im.n]; else picked[im.n] = true; f.classList.toggle('on'); };
        g.appendChild(f);
      });
    }).catch(function () { if (box) g.textContent = '연결에 실패했습니다.'; });
  }

  function add() {
    var pages = Object.keys(picked).map(Number).sort(function (a, b) { return a - b; });
    if (!cur || !pages.length) { A.toast('장을 먼저 고르세요'); return; }
    basket.push({ mediaId: cur.id, name: cur.name, pages: pages, orig: '', offer: '', note: '' });
    cur = null; picked = {}; q('pbg').textContent = ''; q('pbn').textContent = '';
    q('pbh').textContent = '✔ 추가했습니다. 다음 매체를 검색하거나 아래에서 가격을 입력하세요.'; q('pbq').value = ''; draw();
  }

  function draw() {
    var b = q('pbb'); b.textContent = '';
    if (!basket.length) b.appendChild(el('p', '추가한 매체가 없습니다.'));
    basket.forEach(function (it, i) {
      var d = el('div', undefined, 'it');
      d.appendChild(el('b', (i + 1) + '. ' + it.name + ' ')); d.appendChild(el('small', it.pages.join(', ') + '번째 장 '));
      d.appendChild(btn('삭제', function () { basket.splice(i, 1); draw(); }));
      [['orig', '원제안가'], ['offer', '제안가'], ['note', '비고']].forEach(function (k) {
        var x = el('input'); x.placeholder = k[1]; x.value = it[k[0]];
        x.oninput = function () { if (k[0] !== 'note') x.value = comma(x.value); it[k[0]] = x.value; };
        d.appendChild(x);
      });
      b.appendChild(d);
    });
  }

  function send() {
    var title = q('pbt').value.trim();
    if (!title || !basket.length) { A.toast('광고주 이름과 매체를 확인하세요'); return; }
    var b = q('pbs').querySelector('button'); b.disabled = true;
    A.api('propRequest', { title: title, fileName: q('pbf').value.trim(), year: q('pby').value, items: basket }).then(function (r) {
      if (!box) return; b.disabled = false;
      if (!r.ok) { A.toast('요청하지 못했습니다 (' + r.error + ')'); return; }
      basket = []; q('pbt').value = ''; q('pbf').value = ''; preview(); draw(); A.toast('요청했습니다. 맥북이 켜져 있으면 곧 만들어집니다.'); status();
    }).catch(function () { b.disabled = false; A.toast('연결에 실패했습니다.'); });
  }

  /* 예전 요청을 작성 화면으로 다시 불러온다. 다시 요청하면 새 파일이 생기고 이전 파일은 그대로 남는다. */
  function reload(x) {
    if (basket.length && !window.confirm('지금 담아 둔 매체를 지우고 불러올까요?')) return;
    var media = A.state.data.media;
    basket = x.items.map(function (it) {
      var m = media.filter(function (y) { return y.id === it.mediaId; })[0];
      return { mediaId: it.mediaId, name: m ? m.name : it.mediaId, pages: it.pages, orig: it.orig || '', offer: it.offer || '', note: it.note || '' };
    });
    q('pbt').value = x.title; q('pby').value = x.year; q('pbf').value = x.fileName || ''; preview(); draw();
    q('pbb').scrollIntoView({ behavior: 'smooth' });
    A.toast('불러왔습니다. 고친 뒤 작성 요청을 누르세요.');
  }

  /* 완성된 파일을 이메일·카카오톡·문자·링크로 보낸다. 앱 카드로 등록돼 있으면 그 카드로, 아직이면 열어보기와 같은 Drive 주소로 바로 보낸다. */
  function findDone(x) {
    var name = String(x.file).normalize('NFC');
    var media = A.state.data.media;
    for (var i = 0; i < media.length; i++) {
      var fs = media[i].files || [];
      for (var k = 0; k < fs.length; k++) if (String(fs[k].name || '').normalize('NFC') === name) return { m: media[i], f: fs[k] };
    }
    return null;
  }
  function sendDone(x) {
    var hit = findDone(x);
    if (hit) { A.openSend(hit.m, hit.f); return; }
    if (!x.url) { A.toast('파일 주소를 찾지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); return; }
    A.openSend({ id: '', name: x.title + ' 매체' }, { id: '', open: x.url });
  }

  function status() {
    A.api('propList').then(function (r) {
      if (!box) return; var l = q('pbl'); l.textContent = '';
      if (!r.ok || !r.list.length) { l.appendChild(el('small', r.ok ? '요청이 없습니다.' : '불러오지 못했습니다.')); return; }
      r.list.forEach(function (x) {
        var d = el('div', undefined, 'it');
        d.appendChild(el('div', x.state + ' · ' + x.title + (x.file ? ' · ' + x.file : '') + (x.error ? ' · ' + x.error : '')));
        if (x.url) { var a = el('a', '열어보기', 'btn primary'); a.href = x.url; a.target = '_blank'; a.rel = 'noopener'; d.appendChild(a); }
        if (x.items && x.items.length && (x.state === '완료' || x.state === '실패')) d.appendChild(btn('수정해서 다시 만들기', function () { reload(x); }));
        if (x.state === '완료' && x.file) d.appendChild(btn('보내기', function () { sendDone(x); }));
        l.appendChild(d);
      });
    }).catch(function () {});
  }

  document.getElementById('propBtn').addEventListener('click', open);
})();

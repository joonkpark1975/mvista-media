/**
 * 클라이언트 검색 엔진 — 서버 호출 없이 메모리에서 즉시 검색한다.
 *  - 한글 NFC/NFD 통일, 영문 대소문자 무시, 공백/언더바/하이픈/괄호 등 구분기호 무시
 *  - 초성 검색 (ㅎㄷ → 홍대), 여러 단어 AND 검색 ("홍대 전광판")
 *  - 필드 가중치로 정렬 (매체명 > 카테고리/주소 > 별칭 > 파일명/기타)
 */
(function (root) {
  var CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  var SEP = /[\s_\-()\[\]{}.,·ㆍ/\\|:;'"“”‘’~*!?&+]+/g;

  function norm(s) {
    return String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(SEP, '');
  }

  function choseong(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xAC00 && c <= 0xD7A3) out += CHO.charAt(Math.floor((c - 0xAC00) / 588));
      else out += s.charAt(i);
    }
    return out;
  }

  var SEPCH = '\u0001'; // 필드 경계 (질의에는 나올 수 없는 문자)

  /** items 의 검색용 인덱스를 만든다. 각 item 에 대응하는 인덱스 배열 반환. */
  function buildIndex(items) {
    return items.map(function (m) {
      var fileNames = (m.files || []).map(function (f) { return f.name; }).join(' ') + ' ' + (m.origFile || '');
      var f = {
        name: norm(m.name),
        cat: norm(m.cat),
        addr: norm((m.addr || '') + ' ' + (m.region || '') + ' ' + (m.area || '')),
        alias: norm(m.alias),
        file: norm(fileNames),
        misc: norm((m.note || '') + ' ' + (m.spec || '') + ' ' + (m.partnerName || ''))
      };
      var hay = [f.name, f.cat, f.addr, f.alias, f.file, f.misc].join(SEPCH);
      return { f: f, hay: hay, cho: choseong(hay), cname: choseong(f.name), caddr: choseong(f.addr) };
    });
  }

  function scoreToken(tok, ix) {
    var isCho = /^[ㄱ-ㅎ]+$/.test(tok);
    if (isCho) {
      if (ix.cho.indexOf(tok) < 0) return 0;
      var s = 1;
      if (ix.cname.indexOf(tok) >= 0) s += 6;
      if (ix.cname.indexOf(tok) === 0) s += 3;
      if (ix.caddr.indexOf(tok) >= 0) s += 2;
      return s;
    }
    var nt = norm(tok);
    if (!nt) return 1;
    if (ix.hay.indexOf(nt) < 0) return 0;
    var f = ix.f, sc = 1;
    if (f.name.indexOf(nt) >= 0) sc += 10;
    if (f.name.indexOf(nt) === 0) sc += 5;
    if (f.cat.indexOf(nt) >= 0) sc += 4;
    if (f.addr.indexOf(nt) >= 0) sc += 4;
    if (f.alias.indexOf(nt) >= 0) sc += 3;
    return sc;
  }

  /**
   * 검색. 반환: items 의 인덱스 배열 (점수순, 동점은 원래 순서).
   * opts.filter(item) 가 있으면 먼저 적용 (카테고리/즐겨찾기 등).
   */
  function search(query, items, index, opts) {
    opts = opts || {};
    var q = String(query == null ? '' : query).normalize('NFC').trim();
    var tokens = q ? q.split(/\s+/) : [];
    var res = [];
    for (var i = 0; i < items.length; i++) {
      if (opts.filter && !opts.filter(items[i])) continue;
      var total = 0, ok = true;
      for (var t = 0; t < tokens.length; t++) {
        var s = scoreToken(tokens[t], index[i]);
        if (!s) { ok = false; break; }
        total += s;
      }
      if (ok) res.push({ i: i, s: total });
    }
    if (tokens.length) res.sort(function (a, b) { return b.s - a.s || a.i - b.i; });
    return res.map(function (r) { return r.i; });
  }

  var api = { norm: norm, choseong: choseong, buildIndex: buildIndex, search: search };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MVSearch = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* 가격 원문 → 금액 후보 추출. backend/src/price.gs 의 extractAmounts_ 와 동일 로직 (tools/test_price.js 로 비교). */
(function (root) {
  'use strict';
  function extract(raw) {
    var s = String(raw == null ? '' : raw).normalize('NFC');
    var re = /(\d+(?:\.\d+)?)\s*억(?:\s*(\d[\d,]*)\s*만)?\s*원?|(\d+)\s*(백|천)\s*만\s*원?|(\d[\d,]*(?:\.\d+)?)\s*만\s*원?|(\d{1,3}(?:,\d{3})+|\d{4,})\s*(원)?/g;
    var out = [], m;
    while ((m = re.exec(s)) !== null) {
      var v = null, after = s.slice(re.lastIndex);
      var cleanNum = function (x) { return Number(String(x).replace(/,/g, '')); };
      if (m[1] !== undefined) v = Math.round(cleanNum(m[1]) * 100000000 + (m[2] ? cleanNum(m[2]) * 10000 : 0));
      else if (m[3] !== undefined) v = cleanNum(m[3]) * (m[4] === '천' ? 1000 : 100) * 10000;
      else if (m[5] !== undefined) v = Math.round(cleanNum(m[5]) * 10000);
      else {
        v = cleanNum(m[6]);
        if (!m[7]) {
          if (/^\s*(년|일|호|면|개|기|회|구좌|초|%|명|대|곳|시간|분)/.test(after)) continue;
          if (/^[.\-\/]\d/.test(after)) continue;
        }
      }
      if (v != null && isFinite(v) && v >= 1000 && out.indexOf(v) < 0) out.push(v);
    }
    return out;
  }
  root.MVPrice = { extract: extract };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MVPrice;
})(typeof window !== 'undefined' ? window : this);

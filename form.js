(function () {
  'use strict';
  var CFG = window.FORM_CONFIG || {}, LAST = 4;
  function $(id) { return document.getElementById(id); }
  var form = $('form'), nextBtn = $('next'), backBtn = $('back'), sendError = $('sendError');
  var current = 1, sending = false, started = false, seen = {};
  var requestId = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  var STEPS = {
    1: { title: 'ご希望・現在の状況', pill: '約1分で完了', next: '次へ進む ›' },
    2: { title: 'ご本人について', pill: 'あと2ステップ', next: '次へ進む ›' },
    3: { title: 'ご連絡先・ご希望時間帯', pill: '次で最後です', next: '入力内容を確認する ›' },
    4: { title: 'ご確認と同意', pill: '最終ステップ', next: '無料で相談・求人案内を依頼する' }
  };

  // ===== 生年月日の選択肢（15〜80歳） =====
  var now = new Date(), i;
  for (i = now.getFullYear() - 15; i >= now.getFullYear() - 81; i--) $('by').appendChild(new Option(i + '年', String(i)));
  for (i = 1; i <= 12; i++) $('bm').appendChild(new Option(i + '月', String(i)));
  for (i = 1; i <= 31; i++) $('bd').appendChild(new Option(i + '日', String(i)));
  if (!CFG.form) $('testBar').hidden = false;

  // ===== 計測（入力内容は送らない） =====
  function track(name, params, id) {
    if (typeof window.fbq === 'function') window.fbq('trackCustom', name, params || {}, id ? { eventID: id } : undefined);
  }
  form.addEventListener('input', function () { if (!started) { started = true; track('FormStart'); } });

  // ===== 値の取得 =====
  function picked(name) {
    return Array.prototype.map.call(form.querySelectorAll('input[name="' + name + '"]:checked'), function (e) { return e.value; });
  }
  function text(id) { return $(id).value.trim(); }
  function half(v) { return String(v).replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }); }
  function digits(v) { return half(v).replace(/\D/g, ''); }
  function phone() { return digits(half(text('phone')).replace(/^\+81/, '0')); }
  function pad(n) { return ('0' + n).slice(-2); }
  function birth() { return text('by') && text('bm') && text('bd') ? text('by') + '-' + pad(text('bm')) + '-' + pad(text('bd')) : ''; }
  function toKana(v) { return v.normalize('NFKC').replace(/[ぁ-ゖ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); }); }

  // ===== 入力チェック。els は枠を赤くする欄 =====
  function bad(ids, test) { return ids.filter(function (id) { return !test(text(id)); }); }
  var filled = function (v) { return !!v; };
  var RULES = {
    status: function () { return picked('status').length ? null : { msg: '近いものを1つ選んでください' }; },
    name: function () { var b = bad(['sei', 'mei'], filled); return b.length ? { msg: '姓と名を入力してください', els: b } : null; },
    kana: function () {
      var b = bad(['seiKana', 'meiKana'], function (v) { return /^[ァ-ヶー・\s]+$/.test(toKana(v)); });
      return b.length ? { msg: 'セイとメイをカタカナで入力してください', els: b } : null;
    },
    gender: function () { return picked('gender').length ? null : { msg: '1つ選んでください' }; },
    birth: function () {
      var b = bad(['by', 'bm', 'bd'], filled);
      if (b.length) return { msg: '生年月日を選んでください', els: b };
      var y = +text('by'), m = +text('bm'), d = +text('bd'), t = new Date(y, m - 1, d);
      if (t.getMonth() !== m - 1) return { msg: 'この日付はありません。日を選び直してください', els: ['bd'] };
      if (new Date(y + 15, m - 1, d) > now) return { msg: '15歳以上の方がお申し込みいただけます', els: ['by', 'bm', 'bd'] };
      return null;
    },
    phone: function () {
      var p = phone(), m = '';
      if (!p) m = '電話番号を入力してください';
      else if (!/^(0[5-9]0[1-9]\d{7}|0[1-9]\d{8})$/.test(p) || /^0[5-9]0\d{7}$/.test(p)) m = '電話番号を確認してください（10桁または11桁）';
      else if (/(\d)\1{6}$/.test(p)) m = '連絡のとれる電話番号を入力してください';
      return m ? { msg: m, els: ['phone'] } : null;
    },
    email: function () {
      var e = half(text('email'));
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? null : { msg: e ? 'メールアドレスの形を確認してください' : 'メールアドレスを入力してください', els: ['email'] };
    },
    zip: function () { return digits(text('zip')).length === 7 ? null : { msg: '郵便番号を7桁の数字で入力してください', els: ['zip'] }; },
    address: function () {
      var b = bad(['address', 'address2'], filled);
      return b.length ? { msg: b[0] === 'address' ? '住所を入力してください' : '番地・建物名を入力してください', els: b } : null;
    },
    consent: function () { return $('consent').checked ? null : { msg: '同意のうえ、チェックを入れてください', els: ['consent'] }; }
  };
  var STEP_RULES = { 1: ['status'], 2: ['name', 'kana', 'gender', 'birth'], 3: ['phone', 'email', 'zip', 'address'], 4: ['consent'] };

  function paint(key) {
    var box = form.querySelector('[data-rule="' + key + '"]'), r = RULES[key](), first = null;
    $(key + '-err').textContent = r ? r.msg : '';
    box.querySelectorAll('input,select').forEach(function (el) {
      var isBad = r && (!r.els || r.els.indexOf(el.id) !== -1);
      if (isBad) { el.setAttribute('aria-invalid', 'true'); first = first || el; } else el.removeAttribute('aria-invalid');
    });
    return first;
  }
  function stepOk(n) { return STEP_RULES[n].every(function (k) { return !RULES[k](); }); }
  function checkStep(n) {
    if (n === 3 && digits(text('zip')).length === 7) openAddress();
    var first = null;
    STEP_RULES[n].forEach(function (k) { var el = paint(k); first = first || el; });
    if (first) { first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'center' }); }
    return !first;
  }
  // 直したらすぐエラーを消す。入力途中では新しいエラーを出さない
  function recheck(e) {
    var box = e.target.closest('[data-rule]');
    if (box && $(box.dataset.rule + '-err').textContent) paint(box.dataset.rule);
  }
  form.addEventListener('input', recheck);
  form.addEventListener('change', recheck);

  // ひらがなで入れてもカタカナに直す（変換の途中では触らない）
  ['seiKana', 'meiKana'].forEach(function (id) {
    function conv() { var v = toKana($(id).value); if (v !== $(id).value) $(id).value = v; }
    $(id).addEventListener('compositionend', conv);
    $(id).addEventListener('blur', conv);
  });
  // 名前を変換する前の「読み」を拾ってフリガナに入れる。手で直したフリガナは上書きしない
  function autoKana(src, dst) {
    var segs = [], reading = '', composing = false, last = '';
    var KANA = /^[ァ-ヶー・\s]+$/;
    function put(v) {
      if ($(dst).value && $(dst).value !== last) return;
      $(dst).value = last = v;
      if (v && $('kana-err').textContent) paint('kana');
    }
    function joined(k) { return segs.map(function (s) { return s[k]; }).join(''); }
    function sync() {
      var v = $(src).value;
      while (segs.length && v.indexOf(joined('t')) !== 0) segs.pop();
      var rest = v.slice(joined('t').length);
      if (rest) {
        var k = toKana(rest);
        if (KANA.test(k) && !/[ヵヶ]/.test(k)) segs.push({ t: rest, k: k });
        else { put(''); return; } // 読みが分からない部分があるときは、間違えて入れない
      }
      put(joined('k').trim());
    }
    $(src).addEventListener('compositionstart', function () { composing = true; reading = ''; });
    $(src).addEventListener('compositionupdate', function (e) {
      var d = toKana(e.data || '').replace(/[a-z]+$/i, '');
      if (!e.data) reading = '';
      else if (KANA.test(d)) reading = d;
      if (reading) put(joined('k') + reading);
    });
    $(src).addEventListener('compositionend', function (e) {
      var t = e.data || '', r = reading;
      composing = false; reading = '';
      // 入力欄の値が確定してから突き合わせる
      setTimeout(function () {
        if (t && r && $(src).value === joined('t') + t) segs.push({ t: t, k: r });
        sync();
      }, 0);
    });
    $(src).addEventListener('input', function (e) { if (!composing && !e.isComposing) setTimeout(function () { if (!composing) sync(); }, 0); });
  }
  autoKana('sei', 'seiKana');
  autoKana('mei', 'meiKana');
  // 「いつでも可」と時間帯の指定は同時に選べないようにする
  form.querySelectorAll('input[name="contactTime"]').forEach(function (el, idx, all) {
    el.addEventListener('change', function () {
      if (!el.checked) return;
      all.forEach(function (o, k) { if (o !== el && (idx === 0 || k === 0)) o.checked = false; });
    });
  });

  // ===== 郵便番号 → 住所 =====
  var zipSeq = 0, lastZip = '', autoValue = '';
  function openAddress() { $('addr').hidden = false; $('manual').hidden = true; }
  $('manual').addEventListener('click', function () { openAddress(); $('address').focus(); });
  $('zip').addEventListener('input', function (e) { if (!e.isComposing) lookup(); });
  $('zip').addEventListener('compositionend', lookup);
  $('zip').addEventListener('blur', function () { var z = digits(this.value); if (z.length === 7) this.value = z; });
  function fillAddress(v) {
    // 自動入力した値か空欄のときだけ書き換える（手入力は残す）
    if ($('address').value && $('address').value !== autoValue) return false;
    $('address').value = autoValue = v;
    if ($('address-err').textContent) paint('address');
    return true;
  }
  function lookup() {
    var z = digits($('zip').value), msg = $('zipMsg');
    if (z === lastZip) return;
    lastZip = z;
    var seq = ++zipSeq;
    if (z.length !== 7) { msg.textContent = '7桁入力で住所が自動で入ります'; return; }
    msg.textContent = '住所を検索しています…';
    var ac = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ac) ac.abort(); }, 6000);
    fetch('https://zipcloud.ibsnet.co.jp/api/search?zipcode=' + z, ac ? { signal: ac.signal } : {})
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (seq !== zipSeq) return;
        openAddress();
        var list = d.results || [];
        if (!list.length) { fillAddress(''); msg.textContent = '見つかりませんでした。下に入力してください'; return; }
        // 1つの番号に複数の住所がある場合は、共通する部分までを入れる
        var v = '';
        ['address1', 'address2', 'address3'].every(function (k) {
          var same = list.every(function (x) { return x[k] === list[0][k]; });
          if (same) v += list[0][k];
          return same;
        });
        msg.textContent = fillAddress(v) ? '✓ 住所を自動入力しました' : '入力済みの住所を残しています';
      })
      .catch(function () {
        if (seq !== zipSeq) return;
        lastZip = '';
        openAddress(); fillAddress('');
        msg.textContent = '検索できませんでした。下に入力してください';
      })
      .then(function () { clearTimeout(timer); });
  }

  // ===== ステップの切り替え（ブラウザの戻るボタンでも1つ前へ） =====
  function reachable() {
    for (var n = 1; n < LAST; n++) if (!stepOk(n)) return n;
    return LAST;
  }
  function route() {
    if (sending) return;
    var m = /^#step([1-4])$/.exec(location.hash), want = m ? +m[1] : 1, n = Math.min(want, reachable());
    setView(!!m);
    if (!m) return;
    if (n !== want) history.replaceState(null, '', '#step' + n);
    show(n);
  }
  // LP と質問画面の切り替え。URL に #step が付いているときだけ質問画面にする
  var inForm = false, opened = false;
  function setView(isForm) {
    opened = isForm && !inForm;
    if (!isForm && inForm) window.scrollTo(0, 0);
    inForm = isForm;
    $('hero').hidden = $('about').hidden = isForm;
    $('card').hidden = !isForm;
    toggleCta();
  }
  function go(n) { if (location.hash === '#step' + n) show(n); else location.hash = 'step' + n; }
  var focusNext = '';
  function show(n) {
    var moved = opened || n !== current, s = STEPS[n];
    current = n;
    document.querySelectorAll('.step').forEach(function (el) { el.hidden = +el.dataset.step !== n; });
    $('no').textContent = 'STEP ' + n + ' / ' + LAST;
    $('title').textContent = s.title;
    $('pill').textContent = s.pill;
    $('bar').style.width = n / LAST * 100 + '%';
    nextBtn.textContent = s.next;
    backBtn.hidden = n === 1;
    sendError.hidden = true;
    if (n === LAST) renderConfirm();
    if (moved) {
      window.scrollTo(0, 0);
      $('heading').focus({ preventScroll: true });
      var target = focusNext && (form.querySelector('[data-rule="' + focusNext + '"]') || $(focusNext));
      if (target) target.scrollIntoView({ block: 'center' });
    }
    focusNext = '';
    opened = false;
    if (!seen[n]) { seen[n] = true; track('FormStep', { step: n }); }
  }
  window.addEventListener('hashchange', route);
  backBtn.addEventListener('click', function () { if (!sending) go(current - 1); });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending) return;
    if (current < LAST) { if (checkStep(current)) go(current + 1); return; }
    var n = reachable();
    if (n < LAST) { go(n); return; }
    if (checkStep(LAST)) send();
  });
  document.querySelectorAll('.edit').forEach(function (b) {
    b.addEventListener('click', function () { if (!sending) { focusNext = b.dataset.focus; go(+b.dataset.to); } });
  });

  // ===== 確認画面 =====
  function renderConfirm() {
    var v = {
      status: picked('status')[0], job: picked('job').join('、') || '指定なし', wish: picked('wish').join('、') || '指定なし',
      name: text('sei') + ' ' + text('mei') + '（' + toKana(text('seiKana')) + ' ' + toKana(text('meiKana')) + '）',
      birth: picked('gender')[0] + ' ／ ' + birth(),
      phone: phone(), email: half(text('email')),
      address: '〒' + digits(text('zip')) + ' ' + text('address') + ' ' + text('address2'),
      time: picked('contactTime').join('、') || '指定なし'
    };
    Object.keys(v).forEach(function (k) { $('c-' + k).textContent = v[k]; });
  }

  // ===== 送信 =====
  function payload() {
    var q = new URLSearchParams(location.search), d = new URLSearchParams(), entry = CFG.form ? CFG.form.entry : {};
    var v = {
      request_id: requestId,
      status: picked('status')[0], job: picked('job').join('、'), wish: picked('wish').join('、'),
      sei: text('sei'), mei: text('mei'), seiKana: toKana(text('seiKana')), meiKana: toKana(text('meiKana')),
      gender: picked('gender')[0], birth: birth(), phone: phone(), email: half(text('email')),
      zip: digits(text('zip')), address: text('address'), address2: text('address2'),
      contactTime: picked('contactTime').join('、'), consent: '同意する', referrer: document.referrer
    };
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_placement'].forEach(function (k) { v[k] = q.get(k) || ''; });
    // 質問の文字数上限を超えて捨てられないよう、長い値（参照元など）は切る
    Object.keys(v).forEach(function (k) { if (entry[k] && v[k]) d.append(entry[k], String(v[k]).slice(0, 500)); });
    return d;
  }
  function send() {
    var body = payload();
    sending = true;
    sendError.hidden = true;
    nextBtn.disabled = backBtn.disabled = true;
    nextBtn.textContent = '送信しています…';
    if (!CFG.form) { setTimeout(function () { done(true); }, 500); return; }
    track('FormSubmit', {}, requestId);
    var ac = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ac) ac.abort(); }, 40000);
    // Google フォームは受付結果を外部サイトに返さない（no-cors）。ここで分かるのは通信エラーだけ
    fetch(CFG.form.url, { method: 'POST', mode: 'no-cors', credentials: 'omit', body: body, signal: ac ? ac.signal : undefined })
      .then(function () { done(false); })
      .catch(function () { fail('通信できませんでした。電波の良い場所で、もう一度お試しください。'); })
      .then(function () { clearTimeout(timer); });
  }
  function fail(msg) {
    sending = false;
    nextBtn.disabled = backBtn.disabled = false;
    nextBtn.textContent = STEPS[LAST].next;
    if (current !== LAST || location.hash !== '#step4') route();
    sendError.textContent = msg || '送信できませんでした。時間をおいて、もう一度お試しください。';
    sendError.hidden = false;
    sendError.scrollIntoView({ block: 'center' });
  }
  function done(test) {
    // 完了ページで成果を1回だけ数えるための番号（個人情報は渡さない）
    if (!test) try { sessionStorage.setItem('leadId', requestId); } catch (e) { /* 使えない環境では計測しない */ }
    form.reset();
    location.replace(CFG.thanksUrl || 'thanks.html');
  }
  // 完了ページから「戻る」で来たときは最初から
  window.addEventListener('pageshow', function (e) { if (e.persisted && sending) location.replace(location.pathname + location.search); });

  // ===== 「無料で相談する」で質問画面へ。上のボタンが見えなくなったら下に固定ボタンを出す =====
  document.querySelectorAll('.to-form').forEach(function (b) {
    b.addEventListener('click', function () { go(1); });
  });
  function toggleCta() { $('cta').hidden = inForm || $('hero').hidden || $('hero').getBoundingClientRect().bottom > 60; }
  window.addEventListener('scroll', toggleCta, { passive: true });

  route();
})();

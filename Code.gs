/**
 * 申込ページ → Google フォーム → このスプレッドシート
 *
 * 使い方（「職人スキーム_情報管理シート」の 拡張機能 → Apps Script に貼り付け）
 *  1. 関数 setupSyokuninannai を1回実行して権限を許可する
 *  2. 実行ログに出る「form: {…}」の1行を、config.js の form: null と置き換える
 *  3. ログの「公開の確認」が NG のときは、ログの案内どおりにフォームの回答者を「リンクを知っている全員」にして、
 *     関数 checkPublic を実行し OK になることを確かめる
 *
 * ウェブアプリのデプロイは不要です。
 */
var SHEET_GID = 0;
var FORM_TITLE = '職人スキーム 申込（申込ページ受付用・編集しない）';

// [シートの見出し, 申込ページの項目名]。列は見出しの名前で探すので、並べ替えや列の追加をしても動きます
var COLUMNS = [
  ['受付日時', '_time'], ['受付ID', 'request_id'],
  ['現在の気持ち・状況', 'status'], ['気になる職種', 'job'], ['働き方のこだわり', 'wish'],
  ['姓', 'sei'], ['名', 'mei'], ['セイ', 'seiKana'], ['メイ', 'meiKana'],
  ['性別', 'gender'], ['生年月日', 'birth'],
  ['電話番号', 'phone'], ['メールアドレス', 'email'],
  ['郵便番号', 'zip'], ['住所', 'address'], ['番地・建物名', 'address2'],
  ['連絡希望時間帯', 'contactTime'], ['個人情報の同意', 'consent'],
  ['utm_source', 'utm_source'], ['utm_medium', 'utm_medium'], ['utm_campaign', 'utm_campaign'],
  ['utm_content', 'utm_content'], ['utm_placement', 'utm_placement'], ['参照元', 'referrer']
];

/** 最初に1回だけ実行。もう一度実行してもフォームは増えず、同じ設定が表示されます */
function setupSyokuninannai() {
  var sheet = getSheet_();
  headerMap_(sheet);
  sheet.setFrozenRows(1);

  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SYOKUNINANNAI_FORM_ID'), form;
  if (id) {
    form = FormApp.openById(id);
  } else {
    form = FormApp.create(FORM_TITLE);
    props.setProperty('SYOKUNINANNAI_FORM_ID', form.getId());
  }
  form.setDescription('申込ページからの受付専用です。質問の追加・削除・必須化をすると受付が止まります。');
  var have = {};
  form.getItems(FormApp.ItemType.TEXT).forEach(function (it) { have[it.getTitle()] = true; });
  // 1つでも必須や形式の制限があると、合わない回答が気づかないうちに捨てられるため、すべて任意の記述式にする
  COLUMNS.forEach(function (c) {
    if (c[1] !== '_time' && !have[c[0]]) form.addTextItem().setTitle(c[0]).setRequired(false);
  });
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false);
  form.setAllowResponseEdits(false);
  form.setShowLinkToRespondAgain(false);
  try { form.setPublished(true); } catch (e) { console.warn('公開設定：' + e.message); }
  try { form.setRequireLogin(false); } catch (e) { console.warn('ログイン設定：' + e.message); }
  form.setAcceptingResponses(true);

  // フォームに回答が入るたびに onFormResponse を動かす（重ねて登録しない）
  var on = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'onFormResponse'; });
  if (!on) ScriptApp.newTrigger('onFormResponse').forForm(form).onFormSubmit().create();

  console.log('▼ 次の1行をコピーして、config.js の「form: null,」と置き換えてください\n\nform: ' + JSON.stringify(formConfig_(form)) + ',\n');
  checkPublic();
}

/** ログインしていない人がフォームに回答できる状態かを確かめる */
function checkPublic() {
  var form = openForm_(), url = form.getPublishedUrl();
  var res = UrlFetchApp.fetch(url, { followRedirects: false, muteHttpExceptions: true });
  var ok = res.getResponseCode() === 200 && res.getContentText().indexOf('FB_PUBLIC_LOAD_DATA_') !== -1;
  if (ok) console.log('公開の確認：OK（誰でも回答できます）');
  else console.log('公開の確認：NG（このままでは応募が届きません）\n' +
    '1. ' + form.getEditUrl() + ' を開く\n' +
    '2. 右上の「公開」または「公開済み」→ 回答者の「管理」→「リンクを知っている全員」にする\n' +
    '3. 「設定」→「回答」で、ログインが必要な項目（回答を1回に制限する など）をオフにする\n' +
    '4. 関数 checkPublic をもう一度実行し、OK になることを確かめる');
  return ok;
}

/** フォームに回答が入ったときに自動で動く */
function onFormResponse(e) {
  save_([e.response]);
}

/** シートに入っていない回答を入れ直す（漏れがあったときに手動で実行。シートから消した行も戻ります） */
function resync() {
  var sheet = getSheet_(), col = headerMap_(sheet)['受付ID'], n = sheet.getLastRow() - 1, done = {};
  if (n > 0) sheet.getRange(2, col, n, 1).getValues().forEach(function (r) { done[r[0]] = true; });
  var rest = openForm_().getResponses().filter(function (r) { return !done[idOf_(r)]; });
  if (rest.length) save_(rest);
  console.log(rest.length + '件を追加しました');
}

function save_(responses) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = getSheet_(), cols = headerMap_(sheet);
    responses.forEach(function (r) {
      var v = answers_(r), id = idOf_(r);
      v['受付ID'] = id;
      v['受付日時'] = Utilities.formatDate(r.getTimestamp(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm:ss');
      // 通信エラー後の再送信は、同じ受付IDの行を上書きする（二重登録を防ぐ）
      var row = findRow_(sheet, cols['受付ID'], id) || sheet.getLastRow() + 1;
      if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 100);
      COLUMNS.forEach(function (c) {
        // 文字として書き込み、電話番号や郵便番号の先頭の0を残す
        sheet.getRange(row, cols[c[0]]).setNumberFormat('@').setValue(safe_(v[c[0]]));
      });
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function answers_(r) {
  var v = {};
  r.getItemResponses().forEach(function (i) { v[i.getItem().getTitle()] = String(i.getResponse() || ''); });
  return v;
}
function idOf_(r) { return answers_(r)['受付ID'] || r.getId(); }

function openForm_() {
  var id = PropertiesService.getScriptProperties().getProperty('SYOKUNINANNAI_FORM_ID');
  if (!id) throw new Error('先に関数 setupSyokuninannai を実行してください');
  return FormApp.openById(id);
}

// 送信先のURLと、各項目の entry 番号を取り出す
function formConfig_(form) {
  var res = form.createResponse(), keys = {}, entry = {};
  COLUMNS.forEach(function (c) { keys[c[0]] = c[1]; });
  form.getItems(FormApp.ItemType.TEXT).forEach(function (it) {
    var k = keys[it.getTitle()];
    if (k) res.withItemResponse(it.asTextItem().createResponse('KEY' + k + 'KEY'));
  });
  res.toPrefilledUrl().replace(/(entry\.\d+)=KEY(\w+?)KEY/g, function (_, e, k) { entry[k] = e; return ''; });
  COLUMNS.forEach(function (c) {
    if (c[1] !== '_time' && !entry[c[1]]) throw new Error('項目の番号を取得できませんでした：' + c[0]);
  });
  return { url: form.getPublishedUrl().replace(/\/viewform.*$/, '/formResponse'), entry: entry };
}

function getSheet_() {
  var sheets = SpreadsheetApp.getActiveSpreadsheet().getSheets();
  for (var i = 0; i < sheets.length; i++) if (sheets[i].getSheetId() === SHEET_GID) return sheets[i];
  throw new Error('書き込み先のシートが見つかりません');
}

// 1行目の見出しを読み、足りない見出しは右端に足す
function headerMap_(sheet) {
  var last = sheet.getLastColumn(), map = {};
  if (last) sheet.getRange(1, 1, 1, last).getValues()[0].forEach(function (h, i) { if (h && !map[h]) map[h] = i + 1; });
  COLUMNS.forEach(function (c) {
    if (map[c[0]]) return;
    last++;
    if (last > sheet.getMaxColumns()) sheet.insertColumnAfter(sheet.getMaxColumns());
    sheet.getRange(1, last).setValue(c[0]).setFontWeight('bold');
    map[c[0]] = last;
  });
  return map;
}

function findRow_(sheet, col, id) {
  var n = sheet.getLastRow() - 1;
  if (n < 1) return 0;
  var ids = sheet.getRange(2, col, n, 1).getValues();
  for (var i = n - 1; i >= 0; i--) if (String(ids[i][0]) === id) return i + 2;
  return 0;
}

// 長すぎる値を切り、数式として実行される文字列を防ぐ
function safe_(v) {
  v = String(v || '').slice(0, 1000);
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

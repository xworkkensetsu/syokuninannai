// ===== 公開前に設定する項目はこのファイルだけです =====
window.FORM_CONFIG = {
  // Apps Script の setupSyokuninannai の実行ログに出る「form: {…},」の1行と置き換える
  // null にすると「テストモード」になり、どこにも送信されません（画面上部に帯が出ます）
  form: {"url":"https://docs.google.com/forms/d/e/1FAIpQLSdXr8HDxv0ezjh4kxXs_vXDyeE2HSInIXzAiOX5_R1g3pdFug/formResponse","entry":{"request_id":"entry.1771473520","status":"entry.894240191","job":"entry.1548052721","wish":"entry.1403758998","sei":"entry.444176895","mei":"entry.883248170","seiKana":"entry.1047172586","meiKana":"entry.97375251","gender":"entry.1443525203","birth":"entry.395380072","phone":"entry.429827772","email":"entry.1985737016","zip":"entry.641546807","address":"entry.1730250873","address2":"entry.952718501","contactTime":"entry.945724176","consent":"entry.1419272885","utm_source":"entry.391094582","utm_medium":"entry.1596299764","utm_campaign":"entry.1265704881","utm_content":"entry.527089996","utm_placement":"entry.857403538","referrer":"entry.1537725596"}},

  // Meta Pixel ID。空のままだと計測タグは読み込まれません
  pixelId: '',

  // 完了ページ
  thanksUrl: 'thanks.html'
};

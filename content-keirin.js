// ============================================
// Keiba Race Data Formatter - KEIRIN.JP Parser (雛形 / 実機未検証)
// ============================================
// 位置づけ:
//   これは「競馬 (keiba-race-data-formatter) 」を競輪 (KEIRIN.JP) へ横展開する
//   第一歩のスキャフォールドです。 content-netkeiba.js の構造・共通インター
//   フェース規約をそのまま踏襲していますが、 SEL オブジェクトの CSS セレクタ
//   値は一切実機確認していません。全て `TODO_確認:` プレフィックス付きの
//   プレースホルダー文字列です。実際に KEIRIN.JP の出走表/結果ページを開き、
//   DevTools でセレクタを確認してから値を差し替えてください。
//
// 実機確認が必要な項目（このファイル内の "TODO_確認:" を検索すれば全て拾えます）:
//   1. 出走表ページの URL パターン（例: https://keirin.jp/pc/race/entry?... 等、要確認）
//   2. 結果ページの URL パターン
//   3. レース情報（開催場・レース番号・日付・級班グレード）が入っている DOM 要素
//   4. 出走表テーブル / 行のセレクタ
//   5. 各列（車番・選手名・級班・府県・年齢・ギア倍数・脚質・競走得点・勝率/連対率・
//      オッズ・人気）のセレクタ
//   6. 結果テーブル / 行のセレクタ
//   7. 結果列（着順・上がりタイム・周回・ライン）のセレクタ
//   8. ページタイトルやメタ情報からのフォールバック抽出が可能かどうか
//      （ netkeiba 版の NAR 対応のように、テーブルから取れない情報を title 等で補う手法）
//
// 規約遵守事項（既存拡張の設計思想を踏襲。これらは実装を変えても崩さないこと）:
//   - 単一ページ・手動起動のみ（ユーザーが popup の「抽出」ボタンを押した時だけ動作。
//     自動巡回・自動連続アクセス・バックグラウンドでの定期取得は一切行わない）
//   - 非連続アクセス（同一セッションで複数ページを自動的に渡り歩くことはしない。
//     KEIRIN.JP のサーバーに負荷をかけるクローリング的挙動は禁止）
//   - 外部送信なし（抽出したデータは chrome.storage.local への保存とクリップボード
//     コピー以外に一切送信しない。本ファイルにも fetch/XHR 等のネットワーク処理を
//     追加しないこと）
//   - popup.js から見て site 非依存に呼び出せること（共通インターフェース関数名・
//     戻り値の形状を netkeiba 版と統一する。詳細は下記コメント参照）
//
// manifest.json について（ JSON にコメントを書けないためここに記載）:
//   manifest.json の content_scripts には matches: ["https://keirin.jp/*"] を
//   仮追加済み（ドメイン全体を対象にする粗い設定）。実際の出走表/結果ページの
//   URL パターンが判明したら、以下のように絞り込むこと（ netkeiba 版に倣い
//   shutuba 系・ result 系を分けて 2 エントリにするのが望ましい）:
//     "https://keirin.jp/pc/race/entry?...*"  のような出走表 URL パターン
//     "https://keirin.jp/pc/race/result?...*" のような結果 URL パターン
//   絞り込みが完了するまでは、ドメイン全体で content script が読み込まれる
//   （ただし window.__jraExtractData() は上記 URL 識別子 TODO が未確定のため
//   null を返すだけで実害はない）。
// ============================================

(function () {
  "use strict";

  // ---------------------------------------------------
  // Selectors (定数分離 — 実機確認後にここを差し替える)
  // ---------------------------------------------------
  // 各値は netkeiba 版 SEL の対応エントリ名をコメントで併記。
  // 実機確認したら 'TODO_確認: ...' の文字列を実際の CSS セレクタに置き換えること。
  const SEL = {
    // --- レース情報 ---
    // netkeiba 版 SEL.raceNameArea (".RaceName") 相当
    raceNameArea: "TODO_確認: KEIRIN.JP 出走表ページのレース名要素。 netkeiba 版の SEL.raceNameArea ('.RaceName') 相当",
    // netkeiba 版 SEL.raceData01 (".RaceData01" — 発走時刻・距離等) 相当
    raceData01: "TODO_確認: KEIRIN.JP 出走表ページの発走時刻・周長等の情報行。 netkeiba 版の SEL.raceData01 ('.RaceData01') 相当",
    // netkeiba 版 SEL.raceData02 (".RaceData02" — 開催場・日付・クラス) 相当
    raceData02: "TODO_確認: KEIRIN.JP 出走表ページの開催場・日付・級グレード情報行。 netkeiba 版の SEL.raceData02 ('.RaceData02') 相当",
    // netkeiba 版 SEL.raceNum (".RaceNum") 相当
    raceNum: "TODO_確認: KEIRIN.JP 出走表ページのレース番号要素。 netkeiba 版の SEL.raceNum ('.RaceNum') 相当",

    // --- 出走表 (shutuba 相当) ---
    // netkeiba 版 SEL.shutubaTable 相当
    shutubaTable: "TODO_確認: KEIRIN.JP 出走表テーブル全体。 netkeiba 版の SEL.shutubaTable ('.Shutuba_Table, table.RaceTable01') 相当",
    // netkeiba 版 SEL.shutubaRow ("tr.HorseList") 相当
    shutubaRow: "TODO_確認: KEIRIN.JP 出走表の選手 1 人分の行。 netkeiba 版の SEL.shutubaRow ('tr.HorseList') 相当",

    // --- 出走表セル ---
    shutuba: {
      // netkeiba 版 shutuba.bracket ("td[class*='Waku']") ※競輪では枠番でなく車番のみの想定
      carNumber: "TODO_確認: KEIRIN.JP 出走表の車番セル。 netkeiba 版の SEL.shutuba.number (\"td[class*='Umaban']\") 相当",
      // netkeiba 版 shutuba.horseName ("td.HorseInfo") 相当
      playerName: "TODO_確認: KEIRIN.JP 出走表の選手名セル。 netkeiba 版の SEL.shutuba.horseName ('td.HorseInfo') 相当",
      // 競輪固有: 級班（例: S 級 S 班/A 級 1 班）。 netkeiba 版に対応セレクタなし（競馬にはない概念）
      classRank: "TODO_確認: KEIRIN.JP 出走表の級班セル (例:S 級 S 班/A 級 1 班) 。競馬版に対応セレクタなし（競輪固有項目）",
      // 競輪固有: 登録地（府県）。 netkeiba 版に対応セレクタなし
      prefecture: "TODO_確認: KEIRIN.JP 出走表の府県 (登録地) セル。競馬版に対応セレクタなし（競輪固有項目）",
      // netkeiba 版 shutuba.sexAge ("td.Barei") に相当する位置だが中身は年齢のみ
      age: "TODO_確認: KEIRIN.JP 出走表の年齢セル。 netkeiba 版の SEL.shutuba.sexAge ('td.Barei') に相当する位置（競輪は性別区分なし想定、要確認）",
      // 競輪固有: ギア倍数。 netkeiba 版に対応セレクタなし
      gearRatio: "TODO_確認: KEIRIN.JP 出走表のギア倍数セル。競馬版に対応セレクタなし（競輪固有項目）",
      // 競輪固有: 脚質（逃/追/両）。 netkeiba 版の脚質は行内推測ロジックのみで専用セレクタなし
      runningStyle: "TODO_確認: KEIRIN.JP 出走表の脚質セル (逃/追/両) 。競馬版に対応セレクタなし（競輪固有項目、脚質表記の凡例も要確認）",
      // 競輪固有: 競走得点。 netkeiba 版に対応セレクタなし
      racePoints: "TODO_確認: KEIRIN.JP 出走表の競走得点セル。競馬版に対応セレクタなし（競輪固有項目）",
      // 競輪固有: 勝率。 netkeiba 版に対応セレクタなし
      winRate: "TODO_確認: KEIRIN.JP 出走表の勝率セル。競馬版に対応セレクタなし（競輪固有項目）",
      // 競輪固有: 連対率。 netkeiba 版に対応セレクタなし
      placeRate: "TODO_確認: KEIRIN.JP 出走表の連対率セル。競馬版に対応セレクタなし（競輪固有項目）",
      // netkeiba 版 shutuba.odds ("td.Txt_R.Popular") 相当
      odds: "TODO_確認: KEIRIN.JP 出走表のオッズセル。 netkeiba 版の SEL.shutuba.odds ('td.Txt_R.Popular') 相当",
      // netkeiba 版 shutuba.ninki ("td.Popular_Ninki") 相当
      popularity: "TODO_確認: KEIRIN.JP 出走表の人気セル。 netkeiba 版の SEL.shutuba.ninki ('td.Popular_Ninki') 相当",
    },

    // --- 結果 (result 相当) ---
    // netkeiba 版 SEL.resultTable ("table.RaceTable01") 相当
    resultTable: "TODO_確認: KEIRIN.JP 結果ページのテーブル全体。 netkeiba 版の SEL.resultTable ('table.RaceTable01') 相当",
    // netkeiba 版 SEL.resultRow ("tr.HorseList") 相当
    resultRow: "TODO_確認: KEIRIN.JP 結果ページの選手 1 人分の行。 netkeiba 版の SEL.resultRow ('tr.HorseList') 相当",

    result: {
      // netkeiba 版 result.rank ("td.Result_Num") 相当
      finishPosition: "TODO_確認: KEIRIN.JP 結果ページの着順セル。 netkeiba 版の SEL.result.rank ('td.Result_Num') 相当",
      // netkeiba 版 result.number ("td.Num.Txt_C") 相当
      carNumber: "TODO_確認: KEIRIN.JP 結果ページの車番セル。 netkeiba 版の SEL.result.number ('td.Num.Txt_C') 相当",
      // netkeiba 版 result.horseName ("td.Horse_Info") 相当
      playerName: "TODO_確認: KEIRIN.JP 結果ページの選手名セル。 netkeiba 版の SEL.result.horseName ('td.Horse_Info') 相当",
      // 競輪固有: 級班。競馬版に対応セレクタなし
      classRank: "TODO_確認: KEIRIN.JP 結果ページの級班セル。競馬版に対応セレクタなし（競輪固有項目）",
      // netkeiba 版 result.time ("td.Time") 相当 → 競輪では上がりタイムとして流用
      lastLap: "TODO_確認: KEIRIN.JP 結果ページの上がりタイムセル。 netkeiba 版の SEL.result.time ('td.Time') 相当",
      // 競輪固有: 周回数。競馬版に対応セレクタなし
      laps: "TODO_確認: KEIRIN.JP 結果ページの周回セル。競馬版に対応セレクタなし（競輪固有項目）",
      // 競輪固有: ライン（連携隊列）。競馬版に対応セレクタなし
      line: "TODO_確認: KEIRIN.JP 結果ページのライン (連携) セル。競馬版に対応セレクタなし（競輪固有項目、表記形式も要確認）",
      // netkeiba 版 result.ninki ("td.Odds.Txt_C") 相当
      popularity: "TODO_確認: KEIRIN.JP 結果ページの人気セル。 netkeiba 版の SEL.result.ninki ('td.Odds.Txt_C') 相当",
      // netkeiba 版 result.odds ("td.Odds.Txt_R") 相当
      odds: "TODO_確認: KEIRIN.JP 結果ページのオッズセル。 netkeiba 版の SEL.result.odds ('td.Odds.Txt_R') 相当",
    },
  };

  // ---------------------------------------------------
  // Main extraction function (exposed globally)
  // ---------------------------------------------------
  // netkeiba 版・ JRA 版と同じ関数名 (window.__jraExtractData) をそのまま使う。
  // popup.js の setupExtractButton() は
  //   `typeof window.__jraExtractData === "function"` を見て呼び出すだけで、
  //   site を判別していない（サイトごとに読み込まれる content script が
  //   1 つだけという前提のため、名前が "jra" でもサイト非依存の共通フックとして
  //   機能している）。よってこの雛形でも同名関数を window に生やす。
  window.__jraExtractData = function () {
    // TODO_確認: KEIRIN.JP の出走表 URL / 結果 URL に含まれる識別文字列
    // (netkeiba 版は "shutuba.html" / "result.html" で判定している)
    const url = location.href;

    if (url.includes("TODO_確認_出走表 URL 識別子")) {
      return extractShutuba();
    } else if (url.includes("TODO_確認_結果 URL 識別子")) {
      return extractResult();
    }

    return null;
  };

  // ---------------------------------------------------
  // Extract: 出走表
  // ---------------------------------------------------
  function extractShutuba() {
    const raceInfo = parseRaceInfo();
    // horses vs players のキー名について:
    // popup.js を確認したところ、 formatMarkdown/formatCSV/formatAI/saveHistory/
    // showExtractSuccess/renderHistory など多数の箇所で `data.horses` という
    // キー名に直接依存したロジックが書かれている（例:
    //   `data && data.horses && data.horses.length > 0`
    //   `for (const h of data.horses) { ... }`
    //   `data.horses.some((h) => h.sire || h.dam || h.damSire)`
    // など）。 popup.js 側を編集せずに競輪版を将来 popup.js に統合することを
    // 考えると、 (a) 既存キー名 `horses` のまま選手データを入れる方が
    // popup.js の改修範囲が最小で済み、互換性リスクが低い。
    // (b) `players` に改名する案は popup.js 側の全参照箇所を書き換える必要が
    // あり、既存の netkeiba/JRA 動作に影響するリスクが高い。
    // → 本雛形では (a) を採用し、キー名は `horses` のまま選手データを格納する。
    //   フィールド中身は競輪用（ carNumber, playerName 等）に差し替え済み。
    const horses = [];

    const table = document.querySelector(SEL.shutubaTable);
    if (!table) return { raceInfo, horses };

    const rows = table.querySelectorAll(SEL.shutubaRow);
    rows.forEach((row) => {
      const player = parseShutuba(row);
      if (player && player.playerName) {
        horses.push(player);
      }
    });

    return { raceInfo, horses };
  }

  // ---------------------------------------------------
  // Extract: 結果
  // ---------------------------------------------------
  function extractResult() {
    const raceInfo = parseRaceInfo();
    raceInfo.isResult = true;
    // horses キーを踏襲する理由は extractShutuba() 内コメント参照。
    const horses = [];

    const table = document.querySelector(SEL.resultTable);
    if (!table) return { raceInfo, horses };

    const rows = table.querySelectorAll(SEL.resultRow);
    rows.forEach((row) => {
      const player = parseResult(row);
      if (player && player.playerName) {
        horses.push(player);
      }
    });

    return { raceInfo, horses };
  }

  // ---------------------------------------------------
  // Parse race header info
  // ---------------------------------------------------
  function parseRaceInfo() {
    // netkeiba 版の raceInfo 形状を踏襲しつつ、競輪固有のグレード表記
    // (G1/GP/FI/FII 等) を raceClass に格納する想定。
    const info = {
      raceName: "",
      raceNumber: "",
      date: "",
      track: "", // 競輪では「開催場（競輪場名）」
      distance: "", // 競輪では周長 (例: 400m バンク) を想定。 TODO_確認で判断
      surface: "", // 競馬の芝/ダートに相当する概念が競輪にはない。バンク種別等で流用するか要検討
      condition: "", // 天候等。 TODO_確認
      raceClass: "", // 競輪グレード: G1/G2/G3/GP/FI/FII 等
      isResult: false,
    };

    const nameEl = document.querySelector(SEL.raceNameArea);
    if (nameEl) {
      info.raceName = cleanText(nameEl.textContent);
    }

    const raceNumEl = document.querySelector(SEL.raceNum);
    if (raceNumEl) {
      const raceNumText = cleanText(raceNumEl.textContent);
      // TODO_確認: 競輪のレース番号表記が "○ R" で netkeiba と同じ形式か確認する
      const raceNumMatch = raceNumText.match(/(\d+)\s*R/);
      if (raceNumMatch) info.raceNumber = raceNumMatch[1] + "R";
    }

    const data01 = document.querySelector(SEL.raceData01);
    if (data01) {
      const text = data01.textContent;

      // TODO_確認: 周長表記の正規表現。例 "400m バンク" 等、実際の文言を確認して調整すること
      const distMatch = text.match(/(\d+)\s*m/);
      if (distMatch) {
        info.distance = distMatch[1] + "m";
      }

      // TODO_確認: 天候表記が netkeiba と同じ "天候:晴" 形式かどうか
      const weatherMatch = text.match(/天候\s*[:：]\s*(\S+)/);
      if (weatherMatch) {
        info.weather = weatherMatch[1];
      }

      // TODO_確認: バンク状態（乾燥/湿潤等）の表記形式
      const condMatch = text.match(/バンク状態\s*[:：]\s*(\S+)/);
      if (condMatch) {
        info.condition = condMatch[1];
      }
    }

    const data02 = document.querySelector(SEL.raceData02);
    if (data02) {
      const text = data02.textContent;

      // TODO_確認: 競輪場名の一覧・表記揺れを実機で確認して正規表現を作る。
      // 現時点ではプレースホルダーとして主要競輪場の一部のみ例示（網羅性なし・要検証）。
      const trackMatch = text.match(
        /(函館|青森|いわき平|弥彦|前橋|取手|宇都宮|大宮|西武園|京王閣|立川|松戸|川崎|平塚|小田原|伊東温泉|静岡|名古屋|岐阜|大垣|豊橋|富山|松阪|四日市|福井|奈良|向日町|和歌山|岸和田|玉野|広島|防府|高松|小松島|高知|松山|小倉|久留米|武雄|佐世保|別府|熊本)/
      );
      if (trackMatch) {
        info.track = trackMatch[1];
      }

      // TODO_確認: 日付表記が netkeiba と同じ "YYYY 年 M 月 D 日" 形式かどうか
      const dateMatch = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
      if (dateMatch) {
        info.date = `${dateMatch[1]}/${dateMatch[2]}/${dateMatch[3]}`;
      }

      // 競輪グレード: G1/G2/G3/GP(グランプリ)/FI/FII 等
      // TODO_確認: 実際の表記（全角/半角、スペース有無）を確認して正規表現を調整
      const classPatterns = [
        /GP/,
        /G[123１２３]/,
        /F(I|1|Ⅰ|１){1,2}/,
        /(ガールズケイリン|ヤンググランプリ)/,
      ];
      for (const pat of classPatterns) {
        const m = text.match(pat);
        if (m) {
          info.raceClass = m[0];
          break;
        }
      }
    }

    return info;
  }

  // ---------------------------------------------------
  // Parse: 出走表 1 選手分
  // ---------------------------------------------------
  // ロジックの骨格（ DOM 走査の流れ・エラーハンドリング・返り値の組み立て方）は
  // netkeiba 版 parseShutuba() を踏襲。中身のフィールドを競輪用に差し替え。
  function parseShutuba(row) {
    const cells = Array.from(row.querySelectorAll("td"));
    // TODO_確認: 競輪出走表の想定列数（ netkeiba 版は 6 列未満を弾いている）。
    // 競輪の実際の列数を確認してから閾値を調整すること。
    if (cells.length < 4) return null;

    const q = (sel) => row.querySelector(sel);
    const txt = (sel) => { const el = q(sel); return el ? cleanText(el.textContent) : ""; };
    const linkTxt = (sel) => {
      const el = q(sel);
      if (!el) return "";
      const link = el.querySelector("a");
      return cleanText(link ? link.textContent : el.textContent);
    };

    const s = SEL.shutuba;
    const player = {
      carNumber: txt(s.carNumber),
      playerName: linkTxt(s.playerName),
      classRank: txt(s.classRank),
      prefecture: txt(s.prefecture),
      age: txt(s.age),
      gearRatio: txt(s.gearRatio),
      runningStyle: txt(s.runningStyle),
      racePoints: txt(s.racePoints),
      winRate: txt(s.winRate),
      placeRate: txt(s.placeRate),
      odds: txt(s.odds),
      popularity: txt(s.popularity),
    };

    // Fallback: netkeiba 版に倣い、オッズが取れなかった場合は小数パターンで
    // 後方セルから拾うフォールバックを用意（実機確認後に有効性を検証すること）。
    if (!player.odds) {
      for (let i = cells.length - 1; i >= 0; i--) {
        const t = cleanText(cells[i].textContent);
        if (/^\d+\.\d+$/.test(t)) { player.odds = t; break; }
      }
    }

    return player;
  }

  // ---------------------------------------------------
  // Parse: 結果 1 選手分
  // ---------------------------------------------------
  // ロジックの骨格は netkeiba 版 parseResult() を踏襲。
  function parseResult(row) {
    const cells = Array.from(row.querySelectorAll("td"));
    // TODO_確認: 競輪結果ページの想定列数
    if (cells.length < 4) return null;

    const q = (sel) => row.querySelector(sel);
    const txt = (sel) => { const el = q(sel); return el ? cleanText(el.textContent) : ""; };
    const linkTxt = (sel) => {
      const el = q(sel);
      if (!el) return "";
      const link = el.querySelector("a");
      return cleanText(link ? link.textContent : el.textContent);
    };

    const s = SEL.result;
    const player = {
      finishPosition: txt(s.finishPosition),
      carNumber: txt(s.carNumber),
      playerName: linkTxt(s.playerName),
      classRank: txt(s.classRank),
      lastLap: txt(s.lastLap),
      laps: txt(s.laps),
      line: txt(s.line),
      popularity: txt(s.popularity),
      odds: txt(s.odds),
    };

    return player;
  }

  // ---------------------------------------------------
  // Utility
  // ---------------------------------------------------
  function cleanText(str) {
    if (!str) return "";
    return str.replace(/\s+/g, " ").trim();
  }
})();

// ============================================
// Keiba Race Data Formatter - KEIRIN.JP AI Prompt Templates (競輪版・別ファイル案)
// ============================================
// このファイルは popup.js には読み込まれていません。単独では動作しません。
// popup.js（ 39KB の大きいファイル）を直接編集すると、グローバル hook
// (ja-space-format.sh) が日本語コメント/文字列の周辺に半角スペースを混入させる
// 既知バグが起きやすく、 AI_TEMPLATES のような巨大オブジェクトリテラルの
// 編集は差分確認が困難でリスクが高い。そのため、統合前の「案」としてこの
// 別ファイルにまとめている。
//
// ---- popup.js への統合方法 (TODO) ----
// 1. popup.js 内の `const AI_TEMPLATES = { ... };` オブジェクトリテラル
//    （現在地: popup.js の「 AI Prompt Templates 」セクション、
//     `general`, `checklist_verdict`, `pace`, `longshot`, `blood`, `bias`,
//     `review`, `nextrun` の 8 キーが定義されている箇所）を確認する。
// 2. サイト判別が必要になる点に注意すること。現状の popup.js は
//    AI_TEMPLATES を site 非依存の単一オブジェクトとして扱っており、
//    forResult (true/false) だけで出走表用/結果用を絞り込んでいる
//    （ renderAITemplates() 内の `if (tpl.forResult !== isResult) continue;`）。
//    競輪版を単純にマージすると、競馬ページで競輪用テンプレートが、
//    競輪ページで競馬用テンプレートが誤って選択可能になってしまう。
//    統合時は以下のいずれかの対応が必須:
//      (a) AI_TEMPLATES のキーに `site: "netkeiba" | "keirin"` 相当の
//          プロパティを追加し、 renderAITemplates() 側で
//          `tpl.forResult !== isResult` に加えて現在ページの site 判定
//          （ SUPPORTED_SITES の一致結果など）でもフィルタする。
//      (b) AI_TEMPLATES 自体をサイトごとに分割し
//          (AI_TEMPLATES_NETKEIBA / AI_TEMPLATES_KEIRIN) 、
//          formatAI() 内で現在の site に応じて参照するオブジェクトを
//          切り替える。
//    本ファイルでは互換性重視で (a) を前提にキー名を組み立てているが、
//    実装コストが低い方（既存コード改修が少ない方）を選んでよい。
// 3. 下記 AI_TEMPLATES_KEIRIN の各エントリを、 1 で確認した popup.js の
//    AI_TEMPLATES オブジェクトへスプレッド等でマージする
//    （例: `const AI_TEMPLATES = { ...既存 8 種, ...AI_TEMPLATES_KEIRIN };`）。
//    キーの重複はないため単純マージで問題ない
//    （ keirin_general, keirin_checklist_verdict 等、 prefix で衝突回避済み）。
// 4. formatAI() 内の `AI_TEMPLATES[fallbackKey]` フォールバックが
//    競輪ページでも正しく機能するよう、 fallbackKey の決定ロジックに
//    site 判定を追加する（現状は "general" / "review" 固定でサイト非依存）。
// 5. popup.js は data.horses 前提でテーブル生成している（ formatMarkdown 等）。
//    本ファイルのプロンプトは content-keirin.js の出力（ horses キーに
//    競輪選手データを格納する設計。詳細は content-keirin.js 冒頭コメント参照）
//    とそのまま組み合わせて使う想定。 formatMarkdown 自体は競輪用ヘッダー
//    （車番・選手名・級班等）にはまだ対応していないため、 popup.js 側の
//    formatMarkdown/formatCSV も別途競輪分岐の実装が必要（本ファイルの
//    スコープ外。実装時は別途 TODO 化すること）。
// 6. 編集後は必ず `node -c popup.js` で構文チェックし、 diff で日本語コメント
//    周辺のスペース混入バグがないか確認すること。
// ============================================

(function () {
  "use strict";

  // popup.js の AI_TEMPLATES と同じデータ構造（ label/forResult/free/prompt）。
  // prompt は (ri) => string の関数。 ri は raceInfo オブジェクト
  // （ content-keirin.js の parseRaceInfo() が返す形状: raceName, date, track,
  //   distance, raceClass 等。 competition-keirin.js 側では surface/condition は
  //   競輪的意味が薄いため raceClass ・ track ・ distance を中心に文言を組み立てる）。
  const AI_TEMPLATES_KEIRIN = {
    // --- 出走表用テンプレート（流用: 総合分析） ---
    keirin_general: {
      label: "総合分析（競輪）",
      forResult: false,
      free: true,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.track || ""} ${ri.distance || ""}）の競輪出走表データです。\n` +
        `このデータを分析し、以下の観点から予想してください：\n` +
        `1. 各選手の能力評価（競走得点・勝率/連対率・級班から）\n` +
        `2. 展開予想（脚質・ライン構成から）\n` +
        `3. バンク適性（周長・ギア倍数との相性）\n` +
        `4. 推奨買い目（車単・車連・三連単など）\n\n`,
    },

    // --- 流用: 買う/見送り判定（ブランドの核） ---
    keirin_checklist_verdict: {
      label: "買う/見送り判定（競輪）",
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.track || ""} ${ri.distance || ""}）の競輪出走表データです。\n` +
        `このツールの思想は「買う選手を探す」のではなく「買わない理由を探す」。\n` +
        `下のチェックリストで 1 番人気（軸候補）を機械的に評価し、最後に結論を 1 つ出してください。\n` +
        `※必勝法ではありません。規律で危ない車券を見送るためのフィルターです。\n\n` +
        `■ 絶対条件（ 1 つでも×なら結論は必ず「見送り」）\n` +
        `1. 1 番人気か（前日〜当日で人気の入れ替わりがない）\n` +
        `2. 確定オッズが妙味のある範囲に収まるか（過度な低オッズ・過度な高オッズでないか）\n` +
        `3. 直近で大きなオッズの急変がないか（急変は危険サイン）\n` +
        `4. 級班が急激に上がった直後（極端な格上挑戦）でないか\n\n` +
        `■ 強い条件（複数×なら「見送り」、 1 つ×は「警戒」）\n` +
        `5. 競走得点が上位か、勝率/連対率が高いか\n` +
        `6. 当該バンク（周長・カント）で好走歴があるか\n` +
        `7. ライン（連携）の主導権を握れる位置にいるか\n\n` +
        `■ 出力フォーマット\n` +
        `- 各条件を○/×/不明で判定（データに無い項目は「不明」とし、推測で○にしない）\n` +
        `- 総合判定：【買う】/【警戒】/【見送り】を必ず 1 つ\n` +
        `- 判定理由を 3 行以内で\n` +
        `- 「警戒」「見送り」の場合は"買わない理由"を具体的に明記\n` +
        `- 確定オッズがデータに無い場合は「オッズ確定後に再評価」と明記する\n` +
        `- 出力の最後に必ず次の一文をそのまま添える：\n` +
        `  「※これは"買っていい条件を満たすか"の判定であり、的中保証ではありません。最終判断は自己責任で。」\n\n`,
    },

    // --- 流用: 展開予想 ---
    keirin_pace: {
      label: "展開予想（競輪）",
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.track || ""} ${ri.distance || ""}）の競輪出走表データです。\n` +
        `展開予想に特化して分析してください：\n` +
        `1. 各選手の脚質（逃・追・両）とライン構成を整理\n` +
        `2. 主導権を握りそうなライン・選手を特定し、レース展開を予測（先行有利/差し有利）\n` +
        `3. ライン間の人数バランスの有利不利\n` +
        `4. 展開が向く選手と向かない選手を明確に分類\n` +
        `5. 展開を踏まえた推奨選手を 3 名ピックアップ\n\n`,
    },

    // --- 流用: 穴馬発掘 → 穴選手発掘 ---
    keirin_longshot: {
      label: "穴選手発掘（競輪）",
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.track || ""} ${ri.distance || ""}）の競輪出走表データです。\n` +
        `穴選手発掘に特化して分析してください：\n` +
        `1. オッズが高い選手の中から、競走得点・勝率とオッズに乖離がある選手を特定\n` +
        `2. 人気薄でも好走できる根拠（バンク適性、ライン内での役割、ギア倍数の妙味など）を具体的に示す\n` +
        `3. 人気選手の死角（過剰人気の根拠）があれば指摘\n` +
        `4. 穴選手を絡めた車券戦略（ワイド・拡連複など低リスク車券）を提案\n\n`,
    },

    // --- 血統分析 → ライン分析（競輪独自の連携戦法） ---
    keirin_line_analysis: {
      label: "ライン分析（競輪）",
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.track || ""} ${ri.distance || ""}）の競輪出走表データです。\n` +
        `競輪独自の「ライン」（同県・同地域選手による連携戦法）に着目して分析してください：\n` +
        `1. データから推測できるライン構成（府県・地域の一致から連携の可能性を推定）\n` +
        `2. 各ラインの先頭（先行）と後方（差し・マーク）の役割分担\n` +
        `3. ライン内の人数と全体人数のバランス（多人数ラインの主導権の強さ）\n` +
        `4. 単騎（ライン非所属）選手の位置づけと展開への影響\n` +
        `5. ライン構成を踏まえて狙うべきライン・選手を提案\n` +
        `※データにライン情報が明示されていない場合は、府県・地域の一致など間接情報からの「推定」である旨を明記し、断定しないこと\n\n`,
    },

    // --- 馬場バイアス → バンク特性分析 ---
    keirin_bank_bias: {
      label: "バンク特性分析（競輪）",
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.track || ""} ${ri.distance || ""}）の競輪出走表データです。\n` +
        `バンク特性（周長・カント・風向き）を考慮して分析してください：\n` +
        `1. ${ri.track || ""}のバンク形態（周長・直線の長さ・カント角度がわかれば考慮）\n` +
        `2. 想定されるバンクバイアス（先行有利/差し有利、風の影響）\n` +
        `3. 各選手の脚質・ギア倍数がバンク特性に合うかを評価\n` +
        `4. バンク特性が向く選手と向かない選手を分類\n` +
        `5. バンク特性を最大限活かせる選手を 3 名推奨\n` +
        `※周長・カント等の詳細データが出走表に無い場合は「データ不足のため一般論での推定」である旨を明記すること\n\n`,
    },

    // --- レース結果用: 流用 レース回顧 ---
    keirin_review: {
      label: "レース回顧（競輪）",
      forResult: true,
      free: true,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.track || ""} ${ri.distance || ""}）の競輪レース結果データです。\n` +
        `このデータを分析し、以下の観点からレース回顧を行ってください：\n` +
        `1. 優勝選手の評価（周回・展開利、ライン構成からの評価）\n` +
        `2. 各選手の次走への展望\n` +
        `3. 上がりタイムと着順からの脚質分析\n` +
        `4. 次走で狙える選手のピックアップ\n\n`,
    },

    // --- レース結果用: 流用 次走注目馬 → 次走注目選手 ---
    keirin_nextrun: {
      label: "次走注目選手（競輪）",
      forResult: true,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.track || ""} ${ri.distance || ""}）の競輪レース結果データです。\n` +
        `次走で狙える選手の発掘に特化して分析してください：\n` +
        `1. ライン内の役割（番手・三番手など）で展開に恵まれなかった選手を特定\n` +
        `2. 上がりタイム上位なのに着順が悪い選手（詰まり・出遅れなど）をリストアップ\n` +
        `3. 級班昇級直後で経験不足だった選手（次走同級班で巻き返す可能性）\n` +
        `4. 各注目選手について、次走で好走するための条件（バンク・ライン構成）を具体的に提示\n\n`,
    },
  };

  // ブラウザ/Node どちらでも読み込めるよう軽くエクスポートしておく
  // （ popup.js への統合時は上記 TODO の通りオブジェクトを直接コピー/マージする想定で、
  //   この module.exports 自体は使わなくてよい）。
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { AI_TEMPLATES_KEIRIN };
  } else if (typeof window !== "undefined") {
    window.AI_TEMPLATES_KEIRIN = AI_TEMPLATES_KEIRIN;
  }
})();

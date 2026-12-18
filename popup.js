// ============================================
// JRA Data Extractor - Popup Controller
// ============================================

(function () {
  "use strict";

  // --- Config ---
  // Payhip 販売ページ URL（商品作成後に差し替え）
  const STORE_URL = "https://payhip.com/b/0E3rn";

  // --- Config ---
  const HISTORY_MAX = 10;
  const AI_FREE_LIMIT = 3; // Free 版 AI プロンプト月次上限

  // --- State ---
  let currentFormat = "markdown";
  let extractedData = null;
  let formattedOutput = "";
  let isPro = false;

  // --- Funnel instrumentation (Phase 0) ---
  // ローカル集計のみ（ chrome.storage.local ・外部送信なし・製品リスクゼロ）。
  // どこで離脱するか（ popup 開封→フォーマット選択→ Pro ロック接触→アップグレード→店舗）を
  // n=1 の当て推量から実数に変えるための計測。読み出し: DevTools コンソールで
  //   chrome.storage.local.get("funnelEvents", console.log)
  // 注: 全ユーザー横断の集計（リモート送信）が必要になったら、その時点で
  //   host_permissions 追加 + privacy policy 更新 + 送信処理の実装をセットで行う。
  //   審査リスク回避のため、送信先が未確定の現状ではリモート送信コードは持たない。
  const FUNNEL_KEY = "funnelEvents";
  const FUNNEL_BYDAY_RETENTION = 90; // byDay は直近 N 日のみ保持（ storage 肥大化を防ぐ）

  // 同一クリックで track() が連続発火しても storage の read-modify-write が
  // 競合しないよう、全 track 呼び出しを 1 本のチェーンで直列化する
  // （単一 popup プロセス内なら取りこぼしゼロ）。
  let _trackChain = Promise.resolve();

  async function _trackImpl(event, meta) {
    try {
      const store = await chrome.storage.local.get([FUNNEL_KEY]);
      const data = store[FUNNEL_KEY] || {};
      const day = new Date().toISOString().slice(0, 10);
      const rec = data[event] || { count: 0, byDay: {} };
      rec.count += 1;
      rec.byDay[day] = (rec.byDay[day] || 0) + 1;
      rec.lastTs = Date.now();
      // byDay を直近 N 日に刈り取り（集計値 count/lastTs は別途保持済み）
      const days = Object.keys(rec.byDay).sort();
      if (days.length > FUNNEL_BYDAY_RETENTION) {
        for (const d of days.slice(0, days.length - FUNNEL_BYDAY_RETENTION)) {
          delete rec.byDay[d];
        }
      }
      data[event] = rec;
      await chrome.storage.local.set({ [FUNNEL_KEY]: data });
      // リモート送信は意図的に未実装（外部送信ゼロ）。 meta 引数は将来の
      // リモート集計時に使う想定で各呼び出し側に残しているが、現状は記録しない。
    } catch (_) {
      // 計測の失敗で本体機能を止めない
    }
  }

  function track(event, meta) {
    _trackChain = _trackChain.then(() => _trackImpl(event, meta)).catch(() => {});
    return _trackChain;
  }

  // --- DOM Elements ---
  const statusBanner = document.getElementById("statusBanner");
  const statusText = document.getElementById("statusText");
  const pageInfo = document.getElementById("pageInfo");
  const getStarted = document.getElementById("getStarted");
  const btnOpenNar = document.getElementById("btnOpenNar");
  const btnOpenJra = document.getElementById("btnOpenJra");
  const siteName = document.getElementById("siteName");
  const pageType = document.getElementById("pageType");
  const raceSummary = document.getElementById("raceSummary");
  const raceName = document.getElementById("raceName");
  const raceDetail = document.getElementById("raceDetail");
  const horseCount = document.getElementById("horseCount");
  const formatSection = document.getElementById("formatSection");
  const btnExtract = document.getElementById("btnExtract");
  const btnCopy = document.getElementById("btnCopy");
  const btnDownloadCsv = document.getElementById("btnDownloadCsv");
  const btnCollect = document.getElementById("btnCollect");
  const collectionSection = document.getElementById("collectionSection");
  const collectionList = document.getElementById("collectionList");
  const collectionCount = document.getElementById("collectionCount");
  const btnCollectionExport = document.getElementById("btnCollectionExport");
  const btnCollectionClear = document.getElementById("btnCollectionClear");
  const previewSection = document.getElementById("previewSection");
  const previewBox = document.getElementById("previewBox");
  const previewMeta = document.getElementById("previewMeta");
  const formatBtns = document.querySelectorAll(".format-btn");
  const aiTemplateSection = document.getElementById("aiTemplateSection");
  const aiTemplateOptions = document.getElementById("aiTemplateOptions");

  // License DOM
  const licenseFree = document.getElementById("licenseFree");
  const licensePro = document.getElementById("licensePro");
  const licenseForm = document.getElementById("licenseForm");
  const licenseKeyInput = document.getElementById("licenseKeyInput");
  const licenseError = document.getElementById("licenseError");
  const btnShowLicense = document.getElementById("btnShowLicense");
  const btnActivate = document.getElementById("btnActivate");
  const btnCancelLicense = document.getElementById("btnCancelLicense");
  const btnDeactivate = document.getElementById("btnDeactivate");
  const btnBuyLink = document.getElementById("btnBuyLink");
  const btnEnterKey = document.getElementById("btnEnterKey");

  // Upgrade card (Pro ペイウォール・v1.3.3)
  const upgradeCard = document.getElementById("upgradeCard");
  const ucTitle = document.getElementById("ucTitle");
  const btnUpgradeBuy = document.getElementById("btnUpgradeBuy");
  const btnHaveKey = document.getElementById("btnHaveKey");
  const btnUpgradeClose = document.getElementById("btnUpgradeClose");

  // History DOM
  const historySection = document.getElementById("historySection");
  const historyList = document.getElementById("historyList");
  const btnClearHistory = document.getElementById("btnClearHistory");

  const englishUI = {
    "日本語": "日本語",
    "出力設定": "Export settings · Pro",
    "メイン表の列・馬名は固定": "Main table columns (horse name required)",
    "自作の指示文（AI で選択）": "Your instructions (select Custom under AI)",
    "端末に保存": "Save on this device",
    "ページを確認中...": "Checking page…",
    "👈 まずは出馬表のページを開いてください": "Open a Japanese racecard to begin",
    "この拡張は": "Use a",
    "netkeiba / JRA 公式のレースページ": "netkeiba or JRA race page",
    "で使います。": ".",
    "下のボタンから今日のレース一覧を開いて、気になるレースを選んでください。": "Choose a race from today’s listings below.",
    "今日の地方競馬を開く": "Regional races (NAR)",
    "今日の中央競馬を開く": "National races (JRA)",
    "📖 使い方をもう少し詳しく見る": "📖 Read the guide",
    "出力フォーマット": "Output format",
    "AI 分析用": "AI",
    "AI プロンプト": "AI prompts",
    "生成したプロンプトを ChatGPT / Claude に貼り付けて使います": "Paste the prompt into ChatGPT or Claude.",
    "Free プラン": "Free",
    "キーを入力": "Enter key",
    "Pro にアップグレード": "Upgrade to Pro",
    "Pro プラン": "Pro",
    "解除": "Deactivate",
    "認証": "Activate",
    "キャンセル": "Cancel",
    "ライセンスキーを購入 →": "Buy a license →",
    "Pro プランのご案内": "About Pro",
    "複数レースを収集してまとめて出力（今日の1本を選ぶ）": "Collect and export multiple races together",
    "AI プロンプト無制限（無料は月 3 回）": "Unlimited AI prompts (Free allows 3 copies per month)",
    "専用プロンプト 6 種・自作の指示文を保存": "Six Pro prompts and your own saved instructions",
    "CSV・JSON 出力、列の選択": "CSV, JSON and column selection",
    "拡張データ：調教師・馬体重・血統・前走成績": "Extra data including trainers, body weight, pedigree and past races",
    "買い切り": "one-time",
    "月額なし。決済前に販売ページで価格をご確認ください。": "No subscription. Confirm the price on Payhip before purchase.",
    "Pro を購入する →": "Buy Pro →",
    "決済は Payhip（海外の決済代行）。カード情報が拡張に渡ることはありません。": "Payhip handles checkout. This extension never receives your card details.",
    "購入済みの方：キーを入力": "Already purchased? Enter your key",
    "閉じる": "Close",
    "データ抽出": "Extract data",
    "クリップボードにコピー": "Copy to clipboard",
    "CSV ダウンロード": "Download CSV",
    "+ このレースを収集に追加": "+ Add this race",
    "📋 収集リスト": "📋 Collection",
    "クリア": "Clear",
    "まとめて出力（コピー）": "Copy all races",
    "現在のフォーマットで結合してコピーします": "Uses your selected output format.",
    "プレビュー": "Preview",
    "抽出履歴": "Recent races",
    "📖 使い方ガイド（どのページで使う？）": "📖 Guide",
    "DOM 読み取り専用 — データは外部送信されません": "Race data stays on your device."
};
  const prefs = { hidden: [], prompt: "", en: false };
  const tr = (ja, en) => prefs.en ? en : ja;
  const englishPrompts = {
    general: "Compare the runners, surface, distance and likely pace. Explain the strongest evidence and uncertainties.",
    checklist_verdict: "Check whether the favorite is unchanged, final win odds are 1.5–2.0, odds fell less than 30%, and the class rise is below two levels. Mark each pass, fail or unknown. Pass on the race for any failure or missing required evidence.",
    pace: "Describe the likely pace, early leaders, closers and how the draw could change the outcome.",
    longshot: "Identify any overlooked runners. Give supporting evidence and counterarguments for each.",
    blood: "Assess pedigree suitability for this distance and surface, identifying missing pedigree data.",
    bias: "Assess possible track and draw bias. Explain what evidence from other races would be needed.",
    review: "Review the result, pace, positions, final section and margins. Distinguish facts from interpretation.",
    nextrun: "Identify runners worth following next time and state which conditions would change your assessment."
  };
  function refreshOutput() {
    if (currentFormat === "ai") renderAITemplates();
    if (!extractedData) return;
    formattedOutput = formatData(extractedData, currentFormat);
    showPreview(formattedOutput);
  }

  async function setupPreferences() {
    const saved = await chrome.storage.local.get(["language","outputPrefs","lastFormat","lastTemplate"]);
    const lang = document.getElementById("language");
    prefs.en = saved.language ? saved.language === "en" : chrome.i18n.getUILanguage().startsWith("en");
    lang.value = document.documentElement.lang = prefs.en ? "en" : "ja";
    document.querySelector(".version").textContent = "v" + chrome.runtime.getManifest().version;
    if (prefs.en) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const key = node.data.trim();
        if (Object.hasOwn(englishUI, key)) node.data = node.data.replace(key, englishUI[key]);
      }
      licenseKeyInput.placeholder = "License key";
    }
    lang.onchange = async () => {
      await chrome.storage.local.set({ language: lang.value });
      location.reload();
    };
    if (Array.isArray(saved.outputPrefs?.hidden)) prefs.hidden = saved.outputPrefs.hidden;
    prefs.prompt = saved.outputPrefs?.prompt || "";
    const prompt = document.getElementById("instructions");
    prompt.value = prefs.prompt;
    const columns = document.getElementById("columns");
    for (const [key, labels] of Object.entries(RaceExport.fields)) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = key;
      box.disabled = key === "horseName";
      box.checked = box.disabled || !prefs.hidden.includes(key);
      label.append(box, tr(...labels));
      columns.append(label);
    }
    document.querySelector("#prefs summary").onclick = e => {
      if (isPro) return;
      e.preventDefault();
      showUpgradeCard({kind:"settings"});
    };
    const status = document.getElementById("saveStatus");
    document.getElementById("options").oninput = () => status.textContent = "";
    document.getElementById("savePrefs").onclick = async () => {
      if (!isPro) return;
      const hidden = Array.from(columns.querySelectorAll("input:not(:checked)"), b => b.value);
      const outputPrefs = {hidden, prompt:prompt.value.trim()};
      try {
        await chrome.storage.local.set({ outputPrefs });
        Object.assign(prefs, outputPrefs);
        status.textContent = tr("保存済み","Saved");
        refreshOutput();
      } catch {
        status.textContent = tr("保存できませんでした","Could not save");
      }
    };
    if (saved.lastTemplate && (isPro || AI_TEMPLATES[saved.lastTemplate]?.free))
      currentAITemplate = saved.lastTemplate;
    const last = Array.from(formatBtns).find(b => b.dataset.format === saved.lastFormat);
    if (last && (isPro || !last.classList.contains("pro-only"))) last.click();
  }

  // --- Supported URL patterns ---
  const supportedSites = () => [
    {
      pattern: /^https:\/\/race\.netkeiba\.com\/race\/shutuba\.html/,
      site: "netkeiba.com",
      type: tr("出馬表", "Racecard"),
    },
    {
      pattern: /^https:\/\/race\.netkeiba\.com\/race\/result\.html/,
      site: "netkeiba.com",
      type: tr("レース結果", "Results"),
    },
    {
      pattern: /^https:\/\/nar\.netkeiba\.com\/race\/shutuba\.html/,
      site: tr("netkeiba.com (地方)", "netkeiba.com (NAR)"),
      type: tr("出馬表", "Racecard"),
    },
    {
      pattern: /^https:\/\/nar\.netkeiba\.com\/race\/result\.html/,
      site: tr("netkeiba.com (地方)", "netkeiba.com (NAR)"),
      type: tr("レース結果", "Results"),
    },
    {
      pattern: /^https:\/\/www\.jra\.go\.jp\/JRADB\/accessD\.html/,
      site: tr("JRA 公式", "JRA"),
      type: tr("出馬表", "Racecard"),
    },
    {
      pattern: /^https:\/\/www\.jra\.go\.jp\/JRADB\/accessS\.html/,
      site: tr("JRA 公式", "JRA"),
      type: tr("レース結果", "Results"),
    },
  ];

  // ============================================
  // License Management
  // ============================================

  async function loadLicense() {
    try {
      const result = await chrome.storage.local.get(["licenseKey", "isPro"]);
      if (result.isPro && result.licenseKey) {
        isPro = true;
        updateProUI();
      }
    } catch {
      // storage not available
    }
  }

  // 購入後、popup が閉じて再度開いた購入者にキー入力を復元（fable5 レビュー(a)）
  async function maybeRestorePurchaseFlow() {
    try {
      const { purchaseClickedAt } = await chrome.storage.local.get(["purchaseClickedAt"]);
      if (!isPro && purchaseClickedAt &&
          Date.now() - Date.parse(purchaseClickedAt) < 48 * 3600 * 1000) {
        licenseFree.style.display = "none";
        licenseForm.style.display = "block";
        if (!document.getElementById("purchaseHint")) {
          const hint = document.createElement("div");
          hint.id = "purchaseHint";
          hint.className = "purchase-hint";
          hint.textContent = tr("ご購入ありがとうございます。メールに届いたライセンスキーを貼り付けてください。", "Paste the license key from your purchase email.");
          licenseForm.insertBefore(hint, licenseForm.firstChild);
        }
      }
    } catch (e) {}
  }

  async function activateLicense(key) {
    const trimmedKey = key.trim();
    if (!trimmedKey) {
      showLicenseError(tr("ライセンスキーを入力してください", "Enter your license key."));
      return;
    }

    btnActivate.textContent = tr("認証中...", "Checking…");
    btnActivate.disabled = true;

    // Payhip ライセンスキー形式: 英数字 8 桁 x4（ハイフン区切り）
    const isValid = /^[A-Z0-9]{4,8}(-[A-Z0-9]{4,8}){2,3}$/i.test(trimmedKey);

    if (isValid) {
      isPro = true;
      await chrome.storage.local.set({
        licenseKey: trimmedKey,
        isPro: true,
        activatedAt: new Date().toISOString(),
      });
      try { await chrome.storage.local.remove("purchaseClickedAt"); } catch (e) {}
      updateProUI();
      hideLicenseError();
    } else {
      showLicenseError(tr("無効なライセンスキーです。もう一度ご確認ください。", "Invalid key. Please check it."));
    }

    btnActivate.textContent = tr("認証", "Activate");
    btnActivate.disabled = false;
  }

  async function deactivateLicense() {
    isPro = false;
    await chrome.storage.local.remove(["licenseKey", "isPro", "activatedAt"]);
    updateFreeUI();

    document.getElementById("prefs").open = false;
    currentAITemplate = "general";
    formatBtns[0].click();
    if (btnCollect?.querySelector(".pro-badge")) btnCollect.querySelector(".pro-badge").style.display = "";
  }

  function updateProUI() {
    licenseFree.style.display = "none";
    licensePro.style.display = "flex";
    licenseForm.style.display = "none";
    if (upgradeCard) upgradeCard.style.display = "none";

    // Unlock pro format buttons
    document.querySelectorAll(".format-btn.pro-only").forEach((btn) => {
      btn.classList.add("unlocked");
    });
    // Pro なら収集ボタンの PRO バッジは不要（ロックに見せない）
    const cb = btnCollect && btnCollect.querySelector(".pro-badge");
    if (cb) cb.style.display = "none";
  }

  function updateFreeUI() {
    licenseFree.style.display = "flex";
    licensePro.style.display = "none";
    licenseForm.style.display = "none";
    if (upgradeCard) upgradeCard.style.display = "none";

    // Lock pro format buttons
    document.querySelectorAll(".format-btn.pro-only").forEach((btn) => {
      btn.classList.remove("unlocked");
    });
  }

  function showLicenseError(msg) {
    licenseError.textContent = msg;
    licenseError.style.display = "block";
  }

  function hideLicenseError() {
    licenseError.style.display = "none";
  }

  function showUpgradeCard(context) {
    const kind = context && context.kind ? context.kind : "general";
    let title = tr("Pro プランのご案内", "About Pro");
    if (kind === "csv" || kind === "settings") title = tr("この出力機能は Pro 専用です", "This export option requires Pro");
    else if (kind === "template") title = tr("Pro 専用のプロンプトです", "This prompt requires Pro");
    else if (kind === "limit") title = tr("今月の無料枠（3 回）を使い切りました", "Monthly free limit reached (3 copies)");
    else if (kind === "collection") title = tr("複数レースの収集・一括出力は Pro 機能です", "Full collections and batch export require Pro");
    if (ucTitle) ucTitle.textContent = title;
    track("upgrade_card_shown", { context: kind });
    licenseFree.style.display = "none";
    licenseForm.style.display = "none";
    if (licensePro) licensePro.style.display = "none";
    upgradeCard.style.display = "block";
  }

  function hideUpgradeCard() {
    upgradeCard.style.display = "none";
    if (!isPro) licenseFree.style.display = "flex";
  }

  function setupLicenseUI() {
    btnBuyLink.addEventListener("click", (e) => {
      e.preventDefault();
      track("store_url_click", { from: "license" });
      chrome.tabs.create({ url: STORE_URL });
    });

    btnShowLicense.addEventListener("click", () => {
      track("upgrade_click");
      showUpgradeCard({ kind: "general" });
    });

    // 購入済みユーザーが販売カードを経由せずキー入力へ直行できる導線。
    // これが無いと「Pro を購入する」を押さないとキー欄が出ず、買った人が有効化に迷う。
    if (btnEnterKey) {
      btnEnterKey.addEventListener("click", () => {
        track("enter_key_click");
        hideUpgradeCard();
        licenseFree.style.display = "none";
        licenseForm.style.display = "block";
        hideLicenseError();
        licenseKeyInput.focus();
      });
    }

    btnUpgradeBuy.addEventListener("click", () => {
      track("store_url_click", { from: "upgrade_card" });
      // DOM 更新を先に（chrome 呼び出しが失敗しても購入手順へ確実に遷移）
      upgradeCard.style.display = "none";
      licenseForm.style.display = "block";
      // 購入後の迷子防止 + Payhip を開く（guard）
      try {
        chrome.storage.local.set({ purchaseClickedAt: new Date().toISOString() }).catch(() => {});
        chrome.tabs.create({ url: STORE_URL });
      } catch (e) {}
    });

    btnHaveKey.addEventListener("click", (e) => {
      e.preventDefault();
      upgradeCard.style.display = "none";
      licenseForm.style.display = "block";
      licenseKeyInput.focus();
    });

    btnUpgradeClose.addEventListener("click", (e) => {
      e.preventDefault();
      hideUpgradeCard();
    });

    btnCancelLicense.addEventListener("click", () => {
      licenseForm.style.display = "none";
      licenseFree.style.display = "flex";
      licenseKeyInput.value = "";
      hideLicenseError();
      const h = document.getElementById("purchaseHint");
      if (h) h.remove();
      try { chrome.storage.local.remove("purchaseClickedAt").catch(() => {}); } catch (e) {}
    });

    btnActivate.addEventListener("click", () => {
      activateLicense(licenseKeyInput.value);
    });

    licenseKeyInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        activateLicense(licenseKeyInput.value);
      }
    });

    btnDeactivate.addEventListener("click", () => {
      deactivateLicense();
    });
  }

  // ============================================
  // Initialize
  // ============================================

  async function init() {
    track("popup_open");
    setupLicenseUI();
    setupFormatButtons();
    setupExtractButton();
    setupCopyButton();
    setupDownloadCsvButton();
    setupCollectionUI();
    setupGetStarted();
    setupHistoryUI();
    await loadLicense();
    await setupPreferences();
    await maybeRestorePurchaseFlow();
    await checkCurrentPage();
    await renderHistory();
    renderCollection(await loadCollection());
  }

  // --- Check if current page is supported ---
  async function checkCurrentPage() {
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab || !tab.url) {
        setUnsupported();
        return;
      }

      const matched = supportedSites().find((s) => s.pattern.test(tab.url));
      if (matched) {
        setSupported(matched.site, matched.type);
      } else {
        setUnsupported();
      }
    } catch {
      setUnsupported();
    }
  }

  function setSupported(site, type) {
    if (getStarted) getStarted.style.display = "none";
    statusBanner.className = "status-banner supported";
    statusText.textContent = tr("対応ページを検出しました", "Supported page");

    siteName.textContent = site;
    pageType.textContent = type;
    pageInfo.style.display = "block";

    formatSection.style.display = "block";
    btnExtract.disabled = false;
  }

  function setUnsupported() {
    // インストール直後のユーザーはストアのページでアイコンを押すため、ここが
    // 「最初に見る画面」になる。行き止まりにせず、対応ページへの入口を出す
    // （アンインストール率 29% への対策・2026/7/23）。
    statusBanner.className = "status-banner unsupported";
    statusText.textContent = tr("出馬表のページで使えます", "Open a supported race page");
    pageInfo.style.display = "none";
    formatSection.style.display = "none";
    btnExtract.disabled = true;
    if (getStarted) getStarted.style.display = "block";
    track("unsupported_page_shown");
  }

  const RACE_LIST_NAR = "https://nar.netkeiba.com/top/race_list.html";
  const RACE_LIST_JRA = "https://race.netkeiba.com/top/race_list.html";

  function setupGetStarted() {
    if (btnOpenNar) {
      btnOpenNar.addEventListener("click", () => {
        track("open_race_list", { kind: "nar" });
        try { chrome.tabs.create({ url: RACE_LIST_NAR }); } catch (e) {}
      });
    }
    if (btnOpenJra) {
      btnOpenJra.addEventListener("click", () => {
        track("open_race_list", { kind: "jra" });
        try { chrome.tabs.create({ url: RACE_LIST_JRA }); } catch (e) {}
      });
    }
  }

  function setLoading(msg) {
    statusBanner.className = "status-banner loading";
    statusText.textContent = msg || tr("抽出中...", "Reading…");
    btnExtract.disabled = true;
  }

  // --- Format Buttons ---
  function setupFormatButtons() {
    formatBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const format = btn.dataset.format;
        track("format_click", { format });

        // Pro-only format check
        if (btn.classList.contains("pro-only") && !isPro) {
          track("pro_locked_click", { kind: "format", format });
          showUpgradeCard({ kind: "csv" });
          return;
        }

        hideUpgradeCard();
        formatBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentFormat = format;
        chrome.storage.local.set({lastFormat: format});

        // Show/hide AI template selector
        if (format === "ai") {
          renderAITemplates();
          aiTemplateSection.style.display = "block";
          loadAiUsageDisplay();
        } else {
          aiTemplateSection.style.display = "none";
        }

        // Show/hide CSV download button
        if (format === "csv") {
          btnDownloadCsv.classList.add("visible");
        } else {
          btnDownloadCsv.classList.remove("visible");
          btnDownloadCsv.style.display = "";
        }

        // Re-format if data already extracted
        if (extractedData) {
          formattedOutput = formatData(extractedData, currentFormat);
          showPreview(formattedOutput);
        }
      });
    });
  }

  // --- AI Template Selector ---
  function renderAITemplates() {
    const isResult = extractedData ? !!extractedData.raceInfo?.isResult : false;
    aiTemplateOptions.innerHTML = "";

    const templates = {...AI_TEMPLATES};
    if (isPro && prefs.prompt) {
      templates.custom = {label:tr("自作", "Custom"), free:false, forResult:isResult};
    }
    if (templates[currentAITemplate]?.forResult !== isResult)
      currentAITemplate = isResult ? "review" : "general";
    for (const [key, tpl] of Object.entries(templates)) {
      if (tpl.forResult !== isResult) continue;

      const btn = document.createElement("button");
      btn.className = "ai-tpl-btn" + (key === currentAITemplate ? " active" : "");
      btn.dataset.template = key;

      // Pro-only badge
      if (!tpl.free) {
        btn.innerHTML = `${tpl.label} <span class="pro-badge">PRO</span>`;
        if (!isPro) btn.classList.add("ai-tpl-locked");
      } else {
        btn.textContent = tpl.label;
      }

      btn.addEventListener("click", async () => {
        // Pro-only check
        if (!tpl.free && !isPro) {
          track("pro_template_locked_click", { template: key });
          showUpgradeCard({ kind: "template", label: tpl.label });
          return;
        }
        hideUpgradeCard();
        track("ai_template_select", { template: key, pro: isPro });

        chrome.storage.local.set({lastTemplate:key});
        // Select this template
        aiTemplateOptions.querySelectorAll(".ai-tpl-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentAITemplate = key;

        // Re-format if data already extracted
        if (extractedData) {
          formattedOutput = formatData(extractedData, currentFormat);
          showPreview(formattedOutput);
        }
      });

      aiTemplateOptions.appendChild(btn);
    }
  }

  // --- Extract Button ---
  function setupExtractButton() {
    btnExtract.addEventListener("click", async () => {
      setLoading(tr("データを抽出中...", "Reading race data…"));
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });

        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            if (typeof window.__jraExtractData === "function") {
              return window.__jraExtractData();
            }
            return null;
          },
        });

        const data = results?.[0]?.result;

        if (data && data.horses && data.horses.length > 0) {
          extractedData = data;
          refreshOutput();
          track("extract_success", { horseCount: data.horses.length });
          showExtractSuccess(data);
        } else {
          showExtractError(tr("データを取得できませんでした。ページを再読み込みしてお試しください。", "No data found. Reload the page and try again."));
        }
      } catch (err) {
        showExtractError(tr("抽出エラー: ", "Extraction error: ") + err.message);
      }
    });
  }

  function showExtractSuccess(data) {
    statusBanner.className = "status-banner supported";
    statusText.textContent = tr("抽出完了", "Race data ready");
    btnExtract.disabled = false;

    // Show race summary
    if (data.raceInfo) {
      raceName.textContent = data.raceInfo.raceName || tr("レース名不明", "Unknown race");
      const details = [
        data.raceInfo.date,
        data.raceInfo.track,
        data.raceInfo.raceNumber,
        data.raceInfo.distance,
        data.raceInfo.surface,
        data.raceInfo.raceClass,
      ]
        .filter(Boolean)
        .join(" / ");
      raceDetail.textContent = details;
      horseCount.textContent = `${data.horses.length} ${tr("頭","runners")}`;
      raceSummary.classList.add("visible");
    }

    btnCopy.classList.add("visible");
    if (btnCollect) btnCollect.style.display = "block";
    showPendingDrawNotice(data);
    saveHistory(data);
  }

  // 枠順・出走馬が未確定の出馬表は、馬番・斤量・馬体重が空のまま出る。
  // 説明が無いと「壊れている」と受け取られて削除される（アンインストール対策・v1.5）。
  function showPendingDrawNotice(data) {
    const old = document.getElementById("pendingDrawNotice");
    if (old) old.remove();
    const horses = (data && data.horses) || [];
    if (!horses.length || (data.raceInfo && data.raceInfo.isResult)) return;
    const noNumber = horses.filter((h) => !h.horseNumber).length;
    if (noNumber < horses.length * 0.8) return; // 大半が未採番のときだけ
    const el = document.createElement("div");
    el.id = "pendingDrawNotice";
    el.className = "pending-notice";
    el.textContent =
      tr("⚠️ このレースはまだ枠順・出走馬が確定していません。馬番・斤量・馬体重は確定後（前日〜当日）に取得できます。", "Draw pending. Check back later for numbers and weights.");
    raceSummary.parentNode.insertBefore(el, raceSummary.nextSibling);
    track("pending_draw_notice");
  }

  function showExtractError(msg) {
    statusBanner.className = "status-banner unsupported";
    statusText.textContent = msg;
    btnExtract.disabled = false;
  }

  // --- Copy Button ---
  function setupCopyButton() {
    btnCopy.addEventListener("click", async () => {
      if (!formattedOutput) return;

      // AI 形式のとき、コピー後に「貼り付けが必要」と伝える補足ラベルを用意
      const isAiFormat = currentFormat === "ai";
      if (isAiFormat && !isPro && !(await checkAndIncrementAiUsage())) return;
      const copiedLabel = isAiFormat
        ? tr("コピー完了！ ChatGPT/Claude に貼り付けてください", "Copied. Paste into ChatGPT or Claude.")
        : tr("コピーしました!", "Copied!");

      try {
        await navigator.clipboard.writeText(formattedOutput);
        track("copy_success", { format: currentFormat });
        btnCopy.textContent = copiedLabel;
        btnCopy.classList.add("copied");
        setTimeout(() => {
          btnCopy.textContent = tr("クリップボードにコピー", "Copy to clipboard");
          btnCopy.classList.remove("copied");
        }, 2000);
      } catch {
        const textarea = document.createElement("textarea");
        textarea.value = formattedOutput;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        track("copy_success", { format: currentFormat });
        btnCopy.textContent = copiedLabel;
        btnCopy.classList.add("copied");
        setTimeout(() => {
          btnCopy.textContent = tr("クリップボードにコピー", "Copy to clipboard");
          btnCopy.classList.remove("copied");
        }, 2000);
      }
    });
  }

  // --- CSV Download Button ---
  function setupDownloadCsvButton() {
    btnDownloadCsv.addEventListener("click", () => {
      if (!formattedOutput) return;
      const ri = extractedData?.raceInfo || {};
      const raceName = ri.raceName || "race";
      const date = ri.date ? ri.date.replace(/\//g, "-") : new Date().toISOString().slice(0, 10);
      const filename = `${date}_${raceName}.csv`;
      const blob = new Blob(["﻿" + formattedOutput], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      chrome.downloads.download(
        {
          url,
          filename,
          saveAs: true,
        },
        () => {
          URL.revokeObjectURL(url);
        }
      );
    });
  }

  // ============================================
  // Multi-race Collection (v1.4 / Pro)
  //   ユーザーが開いた各レースを端末内(chrome.storage.local)に貯めて一括出力。
  //   自動取得は一切しない＝「見ているページの DOM」のみが対象（privacy/規約の足場を維持）。
  // ============================================
  const COLLECTION_KEY = "collectedRaces";

  function raceKey(data) {
    const ri = (data && data.raceInfo) || {};
    return [ri.date, ri.track, ri.raceNumber, ri.raceName].filter(Boolean).join("|");
  }

  function raceLabel(data) {
    const ri = (data && data.raceInfo) || {};
    const head = [ri.track, ri.raceNumber].filter(Boolean).join(" ");
    return (head ? head + " " : "") + (ri.raceName || "レース");
  }

  async function loadCollection() {
    try {
      const r = await chrome.storage.local.get([COLLECTION_KEY]);
      return Array.isArray(r[COLLECTION_KEY]) ? r[COLLECTION_KEY] : [];
    } catch {
      return [];
    }
  }

  async function saveCollection(list) {
    try {
      await chrome.storage.local.set({ [COLLECTION_KEY]: list });
    } catch (e) {}
  }

  let _collectOrigHTML = null;
  function flashCollect(msg) {
    if (!btnCollect) return;
    // 連打してもフラッシュ中の文言を保存しないよう、原文は最初の 1 回だけキャプチャ。
    if (_collectOrigHTML === null) _collectOrigHTML = btnCollect.innerHTML;
    btnCollect.textContent = msg;
    clearTimeout(flashCollect._t);
    flashCollect._t = setTimeout(() => {
      btnCollect.innerHTML = _collectOrigHTML;
      _collectOrigHTML = null;
    }, 1500);
  }

  async function addToCollection(data) {
    const list = await loadCollection();
    const key = raceKey(data);
    // raceInfo 欠損で key が空のときは dedupe を諦める（別レース誤判定を防ぐ）。
    if (key && list.some((d) => raceKey(d) === key)) {
      flashCollect(tr("このレースは収集済みです", "Already in collection"));
      return;
    }
    list.push(data);
    await saveCollection(list);
    track("collect_add", { count: list.length });
    flashCollect(tr("追加しました","Added") + " (" + list.length + ")");
    renderCollection(list);
  }

  async function clearCollection() {
    await saveCollection([]);
    renderCollection([]);
  }

  function renderCollection(list) {
    if (!collectionSection) return;
    if (!list || list.length === 0) {
      collectionSection.style.display = "none";
      return;
    }
    collectionSection.style.display = "block";
    collectionCount.textContent = String(list.length);
    collectionList.innerHTML = "";
    list.forEach((data, i) => {
      const row = document.createElement("div");
      row.className = "collection-item";
      const span = document.createElement("span");
      span.className = "collection-item-name";
      span.textContent = raceLabel(data);
      const del = document.createElement("button");
      del.className = "collection-item-del";
      del.textContent = "×";
      del.title = tr("削除", "Remove");
      del.addEventListener("click", async () => {
        const cur = await loadCollection();
        const k = raceKey(data);
        const next = k
          ? cur.filter((d) => raceKey(d) !== k)
          : cur.filter((_, idx) => idx !== i);
        await saveCollection(next);
        renderCollection(next);
      });
      row.appendChild(span);
      row.appendChild(del);
      collectionList.appendChild(row);
    });
  }

  // 複数レースを 1 つの出力に結合。
  function buildCombined(list, format) {
    if (format === "json" && isPro)
      return JSON.stringify(list.map(data => RaceExport.json(data, prefs)), null, 2);
    if (format === "ai" && (prefs.en || currentAITemplate === "custom"))
      return list.map(formatAI).join("\n\n---\n\n");
    if (format === "csv") {
      // Excel を壊さないよう "---" 区切りは使わない（各レースは先頭に # ヘッダ行を持つ）。
      return list.map((d) => formatData(d, "csv")).join("\n\n");
    }
    if (format === "ai") {
      // 出馬表のみを比較対象に（結果レースが混ざっても破綻しないよう除外）。
      const cards = list.filter((d) => !(d.raceInfo && d.raceInfo.isResult));
      const races = cards.length ? cards : list;
      let out =
        "以下は複数レースの出馬表データです。各レースの 1 番人気（軸候補）を、次の消去法チェックリストで機械的に評価してください。\n" +
        "・1 番人気か／確定単勝が 1.5〜2.0 倍か／途中から 30% 以上下落していないか／2 クラス以上の昇級戦でないか。\n" +
        "1 つでも欠ければそのレースは「見送り」。**条件を満たすレースが 1 つも無ければ、正直に『本日は全て見送り』と答えてください（無理に 1 頭選ばない）。**\n\n" +
        "出力形式：\n" +
        "1) レースごとに ○/× のチェック結果を 1 行で\n" +
        "2) 最後に『今日の 1 本：◯◯（レース名・馬名）』または『本日は見送り』を、理由 3 行で\n\n";
      races.forEach((data, i) => {
        const ri = data.raceInfo || {};
        out += "\n=== レース" + (i + 1) + "：" + (ri.date ? ri.date + " " : "") + raceLabel(data) + " ===\n";
        out += formatMarkdown(data) + "\n";
      });
      out +=
        "\n※これは判断の補助であり、的中を保証するものではありません。地方競馬では 1 番人気でも約 4 割は勝ちません。\n";
      return out;
    }
    return list.map((d) => formatData(d, format)).join("\n\n---\n\n");
  }

  function setupCollectionUI() {
    if (btnCollect) {
      btnCollect.addEventListener("click", async () => {
        if (!extractedData) return;
        // Free は 2 レースまで"体験"できる。3 レース目でロック（価値を見せてからペイウォール）。
        const cur = await loadCollection();
        if (!isPro && cur.length >= 2) {
          track("pro_locked_click", { kind: "collection" });
          showUpgradeCard({ kind: "collection" });
          return;
        }
        await addToCollection(extractedData);
      });
    }
    if (btnCollectionClear) {
      btnCollectionClear.addEventListener("click", () => clearCollection());
    }
    if (btnCollectionExport) {
      btnCollectionExport.addEventListener("click", async () => {
        const list = await loadCollection();
        if (!list.length) return;
        // 一括出力は Pro 機能（裏口封鎖）。Free は収集の体験まで、出力でロック。
        if (!isPro) {
          track("pro_locked_click", { kind: "collection_export" });
          showUpgradeCard({ kind: "collection" });
          return;
        }
        const out = buildCombined(list, currentFormat);
        try {
          await navigator.clipboard.writeText(out);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = out;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        track("collection_export", { count: list.length, format: currentFormat });
        const orig = btnCollectionExport.textContent;
        btnCollectionExport.textContent =
          currentFormat === "ai"
            ? tr("コピー完了！ ChatGPT/Claude に貼り付け", "Copied. Paste into your AI chat.")
            : list.length + tr(" レースをコピーしました！"," races copied");
        btnCollectionExport.classList.add("copied");
        setTimeout(() => {
          btnCollectionExport.textContent = orig;
          btnCollectionExport.classList.remove("copied");
        }, 2000);
      });
    }
  }

  // --- Preview ---
  function showPreview(text) {
    previewBox.textContent = text;
    const lines = text.split("\n").length;
    const chars = text.length;
    previewMeta.textContent = `${lines} ${tr("行","lines")} / ${chars.toLocaleString()} ${tr("文字","chars")}`;
    previewSection.classList.add("visible");
  }

  // ============================================
  // Data Formatting
  // ============================================

  // ============================================
  // AI Prompt Templates
  // ============================================

  const AI_TEMPLATES = {
    // --- 出馬表用テンプレート ---
    general: {
      get label() { return tr("総合分析", "Overview"); },
      forResult: false,
      free: true,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.postTime ? ri.postTime + "発走 " : ""}${ri.track || ""} ${ri.surface || ""}${ri.distance || ""}${ri.direction ? "(" + ri.direction + ")" : ""} ${ri.headCount || ""}）の出馬表データです。\n` +
        `このデータを分析し、以下の観点から予想してください：\n` +
        `1. 各馬の能力評価（前走成績・クラス実績から）\n` +
        `2. 展開予想（脚質・枠順から）\n` +
        `3. 馬場適性\n` +
        `4. 推奨買い目（単勝・複勝・馬連）\n\n`,
    },
    // --- 判断エンジン（ブランドの核「買わない理由を探せ」・ Pro 看板）---
    checklist_verdict: {
      get label() { return tr("買う/見送り判定", "Checklist"); },
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.postTime ? ri.postTime + "発走 " : ""}${ri.track || ""} ${ri.surface || ""}${ri.distance || ""}${ri.direction ? "(" + ri.direction + ")" : ""} ${ri.headCount || ""}）の出馬表データです。\n` +
        `このツールの思想は「買う馬を探す」のではなく「買わない理由を探す」。\n` +
        `下のチェックリストで 1 番人気（軸候補）を機械的に評価し、最後に結論を 1 つ出してください。\n` +
        `※必勝法ではありません。規律で危ない馬券を見送るためのフィルターです。\n\n` +
        `■ 絶対条件（ 1 つでも × なら結論は必ず「見送り」）\n` +
        `1. 1 番人気か（前日〜当日で人気の入れ替わりがない）\n` +
        `2. 確定単勝オッズが 1.5 〜 2.0 倍に収まるか（ 1.4 倍以下は妙味なし／ 2.1 倍以上は断然軸でない）\n` +
        `3. 途中オッズから 30% 以上の急落がないか（急落は危険サイン）\n` +
        `4. 2 クラス以上の昇級戦でないか\n\n` +
        `■ 強い条件（複数 × なら「見送り」、 1 つ × は「警戒」）\n` +
        `5. 連対率 60% 以上、または直近 5 走で 3 勝以上か\n` +
        `6. 当該コース・距離で好走歴があるか\n` +
        `7. 前走大敗（ 5 着以下）からの巻き返し狙いでないか\n\n` +
        `■ 出力フォーマット\n` +
        `- 各条件を ○ / × / 不明 で判定（データに無い項目は「不明」とし、推測で ○ にしない）\n` +
        `- 総合判定：【買う】/【警戒】/【見送り】 を必ず 1 つ\n` +
        `- 判定理由を 3 行以内で\n` +
        `- 「警戒」「見送り」の場合は "買わない理由" を具体的に明記\n` +
        `- 確定オッズがデータに無い場合は「オッズ確定後に再評価」と明記する\n` +
        `- 出力の最後に必ず次の一文をそのまま添える：\n` +
        `  「※これは"買っていい条件を満たすか"の判定であり、的中保証ではありません。 1 番人気 1.5-2.0 倍でも約 4 割は飛びます。最終判断は自己責任で。」\n\n`,
    },
    pace: {
      get label() { return tr("展開予想", "Pace"); },
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.postTime ? ri.postTime + "発走 " : ""}${ri.track || ""} ${ri.surface || ""}${ri.distance || ""}${ri.direction ? "(" + ri.direction + ")" : ""} ${ri.headCount || ""}）の出馬表データです。\n` +
        `展開予想に特化して分析してください：\n` +
        `1. 各馬の脚質（逃げ・先行・差し・追込）を分類\n` +
        `2. テンの速い馬（逃げ・先行馬）を特定し、ペースを予測（ハイペース/ミドル/スロー）\n` +
        `3. 枠順の有利不利（内枠先行有利か、外枠差し有利か）\n` +
        `4. 展開が向く馬と向かない馬を明確に分類\n` +
        `5. 展開を踏まえた推奨馬を 3 頭ピックアップ\n\n`,
    },
    longshot: {
      get label() { return tr("穴馬発掘", "Longshots"); },
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.postTime ? ri.postTime + "発走 " : ""}${ri.track || ""} ${ri.surface || ""}${ri.distance || ""}${ri.direction ? "(" + ri.direction + ")" : ""} ${ri.headCount || ""}）の出馬表データです。\n` +
        `穴馬発掘に特化して分析してください：\n` +
        `1. 単勝オッズ 10 倍以上の馬の中から、実力とオッズに乖離がある馬を特定\n` +
        `2. 人気薄でも好走できる根拠（コース適性、距離実績、騎手力、斤量恩恵など）を具体的に示す\n` +
        `3. 人気馬の死角（過剰人気の根拠）があれば指摘\n` +
        `4. 穴馬を軸にした馬券戦略（単勝・複勝・ワイドなど低リスク馬券）を提案\n\n`,
    },
    blood: {
      get label() { return tr("血統分析", "Pedigree"); },
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.postTime ? ri.postTime + "発走 " : ""}${ri.track || ""} ${ri.surface || ""}${ri.distance || ""}${ri.direction ? "(" + ri.direction + ")" : ""} ${ri.headCount || ""}）の出馬表データです。\n` +
        `血統分析に特化して予想してください：\n` +
        `1. 各馬の父・母父から距離適性を評価（短距離型/中距離型/長距離型）\n` +
        `2. 馬場適性を血統から推定（芝向き/ダート向き、重馬場適性）\n` +
        `3. コース適性（${ri.track || ""}${ri.distance || ""}に合う血統パターン）\n` +
        `4. 血統的に過小評価されている馬がいれば指摘\n` +
        `5. 血統面から推奨する馬を 3 頭ピックアップ\n\n`,
    },
    bias: {
      get label() { return tr("馬場バイアス", "Track bias"); },
      forResult: false,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.postTime ? ri.postTime + "発走 " : ""}${ri.track || ""} ${ri.surface || ""}${ri.distance || ""}${ri.direction ? "(" + ri.direction + ")" : ""} ${ri.headCount || ""}）の出馬表データです。\n` +
        `馬場バイアスを考慮して分析してください：\n` +
        `1. ${ri.track || ""}${ri.surface || ""}${ri.distance || ""}のコース形態（直線の長さ、コーナー数、坂の有無）\n` +
        `2. 想定される馬場バイアス（内有利/外有利、前有利/差し有利）\n` +
        `3. 各馬の枠順と脚質がバイアスに合うかを評価\n` +
        `4. バイアスが向く馬と向かない馬を分類\n` +
        `5. 馬場バイアスを最大限活かせる馬を 3 頭推奨\n\n`,
    },
    // --- レース結果用テンプレート ---
    review: {
      get label() { return tr("レース回顧", "Review"); },
      forResult: true,
      free: true,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.postTime ? ri.postTime + "発走 " : ""}${ri.track || ""} ${ri.surface || ""}${ri.distance || ""}${ri.direction ? "(" + ri.direction + ")" : ""} ${ri.headCount || ""}）のレース結果データです。\n` +
        `このデータを分析し、以下の観点からレース回顧を行ってください：\n` +
        `1. 勝ち馬の評価（ペース、展開利、能力評価）\n` +
        `2. 各馬の次走への展望\n` +
        `3. 上がり 3F と通過順からの脚質分析\n` +
        `4. 次走で狙える馬のピックアップ\n\n`,
    },
    nextrun: {
      get label() { return tr("次走注目馬", "Watchlist"); },
      forResult: true,
      free: false,
      prompt: (ri) =>
        `以下は${ri.raceName || "レース"}（${ri.date || ""} ${ri.postTime ? ri.postTime + "発走 " : ""}${ri.track || ""} ${ri.surface || ""}${ri.distance || ""}${ri.direction ? "(" + ri.direction + ")" : ""} ${ri.headCount || ""}）のレース結果データです。\n` +
        `次走で狙える馬の発掘に特化して分析してください：\n` +
        `1. 不利や展開負けで実力を出し切れなかった馬を特定（通過順と上がり 3F に注目）\n` +
        `2. 上がり 3F 上位なのに着順が悪い馬（差し届かず・出遅れなど）をリストアップ\n` +
        `3. クラス昇級初戦で経験不足だった馬（次走同クラスで巻き返す可能性）\n` +
        `4. 各注目馬について、次走で好走するための条件（距離・コース・馬場）を具体的に提示\n\n`,
    },
  };

  // Current AI template selection
  let currentAITemplate = "general";

  function formatData(data, format) {
    if (!isPro && ["csv","json"].includes(format)) return formatMarkdown(data);
    switch (format) {
      case "json":
        return JSON.stringify(RaceExport.json(data, prefs), null, 2);
      case "markdown":
        return formatMarkdown(data);
      case "csv":
        return formatCSV(data);
      case "ai":
        return formatAI(data);
      default:
        return formatMarkdown(data);
    }
  }

  // --- Markdown Table ---
  function formatMarkdown(data) {
    const ri = data.raceInfo || {};
    const isResult = !!ri.isResult;
    const pro = isPro;
    let output = "";

    // Race header
    output += `## ${ri.raceName || "レース"}\n\n`;
    // 発走時刻・頭数・回り・開催日次は予想の判断材料なので必ず入れる
    const meta = [
      ri.date,
      ri.postTime ? `${ri.postTime} ${tr("発走","start")}` : "",
      [ri.track, ri.meeting].filter(Boolean).join(" "),
      ([ri.surface, ri.distance].filter(Boolean).join("") || "") +
        (ri.direction ? `(${ri.direction})` : ""),
      ri.condition ? `${tr("馬場","Going")}:${ri.condition}` : "",
      ri.raceClass,
      ri.headCount,
    ]
      .filter(Boolean)
      .join(" | ");
    if (meta) output += `**${meta}**\n\n`;
    if (ri.prize) output += `${tr("本賞金","Prize")}: ${ri.prize}\n\n`;

    output += RaceExport.table(data, pro, prefs);

    // Pedigree (Pro only)
    if (pro && data.horses.some((h) => h.sire || h.dam || h.damSire)) {
      output += prefs.en ? "\n### Pedigree\n" : `\n### 血統\n\n`;
      output += prefs.en ? "| Horse No. | Horse | Sire | Dam | Damsire |\n" : `| 馬番 | 馬名 | 父 | 母 | 母父 |\n`;
      output += `| --- | --- | --- | --- | --- |\n`;
      for (const h of data.horses) {
        output += `| ${h.horseNumber || ""} | ${h.horseName || ""} | ${h.sire || "-"} | ${h.dam || "-"} | ${h.damSire || "-"} |\n`;
      }
    }

    // Previous races (Pro only, JRA)
    if (pro && data.horses.some((h) => h.prevResults && h.prevResults.length > 0)) {
      output += prefs.en ? "\n### Previous races\n" : `\n### 前走成績\n\n`;
      output += prefs.en ? "| Horse No. | Horse | Last | 2 back | 3 back | 4 back |\n" : `| 馬番 | 馬名 | 前走 | 2 走前 | 3 走前 | 4 走前 |\n`;
      output += `| --- | --- | --- | --- | --- | --- |\n`;
      for (const h of data.horses) {
        const pr = h.prevResults || [];
        const cols = [h.horseNumber || "", h.horseName || ""];
        for (let i = 0; i < 4; i++) {
          cols.push(pr[i] ? `${pr[i].rank || ""}${tr("着","")} ${pr[i].raceName || ""}` : "-");
        }
        output += `| ${cols.join(" | ")} |\n`;
      }
    }

    return output;
  }

  // --- CSV ---
  function formatCSV(data) {
    const r = data.raceInfo || {};
    const meta = ["# " + (r.raceName || tr("レース","Race")), r.date, r.postTime, r.track,
      r.meeting, r.distance, r.surface, r.direction, r.condition, r.raceClass, r.headCount];
    return RaceExport.csvLine(meta) + "\n" + RaceExport.table(data, true, prefs, true);
  }

  // --- AI Analysis Prompt ---
  function formatAI(data) {
    const ri = data.raceInfo || {};
    const isResult = !!ri.isResult;
    if (isPro && prefs.prompt && currentAITemplate === "custom")
      return prefs.prompt + "\n\n" + formatMarkdown(data);
    const tpl = AI_TEMPLATES[currentAITemplate];
    const key = tpl && tpl.forResult === isResult && (tpl.free || isPro)
      ? currentAITemplate : (isResult ? "review" : "general");
    let output = prefs.en
      ? englishPrompts[key] + " Use only the supplied data. Flag missing information. Answer in English.\n\n"
      : AI_TEMPLATES[key].prompt(ri);
    output += formatMarkdown(data);

    return output;
  }

  // ============================================
  // History (抽出履歴 — 最大 HISTORY_MAX 件)
  // ============================================

  async function saveHistory(data) {
    try {
      const ri = data.raceInfo || {};
      const entry = {
        id: Date.now(),
        raceName: ri.raceName || tr("レース名不明", "Unknown race"),
        track: ri.track || "",
        raceNumber: ri.raceNumber || "",
        date: ri.date || "",
        horseCount: data.horses.length,
        data: data,
      };

      const result = await chrome.storage.local.get(["extractHistory"]);
      const history = result.extractHistory || [];
      history.unshift(entry);
      if (history.length > HISTORY_MAX) history.splice(HISTORY_MAX);
      await chrome.storage.local.set({ extractHistory: history });
      await renderHistory();
    } catch {
      // storage unavailable
    }
  }

  async function renderHistory() {
    try {
      const result = await chrome.storage.local.get(["extractHistory"]);
      const history = result.extractHistory || [];
      if (history.length === 0) {
        historySection.style.display = "none";
        return;
      }

      historySection.style.display = "block";
      historyList.innerHTML = "";
      history.forEach((entry) => {
        const item = document.createElement("div");
        item.className = "history-item";

        const nameEl = document.createElement("span");
        nameEl.className = "history-item-name";
        nameEl.textContent = [entry.track, entry.raceNumber, entry.raceName]
          .filter(Boolean)
          .join(" ");

        const metaEl = document.createElement("span");
        metaEl.className = "history-item-meta";
        metaEl.textContent = `${entry.horseCount}${tr("頭"," runners")}`;

        item.appendChild(nameEl);
        item.appendChild(metaEl);

        item.addEventListener("click", () => {
          if (!entry.data) return;
          formatSection.style.display = "block";
          showExtractSuccessFromHistory(entry);
        });

        historyList.appendChild(item);
      });
    } catch {
      historySection.style.display = "none";
    }
  }

  function showExtractSuccessFromHistory(entry) {
    statusBanner.className = "status-banner supported";
    statusText.textContent = tr("履歴から復元", "Restored from history");
    if (getStarted) getStarted.style.display = "none";

    raceName.textContent = entry.raceName;
    const details = [entry.date, entry.track, entry.raceNumber]
      .filter(Boolean)
      .join(" / ");
    raceDetail.textContent = details;
    horseCount.textContent = `${entry.horseCount} ${tr("頭","runners")}`;
    raceSummary.classList.add("visible");
    // 履歴には全頭データ(entry.data)があるので復元し、コピー・収集を可能にする
    if (entry.data) {
      extractedData = entry.data;
      refreshOutput();
      showPendingDrawNotice(entry.data);
    }
    btnCopy.classList.add("visible");
    if (btnCollect) btnCollect.style.display = "block";
  }

  function setupHistoryUI() {
    btnClearHistory.addEventListener("click", async () => {
      await chrome.storage.local.remove(["extractHistory"]);
      await renderHistory();
    });
  }

  // ============================================
  // AI Usage Limit (Free 版 月次カウンター)
  // ============================================

  async function checkAndIncrementAiUsage() {
    try {
      const now = new Date();
      const monthKey = `${now.getFullYear()}-${now.getMonth() + 1}`;
      const result = await chrome.storage.local.get(["aiUsage"]);
      const usage = result.aiUsage || {};

      const count = usage[monthKey] || 0;

      if (count >= AI_FREE_LIMIT) {
        track("ai_limit_reached", { limit: AI_FREE_LIMIT });
        showAiLimitReached(count);
        return false;
      }

      usage[monthKey] = count + 1;
      await chrome.storage.local.set({ aiUsage: usage });
      updateAiUsageDisplay(usage[monthKey]);
      return true;
    } catch {
      return true; // storage エラー時は制限しない
    }
  }

  async function loadAiUsageDisplay() {
    try {
      const now = new Date();
      const monthKey = `${now.getFullYear()}-${now.getMonth() + 1}`;
      const result = await chrome.storage.local.get(["aiUsage"]);
      const usage = result.aiUsage || {};
      const count = usage[monthKey] || 0;
      updateAiUsageDisplay(count);
    } catch {
      // ignore
    }
  }

  function updateAiUsageDisplay(count) {
    // 既存の表示を削除
    document.querySelectorAll(".ai-usage-info").forEach((el) => el.remove());

    if (isPro) return;

    const info = document.createElement("div");
    info.className =
      "ai-usage-info" + (count >= AI_FREE_LIMIT ? " limit-reached" : "");

    if (count >= AI_FREE_LIMIT) {
      info.innerHTML = prefs.en ? 'Monthly limit reached. <a href="#" id="usageBuyLink">Upgrade</a>' : `今月の AI プロンプト上限（${AI_FREE_LIMIT}回）に達しました。<br><a href="#" id="usageBuyLink">Pro にアップグレード &rarr;</a>`;
      aiTemplateSection.appendChild(info);
      const link = info.querySelector("#usageBuyLink");
      if (link) {
        link.addEventListener("click", (e) => {
          e.preventDefault();
          showUpgradeCard({ kind: "limit" });
        });
      }
    } else {
      info.innerHTML = prefs.en ? `Copies this month: ${count} / ${AI_FREE_LIMIT}` : `今月の使用回数: <span class="usage-count">${count} / ${AI_FREE_LIMIT}</span> 回`;
      aiTemplateSection.appendChild(info);
    }
  }

  function showAiLimitReached(count) {
    updateAiUsageDisplay(count);
    showUpgradeCard({ kind: "limit" });
  }

  // --- Start ---
  init();
})();

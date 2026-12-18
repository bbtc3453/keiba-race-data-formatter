// Shared schema for the primary runners table. Source values stay in Japanese.
const RaceExport = (() => {
  const fields = {
    finishPosition: ["着順","Finish"], bracketNumber: ["枠番","Bracket"],
    horseNumber: ["馬番","Horse No."], horseName: ["馬名","Horse"],
    sexAge: ["性齢","Sex/Age"], weight: ["斤量","Weight carried"],
    jockey: ["騎手","Jockey"], trainer: ["調教師","Trainer"],
    bodyWeight: ["馬体重","Body weight"], odds: ["単勝オッズ","Win odds"],
    popularity: ["人気","Market rank"], time: ["タイム","Time"],
    margin: ["着差","Margin"], passage: ["通過順","Positions"], lastThreeF: ["上がり 3F","Final 3F"]
  };
  const base = ["bracketNumber","horseNumber","horseName","sexAge","weight","jockey"];
  function columns(result, pro, csv, hidden) {
    const keys = result
      ? ["finishPosition", ...base, "time", ...(pro ? ["margin","passage","lastThreeF"] : []),
         "odds","popularity", ...(pro ? ["bodyWeight"] : []), ...(csv ? ["trainer"] : [])]
      : [...base, ...(pro ? ["trainer","bodyWeight"] : []), "odds","popularity"];
    return keys.filter(k => !pro || k === "horseName" || !hidden.includes(k));
  }
  const short = { bracketNumber:"枠", odds:"単勝", passage:"通過", lastThreeF:"上がり" };
  function table(data, pro, prefs, csv = false) {
    const keys = columns(data.raceInfo?.isResult, pro, csv, prefs.hidden);
    const labels = keys.map(k => prefs.en ? fields[k][1] : (!csv && short[k]) || fields[k][0]);
    const rows = data.horses.map(h => keys.map(k => h[k] ?? ""));
    if (csv) return [labels,...rows].map(csvLine).join("\n") + "\n";
    return [labels, keys.map(() => "---"), ...rows].map(row =>
      "| " + row.map(v => String(v).replaceAll("|", "\\|").replace(/[\r\n]+/g," ")).join(" | ") + " |\n"
    ).join("");
  }
  function csvLine(row) {
    return row.map(value => {
      const s = String(value ?? "");
      return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"','""') + '"' : s;
    }).join(",");
  }
  function json(data, prefs) {
    const keys = columns(data.raceInfo?.isResult, true, true, prefs.hidden);
    return {raceInfo: data.raceInfo || {}, horses: data.horses.map(h =>
      Object.fromEntries(keys.map(k => [k,h[k] ?? null])))};
  }
  return {fields, table, csvLine, json};
})();

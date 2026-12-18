const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const dir = path.resolve(process.argv[2] || path.join(__dirname, ".."));
(async () => {
  const timer = setTimeout(() => process.exit(2), 120000);
  const ctx = await chromium.launchPersistentContext("", {
    channel:"chromium", headless:true, offline:true,
    args:["--disable-extensions-except="+dir,"--load-extension="+dir]
  });
  try {
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", e => {errors.push(e.message); console.error(e.message);});
    p.setDefaultTimeout(3000);
    await p.goto("file://"+__dirname+"/test.html");
    assert.equal(await p.innerText("#failCount"), "0");
    console.log("Legacy fixtures passed", await p.innerText("#passCount"));
    const fixture = await ctx.newPage();
    // Intercept all requests so these parsers never depend on a live race.
    for (const host of ["race.netkeiba.com", "nar.netkeiba.com", "www.jra.go.jp"]) {
      const jra = host.startsWith("www");
      const url = "https://" + host + (jra ? "/JRADB/accessS.html" : "/race/shutuba.html");
      const row = '<td class="Waku">1</td><td class="Umaban">1</td><td>1</td>' +
        '<td class="HorseInfo"><a>Fixture</a></td><td>3</td><td>56</td>' + "<td></td>".repeat(8);
      await fixture.route(url, route => route.fulfill({contentType:"text/html",
        body:'<table class="RaceTable01"><tr class="HorseList">'+row+'</tr></table>'}));
      await fixture.goto(url);
      await fixture.addScriptTag({path:path.join(dir,jra ? "content-jra.js" : "content-netkeiba.js")});
      const result = await fixture.evaluate(() => window.__jraExtractData());
      assert.equal(result.horses[0]?.horseName, "Fixture", host);
    }
    await fixture.close();
    console.log("Offline page parsers passed");
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
    const url = new URL("popup.html",sw.url()).href;
    await p.goto(url);
    await p.waitForSelector(".version");
    assert.equal(await p.innerText(".version"),"v1.6.0");
    const horses = [{horseName:"馬, A",horseNumber:"1",jockey:"Jo",margin:"",trainer:"K"}];
    const history = [false,true].map(isResult=>({raceName:"Demo",horseCount:1,
      data:{raceInfo:{raceName:"Demo",isResult},horses}}));
    const seed = data => p.evaluate(d=>chrome.storage.local.set(d), data);
    const race = async i => {await p.locator(".history-item").nth(i).click();};
    const format = f => p.click('[data-format="'+f+'"]');
    const preview = () => p.textContent("#previewBox");
    await seed({language:"ja",extractHistory:history});
    await p.reload();
    await race(1);
    assert(await p.isHidden("#getStarted"));
    assert(await p.isDisabled("#btnExtract"));
    assert.match(await preview(),/着順/);
    await format("json");
    console.log("JSON");
    await p.waitForSelector("#upgradeCard");
    assert.match(await p.innerText("#upgradeCard"),/14.99/);
    await p.selectOption("#language","en");
    await p.waitForFunction(()=>document.documentElement.lang==="en");
    await race(0);
    assert.match(await preview(),/Horse No\./);
    await format("ai");
    assert.match(await preview(),/Answer in English/);
    console.log("Free, history, language, Pro gate passed");
    await seed({isPro:true,licenseKey:"test-only"});
    await p.reload();
    await race(1);
    await format("markdown");
    console.log("Markdown");
    assert.deepEqual((await preview()).split("\n").filter(l=>l.startsWith("|")).map(l=>l.split("|").length-2),[14,14,14]);
    await format("csv");
    console.log("CSV");
    assert.match(await preview(),/"馬, A"/);
    assert(await p.isVisible("#btnDownloadCsv"));
    await p.click("#prefs summary");
    await p.uncheck('[value="jockey"]');
    await p.fill("#instructions","Use only this race.");
    await p.click("#savePrefs");
    await p.waitForSelector("#saveStatus:not(:empty)");
    await p.click("#prefs summary");
    await format("json");
    console.log("JSON");
    const runner = JSON.parse(await preview()).horses[0];
    assert.equal(runner.horseName,"馬, A");
    assert(!("jockey" in runner));
    await p.reload();
    await race(0);
    assert.deepEqual(JSON.parse(await preview()).horses[0].trainer,"K");
    await format("ai");
    await p.click('[data-template="custom"]');
    assert.match(await preview(),/^Use only this race/);
    await p.click("#btnDeactivate");
    console.log("Deactivate");
    await p.waitForSelector("#licenseFree");
    await format("ai");
    assert.doesNotMatch(await preview(),/Use only this race/);
    assert.deepEqual(errors,[]);
    console.log("Pro, CSV, JSON, prompts, settings, deactivation passed");
  } finally {await ctx.close();clearTimeout(timer);}
})().catch(e=>{console.error(e);process.exitCode=1;});

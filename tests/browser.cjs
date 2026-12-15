// Run on a disposable DEMO=true instance. Creates one fictional patient per run.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const portable = Boolean(process.env.PORTABLE_DEMO);
let base = process.env.CARESYNC_URL || "http://localhost:8080";
const captures = process.env.CAPTURES;
const code = "WEB" + Date.now().toString().slice(-9);
const day = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  let server;
  if (portable && !process.env.CARESYNC_URL) {
    const doc = fs.readFileSync(path.resolve(__dirname, "../docs/index.html"));
    server = require("node:http").createServer((req, res) => {
      if (req.url !== "/") {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(doc);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = "http://127.0.0.1:" + server.address().port + "/";
  }
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  const at = (s) => p.locator(s).first();
  const click = (s) => at(s).click();
  const act = (a) => click('[data-do="' + a + '"]');
  const fill = (k, v) => at('[name="' + k + '"]').fill(v);
  const select = (k, v) => at('[name="' + k + '"]').selectOption(v);
  const see = (s) => at(s).waitFor({ state: "visible" });
  const submit = () => click('#modal [type="submit"]');
  async function capture(name) {
    if (!captures) return;
    fs.mkdirSync(captures, { recursive: true });
    await p.mouse.move(1, 1);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(captures, name + ".png") });
  }
  try {
    if (!portable) {
      const check = await p.request.get(base + "/api/csrf");
      assert.equal((await check.json()).demo, true, "Use an isolated demo instance");
    }
    await p.goto(base);
    if (
      new URL(base).hostname === "rawcdn.githack.com" &&
      (await p.getByText("Open the page", { exact: true }).isVisible())
    ) {
      await p.getByText("Open the page", { exact: true }).click();
    }
    await see("#login");
    await capture("login");
    await click('[data-id="signup"]');
    await see("#signup");
    await capture("signup");
    await p.setViewportSize({ width: 360, height: 800 });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await capture("signup-mobile");
    await p.setViewportSize({ width: 1440, height: 1000 });
    const account = code.toLowerCase();
    const secret = "fictional-" + code;
    for (const [k, v] of Object.entries({
      username: account,
      password: secret,
      fullName: "Robin Tester",
      email: "fictional@example.org",
      phone: "1234567890",
      confirmPassword: secret + "x",
    }))
      await fill(k, v);
    await select("role", "STAFF");
    await click("#signup button[type=submit]");
    await see(".form-error:has-text('do not match')");
    await fill("confirmPassword", secret);
    await click("#signup button[type=submit]");
    await see("#login");
    await fill("password", secret);
    await click("#login button[type=submit]");
    await see("#profile b:text-is('Robin Tester')");
    await act("profile");
    await act("logout");
    await see("#login");
    await act("fill-login");
    await click("#login button[type=submit]");
    await see("#plot svg");
    assert.equal(await at("#profile b").innerText(), "Dr. Nivas Puli");
    await capture("dashboard");
    for (const w of [320, 375, 390, 768, 1024, 1280, 1440]) {
      await p.setViewportSize({ width: w, height: w === 390 ? 844 : 1000 });
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        "Page overflow at " + w,
      );
      if (w === 390) await capture("mobile");
    }
    await at("#period").selectOption("14");
    await p.waitForFunction(() => document.querySelectorAll("#plot circle").length === 42);
    await act("series");
    assert.equal(await p.locator("#plot circle").count(), 28);
    await act("alerts");
    await see("#modal .matches");
    await act("close");
    await click('[data-nav="patients"]');
    await see(".patients tbody");
    await click('[data-do="page"][data-id="1"]');
    await see('.pager [data-id="-1"]:enabled');
    await act("register");
    await fill("code", code);
    await fill("name", "Robin Example");
    await select("age", "[60-70)");
    await select("gender", "Female");
    await submit();
    await see("h1:text-is('Robin Example')");
    await act("edit");
    await fill("name", "Robin Demo");
    await submit();
    await see("h1:text-is('Robin Demo')");
    await act("new");
    await see('[name="days"]');
    await act("example");
    await select("urgent", "Yes");
    assert(await at('#modal [type="submit"]').isDisabled());
    await select("urgent", "No");
    await fill("discharge", day(-35));
    await submit();
    await see(".score");
    assert.match(await at(".score").innerText(), /18\.9%/);
    const id = p.url().split("/").at(-1);
    if (captures) await p.waitForSelector("#toast:not(.show)", { state: "attached" });
    await capture("assessment");
    await see('.care-guide:has-text("Robin Demo")');
    assert.equal(await p.locator(".care-steps article").count(), 3);
    await act("ask");
    await see(".assistant");
    await fill("question", "What can I eat for breakfast?");
    await submit();
    await see(".reply:has-text('dietitian')");
    await capture("assistant");
    await click('.topics [data-id="risk"]');
    await see(".reply:has-text('18.9%')");
    await fill("question", "Can I increase my insulin dose?");
    await submit();
    await see(".reply.warning:has-text('pharmacist')");
    await fill("question", "I have chest pain");
    await submit();
    await see(".reply.warning:has-text('emergency services now')");
    await fill("question", "<img src=x> unknown");
    await submit();
    assert.equal(await p.locator("#conversation img").count(), 0);
    await see(".reply:has-text('match that question')");
    await act("close");
    await p.setViewportSize({ width: 375, height: 812 });
    await act("ask");
    await click('.topics [data-id="glucose"]');
    await see(".reply:has-text('personal glucose range')");
    assert.equal(await p.locator("#conversation .question").count(), 1);
    assert(
      await p.evaluate(() =>
        [document.documentElement, document.querySelector("#modal")].every(
          (el) => el.scrollWidth <= el.clientWidth,
        ),
      ),
    );
    await capture("assistant-mobile");
    await click('#modal [data-do="handout"]');
    assert.equal(await p.locator("#handout article").count(), 11);
    await see("#handout .warning");
    await p.setViewportSize({ width: 1440, height: 1000 });
    await capture("handout");
    await p.emulateMedia({ media: "print" });
    assert(!(await at("#app").isVisible()));
    assert(await at("#handout").isVisible());
    if (captures)
      await p.pdf({
        path: path.join(captures, "handout.pdf"),
        format: "A4",
        margin: { top: "12mm", bottom: "12mm", left: "12mm", right: "12mm" },
      });
    await p.emulateMedia({ media: "screen" });
    await act("close");
    await act("schedule");
    await fill("dueAt", day(5));
    await submit();
    await see(".task-info span");
    await act("approve");
    await see('[data-do="complete"]');
    await act("complete");
    await see(".task .COMPLETED");
    await act("review");
    await select("disposition", "FURTHER_ASSESSMENT");
    await fill("notes", "Fictional review <test>");
    await submit();
    await see(".record");
    assert.match(await at(".record p").innerText(), /<test>/);
    await see(".care-guide:has-text('still needs assessment')");
    await act("outcome");
    await select("earlyReadmission", "No");
    await fill("observedAt", day());
    await submit();
    await see("p:has-text('No early return recorded')");
    await click('[data-nav="reports"]');
    await see("#dates");
    await fill("from", day(-45));
    await click("#dates button");
    if (portable) await see('[data-do="download"][data-id*="from=' + day(-45) + '"]');
    else await see('a[download],a[href*="from=' + day(-45) + '"]');
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      portable ? act("download") : click("a[href*='risk.csv']"),
    ]);
    const csv = fs.readFileSync(await download.path(), "utf-8");
    assert(csv.includes(id + ",") && csv.includes("FURTHER_ASSESSMENT") && !csv.includes("Robin Demo"));
    await click('[data-nav="follow"]');
    await see("table.tasks");
    await click('[data-nav="audit"]');
    await see("td:has-text('Risk export')");
    await at("#global-search").fill(code);
    await click("#suggestions button");
    await see("h1:text-is('Robin Demo')");
    await act("profile");
    await click('[data-do="switch"][data-id="STAFF"]');
    await see('#profile small:text-is("Care staff")');
    await see("#plot");
    await p.goto(base + "#assessment/" + id);
    await see(".score");
    assert.equal(await p.locator('[data-do="review"],[data-do="approve"]').count(), 0);
    await act("profile");
    await act("logout");
    await see("#login");
    await fill("username", account);
    await fill("password", secret);
    await click("#login button[type=submit]");
    await see("#profile b:text-is('Robin Tester')");
    await act("profile");
    await click('[data-do="switch"][data-id="ADMIN"]');
    await see('#profile small:text-is("Administrator")');
    await see("#plot");
    assert.equal(await p.locator('[data-do="new"]').count(), 0);
    assert.deepEqual(errors, []);
    if (!portable && process.env.CHECK_CONSOLE) {
      const win = process.platform === "win32";
      const cli = require("node:child_process").spawnSync(
        win ? "mvnw.cmd" : "./mvnw",
        ["-q", "-pl", "console", "compile", "exec:java"],
        {
          cwd: path.resolve(__dirname, ".."),
          shell: win,
          encoding: "utf8",
          input: ["1", "DOCTOR", "3", code, "6", id, "9", "12", "0", ""].join("\n"),
          timeout: 180000,
        },
      );
      assert.equal(cli.status, 0, cli.stderr);
      assert.ok(
        cli.stdout.includes(
          "Assessment " + id + " | " + code + " | 18.9% | LOW | Predicted <30 days NO",
        ),
        cli.stdout,
      );
      assert.match(cli.stdout, /Clinical decision · FURTHER_ASSESSMENT/);
      assert.match(cli.stdout, /Review discharge education \| COMPLETED/);
      assert.match(cli.stdout, /Early return observed · false/);
      assert.match(cli.stdout, /Patient guide/);
      assert.match(cli.stdout, /still needs assessment/);
      assert.match(cli.stdout, /Signed out/);
      console.log("Java console matched the browser assessment, plan, review and outcome.");
    }
    console.log(
      "Browser passed. Patient " +
        code +
        ", assessment " +
        id +
        ", 18.9%, follow-up, review, outcome, CSV, roles and responsive layout.",
    );
  } catch (e) {
    console.error("URL", p.url(), errors, (await p.locator("body").innerText()).slice(-1400));
    if (captures) await capture("failure");
    throw e;
  } finally {
    await browser.close();
    server?.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

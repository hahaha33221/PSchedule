// 매뉴얼 사진: 봉사자 새 메뉴(nav3) 화면을 휴대폰 312×675, 2배(624×1350 jpg)로 찍음
//   node tools/manual-shots.mjs --out=폴더 [--only=글자] [--list] [--set=vs]
//   --set=vs: 새 팀 봉사자 화면(#/vs, public/vsite.js)만 찍음. 파일 이름 = '번호 화면 › 무엇' (예: docs-out/매뉴얼_새화면_YYYYMMDD/)
//   --list: 찍지 않고 화면마다 단추 글자만 보여 줌 (새 장면을 더할 때)
// 임시 DB 에 매뉴얼에 보여도 자연스러운 지어낸 자료('(예시)' 수도회, 봉사자A 등)를 넣고 찍은 뒤 지움. 운영·내 개발 DB 는 건드리지 않음
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const opt = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const OUT = opt("out"), ONLY = opt("only"), LIST = process.argv.includes("--list"), SET = opt("set") || "";
if (!OUT && !LIST) { console.error("--out=폴더 를 알려 주세요."); process.exit(2); }
const CHROME = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
if (!CHROME) { console.error("크롬을 찾을 수 없어요. CHROME_PATH 로 알려 주세요."); process.exit(2); }
const ROOT = resolve(import.meta.dirname, ".."), TMP = mkdtempSync(join(tmpdir(), "ps-manual-"));
const PORT = 19000 + Math.floor(Math.random() * 900), B = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "server/index.mjs"], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, PORT: String(PORT), DATA_DIR: join(TMP, "db"), STATIC_DIR: join(ROOT, "public"), ADMIN_PASSWORD: "manual-shots-1", BACKUP_KEEP_DAYS: "0" } });
let chrome, done = false;
const stop = () => { if (done) return; done = true; server.kill(); chrome?.kill("SIGKILL"); try { rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* 임시 폴더 */ } };
process.on("exit", stop);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));
for (let i = 0; ; i++) { try { if ((await fetch(`${B}/api/health`)).ok) break; } catch { /* 아직 */ } if (i > 60) throw new Error("서버가 안 떠요"); await sleep(200); }
const db = new DatabaseSync(join(TMP, "db/pschedule.db"));
db.exec("PRAGMA busy_timeout = 5000");
let admin;
const call = async (path, method = "GET", body, token = admin) => {
  const r = await fetch(`${B}/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
};
const post = (p, b, t) => call(p, "POST", b, t);
admin = (await (await fetch(`${B}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "master", password: "manual-shots-1" }) })).json()).token;
db.prepare("UPDATE users SET name = '관리자' WHERE id = 1").run();
// 지어낸 자료는 예전 봉사자 화면 API 로 넣음 → 팀 봉사자 새 화면(#/vs)은 꺼 두고, --set=vs 일 때 자료를 넣은 뒤 켬
await call("/vs/site", "PUT", { on: false });

/* ---- 지어낸 자료 ---- */
const unit = (await call("/me")).units.find((u) => u.name === "기념품팀")?.id ?? (await post("/admin/units", { name: "기념품팀", parentId: null })).id;
const mk = async (login, name, kinds, leader) => {
  await post("/admin/users", { login, name, ...(kinds ? { role: "volunteer" } : { unitId: unit }) });
  const id = (await call("/admin/users")).users.find((u) => u.login === login).id;
  if (kinds) await call(`/admin/users/${id}`, "PATCH", { role: "volunteer", volKinds: kinds, volLeader: !!leader });
  return id;
};
const ids = { admin: 1, dept: await mk("ex-dept", "봉사자A", ["dept"]), dept2: await mk("ex-dept2", "봉사자B", ["dept"]), leader: await mk("ex-lead", "봉사자C", ["team"], true), team: await mk("ex-team", "봉사자D", ["team"]) };
db.exec("UPDATE users SET pw_changed = 1");
const tok = {};
for (const [k, id] of Object.entries(ids)) {
  tok[k] = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, vol_mode, remember) VALUES (?, ?, ?, ?, 1)").run(createHash("sha256").update(tok[k]).digest("hex"), id, Date.now() + 864e5, k.startsWith("dept") ? "dept" : k === "admin" ? "" : "team");
}
const day = (n) => new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const pj = (await post("/projects", { name: "기념품 제작", unitId: unit })).project.id;
const item = async (name) => (await post(`/projects/${pj}/items`, { kind: "group", name })).items.find((i) => i.name === name).id;
const gid = await item("묵주"), cross = await item("손십자가");
await call("/admin/vol-menu", "PUT", { menu: ["home", "schedule", "training", "notices", "wbs", "req", "in", "out", "recovery", "moves2", "steps2", "nav3"] });

// 실타래 대장
const thread = await post(`/project-items/${gid}/ledgers`, { name: "묵주 실타래", unit: "타래", contract: 3000, options: ["빨강", "파랑", "흰색", "초록", "노랑", "보라"] });
const tl = thread.ledger.id, to = thread.options || (await call(`/stock/${tl}`)).options;
const tIn = [[-20, [300, 250, 200, 150, 150, 100], "1차 입고"], [-12, [200, 150, 150, 100, 100, 80], "2차 입고"], [-4, [120, 100, 80, 60, 60, 40], "3차 입고"]];
for (const [d, q, note] of tIn) await post(`/stock/${tl}/moves`, { type: "in", date: day(d), qty: Object.fromEntries(to.map((o, i) => [o.id, q[i]])), handler: "봉사자A", note });
// 묵주십자가 대장
const xl0 = await post(`/project-items/${gid}/ledgers`, { name: "묵주십자가", unit: "개", options: ["기본 십자가", "로고 십자가", "작은 십자가"] });
const xl = xl0.ledger.id, xo = xl0.options || (await call(`/stock/${xl}`)).options;
await post(`/stock/${xl}/moves`, { type: "in", date: day(-15), qty: { [xo[0].id]: 3000, [xo[1].id]: 1500, [xo[2].id]: 800 }, handler: "봉사자A", note: "업체 납품" });
await post(`/stock/${xl}/moves`, { type: "in", date: day(-5), qty: { [xo[0].id]: 2000, [xo[1].id]: 500 }, handler: "봉사자B", note: "추가 납품" });
// 수도회와 교육
const MONS = ["성요셉 수녀회(예시)", "성바오로 수도회(예시)", "성모 수녀회(예시)", "착한목자 수녀회(예시)"];
const edu = [];
for (const [i, name] of MONS.entries()) edu.push((await post("/team/orgs", { org: name, date: day(-25 + i * 4), startTime: "14:00", qty: [1200, 800, 600, 500][i] })).id);
for (const [i, e] of edu.slice(0, 3).entries()) await call(`/team/orgs/${e}`, "PATCH", { status: "done", attend: [12, 8, 10][i], resultNote: "교육 마침", madeQty: [1200, 800, 600][i], madeDue: "다음 달 중순" });
const monOf = (e) => db.prepare("SELECT monastery_id AS m FROM vol_schedules WHERE id = ?").get(e).m;
const mid = edu.map(monOf);
// 다가오는 교육 (팀 홈에 보이게)
await post("/team/orgs", { org: "성가정 수녀회(예시)", date: day(5), startTime: "14:00", qty: 700 });
for (const [i, m] of mid.entries()) await call(`/ops/monasteries/${m}`, "PATCH", { phone: "02-000-000" + i, contactName: "담당 수녀님", address: "서울특별시 ○○구 ○○로 " + (10 + i) });
// 재료 출고 (부서 봉사자 A가 적음)
const cutL = (await post("/volunteer/cut-ledger", {})).ledgerId;
const co = (await call(`/volunteer/stock/${cutL}`)).options;
const vo = (b, l = tl, t = tok.dept) => post(`/volunteer/stock/${l}/moves`, { type: "out", confirmed: true, ...b }, t);
await vo({ date: day(-10), qty: { [to[0].id]: 40, [to[1].id]: 30, [to[2].id]: 20 }, dest: "cut", note: "실 자르기" });
await vo({ date: day(-6), qty: { [to[3].id]: 20, [to[4].id]: 20 }, dest: "cut" });
await vo({ date: day(-3), qty: { [to[5].id]: 10 }, dest: "team", destName: "봉사자D" });
await post("/volunteer/cut-jobs", { date: day(-8), optionId: co[0].id, rawQty: 30, cutQty: 6000, workers: "봉사자A, 봉사자B" }, tok.dept);
await post("/volunteer/cut-jobs", { date: day(-7), optionId: co[1].id, rawQty: 25, cutQty: 5000, workers: "봉사자B" }, tok.dept2);
await post("/volunteer/cut-jobs", { date: day(-5), optionId: co[2].id, rawQty: 20, cutQty: 4000, workers: "봉사자A" }, tok.dept);
const xm = (await vo({ date: day(-2), qty: { [xo[0].id]: 1200 }, dest: "monastery", destMonasteryId: mid[0], scheduleId: edu[0], parcel: { carrier: "우체국", trackingNo: "6012345678901" } }, xl)).newMoveId;
await vo({ date: day(-2), qty: { [co[0].id]: 700, [co[1].id]: 500 }, dest: "monastery", destMonasteryId: mid[0], scheduleId: edu[0], withMoveId: xm }, cutL);
await vo({ date: day(-1), qty: { [xo[1].id]: 800 }, dest: "monastery", destMonasteryId: mid[1], scheduleId: edu[1], parcel: { carrier: "CJ대한통운", trackingNo: "5512345678" } }, xl);
await vo({ date: day(0), qty: { [xo[0].id]: 600 }, dest: "monastery", destMonasteryId: mid[2], scheduleId: edu[2], parcel: { carrier: "우체국", trackingNo: "6012345678003" } }, xl, tok.dept2);
// 완제품 묵주: 입고(=회수) → 검수(2·3차) → 재검수 → 삽지 → 패키징 → 출고
await post("/ops/shipments", { direction: "in", kind: "inspect", partyType: "monastery", monasteryId: mid[0], status: "arrived", qty: 1150, contents: "완성 묵주 3상자", carrier: "우체국", trackingNo: "6012345678001", note: "" });
db.prepare("UPDATE team_recovery SET date = ? WHERE schedule_id = ?").run(day(-9), edu[0]);
await post("/team/recovery", { scheduleId: edu[1], date: day(-6), qty: 780, method: "visit", note: "직접 받아 옴", confirmed: true }, tok.dept);
await post("/team/recovery", { scheduleId: edu[2], date: day(-3), qty: 590, method: "visit", note: "", confirmed: true }, tok.dept2);
await post("/ops/shipments", { direction: "in", kind: "inspect", partyType: "monastery", monasteryId: mid[3], status: "sent", qty: 480, contents: "완성 묵주 2상자", carrier: "우체국", trackingNo: "6012345678002", note: "" });
const types = (await call("/team/inspections")).types;
const recIds = edu.map((e) => db.prepare("SELECT id FROM team_recovery WHERE schedule_id = ? ORDER BY id").get(e)?.id ?? null);
const insp = async (t, item, stage, d, src, n, bad, extra = {}) => (await post("/team/inspections", { itemId: item, stage, date: day(d), source: src, checkedQty: n, defects: bad ? { [types[0]]: bad, ...(bad > 10 ? { [types[1] || types[0]]: 3 } : {}) } : {}, confirmed: true, ...extra }, t)).id;
await insp(tok.leader, gid, 2, -7, MONS[0], 600, 18, { recoveryId: recIds[0] });
const i2 = await insp(tok.dept, gid, 3, -5, MONS[0], 500, 12, { recoveryId: recIds[0] });
await insp(tok.dept2, gid, 3, -2, MONS[1], 400, 0, { recoveryId: recIds[1] });
await post("/volunteer/fin/rosary/recheck", { inspectionId: i2, date: day(-1), checkedQty: 10, failQty: 2, note: "매듭 다시 함" }, tok.dept);
await post("/volunteer/insert-ledger", { designs: "기본 삽지, 성탄 삽지" });
const il = (await call("/volunteer/fin/rosary")).inserts;
await post(`/stock/${il.ledgerId}/moves`, { type: "in", date: day(-10), qty: { [il.options[0].id]: 2000, [il.options[1].id]: 800 }, handler: "봉사자B", note: "인쇄소 입고" });
await post("/volunteer/fin/rosary/pack", { date: day(-3), qty: 500, monasteryId: mid[0], insertOptionId: il.options[0].id, note: "", confirmed: true }, tok.dept);
await post("/volunteer/fin/rosary/pack", { date: day(-1), qty: 300, monasteryId: mid[1], insertOptionId: il.options[1].id, confirmed: true }, tok.dept2);
await post("/volunteer/fin/rosary/out", { date: day(-1), qty: 200, dest: "WYD 기념품 판매처(예시)", monasteryId: mid[0], confirmed: true }, tok.dept);
// 완제품 손십자가
for (const [d, q, n] of [[-12, 1000, "○○상사(예시)"], [-4, 600, "○○상사(예시)"]]) await post("/volunteer/records", { itemId: cross, kind: "recovery", stage: "in", date: day(d), name: n, qty: q, note: "", confirmed: true }, tok.dept);
await insp(tok.dept, cross, 3, -3, "○○상사(예시)", 700, 9);
await post("/volunteer/fin/cross/pack", { date: day(-2), qty: 400, insertOptionId: il.options[0].id, confirmed: true }, tok.dept);
await post("/volunteer/fin/cross/out", { date: day(-1), qty: 150, dest: "WYD 기념품 판매처(예시)", confirmed: true }, tok.dept);
// 택배
await post("/ops/shipments", { direction: "out", kind: "material_make", partyType: "monastery", monasteryId: mid[3], status: "ready", qty: 500, contents: "자른실, 십자가", carrier: "", trackingNo: "", note: "다음 주 월요일 발송" });
// 소통
await post("/ops/contacts", { targetType: "monastery", monasteryId: mid[2], date: day(-2), method: "phone", purpose: "recovery", content: "완성 묵주 회수 날짜를 여쭘", followUp: "다음 주 화요일 방문", dueDate: day(3) }, tok.dept);
await post("/ops/contacts", { targetType: "monastery", monasteryId: mid[0], date: day(-6), method: "visit", purpose: "recovery", content: "완성 묵주 1,150개 받음", followUp: "", dueDate: "" }, tok.dept2).catch(() => {});
// 팀: 조·근무·작업
const grp = (await post("/ops/groups", { name: "1조", leaderId: ids.leader, memberIds: [ids.team, ids.leader], active: true, note: "월요일 오전" })).groups[0].id;
await post(`/ops/groups/${grp}/assigns`, { scheduleId: edu[2], qty: 590, dueDate: day(5), note: "" }).catch(() => {});
await post("/team/shifts", { date: day(2), startTime: "10:00", need: 4, note: "장소: 기념품팀 작업실" }, tok.leader).catch(() => {});
await post("/notices", { title: "이번 주 작업 안내", body: "화요일 오전에 검수 작업이 있어요.", audience: "all" });
// 알림이 보이게: 다른 사람(봉사자B·관리자)이 최근에 적은 기록 몇 건
await post(`/stock/${tl}/moves`, { type: "in", date: day(0), qty: { [to[0].id]: 100, [to[1].id]: 100 }, handler: "관리자", note: "4차 입고" });

/* ---- 크롬 ---- */
chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${join(TMP, "chrome")}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((ok, no) => { let t = ""; chrome.stderr.on("data", (c) => { t += c; const m = t.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); setTimeout(() => no(new Error("크롬이 안 떠요")), 20000); });
const page = (await (await fetch(`http://127.0.0.1:${new URL(wsUrl).port}/json/new?about:blank`, { method: "PUT" })).json()).webSocketDebuggerUrl;
const ws = new WebSocket(page);
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0; const wait = new Map(), errors = [];
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { wait.get(m.id)?.(m.result || {}); wait.delete(m.id); }
  else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  else if (m.method === "Page.javascriptDialogOpening") cdp("Page.handleJavaScriptDialog", { accept: false });
});
const cdp = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval"); return r.result?.value; };
await cdp("Page.enable"); await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 312, height: 675, deviceScaleFactor: 2, mobile: true });
const settle = async () => { let prev = ""; for (let i = 0; i < 30; i++) { await sleep(100); const cur = await ev(`document.querySelector("main")?.querySelector(".loading, .spinner") ? "..." + Math.random() : String(document.querySelector("main")?.innerHTML.length || 0)`); if (cur === prev && cur !== "0") return; prev = cur; } };
const login = async (role) => {
  await cdp("Page.navigate", { url: `${B}/manifest.webmanifest` }); await sleep(150);
  await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ps.token", ${JSON.stringify(tok[role])}); localStorage.setItem("ps.pushAsked", "1"); 1`);
  await cdp("Page.navigate", { url: `${B}/` }); await sleep(700);
};
const go = async (path) => { await ev(`document.querySelector("dialog[open]")?.close(); location.hash = "#/${path}"; 1`); await settle(); await ev(`document.querySelector(".push-ask")?.remove(); scrollTo(0, 0); 1`); await sleep(150); };
// 글자로 단추 누르기 (main 또는 열린 창 안)
const click = async (re, scope = "main") => { const ok = await ev(`(() => { const r = new RegExp(${JSON.stringify(re)}); const b = [...document.querySelectorAll(${JSON.stringify(scope)} + " button, " + ${JSON.stringify(scope)} + " a")].find((x) => x.getClientRects().length && r.test(x.textContent.trim())); if (!b) return 0; b.click(); return 1; })()`); if (!ok) throw new Error(`단추 없음: ${re}`); await sleep(350); await settle(); };
// 열린 창의 칸 채우기: { "라벨 앞글자": 값 }. select 는 보이는 글자로 고름, checkbox 는 true/false
const fill = async (vals) => {
  for (const [k, v] of Object.entries(vals)) {
    const r = await ev(`(() => { const d = document.querySelector("dialog[open]"); const f = [...d.querySelectorAll("label, .field")].find((x) => (x.querySelector(".field__label")?.textContent || x.textContent).trim().startsWith(${JSON.stringify(k)})); if (!f) return "칸 없음"; const el = f.querySelector("select, input, textarea"); if (!el) return "입력 없음"; const v = ${JSON.stringify(v)};
      if (el.type === "checkbox") el.checked = !!v; else if (el.tagName === "SELECT") { const o = [...el.options].find((o) => o.textContent.includes(v) || o.value === String(v)); if (!o) return "고를 것 없음 " + [...el.options].map((o) => o.textContent).join("/"); el.value = o.value; } else el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return ""; })()`);
    if (r) throw new Error(`${k}: ${r}`);
    await sleep(250);
  }
  await ev(`(() => { const d = document.querySelector("dialog[open]"); for (const e of [d, ...d.querySelectorAll("*")]) if (e.scrollTop) e.scrollTop = 0; document.activeElement?.blur?.(); return 1; })()`); await sleep(150);
};
// 열린 창 안에서 라벨 없는 칸(표 안의 수량 등) 채우기: css 선택자 순서대로
const fillIn = async (sel, values) => { await ev(`(() => { const l = [...document.querySelectorAll("dialog[open] " + ${JSON.stringify(sel)})]; ${JSON.stringify(values)}.forEach((v, i) => { if (!l[i]) return; l[i].value = v; l[i].dispatchEvent(new Event("input", { bubbles: true })); l[i].dispatchEvent(new Event("change", { bubbles: true })); }); return 1; })()`); await sleep(250); };
const scrollTo = async (sel, inDialog) => { await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 0; e.scrollIntoView({ block: "start" }); ${inDialog ? "" : "scrollBy(0, -60);"} return 1; })()`); await sleep(200); };
const scrollText = async (text, scope = "main") => { await ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(scope)} + " h2, " + ${JSON.stringify(scope)} + " h3, " + ${JSON.stringify(scope)} + " .card, " + ${JSON.stringify(scope)} + " span, " + ${JSON.stringify(scope)} + " strong, " + ${JSON.stringify(scope)} + " label")].find((x) => x.getClientRects().length && x.textContent.includes(${JSON.stringify(text)})); if (!e) return 0; e.scrollIntoView({ block: "start" }); if (${JSON.stringify(scope)} === "main") scrollBy(0, -70); return 1; })()`); await sleep(200); };
const files = [];
const shot = async (name, what) => {
  if (LIST) { console.log(`\n# ${name} (${what})\n` + (await ev(`[...document.querySelectorAll("dialog[open] .field__label, main button, main .seg__link")].filter((x) => x.getClientRects().length).map((x) => x.textContent.trim().slice(0, 30)).join(" | ")`))); return; }
  mkdirSync(OUT, { recursive: true });
  await sleep(250);
  const r = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 82 });
  writeFileSync(join(OUT, `${name}.jpg`), Buffer.from(r.data, "base64"));
  files.push([name, what]);
};
const scene = async (name, fn) => { if (ONLY && !name.includes(ONLY)) return; try { await fn(); } catch (e) { console.log(`✗ ${name}: ${e.message.split("\n")[0]}`); errors.push(`${name}: ${e.message}`); } await ev(`document.querySelector("dialog[open]")?.close(); 1`); };
const reload = async () => { await cdp("Page.reload"); await sleep(900); await settle(); };
const drawer = async () => { await ev(`document.querySelector(".mobilebar .icon-btn")?.click(); 1`); await sleep(900); };

/* ---- 새 팀 봉사자 화면 (#/vs, --set=vs) ---- */
async function vsScenes() {
  // 아이폰 사파리처럼 (로그인·알림 안내가 아이폰 글로 나옴)
  await cdp("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  await call("/vs/site", "PUT", { on: true });
  // 계정: 봉사자C(관리자 목록·통합), 봉사자D(통합), 봉사자E(실), 봉사자F(교육·검수), 봉사자G(처음 로그인)
  const more = { thread: await mk("ex-thread", "봉사자E", ["team"]), edu: await mk("ex-edu", "봉사자F", ["team"]), fresh: await mk("ex-new", "봉사자G", ["team"]) };
  db.exec("UPDATE users SET pw_changed = 1"); db.prepare("UPDATE users SET pw_changed = 0 WHERE id = ?").run(more.fresh);
  for (const [k, id] of Object.entries(more)) { tok[k] = randomBytes(32).toString("base64url"); db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, vol_mode, remember) VALUES (?, ?, ?, 'team', 1)").run(createHash("sha256").update(tok[k]).digest("hex"), id, Date.now() + 864e5); }
  await call("/vs/admins", "PUT", { logins: ["ex-lead"] });
  await call("/vs/inspectors", "PUT", { logins: ["ex-lead", "ex-team"] });
  const A = tok.leader;
  await call(`/vs/roles/${more.thread}`, "PUT", { role: "thread" }, A);
  await call(`/vs/roles/${more.edu}`, "PUT", { role: "edu" }, A);
  // 예시 사진: 크롬에서 색 바탕 + 글자로 그림 (실제 사진 아님)
  await cdp("Page.navigate", { url: `${B}/manifest.webmanifest` }); await sleep(200);
  const pic = (label, hue) => ev(`(() => { const c = document.createElement("canvas"); c.width = 640; c.height = 480; const g = c.getContext("2d"); const gr = g.createLinearGradient(0, 0, 640, 480); gr.addColorStop(0, "hsl(${hue} 55% 78%)"); gr.addColorStop(1, "hsl(${hue + 40} 50% 58%)"); g.fillStyle = gr; g.fillRect(0, 0, 640, 480);
    g.fillStyle = "rgba(255,255,255,.35)"; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(80 + i * 62, 300 + Math.sin(i) * 60, 26 + (i % 3) * 8, 0, 7); g.fill(); }
    g.fillStyle = "#1f2d1f"; g.font = "bold 40px sans-serif"; g.textAlign = "center"; g.fillText(${JSON.stringify(label)}, 320, 160); g.font = "26px sans-serif"; g.fillText("(예시 사진)", 320, 210);
    return c.toDataURL("image/jpeg", 0.7).split(",")[1]; })()`);
  // 일정·기록
  for (const [d, k, t, det] of [[1, "edu", "성가정 수녀회(예시) 묵주 교육", "14:00~16:00\n봉사자 4명\n준비물: 자른실, 십자가"], [3, "thread", "실 자르기 모임", "10:00~12:00 기념품팀 작업실"], [6, "inspect", "완성 묵주 검수", "19:00~21:00"]]) await post("/vs/events", { date: day(d), kind: k, title: t, detail: det }, A);
  for (const [d, who, n, note] of [[-9, "봉사자E", 30, "택배로 받음"], [-4, "봉사자D", 20, "직접 받음"]]) await post("/vs/supply", { date: day(d), person: who, skeins: n, note }, A);
  // 개별 실봉사 현황표 (지어낸 이름·값): 봉사자D·봉사자E 는 계정에 이음
  for (const [uid, person, cut, remain, working, note] of [[ids.team, "봉사자D 미카엘(예시)", "", "", "", ""], [more.thread, "봉사자E 마리아(예시)", "336 (수거완료)", "수거완료", "", ""], [null, "봉사자H 요셉(예시)", "", "40타래", "작업중 10타래", "다음 주 수거"]]) await post("/vs/thread-status", { userId: uid ?? "", person, cut, remain, working, note, ...(uid === ids.team ? { state: "work", shown: true, cutWork: 100, yarnWork: 10, cutLogs: [{ date: day(-11), qty: 1000 }, { date: day(-4), qty: 842 }], yarnLogs: [{ date: day(-11), qty: 150 }] } : uid === more.thread ? { cutWork: 271, yarnWork: 10, cutLogs: [{ date: day(-12), qty: 841 }, { date: day(-5), qty: 1000 }], yarnLogs: [{ date: day(-20), qty: 10 }, { date: day(-8), qty: 12 }] } : {}) }, A);
  await call("/vs/thread-notice", "PUT", { text: "내 기록 노출 여부는 담당 실봉사자를 통해 전달해 주세요😊" }, A);
  await post("/vs/events", { date: day(8), kind: "etc", kindName: "봉헌회", title: "성탄 봉헌회", detail: "10:00~12:00 성당 소성당(예시)" }, A);
  await post("/vs/defects", { date: day(-6), note: "점이 있는 실 (예시)", data: await pic("불량실", 20) }, A);
  for (const item of [1, 2]) await post("/vs/rule-photos", { item, data: await pic(`기준 사진 ${item}`, 120 + item * 30) }, A).catch(() => {});
  const mons = (await call("/vs/inspect", "GET", null, A)).monasteries;
  await post("/vs/inspections", { date: day(-5), monasteryId: mons[0].id, recv: 1150, pass: 1120, fail: 30, note: "매듭 느슨함" }, A);
  await post("/vs/inspections", { date: day(-2), monasteryId: mons[1].id, recv: 780, pass: 770, fail: 10, note: "" }, A);
  await post("/vs/ship", { date: day(-4), dir: "in", monasteryId: mons[1].id, contents: "완성된 묵주", qty: 780, note: "2상자" }, A);
  await post("/vs/ship", { date: day(-6), dir: "in", party: "기념품팀 창고", contents: "실타래", qty: 40 }, A);
  await post("/vs/ship", { date: day(-3), dir: "out", monasteryId: mons[2].id, contents: "자른실&십자가", qty: 600 }, A);
  await post("/vs/ship", { date: day(-1), dir: "out", party: "○○상사(예시)", contents: "불량 완성된 묵주", qty: 30, note: "미통과 묵주 반송" }, A);
  await post("/vs/handovers", { date: day(-2), person: "봉사자E", kind: "give", item: "타래실", qty: 10 }, A).catch(() => {});
  await post("/vs/handovers", { date: day(-1), person: "봉사자D", kind: "return", item: "가위", qty: 2 }, A).catch(() => {});
  await post("/vs/notices", { title: "새 화면 안내", body: "팀 봉사자 화면이 새로 바뀌었어요. 홈 맨 위 '내 프로필'에서 내가 볼 페이지를 확인해 주세요." }, A);
  await post("/vs/shifts", { date: day(2), startTime: "19:00", endTime: "21:00", need: 4, qty: 600, note: "장소: 기념품팀 작업실" }, A);
  const sh = (await post("/vs/shifts", { date: day(-3), startTime: "10:00", endTime: "12:00", need: 3 }, A)).id;
  await call(`/vs/shifts/${sh}/result`, "PUT", { attendees: "봉사자C, 봉사자D, 봉사자F", lines: [{ monasteryId: mons[0].id, checked: 300, ok: 290, bad: 10 }, { monasteryId: mons[1].id, checked: 100, ok: 90, bad: 5 }], photo: await pic("검수 결과", 200) }, A);
  await post(`/vs/mon-record/${mons[1].id}/notes`, { date: day(-1), body: "수녀님과 다음 택배 날짜 통화(예시)" }, A);
  await post(`/vs/mon-record/${mons[1].id}/notes`, { date: day(-4), body: "완성 묵주 2상자 받음(예시)" }, A);
  await post("/vs/shifts", { date: day(5), startTime: "14:00", endTime: "16:00", need: 3, qty: 500 }, A);
  const al = (await post("/vs/albums", { date: day(-9), note: "성요셉 수녀회(예시) 교육", monasteryId: mons[0].id }, A)).id;
  for (let i = 0; i < 3; i++) await post(`/vs/albums/${al}/photos`, { data: await pic(`교육 사진 ${i + 1}`, 90 + i * 25) }, A);
  for (const [k, b] of [["opinion", "검수 일정이 저녁에도 있으면 좋겠어요."], ["thread", "초록 실이 조금 남았어요. 다음 모임 때 가져갈게요."], ["mon", "성모 수녀회(예시)에서 다음 달 교육 날짜를 여쭤 보셨어요."]]) await post(`/vs/posts/${k}`, { body: b }, tok.team);

  const vs = async (path) => { await go(path); await sleep(500); await ev(`scrollTo(0, 0); 1`); };
  const vlogin = async (role, asked = true) => {
    await cdp("Page.navigate", { url: `${B}/manifest.webmanifest` }); await sleep(150);
    await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ps.token", ${JSON.stringify(tok[role] || "")}); ${asked ? `localStorage.setItem("ps.pushAsked", "1");` : ""} localStorage.setItem("vs.profileOpen", "0"); 1`);
    await cdp("Page.navigate", { url: `${B}/` }); await sleep(1200); await settle();
  };
  const prof = async (open) => { await ev(`(() => { const b = document.querySelector(".vs-prof__tog"); if (b && (b.getAttribute("aria-expanded") === "true") !== ${open}) b.click(); return 1; })()`); await sleep(400); await ev(`scrollTo(0, 0); 1`); };
  const tap = async (re, scope = "main") => click(re, scope);
  const openFirst = async (sel) => { await ev(`document.querySelector(${JSON.stringify(sel)})?.click(); 1`); await sleep(900); };
  const dlgDown = async (text) => scrollText(text, "dialog[open]");

  // 로그인
  await scene("v01", async () => { await cdp("Page.navigate", { url: `${B}/manifest.webmanifest` }); await sleep(150); await ev(`localStorage.clear(); sessionStorage.clear(); 1`); await cdp("Page.navigate", { url: `${B}/` }); await sleep(1000);
    await shot("v01 로그인 › 로그인 종류 고르기", "로그인 종류 고르기(팀 봉사자(교육&검수), 아이폰 앱 설치 안내)");
    await ev(`[...document.querySelectorAll(".auth__pick")].find((b) => b.textContent.includes("팀 봉사자"))?.click(); 1`); await sleep(500);
    await ev(`(() => { const i = document.querySelector("input[name=login]"); i.value = "ex-team"; document.activeElement?.blur(); return 1; })()`); await sleep(200);
    await shot("v02 로그인 › 팀 봉사자 로그인", "팀 봉사자 로그인(아이디·비밀번호, 아이디 저장·자동 로그인)"); });
  await scene("v03", async () => { await vlogin("fresh"); await shot("v03 첫 로그인 › 비밀번호 바꾸기", "처음 로그인하면 비밀번호를 바꿔요"); });
  // 홈 (봉사자D, 통합)
  await vlogin("team");
  await scene("v04", async () => { await vs("vs"); await prof(false); await shot("v04 홈 › 내 프로필 접음", "홈 맨 위: 내 프로필(접은 상태) · 다가오는 검수 일정"); });
  await scene("v05", async () => { await vs("vs"); await prof(true); await shot("v05 홈 › 내 프로필 펼침", "내 프로필 펼침: 역할과 내가 볼 페이지"); await prof(false); });
  await scene("v06", async () => { await vs("vs"); await scrollTo(".vs-cal"); await shot("v06 홈 › 캘린더", "홈 캘린더(교육·실·검수 일정, 택배 칩)"); await openFirst(".vs-cal__cell.is-today"); await shot("v07 홈 › 캘린더 날짜 창", "날짜를 누르면 그날 일정·검수 일정·택배"); });
  // 교육
  await scene("v11", async () => { await vs("vs/edu/photos"); await shot("v11 교육 › 교육 사진", "교육 사진(묶음)"); await tap("사진 올리기"); await fill({ "날짜": day(-1) }); await shot("v12 교육 › 사진 올리기 창", "교육 사진 올리기 창(날짜·수도회·사진 고르기)"); });
  await scene("v13", async () => { await vs("vs/edu/mon"); await sleep(1500); await shot("v13 교육 › 수도회별 교육봉사(퍼즐)", "수도회별 교육봉사 퍼즐(일정별·가나다순)"); await openFirst("button.vs-piece"); await sleep(600); await shot("v14 교육 › 퍼즐 수도회 창", "퍼즐 조각을 누르면: 다녀온 날짜·사람·사진"); });
  // 실
  for (const [i, [k, t]] of [["rule", "실 작업 기준"], ["supply", "공급된 타래실"], ["cut", "개별 실봉사"], ["defect", "불량실 사진 모음"], ["talk", "실봉사자 소통"]].entries())
    await scene(`v2${i}`, async () => { await vs(`vs/thread/${k}`); await shot(`v2${i} 실 › ${t}`, `2. 실봉사 › ${t}`); });
  // 검수
  for (const [i, [k, t]] of [["rule", "검수 기준"], ["need", "검수 필요 물량"], ["cal", "검수 일정"], ["result", "검수 결과 기록"], ["records", "수도회별 검수 기록"], ["hand", "물품 전달·반납"]].entries())
    await scene(`v3${i}`, async () => { await vs(`vs/inspect/${k}`); await shot(`v3${i} 검수 › ${t}`, `3. 검수봉사 › ${t}`); });
  await scene("v37", async () => { await vs("vs/inspect/cal"); await openFirst(".vs-cal__cell.has-ev:not(.is-past)"); await shot("v37 검수 › 검수 일정 신청 창", "검수 일정 날짜 창: 신청하기"); });
  // 소통
  for (const [i, [k, t]] of [["notice", "공지"], ["opinion", "봉사자 의견 게시판"], ["mon", "수도회 소통"], ["thanks", "감사카드"]].entries())
    await scene(`v4${i}`, async () => { await vs(`vs/comm/${k}`); await shot(`v4${i} 소통 › ${t}`, `4. 기타(소통) › ${t}`); });
  await scene("v44", async () => { await vs("vs/comm/thanks"); await ev(`document.querySelector("main .vs-pz.is-mine")?.click(); 1`); await sleep(500); await shot("v44 소통 › 감사카드(내 카드)", "내 조각을 누르면 내 감사카드, '이미지 저장하기'로 휴대폰에 저장"); });
  await scene("v45", async () => { await vs("vs/comm/thanks"); await ev(`document.querySelector("main .vs-pz:not(.is-mine)")?.click(); 1`); await sleep(400); await shot("v45 소통 › 감사카드(다른 사람 조각)", "다른 사람 조각을 누르면 '내 카드만 볼 수 있어요.😊'"); });
  // 관리자 목록(봉사자C): 입력 창
  await vlogin("leader");
  await scene("v50", async () => { await vs("vs/inspect/ship"); await tap("^\\+ 택배 추가"); await fill({ "구분": "들어온 택배" });
    await ev(`(() => { const b = [...document.querySelectorAll("dialog[open] .mon-pick__btn")].find((x) => x.textContent === "가나다순"); b?.click(); return 1; })()`); await sleep(200);
    await shot("v50 검수 › 택배 추가 창(가나다순)", "택배 추가 창: 수도회 고르기 [가나다순], 내용은 구분에 따라 목록에서 고름");
    await ev(`(() => { const s = document.querySelector("dialog[open] .mon-pick select"); s.size = Math.min(s.options.length, 7); s.style.height = "auto"; s.style.padding = "4px"; return 1; })()`); await sleep(200);
    await shot("v51 검수 › 택배 추가 창(가나다순 목록)", "가나다순으로 펼친 수도회 목록");
    await ev(`(() => { const b = [...document.querySelectorAll("dialog[open] .mon-pick__btn")].find((x) => x.textContent === "일정별"); b?.click(); return 1; })()`); await sleep(200);
    await shot("v52 검수 › 택배 추가 창(일정별 목록)", "일정별(교육일 순서)로 펼친 수도회 목록, 이름 뒤 교육일");
    await ev(`(() => { const s = document.querySelector("dialog[open] .mon-pick select"); s.size = 0; s.style.height = ""; s.style.padding = ""; const q = document.querySelector("dialog[open] .mon-pick__q"); q.value = "성모"; q.dispatchEvent(new Event("input")); return 1; })()`); await sleep(300);
    await shot("v53 검수 › 택배 추가 창(이름 찾기)", "수도회 이름 찾기: '성모' → 한 곳이면 바로 골라짐");
    await ev(`(() => { const b = [...document.querySelectorAll("dialog[open] .mon-pick__btn")].find((x) => x.textContent === "가나다순"); b?.click(); return 1; })()`); });
  // 택배 입출고 (관리자 목록만): 목록보기 · 필터링 · 캘린더 보기
  await scene("v57", async () => { await vs("vs/inspect/ship"); await tap("^목록보기$"); await shot("v57 검수 › 택배 입출고(목록보기)", "(관리자 목록) 택배 입출고 목록보기: 나간·들어온·전체, 필터링, 찾기, 날짜 순서");
    await ev(`document.querySelector(".vs-shipf__tog")?.click(); 1`); await sleep(200); for (const c of ["완성된 묵주", "실타래"]) { await ev(`[...document.querySelectorAll(".vs-chip")].find((x) => x.textContent === ${JSON.stringify(c)})?.click(); 1`); await sleep(200); }
    await shot("v58 검수 › 택배 입출고(필터링 펼침)", "필터링 펼치기: 내용물 칩을 여러 개 골라 거르기");
    await ev(`document.querySelector(".vs-shipf__clear")?.click(); 1`); await sleep(150); await ev(`document.querySelector(".vs-shipf__tog")?.click(); 1`); await sleep(150);
    await tap("^캘린더 보기$"); await scrollText("택배 입출고"); await shot("v59 검수 › 택배 입출고(캘린더 보기)", "캘린더 보기: 나간 택배·들어온 택배, 칸에 그날 건수, 날짜를 누르면 그날 택배"); await tap("^목록보기$"); });
  await scene("v25", async () => { await vlogin("thread"); await vs("vs/thread/cut"); await shot("v25 실 › 개별 실봉사(명단)", "일반 봉사자: 안내문 + 봉사자 | 자른실 | 남은실 (숫자는 '명단에 숫자 보이기'를 켠 사람만)");
    await ev(`document.querySelector("main tr.is-mine")?.click(); 1`); await sleep(500); await shot("v25b 실 › 개별 실봉사(내 기록)", "내 줄을 누르면: 내 기록 (보기만, 고칠 수 없음)"); await ev(`document.querySelector("dialog[open]")?.close(); 1`); await sleep(200);
    await ev(`[...document.querySelectorAll("main tr.vs-tr-btn")].find((t) => !t.classList.contains("is-mine"))?.click(); 1`); await sleep(400); await shot("v25c 실 › 개별 실봉사(다른 사람 줄)", "다른 사람 줄을 누르면: '내 정보만 볼 수 있어요.😊'"); await ev(`document.querySelector("dialog[open]")?.close(); 1`);
    await vs("vs/inspect/ship"); await shot("v25d 검수 › 택배 입출고(봉사자)", "일반 봉사자: 수도회에서 들어온 완성 묵주 택배만 (목록보기)"); await tap("^캘린더 보기$"); await scrollText("택배 입출고"); await shot("v25e 검수 › 택배 입출고(봉사자 캘린더)", "일반 봉사자: 캘린더 보기 (나간·들어온·전체 칸 없음)"); await tap("^목록보기$");
    await vs("vs/inspect/records"); await shot("v25f 검수 › 수도회별 검수 기록(봉사자)", "일반 봉사자: 수도회 | 완성 | 반송 (눌러도 아무 일 없음)"); await vlogin("leader"); });
  await scene("v27", async () => { await vs("vs/thread/cut"); await shot("v27 실 › 개별 실봉사 작업현황(관리자 목록)", "(관리자 목록) 안내문 고치기 · 봉사자 | 자른실(반납 완료 합계) | 남은실(실타래 작업중), '공개' = 명단에 숫자 보임, 줄을 누르면 고치기");
    await ev(`document.querySelector("main tr.vs-tr-btn")?.click(); 1`); await sleep(500); await shot("v26 실 › 개별 실봉사 고치기 창", "(관리자 목록) 명단에 숫자 보이기 · 진행상태 · 자른실(반납 예정/반납 완료)");
    await dlgDown("반납 이력"); await shot("v26b 실 › 개별 실봉사 고치기 창(이력)", "반납 이력·전달 이력: '+ … 추가', 접기/펼치기, 날짜 칸이 잘리지 않게"); });
  await scene("v53b", async () => { await vs("vs"); await scrollTo(".vs-cal"); await tap("^\\+ 일정 추가$"); await fill({ "구분": "기타(직접입력)", "구분 이름": "봉헌회", "제목": "성탄 봉헌회" }); await shot("v53b 홈 › 일정 추가 창(기타 직접입력)", "(관리자 목록) 일정 추가: 구분 '기타(직접입력)' → 구분 이름(예: 봉헌회), 날짜 옆 요일"); });
  await scene("v54", async () => { await vs("vs/inspect/cal"); await tap("^\\+ 검수 일정"); await shot("v54 검수 › 검수 일정 만들기 창", "(관리자 목록) 검수 일정 만들기: 끝나는 시간·검수 필요 묵주"); });
  await scene("v55", async () => { await vs("vs/inspect/result"); await tap("^결과 입력하기$"); await shot("v55 검수 › 검수 결과 창", "검수 결과 기록 창");
    await ev(`(() => { const d = document.querySelector("dialog[open]"), s = d.querySelector(".vs-resl__mon"); s.selectedIndex = 1; const i = d.querySelectorAll(".vs-resl__line input"); i[0].value = "100"; i[1].value = "90"; i[2].value = "20"; i[2].dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`); await sleep(150);
    await dlgDown("수도회 추가하기"); await shot("v55b 검수 › 검수 결과 창(수도회별 줄)", "(3) 검수 수량 및 결과: 수도회마다 한 줄, 판매 가능 + 판매 불가가 확인보다 많으면 '수량을 초과했어요'(저장 안 됨)");
    await tap("^수도회 추가하기$", "dialog[open]"); await sleep(150); await dlgDown("수도회 추가하기"); await shot("v55c 검수 › 검수 결과 창(수도회 추가)", "'수도회 추가하기'로 줄을 더함"); });
  await scene("v63", async () => { await vs("vs/inspect/records"); await shot("v63 검수 › 수도회별 검수 기록(관리자 목록)", "(관리자 목록) 수도회 | 완성 | 반송, 번호순·가나다순, 줄을 누르면 상세");
    await ev(`[...document.querySelectorAll("main tr.vs-tr-btn")].find((t) => t.textContent.includes(${JSON.stringify(mons[1].name)}))?.click(); 1`); await sleep(800); await shot("v64 검수 › 수도회 검수 기록 상세", "(관리자 목록) 담당자(직원 계정 고르기)·대표 수녀님·연락처·주소(복사)·택배 이력·검수 이력·소통 현황");
    await ev(`document.querySelectorAll("dialog[open] .vs-fold").forEach((d) => (d.open = true)); 1`); await dlgDown("검수 이력"); await shot("v65 검수 › 수도회 검수 기록 상세(펼침)", "택배 이력·검수 이력 펼치기, 소통 현황 + 추가하기"); });
  await scene("v56", async () => { await vs("vs"); await prof(true); await tap("봉사자 역할 정하기"); await shot("v56 홈 › 봉사자 역할 정하기 창", "(관리자 목록) 봉사자 역할 정하기: 실 / 교육·검수 / 통합"); });
  // 역할별 내 프로필
  for (const [i, [r, t]] of [["thread", "실"], ["edu", "교육·검수"], ["team", "통합"]].entries())
    await scene(`v6${i}`, async () => { await vlogin(r); await vs("vs"); await prof(true); await shot(`v6${i} 역할 › ${t} 봉사자 내 프로필`, `역할별 차이: ${t} 봉사자의 내 프로필(내가 볼 페이지)`); });
  // 알림·앱 설치 안내 (아이폰 사파리에서 처음 들어왔을 때)
  await scene("v70", async () => { await cdp("Page.addScriptToEvaluateOnNewDocument", { source: "delete window.PushManager; delete window.Notification;" }); /* 사파리(홈 화면에 추가 전)는 알림 기능이 없음 */ await vlogin("team", false); await sleep(1500); await ev(`scrollTo(0, 0); 1`); await shot("v70 알림 › 앱 설치·알림 안내", "아이폰 사파리: '공유 → 홈 화면에 추가' 안내(알림은 설치한 앱에서)"); });
}

if (SET === "vs") await vsScenes();
else {
/* ---- 부서 봉사자 ---- */
await login("dept");
await scene("d01", async () => { await go("vhome"); await shot("d01-홈", "부서 봉사자 홈(오늘 할 일)"); });
await scene("d02", async () => {
  await go("vhome"); await drawer(); await ev(`document.querySelector(".side")?.scrollTo?.(0, 0); 1`); await shot("d02-메뉴-1", "메뉴 서랍: 재료(입고·출고)");
  await ev(`(() => { const s = document.querySelector(".side__nav") || document.querySelector(".side"); const t = [...s.querySelectorAll("*")].find((x) => x.textContent.trim() === "완제품"); t?.scrollIntoView({ block: "start" }); return 1; })()`); await sleep(250);
  await shot("d02-메뉴-2", "메뉴 서랍: 아래로 내려 완제품·택배·소통"); await reload();
});
await scene("d03", async () => { await go("alerts"); await shot("d03-알림", "알림"); });
await scene("d04", async () => {
  await go("n3-thread-in"); await shot("d04-실타래-입고", "재료 › 입고 › 실타래 목록");
  await click("입고 적기"); await fill({ "입고일": day(0) }); await fillIn("input[type=number]", [50, 40, 30, 20, 20, 10]); await fill({ "비고": "5차 입고" }); await shot("d04-실타래-입고-창", "실타래 입고 창(값을 넣은 상태)");
});
await scene("d05", async () => {
  await go("n3-cut-in"); await shot("d05-자른실-입고", "재료 › 입고 › 자른실 목록(작업 대기 실타래)");
  await click("작업 적기"); await fill({ "작업일": day(0), "색": "초록", "작업한 실타래": 10, "나온 자른실": 2000, "함께한 봉사자": "봉사자A, 봉사자B" }); await shot("d05-자른실-작업-창", "자른실 작업 기록 창(값을 넣은 상태)");
});
await scene("d06", async () => {
  await go("n3-cross-in"); await shot("d06-십자가-입고", "재료 › 입고 › 묵주십자가 목록");
  await click("입고 적기"); await fill({ "입고일": day(0) }); await fillIn("input[type=number]", [500, 200, 100]); await fill({ "비고": "업체 납품" }); await shot("d06-십자가-입고-창", "묵주십자가 입고 창(값을 넣은 상태)");
});
await scene("d07", async () => { await go("ds1"); await ev(`(() => { const e = [...document.querySelectorAll("main *")].find((x) => x.children.length === 0 && /^출고 기록/.test(x.textContent.trim())); e?.scrollIntoView({ block: "center" }); scrollBy(0, 120); return 1; })()`); await sleep(200); await shot("d07-수녀원-전달-현황", "재료 › 출고 › 수녀원 전달 현황('출고 기록 n')"); });
await scene("d08", async () => {
  await go("n3-thread-out"); await shot("d08-실타래-출고", "재료 › 출고 › 실타래 목록");
  await click("출고 적기"); await fill({ "전달자": "봉사자A" }); await fillIn("input[type=number]", [20, 20]); await fill({ "출고처": "내부" }); await scrollText("출고처", "dialog[open]"); await shot("d08-실타래-출고-창", "실타래 출고 창(출고처 고르기)");
});
await scene("d09", async () => { await go("n3-cut-out"); await click("출고 적기"); await fill({ "전달자": "봉사자A" }); await fillIn("input[type=number]", [400, 200]); await fill({ "출고처": "수도원" }); await fill({ "받는 수도원": "성모" }); await fill({ "교육": "요청" }); await scrollText("출고처", "dialog[open]"); await shot("d09-자른실-출고-창", "자른실 출고 창(수도원·교육·송장·같이 보냄)"); });
await scene("d10", async () => { await go("n3-cross-out"); await click("출고 적기"); await fill({ "전달자": "봉사자A" }); await fillIn("input[type=number]", [500]); await fill({ "출고처": "수도원" }); await fill({ "받는 수도원": "착한목자" }); await fill({ "택배사": "CJ대한통운", "송장": "5512345679" }); await fill({ "교육": "요청" }); await scrollText("출고처", "dialog[open]"); await shot("d10-십자가-출고-창", "묵주십자가 출고 창"); });
await scene("d11", async () => { await go("df1"); await shot("d11-묵주-입고", "완제품 › 묵주 › 입고 목록"); await click("입고 적기"); await fill({ "입고처": "착한목자" }); await fill({ "입고일": day(0), "입고 수량": 480, "방법": "방문", "메모": "직접 받아 옴" }); await shot("d11-묵주-입고-창", "묵주 입고 창(값을 넣은 상태)"); });
await scene("d12", async () => { await go("n3-r-ins"); await shot("d12-묵주-검수", "완제품 › 묵주 › 검수(위 숫자)"); await click("검수 결과 입력"); await fill({ "묶음": "묵주", "검수 단계": "3차" }); await fill({ "회수 건": "성모" }); await fill({ "검수 수량": 300, "대상": "성모 수녀회(예시)", "매듭": 4, "색상 차이": 2 }); await shot("d12-묵주-검수-창", "검수 입력 창(값을 넣은 상태)"); });
await scene("d13", async () => { await go("n3-r-ins/re"); await shot("d13-묵주-재검수", "묵주 검수 › 불합격·재검수 탭"); await click("재검수 적기"); await fill({ "검수 기록": "성요셉" }); await fill({ "재검수 수량": 5, "그래도 불합격": 1, "비고": "매듭 다시 함" }); await shot("d13-묵주-재검수-창", "재검수 창(값을 넣은 상태)"); });
await scene("d14", async () => { await go("n3-r-pack"); await shot("d14-묵주-패키징", "완제품 › 묵주 › 패키징 목록"); await click("패키징 적기"); await fill({ "패키징 수량": 200, "수도원": "성바오로", "삽지": "성탄" }); await fill({ "쓴 삽지 수": 200 }); await shot("d14-묵주-패키징-창", "패키징 창(값을 넣은 상태)"); await go("n3-r-pack/ins"); await shot("d14-묵주-삽지", "패키징 › 삽지 탭"); });
await scene("d15", async () => { await go("n3-r-out"); await shot("d15-묵주-출고", "완제품 › 묵주 › 출고 목록"); await click("출고 적기"); await fill({ "출고 수량": 100, "수도원": "성요셉", "출고지": "WYD 기념품 판매처(예시)" }); await shot("d15-묵주-출고-창", "묵주 출고 창(값을 넣은 상태)"); });
await scene("d16", async () => { await go("df2"); await shot("d16-손십자가-입고", "완제품 › 손십자가 › 입고 목록"); await click("입고 적기"); await fill({ "입고 수량": 300, "입고처": "○○상사(예시)" }); await shot("d16-손십자가-입고-창", "손십자가 입고 창(값을 넣은 상태)"); });
await scene("d17", async () => { await go("n3-c-ins"); await shot("d17-손십자가-검수", "완제품 › 손십자가 › 검수"); await go("n3-c-pack"); await shot("d17-손십자가-패키징", "완제품 › 손십자가 › 패키징"); await go("n3-c-out"); await shot("d17-손십자가-출고", "완제품 › 손십자가 › 출고"); });
await scene("d18", async () => { await go("dr1"); await shot("d18-택배-수신", "택배 › 택배 수신"); await go("ds3"); await shot("d18-택배-발송", "택배 › 택배 발송"); });
await scene("d19", async () => { await go("vcontacts"); await shot("d19-소통-연락", "소통 › 연락·문의 기록"); });

/* ---- 팀 봉사자 (리더 · 일반) ---- */
for (const [role, who] of [["leader", "리더"], ["team", "일반"]]) {
  await login(role);
  const p = role === "leader" ? "t" : "u";
  await scene(`${p}20`, async () => { await go("thome"); await drawer(); await shot(`${p}20-팀${who}-메뉴-1`, `팀 봉사자(${who}) 메뉴 서랍`); await ev(`(() => { const s = document.querySelector(".side"); const t = [...s.querySelectorAll("*")].find((x) => x.textContent.trim() === "소통"); t?.scrollIntoView({ block: "start" }); return 1; })()`); await sleep(250); await shot(`${p}20-팀${who}-메뉴-2`, `팀 봉사자(${who}) 메뉴 서랍 아래(소통, 이슈 없음)`); await reload(); });
  await scene(`${p}21`, async () => { await go("thome"); await shot(`${p}21-팀${who}-홈`, `팀 봉사자(${who}) 홈`); });
  await scene(`${p}22`, async () => { await go("tmake2"); await shot(`${p}22-팀${who}-회수`, `팀 봉사자(${who}) 수도원 완제품 관리 › 회수(단계 띠)`); await go("tins3"); await shot(`${p}22-팀${who}-검수입력`, `팀 봉사자(${who}) 수도원 완제품 관리 › 검수 입력(단계 띠)`); });
}

}

if (!LIST) writeFileSync(join(OUT, "파일목록.md"), `# 매뉴얼 사진 (${SET === "vs" ? "새 팀 봉사자 화면 #/vs" : "봉사자 새 메뉴 nav3"}, 휴대폰 312×675 · 2배)\n\n${files.map(([f, w]) => `- ${f}.jpg — ${w}`).join("\n")}\n`);
for (const e of new Set(errors)) console.log(`오류 │ ${e.split("\n").slice(0, 2).join(" ")}`);
console.log(`사진 ${files.length}장${errors.length ? ` · 오류 ${new Set(errors).size}가지` : ""}`);
process.exit(errors.length ? 1 : 0);

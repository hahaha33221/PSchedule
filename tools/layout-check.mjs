// 반응형 검사: 역할마다 화면·입력 판을 360·390·768·1024·1440px 로 열어 화면 밖으로 넘치거나 잘리는 것이 있는지 봄
//   node tools/layout-check.mjs [--shots=폴더] [--role=dept] [--only=글자] [--widths=360,390] [--focus=css] [--ls=키=값]
//   --focus: 찍기 전에 그 칸이 보이게 내림 · --ls: 찍기 전에 이 기기 설정(localStorage)을 넣음 (예: ps.findOpen=0)
// 크롬(headless)이 있어야 함. 임시 DB 에 지어낸 긴 글자 자료를 넣고 검사한 뒤 지움 (운영·내 개발 DB 는 건드리지 않음)
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const opt = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const WIDTHS = (opt("widths") || "360,390,768,1024,1440").split(",").map(Number);
const SHOTS = opt("shots"), ONLY = opt("only"), ROLE = opt("role"), FOCUS = opt("focus"), LS = opt("ls"); // --role=dept (예전 화면은 dept0, 새 메뉴는 dept3)
const CHROME = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));
if (!CHROME) { console.error("크롬을 찾을 수 없어요. CHROME_PATH 로 알려 주세요."); process.exit(2); }
const ROOT = resolve(import.meta.dirname, ".."), TMP = mkdtempSync(join(tmpdir(), "ps-layout-"));
const PORT = 18000 + Math.floor(Math.random() * 1000), B = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "server/index.mjs"], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, PORT: String(PORT), DATA_DIR: join(TMP, "db"), STATIC_DIR: join(ROOT, "public"), ADMIN_PASSWORD: "layout-check-1", BACKUP_KEEP_DAYS: "0" } });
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
admin = (await (await fetch(`${B}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "master", password: "layout-check-1" }) })).json()).token;
await call("/vs/site", "PUT", { on: false }); // 예전 봉사자 화면부터 검사하고, 맨 끝에 새 봉사자 화면(개편)을 켜서 검사

/* ---- 지어낸 자료 (긴 이름·큰 수) ---- */
const LONG = "아주긴이름의거룩한시험수도자매공동체서울관구분원", PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const unit = (await call("/me")).units.find((u) => u.name === "기념품팀")?.id ?? (await post("/admin/units", { name: "기념품팀", parentId: null })).id;
const mk = async (login, name, kinds, leader) => {
  await post("/admin/users", { login, name, ...(kinds ? { role: "volunteer" } : { unitId: unit }) });
  const id = (await call("/admin/users")).users.find((u) => u.login === login).id;
  if (kinds) await call(`/admin/users/${id}`, "PATCH", { role: "volunteer", volKinds: kinds, volLeader: !!leader });
  db.prepare("UPDATE users SET pw_changed = 1 WHERE id = ?").run(id);
  return id;
};
const ids = { admin: 1, staff: await mk("lc-staff", "직원시험"), dept: await mk("lc-dept", "부서봉사자시험긴이름", ["dept"]), team: await mk("lc-team", "팀봉사자시험", ["team"]), leader: await mk("lc-lead", "리더시험", ["team"], true) };
db.exec("UPDATE users SET pw_changed = 1");
const tok = {};
for (const [k, id] of Object.entries(ids)) {
  tok[k] = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, vol_mode, remember) VALUES (?, ?, ?, ?, 1)").run(createHash("sha256").update(tok[k]).digest("hex"), id, Date.now() + 864e5, k === "dept" ? "dept" : k === "team" || k === "leader" ? "team" : "");
}
const pj = (await post("/projects", { name: "기념품 시험 프로젝트", unitId: unit })).project.id;
const item = async (name) => (await post(`/projects/${pj}/items`, { kind: "group", name })).items.find((i) => i.name === name).id;
const gid = await item("묵주"); const cross = await item("손십자가");
const led = await post(`/project-items/${gid}/ledgers`, { name: "묵주 실타래 입출고 대장", unit: "타래", contract: 100000, options: ["빨강", "진한 파랑", "흰색", "초록", "노랑", "보라", "아주 긴 품목 이름의 특수 색상"] });
const monthSeen = new Set();
const day = (n) => new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const opts = led.options || (await call(`/stock/${led.ledger.id}`)).options;
for (let i = 0; i < 8; i++) await post(`/stock/${led.ledger.id}/moves`, { type: i < 5 ? "in" : "out", date: day(-i), qty: Object.fromEntries(opts.slice(0, 3).map((o) => [o.id, 12345 - i * 1000])), handler: "전달자 긴 이름 시험", note: "길고 긴 비고 글자가 여러 줄로 이어지는 경우를 보려는 시험 글", issue: i === 1 ? "이슈가 있어요. 박스가 젖어 왔어요." : "" });
const edu = [];
for (let i = 0; i < 6; i++) edu.push((await post("/team/orgs", { org: i ? `시험수도회${i}` : LONG, date: day(i < 3 ? -20 + i : 5 + i), startTime: "14:00", qty: 1234 * (i + 1) })).id);
const org = async (id) => (await call("/team/orgs")).orgs.find((o) => o.id === id);
await call(`/team/orgs/${edu[0]}`, "PATCH", { status: "done", attend: 23, resultNote: "특이사항 긴 글", madeQty: 1200, madeDue: "다음 달 초" });
await call(`/team/orgs/${edu[1]}`, "PATCH", { status: "delay" });
await post(`/team/orgs/${edu[0]}/inquiries`, { date: day(0), question: "완성 묵주를 언제까지 보내야 하는지 물어보셨어요. 길게 적은 문의예요." });
const mid = (await org(edu[0])).monasteryId ?? db.prepare("SELECT monastery_id AS m FROM vol_schedules WHERE id = ?").get(edu[0]).m;
await call(`/ops/monasteries/${mid}`, "PATCH", { phone: "02-0000-0000", contactName: "담당자 시험 이름", address: "서울특별시 어느구 어느길 123-45 아주 긴 건물 이름 3층 301호", note: "메모" });
for (const [dir, kind, status] of [["in", "inspect", "sent"], ["in", "inspect", "arrived"], ["in", "material_done", "ready"], ["in", "vendor", "returned"], ["out", "material_make", "ready"], ["out", "return", "sent"]])
  await post("/ops/shipments", { direction: dir, kind, partyType: kind === "vendor" ? "etc" : "monastery", partyName: kind === "vendor" ? "어느업체" : "", monasteryId: kind === "vendor" ? null : mid, status, qty: 1234, contents: "완성 묵주와 남은 실, 십자가 여러 상자", carrier: "아주긴택배회사이름", trackingNo: "123456789012345678", address: "서울특별시 어느구 어느길 123-45 아주 긴 건물 이름 3층 301호", note: "긴 메모 글자" });
await post("/team/recovery", { scheduleId: edu[0], date: day(-3), qty: 900, method: "visit", note: "직접 받음" });
await post("/ops/criteria-photos", { kind: "good", key: "knot", data: PNG }).catch(() => {});
const grp = (await post("/ops/groups", { name: "1조", leaderId: ids.leader, memberIds: [ids.team, ids.leader], active: true, note: "월요일 오전" })).groups[0].id;
await post(`/ops/groups/${grp}/assigns`, { scheduleId: edu[0], qty: 500, dueDate: day(7), note: "먼저" }).catch(() => {});
await post("/team/shifts", { date: day(4), startTime: "10:00", need: 5, note: "장소: 시험 건물 2층" });
await post("/team/daily", { date: day(-1), qty: 321, workers: "시험하나, 시험둘, 시험셋", note: "메모" });
await post("/admin/inspections", { itemId: gid, stage: 3, date: day(-1), source: LONG, checkedQty: 300, defects: { knot: 7 }, note: "불량 메모" }).catch(() => post("/admin/inspections", { itemId: gid, stage: 3, date: day(-1), source: LONG, checkedQty: 300 }));
await post("/team/issues", { kind: "thread", title: "실이 자주 끊어진다는 연락이 여러 곳에서 왔어요", body: "긴 내용" });
await post("/ops/contacts", { targetType: "monastery", monasteryId: mid, date: day(-2), method: "phone", purpose: "recovery", content: "묵주를 보내 달라고 안내", followUp: "도착하면 확인 전화", dueDate: day(-1) });
await post("/ops/purchases", { itemName: "대형 비닐팩", qty: 1000, unit: "장", amount: 1234567 }).catch(() => {});
await post("/volunteer/records", { itemId: gid, kind: "recovery", stage: "in", date: day(-1), name: LONG, qty: 12345, note: "메모" });
await post("/volunteer/records", { itemId: cross, kind: "recovery", stage: "in", date: day(-1), name: "", qty: 123, note: "" });
await post("/notices", { title: "긴 제목의 공지입니다 모두 읽어 주세요", body: "내용", audience: "all" });
const bp = (await post("/board", { title: "게시판 글 제목", body: "내용" })).id;
await post("/admin/vol-trainings", { title: "기본 교육", body: "내용", date: day(3) });
await post("/admin/vol-schedules", { title: "포장 봉사", date: day(2), startTime: "10:00", audience: "all", place: "시험 건물" });
await post("/team/docs", { category: "inspect", title: "검수 기준 자료", url: "https://example.com/a/very/long/path/that/does/not/break/easily", note: "설명" });
await call("/ops/perms", "PUT", { staffOn: true });
// 회의실 예약 현황: 방 12곳 이상·시간 겹침·중복·읽지 못한 표기·부재 캘린더
const rv = (title, startTime, endTime, location = "") => post("/events", { kind: "meeting", title, startDate: day(0), endDate: day(0), startTime, endTime, location, unitId: unit });
for (const [t, a, b] of [["[A501] 첫 회의 이름이 아주 길어서 잘려야 하는 시험 회의", "13:30", "15:30"], ["[A501호] 두 번째 시험 회의", "14:00", "17:00"], ["[A602] 같은 시험 회의", "10:00", "11:00"], ["[A602] 같은 시험 회의", "10:00", "11:00"], ["[A301] 앞", "06:00", "07:00"], ["[A301] 뒤", "07:00", "08:00"], ["[A4소] 짧은 회의", "08:00", "08:15"], ["[4A소회의실] 겹치는 짧은 회의", "08:00", "08:15"], ["[A311, A601] 두 방", "09:00", "10:00"],
  ["[A603][가나다라마바사] 시험", "11:00", "12:00"], ["A604 앞에 적은 방", "", ""], ["괄호에 적은 방 (B204)", "12:00", "13:00"], ["[본관 아주긴이름의시험용건물 지하1층] 시험", "", ""], ["[커뮤회의실] 시험", "17:00", "18:00"], ["[경당] 시험", "", ""], ["[대회의실] 시험", "18:00", "21:30"], ["[읽지못하는아주긴표기이름의시험건물과사제관] 시험", "", ""]]) await rv(t, a || null, b || null);
const cal = Number(db.prepare("INSERT INTO calendars (name, url, color) VALUES ('부재 알림', 'https://example.com/none.ics', 3)").run().lastInsertRowid);
for (const [t, i] of [["[A302] 부재 시험", 1], ["[가나다] 부재 시험", 2]]) db.prepare("INSERT INTO calendar_events (calendar_id, uid, inst, title, start_date, end_date, start_time, end_time) VALUES (?, ?, 'x', ?, ?, ?, NULL, NULL)").run(cal, "u" + i, t, day(0), day(0));
// 부재 0건(오늘+6)·5건(+1)·20건(+2): 종일·여러 날·시간 지정·여러 명·못 나누는 제목
const abs = (d, i, t, o = {}) => db.prepare("INSERT INTO calendar_events (calendar_id, uid, inst, title, start_date, end_date, start_time, end_time) VALUES (?, ?, 'x', ?, ?, ?, ?, ?)").run(cal, `ab${d}-${i}`, t, day(d + (o.from || 0)), day(d + (o.to || 0)), o.a || null, o.b || null);
for (const d of [1, 2]) for (let i = 0; i < (d === 1 ? 5 : 20); i++) {
  if (i === 0) abs(d, i, "이재호_연차"); else if (i === 1) abs(d, i, "시험가나, 시험다라, 시험마바, 시험사아, 시험자차, 시험카타_오후 반반차", { a: "21:00", b: "23:00" });
  else if (i === 2) abs(d, i, "Fr. 시험파하 휴가", { from: 0, to: 0 }); else if (i === 3) abs(d, i, "[시험]나눌 수 없는 아주 긴 제목의 부재 알림 한 줄-어디어디 다녀옴(09~18)"); else abs(d, i, `시험사람${"가나다라"[i % 4]}_오전반차`, i === 4 ? { a: "06:00", b: "08:00" } : {});
}
db.prepare("UPDATE calendar_events SET start_date = ?, end_date = ? WHERE uid = 'ab2-2'").run(day(2), day(4));
// 구글 원본이 지워진 일정: 오늘·내일, 시각 있음·종일·겹침·짧음
for (const [d, t, a, b] of [[0, "[A204] 원본이 지워진 아주 긴 이름의 회의라서 좁은 칸에서는 잘려야 하는 시험", "20:00", "21:00"], [0, "이재호 원본 지워진 종일", null, null], [1, "[A204] 원본이 지워진 아주 긴 이름의 회의라서 잘려야 함", "13:00", "14:00"], [1, "[A205] 짧게 지워짐", "08:00", "08:20"], [1, "[A205] 겹친 짧은 것", "08:00", "08:20"], [1, "이재호 원본 지워진 종일", null, null]]) {
  const x = (await post("/events", { kind: "meeting", title: t, startDate: day(d), endDate: day(d), startTime: a, endTime: b, unitId: unit, attendeeIds: [ids.staff] })).event.id;
  if (!t.includes("겹친")) db.prepare("UPDATE events SET src_calendar_id = ?, src_uid = ?, src_inst = 'x', src_state = 'gone', src_snapshot = ? WHERE id = ?").run(cal, "gone" + x, JSON.stringify({ calendarName: "WYD" }), x);
}
// 수정된 일정: 수정됨·날짜 바뀜, 시간 겹침과 함께, 옮김·취소 줄
const evs = (await call(`/events?from=${day(0)}&to=${day(0)}`)).events, evId = (t) => evs.find((e) => e.title.includes(t)).id;
await call(`/events/${evId("두 번째 시험")}`, "PATCH", { location: "본관 5층" });
await call(`/events/${evId("겹치는 짧은")}`, "PATCH", { title: "[4A소회의실] 겹치는 짧은 회의 제목도 고침" });
await call(`/events/${evId("[경당]")}`, "PATCH", { title: "[경당] 시험 제목 바꿈" });
const mv = async (title, from, b, extra) => { const id = (await post("/events", { kind: "meeting", title, startDate: from, endDate: from, startTime: "19:00", endTime: "20:00", unitId: unit, ...extra })).event.id; if (b) await call(`/events/${id}`, "PATCH", b); else await call(`/events/${id}`, "DELETE"); return id; };
// 내일 화면: 아직 안 끝난 일정이라 표시가 늘 보임 (오늘은 검사하는 시각에 따라 다름)
for (const [t, a, b, p2] of [["[A501] 겹치고 고친 회의 이름이 아주 길어서 잘려야 함", "10:00", "11:00", { location: "본관 5층" }], ["[A501] 겹친 다른 회의", "10:30", "12:00", { endTime: "12:30" }], ["[A602] 같은 시험", "14:00", "15:00", { location: "본관" }], ["[A602] 같은 시험", "14:00", "15:00", null], ["[A301] 짧은 시험", "16:00", "16:15", { endTime: "16:20" }], ["[경당] 종일 시험", null, null, { title: "[경당] 종일 시험 이름 바꿈" }]]) {
  const x = (await post("/events", { kind: "meeting", title: t, startDate: day(1), endDate: day(1), startTime: a, endTime: b, unitId: unit })).event.id;
  if (p2) await call(`/events/${x}`, "PATCH", p2);
}
// 오늘의 일정: 긴 장소 이름(넓은 칸·짧은 칸, 오늘·내일) — 칸 안에서 … 로 줄어야 함
for (const d of [0, 1]) for (const [t, a, b] of [["장소 긴 시험", "21:30", "23:00"], ["장소 긴 짧은 시험", "23:00", "23:15"]])
  await post("/events", { kind: "meeting", title: t, startDate: day(d), endDate: day(d), startTime: a, endTime: b, unitId: unit, location: "본관 아주긴이름의시험용건물 지하1층 대강당 옆 작은 회의실과 그 옆방" });
// 이름으로 모아 보기(내일): 시간이 겹치고 고친 일정(바뀐 것 3가지 → '외 1'), 겹치지 않고 고친 일정
for (const t of [admin, tok.staff]) await call("/today-keywords", "PUT", { keywords: ["시험검색"] }, t);
for (const [t, a, b, p2] of [["시험검색 겹치고 고친 회의", "15:30", "16:30", { startTime: "16:30", endTime: "17:30", location: "본관 시험실", title: "시험검색 겹치고 고친 회의 제목 바꿈 잘려야 함" }], ["시험검색 겹친 다른 회의", "17:00", "18:00"], ["시험검색 따로 고친 회의", "08:00", "09:00", { location: "별관" }]]) {
  const x = (await post("/events", { kind: "meeting", title: t, startDate: day(1), endDate: day(1), startTime: a, endTime: b, unitId: unit })).event.id;
  if (p2) await call(`/events/${x}`, "PATCH", p2);
}
await mv("[A103] 내일로 옮겨 온 이재호 회의", day(5), { startDate: day(1), endDate: day(1) });
await mv("내일에서 다른 날로 옮긴 아주 긴 제목의 회의 이름이 두 줄로 넘어가는지 보는 시험", day(1), { startDate: day(3), endDate: day(3) });
await mv("내일 취소한 회의 시험", day(1));
await mv("[A103] 옮겨 온 이재호 회의", day(2), { startDate: day(0), endDate: day(0), startTime: "21:00", endTime: "21:30" });
await mv("다른 날로 옮긴 아주 긴 제목의 회의 이름이 두 줄로 넘어가는지 보는 시험", day(0), { startDate: day(3), endDate: day(3) }, { startTime: "23:00", endTime: "23:50" });
await mv("취소한 회의 시험", day(0), null, { startTime: "23:00", endTime: "23:50" });
await call("/admin/rooms", "PUT", { rooms: ["A604호", "A4 소회의실 = 4층 소회의실", "비어 있는 아주 긴 이름의 회의실 이름", "A501", "A602", "B204"], skip: [], info: [{ name: "A604호", floor: 6, monitor: "yes", seats: "40명 이상", note: "빔프로젝터" }, { name: "A4 소회의실", floor: 4, monitor: "no", seats: "12명", note: "화이트보드 있음, 아주 긴 비고를 적었을 때도 화면 밖으로 넘치지 않는지 보는 시험" }, { name: "A501", monitor: "check", seats: "", note: "미방문" }, { name: "B204", monitor: "yes", seats: "20명 이상 30명까지도 가능함", note: "" }] });
// steps: true 단계형 메뉴 · false 예전 메뉴 · "nav3" 새 메뉴(묵주 관리 분류)
const setMenu = (steps) => call("/admin/vol-menu", "PUT", { menu: ["home", "schedule", "training", "notices", "wbs", "req", "in", "out", "recovery", "moves2", ...(steps ? ["steps2"] : []), ...(steps === "nav3" ? ["nav3"] : [])] });
const sfx = (steps) => (steps === "nav3" ? "3" : steps ? "" : "0"), tag = (steps) => (steps === "nav3" ? "(새 메뉴)" : steps ? "" : "(예전)");

/* ---- 볼 화면: 주소와 눌러 열 것(글자) ---- */
const TEAM = ["thome", "alerts", "tcal", "tedu2", "tmake2", "tins1", "tins2", "tins3", "tins5", "vschedule", "tissues", "vboard", `vboard/${bp}`, "vnotices", "vcontacts"]; // 수도회 확인·제작 진행·불량 처리·수도회 소통·실봉사자 소통·불량실 사진 모음은 팀에게 숨김(2026-12-12)
const DEPT3 = ["vhome", "n3-thread-in", "n3-cut-in", "n3-cross-in", "ds1", "n3-thread-out", "n3-cut-out", "n3-cross-out", "df1", "df1/mon", "n3-r-ins", "n3-r-ins/bad", "n3-r-ins/re", "n3-r-pack", "n3-r-pack/mon", "n3-r-pack/ins", "n3-r-out", "n3-r-out/mon", "df2", "n3-c-ins", "n3-c-ins/bad", "n3-c-ins/re", "n3-c-pack", "n3-c-pack/ins", "n3-c-out", "dr1", "ds3", "dr2", "ds2", "n3-thread-crit", "n3-work", "n3-work/ask", "n3-work/score", "vcontacts", "vissues"]; // vissues: 새 메뉴에는 없지만 주소로는 열림
const DEPT = ["vhome", "alerts", "dr1", "dr2", "ds1", "ds2", "ds3", "df1", "df2", "vcontacts", "vtraining", "vissues", "vboard", "vnotices"];
const OPS = ["dash", "mon", "ship-in", "ship-out", "stock", "cut", "buy", "contacts", "groups", "criteria", "duties"].map((k) => `ops/${k}`);
const STAFF = ["today", `today/${day(1)}`, `today/${day(2)}`, `today/${day(6)}`, "dashboard", "tasks", "meetings", "memos", "projects", `projects/${pj}`, "stock", `stock/${led.ledger.id}`, "alerts", "notices", "orgchart", "contacts"];
const RUNS = [
  ["leader", true, TEAM], ["team", true, ["tedu2", "tmake2", "tins1"]], ["dept", true, DEPT], ["dept", "nav3", DEPT3], ["leader", "nav3", ["thome", "tedu2", "tmake2", "tins3", "tins5", "tissues"]],
  ["admin", true, ["alerts", "members", "org", "backup", "board", "volunteers", ...["edu", "roster", "issue", "training", "stock", "records", "inspect", "team", "wbs", "menu"].map((k) => `volunteers/${k}`), ...OPS, "ops/perms", ...STAFF.slice(0, 9)]],
  ["staff", true, [...STAFF, ...OPS.slice(0, 5)]],
  // 예전 메뉴는 없어졌지만 예전 주소는 계속 열림 (저장된 메뉴 공개 값에 nav3·steps2 가 없어도 새 메뉴)
  ["leader", false, ["torgs", "trecov", "tinsp/records", "tinsp/shifts", "tissues", "tinsp/guide"]],
  ["dept", false, ["vhome", "vschedule", "vp/rosary", "vp/rosary/in", "vp/rosary/out", "vp/rosary/req", "vp/rosary/wbs", "vp/rosary/recovery", "vp/cross/recovery", "vstock"]]
];

// 없앤 화면의 예전 주소는 홈으로
const GONE = { leader: ["tdocs", "vdeadlines"], dept: ["tdocs", "vdeadlines"], admin: ["volunteers/deadlines"] }, HOME = { leader: "#/thome", dept: "#/vhome", admin: "#/volunteers" };

/* ---- 크롬 (CDP) ---- */
chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${join(TMP, "chrome")}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((ok, no) => { let t = ""; chrome.stderr.on("data", (c) => { t += c; const m = t.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); setTimeout(() => no(new Error("크롬이 안 떠요")), 20000); });
const port = new URL(wsUrl).port;
const page = (await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json()).webSocketDebuggerUrl;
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
// 화면 밖으로 나간 요소: 옆으로 밀어 보는 칸(표·단계 띠) 안의 것은 뺌. 글자가 칸 밖으로 잘린 단추·입력 칸도 봄
const FIND = `(() => {
  const W = document.documentElement.clientWidth, out = [];
  const dlg = document.querySelector("dialog[open]");
  const root = dlg || document.querySelector(".content") || document.body;
  if (document.documentElement.scrollWidth > W + 1) out.push("가로 스크롤 " + document.documentElement.scrollWidth + "px");
  const name = (e) => e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\\s+/).slice(0, 2).join(".") : "") + " '" + (e.innerText || e.value || e.placeholder || "").replace(/\\s+/g, " ").slice(0, 18) + "'";
  const scrolls = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth + 1 && !p.matches(".content, main, dialog, .dialog, .modal")) return true; if (o === "hidden" || o === "clip") { const r = p.getBoundingClientRect(); if (r.right <= W + 1 && r.left >= -1) return "clip"; } } return false; };
  for (const e of root.querySelectorAll("*")) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || e.closest("[hidden], .sr-only, svg")) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === "hidden" || cs.position === "fixed") continue;
    if ((r.right > W + 1.5 || r.left < -1.5) && !scrolls(e)) { out.push("밖으로 " + Math.round(r.left) + "~" + Math.round(r.right) + " " + name(e)); }
    else if (e.matches("button, .btn, .pick-tile, .seg__link, h1, h2, .vm-tag, .nav-badge") && e.scrollWidth > e.clientWidth + 2 && cs.overflowX !== "visible" && cs.textOverflow !== "ellipsis" && cs.overflowX !== "auto" && e.clientWidth > 0 && cs.display !== "inline") out.push("글자 잘림 " + name(e));
    if (out.length > 5) break;
  }
  if (dlg) { const r = dlg.getBoundingClientRect(); if (r.left < -1 || r.right > W + 1) out.push("창이 밖으로"); if (r.bottom > innerHeight + 1 && getComputedStyle(dlg).overflowY !== "auto" && !dlg.querySelector("*")) out.push("창 아래가 잘림"); }
  return out;
})()`;
const settle = async () => { let prev = ""; for (let i = 0; i < 25; i++) { await sleep(90); const cur = await ev(`document.querySelector("main")?.querySelector(".loading, .spinner") ? "..." + Math.random() : String(document.querySelector("main")?.innerHTML.length || 0)`); if (cur === prev && cur !== "0") return; prev = cur; } };
const problems = new Map(); let views = 0, dialogs = 0, clicks = 0;
const note = (key, w, list) => { for (const p of new Set(list)) { const k = `${key} │ ${p.replace(/밖으로 -?\\d+~-?\\d+/, "밖으로")}`; problems.set(k, [...(problems.get(k) || []), w]); } };
// 부서 봉사자의 검수 기록: 새 메뉴(nav3)를 켰을 때만 팀과 같은 검수 기록을 보고 적음
{
  const st = async (path, method = "GET", body) => (await fetch(`${B}/api${path}`, { method, headers: { Authorization: `Bearer ${tok.dept}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).status;
  await setMenu(false); // 저장된 메뉴 공개 값에 nav3 가 없어도 새 메뉴는 늘 켜짐
  const off = [await st("/team/inspections"), await st("/team/inspections", "POST", {})];
  const fixed = (await call("/volunteer/menu", "GET", null, tok.dept)).menu.includes("nav3");
  await setMenu("nav3");
  const on = [await st("/team/inspections"), await st("/team/inspections", "POST", {}), await st("/team/daily")];
  if (off[0] !== 200 || off[1] !== 400) note("부서 봉사자 검수 API(예전 메뉴 공개 값)", 0, [`보기 ${off[0]} · 적기 ${off[1]}`]);
  if (!fixed) note("봉사자 메뉴 고정(nav3)", 0, ["예전 값으로 저장했을 때 nav3 가 빠짐"]);
  // 손십자가 검수: 부서도 적을 수 있고, 변경 숫자는 부서 '완제품 › 손십자가 › 검수'(n3-c-ins)에, 묵주는 n3-r-ins 에
  const mineCross = await st("/team/inspections", "POST", { itemId: cross, stage: 3, date: day(0), source: "시험 손십자가 검수", checkedQty: 40, defects: {} });
  await post("/admin/inspections", { itemId: cross, stage: 3, date: day(0), source: "관리자 손십자가 검수", checkedQty: 20, defects: {} });
  await post("/admin/inspections", { itemId: gid, stage: 3, date: day(0), source: "관리자 묵주 검수", checkedQty: 20, defects: {} });
  const cnt = (await call("/changes", "GET", null, tok.dept)).counts;
  if (mineCross !== 201 || !cnt["n3-c-ins"] || !cnt["n3-r-ins"]) note("부서 봉사자 손십자가 검수(새 메뉴)", 0, [`적기 ${mineCross} · 숫자 손십자가 ${cnt["n3-c-ins"] || 0} · 묵주 ${cnt["n3-r-ins"] || 0}`]);
  // 재료(2단계 A): 십자가 대장 · 자른실 대장(관리자 버튼) · 출고처(수도원 교육·내부 실커팅·팀·외부) · 택배 같이 보냄 · 자른실 작업
  const xl = await post(`/project-items/${gid}/ledgers`, { name: "묵주십자가 입출고", unit: "개", options: ["워터마크", "로고십자가", "손십자가"] });
  const xo = xl.options || (await call(`/stock/${xl.ledger.id}`)).options;
  await post(`/stock/${xl.ledger.id}/moves`, { type: "in", date: day(-3), qty: { [xo[0].id]: 5000, [xo[1].id]: 300 } });
  // 자른실 대장은 저절로 생김 (부서 봉사자가 자른실 화면을 열면 바로 있음, 관리자 버튼 없이)
  const cutL = (await call("/volunteer/cut", "GET", null, tok.dept)).ledgerId;
  if (!cutL || (await call("/volunteer/cut-ledger", "POST", {})).ledgerId !== cutL) note("자른실 대장 저절로 만들기", 0, [`대장 ${cutL}`]);
  const co = (await call(`/volunteer/stock/${cutL}`)).options;
  const vo = (b, l = led.ledger.id) => post(`/volunteer/stock/${l}/moves`, { type: "out", date: day(0), confirmed: true, ...b });
  await vo({ qty: { [opts[0].id]: 30 }, dest: "cut" });
  await vo({ qty: { [opts[1].id]: 7 }, dest: "team", destName: "시험 팀 봉사자 이름이 아주 긴 경우" });
  await post("/volunteer/cut-jobs", { date: day(0), optionId: co[0].id, rawQty: 6, cutQty: 1200, workers: "시험봉사자 셋" });
  await post("/ops/stock/adjust", { ledgerId: cutL, optionId: co[co.length - 1].id, actualQty: 500, date: day(0), note: "첫 재고" });
  const xm = (await vo({ qty: { [xo[0].id]: 120 }, dest: "monastery", destMonasteryId: mid, scheduleId: edu[0], parcel: { carrier: "우체국", trackingNo: "123456789012345" } }, xl.ledger.id)).newMoveId;
  const cm = await vo({ qty: { [co[0].id]: 400 }, dest: "monastery", destMonasteryId: mid, scheduleId: edu[0], withMoveId: xm }, cutL);
  const sh = (await call(`/volunteer/stock/${cutL}`)).moves.find((m) => m.id === cm.newMoveId)?.shipment;
  const ed = (await call(`/volunteer/projects/${pj}`)).visits?.find((v) => v.id === edu[0]);
  if (!sh || !ed || ed.threadMoves !== 400 || ed.crossMoves !== 120) note("재료 출고(새 메뉴)", 0, [`같이 보냄 ${!!sh} · 교육 실 ${ed?.threadMoves} 십자가 ${ed?.crossMoves}`]);
  // 수도원 방문 사진: 팀 봉사자·관리자가 올림(부서·직원은 못 올림), 모두 봄, 지우기는 올린 사람·관리자. 사진이 있는 교육은 못 지움
  const sa = async (path, method, body, t) => (await fetch(`${B}/api${path}`, { method, headers: { Authorization: `Bearer ${t}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).status;
  const vp = [await sa(`/ops/visits/${edu[0]}/photos`, "POST", { data: PNG }, tok.team), await sa(`/ops/visits/${edu[0]}/photos`, "POST", { data: PNG }, tok.dept), await sa(`/ops/visits/${edu[0]}/photos`, "POST", { data: "aGVsbG8=" }, tok.team)];
  const vpl = await call(`/ops/monasteries/${mid}/photos`, "GET", null, tok.dept), vph = vpl.visits.find((v) => v.id === edu[0])?.photos || [];
  const vpd = vph[0] ? [await sa(`/ops/visit-photos/${vph[0].id}`, "GET", null, tok.staff), await sa(`/ops/visit-photos/${vph[0].id}`, "DELETE", null, tok.leader)] : [];
  await call(`/ops/visits/${edu[5]}/photos`, "POST", { data: PNG }, tok.team);
  const vdel = await sa(`/team/orgs/${edu[5]}`, "DELETE", null, tok.leader);
  if (vp.join() !== "201,403,400" || vph.length !== 1 || vpl.canAdd || vph[0].canDelete || vpd.join() !== "200,403" || vdel !== 400) note("수도원 방문 사진", 0, [`올리기 ${vp} · 목록 ${vph.length} · 보기·남이 지우기 ${vpd} · 교육 지우기 ${vdel}`]);
  const vsum = (await call("/ops/visit-photos", "GET", null, tok.dept)).monasteries.find((x) => x.id === mid);
  if (!vsum || vsum.n !== 1) note("수녀원 전달 현황 방문 사진 목록", 0, [JSON.stringify(vsum)]);
  // 하루 봉사 기록은 팀 메뉴에서 뺌: 서버 기능은 그대로(적기 201), 봉사자 알림 숫자에는 안 셈
  const dly = await sa("/team/daily", "POST", { date: day(0), qty: 3 }, tok.team);
  const tcnt = (await call("/changes", "GET", null, tok.leader)).counts;
  if (dly !== 201 || "tins5" in tcnt) note("하루 봉사 기록 메뉴에서 빼기", 0, [`적기 ${dly} · 알림 ${JSON.stringify(tcnt)}`]);
  // [A] 실 봉사자 '내 작업': 작업 1건 = 받은 실타래(색마다) + 전달 여러 번(색마다 자른실) → 관리자·리더가 전달마다 색별 수량 확인 → 자른실 대장 입고(ref cutdeliv). 우선 전달 요청(색·수량·기한) → 봉사자 답(가능·불가능) → 전달하면 닫힘
  await vo({ qty: { [opts[2].id]: 9 }, dest: "worker", destUserId: ids.dept }); // 실타래 출고 → 작업 등록 때 참고 수량
  const wa = [await sa(`/volunteer/stock/${cutL}/moves`, "POST", { type: "out", date: day(0), confirmed: true, qty: { [co[0].id]: 1 }, dest: "worker", destUserId: ids.dept }, admin),
    await sa(`/volunteer/stock/${led.ledger.id}/moves`, "POST", { type: "out", date: day(0), confirmed: true, qty: { [opts[2].id]: 1 }, dest: "worker", destUserId: ids.team }, admin),
    await sa("/volunteer/work/manage", "GET", null, tok.dept), await sa("/volunteer/work/requests", "POST", { userId: ids.dept, note: "먼저 부탁해요" }, tok.team),
    await sa("/volunteer/work/requests", "POST", { userId: ids.dept, optionId: co[2].id, qty: 200, dueDate: day(5), note: "수도원 발송이 급해요" }, admin), await sa("/volunteer/work/manage", "GET", null, tok.leader)]; // 팀 리더의 실봉사자 소통은 숨김(2026-12-12): 403
  const wReq = (await call("/ops/counts", "GET", null, tok.dept)).counts["n3-work"], w0 = await call("/volunteer/work", "GET", null, tok.dept), rqId = w0.requests[0]?.id;
  wa.push(await sa(`/volunteer/work/requests/${rqId}/answer`, "POST", { answer: "yes" }, tok.leader), await sa(`/volunteer/work/requests/${rqId}/answer`, "POST", { answer: "yes" }, tok.dept));
  const wAns = (await call("/ops/counts", "GET", null, tok.dept)).counts["n3-work"], wMgr = (await call("/volunteer/work/manage")).workers.find((w) => w.id === ids.dept);
  const work = { recvDate: day(-2), threads: { [opts[2].id]: 6, [opts[0].id]: 2 }, deliveries: [{ date: day(-1), qty: { [co[2].id]: 500, [co[0].id]: 300 } }] };
  wa.push(await sa("/volunteer/work/works", "POST", { ...work, deliveries: [{ date: day(-3), qty: { [co[2].id]: 5 } }] }, tok.dept), await sa("/volunteer/work/works", "POST", work, tok.leader), await sa("/volunteer/work/works", "POST", work, tok.dept));
  const w1 = await call("/volunteer/work", "GET", null, tok.dept), wk = w1.works[0], did = wk?.deliveries[0]?.id;
  const wLead = (await call("/ops/counts")).counts["n3-work"], wLeadT = (await call("/ops/counts", "GET", null, tok.leader)).counts["n3-work"];
  wa.push(await sa(`/volunteer/work/deliveries/${did}/receive`, "POST", { qty: { [co[2].id]: 480 } }, tok.team), await sa(`/volunteer/work/deliveries/${did}/receive`, "POST", { qty: { [co[2].id]: 480 }, note: "세어 보니 480" }, admin),
    await sa(`/volunteer/work/works/${wk?.id}`, "DELETE", null, tok.dept),
    await sa(`/volunteer/work/works/${wk?.id}`, "PUT", { ...work, deliveries: [{ id: did, date: day(-1), qty: { [co[2].id]: 1 } }, { date: day(0), qty: { [co[1].id]: 50 } }] }, tok.dept));
  const hin = db.prepare("SELECT coalesce(sum(q.qty), 0) AS q FROM stock_moves m JOIN stock_qty q ON q.move_id = m.id WHERE m.ref_type = 'cutdeliv' AND m.ref_id = ? AND m.ledger_id = ?").get(did, cutL).q;
  const w2 = await call("/volunteer/work", "GET", null, tok.dept), wk2 = w2.works[0];
  wa.push(await sa(`/volunteer/work/deliveries/${did}/unreceive`, "POST", {}, admin));
  const hin2 = db.prepare("SELECT count(*) AS n FROM stock_moves WHERE ref_type = 'cutdeliv' AND ref_id = ?").get(did).n;
  wa.push(await sa(`/volunteer/work/deliveries/${did}/receive`, "POST", {}, admin));
  if (wa.join() !== "400,400,403,403,201,403,403,200,400,403,201,403,200,400,200,200,200" || !wReq || wAns || wMgr?.request?.answer !== "yes" || wk?.status !== "done" || wk?.cutTotal !== 800 || w1.me.ledgerThread !== 9 || w1.me.recvThread !== 8 || w1.ledgerGot.length !== 1
    || w1.requests.length || !wLead || wLeadT != null || hin !== 780 || wk2?.deliveries.length !== 2 || wk2.deliveries[0].status !== "received" || wk2.deliveries[0].total !== 800 || w2.me.receivedCut !== 780 || w2.total.cut !== 780 || w2.total.people !== 1 || !w2.canWork || w2.canManage || hin2)
    note("실 봉사자 내 작업", 0, [`${wa} · 숫자 ${wReq}/${wAns}/${wLead} · 답 ${wMgr?.request?.answer} · 작업 ${wk?.status} ${wk?.cutTotal} · 출고 ${w1.me.ledgerThread} 받은 ${w1.me.recvThread} · 입고 ${hin}/${hin2} · 전달 ${wk2?.deliveries.length} · 받은 ${w2.me.receivedCut} 전체 ${w2.total.cut}/${w2.total.people}`]);
  // [C'] 다녀온 수도회 사진을 대표 사진으로 고르기 (그 수도회 사진만)
  const vpOther = db.prepare("SELECT p.id FROM visit_photos p JOIN vol_schedules s ON s.id = p.schedule_id WHERE s.monastery_id = ? LIMIT 1").get(mid)?.id;
  const cvp = [await sa(`/ops/monasteries/${mid}/cover`, "PUT", { visitPhotoId: vpOther }, tok.team), await sa(`/ops/monasteries/${mid}/cover`, "PUT", { visitPhotoId: 999999 }, tok.team)];
  if (cvp.join() !== "200,400") note("다녀온 수도회 사진을 대표 사진으로", 0, [String(cvp)]);
  // [B] 실타래 검수 기준: 적기·사진은 관리자와 리더 봉사자, 보기는 모두
  const tc = [await sa("/ops/thread-criteria", "POST", { title: "보풀", body: "보풀이 일어난 실은 빼요" }, tok.dept), await sa("/ops/thread-criteria", "POST", { title: "보풀이 잘 보이는 실", body: "불량 예: 보풀이 많이 일어남" }, tok.leader)];
  const tci = (await call("/ops/thread-criteria", "GET", null, tok.dept)).items[0];
  tc.push(await sa(`/ops/thread-criteria/${tci?.id}/photos`, "POST", { kind: "bad", data: PNG }, tok.leader), await sa(`/ops/thread-criteria/${tci?.id}/photos`, "POST", { kind: "bad", data: PNG }, tok.dept));
  const tcd = await call("/ops/thread-criteria", "GET", null, tok.dept);
  tc.push(await sa("/ops/thread-criteria", "GET", null, tok.team), await sa(`/ops/thread-criteria/${tci?.id}/photos`, "POST", { kind: "ok", data: PNG }, tok.team));
  const tct = await call("/ops/thread-criteria", "GET", null, tok.team);
  if (tc.join() !== "403,201,201,403,200,403" || tct.canEdit || !(await call("/ops/thread-criteria", "GET", null, tok.leader)).canEdit || tcd.canEdit || tcd.items[0].bad.length !== 1) note("실타래 검수 기준", 0, [`${tc} · 사진 ${tcd.items[0]?.bad.length}`]);
  // [C] 수도회 대표 사진 1장: 팀 봉사자·관리자가 올림, 부서는 못 올림, 모두 봄
  const cv = [await sa(`/ops/monasteries/${mid}/cover`, "PUT", { data: PNG }, tok.team), await sa(`/ops/monasteries/${mid}/cover`, "PUT", { data: PNG }, tok.dept), await sa(`/ops/monasteries/${mid}/cover`, "GET", null, tok.dept)];
  if (cv.join() !== "200,403,200" || !(await call("/ops/monasteries", "GET", null, tok.dept)).monasteries.find((m) => m.id === mid)?.coverAt) note("수도회 대표 사진", 0, [String(cv)]);
  // [D] 검수 봉사일: 끝 시간 · 구분(평일 저녁·주말), 조 없이 누구나 신청
  const sv = [await sa("/team/shifts", "POST", { date: day(3), startTime: "19:00", endTime: "21:00", slot: "evening", need: 3 }, tok.leader), await sa("/team/shifts", "POST", { date: day(3), startTime: "19:00", endTime: "18:00", need: 3 }, tok.leader),
    await sa("/team/shifts", "POST", { date: day(3), startTime: "19:00", slot: "night", need: 3 }, tok.leader)];
  const shf = (await call("/team/shifts", "GET", null, tok.team)).shifts.find((x) => x.slot === "evening");
  sv.push(await sa(`/team/shifts/${shf?.id}/signup`, "POST", { on: true }, tok.team));
  if (sv.join() !== "201,400,400,200" || shf?.endTime !== "21:00") note("검수 봉사일 시간·구분", 0, [`${sv} · 끝 ${shf?.endTime}`]);
  // [F] 수도회 고정 번호: 목록·/api/me 에 번호, 새 수도회는 가장 큰 번호 + 1
  { const before = (await call("/ops/monasteries")).monasteries, max = Math.max(0, ...before.map((m) => m.no || 0));
    const add = await call("/ops/monasteries", "POST", { name: "번호 시험 수도회" }), mine = add.monasteries?.find((m) => m.name === "번호 시험 수도회");
    const me = await call("/me", "GET", null, tok.team), dup = new Set(before.map((m) => m.no)).size !== before.length;
    if (before.some((m) => m.no == null) || dup || mine?.no !== max + 1 || !me.monNos?.some(([id, no]) => id === mine?.id && no === mine?.no)) note("수도회 고정 번호", 0, [`빈 번호 ${before.filter((m) => m.no == null).length} · 겹침 ${dup} · 새 번호 ${mine?.no}/${max + 1}`]);
    /* 지운 뒤에도 번호가 그대로인 것은 DB 시험으로 확인 (여기서 지우면 '수도회 추가' 알림이 지운 기록을 가리켜 알림 검사에 걸림) */ }
  // [E] 수도회 소통: 팀 봉사자 메뉴에서 숨김(2026-12-12) → 팀 봉사자·리더는 화면 API·담당 정하기 403, 건수도 안 옴. 관리자는 그대로(담당 정하기·문의 기록)
  const eLogs = (await call("/ops/mon-comm")).monasteries.find((m) => m.id === mid)?.logs || 0;
  const ea = [await sa(`/ops/monasteries/${mid}/assignees`, "PUT", { userIds: [ids.team] }, tok.team), await sa(`/ops/monasteries/${mid}/assignees`, "PUT", { userIds: [ids.team] }, tok.leader),
    await sa(`/ops/monasteries/${mid}/assignees`, "PUT", { userIds: [ids.team, ids.leader] }, admin), await sa("/ops/mon-comm", "GET", null, tok.dept), await sa("/ops/mon-comm", "GET", null, tok.team), await sa("/ops/mon-comm", "GET", null, tok.leader),
    await sa("/ops/contacts", "POST", { targetType: "monastery", monasteryId: mid, date: day(0), method: "phone", purpose: "thread", content: "문의: 재료는 언제 오나요?\n응대: 재고가 들어오는 대로 차례로 보내 드림", followUp: "보낼 때 미리 연락" }, tok.team)];
  const ec = await call("/ops/mon-comm"), em = ec.monasteries.find((m) => m.id === mid);
  const eCnt = (await call("/ops/counts", "GET", null, tok.team)).counts, eCntL = (await call("/ops/counts", "GET", null, tok.leader)).counts;
  const eHidden = ["tedu1", "tmake1", "tins4", "tmoncomm", "n3-work"].filter((k) => k in eCnt || k in eCntL);
  if (ea.join() !== "403,403,200,403,403,403,201" || em?.assignees.length !== 2 || em.logs !== eLogs + 1 || !ec.canAssign || eHidden.length)
    note("수도회 소통 (팀에게 숨김)", 0, [`${ea} · 담당 ${em?.assignees.length} 기록 ${em?.logs} · 팀에 온 숫자 ${eHidden}`]);
  // 택배 영수증 사진: 부서 봉사자·관리자 (팀 봉사자는 못 올림), 4장까지
  const shipId = (await call("/ops/shipments", "GET", null, tok.dept)).shipments[0].id;
  const rp = [await sa(`/ops/shipments/${shipId}/photos`, "POST", { data: PNG }, tok.dept), await sa(`/ops/shipments/${shipId}/photos`, "POST", { data: PNG }, tok.team)];
  for (let i = 0; i < 3; i++) await call(`/ops/shipments/${shipId}/photos`, "POST", { data: PNG }, tok.dept);
  rp.push(await sa(`/ops/shipments/${shipId}/photos`, "POST", { data: PNG }, tok.dept));
  const rs = (await call("/ops/shipments", "GET", null, tok.team)).shipments.find((x) => x.id === shipId);
  rp.push(await sa(`/ops/shipment-photos/${rs.photos[0].id}`, "GET", null, tok.team), await sa(`/ops/shipment-photos/${rs.photos[0].id}`, "DELETE", null, tok.team), await sa(`/ops/shipment-photos/${rs.photos[0].id}`, "DELETE", null, tok.dept));
  if (rp.join() !== "201,403,400,200,403,200" || rs.photos.length !== 4 || rs.canPhoto) note("택배 영수증 사진", 0, [`${rp} · ${rs.photos.length}장`]);
  // 완제품(2단계 B, 묵주): 부서가 입고(=팀 회수) → 검수 → 재검수 → 삽지 대장 → 패키징(삽지) → 출고, 숫자가 이어지는지
  const recSt = await st("/team/recovery", "POST", { scheduleId: edu[0], date: day(0), qty: 500, method: "visit", note: "시험 입고", confirmed: true });
  const insId = (await post("/admin/inspections", { itemId: gid, stage: 3, date: day(0), source: "시험 수도원 검수", checkedQty: 400, defects: { [(await call("/team/inspections")).types[0]]: 30 } })).id;
  await post("/volunteer/fin/rosary/recheck", { inspectionId: insId, date: day(0), checkedQty: 20, failQty: 4 });
  await post("/volunteer/insert-ledger", { designs: "기본 삽지, 아주 긴 이름의 성탄 특별 삽지 디자인" });
  const io = (await call("/volunteer/fin/rosary")).inserts.options;
  await post("/volunteer/fin/rosary/pack", { date: day(0), qty: 150, monasteryId: mid, insertOptionId: io[0].id, confirmed: true });
  await post("/volunteer/fin/rosary/out", { date: day(0), qty: 60, dest: "시험 행사장 이름이 아주 긴 경우", monasteryId: mid, confirmed: true });
  const fs = (await call("/volunteer/fin/rosary")).sum;
  if (recSt !== 201 || fs.packed !== 150 || fs.out !== 60 || fs.canOut !== 90 || fs.rechecked !== 20 || fs.waitPack !== fs.pass - 150) note("완제품 묵주 흐름(새 메뉴)", 0, [`입고 ${recSt} · ${JSON.stringify(fs)}`]);
  // 완제품(2단계 C, 손십자가): 입고 = 완제품 기록(입고 단계), 검수는 위의 손십자가 검수(60개), 패키징·출고는 묵주와 같은 표에 묶음만 손십자가
  const crIn = await st("/volunteer/records", "POST", { itemId: cross, kind: "recovery", stage: "in", date: day(0), name: "시험 입고처", qty: 100, confirmed: true });
  await post("/volunteer/records", { itemId: cross, kind: "recovery", stage: "packed", date: day(-5), name: "", qty: 7, confirmed: true }); // 예전 단계 기록 (합계에 안 들어감)
  // 1차(수도회 자체) 검수는 기록으로만: 숫자에 안 들어가고 재검수도 못 적음
  const own1 = (await post("/admin/inspections", { itemId: cross, stage: 1, date: day(0), source: "시험 수도회 자체 검수", checkedQty: 50, defects: { [(await call("/team/inspections")).types[0]]: 5 } })).id;
  const re1 = await st("/volunteer/fin/cross/recheck", "POST", { inspectionId: own1, date: day(0), checkedQty: 5, failQty: 0 });
  if (re1 !== 400) note("1차 검수 재검수 막기(새 메뉴)", 0, [`상태 ${re1}`]);
  await post("/volunteer/fin/cross/pack", { date: day(0), qty: 30, insertOptionId: io[1].id, insertQty: 30, confirmed: true });
  await post("/volunteer/fin/cross/out", { date: day(0), qty: 10, dest: "시험 판매처", confirmed: true });
  const cs = (await call("/volunteer/fin/cross")).sum;
  if (crIn !== 201 || cs.in < 100 || cs.checked !== 60 || cs.waitInspect !== cs.in - 60 || cs.packed !== 30 || cs.canOut !== 20) note("완제품 손십자가 흐름(새 메뉴)", 0, [`입고 ${crIn} · ${JSON.stringify(cs)}`]);
  if (on[0] !== 200 || on[1] !== 400 || on[2] !== 403) note("부서 봉사자 검수 API(새 메뉴 켬)", 0, [`보기 ${on[0]} · 적기 ${on[1]}(빈 값이면 400) · 다른 팀 API ${on[2]}`]);
}
const shot = async (file) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); if (FOCUS) { await ev(`document.querySelector(${JSON.stringify(FOCUS)})?.scrollIntoView({ block: "start" }); scrollBy(0, -64); 1`); await sleep(150); } const r = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 60 }); writeFileSync(join(SHOTS, `${file.replace(/[^\w가-힣.-]+/g, "_")}.jpg`), Buffer.from(r.data, "base64")); };
for (const [role, steps, list] of RUNS) {
  if (ROLE && ROLE !== role + sfx(steps)) continue;
  await setMenu(steps);
  await cdp("Page.navigate", { url: `${B}/manifest.webmanifest` }); await sleep(150);
  await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ps.token", ${JSON.stringify(tok[role])}); ${LS ? `localStorage.setItem(${JSON.stringify(LS.split("=")[0])}, ${JSON.stringify(LS.split("=").slice(1).join("="))});` : ""} 1`);
  for (const w of WIDTHS) {
    await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: w < 600 ? 800 : 900, deviceScaleFactor: 1, mobile: w < 600 });
    await cdp("Page.navigate", { url: `${B}/` }); await sleep(500);
    for (const path of list) {
      const key = `${role}${tag(steps)} ${path}`;
      if (ONLY && !key.includes(ONLY)) continue;
      await ev(`location.hash = "#/${path}"; document.querySelector(".push-ask")?.remove(); 1`); await settle();
      await ev(`for (const d of document.querySelectorAll("main details")) d.open = true; 1`); await sleep(120); // 접힌 칸도 펼쳐서
      views++;
      note(key, w, await ev(FIND));
      // 불량실 사진 모음 카드: 안쪽 여백(12px 이상), 머리줄·설명·두 구역이 카드 안, 사진 칸이 구역 안·정사각형
      if (/thread-?crit$/.test(path)) note(`${key} 카드`, w, await ev(`[...document.querySelectorAll("main .tcrit")].flatMap((c, i) => { const r = c.getBoundingClientRect(), out = [], pl = parseFloat(getComputedStyle(c).paddingLeft);
        if (pl < 12) out.push("카드 안 여백 " + pl + "px");
        for (const e of c.children) { const b = e.getBoundingClientRect(); if (b.width && (b.left < r.left + 11.5 || b.right > r.right - 11.5)) out.push("카드 테두리에 붙음 " + e.className); }
        for (const z of c.querySelectorAll(".tcrit__zone")) { const zr = z.getBoundingClientRect(); for (const e of z.querySelectorAll(".tcrit__cell, .tcrit__none, .tcrit__zhead")) { const b = e.getBoundingClientRect(); if (b.left < zr.left + 4 || b.right > zr.right - 4) out.push("구역 밖으로 " + e.className); if (e.matches(".tcrit__cell") && Math.abs(b.width - b.height) > 2) out.push("사진 칸이 정사각형이 아님"); } }
        if (c.querySelectorAll(".tcrit__zone").length !== 2) out.push("구역 수");
        return out; }).concat(document.querySelector("main .tcrit") ? [] : ["카드가 없음"])`));
      await shot(`${role}${sfx(steps)}-${path}-${w}`);
      // 입력 판: 이 화면의 적기·추가 단추와 첫 줄·첫 카드를 눌러 봄 (저장하지 않고 닫음)
      const pick = `(() => { const m = document.querySelector("main"); if (!m) return 0; const b = [...m.querySelectorAll("button")].filter((x) => x.getClientRects().length && !x.disabled && !x.matches(".pick-tile, .vm-card, .alert, [role=tab]") && /회의실 관리|^읽지못하는|적기|추가|등록|만들기|기록$|배분$|요청$|올리기|고치기|입력$|알려|물량 배정/.test(x.textContent.trim()) && !/지우기|모두 읽음|사진 올리기/.test(x.textContent)).slice(0, 4); const r = [...m.querySelectorAll("tr.stock-row, button.vm-card, li.stock-row")].filter((x) => x.getClientRects().length).slice(0, 2); window.__t = [...new Set([...b, ...r])]; return window.__t.length; })()`; // 다시 그려지면 단추가 바뀌므로 누를 때마다 다시 찾음
      const n = await ev(pick);
      for (let i = 0; i < n; i++) {
        await ev(pick);
        const label = await ev(`(() => { const t = window.__t[${i}]; if (!t?.isConnected) return ""; const s = t.textContent.trim().slice(0, 14); t.click(); return s || "-"; })()`);
        if (!label) continue;
        await sleep(160);
        const open = await ev(`!!document.querySelector("dialog[open]")`);
        if (open) { dialogs++; note(`${key} › '${label}'`, w, await ev(FIND)); await shot(`${role}${sfx(steps)}-${path}-${w}-창${i}`); }
        await ev(`(() => { document.querySelector("dialog[open]")?.close(); return 1; })()`);
        await sleep(60);
        if ((await ev("location.hash")) !== `#/${path}`) break;
      }
    }
  }
  if (!ONLY) for (const g of GONE[role] || []) { await ev(`location.hash = "#/${g}"; 1`); await sleep(700); const at = await ev("location.hash"); if (at !== HOME[role]) note(`${role}${tag(steps)} 없앤 주소 ${g}`, 360, [`${at} 로 감`]); }
  // 알림을 눌러 그 기록까지 가는지: 종류마다 하나씩 (지운 기록은 안내만)
  if (!ONLY || ONLY === "alerts") {
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false });
    const list0 = (await call("/changes", "GET", null, tok[role])).changes, seen = new Set();
    for (const [i, c] of list0.entries()) {
      if (seen.has(c.topic + c.action)) continue; seen.add(c.topic + c.action);
      await ev(`sessionStorage.removeItem("ps.volPreview"); location.hash = "#/today"; 1`); await cdp("Page.reload"); await sleep(700);
      await ev(`location.hash = "#/alerts"; document.querySelector(".push-ask")?.remove(); 1`); await settle();
      const ok = await ev(`(() => { const b = document.querySelectorAll(".alert")[${i}]; if (!b) return 0; b.click(); return 1; })()`);
      if (!ok) break;
      let r; for (let k = 0; k < 60; k++) { await sleep(150); r = await ev(`({ hash: location.hash, open: !!document.querySelector("dialog[open]"), flash: !!document.querySelector(".is-flash"), toast: [...document.querySelectorAll(".toast")].map((x) => x.textContent).join("/") })`); if (r.open || r.flash || /찾을 수/.test(r.toast)) break; if (k > 8 && (!c.refId || ["board", "proj", "ledger", "stockops", "criteria", "need"].includes(c.topic) || c.action === "delete" || c.link.startsWith("projects/"))) break; }
      clicks++;
      if (opt("verbose")) console.log(`${role}${sfx(steps)} 알림 ${c.label}(${c.topic}·${c.action}) '${c.title}' → ${r.hash} ${r.open ? "창" : r.flash ? "표시" : ""} ${r.toast}`);
      if (/찾을 수/.test(r.toast) || r.hash === "#/alerts" || (c.refId && !r.open && !r.flash && !r.toast && !["board", "proj", "ledger", "stockops", "criteria", "need"].includes(c.topic) && !c.link.startsWith("projects/"))) note(`${role}${tag(steps)} 알림 '${c.label}' ${c.topic} → ${r.hash}`, 1024, [r.toast || "기록이 안 열림"]);
    }
    await ev(`sessionStorage.removeItem("ps.volPreview"); document.querySelector("dialog[open]")?.close(); 1`); await cdp("Page.reload"); await sleep(600);
  }
  // 왼쪽 메뉴 서랍 (휴대폰)
  if (!ONLY) { await cdp("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true }); await ev(`document.querySelector(".mobilebar .icon-btn")?.click(); 1`); await sleep(350);
    note(`${role}${tag(steps)} 메뉴`, 360, await ev(`(() => { const s = document.querySelector(".side"); const W = innerWidth; return [...s.querySelectorAll(".side__link, .nav-badge")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > Math.min(W, s.getBoundingClientRect().right) + 1).map((e) => "메뉴 밖으로 '" + e.innerText.slice(0, 14) + "'"); })()`));
    // 묶음 제목은 굵고 크게, 팀은 교육 관리 → 소통 → 수도원 완제품 관리, 팀(리더 포함)에게 숨긴 6개 화면은 메뉴에 없고 단계 번호는 1부터 이어짐
    if (steps && ["leader", "team", "dept"].includes(role)) { const m = await ev(`(() => { const L = [...document.querySelectorAll(".side .side__catlabel")].filter((e) => e.getClientRects().length); const cs = L.map((e) => getComputedStyle(e)); return { cats: L.map((e) => e.innerText.trim()), weak: cs.filter((c) => +c.fontWeight < 700 || parseFloat(c.fontSize) < 14).length, links: [...document.querySelectorAll(".side .side__link .side__text")].map((e) => e.innerText.trim()), nums: [...document.querySelectorAll(".side .side__cat")].map((g) => [...g.querySelectorAll(".side__stepnum")].map((e) => e.textContent).join(",")) }; })()`);
      const want = role === "dept" ? null : ["교육 관리", "소통", "수도원 완제품 관리"], bad = [];
      if (!m.cats.length || m.weak) bad.push(`묶음 제목 ${m.weak}/${m.cats.length}개가 작거나 가늘어요`);
      if (want && m.cats.join() !== want.join()) bad.push(`묶음 순서 ${m.cats.join("→")}`);
      const HIDE = ["수도회 확인", "수도회 소통", "실봉사자 소통", "불량실 사진 모음", "제작 진행", "불량 처리"];
      if (role !== "dept") for (const x of HIDE) if (m.links.includes(x)) bad.push(`숨길 메뉴 '${x}'`);
      for (const n of m.nums) if (n && n !== n.split(",").map((_, i) => i + 1).join(",")) bad.push(`단계 번호 ${n}`);
      if (role === "dept" && steps === "nav3" && (!m.links.includes("불량실 사진 모음") || m.cats.at(-1) !== "소통")) bad.push(`부서 메뉴 ${m.cats.join("→")}`);
      note(`${role}${tag(steps)} 메뉴 묶음`, 360, bad); }
    await shot(`${role}${sfx(steps)}-메뉴-360`);
    // 팀(리더 포함)에게 숨긴 화면의 예전 주소 → 가장 가까운 남은 화면
    if (steps && ["leader", "team"].includes(role)) { const bad = [];
      for (const [from, to] of [["tedu1", "tedu2"], ["tmake1", "tmake2"], ["tins4", "tins3"], ["tmoncomm", "thome"], ["tcutmgr", "thome"], ["tthreadcrit", "thome"]]) {
        await ev(`location.hash = "#/${from}"; 1`); await settle(); const at = await ev("location.hash"); if (at !== `#/${to}`) bad.push(`#/${from} → ${at}`); }
      note(`${role}${tag(steps)} 숨긴 화면 주소`, 360, bad); } }
}
let MIDNAME = "";
/* ---- 봉사자 사이트 개편 (#/vs, 팀 봉사자 전용): 새 화면을 켜고 관리자 목록 계정(lc-lead, 팀)·보기만 하는 팀 봉사자(lc-team)·직원 관리자. 부서 봉사자는 예전 화면 ---- */
if (!ROLE || ROLE.startsWith("vs")) {
  await call("/vs/site", "PUT", { on: true });
  await call("/vs/admins", "PUT", { logins: ["lc-lead"] });
  await call(`/vs/roles/${ids.team}`, "PUT", { role: "edu" }, tok.leader); // 내 프로필: 팀 봉사자 = 교육·검수, 리더는 기본(통합)
  await call("/vs/inspectors", "PUT", { logins: ["lc-lead"] });
  const A = tok.leader, V = tok.team;
  for (const [d, k, t] of [[0, "edu", "묵주 교육 (아주 긴 제목의 시험 교육 일정 이름이 좁은 칸에서 잘리는지)"], [3, "thread", "실 자르기"], [4, "inspect", "검수 봉사"]]) await post("/vs/events", { date: day(d), kind: k, title: t, detail: "10:00~12:00\n인원 10명\n준비물: 가위, 실" }, A);
  await post("/vs/supply", { date: day(-1), person: "봉사자 긴 이름 시험", skeins: 12345, note: "택배로 받음 아주 긴 비고 글자 시험" }, A);
  // 개별 실봉사 현황표: 팀 봉사자(lc-team) 줄 + 이름만 줄 (값은 글)
  await post("/vs/thread-status", { userId: ids.team, person: "봉사자 긴 이름 시험 세례명", state: "collect", cutWork: 1200, yarnWork: 111, cutLogs: [{ date: day(-5), qty: 100 }, { date: day(-1), qty: 2400 }], yarnLogs: [{ date: day(-9), qty: 150 }], note: "아주 긴 비고 글자가 좁은 칸에서 잘리는지 시험" }, A);
  await post("/vs/thread-status", { person: "계정없는 봉사자 안나", cut: "336 (수거완료)", remain: "수거완료", shown: true, yarnWork: 10, cutLogs: [{ date: day(-2), qty: 1842 }] }, A);
  await call("/vs/thread-notice", "PUT", { text: "내 기록 노출 여부는 담당 실봉사자에게 알려 주세요😊" }, A);
  // 일정 구분 '기타(직접입력)': 캘린더 칩·그날 창에 적은 구분 이름
  await post("/vs/events", { date: day(1), kind: "etc", kindName: "봉헌회", title: "성탄 봉헌", detail: "10:00 소성당" }, A);
  await post("/vs/inspections", { date: day(-1), monasteryId: mid, recv: 1000, pass: 900, fail: 100, note: "매듭 느슨함" }, A);
  await post("/vs/ship", { date: day(-1), dir: "out", party: "외부 업체 아주 긴 이름", contents: "실·십자가 발송", qty: 50 }, A);
  await post("/vs/handovers", { date: day(-1), person: "봉사자 긴 이름 시험", kind: "return", item: "타래실", qty: 5 }, A);
  await post("/vs/notices", { title: "새 화면 안내 공지 제목이 길면", body: "내용" }, A);
  await post("/vs/shifts", { date: day(0), startTime: "19:00", need: 3, qty: 100, note: "검수 봉사 메모" }, A);
  const sh2 = (await post("/vs/shifts", { date: day(2), startTime: "10:00", endTime: "12:00", need: 2 }, A)).id;
  await post("/vs/shifts", { date: day(3), startTime: "14:00", need: 4, qty: 1200 }, A);
  await call(`/vs/shifts/${sh2}/result`, "PUT", { attendees: "가, 나, 다", target: 100, ok: 80, bad: 15, undone: 5, photo: PNG }, A);
  // 검수 결과 수도회별 줄 (2026-12-15) → 수도회별 검수 기록
  { const sh3 = (await post("/vs/shifts", { date: day(-3), startTime: "10:00", need: 2, qty: 1200 }, A)).id; const m2 = db.prepare("SELECT id FROM monasteries WHERE id <> ? ORDER BY id LIMIT 1").get(mid)?.id;
    await call(`/vs/shifts/${sh3}/result`, "PUT", { attendees: "가, 나", lines: [{ monasteryId: mid, checked: 1000, ok: 900, bad: 80 }, ...(m2 ? [{ monasteryId: m2, checked: 200, ok: 150, bad: 50 }] : [])] }, A);
    await post(`/vs/mon-record/${mid}/notes`, { date: day(-1), body: "수녀님과 통화함 아주 긴 메모가 좁은 칸에서 잘리는지 시험" }, A); }
  await post("/vs/ship", { date: day(-3), dir: "in", monasteryId: mid, contents: "완성된 묵주", qty: 300 }, A);
  await post("/vs/rule-photos", { item: 2, data: PNG }, A);
  await post("/vs/defects", { date: day(-1), note: "점이 있는 실", data: PNG }, A);
  const al = (await post("/vs/albums", { date: day(-5), note: LONG }, A)).id;
  for (let i = 0; i < 3; i++) await post(`/vs/albums/${al}/photos`, { data: PNG }, A);
  MIDNAME = db.prepare("SELECT name FROM monasteries WHERE id = ?").get(mid).name;
  await post("/vs/ship", { date: day(0), dir: "in", party: "오늘 온 업체 택배", contents: "완제품", qty: 30 }, A);
  await post("/vs/ship", { date: day(-2), dir: "in", party: "칩 시험 업체", contents: "실타래", qty: 5 }, A);
  // 지난 교육 (예전 화면 기록을 그대로 읽는지): 이 수도회 교육 하나를 지난 날로, 진행 봉사자·방문 사진
  { const sid = db.prepare("SELECT id FROM vol_schedules WHERE monastery_id = ? AND table_only = 0 ORDER BY date LIMIT 1").get(mid)?.id;
    if (sid) { db.prepare("UPDATE vol_schedules SET date = ? WHERE id = ?").run("2026-09-06", sid);
      const rid = Number(db.prepare("INSERT INTO vol_roster (call_name, name) VALUES ('지난교육봉사자', '') ON CONFLICT(call_name) DO UPDATE SET name = name RETURNING id").get().id);
      db.prepare("INSERT OR IGNORE INTO vol_edu_helpers (schedule_id, roster_id) VALUES (?, ?)").run(sid, rid);
      db.prepare("INSERT INTO visit_photos (schedule_id, mime, data) VALUES (?, 'image/png', ?)").run(sid, Buffer.from(PNG, "base64"));
      db.prepare("INSERT INTO team_org_info (schedule_id, status, attend, result_note) VALUES (?, 'done', 12, '지난 교육 결과 메모') ON CONFLICT(schedule_id) DO UPDATE SET status = 'done', attend = 12, result_note = '지난 교육 결과 메모'").run(sid); } }
  const al2 = (await post("/vs/albums", { date: day(-3), note: "수도회 사진", monasteryId: mid }, A)).id;
  for (let i = 0; i < 2; i++) await post(`/vs/albums/${al2}/photos`, { data: PNG }, A);
  for (const k of ["opinion", "thread", "mon"]) await post(`/vs/posts/${k}`, { body: `${LONG} 글 내용\n둘째 줄` }, V);
  // 봉사자: 예전 API 는 막힘(연락처가 나가지 않게), 입력은 403, 참석·글쓰기는 됨. 직원 관리자도 목록에 없으면 입력 403
  const st = async (path, method = "GET", body, token) => (await fetch(`${B}/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).status;
  const got = [await st("/ops/monasteries", "GET", null, V), await st("/board", "POST", { title: "x" }, V), await st("/vs/events", "POST", { date: day(0), kind: "edu", title: "x" }, V), await st("/vs/events", "POST", { date: day(0), kind: "edu", title: "x" }, admin), await st("/vs/inspect", "GET", null, V), await st("/vs/home", "GET", null, V), await st("/vs/edu", "GET", null, V), await st("/vs/edu", "GET", null, tok.staff), await st("/vs/edu", "GET", null, tok.dept), await st("/notices", "GET", null, tok.dept)].join(",");
  if (got !== "403,403,403,403,200,200,200,403,403,200") note("vs API 권한", 0, [got]);
  const edu = await call("/vs/edu", "GET", null, V);
  if (JSON.stringify(edu).match(/02-0000-0000|담당자 시험 이름/)) note("vs 연락처", 0, ["수도회 연락처가 응답에 있어요"]);
  const VS = ["vs", "vs/edu/photos", "vs/edu/mon", "vs/thread/rule", "vs/thread/supply", "vs/thread/cut", "vs/thread/defect", "vs/thread/talk", "vs/inspect/need", "vs/inspect/cal", "vs/inspect/result", "vs/inspect/rule", "vs/inspect/records", "vs/inspect/ship", "vs/inspect/hand", "vs/comm/notice", "vs/comm/opinion", "vs/comm/mon", "vs/comm/thanks"];
  for (const [role, label] of [["leader", "vsadmin"], ["team", "vs"], ["admin", "vsstaff"]]) {
    if (ROLE && ROLE !== label) continue;
    await cdp("Page.navigate", { url: `${B}/manifest.webmanifest` }); await sleep(150);
    await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ps.token", ${JSON.stringify(tok[role])}); 1`);
    for (const w of WIDTHS) {
      await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: w < 600 ? 800 : 900, deviceScaleFactor: 1, mobile: w < 600 });
      await cdp("Page.navigate", { url: `${B}/#/vs` }); await sleep(600);
      for (const path of VS) {
        const key = `${label} ${path}`;
        if (ONLY && !key.includes(ONLY)) continue;
        await ev(`location.hash = "#/${path}"; document.querySelector(".push-ask")?.remove(); 1`); await settle(); await sleep(150);
        // 택배 입출고 (2026-12-15): 봉사자는 들어온 완성 묵주 택배만 — [캘린더 보기 | 목록보기]만, 나간·들어온·전체 칸·필터링·택배 추가 없음. 홈에는 여전히 택배 현황·택배 칩 없음
        if (path === "vs/inspect/ship" && role !== "leader") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)), B = (t) => [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === t);
            const tds = [...document.querySelectorAll("main .vs-table td[data-label='구분']")].map((e) => e.textContent), cts = [...document.querySelectorAll("main .vs-table td[data-label='내용']")].map((e) => e.textContent);
            const r = [[...document.querySelectorAll(".vs-sub")].some((a) => a.textContent === "택배 입출고"), !!document.querySelector(".vs-sub.is-active")?.textContent.includes("택배 입출고"), !!B("나간 택배"), !!document.querySelector("main .vs-shipf"), !!B("+ 택배 추가"), tds.length > 0 && tds.every((t) => t === "들어온 택배") && cts.every((t) => /완성/.test(t)), !document.querySelector("main .vs-table td[data-label='비고']")];
            B("캘린더 보기").click(); await s(250); r.push(!!document.querySelector("main .vs-cal"), !!B("나간 택배"), !!B("전체")); B("목록보기").click(); await s(150); return r.join("/"); })()`);
          if (o !== "true/true/false/false/false/true/true/true/false/false") note(`${label} vs 택배 봉사자 보기`, w, [o]); }
        if (path === "vs" && role !== "leader") { const o = await ev(`[[...document.querySelectorAll(".vs-head__title")].some((e) => e.textContent.includes("택배")), !!document.querySelector(".vs-cal__ev--ship")].join("/")`); if (o !== "false/false") note(`${label} vs 홈 택배 숨김`, w, [o]); }
        // 퍼즐: 조각 글자가 조각 밖으로 넘치지 않음
        if (path === "vs/edu/mon") { await sleep(1500); const over = await ev(`[...document.querySelectorAll(".vs-piece__t > span")].filter((t) => { const a = t.parentElement.getBoundingClientRect(), b = t.getBoundingClientRect(); return b.left < a.left - 1 || b.right > a.right + 1 || b.top < a.top - 1 || b.bottom > a.bottom + 1; }).length`); if (over) note(`${label} vs 퍼즐 글자 넘침`, w, [String(over)]); }
        // 달 칩: 2026년 9월(첫 교육)부터, 처음 열면 이번 달, 고른 칩이 칩 줄 안에 보임
        // (이번 달은 처음 열 때만 확인: 같은 접속에서 고른 달은 기억함)
        if ((path === "vs" || path === "vs/edu/cal" || path === "vs/inspect/cal") && !monthSeen.has(role + path) && monthSeen.add(role + path)) { const o = await ev(`(() => { const r = document.querySelector(".vs-months"), b = [...r.querySelectorAll(".vs-months__btn")], on = r.querySelector(".is-on"), a = r.getBoundingClientRect(), c = on.getBoundingClientRect(); return [r.querySelector(".vs-months__year")?.textContent, b[0]?.textContent, on.textContent === (new Date(Date.now() + 9 * 36e5).getUTCMonth() + 1) + "월", c.left >= a.left - 1 && c.right <= a.right + 1, !!b[b.indexOf(on) + 1]].join("/"); })()`); // 마지막 true: 이번 달 다음 달 칩이 늘 있음
          if (o !== "2026/9월/true/true/true") note(`${label} vs 달 칩`, w, [o]); }
        // 9월 교육(지난 교육 기록: 다녀온 사람·결과·방문 사진)이 그 달에 보이는지
        // 검수 일정 만들기 창: '끝나는 시간', 묵주 수량 옆 '검수 필요 묵주: N개', N 보다 크게 적으면 빨간 안내, 창이 화면보다 넓어지지 않음
        if (path === "vs/inspect/cal" && role === "leader") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); [...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("+ 검수 일정"))?.click(); await s(300);
            const dl = document.querySelector("dialog[open]"); if (!dl) return "창 없음"; const note = dl.querySelector(".field__note:not(.vs-wd)")?.textContent || "", n = Number((note.match(/([\\d,]+)개/) || [])[1]?.replace(/,/g, "")), q = [...dl.querySelectorAll("label.field")].find((l) => l.textContent.includes("묵주 수량"))?.querySelector("input"), w = dl.querySelector(".field__warn");
            const r = [[...dl.querySelectorAll(".field__label")].some((l) => l.textContent === "끝나는 시간"), /^검수 필요 묵주: [\\d,]+개$/.test(note), w?.hidden === true];
            q.value = String(n + 1); q.dispatchEvent(new Event("input")); r.push(w.hidden === false && w.textContent === "들어온 묵주 수량보다 커요"); q.value = String(n); q.dispatchEvent(new Event("input")); r.push(w.hidden === true);
            const b = dl.querySelector(".dialog__body"); r.push(b.scrollWidth <= b.clientWidth + 1 && dl.getBoundingClientRect().right <= innerWidth + 1); dl.close(); return r.join("/"); })()`);
          if (o !== "true/true/true/true/true/true") note(`${label} vs 검수 일정 창`, w, [o]); }
        // 홈 (위에서부터) 다가오는 검수 일정 → 캘린더(검수·택배 칩, 오늘의 검수 카드·택배 목록) → 검수 현황 → 택배 현황
        if (path === "vs" && role === "leader") { const o = await ev(`(() => { const t = [...document.querySelectorAll(".vs-card")].map((e) => e.querySelector(".vs-head__title")?.textContent.trim()); return [t.map((x) => x?.replace(/^내 프로필.*/, "내 프로필")).join(","), !!document.querySelector(".vs-cal__ev--inspect"), !!document.querySelector(".vs-cal__ev--ship .vs-cal__in"), ...(() => { document.querySelector(".vs-cal__cell.is-today").click(); const dl = document.querySelector("dialog[open] .vs-daym"); const r = [!!dl?.querySelector(".vs-scard"), !!dl?.querySelector(".vs-ships--day .vs-ship__btn")]; dl?.querySelector(".vs-ship__btn")?.click(); r.push(!!document.querySelector("dialog[open] .vs-shipm")); document.querySelector("dialog[open]")?.close(); document.querySelector(".vs-cal__ev--ship")?.closest(".vs-cal__cell") && document.querySelector(".vs-ships .vs-ship__btn")?.click(); r.push(!!document.querySelector("dialog[open] .vs-shipm")); document.querySelector("dialog[open]")?.close(); return r; })()].join("/"); })()`);
          if (o !== "내 프로필,다가오는 검수 일정,캘린더,택배 현황/true/true/true/true/true/true") note(`${label} vs 홈 구성`, w, [o]); }
        // 교육 사진 올리기: 팀 봉사자·관리자 목록은 보이고, 직원 관리자 미리보기는 안 보임
        if (path === "vs/edu/photos") { const n = await ev(`document.querySelectorAll("main .vs-up").length`); if ((n > 0) !== (role !== "admin")) note(`${label} vs 사진 올리기 단추`, w, [String(n)]); }
        // 내 프로필: 접어도 펼쳐도 '내 프로필(역할)'(접은 상태에 'null' 글자 없음) · 캐릭터 그림 · '역할 봉사자: 이름 님' · 내가 보는 페이지, 펼친 상태 기억, 관리자 목록만 '봉사자 역할 정하기'
        if (path === "vs") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); const q = (x) => document.querySelector(x); if (q(".vs-prof__tog").getAttribute("aria-expanded") === "true") { q(".vs-prof__tog").click(); await s(200); }
            const closed = q(".vs-prof .vs-head__title").textContent + "|" + /null|undefined/.test(q(".vs-prof").textContent); q(".vs-prof__tog").click(); await s(400);
            const img = q(".vs-prof__art img"), r = [q(".vs-prof .vs-head__title").textContent, !!img && img.naturalWidth > 0, /봉사자: .+ 님$/.test(q(".vs-prof__who")?.textContent || ""), !!q(".vs-prof__pages"), localStorage.getItem("vs.profileOpen"), [...document.querySelectorAll(".vs-prof button")].some((b) => b.textContent === "봉사자 역할 정하기"), closed];
            return r.join("/"); })()`);
          const t = role === "team" ? "내 프로필(교육·검수)" : "내 프로필(실·교육·검수)", want = `${t}/true/true/true/1/${role === "leader"}/${t}|false`; // 접은 상태에도 괄호, 'null' 글자 없음
          if (o !== want) note(`${label} vs 내 프로필`, w, [o]); }
        // 택배 입출고: 행을 누르면 상세 창(관리자는 창 안에 고치기·지우기), Enter 로도 열림
        if (path === "vs/inspect/ship") { const o = await ev(`(() => { const tr = document.querySelector(".vs-tr-btn"); tr?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); const dl = document.querySelector("dialog[open] .vs-shipm"); const r = [!!dl, dl?.textContent.includes("수량"), !!dl?.querySelector(".vs-del")]; document.querySelector("dialog[open]")?.close(); return r.join("/"); })()`);
          if (o !== `true/true/${role === "leader"}`) note(`${label} vs 택배 상세 창`, w, [o]); }
        // 택배 추가 창의 수도회 고르기: [일정별 | 가나다순] + 이름 찾기 (가나다순 정렬, 일정별은 교육일 있는 것 먼저, 찾기, 휴대폰 16px, 고른 순서 기억)
        if (path === "vs/inspect/ship" && role === "leader") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms));
            [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "+ 택배 추가")?.click(); await s(300);
            const d = document.querySelector("dialog[open]"), p = d?.querySelector(".mon-pick"); if (!p) { d?.close(); return "고르기 없음"; }
            const sel = p.querySelector("select"), q = p.querySelector(".mon-pick__q"), btn = (t) => [...p.querySelectorAll(".mon-pick__btn")].find((b) => b.textContent === t);
            btn("가나다순").click(); const names = [...sel.options].slice(1).map((o) => o.text.replace(/^\\d+\\. /, ""));
            const abc = names.length > 1 && [...names].sort((a, b) => a.localeCompare(b, "ko")).join() === names.join();
            btn("일정별").click(); const dated = [...sel.options].slice(1).map((o) => / · \\d+\\/\\d+$/.test(o.text)), order = dated.indexOf(false) === -1 || dated.lastIndexOf(true) < dated.indexOf(false);
            const kept = localStorage.getItem("ps.monPick");
            q.value = names[0]; q.dispatchEvent(new Event("input")); const hit = sel.options.length >= 2 && [...sel.options].slice(1).every((o) => o.text.includes(names[0]));
            const fs = parseFloat(getComputedStyle(q).fontSize), on = btn("일정별").getAttribute("aria-pressed");
            q.value = ""; q.dispatchEvent(new Event("input")); sel.value = ""; btn("가나다순").click(); d.close();
            return [abc, order, kept, hit, on, ${w} < 640 ? fs >= 16 : true].join("/"); })()`);
          if (o !== "true/true/date/true/true/true") note(`${label} vs 택배 수도회 고르기`, w, [o]); }
        // 일정 추가 창(홈 캘린더): 구분에 '기타(직접입력)' → 구분 이름 칸(필수), 날짜 옆 요일. 캘린더 칩에 적은 이름
        if (path === "vs" && role === "leader") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "+ 일정 추가")?.click(); await s(300);
            const dl = document.querySelector("dialog[open]"); if (!dl) return "창 없음"; const fld = (l) => [...dl.querySelectorAll(".field")].find((x) => x.querySelector(".field__label")?.textContent.startsWith(l)), k = fld("구분").querySelector("select");
            const r = [[...k.options].map((o) => o.text).join(","), fld("구분 이름").hidden, /^\\d+\\/\\d+\\([일월화수목금토]\\)$/.test(fld("날짜").querySelector(".vs-wd").textContent)];
            k.value = "etc"; k.dispatchEvent(new Event("change", { bubbles: true })); await s(50); r.push(!fld("구분 이름").hidden && fld("구분 이름").querySelector("input").required); dl.close();
            r.push([...document.querySelectorAll(".vs-cal__ev--etc")].some((e) => e.textContent.includes("봉헌회 성탄 봉헌"))); return r.join("/"); })()`);
          if (o !== "교육,실,기타(직접입력)/true/true/true/true") note(`${label} vs 일정 추가 기타`, w, [o]); }
        // 검수 일정 만들기 창: 검수 전용(종류 고르기 없음), 날짜 옆 요일
        if (path === "vs/inspect/cal" && role === "leader") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); [...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("+ 검수 일정"))?.click(); await s(300);
            const dl = document.querySelector("dialog[open]"), labels = [...dl.querySelectorAll(".field__label")].map((l) => l.firstChild?.textContent || ""), wd = dl.querySelector(".vs-wd")?.textContent || ""; dl.close();
            return [document.getElementById("dialog-title").textContent, labels.some((l) => l.includes("종류")), /^\\d+\\/\\d+\\(/.test(wd)].join("/"); })()`);
          if (o !== "검수 일정 만들기/false/true") note(`${label} vs 검수 일정 창 요일`, w, [o]); }
        // 개별 실봉사 (2026-12-15): 관리자 목록은 작업현황 표(줄을 누르면 고치기 창: 명단에 숫자 보이기, 자른실 반납 예정/반납 완료 + 반납 이력, 실타래 작업중/총 합계 + 전달 이력)
        //  봉사자 명단도 봉사자 | 자른실 | 남은실 — 숫자는 '공개' 줄만. 내 줄 → 읽기 전용 내 기록, 남의 줄 → '내 정보만 볼 수 있어요.😊'. 명단 위 <안내문>
        //  이력 날짜 칸은 휴대폰에서도 140px 이상 ('2026.'으로 잘리지 않게)
        if (path === "vs/thread/cut") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)), th = [...document.querySelectorAll("main .vs-table th, main .vs-names th")].map((e) => e.textContent).filter(Boolean).join(","), trs = [...document.querySelectorAll("main .vs-table tbody tr, main .vs-names tbody tr")];
            const r = [document.querySelector("main .vs-head__title")?.textContent, th, trs.length, document.querySelectorAll("main .vs-mv").length, document.querySelectorAll("main tr.vs-tr-btn").length, !!document.querySelector("main .vs-th-notice p")?.textContent.includes("노출 여부")];
            if (${role === "leader"}) { const tr = document.querySelector("main tr.vs-tr-btn"); tr.click(); await s(300); const dl = document.querySelector("dialog[open]"), sum = [...dl.querySelectorAll(".vs-th-sum")].map((e) => e.textContent);
              r.push(document.getElementById("dialog-title").textContent, [...dl.querySelectorAll(".vs-th-state__b")].map((b) => b.textContent + (b.classList.contains("is-on") ? "*" : "")).join(","), [...dl.querySelectorAll(".vs-th-sec__t")].map((e) => e.textContent).join(","), [...dl.querySelectorAll(".vs-th-pair span:first-child, .vs-th-pair > div > span:first-child")].map((e) => e.textContent).filter((t, i, a) => a.indexOf(t) === i).join(","), !!dl.querySelector(".vs-check input[type=checkbox]"), sum.join(","), dl.querySelectorAll(".vs-th-log").length);
              const q = dl.querySelector(".vs-th-log input[type=number]"); q.value = "200"; q.dispatchEvent(new Event("input", { bubbles: true })); r.push(dl.querySelector(".vs-th-sum").textContent);
              r.push(Math.min(...[...dl.querySelectorAll(".vs-th-log input[type=date]")].map((e) => e.getBoundingClientRect().width)) >= 134 && [...dl.querySelectorAll(".vs-th-box, .vs-th-sec__t")].every((e) => e.getBoundingClientRect().right <= dl.querySelector("form").getBoundingClientRect().right + 1));
              const b = dl.querySelector(".dialog__body") || dl; r.push(b.scrollWidth <= b.clientWidth + 1); dl.close(); return r.join("/"); }
            r.push(trs.map((t) => [...t.querySelectorAll("td.vs-num")].map((e) => e.textContent).join(",")).join("|"));
            const mine = document.querySelector("main tr.is-mine"); r.push(!!mine);
            if (mine) { mine.click(); await s(300); const dl = document.querySelector("dialog[open]"); r.push(document.getElementById("dialog-title").textContent, dl.querySelectorAll("input, select, textarea").length, [...dl.querySelectorAll(".vs-th-pair .vs-th-sum")].map((e) => e.textContent).join(","), dl.querySelectorAll(".vs-th-log").length); const b = dl.querySelector(".dialog__body") || dl; r.push(b.scrollWidth <= b.clientWidth + 1); dl.close(); await s(100); }
            const other = [...document.querySelectorAll("main tr.vs-tr-btn")].find((t) => !t.classList.contains("is-mine")); other.click(); await s(250); r.push(document.querySelector("dialog[open] .vs-tc-only")?.textContent); document.querySelector("dialog[open]")?.close();
            return r.join("/"); })()`);
          const want = role === "leader" ? "개별 실봉사/봉사자,자른실,남은실/2/4/2/true/개별 실봉사 고치기/작업중,수거중*,미진행/자른실,실타래/반납 예정,반납 완료,작업중,총 합계/true/2,500개,150타래/3/300개/true/true"
            : role === "team" ? "개별 실봉사/봉사자,자른실,남은실/2/0/2/true/-,-|1,842개,10타래/true/개별 실봉사/0/1,200,2,500개,111,150타래/3/true/내 정보만 볼 수 있어요.😊"
            : "개별 실봉사/봉사자,자른실,남은실/2/0/2/true/-,-|1,842개,10타래/false/내 정보만 볼 수 있어요.😊";
          if (o !== want) note(`${label} vs 개별 실봉사`, w, [o]); }
        // 검수 결과 입력 창 (관리자·검수 결과 입력 목록): (3) 검수 수량 및 결과 = 수도회마다 한 줄, 초과하면 '수량을 초과했어요'(저장 막음), 수도회 추가하기
        if (path === "vs/inspect/result" && role === "leader") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms));
            const b = [...document.querySelectorAll("main .vs-apply")].find((x) => x.textContent === "결과 입력하기"); if (!b) return "결과 입력하기 없음"; b.click(); await s(300); const dl = document.querySelector("dialog[open]");
            const r = [[...dl.querySelectorAll(".vs-resf__sec > b")].map((e) => e.textContent).join(","), dl.querySelectorAll(".vs-resl__line").length, dl.querySelector(".vs-resl__mon option")?.textContent];
            const ins = dl.querySelectorAll(".vs-resl__line input"); ins[0].value = "10"; ins[1].value = "8"; ins[2].value = "3"; ins[2].dispatchEvent(new Event("input", { bubbles: true })); r.push(!dl.querySelector(".vs-resl__over").hidden);
            dl.querySelector(".vs-resl__mon").selectedIndex = 1; dl.querySelector("form").requestSubmit(); await s(300); r.push(!!document.querySelector("dialog[open] .vs-resl"), dl.querySelector(".form-error")?.textContent.startsWith("수량을 초과"));
            ins[2].value = "2"; ins[2].dispatchEvent(new Event("input", { bubbles: true })); r.push(dl.querySelector(".vs-resl__over").hidden);
            [...dl.querySelectorAll("button")].find((x) => x.textContent === "수도회 추가하기").click(); await s(100); r.push(dl.querySelectorAll(".vs-resl__line").length);
            const bd = dl.querySelector(".dialog__body") || dl; r.push(bd.scrollWidth <= bd.clientWidth + 1); dl.close(); await s(100);
            [...document.querySelectorAll("main .vs-seg2__btn")].find((x) => x.textContent === "완료").click(); await s(200); r.push(document.querySelectorAll("main .vs-res__mons li").length >= 1);
            [...document.querySelectorAll("main .vs-seg2__btn")].find((x) => x.textContent === "진행중").click(); await s(100);
            return r.join("/"); })()`);
          if (!/^\(1\) 일시,\(2\) 참석자,\(3\) 검수 수량 및 결과,\(4\) 검수된 제품은 여기에 뒀어요\/1\/수도회 선택\/true\/true\/true\/true\/2\/true\/true$/.test(o)) note(`${label} vs 검수 결과 입력 창`, w, [o]); }
        // 수도회별 검수 기록: 수도회 | 완성 | 반송, [번호순 | 가나다순]. 봉사자는 눌러도 아무 일 없음, 관리자 목록은 상세 창(담당자·대표 수녀님·연락처·주소 복사·택배·검수 이력·소통 현황)
        if (path === "vs/inspect/records") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)), B = (t) => [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === t);
            const th = [...document.querySelectorAll("main .vs-recs th")].map((e) => e.textContent).filter(Boolean).join(","), n = document.querySelectorAll("main .vs-recs tbody tr").length;
            const first = () => document.querySelector("main .vs-recs tbody td[data-label='수도회']")?.textContent; const a = first(); B("가나다순").click(); await s(150); const b = first(); B("번호순").click(); await s(150);
            const r = [th, n > 1, !!a && !!b, document.querySelectorAll("main tr.vs-tr-btn").length > 0, /\\d+개/.test(document.querySelector("main .vs-recs td[data-label='완성']")?.textContent || "")];
            if (${role === "leader"}) { const tr = [...document.querySelectorAll("main tr.vs-tr-btn")].find((t) => t.textContent.includes(${JSON.stringify(MIDNAME)})); tr.click(); await s(600); const dl = document.querySelector("dialog[open]");
              r.push(!!dl?.querySelector("select[aria-label='담당자']"), dl?.querySelectorAll(".vs-copy").length, [...(dl?.querySelectorAll(".vs-fold > summary b") || [])].map((e) => e.textContent).join(","), dl?.querySelectorAll(".vs-mrec__list li").length > 0, dl?.querySelectorAll(".vs-mrec__notes li").length);
              const bd = dl.querySelector(".dialog__body") || dl; r.push(bd.scrollWidth <= bd.clientWidth + 1, bd.scrollTop === 0); }
            return r.join("/"); })()`);
          const want = role === "leader" ? "수도회,완성,반송/true/true/true/true/true/3/택배 이력,검수 이력,소통 현황/true/1/true/true" : "수도회,완성,반송/true/true/false/true";
          if (o !== want) note(`${label} vs 수도회별 검수 기록`, w, [o]); else if (role === "leader") { dialogs++; note(`${label} vs 수도회 상세 창`, w, await ev(FIND)); await shot(`${label}-vs_inspect_records-${w}-창`); await ev(`document.querySelector("dialog[open]")?.close(); 1`); } }
        // 감사카드: 조각 = 팀 봉사자 계정, 내 조각 → 내 감사카드(이미지 저장하기), 다른 조각 → '내 카드만 볼 수 있어요.😊', 정렬 바꾸기
        if (path === "vs/comm/thanks") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)), P = () => [...document.querySelectorAll("main .vs-pz")];
            const n = P().length, first = P()[0]?.querySelector("b")?.textContent, mine = document.querySelector("main .vs-pz.is-mine"), other = P().find((p) => !p.classList.contains("is-mine")), r = [n >= 2, first];
            other.click(); await s(200); let dl = document.querySelector("dialog[open]"); r.push(dl?.querySelector(".vs-tc-only")?.textContent); dl?.close(); await s(50);
            if (mine) { mine.click(); await s(250); dl = document.querySelector("dialog[open]"); r.push(!!dl.querySelector(".vs-tcard svg"), dl.querySelector(".vs-tcard svg text:nth-of-type(2)")?.textContent.endsWith("님"), [...dl.querySelectorAll("button")].some((b) => b.textContent === "이미지 저장하기"), dl.getBoundingClientRect().right <= innerWidth + 1); dl.close(); } else r.push("내 조각 없음");
            [...document.querySelectorAll("main button")].find((b) => b.classList.contains("vs-tc-sort"))?.click(); await s(150); r.push(P()[0]?.querySelector("b")?.textContent === n + "."); [...document.querySelectorAll("main button")].find((b) => b.classList.contains("vs-tc-sort"))?.click(); await s(100);
            const g = document.querySelector("main .vs-pz-grid"); r.push(g.getBoundingClientRect().right <= document.querySelector("main .vs-card, main section")?.getBoundingClientRect().right + 1 && P().every((p) => [...p.children].every((c) => { const r = c.getBoundingClientRect(), q = p.getBoundingClientRect(); return r.left >= q.left - 1 && r.right <= q.right + 1; }))); return r.join("/"); })()`);
          if (o !== (role === "admin" ? "true/1./내 카드만 볼 수 있어요.😊/내 조각 없음/true/true" : "true/1./내 카드만 볼 수 있어요.😊/true/true/true/true/true/true")) note(`${label} vs 감사카드`, w, [o]); }
        // 택배 입출고 목록보기: [나간|들어온|전체] · 필터링 칩 7개(여러 개) · 찾기 · 날짜 오름/내림 · 휴대폰 찾기 칸 16px
        if (path === "vs/inspect/ship" && role === "leader") { const o = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)), B = (t) => [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === t);
            B("목록보기")?.click(); await s(200); const rows = () => document.querySelectorAll("main .vs-tr-btn").length, all = rows();
            B("들어온 택배").click(); await s(150); const inn = rows(); B("전체").click(); await s(150);
            document.querySelector(".vs-shipf__tog").click(); await s(150); const chips = document.querySelectorAll(".vs-chip").length;
            [...document.querySelectorAll(".vs-chip")].find((c) => c.textContent === "실타래").click(); await s(150);
            const one = rows(), txt = [...document.querySelectorAll("main td[data-label='내용']")].map((e) => e.innerText.trim());
            document.querySelector(".vs-shipf__clear").click(); await s(150);
            const q = document.querySelector(".vs-shipf__q"); q.value = "칩 시험"; q.dispatchEvent(new Event("input")); await s(100); const found = rows(); q.value = ""; q.dispatchEvent(new Event("input")); await s(100);
            const dates = () => [...document.querySelectorAll("main td[data-label='날짜']")].map((e) => e.innerText), d1 = dates(); document.querySelector(".vs-shipf__sort").click(); await s(150); const d2 = dates(); document.querySelector(".vs-shipf__sort").click(); await s(150);
            document.querySelector(".vs-shipf__tog").click(); await s(100);
            const fs = parseFloat(getComputedStyle(document.querySelector(".vs-shipf__q")).fontSize);
            // 캘린더 보기: [나간|들어온] 전환, 칸에 그 구분 건수만
            B("캘린더 보기").click(); await s(250); const cal = !!document.querySelector("main .vs-cal"); B("들어온 택배").click(); await s(200);
            const chipT = [...document.querySelectorAll("main .vs-cal__ev--ship")].map((e) => e.textContent).join(" "), onlyIn0 = chipT.includes("들어옴") && !chipT.includes("나감");
            // 캘린더 보기에도 '전체': 들어옴·나감이 같이 보임
            B("전체")?.click(); await s(200); const allT = [...document.querySelectorAll("main .vs-cal__ev--ship")].map((e) => e.textContent).join(" "), onlyIn = onlyIn0 && allT.includes("들어옴") && allT.includes("나감");
            B("나간 택배").click(); await s(100); B("목록보기").click(); await s(150);
            // 택배 추가 창: 내용 = 구분에 따라 목록이 바뀜
            B("+ 택배 추가").click(); await s(300); const d = document.querySelector("dialog[open]"), sels = [...d.querySelectorAll("select")], dir = sels[0], ct = sels.find((x) => [...x.options].some((o) => o.text === "실타래"));
            const o1 = ct ? [...ct.options].slice(1).map((o) => o.text).join(",") : "없음"; dir.value = "out"; dir.dispatchEvent(new Event("change")); await s(100);
            const o2 = ct ? [...ct.options].slice(1).map((o) => o.text).join(",") : ""; d.close();
            return [all >= 3, inn > 0 && inn < all, chips, one >= 1 && txt.every((t) => t === "실타래"), found === 1, d1.join() === [...d2].reverse().join() && d1.join() !== d2.join(), ${w} < 640 ? fs >= 16 : true, cal, onlyIn, o1, o2].join("/"); })()`);
          if (o !== "true/true/7/true/true/true/true/true/true/완성된 묵주,실타래,자른실,십자가/십자가,불량 실타래,자른실&십자가,불량 완성된 묵주") note(`${label} vs 택배 목록보기`, w, [o]); }
        // 기준 상자는 실·검수의 첫 탭(기준)에만
        { const rb = await ev(`document.querySelectorAll(".vs-rule, .vs-crit").length`); const want = /^vs\/(thread|inspect)\/rule$/.test(path) ? 1 : 0; if (rb !== want) bad.push(`기준 상자 ${rb}개`); }
        await sleep(120);
        views++;
        const bad = await ev(FIND);
        // 휴대폰: 아래 고정 탭바 5개(홈·교육·실·검수·소통), 표는 카드(머리글 숨김). 넓은 화면: 위 탭(고정 아님). 보기만 하는 봉사자에게는 입력·고치기·지우기 단추가 없음
        const m = await ev(`(() => { const n = document.querySelector(".vs-nav"), cs = n && getComputedStyle(n), L = [...document.querySelectorAll(".vs-nav__link")].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim());
          const heads = [...document.querySelectorAll(".vs-table thead")].filter((e) => e.getClientRects().length).length;
          const edit = [...document.querySelectorAll("main button")].filter((b) => b.getClientRects().length && /추가|올리기$|고치기|지우기|만들기|결과 입력/.test(b.textContent) && !b.closest(".vs-write") && !(${role === "team"} && b.classList.contains("vs-up"))).length; // 교육 사진 올리기는 팀 봉사자 누구나
          const title = document.querySelector(".vs-top__brand")?.innerText.trim();
          return { fixed: cs?.position === "fixed", bottom: n ? Math.round(innerHeight - n.getBoundingClientRect().bottom) : -1, links: L.join(","), heads, edit, title }; })()`);
        if (w < 768 && (!m.fixed || m.bottom > 1 || m.links !== "홈,교육,실,검수,소통")) bad.push(`아래 탭바 ${m.fixed ? "" : "고정 아님 "}${m.links}`);
        if (w >= 768 && m.fixed) bad.push("넓은 화면인데 탭바가 아래에 고정");
        if (w < 768 && m.heads) bad.push("휴대폰인데 표 머리글이 보여요 (카드가 아님)");
        if (role !== "leader" && m.edit) bad.push(`보기만 하는 계정에 입력 단추 ${m.edit}개`);
        if (m.title !== "2027 WYD 묵주만들기 봉사자") bad.push(`제목 '${m.title}'`);
        { const cut = await ev(`(() => { const t = document.querySelector(".vs-top__brand span"); return !t || t.scrollWidth > t.clientWidth + 1 || t.getClientRects().length > 2 || t.getBoundingClientRect().height > 44; })()`); if (cut) bad.push("맨 위 제목이 잘리거나 세 줄 이상"); }
        // 수도회 고정 번호: 목록·검수 기록·택배의 수도회 이름은 '12. 수도회명'
        if (/edu\/mon|inspect\/(records|ship)/.test(path)) { const names = await ev(`[...document.querySelectorAll(".vs-piece__t > span, .vs-table td[data-label='수도회'], .vs-recs td[data-label='수도회'], .vs-table td[data-label='수도회·보낸 곳']")].map((e) => e.innerText.trim()).filter((t) => t && t !== "-" && !/업체/.test(t))`);
          const no = names.filter((t) => !/^\d+\. /.test(t)); if (!names.length || no.length) bad.push(`번호 없는 수도회 ${no.slice(0, 2).join(", ") || "(목록 없음)"}`); }
        // 사진이 실제로 보이는지 (주소가 잘못되면 빈 그림)
        await sleep(300); const broken = await ev(`[...document.querySelectorAll("main img")].filter((i) => i.getClientRects().length && (!i.getAttribute("src") || (i.complete && !i.naturalWidth))).length`); if (broken) bad.push(`안 보이는 사진 ${broken}장`);
        note(key, w, bad);
        await shot(`${label}-${path.replace(/\//g, "_")}-${w}`);
        // 퍼즐 조각을 누르면 수도회 창 (수도회명·다녀온 날짜·사람·사진, 자세히 접기)
        if (path === "vs/edu/mon") { const r = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); const p = [...document.querySelectorAll("button.vs-piece")].find((b) => b.title.endsWith(" " + ${JSON.stringify(MIDNAME)})) || document.querySelector("button.vs-piece"); if (!p) return "조각 없음"; p.focus(); p.click(); await s(900); const d = document.querySelector("dialog[open]"); if (!d) return "창 없음"; const imgs = [...d.querySelectorAll("img")]; return [d.querySelector("dt")?.textContent, !!d.querySelector("details.vs-monm__more"), imgs.length, imgs.filter((i) => i.naturalWidth).length, d.textContent.includes("지난교육봉사자"), d.textContent.includes("지난 교육 결과 메모"), ![...d.querySelectorAll("button")].some((b) => /사진 올리기/.test(b.textContent))].join("/"); })()`);
          dialogs++; if (!/^다녀온 날짜\/true\/([3-9]|\d\d+)\/\1\/true\/true\/true$/.test(r)) note(`${label} vs 퍼즐 창`, w, [r]); else note(`${label} vs 퍼즐 창`, w, await ev(FIND)); await shot(`${label}-vs_edu_mon-${w}-창`); await ev(`document.querySelector("dialog[open]")?.close(); 1`); }
        // 캘린더 날짜 창 · 택배 창: 넘침 확인 + 스크린숏 (홈 = 오늘, 교육 캘린더 = 9/6 지난 교육, 택배 입출고 = 첫 행)
        { const open = { vs: `document.querySelector(".vs-cal__cell.is-today")?.click()`, "vs/edu/cal": `document.querySelector(".vs-cal__cell[data-date='2026-09-06']")?.click()`, "vs/inspect/ship": `document.querySelector(".vs-tr-btn")?.click()` }[path];
          if (open) { await ev(`${open}; 1`); await sleep(900); dialogs++; note(`${label} vs ${path} 창`, w, await ev(FIND)); await shot(`${label}-${path.replace(/\//g, "_")}-${w}-창`);
            if (path === "vs") { await ev(`document.querySelector("dialog[open] .vs-ship__btn")?.click(); 1`); await sleep(300); dialogs++; note(`${label} vs 택배 창`, w, await ev(FIND)); await shot(`${label}-vs-${w}-택배창`); }
            await ev(`document.querySelector("dialog[open]")?.close(); 1`); } }
        // 교육 캘린더 탭은 없앰(2026-12-14) → 지난 교육 일정 창은 홈 캘린더에서 확인 (본 뒤 이번 달로 되돌림)
        if (path === "vs") { const o = await ev(`(async () => { [...document.querySelectorAll(".vs-months__btn")].find((b) => b.textContent === "9월").click(); await new Promise((r) => setTimeout(r, 200)); document.querySelector(".vs-cal__cell[data-date='2026-09-06']")?.click(); await new Promise((r) => setTimeout(r, 1200)); const dt = document.querySelector("dialog[open] .vs-daym"); const im = [...(dt?.querySelectorAll(".vs-visit img") || [])]; const o = [document.querySelector(".vs-cal__ym").textContent, !!dt && dt.textContent.includes("지난교육봉사자"), !!dt && dt.textContent.includes("지난 교육 결과 메모"), im.length > 0 && im.every((i) => i.naturalWidth > 0)].join("/"); document.querySelector("dialog[open]")?.close(); return o; })()`);
          if (o !== "2026년 9월/true/true/true") note(`${label} vs 9월 지난 교육`, w, [o]); await ev(`document.querySelector("dialog[open]")?.close(); [...document.querySelectorAll(".vs-months__btn")].find((b) => b.textContent === (new Date().getMonth() + 1) + "월")?.click(); 1`); await sleep(200); }
        // 교육: 탭은 [교육 사진 | 수도회별 교육봉사], 예전 주소 #/vs/edu/cal 은 교육 사진으로
        if (path === "vs/edu/photos") { const o = await ev(`(async () => { const t = [...document.querySelectorAll(".vs-subs a, .vs-subs button, nav a")].map((a) => a.textContent.trim()).filter((x) => /교육/.test(x)); location.hash = "#/vs/edu/cal"; await new Promise((r) => setTimeout(r, 900)); const ttl = document.querySelector("main .vs-head__title")?.textContent; location.hash = "#/vs/edu/photos"; await new Promise((r) => setTimeout(r, 700)); return [t.includes("교육 캘린더"), ttl].join("/"); })()`);
          if (o !== "false/교육 사진") note(`${label} vs 교육 탭`, w, [o]); }
        // 관리자: 입력 창을 열어 보기 (저장하지 않음)
        if (role === "leader") {
          const n = await ev(`(window.__t = [...document.querySelectorAll("main button")].filter((b) => b.getClientRects().length && /^\\+ |^고치기$|^결과 입력하기$|^일정 만들기$/.test(b.textContent.trim())).slice(0, 3)).length`);
          for (let i = 0; i < n; i++) {
            const label2 = await ev(`(() => { const t = window.__t[${i}]; if (!t?.isConnected) return ""; t.click(); return t.textContent.trim().slice(0, 14); })()`);
            await sleep(160);
            if (await ev(`!!document.querySelector("dialog[open]")`)) { dialogs++; note(`${key} › '${label2}'`, w, await ev(FIND)); await shot(`${label}-${path.replace(/\//g, "_")}-${w}-창${i}`); }
            await ev(`document.querySelector("dialog[open]")?.close(); 1`); await sleep(60);
          }
        }
      }
    }
    // 봉사자: 예전 주소는 새 홈(#/vs)으로
    if (!ONLY && role !== "admin") { const bad = []; for (const g of ["thome", "tcal", "vhome", "tedu2", "n3-thread-crit", "alerts"]) { await ev(`location.hash = "#/${g}"; 1`); await sleep(500); const at = await ev("location.hash"); if (at !== "#/vs") bad.push(`#/${g} → ${at}`); } note(`${label} 예전 주소`, 360, bad); }
  }
  // 부서 봉사자: 새 화면을 켜도 예전 부서 화면 (#/vs 로 와도 새 화면이 아님)
  if (!ONLY && (!ROLE || ROLE === "vsdept")) {
    await cdp("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    await cdp("Page.navigate", { url: `${B}/manifest.webmanifest` }); await sleep(150);
    await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ps.token", ${JSON.stringify(tok.dept)}); 1`);
    await cdp("Page.navigate", { url: `${B}/#/vs` }); await sleep(900); await settle();
    const r = await ev(`({ vs: !!document.querySelector(".vs"), side: !!document.querySelector(".side, .vol__main") })`);
    if (r.vs || !r.side) note("vs 부서 봉사자", 360, [`새 화면 ${r.vs} · 예전 화면 ${r.side}`]);
  }
  // 검수 봉사 신청: 홈 캘린더(오늘이 골라져 있음)에서 봉사 신청 → 로그인 이름·인원 → 신청 취소 (휴대폰)
  if (!ONLY && (!ROLE || ROLE === "vs")) {
    await cdp("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    await cdp("Page.navigate", { url: `${B}/manifest.webmanifest` }); await sleep(150);
    await ev(`localStorage.clear(); localStorage.setItem("ps.token", ${JSON.stringify(tok.team)}); 1`);
    await cdp("Page.navigate", { url: `${B}/#/vs` }); await sleep(900); await settle();
    const r1 = await ev(`(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); document.querySelector(".vs-cal__cell.is-today").click(); await s(200); const D = "dialog[open] .vs-daym"; const cnt = () => document.querySelector(D + " .vs-scard__people")?.textContent || "일정 없음"; const go = () => document.querySelector(D + " .vs-apply");
      const before = cnt(), b0 = go()?.textContent; go()?.click(); await s(700);
      const mid = cnt(), b1 = go()?.textContent; go()?.click(); await s(300); const ok = [...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent.trim() === "신청 취소"); ok?.click(); await s(700);
      return [before, b0, mid, b1, !!ok, cnt(), go()?.textContent].join("/"); })()`);
    if (r1 !== "· 신청 인원 0명/신청하기/· 신청 인원 1명 (팀봉사자시험)/신청완료/true/· 신청 인원 0명/신청하기") note("vs 검수 봉사 신청", 360, [r1]);
  }
}

for (const e of new Set(errors)) console.log(`오류 │ ${e.split("\n").slice(0, 2).join(" ")}`);
for (const [k, w] of problems) console.log(`${k} │ ${[...new Set(w)].join("·")}px`);
console.log(`화면 ${views}번, 입력 판 ${dialogs}번, 알림 ${clicks}번 확인 · 문제 ${problems.size}가지${errors.length ? ` · 스크립트 오류 ${new Set(errors).size}가지` : ""}`);
process.exit(problems.size || errors.length ? 1 : 0);

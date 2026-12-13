#!/usr/bin/env node
/*
 * 관리자 도구 (웹 관리 화면에 들어갈 수 없을 때)
 *
 *   node server/admin.mjs list                              계정 목록
 *   node server/admin.mjs add <아이디> <이름> [admin]        계정 발급 (임시 비밀번호 6자리)
 *   node server/admin.mjs reset-password <아이디>            임시 비밀번호 새로 발급
 *   node server/admin.mjs backup                            지금 백업 (BACKUP_DIR, 기본 data/backups)
 *   node server/admin.mjs view <아이디>                       추가로 볼 수 있는 조직 보기
 *   node server/admin.mjs view-add <아이디> "<조직 경로>" [only]  추가로 볼 조직 넣기 (경로: '운영총괄부 > 기념품팀', only 면 그 조직만)
 *   node server/admin.mjs view-remove <아이디> "<조직 경로>"
 *   node server/admin.mjs notice-add "<제목>" [pin] < 본문.txt    공지 올리기 (본문은 표준 입력, 작성자는 관리자 계정)
 *   node server/admin.mjs backups                           백업 목록
 *   node server/admin.mjs vs-admins                          봉사자 사이트 관리자 목록 (입력 권한)
 *   node server/admin.mjs vs-admin-add <아이디>               봉사자 사이트 관리자에 넣기
 *   node server/admin.mjs vs-admin-remove <아이디>            봉사자 사이트 관리자에서 빼기
 *   node server/admin.mjs vs-inspectors                      검수 결과 입력 목록
 *   node server/admin.mjs vs-inspector-add <아이디|#id>       검수 결과 입력 목록에 넣기 (#26 처럼 계정 번호도 됨)
 *   node server/admin.mjs vs-inspector-remove <아이디|#id>    검수 결과 입력 목록에서 빼기
 *   node server/admin.mjs vs-role [<아이디|#id> 실|교육검수|통합]  팀 봉사자 역할(내 프로필) 보기·정하기 (기본 통합, 예전 이름 대표·공통도 받음)
 *   node server/admin.mjs vs-thread-status [--dry] [--replace] < rows.json  개별 실봉사 현황표 넣기
 *     rows.json = { "rows": [{ "login": "아이디(없어도 됨)", "person": "이름 세례명", "cut": "3100", "remain": "111타래", "working": "작업중 10타래", "note": "" }] } (엑셀 순서대로)
 *     계정 잇기: login 이 있으면 그 아이디, 없으면 팀 봉사자 이름이 person 과 같거나 person 의 첫 낱말과 같은 계정이 하나일 때. 못 찾으면 이름만(계정 없이) 넣음
 *     --dry 는 넣지 않고 무엇을 할지만 보여 줌, --replace 는 지금 줄을 모두 지우고 넣음(없으면 뒤에 더함)
 *   node server/admin.mjs vs-site on|off                     새 봉사자 화면 켜기·끄기 (off 면 예전 봉사자 화면)
 *   node server/admin.mjs vs-mon-import [--dry] [--add] < mon.json  수도회별 교육봉사 자료 비교·채우기 (tools/mon-xlsx-to-json.py 로 만든 JSON)
 *     비교: 이름이 같은 수도회의 교육일(첫 교육 일정)·배당물량(일정 수량 합)·주소 차이, 엑셀에만 / DB 에만 있는 수도회
 *     채우기(--dry 없이): 빈 칸만 — 교육일 edu_date · 묵주 수량 rosary_qty(배당물량) · 봉사자 volunteers · 택배주소 address. 이미 값이 있으면 그대로. --add 면 없는 수도회를 새로 만듦
 *     담당 수녀님 이름·연락처는 JSON 에도 없고 출력하지 않음. 주소는 내용 대신 '같음/다름/채움'만 출력
 *   node server/admin.mjs contacts-import [--dry] < 명단.tsv  연락처 일괄 입력 (구역 | 이름 | 직함 | 내선 | 휴대폰, 조직도 자리의 이름으로 찾음)
 *   node server/admin.mjs stock-import [--dry] < 대장.json  입출고 대장 넣기 (README '프로젝트' 참고)
 *   node server/admin.mjs process-import [--dry] < 프로세스.json  상세 프로세스 넣기 ({ project, rows: [{ section, phase, task, detail, output, label, start, due, status, note }] })
 *   node server/admin.mjs vol-schedule-import [--dry] < 일정.json  봉사자 일정 넣기 ({ audience: "all", project?, group?, rows: [{ title, date, startTime, endTime, place, note, qty, link? }] }, 같은 날 같은 제목은 건너뜀)
 *   node server/admin.mjs vol-request-import [--dry] < 신청.json  묵주 수업 신청 넣기 ({ project, group, rows: [{ no, org, date, time, qty, appliedAt }] }, 그 묶음의 신청을 통째로 바꿈, 연락처는 넣지 않음)
 *   node server/admin.mjs rosary-import [--dry] [--rename] [--qty=list|table|keep] [--contacts] [--dates] [--pin=<엑셀 번호>:<DB id|new>] < rosary.json  묵주 데이터베이스 반영 (tools/rosary-xlsx-to-json.py 로 만든 JSON, 저장 전에 백업, server/rosary-import.mjs 참고)
 *   node server/admin.mjs project-import <조직> <프로젝트> [--dry] < 목록.txt  프로젝트 목록 넣기 (1. 묶음, 4-1. 아래 묶음, * 항목, ※ 메모)
 *     이미 값이 있으면 그대로 둠. 조직도에서 못 찾으면 넣지 않고 이름만 알려 줌. 번호는 출력하지 않음
 *
 * VPS 에서:  ssh root@srv1809055.hstgr.cloud 'cd /opt/pschedule && docker compose exec -T api node --disable-warning=ExperimentalWarning server/admin.mjs list'
 */
import { join, resolve } from "node:path";
import { chmodSync, readFileSync } from "node:fs";
import { openDb, hashPassword, tempPassword, cleanContact, parseOutline, importOutline, importLedger, linkMonasteries } from "./db.mjs";
import { backupNow, listBackups } from "./backup.mjs";
import { importRosary } from "./rosary-import.mjs";

const DATA_DIR = resolve(process.env.DATA_DIR || "data");
const BACKUP_DIR = resolve(process.env.BACKUP_DIR || join(DATA_DIR, "backups"));
const db = openDb(join(DATA_DIR, "pschedule.db"));
const [cmd, ...args] = process.argv.slice(2);
const ROLE = { member: "멤버", admin: "관리자" };

switch (cmd) {
  case "list": {
    const rows = db.prepare("SELECT * FROM users ORDER BY role = 'admin' DESC, name").all();
    if (!rows.length) console.log("(없음)");
    for (const u of rows) {
      console.log([u.login.padEnd(12), u.volunteer ? "봉사자" : u.director ? "본부장" : ROLE[u.role], u.name.padEnd(8, "　"), ["처음 비밀번호", "직접 변경함", "임시 비밀번호 발급됨"][u.pw_changed] || "?"].join("  "));
    }
    break;
  }

  case "add": {
    const [raw, name, role] = args;
    const login = String(raw || "").normalize("NFC").trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,20}$/.test(login) || !name) { console.error("사용법: add <아이디(영문 3~20자)> <이름> [admin]"); process.exit(1); }
    if (db.prepare("SELECT 1 FROM users WHERE login = ?").get(login)) { console.error(`'${login}' 은 이미 있는 아이디예요.`); process.exit(1); }
    const temp = tempPassword();
    db.prepare("INSERT INTO users (login, pw_hash, role, name) VALUES (?, ?, ?, ?)").run(login, hashPassword(temp), role === "admin" ? "admin" : "member", name);
    console.log(`${name} (아이디 ${login}) 임시 비밀번호: ${temp}`);
    break;
  }

  case "reset-password": {
    const login = String(args[0] || "").normalize("NFC").trim().toLowerCase();
    const user = login && db.prepare("SELECT * FROM users WHERE login = ?").get(login);
    if (!user) { console.error(`아이디 '${args[0] ?? ""}' 를 찾을 수 없어요.`); process.exit(1); }
    const temp = tempPassword();
    db.prepare("UPDATE users SET pw_hash = ?, pw_changed = 2 WHERE id = ?").run(hashPassword(temp), user.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
    console.log(`${user.name} (${ROLE[user.role]}, 아이디 ${user.login}) 임시 비밀번호: ${temp}`);
    console.log("→ 로그인하면 비밀번호를 바꾸라는 안내가 나와요. 기존 로그인은 모두 끊었어요.");
    break;
  }

  case "view":
  case "view-add":
  case "view-remove": {
    const u = db.prepare("SELECT * FROM users WHERE login = ?").get(String(args[0] || "").normalize("NFC").trim().toLowerCase());
    if (!u) { console.error(`아이디 '${args[0] ?? ""}' 를 찾을 수 없어요.`); process.exit(1); }
    const units = db.prepare("SELECT id, parent_id, name FROM org_units").all();
    const byId = new Map(units.map((x) => [x.id, x]));
    const label = (id) => { const o = []; for (let x = byId.get(id); x; x = byId.get(x.parent_id)) o.unshift(x.name); return o.join(" > "); };
    if (cmd !== "view") {
      // 경로 끝부분이 맞는 조직 (예: '운영총괄부 > 기념품팀' 또는 '기념품팀')
      const want = String(args[1] || "").split(/\s*[>›]\s*/).filter(Boolean).join(" > ");
      const hits = units.filter((x) => label(x.id) === want || label(x.id).endsWith(" > " + want));
      if (hits.length !== 1) { console.error(hits.length ? `'${want}' 에 맞는 조직이 여럿이에요: ${hits.map((x) => label(x.id)).join(" / ")}` : `'${want}' 조직을 찾을 수 없어요.`); process.exit(1); }
      if (cmd === "view-add") db.prepare("INSERT OR REPLACE INTO user_view_units (user_id, unit_id, sub) VALUES (?, ?, ?)").run(u.id, hits[0].id, args[2] === "only" ? 0 : 1);
      else db.prepare("DELETE FROM user_view_units WHERE user_id = ? AND unit_id = ?").run(u.id, hits[0].id);
    }
    console.log(`${u.name} (${u.login}) 소속: ${u.unit_id ? label(u.unit_id) : "(없음)"}`);
    const grants = db.prepare("SELECT unit_id, sub FROM user_view_units WHERE user_id = ? ORDER BY rowid").all(u.id);
    if (!grants.length) console.log("추가로 볼 조직: (없음)");
    for (const g of grants) console.log(`추가로 볼 조직: ${label(g.unit_id)} ${g.sub ? "(아래 팀 포함)" : "(그 조직만)"}`);
    break;
  }

  case "contacts-import": {
    const dry = args.includes("--dry");
    const rows = readFileSync(0, "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => { const [hint, name, , office, mobile] = l.split("\t"); return { hint: (hint || "").trim(), name: (name || "").trim(), office: office || "", mobile: mobile || "" }; });
    const plain = (n) => String(n).normalize("NFC").replace(/^(fr|sr|br)\.\s*/i, "").replace(/\s+/g, "").toLowerCase();
    const units = new Map(db.prepare("SELECT id, parent_id, name FROM org_units").all().map((u) => [u.id, u]));
    const chain = (id) => { const out = []; for (let u = units.get(id); u; u = u.parent_id ? units.get(u.parent_id) : null) out.push(u); return out; };
    const positions = db.prepare("SELECT * FROM org_positions WHERE name != ''").all();
    const count = new Map();
    for (const r of rows) count.set(plain(r.name), (count.get(plain(r.name)) || 0) + 1);
    const result = { done: 0, kept: 0, missing: [], unclear: [], invalid: [], split: [], seats: [] };
    db.exec("BEGIN");
    try {
      for (const r of rows) {
        let cand = positions.filter((p) => plain(p.name) === plain(r.name));
        if (!cand.length) { result.missing.push(r.name); continue; }
        // 명단에 같은 이름이 둘 이상: 구역으로 자리를 골라 다른 사람으로 나눔
        const namesake = count.get(plain(r.name)) > 1;
        if (namesake) cand = cand.filter((p) => r.hint && chain(p.unit_id).some((u) => u.name.includes(r.hint)));
        if (namesake && cand.length !== 1) { result.unclear.push(r.name); continue; }
        let v;
        try { v = cleanContact({ office: r.office, mobile: r.mobile }); } catch { result.invalid.push(r.name); continue; }
        const p = cand[0];
        if (namesake && !p.user_id && !p.person.includes("#")) {
          p.person = `${p.name}#${p.id}`;
          result.split.push(r.name);
          if (!dry) db.prepare("UPDATE org_positions SET person = ? WHERE id = ?").run(p.person, p.id);
        }
        // 같은 사람의 자리 전부 (겸직), 이미 입력한 값은 유지
        const seats = p.user_id ? positions.filter((x) => x.user_id === p.user_id) : namesake ? [p] : positions.filter((x) => !x.user_id && (x.person || x.name) === (p.person || p.name));
        if (seats.length > 1) result.seats.push(r.name);
        const had = seats.map((x) => db.prepare("SELECT * FROM contacts WHERE position_id = ?").get(x.id)).find(Boolean) || (p.user_id && db.prepare("SELECT * FROM contacts WHERE user_id = ?").get(p.user_id)) || {};
        for (const k of ["mobile", "office"]) if (had[k] && had[k] !== v[k]) result.kept++;
        const save = { mobile: had.mobile || v.mobile, office: had.office || v.office, email: had.email || "" };
        result.done++;
        if (dry) continue;
        for (const x of seats) {
          db.prepare("DELETE FROM contacts WHERE position_id = ?").run(x.id);
          db.prepare("INSERT INTO contacts (position_id, mobile, office, email) VALUES (?, ?, ?, ?)").run(x.id, save.mobile, save.office, save.email);
        }
        if (p.user_id) db.prepare("DELETE FROM contacts WHERE user_id = ?").run(p.user_id);
      }
      db.exec(dry ? "ROLLBACK" : "COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    console.log(`${dry ? "[미리보기, 저장 안 함] " : ""}명단 ${rows.length}줄 → 입력 ${result.done}명, 이미 있는 값이라 유지 ${result.kept}칸`);
    for (const [label, l] of [["조직도에서 못 찾음 (넣지 않음)", result.missing], ["같은 이름인데 자리를 못 고름 (넣지 않음)", result.unclear], ["번호 형식 오류 (넣지 않음)", result.invalid], ["동명이인으로 나눔", result.split], ["겸직 (자리마다 같은 값)", result.seats]]) if (l.length) console.log(`${label}: ${l.join(", ")}`);
    break;
  }

  // 프로젝트 목록 넣기: admin.mjs project-import <조직 이름> <프로젝트 이름> [--dry] < 목록.txt
  case "project-import": {
    const dry = args.includes("--dry");
    const [unitName, name] = args.filter((a) => a !== "--dry");
    const units = db.prepare("SELECT id FROM org_units WHERE name = ?").all(String(unitName || "").normalize("NFC"));
    if (units.length !== 1 || !name) { console.error("조직 이름이 하나로 찾아지지 않거나 프로젝트 이름이 없어요."); process.exit(1); }
    const unit = units[0].id;
    if (db.prepare("SELECT 1 FROM projects WHERE unit_id = ? AND name = ?").get(unit, name)) { console.error("같은 이름의 프로젝트가 이미 있어요."); process.exit(1); }
    const { rows, head } = parseOutline(readFileSync(0, "utf8"));
    db.exec("BEGIN");
    try {
      const id = Number(db.prepare("INSERT INTO projects (unit_id, name, note) VALUES (?, ?, ?)").run(unit, name, head.slice(0, 1000)).lastInsertRowid);
      const c = importOutline(db, id, rows);
      db.exec(dry ? "ROLLBACK" : "COMMIT");
      console.log(`${dry ? "[미리보기, 저장 안 함] " : ""}프로젝트 '${name}': 묶음 ${c.group}개, 항목 ${c.item}개`);
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    break;
  }

  // 입출고 대장 넣기: admin.mjs stock-import [--dry] < 대장.json  ({ project, group, ledgers: [...] })
  case "stock-import": {
    const dry = args.includes("--dry");
    const data = JSON.parse(readFileSync(0, "utf8"));
    const projects = db.prepare("SELECT id FROM projects WHERE name = ?").all(data.project);
    if (projects.length !== 1) { console.error("프로젝트가 하나로 찾아지지 않아요."); process.exit(1); }
    const groups = db.prepare("SELECT id FROM project_items WHERE project_id = ? AND kind = 'group' AND name = ?").all(projects[0].id, data.group);
    if (groups.length !== 1) { console.error("묶음이 하나로 찾아지지 않아요."); process.exit(1); }
    db.exec("BEGIN");
    try {
      for (const l of data.ledgers) {
        if (db.prepare("SELECT 1 FROM stock_ledgers WHERE item_id = ? AND name = ?").get(groups[0].id, l.name)) throw new Error(`이미 있는 대장: ${l.name}`);
        const t = importLedger(db, groups[0].id, l);
        console.log(`${dry ? "[미리보기, 저장 안 함] " : ""}${l.name}: 기록 ${t.moves}건, 입고 ${t.in}, 출고 ${t.out}, 재고 ${t.in - t.out}`);
      }
      db.exec(dry ? "ROLLBACK" : "COMMIT");
    } catch (e) { db.exec("ROLLBACK"); console.error(e.message); process.exit(1); }
    break;
  }

  // 상세 프로세스 넣기: 이미 프로세스가 있는 프로젝트에는 넣지 않음
  case "process-import": {
    const dry = args.includes("--dry");
    const data = JSON.parse(readFileSync(0, "utf8"));
    const projects = db.prepare("SELECT id FROM projects WHERE name = ?").all(data.project);
    if (projects.length !== 1) { console.error("프로젝트가 하나로 찾아지지 않아요."); process.exit(1); }
    const pid = projects[0].id;
    if (db.prepare("SELECT 1 FROM project_processes WHERE project_id = ?").get(pid)) { console.error("이미 상세 프로세스가 있는 프로젝트예요."); process.exit(1); }
    const ok = (s) => s == null || s === "" || /^\d{4}-\d{2}-\d{2}$/.test(s);
    db.exec("BEGIN");
    try {
      const add = db.prepare("INSERT INTO project_processes (project_id, section, phase, task, detail, output, label, start_date, due_date, status, note, area, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
      data.rows.forEach((r, i) => {
        if (!String(r.task || "").trim() || !ok(r.start) || !ok(r.due)) throw new Error(`${i + 1}번째 줄을 확인해 주세요.`);
        add.run(pid, r.section || "", r.phase || "", r.task, r.detail || "", r.output || "", r.label || "", r.start || null, r.due || null, r.status || "todo", r.note || "", r.area || "", i + 1);
      });
      const n = (st) => data.rows.filter((r) => (r.status || "todo") === st).length;
      console.log(`${dry ? "[미리보기, 저장 안 함] " : ""}프로세스 ${data.rows.length}건 (완료 ${n("done")}, 예정 ${n("todo")})`);
      db.exec(dry ? "ROLLBACK" : "COMMIT");
    } catch (e) { db.exec("ROLLBACK"); console.error(e.message); process.exit(1); }
    break;
  }

  // 봉사자 일정 넣기: 관리자가 등록한 '안내받은 일정'(봉사자 전체 공개)으로. 같은 날·같은 제목이 있으면 건너뜀
  case "vol-schedule-import": {
    const dry = args.includes("--dry");
    const data = JSON.parse(readFileSync(0, "utf8"));
    if (data.audience !== "all") { console.error("지금은 audience: \"all\" (봉사자 전체)만 넣을 수 있어요."); process.exit(1); }
    const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
    const isTime = (s) => !s || /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
    const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY login = 'admin' DESC, id LIMIT 1").get();
    const exists = db.prepare("SELECT 1 FROM vol_schedules WHERE date = ? AND title = ?");
    const add = db.prepare("INSERT INTO vol_schedules (title, date, start_time, end_time, place, note, audience, qty, project_item_id, qty_by, created_by) VALUES (?, ?, ?, ?, ?, ?, 'all', ?, ?, '', ?)");
    // { project, group } 을 주면 그 묶음에 연결 (봉사자 프로젝트 관리에서 수량을 고침)
    let link = null;
    if (data.project || data.group) {
      const g = db.prepare("SELECT i.id FROM project_items i JOIN projects p ON p.id = i.project_id WHERE p.name = ? AND i.kind = 'group' AND i.name = ?").all(data.project, data.group);
      if (g.length !== 1) { console.error("연결할 묶음이 하나로 찾아지지 않아요."); process.exit(1); }
      link = g[0].id;
    }
    let added = 0, skipped = 0;
    db.exec("BEGIN");
    try {
      data.rows.forEach((r, i) => {
        const title = String(r.title || "").trim();
        if (!title || title.length > 120 || !isDay(r.date) || !isTime(r.startTime) || !isTime(r.endTime) || (r.endTime && (!r.startTime || r.endTime <= r.startTime))) throw new Error(`${i + 1}번째 줄을 확인해 주세요.`);
        if (String(r.place || "").length > 120 || String(r.note || "").length > 1000) throw new Error(`${i + 1}번째 줄이 너무 길어요.`);
        if (exists.get(r.date, title)) { skipped++; return; }
        const qty = r.qty === undefined || r.qty === null || r.qty === "" ? null : Number(r.qty);
        if (qty !== null && (!Number.isInteger(qty) || qty < 0)) throw new Error(`${i + 1}번째 줄의 수량을 확인해 주세요.`);
        add.run(title, r.date, r.startTime || "", r.endTime || "", String(r.place || "").trim(), String(r.note || "").trim(), qty, r.link === false ? null : link, admin?.id ?? null);
        added++;
      });
      console.log(`${dry ? "[미리보기, 저장 안 함] " : ""}봉사자 일정 ${added}건 추가, 이미 있어서 건너뜀 ${skipped}건`);
      db.exec(dry ? "ROLLBACK" : "COMMIT");
    } catch (e) { db.exec("ROLLBACK"); console.error(e.message); process.exit(1); }
    break;
  }

  case "vol-request-import": {
    const dry = args.includes("--dry");
    const data = JSON.parse(readFileSync(0, "utf8"));
    const g = db.prepare("SELECT i.id FROM project_items i JOIN projects p ON p.id = i.project_id WHERE p.name = ? AND i.kind = 'group' AND i.name = ?").all(data.project, data.group);
    if (g.length !== 1) { console.error("넣을 묶음이 하나로 찾아지지 않아요."); process.exit(1); }
    const isDay = (s) => !s || (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")));
    const isTime = (s) => !s || /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
    // 연락처처럼 보이는 값은 받지 않음 (전화번호·메일)
    const looksContact = (s) => /\d{2,3}-?\d{3,4}-?\d{4}|@/.test(String(s || ""));
    const add = db.prepare("INSERT INTO vol_requests (item_id, no, org, req_date, req_time, qty, applied_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    db.exec("BEGIN");
    try {
      const before = db.prepare("SELECT count(*) AS n FROM vol_requests WHERE item_id = ?").get(g[0].id).n;
      db.prepare("DELETE FROM vol_requests WHERE item_id = ?").run(g[0].id);
      let total = 0;
      data.rows.forEach((r, i) => {
        const org = String(r.org || "").trim();
        if (!org || org.length > 120 || looksContact(org) || !isDay(r.date) || !isTime(r.time)) throw new Error(`${i + 1}번째 줄을 확인해 주세요.`);
        const qty = r.qty === undefined || r.qty === null || r.qty === "" ? null : Number(r.qty);
        if (qty !== null && (!Number.isInteger(qty) || qty < 0)) throw new Error(`${i + 1}번째 줄의 수량을 확인해 주세요.`);
        add.run(g[0].id, Number.isInteger(r.no) ? r.no : null, org, r.date || "", r.time || "", qty, String(r.appliedAt || "").slice(0, 19));
        total += qty || 0;
      });
      console.log(`${dry ? "[미리보기, 저장 안 함] " : ""}수업 신청 ${data.rows.length}건 (예전 ${before}건 바꿈), 신청 수량 합계 ${total}`);
      db.exec(dry ? "ROLLBACK" : "COMMIT");
      if (!dry) { const n = linkMonasteries(db); console.log(`수도회 연결: 신청 ${n.requests}건`); }
    } catch (e) { db.exec("ROLLBACK"); console.error(e.message); process.exit(1); }
    break;
  }

  case "rosary-import": {
    const dry = args.includes("--dry");
    const qa = args.find((a) => a.startsWith("--qty="));
    const data = JSON.parse(readFileSync(0, "utf8"));
    const opts = { dry, rename: args.includes("--rename"), contacts: args.includes("--contacts"), dates: args.includes("--dates"), qty: qa ? qa.slice(6) : "keep", pins: Object.fromEntries(args.filter((a) => a.startsWith("--pin=")).map((a) => a.slice(6).split(":"))), today: process.env.TODAY || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) };
    try {
      if (!dry) {
        const file = join(DATA_DIR, `pre-rosary-${new Date().toISOString().replace(/\D/g, "").slice(0, 17)}.db`);
        db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); chmodSync(file, 0o600);
        console.log(`먼저 백업했어요 → ${file}`);
      }
      const r = importRosary(db, data, opts);
      console.log(r.lines.join("\n"));
    } catch (e) { console.error(e.message); process.exit(1); }
    break;
  }
  case "notice-add": {
    const title = String(args[0] || "").trim();
    const body = readFileSync(0, "utf8").replace(/\r\n?/g, "\n").trim();
    if (!title || title.length > 80) { console.error("제목을 80자 안으로 적어 주세요."); process.exit(1); }
    if (!body || body.length > 5000) { console.error("본문(표준 입력)을 5000자 안으로 넣어 주세요."); process.exit(1); }
    // notice-add <제목> [pin|-] [all|staff|lead|admin] < 본문 (공개 범위 기본은 직원)
    const audience = args[2] || "staff";
    if (!["all", "staff", "lead", "admin"].includes(audience)) { console.error("공개 범위는 all, staff, lead, admin 중에서 골라 주세요."); process.exit(1); }
    const admin = db.prepare("SELECT id, login FROM users WHERE role = 'admin' ORDER BY login = 'admin' DESC, id LIMIT 1").get();
    const id = Number(db.prepare("INSERT INTO notices (title, body, pinned, audience, created_by) VALUES (?, ?, ?, ?, ?)").run(title, body, args[1] === "pin" ? 1 : 0, audience, admin?.id ?? null).lastInsertRowid);
    if (admin) db.prepare("INSERT OR IGNORE INTO notice_reads (user_id, notice_id) VALUES (?, ?)").run(admin.id, id); // 쓴 사람은 읽은 것으로
    console.log(`공지 #${id} 를 올렸어요 (작성자 ${admin?.login ?? "-"}, 공개 ${audience}${args[1] === "pin" ? ", 맨 위 고정" : ""}).`);
    break;
  }

  case "backup": {
    console.log(`백업했어요 → ${backupNow(db, BACKUP_DIR)}`);
    break;
  }

  // 봉사자 사이트 관리자 목록 (settings vs_admins = 계정 id 배열). 직원·봉사자 계정 모두 넣을 수 있음
  // 검수 결과 입력 목록 (settings vs_inspectors): 관리자 목록과 따로, 이 목록만 검수 결과를 적음
  case "vs-admins":
  case "vs-admin-add":
  case "vs-admin-remove":
  case "vs-inspectors":
  case "vs-inspector-add":
  case "vs-inspector-remove": {
    const insp = cmd.startsWith("vs-inspector"), key = insp ? "vs_inspectors" : "vs_admins";
    const read = () => { try { const v = JSON.parse(db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
    let ids = read();
    if (!["vs-admins", "vs-inspectors"].includes(cmd)) {
      const login = String(args[0] || "").normalize("NFC").trim().toLowerCase();
      const user = /^#\d+$/.test(login) ? db.prepare("SELECT id, name, login FROM users WHERE id = ?").get(Number(login.slice(1))) : login && db.prepare("SELECT id, name, login FROM users WHERE login = ?").get(login);
      if (!user) { console.error(`사용법: ${cmd} <아이디|#계정번호> (없는 계정: '${login}')`); process.exit(1); }
      const add = cmd.endsWith("-add");
      ids = add ? [...new Set([...ids, user.id])] : ids.filter((x) => x !== user.id);
      db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(ids));
      console.log(`${user.name} (${user.login}) ${add ? "넣음" : "뺌"}`);
    }
    const rows = ids.map((id) => db.prepare("SELECT id, login, name, volunteer, vol_kind FROM users WHERE id = ?").get(id)).filter(Boolean);
    console.log(rows.length ? rows.map((u) => `#${u.id}  ${u.login}  ${u.name}  ${u.volunteer ? `봉사자(${u.vol_kind})` : "직원"}`).join("\n") : insp ? "(검수 결과 입력 목록 없음: 아무도 검수 결과를 적을 수 없어요)" : "(봉사자 사이트 관리자 없음: 아무도 입력할 수 없어요)");
    break;
  }
  case "vs-role": {
    db.exec("CREATE TABLE IF NOT EXISTS vs_roles (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK (role IN ('thread', 'edu', 'all')), updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))");
    const NAME = { thread: "실", edu: "교육·검수", all: "통합" }, KEY = { 실: "thread", 교육검수: "edu", "교육·검수": "edu", 통합: "all", 대표: "all", 공통: "all", thread: "thread", edu: "edu", all: "all" };
    if (args.length) {
      const login = String(args[0]).normalize("NFC").trim().toLowerCase(), role = KEY[String(args[1] || "").normalize("NFC").trim()];
      const user = /^#\d+$/.test(login) ? db.prepare("SELECT id, name, login, volunteer, vol_kind FROM users WHERE id = ?").get(Number(login.slice(1))) : db.prepare("SELECT id, name, login, volunteer, vol_kind FROM users WHERE login = ?").get(login);
      if (!user || !role) { console.error("사용법: vs-role <아이디|#계정번호> 실|교육검수|통합"); process.exit(1); }
      if (!user.volunteer || !["team", "both"].includes(user.vol_kind)) { console.error(`${user.name} (${user.login}) 은 팀 봉사자가 아니에요.`); process.exit(1); }
      db.prepare("INSERT INTO vs_roles (user_id, role) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, updated_at = datetime('now')").run(user.id, role);
      console.log(`${user.name} (${user.login}) → ${NAME[role]}`);
    }
    for (const u of db.prepare("SELECT u.id, u.login, u.name, COALESCE(r.role, 'all') AS role FROM users u LEFT JOIN vs_roles r ON r.user_id = u.id WHERE u.volunteer = 1 AND u.vol_kind IN ('team', 'both') ORDER BY u.name, u.id").all()) console.log(`#${u.id}  ${u.login}  ${u.name}  ${NAME[u.role]}`);
    break;
  }
  case "vs-thread-status": {
    const dry = args.includes("--dry"), replace = args.includes("--replace");
    db.exec(`CREATE TABLE IF NOT EXISTS vs_thread_status (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, person TEXT NOT NULL, cut TEXT NOT NULL DEFAULT '', remain TEXT NOT NULL DEFAULT '', working TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0, updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`);
    const rows = JSON.parse(readFileSync(0, "utf8")).rows || [];
    const nfc = (x) => String(x ?? "").normalize("NFC").trim();
    const team = db.prepare("SELECT id, login, name FROM users WHERE volunteer = 1 AND vol_kind IN ('team', 'both')").all();
    const taken = new Set(replace ? [] : db.prepare("SELECT user_id FROM vs_thread_status WHERE user_id IS NOT NULL").all().map((x) => x.user_id));
    let sort = replace ? 0 : db.prepare("SELECT COALESCE(MAX(sort), 0) AS n FROM vs_thread_status").get().n;
    const plan = rows.map((r) => {
      const person = nfc(r.person), login = nfc(r.login).toLowerCase();
      if (!person) { console.error("이름(person)이 빈 줄이 있어요."); process.exit(1); }
      let u = null, how = "";
      if (login) { u = team.find((x) => x.login === login); how = u ? "아이디" : `아이디 ${login} 없음`; }
      else { const c = team.filter((x) => nfc(x.name) === person || nfc(x.name) === person.split(/\s+/)[0]); u = c.length === 1 ? c[0] : null; how = c.length === 1 ? "이름" : c.length ? `같은 이름 ${c.length}명` : "계정 못 찾음"; }
      if (u && taken.has(u.id)) { how = "이미 다른 줄에 이어진 계정"; u = null; }
      if (u) taken.add(u.id);
      return { person, user: u, how, v: [nfc(r.cut).slice(0, 100), nfc(r.remain).slice(0, 100), nfc(r.working).slice(0, 100), nfc(r.note).slice(0, 300)] };
    });
    for (const [i, p] of plan.entries()) console.log(`${i + 1}. ${p.person} → ${p.user ? `${p.user.login} (#${p.user.id})` : "계정 없이"} [${p.how}]`);
    console.log(`줄 ${plan.length}개 · 계정 이음 ${plan.filter((p) => p.user).length} · 이름만 ${plan.filter((p) => !p.user).length}${replace ? " · 지금 줄 모두 지우고 넣음" : ""}${dry ? " (--dry: 넣지 않음)" : ""}`);
    if (!dry) {
      db.exec("BEGIN");
      if (replace) db.exec("DELETE FROM vs_thread_status");
      const ins = db.prepare("INSERT INTO vs_thread_status (user_id, person, cut, remain, working, note, sort) VALUES (?, ?, ?, ?, ?, ?, ?)");
      for (const p of plan) ins.run(p.user?.id ?? null, p.person, ...p.v, ++sort);
      db.exec("COMMIT");
      console.log("넣었어요.");
    }
    break;
  }
  case "vs-mon-import": {
    const dry = args.includes("--dry"), add = args.includes("--add");
    const rows = JSON.parse(readFileSync(0, "utf8")).rows || [];
    const norm = (x) => String(x || "").normalize("NFC").replace(/[\s·.,\-()（）]/g, "").replace(/가르멜/g, "갈멜");
    const bare = (x) => norm(String(x || "").replace(/\([^)]*\)/g, ""));
    const mons = db.prepare(`SELECT m.id, m.no, m.name, m.address, m.edu_date, m.rosary_qty, m.volunteers,
      (SELECT MIN(s.date) FROM vol_schedules s WHERE s.monastery_id = m.id AND s.date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]') AS first_edu,
      (SELECT SUM(s.qty) FROM vol_schedules s WHERE s.monastery_id = m.id) AS sched_qty FROM monasteries m ORDER BY m.no IS NULL, m.no, m.id`).all();
    const used = new Set(), pairs = [], onlyX = [];
    const find = (r) => {
      const left = mons.filter((m) => !used.has(m.id));
      for (const f of [(m) => norm(m.name) === norm(r.name), (m) => bare(m.name) === bare(r.name), (m) => norm(m.name).includes(bare(r.name)) || norm(r.name).includes(bare(m.name))]) {
        const hit = left.filter(f);
        if (hit.length === 1) return hit[0];
        if (hit.length > 1) return null;
      }
      return null;
    };
    for (const r of rows) { const m = r.name && find(r); if (m) { used.add(m.id); pairs.push([r, m]); } else onlyX.push(r); }
    const onlyDb = mons.filter((m) => !used.has(m.id));
    const diffs = [], fills = { edu_date: 0, rosary_qty: 0, volunteers: 0, address: 0 }, upd = [];
    for (const [r, m] of pairs) {
      const d = [];
      const edu = m.edu_date || m.first_edu || "", qty = m.rosary_qty ?? m.sched_qty;
      if (r.eduDate && edu && r.eduDate !== edu) d.push(`교육일 엑셀 ${r.eduDate} / DB ${edu}`);
      if (r.eduDate && !edu) d.push(`교육일 DB 없음 (엑셀 ${r.eduDate})`);
      if (r.alloc != null && qty != null && r.alloc !== qty) d.push(`수량 엑셀 ${r.alloc} / DB ${qty}`);
      if (r.address && m.address && norm(r.address) !== norm(m.address)) d.push("주소 다름 (DB 값 그대로 둠)");
      if (norm(r.name) !== norm(m.name)) d.push(`이름 표기 엑셀 '${r.name}'`);
      if (d.length) diffs.push(`  ${m.no ?? "-"}. ${m.name} ← 엑셀 ${r.no}: ${d.join(" · ")}`);
      const v = {};
      if (!m.edu_date && r.eduDate) v.edu_date = r.eduDate;
      if (m.rosary_qty == null && r.alloc != null) v.rosary_qty = r.alloc;
      if (!m.volunteers && r.volunteers) v.volunteers = r.volunteers;
      if (!m.address && r.address) v.address = r.address;
      for (const k of Object.keys(v)) fills[k]++;
      if (Object.keys(v).length) upd.push([m.id, v]);
    }
    console.log(`엑셀 ${rows.length}곳 · DB ${mons.length}곳 · 이름으로 짝지음 ${pairs.length}곳`);
    console.log(`차이 있는 수도회 ${diffs.length}곳${diffs.length ? "\n" + diffs.join("\n") : ""}`);
    console.log(`엑셀에만 있음 ${onlyX.length}곳${onlyX.length ? "\n" + onlyX.map((r) => `  엑셀 ${r.no}. ${r.name} (교육일 ${r.eduDate || "-"}, 배당 ${r.alloc ?? "-"})`).join("\n") : ""}`);
    console.log(`DB 에만 있음 ${onlyDb.length}곳${onlyDb.length ? "\n" + onlyDb.map((m) => `  ${m.no ?? "-"}. ${m.name}`).join("\n") : ""}`);
    console.log(`빈 칸 채울 수: 교육일 ${fills.edu_date} · 묵주 수량 ${fills.rosary_qty} · 봉사자 ${fills.volunteers} · 택배주소 ${fills.address} (수도회 ${upd.length}곳)${add ? ` · 새 수도회 ${onlyX.length}곳` : ""}`);
    if (dry) { console.log("(--dry: 아무것도 바꾸지 않았어요)"); break; }
    db.exec("BEGIN");
    try {
      for (const [id, v] of upd) { const k = Object.keys(v); db.prepare(`UPDATE monasteries SET ${k.map((x) => `${x} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`).run(...k.map((x) => v[x]), id); }
      if (add) for (const r of onlyX) db.prepare("INSERT INTO monasteries (name, edu_date, rosary_qty, volunteers, address, vs_state) VALUES (?, ?, ?, ?, ?, 'wait')").run(r.name, r.eduDate || "", r.alloc ?? null, r.volunteers || "", r.address || "");
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    console.log("저장했어요.");
    break;
  }
  case "vs-site": {
    const on = args[0] === "on" ? "1" : args[0] === "off" ? "0" : null;
    if (on) db.prepare("INSERT INTO settings (key, value) VALUES ('vs_site', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(on);
    console.log(`새 봉사자 화면: ${db.prepare("SELECT value FROM settings WHERE key = 'vs_site'").get()?.value === "0" ? "꺼짐 (예전 화면)" : "켜짐"}`);
    break;
  }
  case "backups": {
    const list = listBackups(BACKUP_DIR);
    if (!list.length) console.log("(백업 없음)");
    for (const b of list) console.log(`${b.name}  ${(b.size / 1024).toFixed(0)}KB`);
    break;
  }

  default:
    console.log("사용법: node server/admin.mjs list | add <아이디> <이름> [admin] | reset-password <아이디> | backup | backups | view <아이디> | view-add <아이디> \"<조직 경로>\" [only] | view-remove <아이디> \"<조직 경로>\" | notice-add \"<제목>\" [pin] < 본문 | vol-request-import [--dry] < 신청.json");
    process.exit(cmd ? 1 : 0);
}

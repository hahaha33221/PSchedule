// 봉사자 사이트 개편 (2026-12-12, 팀 봉사자 전용): 홈 + 1 교육봉사 · 2 실봉사 · 3 검수봉사 · 4 기타(소통). 부서 봉사자는 예전 부서 화면 그대로
// "조직위가 입력하고 봉사자는 보는" 방식. 입력은 관리자 목록(settings vs_admins = 계정 id 배열)에 있는 계정만,
// 봉사자는 보기 + 참석 체크(로그인 이름) + 게시판 글쓰기(의견·실봉사자·수도회 소통)만.
// 켜기·끄기: settings vs_site ('0' 이면 예전 봉사자 화면, 없거나 '1' 이면 새 화면). 표·칸은 더하기만 하고 기존 데이터는 그대로.

export const VS_KINDS = ["edu", "thread", "inspect"];
export const VS_STATES = ["soft", "mid", "hard"];
export const PHOTO_MAX = 450 * 1024; // 화면은 46KB 안쪽으로 줄여 보냄 (운영 nginx 64KB 한도), 서버 한도는 넉넉히
const BODY_MAX = 700 * 1024;

// 표·칸 더하기 (openDb 에서 부름). 기존 행은 고치지 않음
export function addVsTables(db) {
  const has = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c);
  db.exec(`
    CREATE TABLE IF NOT EXISTS vs_events (
      id         INTEGER PRIMARY KEY,
      date       TEXT NOT NULL,
      kind       TEXT NOT NULL DEFAULT 'edu' CHECK (kind IN ('edu', 'thread', 'inspect')),
      title      TEXT NOT NULL,
      detail     TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS vs_events_date ON vs_events (date);
    CREATE TABLE IF NOT EXISTS vs_attend (
      date       TEXT NOT NULL,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name       TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (date, user_id)
    );
    CREATE TABLE IF NOT EXISTS vs_albums (
      id         INTEGER PRIMARY KEY,
      date       TEXT NOT NULL,
      note       TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vs_album_photos (
      id         INTEGER PRIMARY KEY,
      album_id   INTEGER NOT NULL REFERENCES vs_albums(id) ON DELETE CASCADE,
      mime       TEXT NOT NULL,
      data       BLOB NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vs_thread_supply (
      id         INTEGER PRIMARY KEY,
      date       TEXT NOT NULL,
      person     TEXT NOT NULL DEFAULT '',
      skeins     INTEGER NOT NULL DEFAULT 0,
      note       TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vs_thread_cut (
      id         INTEGER PRIMARY KEY,
      date       TEXT NOT NULL,
      person     TEXT NOT NULL DEFAULT '',
      qty        INTEGER NOT NULL DEFAULT 0,
      state      TEXT NOT NULL DEFAULT '' CHECK (state IN ('', 'soft', 'mid', 'hard')),
      note       TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vs_defect_photos (
      id         INTEGER PRIMARY KEY,
      date       TEXT NOT NULL,
      note       TEXT NOT NULL DEFAULT '',
      mime       TEXT NOT NULL,
      data       BLOB NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vs_posts (
      id         INTEGER PRIMARY KEY,
      board      TEXT NOT NULL CHECK (board IN ('thread', 'mon')),
      name       TEXT NOT NULL,
      body       TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vs_inspections (
      id           INTEGER PRIMARY KEY,
      date         TEXT NOT NULL,
      monastery_id INTEGER REFERENCES monasteries(id) ON DELETE SET NULL,
      recv         INTEGER NOT NULL DEFAULT 0,
      pass         INTEGER NOT NULL DEFAULT 0,
      fail         INTEGER NOT NULL DEFAULT 0,
      note         TEXT NOT NULL DEFAULT '',
      created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vs_handovers (
      id         INTEGER PRIMARY KEY,
      date       TEXT NOT NULL,
      person     TEXT NOT NULL DEFAULT '',
      kind       TEXT NOT NULL DEFAULT 'give' CHECK (kind IN ('give', 'return')),
      item       TEXT NOT NULL DEFAULT '',
      qty        INTEGER NOT NULL DEFAULT 0,
      note       TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  // 수도회별 교육봉사 칸 (빈 칸만 더함. 비어 있으면 기존 값으로 보여 줌: 상태 ← status, 교육일 ← 첫 교육 일정, 묵주 수량 ← 일정 수량 합)
  const col = (c, def) => { if (!has("monasteries", c)) db.exec(`ALTER TABLE monasteries ADD COLUMN ${c} ${def}`); };
  col("vs_state", "TEXT NOT NULL DEFAULT ''");
  col("edu_date", "TEXT NOT NULL DEFAULT ''");
  col("inspect_date", "TEXT NOT NULL DEFAULT ''");
  col("volunteers", "TEXT NOT NULL DEFAULT ''");
  col("rosary_qty", "INTEGER");
  col("product", "TEXT NOT NULL DEFAULT ''");
  col("return_qty", "INTEGER");
  // 검수 봉사일(team_shifts)의 묵주 수량 (빈 칸)
  // 지난 교육 사진 묶음의 수도회 (빈 칸): 수도회 퍼즐 조각을 누르면 그 수도회 사진으로 보임
  if (!has("vs_album_photos", "created_by")) db.exec("ALTER TABLE vs_album_photos ADD COLUMN created_by INTEGER REFERENCES users(id) ON DELETE SET NULL"); // 올린 사람 (빈 칸으로 추가)
  if (!has("vs_albums", "monastery_id")) db.exec("ALTER TABLE vs_albums ADD COLUMN monastery_id INTEGER REFERENCES monasteries(id) ON DELETE SET NULL");
  if (!has("team_shifts", "vs_qty")) db.exec("ALTER TABLE team_shifts ADD COLUMN vs_qty INTEGER");
  // 일정 구분 '기타(직접입력)': 적은 구분 이름 (빈 칸으로 추가). kind 칸은 CHECK(edu·thread·inspect) 라 기타는 kind='edu' + kind_name 으로 저장하고, 읽을 때 kind_name 이 있으면 'etc'
  if (!has("vs_events", "kind_name")) db.exec("ALTER TABLE vs_events ADD COLUMN kind_name TEXT NOT NULL DEFAULT ''");
  db.exec(`
    -- 검수 결과 기록 (검수 봉사일마다 하나, 검수 결과 입력 목록 vs_inspectors 만 적음)
    CREATE TABLE IF NOT EXISTS vs_shift_results (
      shift_id   INTEGER PRIMARY KEY REFERENCES team_shifts(id) ON DELETE CASCADE,
      attendees  TEXT NOT NULL DEFAULT '',
      target     INTEGER NOT NULL DEFAULT 0,
      ok         INTEGER NOT NULL DEFAULT 0,
      bad        INTEGER NOT NULL DEFAULT 0,
      undone     INTEGER NOT NULL DEFAULT 0,
      mime       TEXT,
      data       BLOB,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- 개별 실봉사 = 실봉사자 현황표 (예전 vs_thread_cut 은 그대로 두고 화면에서 안 씀). 값은 '3100', '111타래', '수거완료' 처럼 글로 받음
    -- user_id 가 있으면 그 봉사자가 자기 줄의 자른실·남은실·작업중·비고를 고침, 나머지는 관리자 목록만
    CREATE TABLE IF NOT EXISTS vs_thread_status (
      id         INTEGER PRIMARY KEY,
      user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
      person     TEXT NOT NULL,
      cut        TEXT NOT NULL DEFAULT '',
      remain     TEXT NOT NULL DEFAULT '',
      working    TEXT NOT NULL DEFAULT '',
      note       TEXT NOT NULL DEFAULT '',
      sort       INTEGER NOT NULL DEFAULT 0,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- 검수 기준 항목별 예시 사진 (item = 기준 줄 번호)
    CREATE TABLE IF NOT EXISTS vs_roles (       -- 내 프로필: 팀 봉사자 역할 (없으면 통합)
      user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      role       TEXT NOT NULL CHECK (role IN ('thread', 'edu', 'all')),
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vs_rule_photos (
      id         INTEGER PRIMARY KEY,
      kind       TEXT NOT NULL DEFAULT 'inspect',
      item       INTEGER NOT NULL,
      mime       TEXT NOT NULL,
      data       BLOB NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- 개별 실봉사 수거·전달 이력 (2026-12-14): kind 'cut' 자른실 수거(개) · 'yarn' 실타래 전달(타래). 합계는 이력의 합
    CREATE TABLE IF NOT EXISTS vs_thread_log (
      id         INTEGER PRIMARY KEY,
      status_id  INTEGER NOT NULL REFERENCES vs_thread_status(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL CHECK (kind IN ('cut', 'yarn')),
      date       TEXT NOT NULL,
      qty        INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS vs_thread_log_status ON vs_thread_log (status_id);
  `);
  // 개별 실봉사 작업 정보 (빈 칸으로 추가, 예전 글 칸 cut·remain·working 은 그대로 두고 새 값이 없을 때 표에 보임)
  //  state 진행상태 'work' 작업중 · 'collect' 수거중 · 'idle' 미진행 · '' 안 정함 / cut_work 자른실 작업중(개) / yarn_work 실타래 작업중(타래)
  if (!has("vs_thread_status", "state")) db.exec("ALTER TABLE vs_thread_status ADD COLUMN state TEXT NOT NULL DEFAULT ''");
  if (!has("vs_thread_status", "cut_work")) db.exec("ALTER TABLE vs_thread_status ADD COLUMN cut_work INTEGER");
  if (!has("vs_thread_status", "yarn_work")) db.exec("ALTER TABLE vs_thread_status ADD COLUMN yarn_work INTEGER");
  // 2026-12-15: 명단에 숫자 보이기 (사람마다, 관리자가 고치기 창에서 켬. 처음엔 모두 꺼짐 = 빈 칸 추가)
  if (!has("vs_thread_status", "shown")) db.exec("ALTER TABLE vs_thread_status ADD COLUMN shown INTEGER NOT NULL DEFAULT 0");
  // 수도회별 검수 기록 상세의 담당자 (직원 계정 하나, 빈 칸 추가)
  if (!has("monasteries", "vs_manager_id")) db.exec("ALTER TABLE monasteries ADD COLUMN vs_manager_id INTEGER REFERENCES users(id) ON DELETE SET NULL");
  db.exec(`
    -- 검수 결과의 수도회별 줄 (2026-12-15): [수도회]의 checked 개를 확인, 그중 ok 판매 가능 · bad 판매 불가 (ok + bad <= checked)
    --  줄이 있으면 vs_shift_results 의 target·ok·bad·undone 은 줄 합계로 같이 적음 (undone = 확인 − 판매 가능 − 판매 불가)
    CREATE TABLE IF NOT EXISTS vs_shift_result_mons (
      id           INTEGER PRIMARY KEY,
      shift_id     INTEGER NOT NULL REFERENCES team_shifts(id) ON DELETE CASCADE,
      monastery_id INTEGER NOT NULL REFERENCES monasteries(id) ON DELETE CASCADE,
      checked      INTEGER NOT NULL DEFAULT 0,
      ok           INTEGER NOT NULL DEFAULT 0,
      bad          INTEGER NOT NULL DEFAULT 0,
      sort         INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS vs_shift_result_mons_shift ON vs_shift_result_mons (shift_id);
    CREATE INDEX IF NOT EXISTS vs_shift_result_mons_mon ON vs_shift_result_mons (monastery_id);
    -- 수도회별 검수 기록 상세의 소통 현황 (관리자 목록만, 날짜별 메모)
    CREATE TABLE IF NOT EXISTS vs_mon_notes (
      id           INTEGER PRIMARY KEY,
      monastery_id INTEGER NOT NULL REFERENCES monasteries(id) ON DELETE CASCADE,
      date         TEXT NOT NULL,
      body         TEXT NOT NULL DEFAULT '',
      created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS vs_mon_notes_mon ON vs_mon_notes (monastery_id);
  `);
}

// 상단 고정 안내 (관리자가 고칠 수 있음, settings vs_rule_thread · vs_rule_inspect)
export const RULE_DEFAULT = {
  thread: [
    "11/29 이후 실은 330cm로 자릅니다.",
    "문제 실은 작업하지 말고 따로 모읍니다: ① 실에 점이 있음 ② 딴딴하고 두꺼움(가는 철사 느낌)",
    "보풀이 있는 실은 사진을 찍어 대봉에게 보내고, 그 부분을 잘라 따로 모은 뒤 작업합니다.",
    "실은 부드러움 / 중간딴딴 / 딴딴 3종류로 구분할 예정이며, 딴딴한 실은 시험 제작 후 사용 여부를 정합니다."
  ].join("\n"),
  inspect: [
    "11/29 기준 (계속 업데이트)",
    "1. 총길이 30cm (33cm까지 통과)",
    "2. 줄꼬임",
    "3. 매듭 느슨함(벌어짐)",
    "4. 매듭 꼬임 수 안 맞음",
    "5. 신비 간 균형 안 맞음"
  ].join("\n")
};

// 수도회 고정 번호 (monasteries.no): 화면에는 '12. 수도회명'
const monLabel = (no, name) => (name ? (no != null ? `${no}. ${name}` : name) : "");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max = 500) => String(v ?? "").normalize("NFC").trim().slice(0, max);
const int = (v, label, bad, opt) => {
  if ((v === "" || v == null) && opt) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 10_000_000) throw bad(`${label}을(를) 0 이상의 숫자로 적어 주세요.`);
  return n;
};
const dateOf = (v, bad, label = "날짜") => { const s = str(v, 10); if (!DATE_RE.test(s) || Number.isNaN(Date.parse(s))) throw bad(`${label}를 확인해 주세요.`); return s; };
const optDate = (v, bad, label) => (str(v) ? dateOf(v, bad, label) : "");
// 봉사일: 수요일·일요일 (한국 날짜 'YYYY-MM-DD' 그대로, 요일만 계산)
export const isServiceDay = (s) => { const [y, m, d] = s.split("-").map(Number); const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return w === 0 || w === 3; };

export function createVsite(db, h) {
  const { bad, send, imageMime, sendPhoto } = h;
  const forbid = (msg = "관리자만 할 수 있어요.") => Object.assign(new Error(msg), { status: 403, expose: true });
  const missing = (what) => Object.assign(new Error(`${what}을(를) 찾을 수 없어요.`), { status: 404, expose: true });
  const setting = (k) => db.prepare("SELECT value FROM settings WHERE key = ?").get(k)?.value;
  const setSetting = (k, v) => db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, v);
  const adminIds = () => { try { const v = JSON.parse(setting("vs_admins") || "[]"); return Array.isArray(v) ? v.filter(Number.isInteger) : []; } catch { return []; } };
  const isAdmin = (u) => !!u && adminIds().includes(u.id);
  // 검수 결과 입력 목록 (settings vs_inspectors = 계정 id 배열, 관리자 목록과 따로)
  const inspectorIds = () => { try { const v = JSON.parse(setting("vs_inspectors") || "[]"); return Array.isArray(v) ? v.filter(Number.isInteger) : []; } catch { return []; } };
  const isInspector = (u) => !!u && inspectorIds().includes(u.id);
  // 내 프로필 역할: thread 실 / edu 교육·검수 / all 통합 (기본)
  const roleOf = (id) => db.prepare("SELECT role FROM vs_roles WHERE user_id = ?").get(id)?.role || "all";
  const teamUsers = () => db.prepare("SELECT u.id, u.name, u.login, COALESCE(r.role, 'all') AS role FROM users u LEFT JOIN vs_roles r ON r.user_id = u.id WHERE u.volunteer = 1 AND u.vol_kind IN ('team', 'both') ORDER BY u.name, u.id").all();
  const siteOn = () => setting("vs_site") !== "0";
  // 새 화면을 쓸 수 있는 계정: 팀 봉사자(지금 쓰는 쪽이 팀), 직원 관리자(미리보기), 관리자 목록에 있는 사람. 부서 봉사자는 못 씀
  const canUse = (u) => !!u && ((u.volunteer && u.vol_kind === "team") || (!u.volunteer && u.role === "admin") || isAdmin(u));

  function readBig(req) {
    return new Promise((ok, fail) => {
      let size = 0; const chunks = [];
      req.on("data", (c) => { size += c.length; if (size > BODY_MAX) { fail(Object.assign(new Error("사진이 너무 커요."), { status: 413, expose: true })); req.destroy(); } else chunks.push(c); });
      req.on("end", () => { try { const v = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}; ok(v && typeof v === "object" ? v : {}); } catch { fail(bad("잘못된 요청이에요.")); } });
      req.on("error", fail);
    });
  }
  const photoOf = (b) => {
    const buf = Buffer.from(String(b?.data || ""), "base64");
    if (!buf.length) throw bad("사진을 골라 주세요.");
    if (buf.length > PHOTO_MAX) throw bad("사진이 너무 커요.");
    const mime = imageMime(buf);
    if (!mime) throw bad("JPG, PNG, WEBP 사진만 올릴 수 있어요.");
    return { buf, mime };
  };

  /* ---------- 읽기 ---------- */
  const monRows = () => db.prepare(`
    SELECT m.id, m.no, m.name, m.status, m.address, m.vs_state, m.edu_date, m.inspect_date, m.volunteers, m.rosary_qty, m.product, m.return_qty,
      (SELECT MIN(s.date) FROM vol_schedules s WHERE s.monastery_id = m.id AND s.date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]') AS first_edu,
      (SELECT SUM(s.qty) FROM vol_schedules s WHERE s.monastery_id = m.id) AS sched_qty
    FROM monasteries m ORDER BY m.no IS NULL, m.no, m.id`).all();
  // 담당 수녀님 이름·연락처(contact_name, phone)는 넣지 않음
  const monOut = (m) => ({
    id: m.id, no: m.no ?? null, name: m.name,
    state: m.vs_state === "run" || m.vs_state === "wait" ? m.vs_state : m.status === "new" ? "wait" : "run",
    eduDate: m.edu_date || m.first_edu || "", address: m.address || "", inspectDate: m.inspect_date || "", volunteers: m.volunteers || "",
    qty: m.rosary_qty ?? m.sched_qty ?? null, product: m.product || "", returnQty: m.return_qty ?? null
  });
  // 택배·검수 기록의 수도회 고르기: '일정별' 순서용 교육일 + 그날 가장 이른 시작 시간 (퍼즐과 같은 기준)
  const monPick = () => {
    const t = new Map();
    for (const x of db.prepare("SELECT monastery_id, date, min(start_time) AS t FROM vol_schedules WHERE monastery_id IS NOT NULL AND table_only = 0 AND start_time <> '' GROUP BY monastery_id, date").all()) t.set(`${x.monastery_id} ${x.date}`, x.t);
    return monRows().map((m) => { const eduDate = m.edu_date || m.first_edu || ""; return { id: m.id, no: m.no ?? null, name: m.name, eduDate, eduTime: t.get(`${m.id} ${eduDate}`) || "" }; });
  };
  // 지난 교육 (예전 화면의 기록을 그대로 읽음, 옮기지 않음): 수도회 교육 일정 vol_schedules + 결과 team_org_info(상태·참석·결과 메모·담당 봉사자, 연락처 칸은 읽지 않음)
  // + 진행 봉사자 vol_edu_helpers → vol_roster(부르는 이름) + 방문 사진 visit_photos, 수도회 대표 사진 monastery_covers
  const visitInfo = () => {
    const helpers = new Map(), photos = new Map(), info = new Map();
    for (const x of db.prepare("SELECT h.schedule_id, r.call_name FROM vol_edu_helpers h JOIN vol_roster r ON r.id = h.roster_id ORDER BY r.call_name").all()) { if (!helpers.has(x.schedule_id)) helpers.set(x.schedule_id, []); helpers.get(x.schedule_id).push(x.call_name); }
    for (const x of db.prepare("SELECT id, schedule_id FROM visit_photos ORDER BY id").all()) { if (!photos.has(x.schedule_id)) photos.set(x.schedule_id, []); photos.get(x.schedule_id).push(x.id); }
    for (const x of db.prepare("SELECT schedule_id, helper, status, attend, result_note FROM team_org_info").all()) info.set(x.schedule_id, x);
    return { helpers, photos, info };
  };
  const visitOut = (s, v) => {
    const f = v.info.get(s.id) || {}, names = [...new Set([...(v.helpers.get(s.id) || []), ...String(f.helper || "").split(/[,·]/).map((x) => x.trim()).filter(Boolean)])];
    return { people: names, done: f.status === "done", attend: f.attend ?? null, result: f.result_note || "", photos: v.photos.get(s.id) || [] };
  };
  const monVisits = () => {
    const v = visitInfo(), by = new Map();
    for (const s of db.prepare("SELECT id, monastery_id, date, start_time FROM vol_schedules WHERE monastery_id IS NOT NULL AND table_only = 0 AND date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ORDER BY date, start_time").all()) {
      if (!by.has(s.monastery_id)) by.set(s.monastery_id, []);
      by.get(s.monastery_id).push({ id: s.id, date: s.date, time: s.start_time || "", ...visitOut(s, v) });
    }
    const covers = new Set(db.prepare("SELECT monastery_id FROM monastery_covers").all().map((x) => x.monastery_id));
    return { by, covers };
  };
  const events = () => {
    const own = db.prepare("SELECT id, date, kind, kind_name, title, detail FROM vs_events ORDER BY date, id").all().map(({ kind_name, ...e }) => ({ ...e, ...(kind_name ? { kind: "etc", kindName: kind_name } : {}), src: "vs" }));
    // 기존 교육 일정(수도회 방문)은 보기만: 고치기는 직원 화면에서
    const v = visitInfo();
    const edu = db.prepare(`SELECT s.id, s.date, s.title, s.start_time, s.end_time, s.place, s.note, m.name AS mon, m.no AS mon_no FROM vol_schedules s LEFT JOIN monasteries m ON m.id = s.monastery_id
      WHERE s.monastery_id IS NOT NULL AND s.table_only = 0 AND s.date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ORDER BY s.date`).all()
      .map((s) => ({ id: s.id, date: s.date, kind: "edu", time: s.start_time || "", title: s.mon ? `${monLabel(s.mon_no, s.mon)} 교육` : s.title, detail: [s.start_time && `${s.start_time}${s.end_time ? `~${s.end_time}` : ""}`, s.place, s.note].filter(Boolean).join(" · "), src: "sched", visit: visitOut(s, v) }));
    return [...own, ...edu].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  };
  const shipRows = () => db.prepare(`SELECT s.id, s.direction, s.monastery_id, s.party_name, s.contents, s.qty, s.note, s.status,
      COALESCE(CASE WHEN s.direction = 'in' THEN s.arrived_date ELSE s.sent_date END, s.sent_date, s.arrived_date, substr(s.created_at, 1, 10)) AS date, m.name AS mon, m.no AS mon_no
    FROM shipments s LEFT JOIN monasteries m ON m.id = s.monastery_id ORDER BY date DESC, s.id DESC`).all()
    .map((s) => ({ id: s.id, dir: s.direction, date: s.date, monasteryId: s.monastery_id ?? null, party: monLabel(s.mon_no, s.mon) || s.party_name || "", contents: s.contents, qty: s.qty ?? null, note: s.note }));
  const boardRows = (user, admin) => db.prepare(`SELECT b.id, b.title, b.body, b.secret, b.created_by, b.created_at, u.name AS author FROM board_posts b LEFT JOIN users u ON u.id = b.created_by ORDER BY b.created_at DESC, b.id DESC`).all()
    .filter((b) => !b.secret || b.created_by === user.id || admin)
    .map((b) => ({ id: b.id, name: b.author || "", body: [b.title, b.body].filter(Boolean).join("\n"), at: b.created_at, src: "board" }));
  const postRows = (board) => db.prepare("SELECT id, name, body, created_at AS at FROM vs_posts WHERE board = ? ORDER BY created_at DESC, id DESC").all(board).map((p) => ({ ...p, src: "vs" }));
  const notices = () => db.prepare("SELECT id, title, body, pinned, created_at AS at FROM notices WHERE audience = 'all' ORDER BY pinned DESC, created_at DESC, id DESC").all().map((n) => ({ ...n, pinned: !!n.pinned }));
  const defectPhotos = () => [
    ...db.prepare("SELECT id, date, note, created_at FROM vs_defect_photos").all().map((p) => ({ id: p.id, src: "vs", date: p.date, note: p.note, at: p.created_at })),
    // 이미 올려 둔 '불량실 사진 모음'의 불량 사례 사진 (정상 사진은 데이터만 남기고 보이지 않음)
    ...db.prepare("SELECT p.id, p.created_at, c.title, c.body FROM thread_criteria_photos p JOIN thread_criteria c ON c.id = p.criteria_id WHERE p.kind = 'bad'").all()
      .map((p) => ({ id: p.id, src: "crit", date: String(p.created_at).slice(0, 10), note: [p.title, p.body].filter(Boolean).join(" — "), at: p.created_at }))
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.at < b.at ? 1 : -1));
  const albums = () => {
    const photos = new Map();
    const by = new Map(); // 올린 사람 = 묶음을 만든 사람 + 사진을 더 올린 사람 (이름만)
    const addBy = (aid, name) => { if (!name) return; if (!by.has(aid)) by.set(aid, []); if (!by.get(aid).includes(name)) by.get(aid).push(name); };
    for (const p of db.prepare("SELECT p.id, p.album_id, u.name FROM vs_album_photos p LEFT JOIN users u ON u.id = p.created_by ORDER BY p.id").all()) { if (!photos.has(p.album_id)) photos.set(p.album_id, []); photos.get(p.album_id).push(p.id); addBy(p.album_id, p.name); }
    return db.prepare("SELECT a.id, a.date, a.note, a.monastery_id, m.name AS mon, m.no AS mon_no, u.name AS by_name FROM vs_albums a LEFT JOIN monasteries m ON m.id = a.monastery_id LEFT JOIN users u ON u.id = a.created_by ORDER BY a.date DESC, a.id DESC").all()
      .map((a) => ({ id: a.id, date: a.date, note: a.note, monasteryId: a.mon ? a.monastery_id : null, mon: a.mon ? monLabel(a.mon_no, a.mon) : "", photos: photos.get(a.id) || [], by: [...new Set([a.by_name, ...(by.get(a.id) || [])].filter(Boolean))] }));
  };

  // 검수 봉사일(team_shifts)과 신청(team_shift_users): 예전 팀 '캘린더'와 같은 기록 (신청자는 이름만)
  const shifts = () => {
    const us = new Map();
    for (const x of db.prepare("SELECT x.shift_id, u.id, u.name FROM team_shift_users x JOIN users u ON u.id = x.user_id ORDER BY u.name").all()) { if (!us.has(x.shift_id)) us.set(x.shift_id, []); us.get(x.shift_id).push({ userId: x.id, name: x.name }); }
    const lines = new Map();
    for (const x of db.prepare("SELECT l.shift_id, l.monastery_id, l.checked, l.ok, l.bad, m.name, m.no FROM vs_shift_result_mons l LEFT JOIN monasteries m ON m.id = l.monastery_id ORDER BY l.shift_id, l.sort, l.id").all()) { if (!lines.has(x.shift_id)) lines.set(x.shift_id, []); lines.get(x.shift_id).push({ monasteryId: x.monastery_id, mon: monLabel(x.no, x.name), checked: x.checked, ok: x.ok, bad: x.bad }); }
    const res = new Map(db.prepare("SELECT shift_id, attendees, target, ok, bad, undone, data IS NOT NULL AS photo FROM vs_shift_results").all().map((r) => [r.shift_id, { attendees: r.attendees, target: r.target, ok: r.ok, bad: r.bad, undone: r.undone, photo: !!r.photo, mons: lines.get(r.shift_id) || [] }]));
    return db.prepare("SELECT id, date, start_time, end_time, need, note, vs_qty FROM team_shifts ORDER BY date, start_time, id").all()
      .map((x) => ({ id: x.id, date: x.date, startTime: x.start_time || "", endTime: x.end_time || "", need: x.need, note: x.note, qty: x.vs_qty ?? null, people: us.get(x.id) || [], result: res.get(x.id) || null }));
  };
  // 검수 현황: 완료 = 결과의 판매 가능 + 판매 불가, 앞으로 = 결과가 없는 검수 일정의 묵주 수량 + 결과의 '검수하지 못했어요'
  const inspStats = (list) => ({
    done: list.reduce((n, x) => n + (x.result ? x.result.ok + x.result.bad : 0), 0),
    left: list.reduce((n, x) => n + (x.result ? x.result.undone : x.qty || 0), 0),
    // 들어온 완제품 묵주 = 회수(입고) 기록 team_recovery 합계. 검수 일정 창의 '검수 필요 묵주'는 화면에서 이 값 − 다른 검수 일정에 잡힌 수량
    received: db.prepare("SELECT COALESCE(SUM(qty), 0) AS n FROM team_recovery").get().n
  });
  const rule = (k) => setting(`vs_rule_${k}`) ?? RULE_DEFAULT[k];
  // 봉사자에게 보이는 택배 = 들어온 택배 중 내용이 완성 묵주 (불량 제외)
  const volShip = (s) => s.dir === "in" && /완성/.test(s.contents || "") && !/불량/.test(s.contents || "");
  // 수도회별 검수 기록 (모든 수도회 한 줄씩): 완성 = 판매 가능 합계, 반송 = 판매 불가 합계
  //  검수 결과의 수도회별 줄 + 예전에 관리자가 직접 적은 검수 기록(vs_inspections 통과·미통과)을 더함
  const monRecords = () => {
    const add = new Map(), put = (id, ok, bad) => { const x = add.get(id) || { done: 0, back: 0 }; x.done += ok; x.back += bad; add.set(id, x); };
    for (const x of db.prepare("SELECT monastery_id AS id, SUM(ok) AS ok, SUM(bad) AS bad FROM vs_shift_result_mons GROUP BY monastery_id").all()) put(x.id, x.ok, x.bad);
    for (const x of db.prepare("SELECT monastery_id AS id, SUM(pass) AS ok, SUM(fail) AS bad FROM vs_inspections WHERE monastery_id IS NOT NULL GROUP BY monastery_id").all()) put(x.id, x.ok, x.bad);
    return monRows().map((m) => ({ id: m.id, no: m.no ?? null, name: m.name, done: add.get(m.id)?.done || 0, back: add.get(m.id)?.back || 0 }));
  };
  // 수도회별 검수 기록 상세 (관리자 목록만): 담당자(직원 계정) · 대표 수녀님·연락처·주소 · 택배 이력 · 검수 이력 · 소통 현황
  const staffUsers = () => db.prepare("SELECT id, name FROM users WHERE volunteer = 0 ORDER BY name, id").all();
  const monDetail = (id) => {
    const m = db.prepare("SELECT id, no, name, contact_name, phone, address, vs_manager_id FROM monasteries WHERE id = ?").get(id);
    if (!m) throw missing("수도회");
    const insp = [
      ...db.prepare("SELECT l.checked, l.ok, l.bad, s.date, s.start_time FROM vs_shift_result_mons l JOIN team_shifts s ON s.id = l.shift_id WHERE l.monastery_id = ?").all(id).map((x) => ({ src: "result", date: x.date, time: x.start_time || "", checked: x.checked, ok: x.ok, bad: x.bad })),
      ...db.prepare("SELECT date, recv, pass, fail, note FROM vs_inspections WHERE monastery_id = ?").all(id).map((x) => ({ src: "old", date: x.date, checked: x.recv, ok: x.pass, bad: x.fail, note: x.note }))
    ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return {
      id: m.id, no: m.no ?? null, name: m.name, managerId: m.vs_manager_id ?? null, staff: staffUsers(),
      rep: m.contact_name || "", phone: m.phone || "", address: m.address || "",
      ships: shipRows().filter((s) => s.monasteryId === id), inspections: insp,
      notes: db.prepare("SELECT id, date, body FROM vs_mon_notes WHERE monastery_id = ? ORDER BY date DESC, id DESC").all(id)
    };
  };
  // 개별 실봉사 현황표 (순서 sort → id)
  //  일반 봉사자에게는 이름 명단만 ({ id, person }), 관리자 목록에는 작업 정보·수거/전달 이력·합계까지
  //  2026-12-15: 일반 봉사자 명단도 봉사자 | 자른실 | 남은실. 숫자는 '명단에 숫자 보이기'(shown)가 켜진 줄만 (자른실 = 반납 완료 합계, 남은실 = 실타래 작업중)
  //  내 줄(user_id = 나)은 mine + 내 기록 전체(읽기 전용 창). 남의 줄은 이름과 (켜졌으면) 두 숫자만
  const threadStatus = (admin = true, uid = null) => {
    const rows = db.prepare("SELECT s.id, s.user_id AS userId, s.person, s.cut, s.remain, s.working, s.note, s.state, s.cut_work AS cutWork, s.yarn_work AS yarnWork, s.shown, u.login FROM vs_thread_status s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.sort, s.id").all();
    const logs = db.prepare("SELECT id, status_id, kind, date, qty FROM vs_thread_log ORDER BY date, id").all();
    // 진행상태(state)는 2026-12-15 에 화면에서 뺌: DB 칸·값은 그대로 두고 응답에 넣지 않음 (PUT 이 state 를 안 보내면 그대로 남음)
    const full = ({ state, ...r }) => {
      const of = (k) => logs.filter((l) => l.status_id === r.id && l.kind === k).map((l) => ({ date: l.date, qty: l.qty }));
      const cutLogs = of("cut"), yarnLogs = of("yarn");
      return { ...r, shown: !!r.shown, cutLogs, yarnLogs, cutDone: cutLogs.reduce((n, l) => n + l.qty, 0), yarnDone: yarnLogs.reduce((n, l) => n + l.qty, 0) };
    };
    if (admin) return rows.map(full);
    return rows.map((r) => {
      if (uid != null && r.userId === uid) { const f = full(r); return { id: r.id, person: r.person, mine: true, shown: f.shown, cutDone: f.cutDone, yarnWork: f.yarnWork, cutWork: f.cutWork, cutLogs: f.cutLogs, yarnLogs: f.yarnLogs, yarnDone: f.yarnDone, note: f.note, name: f.person }; }
      if (!r.shown) return { id: r.id, person: r.person };
      return { id: r.id, person: r.person, shown: true, cutDone: logs.filter((l) => l.status_id === r.id && l.kind === "cut").reduce((n, l) => n + l.qty, 0), yarnWork: r.yarnWork };
    });
  };
  const SECTIONS = {
    // 택배 입출고는 관리자 목록만 (일반 팀 봉사자에게는 ship: null — 화면도 택배 탭·홈 택배 현황을 숨김)
    home: (u, admin) => {
      const ship = admin ? shipRows() : null;
      const sh = shifts();
      return { events: events(), shifts: sh, stats: inspStats(sh), ship: ship && { in: ship.filter((s) => s.dir === "in").length, out: ship.filter((s) => s.dir === "out").length, recent: ship.slice(0, 6), all: ship }, monasteries: monPick() };
    },
    edu: () => {
      const { by, covers } = monVisits();
      return { events: events(), albums: albums(), monasteries: monRows().map((m) => ({ ...monOut(m), visits: by.get(m.id) || [], cover: covers.has(m.id) })) };
    },
    thread: (u, admin) => ({
      rule: rule("thread"),
      supply: db.prepare("SELECT id, date, person, skeins, note FROM vs_thread_supply ORDER BY date DESC, id DESC").all(),
      status: threadStatus(admin, u.id),
      notice: setting("vs_thread_notice") || "",
      ...(admin ? { teamUsers: teamUsers().map((u) => ({ id: u.id, name: u.name, login: u.login })) } : {}),
      defects: defectPhotos(), posts: postRows("thread")
    }),
    inspect: (u, admin) => ({
      rule: rule("inspect"), ...(() => { const sh = shifts(); return { shifts: sh, stats: inspStats(sh) }; })(),
      rulePhotos: db.prepare("SELECT id, item FROM vs_rule_photos WHERE kind = 'inspect' ORDER BY id").all(),
      monasteries: monPick(),
      monRecords: monRecords(),
      // 택배 입출고: 관리자 목록은 모든 택배, 일반 봉사자는 수도회에서 들어온 완성 묵주 택배만 (비고는 보내지 않음)
      ship: admin ? { all: shipRows() } : { all: shipRows().filter(volShip).map(({ note, ...s }) => s), limited: true },
      handovers: db.prepare("SELECT id, date, person, kind, item, qty, note FROM vs_handovers ORDER BY date DESC, id DESC").all()
    }),
    // 감사카드: 퍼즐 조각 = 팀 봉사자 계정 하나 (번호는 계정을 만든 순서, 이름만 보냄)
    comm: (u, admin) => ({ notices: notices(), opinions: boardRows(u, admin), mon: postRows("mon"), thanks: teamUsers().sort((a, b) => a.id - b.id).map((x, i) => ({ no: i + 1, id: x.id, name: x.name })) })
  };

  /* ---------- 쓰기 (관리자) ---------- */
  const now = "datetime('now')";
  const TABLES = {
    events: { table: "vs_events", input: (b) => ({ date: dateOf(b.date, bad), ...(b.kind === "etc" ? { kind: "edu", kind_name: str(b.kindName, 20) || bad2("구분 이름을 적어 주세요.") } : { kind: VS_KINDS.includes(b.kind) ? b.kind : bad2("구분을 골라 주세요."), kind_name: "" }), title: str(b.title, 120) || bad2("제목을 적어 주세요."), detail: str(b.detail, 3000) }) },
    supply: { table: "vs_thread_supply", input: (b) => ({ date: dateOf(b.date, bad), person: str(b.person, 60) || bad2("봉사자를 적어 주세요."), skeins: int(b.skeins, "타래 수", bad), note: str(b.note) }) },
    cut: { table: "vs_thread_cut", input: (b) => ({ date: dateOf(b.date, bad), person: str(b.person, 60) || bad2("봉사자를 적어 주세요."), qty: int(b.qty, "자른 실 수량", bad), state: b.state ? (VS_STATES.includes(b.state) ? b.state : bad2("실 상태를 골라 주세요.")) : "", note: str(b.note) }) },
    inspections: { table: "vs_inspections", input: (b) => {
      const mid = b.monasteryId == null || b.monasteryId === "" ? null : Number(b.monasteryId);
      if (mid != null && !db.prepare("SELECT 1 FROM monasteries WHERE id = ?").get(mid)) throw bad("수도회를 다시 골라 주세요.");
      const v = { date: dateOf(b.date, bad), monastery_id: mid, recv: int(b.recv, "받은 수량", bad), pass: int(b.pass, "통과", bad), fail: int(b.fail, "미통과", bad), note: str(b.note) };
      if (v.pass + v.fail > v.recv) throw bad("통과와 미통과를 더한 수가 받은 수량보다 많아요.");
      return v;
    } },
    handovers: { table: "vs_handovers", input: (b) => ({ date: dateOf(b.date, bad), person: str(b.person, 60) || bad2("주고받은 사람을 적어 주세요."), kind: b.kind === "return" ? "return" : "give", item: str(b.item, 80) || bad2("물품을 적어 주세요."), qty: int(b.qty, "수량", bad), note: str(b.note) }) }
  };
  function bad2(m) { throw bad(m); }
  const insertRow = (t, v, user) => {
    const keys = Object.keys(v);
    return Number(db.prepare(`INSERT INTO ${t} (${keys.join(", ")}, created_by) VALUES (${keys.map(() => "?").join(", ")}, ?)`).run(...keys.map((k) => v[k]), user.id).lastInsertRowid);
  };
  const updateRow = (t, id, v) => {
    const keys = Object.keys(v);
    const r = db.prepare(`UPDATE ${t} SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ${now} WHERE id = ?`).run(...keys.map((k) => v[k]), id);
    if (!r.changes) throw missing("기록");
  };

  // 택배: 기존 shipments 표에 같이 적음 (들어온 택배 = in·arrived, 나간 택배 = out·sent)
  const shipInput = (b) => {
    const dir = b.dir === "in" ? "in" : b.dir === "out" ? "out" : bad2("구분을 골라 주세요.");
    const mid = b.monasteryId == null || b.monasteryId === "" ? null : Number(b.monasteryId);
    if (mid != null && !db.prepare("SELECT 1 FROM monasteries WHERE id = ?").get(mid)) throw bad("수도회를 다시 골라 주세요.");
    const party = str(b.party, 80);
    if (mid == null && !party) throw bad("수도회를 고르거나 보낸 곳을 적어 주세요.");
    return { dir, date: dateOf(b.date, bad), mid, party: mid == null ? party : "", contents: str(b.contents, 200), qty: int(b.qty, "수량", bad, true), note: str(b.note) };
  };

  // 수도회: 기본 정보는 1번(교육봉사)에서만 고침
  const monInput = (b) => ({
    name: str(b.name, 80) || bad2("수도회명을 적어 주세요."), vs_state: b.state === "wait" ? "wait" : "run",
    edu_date: optDate(b.eduDate, bad, "교육일"), address: str(b.address, 300), inspect_date: optDate(b.inspectDate, bad, "검수 날짜"),
    volunteers: str(b.volunteers, 200), rosary_qty: int(b.qty, "묵주 수량", bad, true), product: str(b.product, 200), return_qty: int(b.returnQty, "반송 물량", bad, true)
  });

  const albumMon = (b) => {
    const mid = b.monasteryId == null || b.monasteryId === "" ? null : Number(b.monasteryId);
    if (mid != null && !db.prepare("SELECT 1 FROM monasteries WHERE id = ?").get(mid)) throw bad("수도회를 다시 골라 주세요.");
    return mid;
  };
  const LINK_LABEL = { vol_schedules: "교육 일정", shipments: "택배", vs_inspections: "검수 기록", vs_albums: "사진 묶음", monastery_covers: "대표 사진", monastery_assignees: "담당자", contact_logs: "연락 기록", thread_handouts: "실 나눔", fin_moves: "회계 기록", monastery_status_log: "상태 기록", vol_requests: "봉사 요청", stock_moves: "재고 이동", inspections: "검수", team_shifts: "검수 일정", vs_shift_result_mons: "검수 결과", vs_mon_notes: "소통 현황" };
  const monLinks = (id) => {
    const out = [];
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()) {
      for (const fk of db.prepare(`PRAGMA foreign_key_list("${name}")`).all()) {
        if (fk.table !== "monasteries") continue;
        const n = db.prepare(`SELECT COUNT(*) AS n FROM "${name}" WHERE "${fk.from}" = ?`).get(id).n;
        if (n) out.push({ table: name, label: LINK_LABEL[name] || name, n });
      }
    }
    return out;
  };
  async function route(req, res, user, path, method, url) {
    if (!canUse(user)) return send(res, 403, { error: "볼 수 없는 계정이에요." });
    const admin = isAdmin(user);
    const need = () => { if (!admin) throw forbid("이 기록은 관리자만 입력할 수 있어요."); };
    // 교육 사진 올리기(묶음 만들기·사진 더 올리기)는 팀 봉사자 누구나 + 관리자 목록. 지우기·묶음 고치기는 관리자 목록만. 직원 관리자 미리보기는 보기만
    const uploader = admin || (user.volunteer && user.vol_kind === "team");
    const needUpload = () => { if (!uploader) throw forbid("사진은 팀 봉사자만 올릴 수 있어요."); };
    let m;
    if (method === "GET" && (m = path.match(/^\/api\/vs\/(home|edu|thread|inspect|comm)$/))) return send(res, 200, { admin, uploader, inspector: isInspector(user), me: { id: user.id, name: user.name, role: roleOf(user.id) }, ...SECTIONS[m[1]](user, admin) });


    // 게시판 글쓰기: 누구나 (의견 게시판 = 기존 board_posts, 실봉사자·수도회 소통 = vs_posts). 지우기는 관리자만
    if ((m = path.match(/^\/api\/vs\/posts\/(opinion|thread|mon)$/)) && method === "POST") {
      const b = await readBig(req), body = str(b.body, 2000);
      if (!body) throw bad("내용을 적어 주세요.");
      if (m[1] === "opinion") {
        const [first, ...rest] = body.split("\n");
        db.prepare("INSERT INTO board_posts (category, title, body, created_by) VALUES ('free', ?, ?, ?)").run(first.slice(0, 80), [first.length > 80 ? first.slice(80) : "", ...rest].join("\n").trim(), user.id);
      } else db.prepare("INSERT INTO vs_posts (board, name, body, created_by) VALUES (?, ?, ?, ?)").run(m[1], user.name, body, user.id);
      return send(res, 201, { ok: true });
    }
    if ((m = path.match(/^\/api\/vs\/posts\/(opinion|thread|mon)\/(\d+)$/)) && method === "DELETE") {
      need();
      const r = m[1] === "opinion" ? db.prepare("DELETE FROM board_posts WHERE id = ?").run(Number(m[2])) : db.prepare("DELETE FROM vs_posts WHERE id = ? AND board = ?").run(Number(m[2]), m[1]);
      if (!r.changes) throw missing("글");
      return send(res, 204);
    }

    // 사진 보기 (로그인한 계정 누구나)
    if ((m = path.match(/^\/api\/vs\/photo\/(album|defect|crit|rule|result|visit|cover)\/(\d+)$/)) && method === "GET") {
      const t = { album: "vs_album_photos", defect: "vs_defect_photos", crit: "thread_criteria_photos", rule: "vs_rule_photos", result: "vs_shift_results", visit: "visit_photos", cover: "monastery_covers" }[m[1]];
      const ph = db.prepare(`SELECT mime, data FROM ${t} WHERE ${m[1] === "result" ? "shift_id" : m[1] === "cover" ? "monastery_id" : "id"} = ?${m[1] === "crit" ? " AND kind = 'bad'" : m[1] === "result" ? " AND data IS NOT NULL" : ""}`).get(Number(m[2]));
      if (!ph) throw missing("사진");
      return sendPhoto(res, ph);
    }

    // 검수 봉사 신청 ↔ 취소 (봉사자 누구나, 필요 인원이 차면 더 못 함)
    if ((m = path.match(/^\/api\/vs\/shifts\/(\d+)\/apply$/)) && method === "POST") {
      if (!user.volunteer) throw forbid("봉사 신청은 봉사자가 해요.");
      const sh = db.prepare("SELECT id, need FROM team_shifts WHERE id = ?").get(Number(m[1]));
      if (!sh) throw missing("검수 봉사일");
      const had = db.prepare("SELECT 1 FROM team_shift_users WHERE shift_id = ? AND user_id = ?").get(sh.id, user.id);
      if (had) db.prepare("DELETE FROM team_shift_users WHERE shift_id = ? AND user_id = ?").run(sh.id, user.id);
      else {
        if (db.prepare("SELECT COUNT(*) AS n FROM team_shift_users WHERE shift_id = ?").get(sh.id).n >= sh.need) throw bad("필요 인원이 다 찼어요.");
        db.prepare("INSERT INTO team_shift_users (shift_id, user_id) VALUES (?, ?)").run(sh.id, user.id);
      }
      return send(res, 200, { on: !had, shifts: shifts() });
    }

    // 검수 결과 입력: 검수 결과 입력 목록(vs_inspectors)만. 판매 가능 + 판매 불가 + 검수 못 함 = 오늘 목표
    if ((m = path.match(/^\/api\/vs\/shifts\/(\d+)\/result$/)) && method === "PUT") {
      if (!isInspector(user)) throw forbid("검수 결과는 정해진 봉사자만 입력할 수 있어요.");
      const sh = db.prepare("SELECT id FROM team_shifts WHERE id = ?").get(Number(m[1]));
      if (!sh) throw missing("검수 일정");
      const b = await readBig(req);
      // 2026-12-15 화면은 수도회별 줄(lines)을 보냄: 합계를 target·ok·bad·undone 으로 같이 적음. 줄이 없는 예전 방식도 그대로 받음
      let lines = null, v;
      if (Array.isArray(b.lines)) {
        lines = b.lines.slice(0, 100).map((l) => {
          const mid = Number(l?.monasteryId);
          if (!Number.isInteger(mid) || !db.prepare("SELECT 1 FROM monasteries WHERE id = ?").get(mid)) throw bad("수도회를 골라 주세요.");
          const x = { mid, checked: int(l.checked, "확인한 수량", bad), ok: int(l.ok ?? 0, "판매 가능", bad), bad: int(l.bad ?? 0, "판매 불가", bad) };
          if (x.ok + x.bad > x.checked) throw bad("수량을 초과했어요. 판매 가능과 판매 불가를 더한 수가 확인한 수보다 많아요.");
          return x;
        });
        if (!lines.length) throw bad("수도회를 하나 이상 적어 주세요.");
        if (new Set(lines.map((x) => x.mid)).size !== lines.length) throw bad("같은 수도회가 두 줄에 있어요. 한 줄로 합쳐 주세요.");
        const t = lines.reduce((a, x) => ({ c: a.c + x.checked, o: a.o + x.ok, b: a.b + x.bad }), { c: 0, o: 0, b: 0 });
        v = { attendees: str(b.attendees, 500), target: t.c, ok: t.o, bad: t.b, undone: t.c - t.o - t.b };
      } else {
        v = { attendees: str(b.attendees, 500), target: int(b.target, "오늘 목표", bad), ok: int(b.ok, "판매 가능", bad), bad: int(b.bad, "판매 불가", bad), undone: int(b.undone, "검수 못 한 수량", bad) };
        if (v.ok + v.bad + v.undone !== v.target) throw bad("검수하기로 한 수량과 완료된 수량이 맞지 않아요.");
      }
      const ph = b.photo ? photoOf({ data: b.photo }) : null;
      db.exec("BEGIN");
      try {
      db.prepare(`INSERT INTO vs_shift_results (shift_id, attendees, target, ok, bad, undone, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(shift_id) DO UPDATE SET attendees = excluded.attendees, target = excluded.target, ok = excluded.ok, bad = excluded.bad, undone = excluded.undone, updated_by = excluded.updated_by, updated_at = datetime('now')`)
        .run(sh.id, v.attendees, v.target, v.ok, v.bad, v.undone, user.id);
      if (ph) db.prepare("UPDATE vs_shift_results SET mime = ?, data = ? WHERE shift_id = ?").run(ph.mime, ph.buf, sh.id);
      if (b.removePhoto && !ph) db.prepare("UPDATE vs_shift_results SET mime = NULL, data = NULL WHERE shift_id = ?").run(sh.id);
      if (lines) {
        db.prepare("DELETE FROM vs_shift_result_mons WHERE shift_id = ?").run(sh.id);
        const ins = db.prepare("INSERT INTO vs_shift_result_mons (shift_id, monastery_id, checked, ok, bad, sort) VALUES (?, ?, ?, ?, ?, ?)");
        lines.forEach((x, i) => ins.run(sh.id, x.mid, x.checked, x.ok, x.bad, i + 1));
      }
      db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return send(res, 200, { ok: true });
    }

    // 개별 실봉사 현황표: 관리자 목록만 줄 추가·고치기·지우기·순서 (2026-12-14 부터 봉사자 본인 고치기 없음, 봉사자는 이름 명단만 봄)
    if ((m = path.match(/^\/api\/vs\/thread-status(?:\/(\d+))?(\/move)?$/)) && method !== "GET") {
      need();
      const id = m[1] ? Number(m[1]) : null, b = method === "DELETE" ? {} : await readBig(req);
      const row = id ? db.prepare("SELECT * FROM vs_thread_status WHERE id = ?").get(id) : null;
      if (id && !row) throw missing("실봉사자 줄");
      // 예전 글 칸(cut·remain·working)은 보낸 것만 바꿈 (화면은 안 보냄, admin.mjs vs-thread-status 는 보냄)
      const legacy = (k, n) => (k in b ? str(b[k], n) : row ? row[k] : "");
      const cnt = (v, label) => (v == null || v === "" ? null : int(v, label, bad));
      const logsOf = (list, label) => (Array.isArray(list) ? list : []).filter((l) => l && (l.date || (l.qty != null && l.qty !== ""))).slice(0, 200).map((l) => ({ date: dateOf(l.date, bad), qty: int(l.qty, label, bad) }));
      const vals = () => ({
        cut: legacy("cut", 100), remain: legacy("remain", 100), working: legacy("working", 100), note: "note" in b ? str(b.note, 300) : row?.note || "",
        state: "state" in b ? (["work", "collect", "idle", ""].includes(b.state ?? "") ? b.state ?? "" : bad2("진행상태를 다시 골라 주세요.")) : row?.state || "",
        cut_work: "cutWork" in b ? cnt(b.cutWork, "자른실 작업중") : row?.cut_work ?? null,
        yarn_work: "yarnWork" in b ? cnt(b.yarnWork, "실타래 작업중") : row?.yarn_work ?? null,
        shown: "shown" in b ? (b.shown === true || b.shown === 1 || b.shown === "1" ? 1 : 0) : row?.shown ?? 0,
        cutLogs: "cutLogs" in b ? logsOf(b.cutLogs, "수거 개수") : null, yarnLogs: "yarnLogs" in b ? logsOf(b.yarnLogs, "전달 타래") : null
      });
      const who = () => {
        const uid = b.userId == null || b.userId === "" ? null : Number(b.userId);
        const u = uid != null ? teamUsers().find((x) => x.id === uid) : null;
        if (uid != null && !u) throw bad("계정을 다시 골라 주세요.");
        const person = str(b.person, 60) || u?.name || bad2("이름(세례명)을 적어 주세요.");
        if (uid != null && db.prepare("SELECT 1 FROM vs_thread_status WHERE user_id = ? AND id IS NOT ?").get(uid, id)) throw bad("이 계정은 이미 다른 줄에 이어져 있어요.");
        return { user_id: uid, person };
      };
      const putLogs = (sid, v) => {
        const ins = db.prepare("INSERT INTO vs_thread_log (status_id, kind, date, qty) VALUES (?, ?, ?, ?)");
        for (const [k, list] of [["cut", v.cutLogs], ["yarn", v.yarnLogs]]) if (list) { db.prepare("DELETE FROM vs_thread_log WHERE status_id = ? AND kind = ?").run(sid, k); for (const l of list) ins.run(sid, k, l.date, l.qty); }
      };
      if (m[2]) { // 순서 바꾸기: { dir: -1 | 1 }
        if (method !== "POST" || !row) throw missing("기록");
        const list = db.prepare("SELECT id FROM vs_thread_status ORDER BY sort, id").all().map((x) => x.id), i = list.indexOf(id), j = i + (Number(b.dir) < 0 ? -1 : 1);
        if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; const up = db.prepare("UPDATE vs_thread_status SET sort = ? WHERE id = ?"); list.forEach((x, k) => up.run(k + 1, x)); }
        return send(res, 200, { status: threadStatus() });
      }
      if (method === "POST" && !id) {
        const w = who(), v = vals(), sort = db.prepare("SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM vs_thread_status").get().n;
        let nid;
        db.exec("BEGIN");
        try {
          nid = Number(db.prepare("INSERT INTO vs_thread_status (user_id, person, cut, remain, working, note, state, cut_work, yarn_work, shown, sort, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(w.user_id, w.person, v.cut, v.remain, v.working, v.note, v.state, v.cut_work, v.yarn_work, v.shown, sort, user.id).lastInsertRowid);
          putLogs(nid, v); db.exec("COMMIT");
        } catch (e) { db.exec("ROLLBACK"); throw e; }
        return send(res, 201, { id: nid });
      }
      if (method === "PUT" && id) {
        const v = vals(), w = who();
        db.exec("BEGIN");
        try {
          db.prepare("UPDATE vs_thread_status SET user_id = ?, person = ?, cut = ?, remain = ?, working = ?, note = ?, state = ?, cut_work = ?, yarn_work = ?, shown = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?").run(w.user_id, w.person, v.cut, v.remain, v.working, v.note, v.state, v.cut_work, v.yarn_work, v.shown, user.id, id);
          putLogs(id, v); db.exec("COMMIT");
        } catch (e) { db.exec("ROLLBACK"); throw e; }
        return send(res, 200, { ok: true });
      }
      if (method === "DELETE" && id) { db.prepare("DELETE FROM vs_thread_log WHERE status_id = ?").run(id); db.prepare("DELETE FROM vs_thread_status WHERE id = ?").run(id); return send(res, 204); }
    }

    // 개별 실봉사 명단 위 안내문 (관리자 목록이 적음, 비우면 안 보임)
    if (path === "/api/vs/thread-notice" && method === "PUT") {
      need();
      const text = str((await readBig(req)).text, 1000);
      setSetting("vs_thread_notice", text);
      return send(res, 200, { notice: text });
    }
    // 수도회별 검수 기록 상세 (관리자 목록만)
    if ((m = path.match(/^\/api\/vs\/mon-record\/(\d+)$/)) && method === "GET") { need(); return send(res, 200, monDetail(Number(m[1]))); }
    if ((m = path.match(/^\/api\/vs\/mon-record\/(\d+)\/manager$/)) && method === "PUT") {
      need();
      const id = Number(m[1]), b = await readBig(req);
      const uid = b.userId == null || b.userId === "" ? null : Number(b.userId);
      if (uid != null && !staffUsers().some((x) => x.id === uid)) throw bad("담당자를 다시 골라 주세요.");
      if (!db.prepare("UPDATE monasteries SET vs_manager_id = ? WHERE id = ?").run(uid, id).changes) throw missing("수도회");
      return send(res, 200, { managerId: uid });
    }
    if ((m = path.match(/^\/api\/vs\/mon-record\/(\d+)\/notes$/)) && method === "POST") {
      need();
      const id = Number(m[1]), b = await readBig(req);
      if (!db.prepare("SELECT 1 FROM monasteries WHERE id = ?").get(id)) throw missing("수도회");
      const body = str(b.body, 1000);
      if (!body) throw bad("내용을 적어 주세요.");
      const r = db.prepare("INSERT INTO vs_mon_notes (monastery_id, date, body, created_by) VALUES (?, ?, ?, ?)").run(id, dateOf(b.date, bad), body, user.id);
      return send(res, 201, { id: Number(r.lastInsertRowid) });
    }
    if ((m = path.match(/^\/api\/vs\/mon-notes\/(\d+)$/)) && method === "DELETE") {
      need();
      if (!db.prepare("DELETE FROM vs_mon_notes WHERE id = ?").run(Number(m[1])).changes) throw missing("메모");
      return send(res, 204);
    }

    // ---- 여기부터 관리자만 ----
    if (path === "/api/vs/rule-photos" && method === "POST") {
      need();
      const b = await readBig(req), item = int(b.item, "기준 번호", bad), { buf, mime } = photoOf(b);
      if (db.prepare("SELECT COUNT(*) AS n FROM vs_rule_photos WHERE kind = 'inspect' AND item = ?").get(item).n >= 6) throw bad("한 기준에 사진은 6장까지예요.");
      return send(res, 201, { id: Number(db.prepare("INSERT INTO vs_rule_photos (kind, item, mime, data, created_by) VALUES ('inspect', ?, ?, ?, ?)").run(item, mime, buf, user.id).lastInsertRowid) });
    }
    if ((m = path.match(/^\/api\/vs\/rule-photos\/(\d+)$/)) && method === "DELETE") {
      need();
      if (!db.prepare("DELETE FROM vs_rule_photos WHERE id = ?").run(Number(m[1])).changes) throw missing("사진");
      return send(res, 204);
    }
    if ((m = path.match(/^\/api\/vs\/shifts(?:\/(\d+))?$/)) && method !== "GET") {
      need();
      const id = m[1] ? Number(m[1]) : null;
      if (method === "DELETE" && id) { if (!db.prepare("DELETE FROM team_shifts WHERE id = ?").run(id).changes) throw missing("검수 봉사일"); return send(res, 204); }
      const b = await readBig(req), tm = (v, l) => { const t = str(v, 5); if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw bad(`${l}을 확인해 주세요.`); return t; };
      const v = [dateOf(b.date, bad), tm(b.startTime, "시작 시간"), int(b.need, "필요 인원", bad), str(b.note, 300), tm(b.endTime, "끝 시간"), int(b.qty, "묵주 수량", bad, true)];
      if (!v[2] || v[2] > 200) throw bad("필요 인원은 1~200명으로 적어 주세요.");
      if (v[4] && (!v[1] || v[4] <= v[1])) throw bad("끝 시간은 시작 시간보다 늦어야 해요.");
      if (method === "POST" && !id) return send(res, 201, { id: Number(db.prepare("INSERT INTO team_shifts (date, start_time, need, note, end_time, vs_qty, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)").run(...v, user.id).lastInsertRowid) });
      if (method === "PUT" && id) { if (!db.prepare("UPDATE team_shifts SET date = ?, start_time = ?, need = ?, note = ?, end_time = ?, vs_qty = ? WHERE id = ?").run(...v, id).changes) throw missing("검수 봉사일"); return send(res, 200, { ok: true }); }
    }
    if ((m = path.match(/^\/api\/vs\/rules\/(thread|inspect)$/)) && method === "PUT") {
      need();
      const text = str((await readBig(req)).text, 3000);
      if (!text) throw bad("안내 내용을 적어 주세요.");
      setSetting(`vs_rule_${m[1]}`, text);
      return send(res, 200, { rule: text });
    }
    if ((m = path.match(/^\/api\/vs\/(events|supply|cut|inspections|handovers)(?:\/(\d+))?$/)) && method !== "GET") {
      need();
      const T = TABLES[m[1]], id = m[2] ? Number(m[2]) : null;
      if (method === "POST" && !id) return send(res, 201, { id: insertRow(T.table, T.input(await readBig(req)), user) });
      if (method === "PUT" && id) { updateRow(T.table, id, T.input(await readBig(req))); return send(res, 200, { ok: true }); }
      if (method === "DELETE" && id) { if (!db.prepare(`DELETE FROM ${T.table} WHERE id = ?`).run(id).changes) throw missing("기록"); return send(res, 204); }
    }
    if ((m = path.match(/^\/api\/vs\/ship(?:\/(\d+))?$/)) && method !== "GET") {
      need();
      const id = m[1] ? Number(m[1]) : null;
      if (method === "DELETE" && id) { if (!db.prepare("DELETE FROM shipments WHERE id = ?").run(id).changes) throw missing("택배"); return send(res, 204); }
      const v = shipInput(await readBig(req));
      const cols = [v.dir, v.mid != null ? "monastery" : "etc", v.mid, v.party, v.contents, v.qty, v.dir === "in" ? "arrived" : "sent", v.dir === "out" ? v.date : null, v.dir === "in" ? v.date : null, v.note];
      if (method === "POST" && !id) {
        const r = db.prepare("INSERT INTO shipments (direction, party_type, monastery_id, party_name, contents, qty, status, sent_date, arrived_date, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...cols, user.id);
        return send(res, 201, { id: Number(r.lastInsertRowid) });
      }
      if (method === "PUT" && id) {
        if (!db.prepare("UPDATE shipments SET direction = ?, party_type = ?, monastery_id = ?, party_name = ?, contents = ?, qty = ?, status = ?, sent_date = ?, arrived_date = ?, note = ?, updated_at = datetime('now') WHERE id = ?").run(...cols, id).changes) throw missing("택배");
        return send(res, 200, { ok: true });
      }
    }
    if ((m = path.match(/^\/api\/vs\/monasteries(?:\/(\d+))?$/)) && method !== "GET") {
      need();
      const id = m[1] ? Number(m[1]) : null;
      // 수도회 지우기: 이 수도회를 가리키는 기록이 하나라도 있으면 막고 무엇이 몇 건인지 알려 줌 (표는 외래 키로 찾음)
      if (method === "DELETE" && id) {
        if (!db.prepare("SELECT 1 FROM monasteries WHERE id = ?").get(id)) throw missing("수도회");
        const linked = monLinks(id);
        if (linked.length) return send(res, 409, { error: `연결된 기록이 있어 지울 수 없어요: ${linked.map((x) => `${x.label} ${x.n}건`).join(", ")}`, linked });
        db.prepare("DELETE FROM monasteries WHERE id = ?").run(id);
        return send(res, 204);
      }
      const v = monInput(await readBig(req));
      const dup = db.prepare("SELECT id FROM monasteries WHERE name = ?").get(v.name);
      if (dup && dup.id !== id) throw bad("같은 이름의 수도회가 이미 있어요.");
      const keys = Object.keys(v);
      if (method === "POST" && !id) {
        const r = db.prepare(`INSERT INTO monasteries (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...keys.map((k) => v[k]));
        return send(res, 201, { id: Number(r.lastInsertRowid) });
      }
      if (method === "PUT" && id) {
        if (!db.prepare(`UPDATE monasteries SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`).run(...keys.map((k) => v[k]), id).changes) throw missing("수도회");
        return send(res, 200, { ok: true });
      }
    }
    if (path === "/api/vs/notices" && method === "POST") {
      need();
      const b = await readBig(req), title = str(b.title, 120), body = str(b.body, 5000);
      if (!title) throw bad("제목을 적어 주세요.");
      const r = db.prepare("INSERT INTO notices (title, body, audience, created_by) VALUES (?, ?, 'all', ?)").run(title, body, user.id);
      return send(res, 201, { id: Number(r.lastInsertRowid) });
    }
    // 봉사자 역할 (관리자 목록): 목록 보기·하나씩 고르기
    if (path === "/api/vs/roles" && method === "GET") { need(); return send(res, 200, { users: teamUsers().map((u) => ({ id: u.id, name: u.name, role: u.role })) }); }
    if ((m = path.match(/^\/api\/vs\/roles\/(\d+)$/)) && method === "PUT") {
      need();
      const b = await readBig(req), role = String(b.role || ""), uid = Number(m[1]);
      if (!["thread", "edu", "all"].includes(role)) throw bad("역할을 골라 주세요.");
      if (!teamUsers().some((u) => u.id === uid)) throw missing("팀 봉사자");
      db.prepare("INSERT INTO vs_roles (user_id, role, updated_by) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, updated_by = excluded.updated_by, updated_at = datetime('now')").run(uid, role, user.id);
      return send(res, 200, { ok: true, role });
    }
    if ((m = path.match(/^\/api\/vs\/notices\/(\d+)$/)) && method === "PUT") {
      need();
      const b = await readBig(req), title = str(b.title, 120), body = str(b.body, 5000);
      if (!title) throw bad("제목을 적어 주세요.");
      if (!db.prepare("UPDATE notices SET title = ?, body = ? WHERE id = ? AND audience = 'all'").run(title, body, Number(m[1])).changes) throw missing("공지");
      return send(res, 200, { ok: true });
    }
    if ((m = path.match(/^\/api\/vs\/notices\/(\d+)$/)) && method === "DELETE") {
      need();
      if (!db.prepare("DELETE FROM notices WHERE id = ? AND audience = 'all'").run(Number(m[1])).changes) throw missing("공지");
      return send(res, 204);
    }
    if (path === "/api/vs/defects" && method === "POST") {
      need();
      const b = await readBig(req), { buf, mime } = photoOf(b);
      const r = db.prepare("INSERT INTO vs_defect_photos (date, note, mime, data, created_by) VALUES (?, ?, ?, ?, ?)").run(dateOf(b.date, bad), str(b.note), mime, buf, user.id);
      return send(res, 201, { id: Number(r.lastInsertRowid) });
    }
    if ((m = path.match(/^\/api\/vs\/defects\/(\d+)$/)) && method === "PUT") {
      need();
      const b = await readBig(req);
      if (!db.prepare("UPDATE vs_defect_photos SET date = ?, note = ? WHERE id = ?").run(dateOf(b.date, bad), str(b.note), Number(m[1])).changes) throw missing("사진");
      return send(res, 200, { ok: true });
    }
    if ((m = path.match(/^\/api\/vs\/defects\/(\d+)$/)) && method === "DELETE") {
      need();
      if (!db.prepare("DELETE FROM vs_defect_photos WHERE id = ?").run(Number(m[1])).changes) throw missing("사진");
      return send(res, 204);
    }
    if (path === "/api/vs/albums" && method === "POST") {
      needUpload();
      const b = await readBig(req);
      const r = db.prepare("INSERT INTO vs_albums (date, note, monastery_id, created_by) VALUES (?, ?, ?, ?)").run(dateOf(b.date, bad), str(b.note), albumMon(b), user.id);
      return send(res, 201, { id: Number(r.lastInsertRowid) });
    }
    if ((m = path.match(/^\/api\/vs\/albums\/(\d+)$/)) && method === "PUT") {
      need();
      const b = await readBig(req);
      if (!db.prepare("UPDATE vs_albums SET date = ?, note = ?, monastery_id = ? WHERE id = ?").run(dateOf(b.date, bad), str(b.note), albumMon(b), Number(m[1])).changes) throw missing("사진 묶음");
      return send(res, 200, { ok: true });
    }
    if ((m = path.match(/^\/api\/vs\/albums\/(\d+)$/)) && method === "DELETE") {
      // 관리자 목록 또는 (사진을 못 올려 남은) 자기 빈 묶음
      if (!admin && !db.prepare("SELECT 1 FROM vs_albums a WHERE a.id = ? AND a.created_by = ? AND NOT EXISTS (SELECT 1 FROM vs_album_photos p WHERE p.album_id = a.id)").get(Number(m[1]), user.id)) need();
      if (!db.prepare("DELETE FROM vs_albums WHERE id = ?").run(Number(m[1])).changes) throw missing("사진 묶음");
      return send(res, 204);
    }
    if ((m = path.match(/^\/api\/vs\/albums\/(\d+)\/photos$/)) && method === "POST") {
      needUpload();
      const aid = Number(m[1]);
      if (!db.prepare("SELECT 1 FROM vs_albums WHERE id = ?").get(aid)) throw missing("사진 묶음");
      if (db.prepare("SELECT COUNT(*) AS n FROM vs_album_photos WHERE album_id = ?").get(aid).n >= 20) throw bad("한 묶음에 사진은 20장까지 올릴 수 있어요.");
      const { buf, mime } = photoOf(await readBig(req));
      const r = db.prepare("INSERT INTO vs_album_photos (album_id, mime, data, created_by) VALUES (?, ?, ?, ?)").run(aid, mime, buf, user.id);
      return send(res, 201, { id: Number(r.lastInsertRowid) });
    }
    if ((m = path.match(/^\/api\/vs\/album-photos\/(\d+)$/)) && method === "DELETE") {
      need();
      if (!db.prepare("DELETE FROM vs_album_photos WHERE id = ?").run(Number(m[1])).changes) throw missing("사진");
      return send(res, 204);
    }
    // 새 화면 켜기·끄기 (직원 관리자만, 검사·되돌리기용)
    if (path === "/api/vs/site" && method === "PUT") {
      if (user.role !== "admin" || user.volunteer) throw forbid();
      const b = await readBig(req);
      setSetting("vs_site", b.on === false ? "0" : "1");
      return send(res, 200, { on: siteOn() });
    }
    // 관리자 목록 보기·바꾸기 (직원 관리자만). 서버 명령 admin.mjs vs-admin-add 와 같은 값
    // 검수 결과 입력 목록도 같은 방식 (admin.mjs vs-inspector-add)
    if ((m = path.match(/^\/api\/vs\/(admins|inspectors)$/)) && (method === "GET" || method === "PUT")) {
      if (user.role !== "admin" || user.volunteer) throw forbid();
      const key = m[1] === "admins" ? "vs_admins" : "vs_inspectors", read = m[1] === "admins" ? adminIds : inspectorIds;
      if (method === "PUT") {
        const b = await readBig(req);
        if (!Array.isArray(b.logins)) throw bad("아이디 목록을 확인해 주세요.");
        const ids = b.logins.map((l) => { const u = db.prepare("SELECT id FROM users WHERE login = ?").get(str(l, 40).toLowerCase()); if (!u) throw bad(`없는 아이디예요: ${l}`); return u.id; });
        setSetting(key, JSON.stringify([...new Set(ids)]));
      }
      return send(res, 200, { [m[1]]: read().map((id) => db.prepare("SELECT login, name FROM users WHERE id = ?").get(id)).filter(Boolean) });
    }
    return send(res, 404, { error: "찾을 수 없어요." });
  }

  return { route, isAdmin, adminIds, inspectorIds, siteOn, canUse, setAdmins: (ids) => setSetting("vs_admins", JSON.stringify([...new Set(ids)])), setInspectors: (ids) => setSetting("vs_inspectors", JSON.stringify([...new Set(ids)])) };
}

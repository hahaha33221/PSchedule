/* 봉사자 사이트 개편 (2026-12-12, 팀 봉사자 전용): 홈 + 1. 교육 · 2. 실 · 3. 검수(택배 포함) · 4. 소통
 * 조직위(관리자 목록)가 입력하고 봉사자는 보기 + 참석 체크 + 게시판 글쓰기만. API 는 /api/vs/* (server/vsite.mjs)
 * 주소: #/vs · #/vs/edu/cal · #/vs/edu/photos · #/vs/edu/mon · #/vs/thread/… · #/vs/inspect/… · #/vs/comm/…
 * app.js 가 window.VSite.render(ctx) 로 부름. ctx = { h, api, toast, openDialog, closeDialog, confirmDialog, logout, user, decodeImage, blobToBase64, authPhotoSrc, staffLink } */
(function () {
  "use strict";
  const TITLE = "2027 WYD 묵주만들기 봉사자";
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const KIND = { edu: "교육", thread: "실", inspect: "검수" };
  const STATE = { soft: "부드러움", mid: "중간딴딴", hard: "딴딴" };
  const SEASON = ["2026-12-01", "2027-01-31"]; // 봉사하는 날(수·일)을 보여 줄 기간
  const MONTHS = [["2026-12", "2026년 12월"], ["2027-01", "2027년 1월"]];
  const SECTIONS = [
    { key: "home", label: "홈", short: "홈", ic: "M4 11l8-6.5 8 6.5V20H4z M10 20v-5h4v5" },
    { key: "edu", label: "1. 교육", short: "교육", ic: "M4 5h16v15H4z M4 10h16 M9 3v4 M15 3v4", subs: [["cal", "교육 캘린더"], ["photos", "지난 교육 사진"], ["mon", "수도회별 교육봉사"]] },
    { key: "thread", label: "2. 실", short: "실", ic: "M5 19c3-9 11-5 14-14 M7 7c2 2 4 1 6 4 M6 14c3 0 5 2 7 5", subs: [["rule", "실 작업 기준"], ["supply", "공급된 타래실"], ["cut", "자른 실"], ["defect", "불량실 사진 모음"], ["talk", "실봉사자 소통"]] },
    { key: "inspect", label: "3. 검수(택배 포함)", short: "검수", ic: "M5 12.5l4 4 10-10", subs: [["rule", "검수 기준"], ["records", "검수 기록"], ["ship", "택배 입출고"], ["hand", "물품 전달·반납"]] },
    { key: "comm", label: "4. 소통", short: "소통", ic: "M5 18.5V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8.5z", subs: [["notice", "공지"], ["opinion", "봉사자 의견 게시판"], ["mon", "수도회 소통"]] }
  ];

  let C = null, seq = 0, cache = {};
  const h = (...a) => C.h(...a);
  const svg = (d, cls) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); if (cls) s.setAttribute("class", cls); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.append(p); return s; };

  /* ---------- 날짜 (한국 시간) ---------- */
  const kstDay = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(d);
  const todayK = () => kstDay(new Date());
  const utcToK = (s) => (s ? kstDay(new Date(String(s).replace(" ", "T") + "Z")) : "");
  const parts = (s) => s.split("-").map(Number);
  const wday = (s) => { const [y, m, d] = parts(s); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
  const md = (s) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return s || "-"; const [, m, d] = parts(s); return `${m}/${d}(${WD[wday(s)]})`; };
  const addDay = (s, n) => { const [y, m, d] = parts(s); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const serviceDays = () => { const out = []; for (let s = SEASON[0]; s <= SEASON[1]; s = addDay(s, 1)) if ([0, 3].includes(wday(s))) out.push(s); return out; };
  const num = (n) => (n == null || n === "" ? "-" : Number(n).toLocaleString("ko-KR"));

  /* ---------- 작은 부품 ---------- */
  const btn = (text, onclick, cls) => h("button", { type: "button", class: "btn " + (cls || "btn--ghost btn--sm"), text, onclick });
  const kindTag = (k) => h("span", { class: `vs-kind vs-kind--${k}`, text: KIND[k] || k });
  const empty = (t) => h("p", { class: "vs-empty", text: t });
  const head = (title, extra) => h("div", { class: "vs-head" }, [h("h2", { class: "vs-head__title", text: title }), extra || null]);
  const card = (kids, cls) => h("section", { class: "vs-card" + (cls ? " " + cls : "") }, kids);
  const act = async (fn, done) => { try { const r = await fn(); if (done) C.toast(done); return r; } catch (e) { if (e.status !== 401) C.toast(e.message); throw e; } };
  // 표: 휴대폰에서는 카드(항목명: 값)로 바뀜 (data-label)
  function table(cols, rows, opts = {}) {
    if (!rows.length) return empty(opts.empty || "아직 기록이 없어요.");
    const all = opts.actions ? [...cols, { label: "", cls: "vs-td-act", get: opts.actions }] : cols;
    return h("div", { class: "vs-table-wrap" }, h("table", { class: "vs-table" }, [
      h("thead", null, h("tr", null, all.map((c) => h("th", { class: c.cls || null, text: c.label })))),
      h("tbody", null, rows.map((r) => h("tr", { class: opts.rowCls ? opts.rowCls(r) : null }, all.map((c) => {
        const v = c.get(r);
        return h("td", { class: c.cls || null, "data-label": c.label || null }, v == null || v === "" ? "-" : v);
      })))),
      opts.foot ? h("tfoot", null, h("tr", null, all.map((c, i) => { const v = c.cls === "vs-td-act" ? null : opts.foot(c, i); return h("td", { class: [c.cls, i === 0 ? "vs-foot0" : ""].filter(Boolean).join(" ") || null, "data-label": v == null || i === 0 ? null : c.label || null }, v == null ? "" : v); }))) : null
    ]));
  }
  const rowActions = (onEdit, onDel) => h("span", { class: "vs-row-act" }, [onEdit ? btn("고치기", onEdit) : null, onDel ? btn("지우기", onDel, "btn--ghost btn--sm vs-del") : null]);
  const askDelete = (what, path, after) => C.confirmDialog(`${what} 지우기`, "지우면 되돌릴 수 없어요.", "지우기", async () => { await C.api(path, { method: "DELETE" }); C.closeDialog(); C.toast("지웠어요."); after(); });

  // 입력 창: fields [{ key, label, type: text|date|number|select|textarea|file, options, value, required }]
  function formDialog(title, fields, onSave, saveLabel = "저장") {
    const inputs = {}, err = h("p", { class: "form-error", role: "alert", hidden: true });
    const body = h("form", { class: "stack vs-form", onsubmit: async (e) => {
      e.preventDefault();
      const v = {};
      for (const f of fields) { const el = inputs[f.key]; v[f.key] = f.type === "file" ? [...el.files] : f.type === "check" ? el.checked : el.value.trim(); }
      const ok = body.querySelector("button[type=submit]");
      ok.disabled = true; err.hidden = true;
      try { await onSave(v); C.closeDialog(); } catch (ex) { err.textContent = ex.message; err.hidden = false; } finally { ok.disabled = false; }
    } }, [
      ...fields.map((f, i) => {
        let el;
        if (f.type === "select") el = h("select", { class: "input" }, f.options.map(([val, label]) => h("option", { value: val, selected: String(f.value ?? "") === String(val) ? true : null, text: label })));
        else if (f.type === "textarea") el = h("textarea", { class: "input", rows: f.rows || 4, maxlength: f.max || 3000, value: f.value ?? "" });
        else if (f.type === "file") el = h("input", { class: "input", type: "file", accept: "image/*", multiple: f.multiple ? true : null });
        else if (f.type === "check") el = h("input", { type: "checkbox", checked: f.value ? true : null });
        else el = h("input", { class: "input", type: f.type || "text", value: f.value ?? "", inputmode: f.type === "number" ? "numeric" : null, min: f.type === "number" ? "0" : null, maxlength: f.max || null });
        if (i === 0) el.setAttribute("autofocus", "");
        if (f.required) el.required = true;
        inputs[f.key] = el;
        return f.type === "check" ? h("label", { class: "vs-check" }, [el, h("span", { text: f.label })]) : h("label", { class: "field" }, [h("span", { class: "field__label", text: f.label + (f.required ? " *" : "") }), el, f.hint ? h("span", { class: "field__hint", text: f.hint }) : null]);
      }),
      err,
      h("div", { class: "actions" }, [h("button", { class: "btn btn--ghost", type: "button", text: "취소", "data-close": true }), h("button", { class: "btn btn--primary", type: "submit", text: saveLabel })])
    ]);
    C.openDialog(title, body);
  }

  // 사진: 가로 800px 정도로 줄여 JPEG (서버 450KB 안쪽)
  async function shrink800(file) {
    const bmp = await C.decodeImage(file);
    if (!bmp) throw new Error("사진을 열지 못했어요. JPG 사진으로 다시 골라 주세요.");
    let w = Math.min(800, bmp.width);
    for (let round = 0; round < 5; round++) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(bmp.height * (w / bmp.width)));
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.7, 0.6]) { const b = await new Promise((ok) => c.toBlob(ok, "image/jpeg", q)); if (b && b.size <= 440 * 1024) return C.blobToBase64(b); }
      w *= 0.8;
    }
    throw new Error("사진을 충분히 줄이지 못했어요.");
  }
  function photoImg(url, alt, cls) {
    const img = h("img", { class: cls || "vs-photo", alt, loading: "lazy" });
    C.authPhotoSrc(url).then((u) => { if (u) img.src = u; });
    return h("button", { type: "button", class: "vs-photo-btn", "aria-label": `${alt} 크게 보기`, onclick: () => C.authPhotoSrc(url).then((u) => { if (u) viewer(u, alt); }) }, img);
  }
  function viewer(src, alt) {
    const close = () => box.remove();
    const box = h("div", { class: "vs-viewer", role: "dialog", "aria-label": alt, onclick: close }, [h("img", { src, alt }), h("button", { type: "button", class: "vs-viewer__x", "aria-label": "닫기", text: "✕" })]);
    document.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
    document.body.append(box);
  }

  /* ---------- 틀 ---------- */
  function route() {
    const [, , sec = "home", sub = ""] = location.hash.replace(/^#/, "").split("/");
    const s = SECTIONS.find((x) => x.key === sec) || SECTIONS[0];
    const subKey = s.subs ? (s.subs.find((x) => x[0] === sub) || s.subs[0])[0] : "";
    return { s, sub: subKey };
  }
  function frame(r, main) {
    const top = h("header", { class: "vs-top" }, [
      h("a", { class: "vs-top__brand", href: "#/vs" }, [h("img", { src: "favicon.svg", alt: "" }), h("span", { text: TITLE })]),
      h("div", { class: "vs-top__me" }, [
        h("span", { class: "vs-top__name", text: `${C.user.name}님` + (C.admin ? " · 관리자" : "") }),
        C.staffLink ? h("a", { class: "btn btn--ghost btn--sm", href: "#/today", text: "직원 화면" }) : null,
        C.toDept ? btn("부서 화면", () => C.toDept().catch((e) => C.toast(e.message))) : null,
        btn("로그아웃", () => C.logout())
      ])
    ]);
    const nav = h("nav", { class: "vs-nav", "aria-label": "메뉴" }, SECTIONS.map((s) => h("a", { class: "vs-nav__link" + (s === r.s ? " is-active" : ""), href: `#/vs/${s.key}`, "aria-current": s === r.s ? "page" : null }, [svg(s.ic, "vs-nav__ic"), h("span", { class: "vs-nav__long", text: s.label }), h("span", { class: "vs-nav__short", text: s.short })])));
    const subs = r.s.subs ? h("div", { class: "vs-subs", role: "tablist" }, r.s.subs.map(([k, label]) => h("a", { class: "vs-sub" + (k === r.sub ? " is-active" : ""), role: "tab", "aria-selected": String(k === r.sub), href: `#/vs/${r.s.key}/${k}`, text: label }))) : null;
    return h("div", { class: "vs" }, [top, nav, h("main", { class: "vs-main", id: "main" }, [r.s.key === "home" ? null : h("h1", { class: "vs-title", text: r.s.label }), subs, main])]);
  }

  async function render(ctx) {
    C = ctx;
    document.title = TITLE;
    const r = route();
    if (!/^#\/vs(\/|$)/.test(location.hash)) return location.replace("#/vs");
    const my = ++seq;
    const main = h("div", { class: "vs-body" }, cache[r.s.key] ? null : h("p", { class: "vs-empty", text: "불러오는 중…" }));
    document.getElementById("app").replaceChildren(frame(r, main));
    window.scrollTo(0, 0);
    const load = async () => {
      const d = await C.api(`/vs/${r.s.key}`);
      if (my !== seq) return;
      cache[r.s.key] = d; C.admin = d.admin;
      const top = document.querySelector(".vs-top__name"); if (top) top.textContent = `${C.user.name}님` + (d.admin ? " · 관리자" : "");
      main.replaceChildren(...[].concat(PAGES[r.s.key](d, r.sub, load)).filter(Boolean));
    };
    try { if (cache[r.s.key]) main.replaceChildren(...[].concat(PAGES[r.s.key](cache[r.s.key], r.sub, load)).filter(Boolean)); await load(); }
    catch (e) { if (e.status !== 401) main.replaceChildren(empty(e.message || "불러오지 못했어요.")); }
  }

  /* ---------- 홈 ---------- */
  function upcoming(events, n) { const t = todayK(); return events.filter((e) => e.date >= t).slice(0, n); }
  function eventLine(e) {
    const short = (e.detail || "").split("\n")[0];
    return h("li", { class: "vs-ev" }, [h("span", { class: "vs-ev__date", text: md(e.date) }), kindTag(e.kind), h("span", { class: "vs-ev__main" }, [h("b", { text: e.title }), short ? h("span", { class: "vs-ev__detail", text: short.length > 60 ? short.slice(0, 60) + "…" : short }) : null])]);
  }
  function pageHome(d, _sub, reload) {
    const t = todayK(), days = serviceDays();
    let sel = cache.homeSel && days.includes(cache.homeSel) ? cache.homeSel : days.find((x) => x >= t) || days[days.length - 1];
    const dayBox = h("div", { class: "vs-day" });
    const drawDay = () => {
      const list = d.attend[sel] || [], mine = list.some((a) => a.userId === d.me.id), evs = d.events.filter((e) => e.date === sel);
      const go = h("button", { type: "button", class: "btn " + (mine ? "btn--ghost" : "btn--primary") + " vs-attend-btn", text: mine ? "참석 취소" : `${d.me.name} 참석`, onclick: async () => {
        go.disabled = true;
        try { const res = await act(() => C.api("/vs/attend", { method: "POST", body: { date: sel } }), null); d.attend[sel] = res.attend; drawDay(); drawDays(); C.toast(res.on ? "참석으로 적었어요." : "참석을 취소했어요."); } finally { go.disabled = false; }
      } });
      dayBox.replaceChildren(
        h("div", { class: "vs-day__head" }, [h("b", { class: "vs-day__date", text: md(sel) }), h("span", { class: "vs-day__count", text: `참석 ${list.length}명` })]),
        evs.length ? h("ul", { class: "vs-evs" }, evs.map(eventLine)) : h("p", { class: "vs-muted", text: "이날 등록된 일정이 없어요." }),
        h("div", { class: "vs-names" }, list.length ? list.map((a) => h("span", { class: "vs-name" + (a.userId === d.me.id ? " is-me" : ""), text: a.name })) : [h("span", { class: "vs-muted", text: "아직 참석한 사람이 없어요." })]),
        sel < t ? h("p", { class: "vs-muted", text: "지난 날짜예요." }) : go
      );
    };
    const daysBox = h("div", { class: "vs-days" });
    const drawDays = () => daysBox.replaceChildren(...days.map((x) => {
      const n = (d.attend[x] || []).length;
      return h("button", { type: "button", class: "vs-daybtn" + (x === sel ? " is-on" : "") + (x < t ? " is-past" : ""), "aria-pressed": String(x === sel), onclick: () => { sel = x; cache.homeSel = x; drawDays(); drawDay(); } }, [h("span", { text: md(x) }), n ? h("small", { text: `${n}명` }) : null]);
    }));
    drawDays(); drawDay();
    requestAnimationFrame(() => { const on = daysBox.querySelector(".is-on"); if (on) daysBox.scrollLeft = on.offsetLeft - 8; });
    const up = upcoming(d.events, 5);
    return [
      card([head("다가오는 교육·일정"), up.length ? h("ul", { class: "vs-evs" }, up.map(eventLine)) : empty("다가오는 일정이 없어요.")]),
      card([head("봉사하는 날 · 참석 체크"), daysBox, dayBox]),
      card([head("택배 현황", h("a", { class: "vs-more", href: "#/vs/inspect/ship", text: "택배 전체 보기 ›" })),
        h("div", { class: "vs-stats" }, [h("div", { class: "vs-stat vs-stat--in" }, [h("span", { text: "들어온 택배" }), h("b", { text: num(d.ship.in) })]), h("div", { class: "vs-stat vs-stat--out" }, [h("span", { text: "나간 택배" }), h("b", { text: num(d.ship.out) })])]),
        d.ship.recent.length ? h("ul", { class: "vs-ships" }, d.ship.recent.map(shipLine)) : empty("아직 택배 기록이 없어요.")])
    ];
  }
  const shipLine = (s) => h("li", { class: "vs-ship" }, [h("span", { class: "vs-ev__date", text: md(s.date) }), h("span", { class: `vs-dir vs-dir--${s.dir}`, text: s.dir === "in" ? "들어옴" : "나감" }), h("span", { class: "vs-ship__main", text: [s.party, s.contents].filter(Boolean).join(" · ") || "-" }), s.qty != null ? h("b", { class: "vs-ship__qty", text: num(s.qty) }) : null]);

  /* ---------- 1. 교육 ---------- */
  function pageEdu(d, sub, reload) {
    if (sub === "photos") return eduPhotos(d, reload);
    if (sub === "mon") return eduMons(d, reload);
    return eduCal(d, reload);
  }
  const eventForm = (e, reload) => formDialog(e ? "일정 고치기" : "일정 추가", [
    { key: "date", label: "날짜", type: "date", value: e?.date || todayK(), required: true },
    { key: "kind", label: "구분", type: "select", options: Object.entries(KIND), value: e?.kind || "edu" },
    { key: "title", label: "제목", value: e?.title || "", required: true, max: 120 },
    { key: "detail", label: "상세 설명", type: "textarea", value: e?.detail || "", hint: "시간, 인원, 준비물 등" }
  ], async (v) => { await C.api(e ? `/vs/events/${e.id}` : "/vs/events", { method: e ? "PUT" : "POST", body: v }); C.toast("저장했어요."); reload(); });
  function eduCal(d, reload) {
    const t = todayK();
    let month = cache.calMonth || (t.slice(0, 7) === "2027-01" ? "2027-01" : "2026-12");
    let pick = cache.calPick || "";
    const box = h("div");
    const draw = () => {
      const [y, m] = parts(month + "-01"), first = `${month}-01`, start = wday(first), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const byDay = {}; for (const e of d.events) if (e.date.startsWith(month)) (byDay[e.date] ||= []).push(e);
      const cells = [];
      for (let i = 0; i < start; i++) cells.push(h("span", { class: "vs-cal__cell is-blank" }));
      for (let i = 1; i <= last; i++) {
        const ds = `${month}-${String(i).padStart(2, "0")}`, evs = byDay[ds] || [];
        cells.push(h("button", { type: "button", class: "vs-cal__cell" + (ds === pick ? " is-on" : "") + (ds === t ? " is-today" : "") + (evs.length ? " has-ev" : ""), onclick: () => { pick = ds; cache.calPick = ds; draw(); } }, [
          h("span", { class: "vs-cal__num" + ([0].includes(wday(ds)) ? " is-sun" : wday(ds) === 6 ? " is-sat" : ""), text: String(i) }),
          ...evs.slice(0, 2).map((e) => h("span", { class: `vs-cal__ev vs-cal__ev--${e.kind}`, text: e.title })),
          evs.length > 2 ? h("span", { class: "vs-cal__more", text: `+${evs.length - 2}` }) : null
        ]));
      }
      const evs = pick ? d.events.filter((e) => e.date === pick) : [];
      box.replaceChildren(
        h("div", { class: "vs-seg" }, MONTHS.map(([k, label]) => h("button", { type: "button", class: "vs-seg__btn" + (k === month ? " is-on" : ""), "aria-pressed": String(k === month), text: label, onclick: () => { month = k; cache.calMonth = k; draw(); } }))),
        h("div", { class: "vs-cal" }, [...WD.map((w, i) => h("span", { class: "vs-cal__wd" + (i === 0 ? " is-sun" : i === 6 ? " is-sat" : ""), text: w })), ...cells]),
        pick ? h("div", { class: "vs-cal__detail" }, [h("b", { text: md(pick) }), evs.length ? h("ul", { class: "vs-evd" }, evs.map((e) => h("li", null, [
          h("div", { class: "vs-evd__head" }, [kindTag(e.kind), h("b", { text: e.title }), C.admin && e.src === "vs" ? rowActions(() => eventForm(e, reload), () => askDelete("일정", `/vs/events/${e.id}`, reload)) : null]),
          e.detail ? h("p", { class: "vs-pre", text: e.detail }) : null
        ]))) : h("p", { class: "vs-muted", text: "이날 일정이 없어요." })]) : h("p", { class: "vs-muted", text: "날짜를 누르면 상세 일정이 보여요." })
      );
    };
    draw();
    return card([head("교육 캘린더", C.admin ? btn("+ 일정 추가", () => eventForm(null, reload), "btn btn--primary btn--sm") : null), box]);
  }
  function eduPhotos(d, reload) {
    const add = () => formDialog("지난 교육 사진 올리기", [
      { key: "date", label: "날짜", type: "date", value: todayK(), required: true },
      { key: "note", label: "설명", max: 200 },
      { key: "files", label: "사진", type: "file", multiple: true, hint: "여러 장 고를 수 있어요. 가로 800px로 줄여 올려요." }
    ], async (v) => {
      if (!v.files.length) throw new Error("사진을 골라 주세요.");
      const { id } = await C.api("/vs/albums", { method: "POST", body: { date: v.date, note: v.note } });
      for (const f of v.files.slice(0, 20)) await C.api(`/vs/albums/${id}/photos`, { method: "POST", body: { data: await shrink800(f) } });
      C.toast("올렸어요."); reload();
    }, "올리기");
    const more = (a) => formDialog("사진 더 올리기", [{ key: "files", label: "사진", type: "file", multiple: true }], async (v) => {
      for (const f of v.files) await C.api(`/vs/albums/${a.id}/photos`, { method: "POST", body: { data: await shrink800(f) } });
      C.toast("올렸어요."); reload();
    }, "올리기");
    return card([head("지난 교육 사진", C.admin ? btn("+ 사진 올리기", add, "btn btn--primary btn--sm") : null),
      d.albums.length ? h("div", { class: "vs-albums" }, d.albums.map((a) => h("article", { class: "vs-album" }, [
        h("div", { class: "vs-album__head" }, [h("b", { text: md(a.date) }), a.note ? h("span", { text: a.note }) : null, C.admin ? h("span", { class: "vs-row-act" }, [btn("사진 추가", () => more(a)), btn("지우기", () => askDelete("사진 묶음", `/vs/albums/${a.id}`, reload), "btn--ghost btn--sm vs-del")]) : null]),
        a.photos.length ? h("div", { class: "vs-strip" }, a.photos.map((pid, i) => h("div", { class: "vs-strip__item" }, [photoImg(`/vs/photo/album/${pid}`, `${md(a.date)} 사진 ${i + 1}`, "vs-strip__img"), C.admin ? h("button", { type: "button", class: "vs-x", "aria-label": "이 사진 지우기", text: "✕", onclick: () => askDelete("사진", `/vs/album-photos/${pid}`, reload) }) : null]))) : h("p", { class: "vs-muted", text: "사진이 없어요." })
      ]))) : empty("아직 올린 사진이 없어요.")]);
  }
  const monForm = (m, reload) => formDialog(m ? `수도회 고치기${m.no != null ? ` (${m.no}번)` : ""}` : "수도회 추가", [
    { key: "name", label: "수도회명", value: m?.name || "", required: true, max: 80 },
    { key: "state", label: "상태", type: "select", options: [["run", "진행"], ["wait", "대기"]], value: m?.state || "wait" },
    { key: "eduDate", label: "교육일", type: "date", value: m?.eduDate || "" },
    { key: "address", label: "택배주소", value: m?.address || "", max: 300 },
    { key: "inspectDate", label: "검수 날짜", type: "date", value: m?.inspectDate || "" },
    { key: "volunteers", label: "봉사자", value: m?.volunteers || "", max: 200 },
    { key: "qty", label: "묵주 수량", type: "number", value: m?.qty ?? "" },
    { key: "product", label: "상품", value: m?.product || "", max: 200 },
    { key: "returnQty", label: "반송 물량", type: "number", value: m?.returnQty ?? "" }
  ], async (v) => { await C.api(m ? `/vs/monasteries/${m.id}` : "/vs/monasteries", { method: m ? "PUT" : "POST", body: v }); C.toast("저장했어요."); reload(); });
  function eduMons(d, reload) {
    let sort = cache.monSort || "name";
    const open = cache.monOpen || (cache.monOpen = new Set());
    const box = h("div");
    const draw = () => {
      const list = [...d.monasteries].sort(sort === "name" ? (a, b) => a.name.localeCompare(b.name, "ko") : (a, b) => (a.eduDate || "9999") < (b.eduDate || "9999") ? -1 : (a.eduDate || "9999") > (b.eduDate || "9999") ? 1 : a.name.localeCompare(b.name, "ko"));
      box.replaceChildren(
        h("div", { class: "vs-toolbar" }, [h("div", { class: "vs-seg" }, [["name", "가나다순"], ["date", "교육일자순"]].map(([k, label]) => h("button", { type: "button", class: "vs-seg__btn" + (k === sort ? " is-on" : ""), "aria-pressed": String(k === sort), text: label, onclick: () => { sort = k; cache.monSort = k; draw(); } }))),
          h("span", { class: "vs-muted", text: `${list.length}곳 · 진행 ${list.filter((m) => m.state === "run").length} · 대기 ${list.filter((m) => m.state === "wait").length}` })]),
        list.length ? h("ul", { class: "vs-mons" }, list.map((m) => {
          const on = open.has(m.id);
          return h("li", { class: `vs-mon vs-mon--${m.state}` + (on ? " is-open" : "") }, [
            h("button", { type: "button", class: "vs-mon__row", "aria-expanded": String(on), onclick: () => { on ? open.delete(m.id) : open.add(m.id); draw(); } }, [
              h("span", { class: "vs-mon__name", text: m.no != null ? `${m.no}. ${m.name}` : m.name }), // 고정 번호
              h("span", { class: "vs-mon__cell", "data-label": "교육일", text: m.eduDate ? md(m.eduDate) : "-" }),
              h("span", { class: "vs-mon__cell vs-mon__state", "data-label": "상태", text: m.state === "run" ? "진행" : "대기" }),
              h("span", { class: "vs-mon__cell", "data-label": "묵주", text: num(m.qty) })
            ]),
            on ? h("dl", { class: "vs-mon__detail" }, [["택배주소", m.address], ["검수 날짜", m.inspectDate ? md(m.inspectDate) : ""], ["봉사자", m.volunteers], ["묵주 수량", m.qty != null ? num(m.qty) : ""], ["상품", m.product], ["반송 물량", m.returnQty != null ? num(m.returnQty) : ""]].flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { class: "vs-pink", text: v || "-" })]).concat(C.admin ? [h("dd", { class: "vs-mon__edit" }, btn("고치기", () => monForm(m, reload)))] : [])) : null
          ]);
        })) : empty("수도회가 없어요.")
      );
    };
    draw();
    return card([head("수도회별 교육봉사", C.admin ? btn("+ 수도회 추가", () => monForm(null, reload), "btn btn--primary btn--sm") : null), box]);
  }

  /* ---------- 2. 실 ---------- */
  function ruleBox(kind, text, open, reload) {
    const edit = () => formDialog(kind === "thread" ? "실 작업 기준 고치기" : "검수 기준 고치기", [{ key: "text", label: "안내 (줄마다 한 가지)", type: "textarea", rows: 8, value: text, required: true }], async (v) => { await C.api(`/vs/rules/${kind}`, { method: "PUT", body: v }); C.toast("저장했어요."); reload(); });
    const lines = text.split("\n").filter((l) => l.trim());
    return h("details", { class: "vs-rule", open: open ? true : null }, [
      h("summary", null, [h("b", { text: kind === "thread" ? "📌 실 작업 기준" : "📌 검수 기준" }), C.admin ? btn("고치기", (e) => { e.preventDefault(); edit(); }) : null]),
      h("ul", null, lines.map((l) => h("li", { text: l })))
    ]);
  }
  function pageThread(d, sub, reload) {
    const rule = ruleBox("thread", d.rule, sub === "rule" || innerWidth >= 768, reload); // 상단 고정 안내: 넓은 화면은 늘 펼침, 휴대폰은 접어 둠
    if (sub === "rule") return [rule];
    return [rule, sub === "supply" ? threadSupply(d, reload) : sub === "cut" ? threadCut(d, reload) : sub === "defect" ? threadDefect(d, reload) : board("실봉사자 소통", "thread", d.posts, reload)];
  }
  const crudForm = (path, title, fields, row, reload) => formDialog(row ? `${title} 고치기` : `${title} 추가`, fields.map((f) => ({ ...f, value: row ? row[f.key] ?? "" : f.value })), async (v) => { await C.api(row ? `${path}/${row.id}` : path, { method: row ? "PUT" : "POST", body: v }); C.toast("저장했어요."); reload(); });
  const adminActs = (path, title, fields, reload) => (C.admin ? (r) => rowActions(() => crudForm(path, title, fields, r, reload), () => askDelete(title, `${path}/${r.id}`, reload)) : null);
  const addBtn = (path, title, fields, reload) => (C.admin ? btn(`+ ${title} 추가`, () => crudForm(path, title, fields, null, reload), "btn btn--primary btn--sm") : null);
  const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  function threadSupply(d, reload) {
    const F = [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "person", label: "봉사자", required: true, max: 60 }, { key: "skeins", label: "타래 수", type: "number", required: true }, { key: "note", label: "비고", hint: "택배 / 직접 전달 등" }];
    return card([head("공급된 타래실", addBtn("/vs/supply", "공급 기록", F, reload)),
      table([{ label: "날짜", get: (r) => md(r.date) }, { label: "봉사자", get: (r) => r.person }, { label: "타래 수", cls: "vs-num", get: (r) => num(r.skeins) }, { label: "비고", get: (r) => r.note }], d.supply,
        { actions: adminActs("/vs/supply", "공급 기록", F, reload), foot: (c, i) => (i === 0 ? "합계" : c.label === "타래 수" ? num(sum(d.supply, "skeins")) : null) })]);
  }
  function threadCut(d, reload) {
    const F = [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "person", label: "봉사자", required: true, max: 60 }, { key: "qty", label: "자른 실 수량", type: "number", required: true }, { key: "state", label: "실 상태", type: "select", options: [["", "-"], ...Object.entries(STATE)], value: "" }, { key: "note", label: "비고" }];
    const by = new Map(); for (const r of d.cut) by.set(r.person, (by.get(r.person) || 0) + (r.qty || 0));
    return card([head("자른 실 (봉사자별 기록)", addBtn("/vs/cut", "자른 실 기록", F, reload)),
      by.size ? h("div", { class: "vs-chips", "aria-label": "봉사자별 합계" }, [...by].sort((a, b) => b[1] - a[1]).map(([p, n]) => h("span", { class: "vs-chip" }, [p, h("b", { text: num(n) })]))) : null,
      table([{ label: "날짜", get: (r) => md(r.date) }, { label: "봉사자", get: (r) => r.person }, { label: "자른 실 수량", cls: "vs-num", get: (r) => num(r.qty) }, { label: "실 상태", get: (r) => (r.state ? h("span", { class: `vs-state vs-state--${r.state}`, text: STATE[r.state] }) : "-") }, { label: "비고", get: (r) => r.note }], d.cut,
        { actions: adminActs("/vs/cut", "자른 실 기록", F, reload), foot: (c, i) => (i === 0 ? "합계" : c.label === "자른 실 수량" ? num(sum(d.cut, "qty")) : null) })]);
  }
  function threadDefect(d, reload) {
    const add = () => formDialog("불량실 사진 올리기", [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "note", label: "설명", max: 300 }, { key: "files", label: "사진", type: "file", multiple: true }], async (v) => {
      if (!v.files.length) throw new Error("사진을 골라 주세요.");
      for (const f of v.files.slice(0, 10)) await C.api("/vs/defects", { method: "POST", body: { date: v.date, note: v.note, data: await shrink800(f) } });
      C.toast("올렸어요."); reload();
    }, "올리기");
    return card([head("불량실 사진 모음", C.admin ? btn("+ 사진 올리기", add, "btn btn--primary btn--sm") : null),
      d.defects.length ? h("div", { class: "vs-grid" }, d.defects.map((p) => h("figure", { class: "vs-fig" }, [
        photoImg(`/vs/photo/${p.src === "vs" ? "defect" : "crit"}/${p.id}`, p.note || "불량실 사진", "vs-fig__img"),
        h("figcaption", null, [h("b", { text: md(p.date) }), p.note ? h("span", { text: p.note }) : null, C.admin && p.src === "vs" ? btn("지우기", () => askDelete("사진", `/vs/defects/${p.id}`, reload), "btn--ghost btn--sm vs-del") : null])
      ]))) : empty("아직 사진이 없어요.")]);
  }

  /* ---------- 게시판 (실봉사자 소통 · 의견 · 수도회 소통) ---------- */
  function board(title, kind, posts, reload) {
    const ta = h("textarea", { class: "input", rows: 3, maxlength: 2000, placeholder: "내용을 적어 주세요", "aria-label": `${title} 내용` });
    const send = h("button", { type: "submit", class: "btn btn--primary", text: "올리기" });
    const form = h("form", { class: "vs-write", onsubmit: async (e) => {
      e.preventDefault();
      if (!ta.value.trim()) return C.toast("내용을 적어 주세요.");
      send.disabled = true;
      try { await act(() => C.api(`/vs/posts/${kind}`, { method: "POST", body: { body: ta.value } }), "올렸어요."); ta.value = ""; reload(); } finally { send.disabled = false; }
    } }, [h("div", { class: "vs-write__who", text: `${C.user.name}님으로 올려요` }), ta, send]);
    return card([head(title), form, posts.length ? h("ul", { class: "vs-posts" }, posts.map((p) => h("li", { class: "vs-post" }, [
      h("div", { class: "vs-post__head" }, [h("b", { text: p.name || "이름 없음" }), h("span", { class: "vs-muted", text: md(utcToK(p.at)) }), C.admin ? btn("지우기", () => askDelete("글", `/vs/posts/${kind}/${p.id}`, reload), "btn--ghost btn--sm vs-del") : null]),
      h("p", { class: "vs-pre", text: p.body })
    ]))) : empty("아직 글이 없어요.")]);
  }

  /* ---------- 3. 검수(택배 포함) ---------- */
  function pageInspect(d, sub, reload) {
    const rule = ruleBox("inspect", d.rule, sub === "rule" || innerWidth >= 768, reload);
    if (sub === "rule") return [rule];
    return [rule, sub === "records" ? inspRecords(d, reload) : sub === "ship" ? inspShip(d, reload) : inspHand(d, reload)];
  }
  const monOpts = (d) => [["", "-"], ...d.monasteries.map((m) => [String(m.id), m.no ? `${m.no}. ${m.name}` : m.name])];
  function inspRecords(d, reload) {
    const F = [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "monasteryId", label: "수도회", type: "select", options: monOpts(d), value: "" }, { key: "recv", label: "받은 수량", type: "number", required: true }, { key: "pass", label: "통과", type: "number", required: true }, { key: "fail", label: "미통과", type: "number", required: true }, { key: "note", label: "비고 (미통과 사유)" }];
    const rows = d.records.map((r) => ({ ...r, monasteryId: r.monasteryId == null ? "" : String(r.monasteryId) }));
    return card([head("검수 기록", addBtn("/vs/inspections", "검수 기록", F, reload)),
      table([{ label: "날짜", get: (r) => md(r.date) }, { label: "수도회", get: (r) => r.mon }, { label: "받은 수량", cls: "vs-num", get: (r) => num(r.recv) }, { label: "통과", cls: "vs-num", get: (r) => num(r.pass) }, { label: "미통과", cls: "vs-num vs-bad", get: (r) => num(r.fail) }, { label: "비고", get: (r) => r.note }], rows,
        { actions: adminActs("/vs/inspections", "검수 기록", F, reload), foot: (c, i) => (i === 0 ? "합계" : { "받은 수량": "recv", 통과: "pass", 미통과: "fail" }[c.label] ? num(sum(rows, { "받은 수량": "recv", 통과: "pass", 미통과: "fail" }[c.label])) : null) })]);
  }
  function inspShip(d, reload) {
    const F = [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "dir", label: "구분", type: "select", options: [["in", "들어온 택배"], ["out", "나간 택배"]], value: "in" }, { key: "monasteryId", label: "수도회", type: "select", options: monOpts(d), value: "", hint: "수도회가 아니면 비워 두고 아래에 보낸 곳을 적어요" }, { key: "party", label: "보낸 곳 (수도회가 아닐 때)", max: 80 }, { key: "contents", label: "내용", max: 200, hint: "예: 착불로 온 완성 묵주, 미통과 묵주 반송, 실·십자가 발송" }, { key: "qty", label: "수량", type: "number" }, { key: "note", label: "비고" }];
    let f = cache.shipFilter || "all";
    const box = h("div");
    const rows = d.ship.map((s) => ({ ...s, monasteryId: s.monasteryId == null ? "" : String(s.monasteryId), party: s.monasteryId == null ? s.party : "", label: s.party }));
    const draw = () => {
      const list = rows.filter((r) => f === "all" || r.dir === f);
      box.replaceChildren(
        h("div", { class: "vs-toolbar" }, [h("div", { class: "vs-seg" }, [["all", `전체 ${rows.length}`], ["in", `들어온 택배 ${rows.filter((r) => r.dir === "in").length}`], ["out", `나간 택배 ${rows.filter((r) => r.dir === "out").length}`]].map(([k, label]) => h("button", { type: "button", class: "vs-seg__btn" + (k === f ? " is-on" : ""), "aria-pressed": String(k === f), text: label, onclick: () => { f = k; cache.shipFilter = k; draw(); } })))]),
        table([{ label: "날짜", get: (r) => md(r.date) }, { label: "구분", get: (r) => h("span", { class: `vs-dir vs-dir--${r.dir}`, text: r.dir === "in" ? "들어온 택배" : "나간 택배" }) }, { label: "수도회·보낸 곳", get: (r) => r.label }, { label: "내용", get: (r) => r.contents }, { label: "수량", cls: "vs-num", get: (r) => num(r.qty) }, { label: "비고", get: (r) => r.note }], list,
          { actions: adminActs("/vs/ship", "택배", F, reload), empty: "택배 기록이 없어요." })
      );
    };
    draw();
    return card([head("택배 입출고", addBtn("/vs/ship", "택배", F, reload)), box]);
  }
  function inspHand(d, reload) {
    const F = [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "person", label: "주고받은 사람", required: true, max: 60 }, { key: "kind", label: "구분", type: "select", options: [["give", "전달"], ["return", "반납"]], value: "give" }, { key: "item", label: "물품", required: true, max: 80 }, { key: "qty", label: "수량", type: "number", required: true }, { key: "note", label: "비고" }];
    return card([head("물품 전달·반납 수량 확인", addBtn("/vs/handovers", "전달·반납 기록", F, reload)),
      table([{ label: "날짜", get: (r) => md(r.date) }, { label: "주고받은 사람", get: (r) => r.person }, { label: "구분", get: (r) => h("span", { class: `vs-dir vs-dir--${r.kind === "give" ? "out" : "in"}`, text: r.kind === "give" ? "전달" : "반납" }) }, { label: "물품", get: (r) => r.item }, { label: "수량", cls: "vs-num", get: (r) => num(r.qty) }, { label: "비고", get: (r) => r.note }], d.handovers,
        { actions: adminActs("/vs/handovers", "전달·반납 기록", F, reload) })]);
  }

  /* ---------- 4. 소통 ---------- */
  function pageComm(d, sub, reload) {
    if (sub === "opinion") return board("봉사자 의견 게시판", "opinion", d.opinions, reload);
    if (sub === "mon") return board("수도회 소통", "mon", d.mon, reload);
    const add = () => formDialog("공지 올리기", [{ key: "title", label: "제목", required: true, max: 120 }, { key: "body", label: "내용", type: "textarea", rows: 6 }, { key: "pinned", label: "맨 위에 고정", type: "check" }], async (v) => { await C.api("/vs/notices", { method: "POST", body: v }); C.toast("올렸어요."); reload(); }, "올리기");
    return card([head("공지", C.admin ? btn("+ 공지 올리기", add, "btn btn--primary btn--sm") : null),
      d.notices.length ? h("ul", { class: "vs-posts" }, d.notices.map((n) => h("li", { class: "vs-post" + (n.pinned ? " is-pinned" : "") }, [
        h("details", null, [h("summary", { class: "vs-post__head" }, [n.pinned ? h("span", { class: "vs-pin", text: "고정" }) : null, h("b", { text: n.title }), h("span", { class: "vs-muted", text: md(utcToK(n.at)) })]), n.body ? h("p", { class: "vs-pre", text: n.body }) : null,
          C.admin ? h("div", { class: "vs-row-act" }, btn("지우기", () => askDelete("공지", `/vs/notices/${n.id}`, reload), "btn--ghost btn--sm vs-del")) : null])
      ]))) : empty("공지가 없어요.")]);
  }

  const PAGES = { home: pageHome, edu: pageEdu, thread: pageThread, inspect: pageInspect, comm: pageComm };
  window.VSite = { render, reset: () => { cache = {}; seq++; } };
})();

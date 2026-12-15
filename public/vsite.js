/* 봉사자 사이트 개편 (2026-12-12, 팀 봉사자 전용): 홈(캘린더 + 택배) + 1. 교육봉사 · 2. 실봉사 · 3. 검수봉사(검수 일정·기록·택배 포함) · 4. 기타(소통)
 * 조직위(관리자 목록)가 입력하고 봉사자는 보기 + 검수 봉사 신청 + 게시판 글쓰기만. 검수 결과는 검수 결과 입력 목록만. API 는 /api/vs/* (server/vsite.mjs)
 * 주소: #/vs · #/vs/edu/photos · #/vs/edu/mon · #/vs/thread/… · #/vs/inspect/… · #/vs/comm/…
 * app.js 가 window.VSite.render(ctx) 로 부름. ctx = { h, api, toast, openDialog, closeDialog, confirmDialog, logout, user, decodeImage, blobToBase64, authPhotoSrc, staffLink } */
(function () {
  "use strict";
  const TITLE = "2027 WYD 묵주만들기 봉사자";
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const KIND = { edu: "교육", thread: "실", inspect: "검수" };
  const STATE = { soft: "부드러움", mid: "중간딴딴", hard: "딴딴" };
  const FIRST_MONTH = "2026-09"; // 첫 교육(2026-09-06)이 있는 달
  // 달력에서 고를 수 있는 달: 2026년 9월(또는 더 이른 기록) ~ 마지막 일정·택배가 있는 달(다음 달보다 이르면 다음 달, 검수 일정을 만드는 관리자는 2027년 8월까지)
  const LAST_MONTH = "2027-08"; // WYD 2027 8월: 관리자가 검수 일정을 만들 수 있는 마지막 달
  const monthsOf = (dates, toAtLeast = "") => {
    const ym = dates.filter((x) => /^\d{4}-\d{2}/.test(x || "")).map((x) => x.slice(0, 7)), [ny, nm] = parts(todayK());
    const next = nm === 12 ? `${ny + 1}-01` : `${ny}-${String(nm + 1).padStart(2, "0")}`; // 이번 달 + 1달은 언제나 (12월 → 다음 해 1월)
    const from = [FIRST_MONTH, ...ym].sort()[0], to = [next, toAtLeast, ...ym].sort().at(-1), out = [];
    for (let [y, m] = parts(from + "-01"); `${y}-${String(m).padStart(2, "0")}` <= to; m === 12 ? (y++, m = 1) : m++) out.push(`${y}-${String(m).padStart(2, "0")}`);
    return out;
  };
  // 2. 실봉사 = 털실 뭉치(둥근 공 + 비스듬한 곡선 줄 + 오른쪽 아래로 늘어진 실 끝, 작은 고리 하나 후 가로로 끝남)
  const ICON_YARN = "M17.5 10.5a7 7 0 1 1-14 0a7 7 0 1 1 14 0 M6 5.4c3 1.2 5.9 4.7 6.7 11 M10.3 3.6c2.6 1.6 5 5.2 5.8 10 M3.8 9.3c2.6.9 4.6 3.5 5.3 7.7 M14.7 4.6c1.3 1.4 2.3 3.2 2.8 5.2 M15.3 15.6c1.3 1.8 2.8 3.2 4.1 2.9c1.4-.3 1.2-2.4-.2-2.3c-1.5.1-1.6 2.3-.2 3.1c.8.4 1.9.4 3.2.4";
  // 3. 검수봉사 = 채운 라틴 십자가(세로가 길고 네 끝이 마름모, 끝 바로 안쪽이 오목하게 좁아지는 고딕풍). "FILL " 로 시작하면 채움
  const ICON_CROSS = "FILL M12 1.2L14.1 3.6Q13.2 4.1 13.2 5.2V6.8H16.6Q17.5 6.8 18 5.9L20.6 8L18 10.1Q17.5 9.2 16.6 9.2H13.2V18.6Q13.2 19.7 14.1 20.2L12 22.8L9.9 20.2Q10.8 19.7 10.8 18.6V9.2H7.4Q6.5 9.2 6 10.1L3.4 8L6 5.9Q6.5 6.8 7.4 6.8H10.8V5.2Q10.8 4.1 9.9 3.6Z";
  const SECTIONS = [
    { key: "home", label: "홈", short: "홈", ic: "M4 11l8-6.5 8 6.5V20H4z M10 20v-5h4v5" },
    { key: "edu", label: "1. 교육봉사", short: "교육", ic: "M4 5h16v15H4z M4 10h16 M9 3v4 M15 3v4", subs: [["photos", "교육 사진"], ["mon", "수도회별 교육봉사"]] }, // 교육 캘린더 탭은 2026-12-14 에 없앰 (교육 일정은 홈 캘린더에서, 예전 주소 #/vs/edu/cal 은 교육 사진으로)
    { key: "thread", label: "2. 실봉사", short: "실", ic: ICON_YARN, subs: [["rule", "실 작업 기준"], ["supply", "공급된 타래실"], ["cut", "개별 실봉사"], ["defect", "불량실 사진 모음"], ["talk", "실봉사자 소통"]] },
    { key: "inspect", label: "3. 검수봉사", short: "검수", ic: ICON_CROSS, subs: [["rule", "검수 기준"], ["need", "검수 필요 물량"], ["cal", "검수 일정"], ["result", "검수 결과 기록"], ["records", "수도회별 검수 기록"], ["ship", "택배 입출고"], ["hand", "물품 전달·반납"]] },
    { key: "comm", label: "4. 기타(소통)", short: "소통", ic: "M5 18.5V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8.5z", subs: [["notice", "공지"], ["opinion", "봉사자 의견 게시판"], ["mon", "수도회 소통"], ["thanks", "감사카드"]] }
  ];

  let C = null, seq = 0, cache = {};
  const h = (...a) => C.h(...a);
  const svg = (d, cls) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); if (cls) s.setAttribute("class", cls); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); if (d.startsWith("FILL ")) { d = d.slice(5); p.setAttribute("fill", "currentColor"); p.setAttribute("stroke", "none"); } p.setAttribute("d", d); s.append(p); return s; };

  /* ---------- 날짜 (한국 시간) ---------- */
  const kstDay = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(d);
  const todayK = () => kstDay(new Date());
  const utcToK = (s) => (s ? kstDay(new Date(String(s).replace(" ", "T") + "Z")) : "");
  const parts = (s) => s.split("-").map(Number);
  const wday = (s) => { const [y, m, d] = parts(s); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
  const md = (s) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return s || "-"; const [, m, d] = parts(s); return `${m}/${d}(${WD[wday(s)]})`; };
  const addDay = (s, n) => { const [y, m, d] = parts(s); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const num = (n) => (n == null || n === "" ? "-" : Number(n).toLocaleString("ko-KR"));

  /* ---------- 작은 부품 ---------- */
  const btn = (text, onclick, cls) => h("button", { type: "button", class: "btn " + (cls || "btn--ghost btn--sm"), text, onclick });
  const kindTag = (k, name) => h("span", { class: `vs-kind vs-kind--${k}`, text: k === "etc" ? name || "기타" : KIND[k] || k });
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
      // onRow: 행 전체를 누르면 상세 (키보드 Enter·Space 도)
      h("tbody", null, rows.map((r) => h("tr", { class: [opts.rowCls ? opts.rowCls(r) : "", opts.onRow ? "vs-tr-btn" : ""].filter(Boolean).join(" ") || null, ...(opts.onRow ? { tabindex: "0", role: "button", "aria-label": opts.rowLabel ? opts.rowLabel(r) : null, onclick: () => opts.onRow(r), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); opts.onRow(r); } } } : {}) }, all.map((c) => {
        const v = c.get(r);
        return h("td", { class: c.cls || null, "data-label": c.label || null }, v == null || v === "" ? "-" : v);
      })))),
    ]));
  }
  const rowActions = (onEdit, onDel) => h("span", { class: "vs-row-act" }, [onEdit ? btn("고치기", onEdit) : null, onDel ? btn("지우기", onDel, "btn--ghost btn--sm vs-del") : null]);
  const askDelete = (what, path, after) => C.confirmDialog(`${what} 지우기`, "지우면 되돌릴 수 없어요.", "지우기", async () => { await C.api(path, { method: "DELETE" }); C.closeDialog(); C.toast("지웠어요."); after(); });

  // 입력 창: fields [{ key, label, type: text|date|number|select|textarea|file, options, value, required }]
  function formDialog(title, fields, onSave, saveLabel = "저장") {
    const wraps = new Map(), wrapOf = (f, el) => { wraps.set(f, el); return el; };
    const inputs = {}, err = h("p", { class: "form-error", role: "alert", hidden: true });
    const body = h("form", { class: "stack vs-form", onsubmit: async (e) => {
      e.preventDefault();
      const v = {};
      for (const f of fields) { const el = inputs[f.key]; v[f.key] = f.build ? el.val() : f.type === "file" ? [...el.files] : f.type === "check" ? el.checked : el.value.trim(); }
      const ok = body.querySelector("button[type=submit]");
      ok.disabled = true; err.hidden = true;
      try { await onSave(v); C.closeDialog(); } catch (ex) { err.textContent = ex.message; err.hidden = false; } finally { ok.disabled = false; }
    } }, [
      ...fields.map((f, i) => wrapOf(f, (() => {
        let el;
        // f.build(): 직접 만든 칸 (돌려준 요소의 val() 이 저장 값). f.label 이 있으면 위에 이름표
        if (f.build) { el = f.build(); inputs[f.key] = el; return h("div", { class: "field" }, [f.label ? h("span", { class: "field__label", text: f.label }) : null, el, f.hint ? h("span", { class: "field__hint", text: f.hint }) : null]); }
        if (f.type === "select" && f.optionsBy) {
          // f.optionsBy = { key, map }: 다른 칸(key)의 값에 따라 고를 것이 바뀜. 지금 값이 목록에 없으면(예전 자유 글) 그대로 남겨 둠
          el = h("select", { class: "input" });
          const keep = String(f.value ?? ""), legacy = keep && !Object.values(f.optionsBy.map).flat().includes(keep) ? keep : "";
          let cur = keep;
          const opts = () => { const list = f.optionsBy.map[inputs[f.optionsBy.key]?.value] || []; el.replaceChildren(...[["", f.first || "-"], ...list.map((x) => [x, x]), ...(legacy ? [[legacy, legacy]] : [])].map(([v, t]) => h("option", { value: v, text: t }))); el.value = list.includes(cur) || cur === legacy ? cur : ""; };
          el.addEventListener("change", () => { cur = el.value; });
          queueMicrotask(() => { opts(); inputs[f.optionsBy.key]?.addEventListener("change", opts); });
        } else if (f.type === "select") el = h("select", { class: "input" }, f.options.map(([val, label]) => h("option", { value: val, selected: String(f.value ?? "") === String(val) ? true : null, text: label })));
        else if (f.type === "textarea") el = h("textarea", { class: "input", rows: f.rows || 4, maxlength: f.max || 3000, value: f.value ?? "" });
        else if (f.type === "file") el = h("input", { class: "input", type: "file", accept: "image/*", multiple: f.multiple ? true : null });
        else if (f.type === "check") el = h("input", { type: "checkbox", checked: f.value ? true : null });
        else el = h("input", { class: "input", type: f.type || "text", value: f.value ?? "", inputmode: f.type === "number" ? "numeric" : null, min: f.type === "number" ? "0" : null, maxlength: f.max || null });
        if (i === 0) el.setAttribute("autofocus", "");
        if (f.required) el.required = true;
        inputs[f.key] = el;
        // f.note: 이름표 옆 안내, f.over: 이 수보다 크게 적으면 칸 아래 빨간 안내(f.overMsg, 저장은 막지 않음)
        let warn = null;
        if (f.over != null) {
          warn = h("span", { class: "field__warn", role: "alert", hidden: true, text: f.overMsg });
          const chk = () => { const n = Number(el.value); warn.hidden = !(el.value !== "" && n > f.over); };
          el.addEventListener("input", chk); chk();
        }
        // f.mons: 수도회 고르기 = [일정별 | 가나다순] + 이름 찾기 (app.js monPicker)
        if (f.mons && C.monPicker) { el.setAttribute("aria-label", f.label); return h("div", { class: "field" }, [h("span", { class: "field__label", text: f.label }), C.monPicker(el, f.mons), f.hint ? h("span", { class: "field__hint", text: f.hint }) : null]); }
        // 날짜 칸: 이름표 옆에 고른 날의 요일 (예: 12/21(월))
        const wdNote = f.type === "date" ? h("span", { class: "field__note vs-wd" }) : null;
        if (wdNote) { const upd = () => { wdNote.textContent = /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? `${md(el.value)}` : ""; }; el.addEventListener("input", upd); el.addEventListener("change", upd); upd(); }
        return f.type === "check" ? h("label", { class: "vs-check" }, [el, h("span", { text: f.label })]) : h("label", { class: "field" }, [h("span", { class: "field__label" }, [f.label + (f.required ? " *" : ""), f.note ? h("span", { class: "field__note", text: f.note }) : null, wdNote]), el, warn, f.hint ? h("span", { class: "field__hint", text: f.hint }) : null]);
      })())),
      err,
      h("div", { class: "actions" }, [h("button", { class: "btn btn--ghost", type: "button", text: "취소", "data-close": true }), h("button", { class: "btn btn--primary", type: "submit", text: saveLabel })])
    ]);
    // f.showIf(값들): 다른 칸 값에 따라 칸을 보이거나 숨김(숨기면 필수도 풂). title 이 함수면 값에 따라 창 제목이 바뀜
    const vals = () => Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value]));
    const sync = () => {
      const v = vals();
      for (const f of fields) if (f.showIf && wraps.get(f)) { const on = !!f.showIf(v); wraps.get(f).hidden = !on; inputs[f.key].required = !!f.required && on; }
      if (typeof title === "function") { const t = document.getElementById("dialog-title"); if (t) t.textContent = title(v); }
    };
    body.addEventListener("change", sync); body.addEventListener("input", sync);
    C.openDialog(typeof title === "function" ? title(vals()) : title, body);
    sync();
  }

  // 사진: 다른 화면과 같이 긴 변 900px·JPEG 46KB 안쪽으로 줄여 올림 (운영 nginx 가 64KB 넘는 요청을 413 으로 막음, deploy/nginx-site.conf)
  // HEIC 를 못 여는 브라우저(PC 크롬 등)는 JPG 로 올려 달라는 안내가 나옴
  const shrink800 = async (file) => C.blobToBase64(await C.shrinkImage(file));
  // 새 사진 묶음 + 사진: 사진을 먼저 다 줄여 본 뒤(못 여는 사진이면 묶음을 만들지 않음) 묶음을 만들고 올림.
  // 첫 사진부터 못 올리면 방금 만든 빈 묶음을 지움 (만든 사람은 자기 빈 묶음을 지울 수 있음)
  async function newAlbum(body, files) {
    const data = []; for (const f of files.slice(0, 20)) data.push(await shrink800(f));
    const { id } = await C.api("/vs/albums", { method: "POST", body });
    let n = 0;
    try { for (const x of data) { await C.api(`/vs/albums/${id}/photos`, { method: "POST", body: { data: x } }); n++; } }
    catch (e) { if (!n) await C.api(`/vs/albums/${id}`, { method: "DELETE" }).catch(() => {}); throw n ? new Error(`${n}장만 올렸어요. ${e.message}`) : e; }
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
    (document.querySelector("dialog[open]") || document.body).append(box); // 창(dialog) 위에서도 보이게
  }

  /* ---------- 틀 ---------- */
  // 택배 입출고는 관리자 목록 봉사자만 봄 (일반 팀 봉사자에게는 탭·홈 택배 현황을 숨기고, 서버도 택배 목록을 보내지 않음)
  const shipOK = () => true; // 2026-12-15: 택배 입출고 탭은 모두 (봉사자는 들어온 완성 묵주 택배만)
  // 택배 내용: 구분마다 목록에서 고름 (예전에 적은 자유 글은 그대로 보여 줌)
  const SHIP_CONTENTS = { in: ["완성된 묵주", "실타래", "자른실", "십자가"], out: ["십자가", "불량 실타래", "자른실&십자가", "불량 완성된 묵주"] };
  const SHIP_CHIPS = ["완성된 묵주", "실타래", "자른실", "십자가", "자른실&십자가", "불량 실타래", "불량 완성된 묵주"];
  function route() {
    const [, , sec = "home", sub = ""] = location.hash.replace(/^#/, "").split("/");
    const s = SECTIONS.find((x) => x.key === sec) || SECTIONS[0];
    const subKey = s.subs ? (s.subs.find((x) => x[0] === sub && (sub !== "ship" || shipOK())) || s.subs[0])[0] : "";
    return { s, sub: subKey };
  }
  function frame(r, main) {
    const top = h("header", { class: "vs-top" }, [
      h("a", { class: "vs-top__brand", href: "#/vs" }, [h("img", { src: "favicon.svg", alt: "" }), h("span", { text: TITLE })]),
      h("div", { class: "vs-top__me" }, [
        h("span", { class: "vs-top__name", text: `${C.user.name}님` + (C.admin ? " · 관리자" : "") }),
        C.staffLink ? h("a", { class: "btn btn--ghost btn--sm", href: "#/today", text: "직원 화면" }) : null,
        btn("로그아웃", () => C.logout())
      ])
    ]);
    // 제목 옆: 지금 파트 (부서·팀 권한이 둘 다 있는 계정만 눌러서 부서 봉사자 화면으로)
    top.firstChild.replaceWith(h("div", { class: "vs-top__left" }, [top.firstChild.cloneNode(true), C.toDept
      ? h("button", { type: "button", class: "vs-part is-switch", title: "부서 봉사자 화면으로 바꾸기", onclick: () => C.toDept().catch((e) => C.toast(e.message)) }, ["팀 봉사자", h("span", { class: "vs-part__sw", text: "⇄" })])
      : h("span", { class: "vs-part", text: C.user.role === "volunteer" ? "팀 봉사자" : "팀 봉사자 화면" })]));
    const nav = h("nav", { class: "vs-nav", "aria-label": "메뉴" }, SECTIONS.map((s) => h("a", { class: "vs-nav__link" + (s === r.s ? " is-active" : ""), href: `#/vs/${s.key}`, "aria-current": s === r.s ? "page" : null }, [svg(s.ic, "vs-nav__ic"), h("span", { class: "vs-nav__long", text: s.label }), h("span", { class: "vs-nav__short", text: s.short })])));
    const subs = r.s.subs ? h("div", { class: "vs-subs", role: "tablist" }, r.s.subs.filter(([k]) => k !== "ship" || shipOK()).map(([k, label]) => h("a", { class: "vs-sub" + (k === r.sub ? " is-active" : ""), role: "tab", "aria-selected": String(k === r.sub), href: `#/vs/${r.s.key}/${k}`, text: label }))) : null;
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
      cache[r.s.key] = d; C.admin = d.admin; C.uploader = !!d.uploader;
      const top = document.querySelector(".vs-top__name"); if (top) top.textContent = `${C.user.name}님` + (d.admin ? " · 관리자" : "");
      main.replaceChildren(...[].concat(PAGES[r.s.key](d, r.sub, load)).filter(Boolean));
    };
    try { if (cache[r.s.key]) main.replaceChildren(...[].concat(PAGES[r.s.key](cache[r.s.key], r.sub, load)).filter(Boolean)); await load(); }
    catch (e) { if (e.status !== 401) main.replaceChildren(empty(e.message || "불러오지 못했어요.")); }
  }

  /* ---------- 홈 (위에서부터): 다가오는 검수 일정 → 캘린더(교육·실·검수·기타 일정, 검수 일정, 택배, 날짜를 누르면 그날 것) → 택배 현황(관리자 목록만) ---------- */
  /* ---------- 홈 맨 위 '내 프로필': 내 역할(실 / 교육·검수 / 통합)과 내가 볼 페이지 안내 (메뉴는 숨기지 않음) ---------- */
  // 캐릭터 그림: public/vs-profile/{thread,edu,all}-{240,480}.webp (원본 '내프로필_예시이미지.pdf' 안 그림을 그대로 꺼내 줄임, 배경 투명)
  const ROLES = {
    thread: { tag: "실", who: "실 봉사자", must: "실, 소통", skip: "교육, 검수" },
    edu: { tag: "교육·검수", who: "교육·검수 봉사자", must: "홈, 교육, 검수, 소통", skip: "실" },
    all: { tag: "실·교육·검수", who: "통합 봉사자" }
  };
  function profileCard(d) {
    const r = ROLES[d.me?.role] || ROLES.all, key = "vs.profileOpen";
    let open = localStorage.getItem(key) === "1";
    const box = h("section", { class: "card vs-card vs-prof" });
    const draw = () => {
      const bodyId = "vs-prof-body";
      box.replaceChildren(
        h("div", { class: "vs-head vs-prof__head" }, [h("h2", { class: "vs-head__title", text: `내 프로필(${r.tag})` }),
          h("button", { type: "button", class: "vs-more vs-prof__tog", "aria-expanded": String(open), "aria-controls": bodyId, text: open ? "접기" : "펼치기", onclick: () => { open = !open; localStorage.setItem(key, open ? "1" : "0"); draw(); } })]),
        open ? h("div", { class: "vs-prof__body", id: bodyId }, [
          h("div", { class: "vs-prof__art" }, h("img", { src: `/vs-profile/${d.me?.role in ROLES ? d.me.role : "all"}-240.webp`, srcset: `/vs-profile/${d.me?.role in ROLES ? d.me.role : "all"}-480.webp 2x`, alt: `${r.who} 캐릭터`, width: "112", height: "112" })),
          h("p", { class: "vs-prof__who", text: `${r.who}: ${C.user.name} 님` }),
          h("div", { class: "vs-prof__pages" }, [h("b", { text: "<내가 보는 페이지>" }),
            r.must ? h("div", null, [h("div", { text: `봐야 해요: ${r.must}` }), h("div", { text: `안 봐도 돼요: ${r.skip}` })]) : h("div", { text: "홈, 교육, 실, 검수, 소통 모든 페이지를 봐야 해요" })]),
          C.admin ? h("div", { class: "actions" }, btn("봉사자 역할 정하기", rolesDialog)) : null
        ]) : ""); // 접은 상태: replaceChildren 은 null 을 'null' 글자로 넣으므로 빈 글자
    };
    draw();
    return box;
  }
  // 관리자 목록: 팀 봉사자마다 역할 고르기 (고르면 바로 저장)
  async function rolesDialog() {
    const { users } = await C.api("/vs/roles");
    const list = h("ul", { class: "vs-roles" }, users.map((u) => {
      const sel = h("select", { class: "input", "aria-label": `${u.name} 역할` }, Object.entries(ROLES).map(([k, v]) => h("option", { value: k, text: k === "all" ? "통합" : v.tag, selected: k === u.role ? true : null })));
      sel.addEventListener("change", async () => { sel.disabled = true; try { await C.api(`/vs/roles/${u.id}`, { method: "PUT", body: { role: sel.value } }); C.toast(`${u.name} 님: ${sel.selectedOptions[0].textContent}`); } catch (e) { C.toast(e.message); } finally { sel.disabled = false; } });
      return h("li", { class: "vs-roles__row" }, [h("span", { text: u.name }), sel]);
    }));
    C.openDialog("봉사자 역할 정하기", h("div", { class: "stack" }, [users.length ? list : empty("팀 봉사자가 없어요.")]));
  }
  function pageHome(d, _sub, reload) {
    return [
      profileCard(d),
      card([head("다가오는 검수 일정", h("a", { class: "vs-more", href: "#/vs/inspect/cal", text: "검수 일정 ›" })),
        upcomingShifts(d).length ? h("ul", { class: "vs-scards" }, upcomingShifts(d).slice(0, 3).map((x) => shiftCard(d, x, reload))) : empty("다가오는 검수 일정이 없어요.")]),
      calendar(d, reload, { key: "home", title: "캘린더", events: true, shifts: true, ship: !!d.ship }),
      // 검수 현황 카드는 홈에서 뺌 (같은 숫자는 검수 › 검수 필요 물량에)
      d.ship && card([head("택배 현황", h("a", { class: "vs-more", href: "#/vs/inspect/ship", text: "택배 전체 보기 ›" })),
        h("div", { class: "vs-stats" }, [h("div", { class: "vs-stat vs-stat--in" }, [h("span", { text: "들어온 택배" }), h("b", { text: num(d.ship.in) })]), h("div", { class: "vs-stat vs-stat--out" }, [h("span", { text: "나간 택배" }), h("b", { text: num(d.ship.out) })])]),
        d.ship.recent.length ? h("ul", { class: "vs-ships" }, d.ship.recent.map(shipLine(d, reload))) : empty("아직 택배 기록이 없어요.")])
    ];
  }
  // 지난 교육 기록 (예전 화면의 교육 결과·진행 봉사자·방문 사진)
  const visitLines = (v, title) => (v.people.length || v.attend != null || v.result || v.photos.length ? h("div", { class: "vs-visit" }, [
    v.people.length ? h("div", null, [h("b", { text: "다녀온 사람 " }), v.people.join(", ")]) : null,
    v.attend != null ? h("div", null, [h("b", { text: "참석 " }), `${num(v.attend)}명`]) : null,
    v.result ? h("p", { class: "vs-pre", text: v.result }) : null,
    v.photos.length ? h("div", { class: "vs-strip" }, v.photos.map((pid, i) => h("div", { class: "vs-strip__item" }, photoImg(`/vs/photo/visit/${pid}`, `${title} 사진 ${i + 1}`, "vs-strip__img")))) : null
  ]) : null);
  // 택배 한 줄: 누르면 상세 창
  const shipLine = (d, reload) => (s) => h("li", { class: "vs-ship" }, h("button", { type: "button", class: "vs-ship__btn", "aria-label": `${md(s.date)} ${s.dir === "in" ? "들어온" : "나간"} 택배 ${s.party || ""} 자세히`, onclick: () => shipModal(d, s, reload) }, [h("span", { class: "vs-ev__date", text: md(s.date) }), h("span", { class: `vs-dir vs-dir--${s.dir}`, text: s.dir === "in" ? "들어옴" : "나감" }), h("span", { class: "vs-ship__main", text: [s.party, s.contents].filter(Boolean).join(" · ") || "-" }), s.qty != null ? h("b", { class: "vs-ship__qty", text: num(s.qty) }) : null]));
  const shipFields = (d) => [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "dir", label: "구분", type: "select", options: [["in", "들어온 택배"], ["out", "나간 택배"]], value: "in" }, { key: "monasteryId", label: "수도회", type: "select", options: monOpts(d), mons: d.monasteries, value: "", hint: "수도회가 아니면 비워 두고 아래에 보낸 곳을 적어요" }, { key: "party", label: "보낸 곳 (수도회가 아닐 때)", max: 80 }, { key: "contents", label: "내용", type: "select", optionsBy: { key: "dir", map: SHIP_CONTENTS }, first: "고르기", value: "" }, { key: "qty", label: "수량", type: "number" }, { key: "note", label: "비고" }];
  const shipRow = (s) => ({ ...s, monasteryId: s.monasteryId == null ? "" : String(s.monasteryId), party: s.monasteryId == null ? s.party : "", label: s.party });
  // 택배 상세 창 (관리자는 창 안에서 고치기·지우기)
  function shipModal(d, s, reload) {
    const body = h("div", { class: "stack vs-shipm" }, [
      h("dl", { class: "vs-monm__main" }, [["날짜", `${s.date} (${WD[wday(s.date)]})`], ["구분", s.dir === "in" ? "들어온 택배" : "나간 택배"], ["수도회·보낸 곳", s.party], ["내용", s.contents], ["수량", s.qty != null ? num(s.qty) : ""], ...(d.ship?.limited ? [] : [["비고", s.note]])].flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { class: k === "구분" ? `vs-dir-t vs-dir-t--${s.dir}` : null, text: v || "-" })])),
      C.admin && d.monasteries ? h("div", { class: "actions" }, [rowActions(() => crudForm("/vs/ship", "택배", shipFields(d), shipRow(s), reload), () => askDelete("택배", `/vs/ship/${s.id}`, reload))]) : null
    ]);
    C.openDialog(`택배 ${md(s.date)}`, body, { tone: s.dir });
  }

  /* ---------- 1. 교육 ---------- */
  function pageEdu(d, sub, reload) {
    if (sub === "photos") return eduPhotos(d, reload);
    if (sub === "mon") return eduMons(d, reload);
    return eduPhotos(d, reload);
  }
  // 구분: 교육 / 실 / 기타(직접입력) — 검수는 '검수 일정 만들기'로만 (예전 '검수' 일정을 고칠 때만 목록에 남김) — 기타는 구분 이름을 적음 (예: 봉헌회), 캘린더 칩·그날 창에 그 이름
  const eventForm = (e, reload) => formDialog(e ? "일정 고치기" : "일정 추가", [
    { key: "date", label: "날짜", type: "date", value: e?.date || todayK(), required: true },
    { key: "kind", label: "구분", type: "select", options: [...Object.entries(KIND).filter(([k]) => k !== "inspect" || e?.kind === "inspect"), ["etc", "기타(직접입력)"]], value: e?.kind || "edu" },
    { key: "kindName", label: "구분 이름", value: e?.kindName || "", max: 20, required: true, showIf: (v) => v.kind === "etc", hint: "예: 봉헌회" },
    { key: "title", label: "제목", value: e?.title || "", required: true, max: 120 },
    { key: "detail", label: "상세 설명", type: "textarea", value: e?.detail || "", hint: "시간, 인원, 준비물 등" }
  ], async (v) => { await C.api(e ? `/vs/events/${e.id}` : "/vs/events", { method: e ? "PUT" : "POST", body: v }); C.toast("저장했어요."); reload(); });
  // 달력 (2026년 12월 ~ 2027년 8월, 달 칩 줄). opts.events 교육·일정, opts.shifts 검수 일정(묵주 수량·필요·신청 인원, 봉사 신청 ↔ 취소, 관리자는 고른 날짜에 [일정 만들기])
  // 검수 필요 묵주 = 들어온 완제품(회수 기록 합계) − 다른 검수 일정에 잡힌 수량(결과가 있으면 실제 검수한 판매 가능+불가, 없으면 일정의 묵주 수량). 고치기 창은 그 일정 자신을 빼고 셈
  const needQty = (d, x) => Math.max(0, (d.stats?.received || 0) - (d.shifts || []).filter((s) => !x || s.id !== x.id).reduce((n, s) => n + (s.result ? s.result.ok + s.result.bad : s.qty || 0), 0));
  const shiftForm = (x, reload, date, d) => formDialog(x ? "검수 일정 고치기" : "검수 일정 만들기", [
    { key: "date", label: "날짜", type: "date", value: x?.date || date || todayK(), required: true },
    { key: "startTime", label: "시작 시간", type: "time", value: x?.startTime ?? "10:00" },
    { key: "endTime", label: "끝나는 시간", type: "time", value: x?.endTime || "" },
    { key: "qty", label: "묵주 수량 (개)", type: "number", value: x?.qty ?? "", ...(d?.stats ? { note: `검수 필요 묵주: ${num(needQty(d, x))}개`, over: needQty(d, x), overMsg: "들어온 묵주 수량보다 커요" } : {}) },
    { key: "need", label: "필요 인원 (명)", type: "number", value: x?.need ?? 3, required: true },
    { key: "note", label: "메모", value: x?.note || "", max: 300 }
  ], async (v) => { await C.api(x ? `/vs/shifts/${x.id}` : "/vs/shifts", { method: x ? "PUT" : "POST", body: v }); C.toast(x ? "고쳤어요." : "검수 일정을 만들었어요."); reload(); }, x ? "저장" : "만들기");
  // 평일·주말 + 오전·오후·저녁
  const slotOf = (x) => { const w = wday(x.date), we = w === 0 || w === 6 ? "주말" : "평일", t = x.startTime; return t ? `${we} ${t < "12:00" ? "오전" : t < "18:00" ? "오후" : "저녁"}` : we; };
  const ymd = (s) => { const [y, m, d] = parts(s); return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; };
  const chipText = (x) => (x.qty != null ? `검수 ${num(x.qty)}개` : `검수 ${x.people.length}/${x.need}`);
  // 봉사 신청 ↔ 취소 (봉사자, 지난 날은 못 함)
  async function applyShift(d, x, after) {
    const go = async () => { const r = await act(() => C.api(`/vs/shifts/${x.id}/apply`, { method: "POST" })); d.shifts = r.shifts; C.toast(r.on ? "봉사 신청했어요." : "신청을 취소했어요."); after(); };
    if (x.people.some((p) => p.userId === C.user.id)) return C.confirmDialog("신청 취소", `${md(x.date)} 검수 신청을 취소할까요?`, "신청 취소", async () => { C.closeDialog(); await go(); });
    return go();
  }
  const applyBtn = (d, x, after) => {
    if (C.user.role !== "volunteer" || x.date < todayK()) return null;
    const mine = x.people.some((p) => p.userId === C.user.id), full = x.people.length >= x.need;
    const b = h("button", { type: "button", class: "vs-apply" + (mine ? " is-mine" : ""), disabled: !mine && full ? true : null, text: mine ? "신청완료" : full ? "인원이 다 찼어요" : "신청하기", title: mine ? "누르면 신청을 취소해요" : null,
      onclick: async () => { b.disabled = true; try { await applyShift(d, x, after); } catch { /* 안내는 act 가 */ } finally { if (b.isConnected) b.disabled = false; } } });
    return b;
  };
  // 초록 검수 일정 카드 (PDF '다가오는 검수 일정')
  function shiftCard(d, x, after, reload, extra) {
    return h("li", { class: "vs-scard" }, [
      h("div", { class: "vs-scard__head" }, [h("b", { class: "vs-scard__date", text: `${x.date} (${WD[wday(x.date)]})${x.startTime ? " " + x.startTime + (x.endTime ? `~${x.endTime}` : "") : ""}` }), h("span", { class: "vs-badge", text: slotOf(x) })]),
      x.qty != null ? h("div", { class: "vs-scard__qty", text: `묵주 ${num(x.qty)}개` }) : null,
      h("div", { class: "vs-scard__people", text: `· 신청 인원 ${x.people.length}명` + (x.people.length ? ` (${x.people.map((p) => p.name).join(", ")})` : "") }),
      x.note ? h("div", { class: "vs-muted", text: x.note }) : null,
      extra === undefined ? applyBtn(d, x, after) : extra,
      C.admin && reload ? h("div", { class: "vs-scard__admin" }, [rowActions(() => shiftForm(x, reload, null, d), () => askDelete("검수 일정", `/vs/shifts/${x.id}`, reload))]) : null
    ]);
  }
  function calendar(d, reload, opts) {
    const t = todayK(), K = opts.key;
    const MONTHS = monthsOf([...(opts.events ? d.events : []), ...(opts.shifts ? d.shifts : []), ...(opts.ship && d.ship?.all ? d.ship.all : [])].map((x) => x.date), C.admin && opts.shifts ? LAST_MONTH : "");
    let month = cache[K + "Month"] && MONTHS.includes(cache[K + "Month"]) ? cache[K + "Month"] : MONTHS.includes(t.slice(0, 7)) ? t.slice(0, 7) : MONTHS.at(-1);
    let pick = cache[K + "Pick"] || (t.startsWith(month) ? t : "");
    const box = h("div", { class: "vs-calbox" });
    const shipsOf = (ds) => (opts.ship && d.ship?.all ? d.ship.all.filter((x) => x.date === ds && (!opts.shipDir || x.dir === opts.shipDir)) : []);
    const draw = () => {
      const evAll = opts.events ? d.events : [], shAll = opts.shifts ? d.shifts : []; // 봉사 신청 뒤 d.shifts 가 바뀌므로 그릴 때마다 읽음
      const [y, m] = parts(month + "-01"), first = `${month}-01`, start = wday(first), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const lastDay = ymd(`${y}-${m}-${last}`), rows = Math.ceil((start + last) / 7);
      const cells = [];
      for (let i = 0; i < rows * 7; i++) {
        const ds = addDay(first, i - start), out = ds < first || ds > lastDay, dd = parts(ds)[2];
        const evs = out ? [] : evAll.filter((e) => e.date === ds), shs = out ? [] : shAll.filter((x) => x.date === ds);
        const tm = (v) => (v ? h("span", { class: "vs-cal__t", text: v + " " }) : null); // 휴대폰 칸에서는 시간을 숨김
        const sp = out ? [] : shipsOf(ds), nIn = sp.filter((x) => x.dir === "in").length, nOut = sp.length - nIn;
        const shipChip = sp.length ? h("span", { class: "vs-cal__ev vs-cal__ev--ship", title: `택배 들어옴 ${nIn} · 나감 ${nOut}` }, ["📦", nIn ? h("span", { class: "vs-cal__in" }, [h("span", { class: "vs-cal__w", text: " 들어옴" }), ` ${nIn}`]) : null, nIn && nOut ? h("span", { class: "vs-cal__w", text: " ·" }) : null, nOut ? h("span", { class: "vs-cal__out" }, [h("span", { class: "vs-cal__w", text: " 나감" }), ` ${nOut}`]) : null]) : null;
        const chips = [...(shipChip ? [shipChip] : []), ...shs.map((x) => h("span", { class: "vs-cal__ev vs-cal__ev--inspect" + (x.people.length >= x.need ? " is-full" : ""), title: `${chipText(x)} · 신청 ${x.people.length}/${x.need}` }, [tm(x.startTime), chipText(x)])), ...evs.map((e) => h("span", { class: `vs-cal__ev vs-cal__ev--${e.kind}`, title: e.kind === "etc" ? `${e.kindName} · ${e.title}` : e.title }, [tm(e.time), e.kind === "etc" ? `${e.kindName} ${e.title}` : e.title]))];
        if (out) { cells.push(h("span", { class: "vs-cal__cell is-out", "aria-hidden": "true" }, h("span", { class: "vs-cal__num", text: String(dd) }))); continue; }
        cells.push(h("button", { type: "button", "data-date": ds, class: "vs-cal__cell" + (ds === pick ? " is-on" : "") + (ds === t ? " is-today" : "") + (ds < t ? " is-past" : "") + (chips.length ? " has-ev" : ""), "aria-label": md(ds), onclick: (e) => { pick = ds; cache[K + "Pick"] = ds; draw(); const one = sp.length === 1 && e.target.closest?.(".vs-cal__ev--ship"); if (one) shipModal(d, sp[0], reload); else openDay(ds); } }, [
          h("span", { class: "vs-cal__num" + (wday(ds) === 0 ? " is-sun" : wday(ds) === 6 ? " is-sat" : ""), text: String(dd) }),
          ...chips.slice(0, 2), chips.length > 2 ? h("span", { class: "vs-cal__more", text: `+${chips.length - 2}` }) : null
        ]));
      }
      // 달 칩: 2026 · 9월 · 10월 … · 2027 · 1월 …
      const chipsRow = h("div", { class: "vs-months", role: "tablist", "aria-label": "달 고르기" }, MONTHS.flatMap((k) => {
        const [yy, mm] = parts(k + "-01");
        return [mm === 1 || k === MONTHS[0] ? h("span", { class: "vs-months__year", text: String(yy) }) : null,
          h("button", { type: "button", role: "tab", class: "vs-months__btn" + (k === month ? " is-on" : ""), "aria-selected": String(k === month), text: `${mm}월`, onclick: () => { month = k; cache[K + "Month"] = k; pick = t.startsWith(k) ? t : ""; cache[K + "Pick"] = pick; draw(); } })];
      }));
      // 고른 달 칩이 보이게 가로로 넘김 (휴대폰)
      requestAnimationFrame(() => { const on = chipsRow.querySelector(".is-on"); if (on) chipsRow.scrollLeft = on.offsetLeft - chipsRow.clientWidth / 2 + on.offsetWidth / 2; });
      box.replaceChildren(
        h("div", { class: "vs-cal__bar" }, [h("b", { class: "vs-cal__ym", text: `${y}년 ${m}월` }), chipsRow]),
        h("div", { class: "vs-cal" }, [...WD.map((w, i) => h("span", { class: "vs-cal__wd" + (i === 0 ? " is-sun" : i === 6 ? " is-sat" : ""), text: w })), ...cells]),
      );
    };
    // 그날 상세 = 창 (휴대폰은 아래에서 올라오는 창, PC는 가운데 창): 검수 일정(신청하기)·일정·지난 교육 기록·그날 택배
    const openDay = (ds) => {
      const evs = (opts.events ? d.events : []).filter((e) => e.date === ds), shs = (opts.shifts ? d.shifts : []).filter((x) => x.date === ds), sp = shipsOf(ds);
      const redo = () => { draw(); openDay(ds); }; // 신청·신청 취소 뒤 칸과 그날 창을 다시 그림
      const body = h("div", { class: "stack vs-daym" }, [
        shs.length ? h("ul", { class: "vs-scards" }, shs.map((x) => shiftCard(d, x, redo, reload))) : opts.shifts ? h("p", { class: "vs-muted", text: "검수 일정이 없어요" }) : null,
        evs.length ? h("ul", { class: "vs-evd" }, evs.map((e) => h("li", null, [
          h("div", { class: "vs-evd__head" }, [kindTag(e.kind, e.kindName), h("b", { text: (e.time ? e.time + " " : "") + e.title }), C.admin && e.src === "vs" ? rowActions(() => eventForm(e, reload), () => askDelete("일정", `/vs/events/${e.id}`, reload)) : null]),
          e.detail ? h("p", { class: "vs-pre", text: e.detail }) : null,
          e.visit ? visitLines(e.visit, e.title) : null
        ]))) : null,
        sp.length ? h("section", { class: "stack" }, [h("b", { text: `택배 ${sp.length}건` }), h("ul", { class: "vs-ships vs-ships--day" }, sp.map(shipLine(d, reload)))]) : null,
        !shs.length && !evs.length && !sp.length && !opts.shifts ? h("p", { class: "vs-muted", text: "이날 일정이 없어요." }) : null,
        C.admin && opts.shifts ? h("button", { type: "button", class: "btn btn--ghost vs-make", text: "일정 만들기", onclick: () => shiftForm(null, reload, ds, d) }) : null
      ]);
      C.openDialog(`${md(ds)}${ds === t ? " · 오늘" : ""}`, body);
    };
    draw();
    const adds = C.admin ? h("span", { class: "vs-row-act" }, [opts.events ? btn("+ 일정 추가", () => eventForm(null, reload), "btn btn--primary btn--sm") : null, opts.shifts ? btn("+ 검수 일정 만들기", () => shiftForm(null, reload, pick, d), "btn btn--primary btn--sm") : null, opts.shipAdd ? addBtn("/vs/ship", "택배", shipFields(d), reload) : null]) : null;
    return card([head(opts.title, adds), box]);
  }
  const albumMonOpts = (d) => [["", "고르지 않음"], ...[...d.monasteries].sort((a, b) => (a.no ?? 1e9) - (b.no ?? 1e9)).map((m) => [String(m.id), monName(m)])];
  function eduPhotos(d, reload) {
    const add = () => formDialog("교육 사진 올리기", [
      { key: "date", label: "날짜", type: "date", value: todayK(), required: true },
      { key: "note", label: "설명", max: 200 },
      { key: "monasteryId", label: "수도회 (고르면 수도회 퍼즐에도 보여요)", type: "select", options: albumMonOpts(d), value: "" },
      { key: "files", label: "사진", type: "file", multiple: true, hint: "여러 장 고를 수 있어요. 가로 800px로 줄여 올려요." }
    ], async (v) => {
      if (!v.files.length) throw new Error("사진을 골라 주세요.");
      await newAlbum({ date: v.date, note: v.note, monasteryId: v.monasteryId }, v.files);
      C.toast("올렸어요."); reload();
    }, "올리기");
    const more = (a) => formDialog("사진 더 올리기", [{ key: "files", label: "사진", type: "file", multiple: true }], async (v) => {
      if (!v.files.length) throw new Error("사진을 골라 주세요.");
      const data = []; for (const f of v.files.slice(0, 20)) data.push(await shrink800(f)); // 먼저 다 줄여 보고 올림
      for (const x of data) await C.api(`/vs/albums/${a.id}/photos`, { method: "POST", body: { data: x } });
      C.toast("올렸어요."); reload();
    }, "올리기");
    const edit = (a) => formDialog("사진 묶음 고치기", [
      { key: "date", label: "날짜", type: "date", value: a.date, required: true },
      { key: "note", label: "설명", value: a.note || "", max: 200 },
      { key: "monasteryId", label: "수도회 (고르면 수도회 퍼즐에도 보여요)", type: "select", options: albumMonOpts(d), value: a.monasteryId == null ? "" : String(a.monasteryId) }
    ], async (v) => { await C.api(`/vs/albums/${a.id}`, { method: "PUT", body: v }); C.toast("저장했어요."); reload(); });
    return card([head("교육 사진", C.uploader ? btn("+ 사진 올리기", add, "btn btn--primary btn--sm vs-up") : null),
      d.albums.length ? h("div", { class: "vs-albums" }, d.albums.map((a) => h("article", { class: "vs-album" }, [
        h("div", { class: "vs-album__head" }, [h("b", { text: md(a.date) }), a.mon ? h("span", { class: "vs-badge", text: a.mon }) : null, a.note && a.note !== a.mon.replace(/^\d+\. /, "") ? h("span", { text: a.note }) : null, C.uploader ? h("span", { class: "vs-row-act" }, [btn("사진 추가", () => more(a), "btn btn--ghost btn--sm vs-up"), C.admin ? btn("고치기", () => edit(a)) : null, C.admin ? btn("지우기", () => askDelete("사진 묶음", `/vs/albums/${a.id}`, reload), "btn--ghost btn--sm vs-del") : null]) : null]),
        a.by?.length ? h("p", { class: "vs-muted vs-album__by", text: `올린 사람 ${a.by.join(", ")}` }) : null,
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
  /* 수도회별 교육봉사 = 퍼즐 (조각 하나 = 수도회 하나, 다녀온 추억·동기부여). 진행은 색 조각, 대기는 흐린 회색 조각.
     조각 모양: 100x100 본체 + 사방 25 여백(viewBox 150x150), edges = [위, 오른쪽, 아래, 왼쪽] 0 평평 · 1 튀어나옴 · -1 들어감 */
  const PIECE_COLORS = ["#8fd16a", "#ffc078", "#74c0fc", "#f783ac", "#b197fc", "#63e6be", "#ffd43b"];
  function piecePath(edges) {
    const S = 100, M = 25, n = 9, r = 13, corners = [[M, M], [M + S, M], [M + S, M + S], [M, M + S]], dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    let d = "M" + corners[0].join(" ");
    for (let i = 0; i < 4; i++) {
      const [px, py] = corners[i], [dx, dy] = dirs[i], end = corners[(i + 1) % 4], t = edges[i];
      if (t) { const cx = px + dx * S / 2, cy = py + dy * S / 2; d += ` L${cx - dx * n} ${cy - dy * n} A${r} ${r} 0 1 ${t > 0 ? 1 : 0} ${cx + dx * n} ${cy + dy * n}`; }
      d += ` L${end[0]} ${end[1]}`;
    }
    return d + "Z";
  }
  const seeded = (seed) => { let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  const monName = (m) => (m.no != null ? `${m.no}. ${m.name}` : m.name);
  // 수도회 사진 = 대표 사진 + 예전 방문 사진 + 지난 교육 사진 묶음(수도회를 고른 것)
  const monPhotos = (d, m) => [
    ...(m.cover ? [{ url: `/vs/photo/cover/${m.id}` }] : []),
    ...(m.visits || []).flatMap((v) => v.photos.map((pid) => ({ url: `/vs/photo/visit/${pid}`, date: v.date }))),
    ...d.albums.filter((a) => a.monasteryId === m.id).flatMap((a) => a.photos.map((pid) => ({ url: `/vs/photo/album/${pid}`, date: a.date })))
  ];
  // 다녀온 날짜·사람: 예전 교육 일정 중 오늘까지 + 수도회 '봉사자' 칸
  const monVisited = (m) => {
    const t = todayK(), past = (m.visits || []).filter((v) => v.date <= t);
    const people = [...new Set([...past.flatMap((v) => v.people), ...String(m.volunteers || "").split(/[,·]/).map((x) => x.trim()).filter(Boolean)])];
    return { dates: past.length ? past.map((v) => v.date) : m.eduDate && m.eduDate <= t ? [m.eduDate] : [], people, next: (m.visits || []).find((v) => v.date > t)?.date || (m.eduDate > t ? m.eduDate : "") };
  };
  function puzzle(d, list, reload, animate) {
    // 조각(아래 층) + 글자(위 층, 이웃 조각의 튀어나온 부분에 가리지 않게)
    const el = h("div", { class: "vs-puzzle__pieces", role: "list", "aria-label": "수도회 퍼즐" }), labels = h("div", { class: "vs-puzzle__labels", "aria-hidden": "true" });
    const wrap = h("div", { class: "vs-puzzle" }, [el, labels]);
    const layout = () => {
      const w = wrap.clientWidth || Math.min(document.documentElement.clientWidth, 1000) - 64;
      const cols = w < 420 ? 3 : w < 760 ? 4 : 6, cell = Math.max(80, Math.min(150, Math.floor(w / (cols + 0.4))));
      const total = Math.ceil(list.length / cols) * cols, rows = total / cols, rand = seeded(`vs:${cols}:${list.length}`), sign = () => (rand() < 0.5 ? 1 : -1);
      const right = Array.from({ length: rows }, () => Array.from({ length: cols }, sign)), bottom = Array.from({ length: rows }, () => Array.from({ length: cols }, sign));
      wrap.style.setProperty("--cols", cols); wrap.style.setProperty("--cell", cell + "px");
      const kids = [], tags = [];
      for (let i = 0; i < total; i++) {
        const r = Math.floor(i / cols), c = i % cols, m = list[i];
        const edges = [r === 0 ? 0 : -bottom[r - 1][c], c === cols - 1 ? 0 : right[r][c], r === rows - 1 ? 0 : bottom[r][c], c === 0 ? 0 : -right[r][c - 1]];
        const color = !m ? "#f1f3f5" : m.state === "wait" ? "#dee2e6" : PIECE_COLORS[i % PIECE_COLORS.length];
        const style = `--rot:${((rand() - 0.5) * 5).toFixed(1)}deg;--fy:${(-cell * (0.6 + rand())).toFixed(0)}px;--delay:${animate ? Math.min(i * 0.03, 1.2).toFixed(2) : 0}s${animate ? "" : ";animation:none"}`;
        const shape = `<svg viewBox="0 0 150 150" aria-hidden="true" focusable="false"><path d="${piecePath(edges)}" fill="${color}"/></svg>`;
        if (!m) { kids.push(h("div", { class: "vs-piece is-blank", style, html: shape, "aria-hidden": "true" })); tags.push(h("span")); continue; }
        const label = monName(m);
        kids.push(h("button", { type: "button", role: "listitem", class: "vs-piece" + (m.state === "wait" ? " is-wait" : ""), style, html: shape, title: label,
          "aria-label": `${label}${m.state === "wait" ? " (대기)" : m.eduDate ? ` (${md(m.eduDate)} 다녀옴)` : ""} 자세히 보기`, onclick: () => monModal(d, m, reload) }));
        tags.push(h("span", { class: "vs-piece__t" + (m.state === "wait" ? " is-wait" : ""), style: `--delay:${animate ? (Math.min(i * 0.03, 1.2) + 0.3).toFixed(2) : 0}s${animate ? "" : ";animation:none"}` }, h("span", { text: label })));
      }
      el.replaceChildren(...kids); labels.replaceChildren(...tags);
    };
    requestAnimationFrame(layout); layout();
    let t = 0, lastW = 0;
    const ro = new ResizeObserver(() => { const w = wrap.clientWidth; if (Math.abs(w - lastW) < 8) return; lastW = w; clearTimeout(t); t = setTimeout(() => { animate = false; layout(); }, 120); });
    ro.observe(wrap);
    return wrap;
  }
  // 조각을 누르면: 수도회명 · 다녀온 날짜 · 다녀온 사람 · 사진들 (+ 자세히: 요청서의 다른 칸)
  function monModal(d, m, reload) {
    const ph = monPhotos(d, m), vis = monVisited(m);
    const body = h("div", { class: "stack vs-monm" }, [
      h("dl", { class: "vs-monm__main" }, [
        h("dt", { text: "다녀온 날짜" }), h("dd", { text: vis.dates.length ? vis.dates.map((x) => `${x} (${WD[wday(x)]})`).join(", ") : vis.next ? `아직이에요 · ${vis.next} (${WD[wday(vis.next)]}) 예정` : m.state === "wait" ? "아직 다녀오지 않았어요 (대기)" : "-" }),
        h("dt", { text: "다녀온 사람" }), h("dd", { text: vis.people.join(", ") || "-" })
      ]),
      ...(m.visits || []).filter((v) => v.date <= todayK() && (v.attend != null || v.result)).map((v) => h("section", { class: "vs-visit" }, [h("b", { text: `${md(v.date)} 교육 결과` }), v.attend != null ? h("div", { text: `참석 ${num(v.attend)}명` }) : null, v.result ? h("p", { class: "vs-pre", text: v.result }) : null])),
      h("section", { class: "stack" }, [h("b", { text: `사진 ${ph.length ? ph.length + "장" : ""}` }),
        ph.length ? h("div", { class: "vs-strip" }, ph.map((p, i) => h("div", { class: "vs-strip__item" }, photoImg(p.url, `${monName(m)} 사진 ${i + 1}`, "vs-strip__img")))) : h("p", { class: "vs-muted", text: "아직 사진이 없어요." }),
        // 사진 올리기는 2026-12-14 에 뺌 (보기만). 수도회 사진은 '교육 사진'에서 수도회를 골라 올린 묶음이 여기 보임
      ]),
      h("details", { class: "vs-monm__more" }, [h("summary", { text: "자세히" }), h("dl", { class: "vs-mon__detail" },
        [["택배주소", m.address], ["검수 날짜", m.inspectDate ? md(m.inspectDate) : ""], ["묵주 수량", m.qty != null ? num(m.qty) : ""], ["상품", m.product], ["반송 물량", m.returnQty != null ? num(m.returnQty) : ""]].flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { class: "vs-pink", text: v || "-" })])),
        C.admin ? h("div", { class: "actions" }, [btn("수도회 고치기", () => monForm(m, reload)), btn("수도회 지우기", () => askDelete(`'${monName(m)}'`, `/vs/monasteries/${m.id}`, reload), "btn--ghost btn--sm vs-del")]) : null]),
    ]);
    C.openDialog(monName(m), body);
  }
  // 교육일자순 (기본): 교육일 → 같은 날이면 그날 교육 시작 시간 → 수도회 번호 → id. 교육일·시간이 없으면 뒤로
  const eduKey = (m) => {
    const times = (m.visits || []).filter((v) => v.date === m.eduDate && v.time).map((v) => v.time).sort();
    return [m.eduDate || "9999-99-99", times[0] || "99:99", m.no ?? Infinity, m.id];
  };
  const byEduOrder = (a, b) => { const x = eduKey(a), y = eduKey(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; };
  function eduMons(d, reload) {
    const box = h("div", { class: "stack" });
    let first = !cache.monSeen; cache.monSeen = true;
    const draw = () => {
      const sort = cache.monSort || "date";
      const list = [...d.monasteries].sort(sort === "name" ? (a, b) => a.name.localeCompare(b.name, "ko") : byEduOrder);
      const run = list.filter((m) => m.state === "run").length;
      box.replaceChildren(
        h("div", { class: "vs-toolbar" }, [h("div", { class: "vs-seg" }, [["name", "가나다순"], ["date", "교육일자순"]].map(([k, label]) => h("button", { type: "button", class: "vs-seg__btn" + (k === sort ? " is-on" : ""), "aria-pressed": String(k === sort), text: label, onclick: () => { cache.monSort = k; draw(); } }))),
          h("span", { class: "vs-muted", text: `${list.length}곳 중 ${run}곳 다녀왔어요 · 대기 ${list.length - run}` })]),
        list.length ? puzzle(d, list, reload, first) : empty("수도회가 없어요.")
      );
      first = false;
    };
    draw();
    return card([head("수도회별 교육봉사", C.admin ? btn("+ 수도회 추가", () => monForm(null, reload), "btn btn--primary btn--sm") : null), box]);
  }

  /* ---------- 2. 실 ---------- */
  // 실 작업 기준 (2. 실봉사 첫 탭)
  const ruleEditBtn = (kind, text, reload) => (C.admin ? btn("고치기", () => formDialog(kind === "thread" ? "실 작업 기준 고치기" : "검수 기준 고치기", [{ key: "text", label: "안내 (줄마다 한 가지, 기준은 '1. …'처럼 번호로 시작)", type: "textarea", rows: 8, value: text, required: true }], async (v) => { await C.api(`/vs/rules/${kind}`, { method: "PUT", body: v }); C.toast("저장했어요."); reload(); })) : null);
  function ruleBox(kind, text, reload) {
    const edit = () => formDialog(kind === "thread" ? "실 작업 기준 고치기" : "검수 기준 고치기", [{ key: "text", label: "안내 (줄마다 한 가지)", type: "textarea", rows: 8, value: text, required: true }], async (v) => { await C.api(`/vs/rules/${kind}`, { method: "PUT", body: v }); C.toast("저장했어요."); reload(); });
    return h("section", { class: "vs-rule" }, [
      h("div", { class: "vs-rule__head" }, [h("b", { text: kind === "thread" ? "📌 실 작업 기준" : "📌 검수 기준" }), C.admin ? btn("고치기", edit) : null]),
      h("ul", null, text.split("\n").filter((l) => l.trim()).map((l) => h("li", { text: l })))
    ]);
  }

  function pageThread(d, sub, reload) {
    // 실 작업 기준 = 첫 탭 (다른 탭 위에 붙어 있던 기준 상자는 없앰)
    if (sub === "rule") return [ruleBox("thread", d.rule, reload)];
    return [sub === "supply" ? threadSupply(d, reload) : sub === "cut" ? threadCut(d, reload) : sub === "defect" ? threadDefect(d, reload) : board("실봉사자 소통", "thread", d.posts, reload)];
  }
  const crudForm = (path, title, fields, row, reload) => formDialog(row ? `${title} 고치기` : `${title} 추가`, fields.map((f) => ({ ...f, value: row ? row[f.key] ?? "" : f.value })), async (v) => { await C.api(row ? `${path}/${row.id}` : path, { method: row ? "PUT" : "POST", body: v }); C.toast("저장했어요."); reload(); });
  const adminActs = (path, title, fields, reload) => (C.admin ? (r) => rowActions(() => crudForm(path, title, fields, r, reload), () => askDelete(title, `${path}/${r.id}`, reload)) : null);
  const addBtn = (path, title, fields, reload) => (C.admin ? btn(`+ ${title} 추가`, () => crudForm(path, title, fields, null, reload), "btn btn--primary btn--sm") : null);
  const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  function threadSupply(d, reload) {
    const F = [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "person", label: "봉사자", required: true, max: 60 }, { key: "skeins", label: "타래 수", type: "number", required: true }, { key: "note", label: "비고", hint: "택배 / 직접 전달 등" }];
    return card([head("공급된 타래실", addBtn("/vs/supply", "공급 기록", F, reload)),
      table([{ label: "날짜", get: (r) => md(r.date) }, { label: "봉사자", get: (r) => r.person }, { label: "타래 수", cls: "vs-num", get: (r) => num(r.skeins) }, { label: "비고", get: (r) => r.note }], d.supply,
        { actions: adminActs("/vs/supply", "공급 기록", F, reload) })]);
  }
  // 개별 실봉사 (2026-12-14 요청서 p2)
  //  2026-12-15: 일반 봉사자 명단도 봉사자 | 자른실 | 남은실. 숫자는 관리자가 '명단에 숫자 보이기'를 켠 줄만, 나머지는 '-'
  //  명단 위 <안내문> = 관리자가 적는 글. 남의 줄을 누르면 '내 정보만 볼 수 있어요.😊', 내 줄은 읽기 전용 창
  //  관리자 목록: 작업현황 표, 줄을 누르면 '개별 실봉사 고치기' (자른실 = 반납 예정 / 반납 완료 합계 + 반납 이력, 실타래 = 작업중 / 총 합계 + 전달 이력)
  //  표의 자른실 = 반납 완료 합계(반납 예정이 있으면 아래 작게), 남은실 = 실타래 작업중(타래). 새 값이 아직 없는 줄은 예전 글(cut·remain)
  const TH_STATE = { work: "작업중", collect: "수거중", idle: "미진행" };
  const thNew = (r) => !!(r.cutLogs?.length || r.yarnLogs?.length || r.cutWork != null || r.yarnWork != null);
  const thCut = (r) => (r.cutLogs?.length || r.cutWork != null ? h("span", { class: "vs-th-cell" }, [`${num(r.cutDone || 0)}개`, r.cutWork != null ? h("small", { text: `반납 예정 ${num(r.cutWork)}개` }) : null]) : r.cut || "-");
  const thRemain = (r) => (r.yarnWork != null ? `${num(r.yarnWork)}타래` : thNew(r) ? "-" : r.remain || "-");
  // 진행상태 3단추 (다시 누르면 풂)
  const stateSeg = (cur) => {
    let v = cur || "";
    const box = h("div", { class: "vs-th-state", role: "group", "aria-label": "진행상태" });
    const draw = () => box.replaceChildren(...Object.entries(TH_STATE).map(([k, t]) => h("button", { type: "button", class: "vs-th-state__b" + (v === k ? " is-on" : ""), "aria-pressed": String(v === k), text: t, onclick: () => { v = v === k ? "" : k; draw(); } })));
    draw(); box.val = () => v; return box;
  };
  // 자른실 / 실타래 칸: [반납 예정·작업중 | 반납 완료·총 합계(자동)] + 이력(날짜·수) '+ … 추가'·지우기, 접기/펼치기
  //  o.ro = 읽기 전용 (봉사자 본인 창: 칸은 글로만, 추가·지우기 없음)
  const workLog = (r, o) => {
    const ro = !!o.ro;
    const work = ro ? h("output", { class: "vs-th-sum vs-th-ro", text: r?.[o.work] != null ? num(r[o.work]) : "-" }) : h("input", { class: "input", type: "number", min: "0", inputmode: "numeric", value: r?.[o.work] ?? "", "aria-label": `${o.title} ${o.workLabel} (${o.unit})` });
    const sum = h("output", { class: "vs-th-sum", "aria-label": `${o.title} ${o.done}` });
    const list = h("div", { class: "vs-th-logs" });
    const line = (l) => {
      if (ro) return Object.assign(h("div", { class: "vs-th-log vs-th-log--ro" }, [h("span", { class: "vs-th-date", text: md(l.date) }), h("span", { class: "vs-th-q" }, [h("output", { class: "vs-th-sum vs-th-ro", text: num(l.qty) }), h("span", { text: o.unit })])]), { get: () => l });
      const dt = h("input", { class: "input vs-th-dt", type: "date", value: l?.date || todayK(), "aria-label": `${o.log} 날짜` });
      const q = h("input", { class: "input", type: "number", min: "0", inputmode: "numeric", value: l?.qty ?? "", placeholder: o.unit, "aria-label": `${o.log} ${o.unit === "개" ? "개수" : "타래"}` });
      const row = h("div", { class: "vs-th-log" }, [dt, h("span", { class: "vs-th-q" }, [q, h("span", { text: o.unit })]), h("button", { type: "button", class: "btn btn--ghost btn--sm vs-del vs-th-x", text: "✕", title: "이 줄 지우기", "aria-label": `${o.log} 줄 지우기`, onclick: () => { row.remove(); upd(); } })]);
      row.get = () => ({ date: dt.value, qty: q.value.trim() }); q.addEventListener("input", upd); return row;
    };
    const rows = () => [...list.children].map((x) => x.get()).filter((x) => x.qty !== "");
    const upd = () => { sum.textContent = `${num(rows().reduce((n, x) => n + (Number(x.qty) || 0), 0))}${o.unit}`; if (tog) tog.hidden = !list.children.length; };
    let tog = null;
    for (const l of [...(r?.[o.logs] || [])].reverse()) list.append(line(l)); // 이력은 최근 날짜부터
    let open = true;
    tog = h("button", { type: "button", class: "vs-more vs-th-tog", "aria-expanded": "true", text: "접기", onclick: () => { open = !open; list.hidden = !open; tog.textContent = open ? "접기" : "펼치기"; tog.setAttribute("aria-expanded", String(open)); } });
    const box = h("div", { class: "vs-th-box" }, [
      h("div", { class: "vs-th-pair" }, [h(ro ? "div" : "label", null, [h("span", { text: o.workLabel }), h("span", { class: "vs-th-q" }, [work, h("span", { text: o.unit })])]), h("div", null, [h("span", { text: o.done }), sum])]),
      h("div", { class: "vs-th-loghead" }, [h("b", { text: o.log }), ro ? null : h("button", { type: "button", class: "btn btn--ghost btn--sm", text: `+ ${o.log} 추가`, onclick: () => { list.prepend(line(null)); open = true; list.hidden = false; tog.textContent = "접기"; upd(); list.firstChild.querySelector("input[type=number]").focus(); } }), tog]),
      list]);
    upd(); box.val = () => ({ work: ro ? "" : work.value.trim(), logs: rows() }); return box;
  };
  const TH_CUT = { title: "자른실", work: "cutWork", workLabel: "반납 예정", logs: "cutLogs", unit: "개", done: "반납 완료", log: "반납 이력" };
  const TH_YARN = { title: "실타래", work: "yarnWork", workLabel: "작업중", logs: "yarnLogs", unit: "타래", done: "총 합계", log: "전달 이력" };
  const thSec = (t, el) => h("div", { class: "vs-th-sec" }, [h("b", { class: "vs-th-sec__t", text: t }), el]);
  // 명단 위 안내문 (관리자가 적음, 비우면 봉사자에게는 안 보임)
  const thNotice = (d, reload) => (d.notice || C.admin ? h("div", { class: "vs-th-notice" + (d.notice ? "" : " is-empty") }, [
    h("b", { text: "<안내문>" }), h("p", { text: d.notice || "아직 안내문이 없어요. 봉사자 명단 위에 보일 글을 적어 주세요." }),
    C.admin ? btn(d.notice ? "안내문 고치기" : "안내문 적기", () => formDialog("개별 실봉사 안내문", [{ key: "text", label: "안내문 (비우면 안 보여요)", type: "textarea", rows: 4, max: 1000, value: d.notice || "" }], async (v) => { await C.api("/vs/thread-notice", { method: "PUT", body: v }); C.toast("저장했어요."); reload(); })) : null
  ]) : null);
  // 내 기록 (봉사자 본인, 읽기 전용)
  function myThread(r) {
    C.openDialog("개별 실봉사", h("div", { class: "stack vs-form vs-th-mine" }, [
      h("div", { class: "field" }, [h("span", { class: "field__label", text: "이름(세례명)" }), h("output", { class: "input vs-th-ro-in", text: r.person })]),
      thSec("자른실", workLog(r, { ...TH_CUT, ro: true })),
      thSec("실타래", workLog(r, { ...TH_YARN, ro: true })),
      r.note ? h("div", { class: "field" }, [h("span", { class: "field__label", text: "비고" }), h("output", { class: "input vs-th-ro-in", text: r.note })]) : null,
      h("p", { class: "vs-muted", text: "기록은 관리자가 적어요. 고칠 곳이 있으면 실봉사 담당자에게 알려 주세요." }),
      h("div", { class: "actions" }, [h("button", { type: "button", class: "btn btn--primary", text: "닫기", "data-close": true })])
    ]));
  }
  const onlyMine = () => C.openDialog("개별 실봉사", h("div", { class: "stack" }, [h("p", { class: "vs-tc-only", text: "내 정보만 볼 수 있어요.😊" }), h("div", { class: "actions" }, [h("button", { type: "button", class: "btn btn--primary", text: "닫기", "data-close": true })])]));
  function threadCut(d, reload) {
    const rows = d.status || [];
    // 봉사자 명단: 휴대폰에서도 카드로 바꾸지 않고 표 그대로 (봉사자 | 자른실 | 남은실)
    if (!C.admin) {
      const cells = (r) => r.shown ? [`${num(r.cutDone || 0)}개`, r.yarnWork != null ? `${num(r.yarnWork)}타래` : "-"] : ["-", "-"];
      return card([head("개별 실봉사"), thNotice(d, reload), rows.length ? h("table", { class: "vs-names vs-names--3" }, [
        h("thead", null, h("tr", null, ["봉사자", "자른실", "남은실"].map((t, i) => h("th", { class: i ? "vs-num" : null, text: t })))),
        h("tbody", null, rows.map((r) => h("tr", { class: "vs-tr-btn" + (r.mine ? " is-mine" : ""), tabindex: "0", role: "button", "aria-label": r.mine ? `${r.person} 내 기록 보기` : `${r.person}`, onclick: () => (r.mine ? myThread(r) : onlyMine()), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); r.mine ? myThread(r) : onlyMine(); } } }, [h("td", null, [r.person, r.mine ? h("em", { class: "vs-th-me", text: "나" }) : null]), ...cells(r).map((t) => h("td", { class: "vs-num", text: t }))])))
      ]) : empty("아직 실봉사자 명단이 없어요.")]);
    }
    const acct = (r) => { const used = new Set(rows.filter((x) => x.userId && x.id !== r?.id).map((x) => x.userId)); return [["", "계정 없이 이름만"], ...(d.teamUsers || []).filter((u) => !used.has(u.id)).map((u) => [String(u.id), `${u.name} (${u.login})`])]; };
    const old = (r) => r && !thNew(r) && (r.cut || r.remain || r.working) ? `예전 기록: ${[r.cut && `자른실 ${r.cut}`, r.remain && `남은실 ${r.remain}`, r.working && `작업중 ${r.working}`].filter(Boolean).join(" · ")} (새 값을 넣으면 표에는 새 값이 보여요)` : null;
    const form = (r) => formDialog(r ? "개별 실봉사 고치기" : "개별 실봉사 기록 추가", [
      { key: "userId", label: "계정", type: "select", options: acct(r), value: r?.userId ?? "", hint: "계정을 고르면 그 봉사자가 자기 기록을 볼 수 있어요" },
      { key: "person", label: "이름(세례명)", value: r?.person || "", max: 60, hint: "비우면 계정 이름. 예: 홍길동 미카엘" },
      ...(old(r) ? [{ key: "old", build: () => Object.assign(h("p", { class: "vs-muted vs-th-old", text: old(r) }), { val: () => null }) }] : []),
      { key: "shown", label: "명단에 숫자 보이기 (봉사자 명단에 자른실·남은실 숫자가 보여요)", type: "check", value: !!r?.shown },
      { key: "state", label: "진행상태", build: () => stateSeg(r?.state) },
      { key: "cut", build: () => thSec("자른실", workLog(r, TH_CUT)) },
      { key: "yarn", build: () => thSec("실타래", workLog(r, TH_YARN)) },
      { key: "note", label: "비고", value: r?.note || "", max: 300 }
    ], async (v) => {
      const body = { userId: v.userId, person: v.person, shown: v.shown, state: v.state, cutWork: v.cut.work, yarnWork: v.yarn.work, cutLogs: v.cut.logs, yarnLogs: v.yarn.logs, note: v.note };
      await C.api(r ? `/vs/thread-status/${r.id}` : "/vs/thread-status", { method: r ? "PUT" : "POST", body }); C.toast("저장했어요."); reload();
    });
    const move = async (r, dir) => { await act(() => C.api(`/vs/thread-status/${r.id}/move`, { method: "POST", body: { dir } })); reload(); };
    const acts = (r, i) => h("span", { class: "vs-row-act", onclick: (e) => e.stopPropagation(), onkeydown: (e) => e.stopPropagation() }, [btn("↑", () => move(r, -1), "btn--ghost btn--sm vs-mv"), btn("↓", () => move(r, 1), "btn--ghost btn--sm vs-mv"), btn("지우기", () => askDelete(`${r.person} 줄`, `/vs/thread-status/${r.id}`, reload), "btn--ghost btn--sm vs-del")].map((b, k) => (k === 0 && i === 0) || (k === 1 && i === rows.length - 1) ? (b.disabled = true, b) : b));
    return card([head("개별 실봉사", btn("+ 개별 실봉사 기록 추가", () => form(null), "btn btn--primary btn--sm")),
      thNotice(d, reload),
      h("p", { class: "vs-muted", text: "줄을 누르면 작업 정보를 고칠 수 있어요. 자른실 = 반납 완료 합계, 남은실 = 실타래 작업중. '공개' 줄만 봉사자 명단에 숫자가 보여요." }),
      table([{ label: "봉사자", get: (r) => h("span", { class: "vs-th-who" }, [r.person, r.state ? h("span", { class: `vs-th-st vs-th-st--${r.state}`, text: TH_STATE[r.state] }) : null, r.shown ? h("span", { class: "vs-th-st vs-th-st--shown", text: "공개" }) : null]) }, { label: "자른실", cls: "vs-num", get: thCut }, { label: "남은실", cls: "vs-num", get: thRemain }], rows,
        { onRow: (r) => form(r), rowLabel: (r) => `${r.person} 고치기`, empty: "아직 실봉사자 현황이 없어요.", actions: (r) => acts(r, rows.indexOf(r)) })]);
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
        h("figcaption", null, [h("b", { text: md(p.date) }), p.note ? h("span", { text: p.note }) : null, C.admin && p.src === "vs" ? rowActions(() => formDialog("불량실 사진 고치기", [{ key: "date", label: "날짜", type: "date", value: p.date, required: true }, { key: "note", label: "설명", value: p.note || "", max: 200 }], async (v) => { await C.api(`/vs/defects/${p.id}`, { method: "PUT", body: v }); C.toast("저장했어요."); reload(); }), () => askDelete("사진", `/vs/defects/${p.id}`, reload)) : null])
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
    // 검수 기준 = 첫 탭 (다른 탭 위에 붙어 있던 기준 상자는 없앰)
    const page = { rule: inspRule, need: inspNeed, cal: inspCal, result: inspResult, records: inspRecords, ship: d.ship ? inspShip : null, hand: inspHand }[sub] || inspRule;
    return [page(d, reload)];
  }
  const upcomingShifts = (d) => d.shifts.filter((x) => x.date >= todayK());
  // (1) 검수 필요 물량
  function inspNeed(d) {
    return card([head("검수 필요 물량"), h("div", { class: "vs-need" }, [
      h("section", { class: "vs-need__box is-left" }, [h("span", { class: "vs-need__cap", text: "수도회에서 보낸 완제품" }), h("span", { text: "앞으로 검수가 필요해요" }), h("b", { class: "vs-need__n", text: `${num(d.stats.left)}개` })]),
      h("section", { class: "vs-need__box is-done" }, [h("span", { class: "vs-need__cap", text: "검수 완료 묵주" }), h("span", { text: "지금까지 완료했어요" }), h("b", { class: "vs-need__n", text: `${num(d.stats.done)}개` }), h("span", { text: "덕분에 이만큼 완성했어요!💗" })])
    ]), h("p", { class: "vs-muted", text: "완료 = 검수 결과의 판매 가능 + 판매할 수 없음, 앞으로 = 결과가 아직 없는 검수 일정의 묵주 수량 + 검수하지 못한 수량" })]);
  }
  const seg = (items, cur, on) => h("div", { class: "vs-seg2", role: "tablist" }, items.map(([k, label]) => h("button", { type: "button", role: "tab", class: "vs-seg2__btn" + (k === cur ? " is-on" : ""), "aria-selected": String(k === cur), text: label, onclick: () => on(k) })));
  // (2) 검수 일정: 캘린더 보기 | 목록보기 (목록 = 모든 일정 | 내 일정)
  function inspCal(d, reload) {
    const box = h("div", { class: "stack" });
    const draw = () => {
      const view = cache.inspView || "cal", who = cache.inspWho || "all";
      const top = seg([["cal", "캘린더 보기"], ["list", "목록보기"]], view, (k) => { cache.inspView = k; draw(); });
      if (view === "cal") return box.replaceChildren(top, calendar(d, reload, { key: "insp", title: "검수 일정", shifts: true }));
      const list = upcomingShifts(d).filter((x) => who === "all" || x.people.some((p) => p.userId === C.user.id));
      box.replaceChildren(top, card([head("다가오는 검수 일정", C.admin ? btn("+ 검수 일정 만들기", () => shiftForm(null, reload, null, d), "btn btn--primary btn--sm") : null),
        seg([["all", "모든 일정"], ["mine", "내 일정"]], who, (k) => { cache.inspWho = k; draw(); }),
        list.length ? h("ul", { class: "vs-scards" }, list.map((x) => shiftCard(d, x, draw, reload))) : empty(who === "mine" ? "신청한 검수 일정이 없어요." : "다가오는 검수 일정이 없어요.")]));
    };
    draw();
    return box;
  }
  // (3) 검수 결과 기록: 진행중(결과 없음) | 완료. 결과 입력은 검수 결과 입력 목록(vs_inspectors)만
  function inspResult(d, reload) {
    const box = h("div");
    const draw = () => {
      const tab = cache.resTab || "doing";
      const list = d.shifts.filter((x) => (tab === "done" ? !!x.result : !x.result)).sort((a, b) => (a.date < b.date ? (tab === "done" ? 1 : -1) : a.date > b.date ? (tab === "done" ? -1 : 1) : 0));
      box.replaceChildren(card([head("검수 결과 기록"), h("p", { class: "vs-muted", text: d.inspector ? "검수 일정마다 결과를 입력해 주세요." : "결과 입력은 정해진 봉사자만 할 수 있어요. 기록은 모두 볼 수 있어요." }),
        seg([["doing", "진행중"], ["done", "완료"]], tab, (k) => { cache.resTab = k; draw(); }),
        list.length ? h("ul", { class: "vs-scards" }, list.map((x) => {
          const r = x.result;
          const sum = r ? h("div", { class: "vs-res" }, [
            ...(r.mons?.length ? [h("ul", { class: "vs-res__mons" }, r.mons.map((l) => h("li", null, [h("b", { text: l.mon || "-" }), ` 확인 ${num(l.checked)} · 판매 가능 ${num(l.ok)} · 판매 불가 ${num(l.bad)}`])))] : []),
            h("span", null, ["판매 가능 ", h("b", { text: num(r.ok) })]), h("span", null, ["판매 불가 ", h("b", { text: num(r.bad) })]), r.mons?.length && !r.undone ? null : h("span", null, [r.mons?.length ? "판매 여부 안 정함 " : "검수 못 함 ", h("b", { text: num(r.undone) })]),
            r.attendees ? h("span", { class: "vs-res__who", text: `참석: ${r.attendees}` }) : null,
            r.photo ? photoImg(`/vs/photo/result/${x.id}`, "검수된 제품을 둔 곳", "vs-res__photo") : null
          ]) : null;
          return shiftCard(d, x, draw, null, h("div", { class: "stack" }, [sum, d.inspector ? h("button", { type: "button", class: "vs-apply", text: r ? "결과 고치기" : "결과 입력하기", onclick: () => resultForm(d, x, reload) }) : null]));
        })) : empty(tab === "done" ? "결과를 입력한 검수 일정이 없어요." : "결과를 기다리는 검수 일정이 없어요.")]));
    };
    draw();
    return box;
  }
  // 결과 입력하기: (1) 일시 (2) 참석자 (3) 검수 수량 및 결과 = 수도회마다 한 줄 (4) 검수된 제품 둔 곳 사진
  //  한 줄 = [수도회]의 [N]개를 확인했어요 / 그중에서 [N]개는 판매 가능해요 / [N]개는 판매할 수 없어요. 판매 가능 + 판매 불가 > 확인이면 '수량을 초과했어요'(저장 막음)
  //  예전 결과(수도회 줄 없음)를 고치면 합계로 한 줄을 채워 두고 수도회만 고르게 함
  function resultForm(d, x, reload) {
    const r = x.result || {};
    const numIn = (v, label) => h("input", { class: "input vs-res-in", type: "number", inputmode: "numeric", min: "0", value: v ?? "", placeholder: "0", "aria-label": label });
    const who = h("textarea", { class: "input", rows: 2, maxlength: 500, value: r.attendees ?? x.people.map((p) => p.name).join(", ") });
    const cnt = h("span", { class: "vs-muted" });
    const file = h("input", { class: "input", type: "file", accept: "image/*" }), err = h("p", { class: "form-error", role: "alert", hidden: true });
    const n = (el) => (el.value === "" ? 0 : Number(el.value));
    const mons = [...(d.monasteries || [])].sort((a, b) => (a.no ?? 1e9) - (b.no ?? 1e9) || a.name.localeCompare(b.name, "ko"));
    const lines = h("div", { class: "vs-resl" });
    const line = (l) => {
      const sel = h("select", { class: "input vs-resl__mon", "aria-label": "수도회 선택" }, [h("option", { value: "", text: "수도회 선택" }), ...mons.map((m) => h("option", { value: String(m.id), text: monName(m) }))]);
      sel.value = l?.monasteryId != null ? String(l.monasteryId) : "";
      const ck = numIn(l?.checked, "확인한 개수"), ok = numIn(l?.ok, "판매 가능 개수"), bad = numIn(l?.bad, "판매 불가 개수");
      const over = h("p", { class: "vs-warn vs-resl__over", role: "alert", hidden: true, text: "수량을 초과했어요" });
      const del = h("button", { type: "button", class: "btn btn--ghost btn--sm vs-del", text: "줄 지우기", onclick: () => { el.remove(); upd(); } });
      const el = h("div", { class: "vs-resl__line" }, [
        h("div", { class: "vs-resl__row" }, [sel, h("span", { text: "의" }), ck, h("span", { text: "개를 확인했어요" })]), over,
        h("span", { class: "vs-resl__mid", text: "그중에서" }),
        h("label", { class: "vs-resl__row" }, [ok, h("span", { text: "개는 판매 가능해요" })]),
        h("label", { class: "vs-resl__row" }, [bad, h("span", { text: "개는 판매할 수 없어요" })]), del]);
      el.chk = () => { const o = n(ok) + n(bad) > n(ck); over.hidden = !o; return o; };
      el.get = () => ({ monasteryId: sel.value, checked: n(ck), ok: n(ok), bad: n(bad) });
      el.sel = sel;
      [ck, ok, bad].forEach((e) => e.addEventListener("input", upd));
      return el;
    };
    const upd = () => {
      const names = who.value.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
      cnt.textContent = `총 ${names.length}명`;
      const all = [...lines.children];
      all.forEach((e) => { e.chk(); e.querySelector(".vs-del").hidden = all.length < 2; });
    };
    const start = r.mons?.length ? r.mons : x.result ? [{ checked: r.target, ok: r.ok, bad: r.bad }] : [{ checked: x.qty ?? "" }];
    for (const l of start) lines.append(line(l));
    const addLine = h("button", { type: "button", class: "btn btn--ghost vs-resl__add", text: "수도회 추가하기", onclick: () => { lines.append(line(null)); upd(); lines.lastChild.querySelector("select").focus(); } });
    who.addEventListener("input", upd); upd();
    const sec = (t, kids) => h("section", { class: "vs-resf__sec" }, [h("b", { text: t }), ...kids]);
    const form = h("form", { class: "stack vs-resf", onsubmit: async (e) => {
      e.preventDefault(); upd();
      const all = [...lines.children];
      if (all.some((x) => x.chk())) { err.textContent = "수량을 초과했어요. 판매 가능과 판매 불가를 더한 수가 확인한 수보다 많지 않게 적어 주세요."; err.hidden = false; return; }
      const noMon = all.find((x) => !x.sel.value);
      if (noMon) { err.textContent = "수도회를 골라 주세요."; err.hidden = false; noMon.sel.focus(); return; }
      const sv = form.querySelector("button[type=submit]"); sv.disabled = true; err.hidden = true;
      try {
        const photo = file.files[0] ? await shrink800(file.files[0]) : undefined;
        await C.api(`/vs/shifts/${x.id}/result`, { method: "PUT", body: { attendees: who.value.trim(), lines: all.map((x) => x.get()), photo } });
        C.closeDialog(); C.toast("결과를 저장했어요."); reload();
      } catch (ex) { err.textContent = ex.message; err.hidden = false; } finally { sv.disabled = false; }
    } }, [
      sec("(1) 일시", [h("div", { text: `날짜: ${x.date} (${WD[wday(x.date)]})` }), h("div", { text: `시간: ${x.startTime ? x.startTime + (x.endTime ? `~${x.endTime}` : "") : "-"}` })]),
      sec("(2) 참석자", [h("label", { class: "field" }, [h("span", { class: "field__label", text: "이름 (쉼표로 나눠 적어요. 인원을 더하려면 이름을 이어 적어요)" }), who]), cnt]),
      sec("(3) 검수 수량 및 결과", [lines, addLine]),
      sec("(4) 검수된 제품은 여기에 뒀어요", [r.photo ? photoImg(`/vs/photo/result/${x.id}`, "지금 올라가 있는 사진", "vs-res__photo") : null, h("label", { class: "field" }, [h("span", { class: "field__label", text: r.photo ? "사진 바꾸기" : "사진 등록하기" }), file])]),
      err,
      h("div", { class: "actions" }, [h("button", { class: "btn btn--ghost", type: "button", text: "취소", "data-close": true }), h("button", { class: "btn btn--primary", type: "submit", text: "저장하기" })])
    ]);
    C.openDialog("결과 입력하기", form);
  }
  // (4) 검수 기준: <통과 기준> 첫 번호 줄, <불량 기준> 나머지 번호 줄. 항목마다 펼치기/접기, 펼치면 예시 사진
  function inspRule(d, reload) {
    const lines = d.rule.split("\n").map((l) => l.trim()).filter(Boolean);
    const items = lines.map((l, i) => ({ i, text: l, no: (l.match(/^(\d+)[.)]\s*/) || [])[1] })).filter((x) => x.no);
    const notes = lines.filter((l) => !/^\d+[.)]/.test(l));
    const photos = (no) => d.rulePhotos.filter((p) => p.item === Number(no));
    const itemEl = (x) => h("details", { class: "vs-acc" }, [
      h("summary", { class: "vs-acc__head" }, [h("b", { text: x.text }), h("span", { class: "vs-acc__tg" })]),
      h("div", { class: "vs-acc__body" }, [
        photos(x.no).length ? h("div", { class: "vs-strip" }, photos(x.no).map((p) => h("span", { class: "vs-strip__item" }, [
          photoImg(`/vs/photo/rule/${p.id}`, `${x.text} 예시 사진`, "vs-strip__img"),
          C.admin ? btn("지우기", () => askDelete("예시 사진", `/vs/rule-photos/${p.id}`, reload), "btn--ghost btn--sm vs-del") : null
        ]))) : h("p", { class: "vs-muted", text: "예시 사진이 아직 없어요." }),
        C.admin ? btn("+ 예시 사진 올리기", () => formDialog(`예시 사진 올리기 (${x.no}번)`, [{ key: "files", label: "사진", type: "file", multiple: true }], async (v) => {
          if (!v.files.length) throw new Error("사진을 골라 주세요.");
          for (const f of v.files.slice(0, 6)) await C.api("/vs/rule-photos", { method: "POST", body: { item: Number(x.no), data: await shrink800(f) } });
          C.toast("올렸어요."); reload();
        }, "올리기")) : null
      ])
    ]);
    const pass = items.slice(0, 1), fail = items.slice(1);
    return card([head("검수 기준", ruleEditBtn("inspect", d.rule, reload)), h("div", { class: "vs-crit" }, [
      h("b", { class: "vs-crit__title", text: "<완성된 제품(묵주) 검수 기준>" }),
      notes.length ? h("p", { class: "vs-muted", text: notes.join(" · ") }) : null,
      h("div", { class: "vs-crit__inner" }, [h("b", { class: "vs-crit__sub", text: "<통과 기준>" }), ...pass.map(itemEl), h("b", { class: "vs-crit__sub", text: "<불량 기준>" }), ...fail.map(itemEl)])
    ])]);
  }
  const monOpts = (d) => [["", "-"], ...d.monasteries.map((m) => [String(m.id), m.no ? `${m.no}. ${m.name}` : m.name])];
  // 수도회별 검수 기록: 수도회 | 완성(판매 가능 합계) | 반송(판매 불가 합계), [번호순 | 가나다순]
  //  봉사자는 보기만 (눌러도 아무 일 없음), 관리자 목록은 줄을 누르면 상세 창
  function inspRecords(d, reload) {
    const box = h("div");
    const draw = () => {
      const by = cache.recSort || "no";
      const rows = [...(d.monRecords || [])].sort(by === "name" ? (a, b) => a.name.localeCompare(b.name, "ko") || a.id - b.id : (a, b) => (a.no ?? 1e9) - (b.no ?? 1e9) || a.id - b.id);
      const sortBtn = (k, t) => h("button", { type: "button", class: "vs-rec-sort__b" + (by === k ? " is-on" : ""), "aria-pressed": String(by === k), text: t, onclick: () => { cache.recSort = k; draw(); } });
      box.replaceChildren(card([head("검수 기록", h("div", { class: "vs-rec-sort", role: "group", "aria-label": "순서" }, [sortBtn("no", "번호순"), sortBtn("name", "가나다순")])),
        h("p", { class: "vs-muted", text: "완성 = 검수 결과의 판매 가능, 반송 = 판매할 수 없음 (수도회별 합계)" }),
        // 휴대폰에서도 카드로 바꾸지 않고 3열 표 그대로 (수도회가 많아 한눈에 보이게)
        rows.length ? h("table", { class: "vs-names vs-names--3 vs-recs" }, [
          h("thead", null, h("tr", null, ["수도회", "완성", "반송"].map((t, i) => h("th", { class: i ? "vs-num" : null, text: t })))),
          h("tbody", null, rows.map((r) => h("tr", C.admin ? { class: "vs-tr-btn", tabindex: "0", role: "button", "aria-label": `${monName(r)} 검수 기록 자세히`, onclick: () => monRecord(r, reload), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); monRecord(r, reload); } } } : null, [h("td", { "data-label": "수도회", text: monName(r) }), h("td", { class: "vs-num", "data-label": "완성", text: `${num(r.done)}개` }), h("td", { class: "vs-num vs-bad", "data-label": "반송", text: `${num(r.back)}개` })])))
        ]) : empty("수도회가 없어요.")]));
    };
    draw();
    return box;
  }
  const copyBtn = (t, what) => h("button", { type: "button", class: "vs-copy", "aria-label": `${what} 복사`, title: `${what} 복사`, disabled: t ? null : true, onclick: async () => { try { await navigator.clipboard.writeText(t); C.toast(`${what}를 복사했어요.`); } catch { C.toast("복사하지 못했어요. 길게 눌러 직접 복사해 주세요."); } } }, svg("M9 9h10v10H9z M5 15V5h10"));
  const fold = (title, n, kids, open = false) => { const d = h("details", { class: "vs-fold" }, [h("summary", null, [h("b", { text: title }), n != null ? h("span", { class: "vs-muted", text: `${n}건` }) : null, h("span", { class: "vs-fold__tg" })]), h("div", { class: "vs-fold__body" }, kids)]); d.open = open; return d; };
  // 수도회 상세 (관리자 목록만): 담당자(직원 계정 고르기, 바로 저장) · 대표 수녀님·연락처·주소 복사 · 택배 이력 · 검수 이력 · 소통 현황(+추가하기)
  async function monRecord(r, reload) {
    const x = await act(() => C.api(`/vs/mon-record/${r.id}`));
    const again = () => { C.closeDialog(); monRecord(r, reload); };
    const mgr = h("select", { class: "input", "aria-label": "담당자" }, [h("option", { value: "", text: "고르지 않음" }), ...x.staff.map((u) => h("option", { value: String(u.id), text: u.name }))]);
    mgr.value = x.managerId != null ? String(x.managerId) : "";
    mgr.addEventListener("change", () => act(() => C.api(`/vs/mon-record/${x.id}/manager`, { method: "PUT", body: { userId: mgr.value } }), "담당자를 저장했어요."));
    const info = (label, v) => h("div", { class: "vs-mrec__f" }, [h("span", { class: "vs-mrec__l", text: label }), h("div", { class: "vs-mrec__v" }, [h("output", { class: "vs-mrec__box", text: v || "-" }), copyBtn(v, label)])]);
    const noteAdd = () => formDialog(`소통 현황 추가 (${monName(x)})`, [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "body", label: "내용", type: "textarea", rows: 3, max: 1000, required: true }], async (v) => { await C.api(`/vs/mon-record/${x.id}/notes`, { method: "POST", body: v }); C.toast("저장했어요."); again(); });
    const shipLi = (s) => h("li", null, [h("span", { class: "vs-ev__date", text: md(s.date) }), h("span", { class: `vs-dir vs-dir--${s.dir}`, text: s.dir === "in" ? "들어옴" : "나감" }), h("span", { text: [s.contents, s.qty != null ? `${num(s.qty)}` : ""].filter(Boolean).join(" ") || "-" })]);
    const inspLi = (i) => h("li", null, [h("span", { class: "vs-ev__date", text: md(i.date) }), h("span", { text: `확인 ${num(i.checked)} · 판매 가능 ${num(i.ok)} · 판매 불가 ${num(i.bad)}` }), i.src === "old" ? h("small", { class: "vs-muted", text: "직접 적은 기록" }) : null]);
    const body = h("div", { class: "stack vs-mrec" }, [
      h("div", { class: "vs-mrec__two" }, [h("div", { class: "vs-mrec__f" }, [h("span", { class: "vs-mrec__l", text: "수도회" }), h("output", { class: "vs-mrec__box", text: monName(x) })]), h("label", { class: "vs-mrec__f" }, [h("span", { class: "vs-mrec__l", text: "담당자" }), mgr])]),
      h("div", { class: "vs-mrec__two" }, [info("대표 수녀님", x.rep), info("연락처", x.phone)]),
      info("주소", x.address),
      fold("택배 이력", x.ships.length, [x.ships.length ? h("ul", { class: "vs-mrec__list" }, x.ships.map(shipLi)) : empty("택배 기록이 없어요.")]),
      fold("검수 이력", x.inspections.length, [x.inspections.length ? h("ul", { class: "vs-mrec__list" }, x.inspections.map(inspLi)) : empty("검수 기록이 없어요.")]),
      fold("소통 현황", x.notes.length, [btn("+ 추가하기", noteAdd, "btn btn--ghost btn--sm"), x.notes.length ? h("ul", { class: "vs-mrec__notes" }, x.notes.map((n) => h("li", null, [h("b", { text: `${n.date} (${WD[wday(n.date)]})` }), h("p", { text: n.body }), btn("지우기", () => C.confirmDialog("메모 지우기", "지우면 되돌릴 수 없어요.", "지우기", async () => { await C.api(`/vs/mon-notes/${n.id}`, { method: "DELETE" }); C.toast("지웠어요."); again(); }), "btn--ghost btn--sm vs-del")]))) : empty("소통 기록이 없어요.")], true),
      h("div", { class: "actions" }, [h("button", { type: "button", class: "btn btn--primary", text: "닫기", "data-close": true })])
    ]);
    C.openDialog(`${monName(x)} 검수 기록`, body);
    requestAnimationFrame(() => { const sc = body.closest(".dialog__body"); if (sc) sc.scrollTop = 0; });
  }
  // 택배 입출고: 관리자 목록 = 모든 택배 / 일반 봉사자 = 수도회에서 들어온 완성 묵주 택배만 (나간·들어온·전체 칸, 필터링, 택배 추가 없음)
  //  [캘린더 보기 | 목록보기]
  //  캘린더 = 달 이동 + [나간 택배 | 들어온 택배], 칸에 그날 건수, 날짜를 누르면 그날 택배
  //  목록보기 = [나간 택배 | 들어온 택배 | 전체] + 필터링(내용물 칩 여러 개) + 찾기(수도회·보낸 곳·내용·비고) + 날짜 오름차순·내림차순
  function inspShip(d, reload) {
    const box = h("div", { class: "stack" });
    const norm = (x) => String(x || "").normalize("NFC").replace(/\s+/g, "").toLowerCase();
    const q = h("input", { class: "input vs-shipf__q", type: "search", placeholder: "수도회·내용 찾기", "aria-label": "택배 찾기 (수도회·보낸 곳·내용·비고)", value: cache.shipQ || "", enterkeyhint: "search" });
    let listBox = null;
    const rowsOf = () => {
      const lim = !!d.ship.limited, dir = lim ? "all" : cache.shipDir || "all", chips = lim ? [] : cache.shipChips || [], w = norm(cache.shipQ), asc = cache.shipAsc === true;
      return d.ship.all.filter((r) => (dir === "all" || r.dir === dir) && (!chips.length || chips.includes(r.contents)) && (!w || [r.party, r.contents, r.note].some((x) => norm(x).includes(w))))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id) * (asc ? 1 : -1));
    };
    const drawList = () => {
      if (!listBox) return;
      const rows = rowsOf();
      listBox.replaceChildren(h("p", { class: "vs-muted vs-shipf__n", text: `${rows.length}건` }),
        table([{ label: "날짜", get: (r) => md(r.date) }, { label: "구분", get: (r) => h("span", { class: `vs-dir vs-dir--${r.dir}`, text: r.dir === "in" ? "들어온 택배" : "나간 택배" }) }, { label: "수도회·보낸 곳", get: (r) => r.party }, { label: "내용", get: (r) => r.contents }, { label: "수량", cls: "vs-num", get: (r) => num(r.qty) }, ...(d.ship.limited ? [] : [{ label: "비고", get: (r) => r.note }])], rows,
          { onRow: (r) => shipModal(d, r, reload), rowLabel: (r) => `${md(r.date)} ${r.dir === "in" ? "들어온" : "나간"} 택배 ${r.party || ""} 자세히`, empty: d.ship.all.length ? "조건에 맞는 택배가 없어요." : "택배 기록이 없어요." }));
    };
    q.addEventListener("input", () => { cache.shipQ = q.value; drawList(); });
    const draw = () => {
      const view = cache.shipView || "list";
      const top = seg([["cal", "캘린더 보기"], ["list", "목록보기"]], view, (k) => { cache.shipView = k; draw(); });
      if (view === "cal") {
        listBox = null;
        if (d.ship.limited) return box.replaceChildren(top, calendar(d, reload, { key: "ship", title: "택배 입출고", ship: true, shipDir: null, shipAdd: false }));
        const cdir = cache.shipCalDir || "out";
        return box.replaceChildren(top, seg([["out", "나간 택배"], ["in", "들어온 택배"], ["all", "전체"]], cdir, (k) => { cache.shipCalDir = k; draw(); }),
          calendar(d, reload, { key: "ship", title: "택배 입출고", ship: true, shipDir: cdir === "all" ? null : cdir, shipAdd: true }));
      }
      const open = !!cache.shipFilterOpen, chips = cache.shipChips || [], asc = cache.shipAsc === true;
      const chipBtn = (c) => h("button", { type: "button", class: "vs-chip" + (chips.includes(c) ? " is-on" : ""), "aria-pressed": String(chips.includes(c)), text: c, onclick: () => { cache.shipChips = chips.includes(c) ? chips.filter((x) => x !== c) : [...chips, c]; draw(); } });
      listBox = h("div", { class: "stack" });
      if (d.ship.limited) {
        box.replaceChildren(top, card([head("택배 입출고"), h("p", { class: "vs-muted", text: "수도회에서 들어온 완성 묵주 택배예요." }),
          h("div", { class: "vs-shipf__bar" }, [q, h("button", { type: "button", class: "vs-more vs-shipf__sort", "aria-label": asc ? "날짜 오름차순 (누르면 내림차순)" : "날짜 내림차순 (누르면 오름차순)", text: asc ? "오름차순 ↑" : "내림차순 ↓", onclick: () => { cache.shipAsc = !asc; draw(); } })]),
          listBox]));
        return drawList();
      }
      box.replaceChildren(top, card([head("택배 입출고", addBtn("/vs/ship", "택배", shipFields(d), reload)),
        seg([["out", "나간 택배"], ["in", "들어온 택배"], ["all", "전체"]], cache.shipDir || "all", (k) => { cache.shipDir = k; draw(); }),
        h("div", { class: "vs-shipf" + (open ? " is-open" : "") }, [
          h("button", { type: "button", class: "vs-shipf__tog", "aria-expanded": String(open), onclick: () => { cache.shipFilterOpen = !open; draw(); } }, [h("span", { text: chips.length ? `필터링 (${chips.length})` : "필터링" }), h("b", { text: open ? "접기" : "펼치기" })]),
          open ? h("div", { class: "vs-chips", role: "group", "aria-label": "내용물로 거르기" }, SHIP_CHIPS.map(chipBtn)) : null,
          open && chips.length ? h("button", { type: "button", class: "vs-more vs-shipf__clear", text: "모두 풀기", onclick: () => { cache.shipChips = []; draw(); } }) : null
        ]),
        h("div", { class: "vs-shipf__bar" }, [q, h("button", { type: "button", class: "vs-more vs-shipf__sort", "aria-label": asc ? "날짜 오름차순 (누르면 내림차순)" : "날짜 내림차순 (누르면 오름차순)", text: asc ? "오름차순 ↑" : "내림차순 ↓", onclick: () => { cache.shipAsc = !asc; draw(); } })]),
        listBox]));
      drawList();
    };
    draw();
    return box;
  }
  function inspHand(d, reload) {
    const F = [{ key: "date", label: "날짜", type: "date", value: todayK(), required: true }, { key: "person", label: "주고받은 사람", required: true, max: 60 }, { key: "kind", label: "구분", type: "select", options: [["give", "전달"], ["return", "반납"]], value: "give" }, { key: "item", label: "물품", required: true, max: 80 }, { key: "qty", label: "수량", type: "number", required: true }, { key: "note", label: "비고" }];
    return card([head("물품 전달·반납 수량 확인", addBtn("/vs/handovers", "전달·반납 기록", F, reload)),
      table([{ label: "날짜", get: (r) => md(r.date) }, { label: "주고받은 사람", get: (r) => r.person }, { label: "구분", get: (r) => h("span", { class: `vs-dir vs-dir--${r.kind === "give" ? "out" : "in"}`, text: r.kind === "give" ? "전달" : "반납" }) }, { label: "물품", get: (r) => r.item }, { label: "수량", cls: "vs-num", get: (r) => num(r.qty) }, { label: "비고", get: (r) => r.note }], d.handovers,
        { actions: adminActs("/vs/handovers", "전달·반납 기록", F, reload) })]);
  }

  /* ---------- 4. 소통 ---------- */
  function pageComm(d, sub, reload) {
    if (sub === "thanks") return thanksPage(d);
    if (sub === "opinion") return board("봉사자 의견 게시판", "opinion", d.opinions, reload);
    if (sub === "mon") return board("수도회 소통", "mon", d.mon, reload);
    const add = () => formDialog("공지 올리기", [{ key: "title", label: "제목", required: true, max: 120 }, { key: "body", label: "내용", type: "textarea", rows: 6 }], async (v) => { await C.api("/vs/notices", { method: "POST", body: v }); C.toast("올렸어요."); reload(); }, "올리기");
    return card([head("공지", C.admin ? btn("+ 공지 올리기", add, "btn btn--primary btn--sm") : null),
      d.notices.length ? h("ul", { class: "vs-posts" }, d.notices.map((n) => h("li", { class: "vs-post" }, [
        h("details", null, [h("summary", { class: "vs-post__head" }, [h("b", { text: n.title }), h("span", { class: "vs-muted", text: md(utcToK(n.at)) })]), n.body ? h("p", { class: "vs-pre", text: n.body }) : null,
          C.admin ? rowActions(() => formDialog("공지 고치기", [{ key: "title", label: "제목", value: n.title, required: true, max: 120 }, { key: "body", label: "내용", type: "textarea", rows: 6, value: n.body || "" }], async (v) => { await C.api(`/vs/notices/${n.id}`, { method: "PUT", body: v }); C.toast("저장했어요."); reload(); }), () => askDelete("공지", `/vs/notices/${n.id}`, reload)) : null])
      ]))) : empty("공지가 없어요.")]);
  }

  /* ---------- 감사카드 (2026-12-14 요청서 p3) ----------
     퍼즐 조각 하나 = 팀 봉사자 계정 하나 (번호 + 이름, 여러 색). 내 조각 → 내 감사카드(이미지 저장), 다른 사람 조각 → '내 카드만 볼 수 있어요.😊'
     그림은 모두 같은 그림(실타래·묵주·십자가), 사진 올리기 없음. 이미지 저장은 기기에서 PNG 로 만들어 내려받음 (서버에 저장 안 함) */
  const PZ_COLORS = ["#86c76e", "#f2b46c", "#71a9ef", "#ec7ea3", "#ad93f0", "#6fd1b2", "#f4cb4f", "#9ad16a", "#f09f65"];
  const xmlEsc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function thanksSvg(name) {
    const nm = xmlEsc(name), fs = name.length > 9 ? 30 : name.length > 6 ? 36 : 42, serif = "'Nanum Myeongjo','NanumMyeongjo','AppleMyungjo','Batang','Noto Serif KR',serif";
    const face = (x, y, s = 1) => `<circle cx="${x - 9 * s}" cy="${y - 3 * s}" r="${3.2 * s}" fill="#4a3424"/><circle cx="${x + 9 * s}" cy="${y - 3 * s}" r="${3.2 * s}" fill="#4a3424"/><path d="M${x - 7 * s} ${y + 5 * s} Q${x} ${y + 12 * s} ${x + 7 * s} ${y + 5 * s}" fill="none" stroke="#4a3424" stroke-width="${2.4 * s}" stroke-linecap="round"/><circle cx="${x - 16 * s}" cy="${y + 5 * s}" r="${4 * s}" fill="#f4a0a0" opacity=".7"/><circle cx="${x + 16 * s}" cy="${y + 5 * s}" r="${4 * s}" fill="#f4a0a0" opacity=".7"/>`;
    const beads = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return `<circle cx="${(300 + Math.cos(a) * 50).toFixed(1)}" cy="${(430 + Math.sin(a) * 50).toFixed(1)}" r="11" fill="#f6dfae" stroke="#c99a58" stroke-width="2.5"/>`; }).join("");
    const sprig = (x, y, flip) => `<g transform="translate(${x} ${y}) scale(${flip ? -1 : 1} 1)" fill="#9cc47a" stroke="#7aa35a" stroke-width="1.5"><path d="M0 40 Q6 10 22 -14" fill="none" stroke-width="2.5"/><ellipse cx="6" cy="22" rx="5" ry="10" transform="rotate(-35 6 22)"/><ellipse cx="16" cy="6" rx="5" ry="10" transform="rotate(25 16 6)"/><ellipse cx="13" cy="-8" rx="4" ry="8" transform="rotate(-30 13 -8)"/></g>`;
    const spark = (x, y) => `<g stroke="#c9b27a" stroke-width="2.5" stroke-linecap="round"><path d="M${x} ${y - 12} v8 M${x} ${y + 4} v8 M${x - 12} ${y} h8 M${x + 4} ${y} h8"/></g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 840" width="600" height="840" role="img" aria-label="${nm}님 감사카드">
<rect x="8" y="8" width="584" height="824" rx="40" fill="#fbfaf2" stroke="#dfe7c8" stroke-width="4"/>
<path d="M8 792 Q150 768 300 790 T592 780 V792 Q592 832 552 832 H48 Q8 832 8 792 Z" fill="#e3efcf"/>
<g stroke="#b9a46a" stroke-width="3" stroke-linecap="round"><path d="M300 42 v40 M286 56 h28"/><path d="M262 62 h-18 M338 62 h18 M268 48 l-10 -6 M332 48 l10 -6 M268 76 l-10 6 M332 76 l10 6"/></g>
<text x="300" y="138" text-anchor="middle" font-family="${serif}" font-size="34" font-weight="700" fill="#2f3a26">WYD 묵주 봉사자</text>
<text x="300" y="206" text-anchor="middle" font-family="${serif}" font-size="${fs}" fill="#2f3a26">${nm}님</text>
${spark(110, 192)}${spark(490, 192)}
<rect x="118" y="250" width="364" height="350" rx="28" fill="#eef5e3" stroke="#b7d297" stroke-width="3" stroke-dasharray="9 8"/>
<g transform="translate(0 -22)"><g>
<path d="M150 520 q-30 20 -18 46" fill="none" stroke="#7fb05e" stroke-width="4" stroke-linecap="round"/>
<circle cx="200" cy="470" r="58" fill="#a6d27f" stroke="#6f9f4f" stroke-width="4"/>
<g fill="none" stroke="#6f9f4f" stroke-width="3.5" stroke-linecap="round"><path d="M150 440 Q200 410 248 445"/><path d="M146 470 Q200 438 256 478"/><path d="M155 503 Q205 470 250 506"/><path d="M178 418 Q160 470 186 524"/></g>
${face(200, 478, 1)}
</g>
<g>${beads}<circle cx="300" cy="430" r="34" fill="#f8e6c3" stroke="#c99a58" stroke-width="2.5"/>${face(300, 432, 0.9)}
<path d="M300 492 v22" stroke="#c99a58" stroke-width="3"/><circle cx="300" cy="500" r="6" fill="#f6dfae" stroke="#c99a58" stroke-width="2"/>
<path d="M293 514 h14 v12 h12 v12 h-12 v26 h-14 v-26 h-12 v-12 h12 z" fill="#f2c27f" stroke="#b98340" stroke-width="2.5" stroke-linejoin="round"/></g>
<g transform="rotate(10 410 470)"><path d="M394 392 h32 a6 6 0 0 1 6 6 v34 h34 a6 6 0 0 1 6 6 v30 a6 6 0 0 1 -6 6 h-34 v66 a6 6 0 0 1 -6 6 h-32 a6 6 0 0 1 -6 -6 v-66 h-34 a6 6 0 0 1 -6 -6 v-30 a6 6 0 0 1 6 -6 h34 v-34 a6 6 0 0 1 6 -6 z" fill="#f0bd7a" stroke="#b98340" stroke-width="4" stroke-linejoin="round"/>${face(410, 456, 1)}</g></g>
${sprig(92, 672, false)}${sprig(508, 672, true)}
<text x="300" y="690" text-anchor="middle" font-family="${serif}" font-size="31" fill="#3a4430">아름다운 나눔과</text>
<text x="300" y="736" text-anchor="middle" font-family="${serif}" font-size="31" fill="#3a4430">실천에 감사드립니다.</text>
</svg>`;
  }
  async function saveThanks(name) {
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(thanksSvg(name));
    await img.decode();
    const cv = document.createElement("canvas"); cv.width = 1200; cv.height = 1680;
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    if (!blob) throw new Error("이미지를 만들지 못했어요.");
    const a = h("a", { href: URL.createObjectURL(blob), download: `감사카드_${name}.png` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function thanksCard(name, canSave) {
    const pic = h("div", { class: "vs-tcard" }); pic.innerHTML = thanksSvg(name);
    const save = canSave ? h("button", { type: "button", class: "btn btn--primary", text: "이미지 저장하기", onclick: async () => { save.disabled = true; try { await saveThanks(name); C.toast("이미지를 저장했어요."); } catch (e) { C.toast(e.message || "저장하지 못했어요."); } finally { save.disabled = false; } } }) : null;
    C.openDialog(canSave ? "내 감사카드" : "감사카드 예시", h("div", { class: "stack vs-tcard-wrap" }, [pic, h("div", { class: "actions" }, [h("button", { type: "button", class: "btn btn--ghost", text: "닫기", "data-close": true }), save])]));
  }
  function thanksPage(d) {
    const box = h("div");
    const draw = () => { box.replaceChildren(thanksBody(d, draw)); };
    draw(); return box;
  }
  function thanksBody(d, redraw) {
    const list = d.thanks || [], asc = cache.thanksAsc !== false;
    const rows = asc ? list : [...list].reverse();
    const only = () => C.openDialog("감사카드", h("div", { class: "stack" }, [h("p", { class: "vs-tc-only", text: "내 카드만 볼 수 있어요.😊" }), h("div", { class: "actions" }, [h("button", { type: "button", class: "btn btn--primary", text: "닫기", "data-close": true })])]));
    const piece = (t) => { const mine = t.id === C.user.id;
      return h("button", { type: "button", class: "vs-pz" + (mine ? " is-mine" : ""), style: `--pz:${PZ_COLORS[(t.no - 1) % PZ_COLORS.length]}`, "aria-label": `${t.no}. ${t.name}${mine ? " (내 카드)" : ""}`, onclick: () => (mine ? thanksCard(t.name, true) : only()) },
        [h("b", { text: `${t.no}.` }), h("span", { text: t.name }), mine ? h("em", { text: "내 카드" }) : null]); };
    return card([head("감사카드", h("span", { class: "vs-row-act" }, [btn("예시 보기", () => thanksCard("홍길동", false), "btn--ghost btn--sm"), btn(asc ? "오름차순 ↑" : "내림차순 ↓", () => { cache.thanksAsc = !asc; redraw(); }, "btn--ghost btn--sm vs-tc-sort")])),
      h("p", { class: "vs-muted", text: "봉사자 한 분이 퍼즐 한 조각이에요. 내 조각을 누르면 감사카드를 볼 수 있어요." }),
      list.length ? h("div", { class: "vs-pz-grid" }, rows.map(piece)) : empty("아직 봉사자가 없어요.")]);
  }

  const PAGES = { home: pageHome, edu: pageEdu, thread: pageThread, inspect: pageInspect, comm: pageComm };
  window.VSite = { render, reset: () => { cache = {}; seq++; } };
})();

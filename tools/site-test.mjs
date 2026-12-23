#!/usr/bin/env node
// 직원용·봉사자용 주소 나누기 검사 (server/site.mjs)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteConfig, siteOf, siteBlock, hostOf } from "../server/site.mjs";
const cfg = siteConfig({});
assert.deepEqual([cfg.staff, cfg.vol], [["wyd-rosary-staff.vercel.app"], ["pschedule.vercel.app"]]);
// X-Forwarded-Host 가 Host 보다 먼저, 포트·대소문자·여러 값 정리
assert.equal(siteOf({ host: "1-2-3-4.sslip.io", "x-forwarded-host": "pschedule.vercel.app" }, cfg), "vol");
assert.equal(siteOf({ "x-forwarded-host": "WYD-Rosary-Staff.vercel.app:443, other" }, cfg), "staff");
assert.equal(hostOf({ "x-forwarded-host": ["pschedule.vercel.app"] }), "pschedule.vercel.app");
for (const host of ["localhost:8787", "127.0.0.1", "1-2-3-4.sslip.io", "pschedule-git-main-x.vercel.app", ""]) assert.equal(siteOf({ host }, cfg), "", host);
// 계정: 직원(volunteer 0) / 봉사자(volunteer 1)
const staff = { volunteer: 0 }, vol = { volunteer: 1 };
for (const [s, u] of [["vol", staff], ["staff", vol]]) {
  const b = siteBlock(s, u);
  assert.equal(b.code, "wrong_site");
  assert.deepEqual(Object.keys(b).sort(), ["code", "error"]); // 다른 쪽 주소를 알려 주지 않음
  assert.doesNotMatch(b.error, /https?:|vercel|직원|봉사자/);
}
for (const [s, u] of [["vol", vol], ["staff", staff], ["", staff], ["", vol]]) assert.equal(siteBlock(s, u), null, `${s}/${u.volunteer}`);
// 환경 변수로 바꾸기 (쉼표로 여러 개)
const c2 = siteConfig({ STAFF_HOSTS: "a.example, b.example", VOL_HOSTS: "v.example" });
assert.equal(siteOf({ host: "b.example" }, c2), "staff");
assert.equal(siteOf({ host: "pschedule.vercel.app" }, c2), "");
// 화면 파일(누구나 받음)에 직원 주소가 없어야 함
for (const f of ["app.js", "vsite.js", "rooms.js", "vol-accounts.js", "sw.js", "index.html", "styles.css", "manifest.webmanifest", "manifest-staff.webmanifest"]) assert.ok(!readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8").includes(cfg.staff[0]), f);
console.log("주소 나누기 검사 통과");

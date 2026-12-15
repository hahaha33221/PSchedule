#!/usr/bin/env node
// 직원용·봉사자용 주소 나누기 검사 (server/site.mjs)
import assert from "node:assert/strict";
import { siteConfig, siteOf, siteBlock, hostOf } from "../server/site.mjs";
const cfg = siteConfig({});
assert.deepEqual([cfg.staff, cfg.vol, cfg.staffUrl, cfg.volUrl], [["wyd-rosary-staff.vercel.app"], ["pschedule.vercel.app"], "https://wyd-rosary-staff.vercel.app", "https://pschedule.vercel.app"]);
// X-Forwarded-Host 가 Host 보다 먼저, 포트·대소문자·여러 값 정리
assert.equal(siteOf({ host: "1-2-3-4.sslip.io", "x-forwarded-host": "pschedule.vercel.app" }, cfg), "vol");
assert.equal(siteOf({ "x-forwarded-host": "WYD-Rosary-Staff.vercel.app:443, other" }, cfg), "staff");
assert.equal(hostOf({ "x-forwarded-host": ["pschedule.vercel.app"] }), "pschedule.vercel.app");
for (const host of ["localhost:8787", "127.0.0.1", "1-2-3-4.sslip.io", "pschedule-git-main-x.vercel.app", ""]) assert.equal(siteOf({ host }, cfg), "", host);
// 계정: 직원(volunteer 0) / 봉사자(volunteer 1)
const staff = { volunteer: 0 }, vol = { volunteer: 1 };
assert.equal(siteBlock("vol", staff, cfg).code, "wrong_site");
assert.equal(siteBlock("vol", staff, cfg).url, "https://wyd-rosary-staff.vercel.app");
assert.match(siteBlock("vol", staff, cfg).error, /직원 계정은 직원용 주소\(https:\/\/wyd-rosary-staff\.vercel\.app\)/);
assert.equal(siteBlock("staff", vol, cfg).url, "https://pschedule.vercel.app");
for (const [s, u] of [["vol", vol], ["staff", staff], ["", staff], ["", vol]]) assert.equal(siteBlock(s, u, cfg), null, `${s}/${u.volunteer}`);
// 환경 변수로 바꾸기 (쉼표로 여러 개)
const c2 = siteConfig({ STAFF_HOSTS: "a.example, b.example", VOL_HOSTS: "v.example" });
assert.equal(siteOf({ host: "b.example" }, c2), "staff");
assert.equal(siteOf({ host: "pschedule.vercel.app" }, c2), "");
assert.equal(c2.staffUrl, "https://a.example");
console.log("주소 나누기 검사 통과");

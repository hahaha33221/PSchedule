// 직원용 주소와 봉사자용 주소 나누기 (2026-12-16, 같은 Vercel 프로젝트에 주소 두 개)
//  직원 주소(STAFF_HOSTS)에는 직원 계정만, 봉사자 주소(VOL_HOSTS)에는 봉사자 계정만 로그인·API 를 씀.
//  그 밖의 주소(localhost, VPS 직접 주소, Vercel 미리보기 주소 등)는 제한 없음.
//  사이트는 X-Forwarded-Host(Vercel → nginx 가 그대로 넘김)로 판단하고, 없으면 Host.
//  VPS 주소로 직접 부르면 이 머리글을 꾸밀 수 있으므로 이것은 계정·비밀번호 위에 더한 칸막이일 뿐 (보안 경계 아님)
const list = (v, def) => String(v ?? def).split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

export function siteConfig(env = process.env) {
  const staff = list(env.STAFF_HOSTS, "wyd-rosary-staff.vercel.app"), vol = list(env.VOL_HOSTS, "pschedule.vercel.app");
  return { staff, vol, staffUrl: staff[0] ? `https://${staff[0]}` : "", volUrl: vol[0] ? `https://${vol[0]}` : "" };
}

// 요청 머리글 → 'staff' | 'vol' | '' (제한 없음)
export function hostOf(headers) {
  const raw = headers["x-forwarded-host"] || headers.host || "";
  return String(Array.isArray(raw) ? raw[0] : raw).split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
}
export function siteOf(headers, cfg) {
  const host = hostOf(headers);
  if (!host) return "";
  if (cfg.staff.includes(host)) return "staff";
  if (cfg.vol.includes(host)) return "vol";
  return "";
}

// 이 주소에서 이 계정을 쓸 수 있는지. 안 되면 { code: 'wrong_site', error, url, need } (need = 맞는 사이트)
export function siteBlock(site, user, cfg) {
  if (!site || !user) return null;
  const staffAcct = !user.volunteer;
  if (site === "vol" && staffAcct) return { code: "wrong_site", need: "staff", url: cfg.staffUrl, error: `직원 계정은 직원용 주소(${cfg.staffUrl})에서 로그인해 주세요.` };
  if (site === "staff" && !staffAcct) return { code: "wrong_site", need: "vol", url: cfg.volUrl, error: `봉사자 계정은 봉사자용 주소(${cfg.volUrl})에서 로그인해 주세요.` };
  return null;
}

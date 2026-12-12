#!/usr/bin/env python3
"""(현숙)수도회명별 자료 정리 엑셀 → 수도회 JSON (봉사자 사이트 개편 '수도회별 교육봉사')

    python3 -I tools/mon-xlsx-to-json.py "<엑셀 파일>" > /tmp/mon.json
    node server/admin.mjs vs-mon-import --dry < /tmp/mon.json     # 기존 수도회와 비교만

시트 '현숙': 수도회마다 두 줄 (첫 줄 No · 수도회명 · 교육날짜 · 배당물량 · 자른실 · 십자가 · 봉사자 · 추가물품 발송여부 · 묵주 · 상품 · 반송,
둘째 줄 담당 수녀님 · 연락처 · 주소). 담당 수녀님 이름·연락처는 읽지 않음 — 둘째 줄은 주소 칸(F)만, 수도회명 칸은 첫 줄만 쓰고
'sr'·'수녀님'·'/' 뒤와 끝에 붙은 짧은 이름(한글 1~3자, 회·원·관구·괄호로 끝나지 않는 것)은 버림.
"""
import json
import re
import sys
from datetime import date, datetime

import openpyxl


def name_of(cell):
    s = str(cell or "").split("\n")[0]
    s = re.split(r"(?i)\bsr\.?|수녀님|/", s)[0].strip()
    parts = s.split()
    if len(parts) > 1 and re.fullmatch(r"[가-힣]{1,3}", parts[-1]) and not re.search(r"(회|원|관구|수도회|\))$", parts[-1]):
        parts = parts[:-1]
    return " ".join(parts)


def day_of(v):
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    m = re.search(r"(\d{4})[-./](\d{1,2})[-./](\d{1,2})", str(v or ""))
    return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}" if m else ""


def num(v):
    m = re.fullmatch(r"\s*(\d+)(\.0+)?\s*", str(v)) if v is not None else None
    return int(m.group(1)) if m else None


def text(v):
    return re.sub(r"\s+", " ", str(v or "")).strip()


def main():
    ws = openpyxl.load_workbook(sys.argv[1], data_only=True, read_only=True)["현숙"]
    rows = [list(r) + [None] * 21 for r in ws.iter_rows(values_only=True)]
    out = []
    for i, r in enumerate(rows):
        if i == 0 or num(r[0]) is None:
            continue
        nxt = rows[i + 1] if i + 1 < len(rows) and num(rows[i + 1][0]) is None else [None] * 21
        out.append({
            "no": num(r[0]), "name": name_of(r[1]), "eduDate": day_of(r[3]), "alloc": num(r[4]), "thread": num(r[5]), "cross": num(r[6]),
            "volunteers": text(r[7]), "extra": text(r[8]), "rosary": num(r[10]), "product": text(r[11]), "returnQty": num(r[12]),
            "address": text(nxt[5]),
        })
    json.dump({"rows": out}, sys.stdout, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

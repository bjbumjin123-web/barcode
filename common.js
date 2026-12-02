// LOT 스캐너 공통 모듈 (여러 화면이 함께 사용) - 메뉴/접속 정보/도우미를 여기서 한 번만 관리합니다.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

export const SUPABASE_URL = "https://siwaynipvwtwuoobyarp.supabase.co";
export const SUPABASE_KEY = "sb_publishable_lEKhT8TYzo368Hxfd0E8-Q_D9JEyO9Z";
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

// ★ 메뉴는 여기만 고치면 모든 화면에 반영됩니다. (id 는 각 화면이 renderNavbar 에 넘기는 값)
export const MENU = [
    { id: "index",    href: "index.html",    label: "📸 스캔" },
    { id: "scanview", href: "scanview.html", label: "🕒 기록조회" },
    { id: "round",    href: "round.html",    label: "📋 실사현황" },
    { id: "report",   href: "report.html",   label: "📈 비교보고서" },
    // ↓ round.html(실사현황)이 진행률+차이를 합친 화면입니다. 확인이 끝나면 아래 두 줄을 지우세요.
    { id: "progress", href: "progress.html", label: "📋 진행률" },
    { id: "diff",     href: "diff.html",     label: "⚖️ 차이" },
    { id: "history",  href: "history.html",  label: "📅 이력조회" },
    { id: "status",   href: "status.html",   label: "📊 갱신현황" },
];

// 현재 화면(currentId)을 뺀 메뉴 링크를 .navbar 안에 그림
export function renderNavbar(currentId, selector = ".navbar") {
    const el = document.querySelector(selector);
    if (!el) return;
    el.innerHTML = MENU.filter(m => m.id !== currentId).map(m => `<a href="${m.href}">${m.label}</a>`).join("");
}

export const DEPARTMENTS = ["1F(가공생산)", "2F(검사/포장)", "미분류", "영업", "외주", "자재", "주조", "청우"];

// ★ 실사에서 제외할 품목 (품번으로 비교) - 여기만 고치면 실사현황/차이조회/모니터에 모두 반영됩니다.
//   품번 끝의 쉼표·공백, 대소문자 차이는 무시합니다. (예: "ALDC12.1" 과 "ALDC12.1," 은 같은 품번으로 봄)
export const EXCLUDE_ITEMS = ["ALDC12.1"];   // INGOT
const _normItem = s => (s === null || s === undefined ? "" : s.toString()).trim().replace(/[,\s]+$/, "").toUpperCase();
const _excludeSet = new Set(EXCLUDE_ITEMS.map(_normItem));
export const isExcludedItem = r => !!r && _excludeSet.has(_normItem(r.item_no));

// ★ 1F·청우처럼 한 LOT 을 나눠 작업하는 부서에서, 입력한 합계가 전산수량에 못 미칠 때
//   true  : 아직 미확인으로 본다(합계가 전산수량 이상이 될 때까지)
//   false : 입력이 한 번이라도 있으면 확인됨으로 본다 ('분할 진행'은 참고용으로만 따로 보여줌)
export const SPLIT_PENDING = false;

// ===== 부서 수동 변경 (dept_override) =====
// 부서는 원래 창고·비고(MES)에서 자동 분류되지만, 잘못 분류된 LOT은 표에서 직접 바꿀 수 있다.
// 바꾼 값은 과거 재고 스냅샷(stock)을 고치는 게 아니라 별도 표 dept_override(LOT별 1행)에 저장한다.
// 그래서 과거 스냅샷은 그대로 두고, 화면에서만 바뀐 부서로 보인다. '자동'으로 되돌리면 행을 지워 원래 분류로 돌아간다.
// dept_override 표가 없어도 웹에서 바로 바꿀 수 있다 (브라우저에 저장). SQL(dept_override.sql)을 실행하면 공유 저장으로 바뀐다.
const _deptOverrides = new Map();
export let deptOverrideUnavailable = false; // Supabase dept_override 표를 못 쓰면 true (그래도 브라우저 저장은 된다)
export let deptOverrideLocalOnly = false; // 이 브라우저(localStorage)에만 저장된 변경이 있으면 true
// SQL을 실행하지 않아도 웹에서 바로 바꿀 수 있게, Supabase 표가 없을 때는 브라우저(localStorage)에 저장한다.
// 나중에 SQL을 실행하면 localStorage에 있던 변경이 자동으로 Supabase로 옮겨가 공유된다.
const _LS_KEY = "dept_override_local";
const _loadLocal = () => { try { const o = JSON.parse(localStorage.getItem(_LS_KEY) || "{}"); return (o && typeof o === "object") ? o : {}; } catch (e) { return {}; } };
const _saveLocal = o => { try { localStorage.setItem(_LS_KEY, JSON.stringify(o)); } catch (e) { /* 저장 공간 없음 등은 무시 */ } };
export const deptOverrideOf = r => (r && r.lot_no && _deptOverrides.has(r.lot_no)) ? _deptOverrides.get(r.lot_no) : null;
export const deptOverrideCount = () => _deptOverrides.size;
export async function loadDeptOverrides() {
    let supabaseOk = false;
    try {
        // dept_override 조회가 끝나지 않으면 화면 전체가 '불러오는 중'에 멈추므로 8초 타임아웃을 둔다.
        // 타임아웃/표 없음이면 부서 수동변경 없이 계속 진행한다.
        const q = sb.from("dept_override").select("lot_no,department");
        const { data, error } = await Promise.race([q, new Promise((_, rej) => setTimeout(() => rej(new Error("dept_override timeout")), 8000))]);
        if (error) throw error;
        _deptOverrides.clear();
        (data || []).forEach(r => { if (r.lot_no && r.department) _deptOverrides.set(r.lot_no, r.department); });
        deptOverrideUnavailable = false;
        supabaseOk = true;
    } catch (e) {
        console.error("dept_override 조회 실패(부서 수동변경 없이 계속)", e);
        deptOverrideUnavailable = true;
    }
    // 브라우저에 저장된 변경을 합친다 (이 브라우저에서 바꾼 값이 우선).
    const local = _loadLocal();
    const localKeys = Object.keys(local).filter(k => local[k]);
    localKeys.forEach(k => _deptOverrides.set(k, local[k]));
    if (supabaseOk && localKeys.length) {
        // SQL을 실행한 뒤면 localStorage 변경을 Supabase로 옮기고 localStorage를 비운다 (공유되게).
        try {
            const results = await Promise.all(localKeys.map(async k => {
                const { error } = await sb.from("dept_override").upsert({ lot_no: k, department: local[k], updated_at: kstNow() }, { onConflict: "lot_no" });
                return { k, ok: !error };
            }));
            const remaining = { ...local };
            results.forEach(r => { if (r.ok) delete remaining[r.k]; });
            _saveLocal(remaining);
            deptOverrideLocalOnly = Object.keys(remaining).length > 0;
        } catch (e) { deptOverrideLocalOnly = true; }
    } else {
        deptOverrideLocalOnly = localKeys.length > 0;
    }
}
export async function saveDeptOverride(lotNo, dept) {
    const local = _loadLocal();
    const saveLocal = () => {
        if (!dept) delete local[lotNo]; else local[lotNo] = dept;
        _saveLocal(local);
        if (!dept) _deptOverrides.delete(lotNo); else _deptOverrides.set(lotNo, dept);
        deptOverrideLocalOnly = Object.keys(local).length > 0;
    };
    if (deptOverrideUnavailable) { saveLocal(); return { ok: true, local: true }; }
    try {
        if (!dept) {
            const { error } = await sb.from("dept_override").delete().eq("lot_no", lotNo);
            if (error) throw error;
            _deptOverrides.delete(lotNo);
        } else {
            const { error } = await sb.from("dept_override").upsert({ lot_no: lotNo, department: dept, updated_at: kstNow() }, { onConflict: "lot_no" });
            if (error) throw error;
            _deptOverrides.set(lotNo, dept);
        }
        delete local[lotNo]; _saveLocal(local);
        deptOverrideLocalOnly = Object.keys(local).length > 0;
        return { ok: true };
    } catch (e) {
        // Supabase 저장이 안 돼도 웹에서는 바꿀 수 있게 브라우저에 저장한다 (이 브라우저에서만 보인다).
        console.error("dept_override 저장 실패(브라우저에만 저장)", e);
        deptOverrideUnavailable = true;
        saveLocal();
        return { ok: true, local: true };
    }
}
// 부서 셀: 원래 부서(자동) + 바뀐 부서(수동) 중 화면에 쓸 값. 수동 변경이 있으면 수동 값을 쓴다.
export const deptOf = r => deptOverrideOf(r) || ((r && r.department) || "");

export const WAIT_DEPT = "대기 품목";

// 부서 묶음 기준: 외주구분이 '청우'면 원래 부서가 1F여도 '청우'로 묶는다 (1F(가공생산) (청우) = 청우).
// 그 외는 부서 + 외주구분으로 묶는다 (예: 1F(가공생산) (자체)).
export const deptGroupKey = r => {
    const sub = (r && r.subcontract_type) || "";
    if (sub === "청우") return "청우";
    const d = effDept(r);
    if (d === WAIT_DEPT) return WAIT_DEPT; // 대기 품목은 외주구분(자체/없음)과 관계없이 하나로 묶는다
    return sub ? d + " (" + sub + ")" : d;
};
// 부서 표시 순서: 1F, 2F, 미분류, 영업, 외주, 자재, 주조, 청우, 대기 품목 순. 목록에 없는 값은 뒤에 가나다 순.
export const DEPT_GROUP_ORDER = ["1F(가공생산)", "2F(검사/포장)", "미분류", "영업", "외주", "자재", "주조", "청우", WAIT_DEPT];
export const deptGroupOrder = k => {
    // 키가 "1F(가공생산) (자체)"처럼 외주구분 접미사가 붙어도 앞부분 부서명으로 순서를 정한다.
    const base = String(k || "").split(" (")[0];
    const i = DEPT_GROUP_ORDER.indexOf(base);
    return i >= 0 ? i : DEPT_GROUP_ORDER.length;
};

// 부서별 건수 요약: 지금 표의 행을 부서(+외주구분 자체/청우)별로 묶어 "1F(가공생산) (자체) 92건 · ..."처럼 만든다.
// 화면 위쪽 요약과 엑셀 '확인' 시트에 같은 문자열을 넣어, 웹 건수와 다운로드 건수를 바로 비교할 수 있게 한다.
export function deptSummaryText(list) {
    const m = new Map();
    (list || []).forEach(r => {
        const k = deptGroupKey(r);
        m.set(k, (m.get(k) || 0) + 1);
    });
    return Array.from(m.entries()).sort((a, b) => deptGroupOrder(a[0]) - deptGroupOrder(b[0]) || a[0].localeCompare(b[0], "ko")).map(([k, n]) => `${k} ${n}건`).join(" · ") || "없음";
}

// ★ 품명에 "_대기" 가 들어간 품목은 원래 부서에서 빼고 "대기 품목" 이라는 별도 부서로 따로 모아서 봅니다.
// (수동 부서 변경이 있으면 그 값을 먼저 쓴다.)
export const isWaitingItem = r => !!r && (r.item_name === null || r.item_name === undefined ? "" : r.item_name.toString()).indexOf("_대기") >= 0;
export const effDept = r => deptOverrideOf(r) || (isWaitingItem(r) ? WAIT_DEPT : ((r && r.department) || ""));
export const DEPARTMENTS_W = DEPARTMENTS.concat([WAIT_DEPT]);

// 부서 변경 셀: <select>로 '자동(원래 부서)' 또는 부서를 고른다. 수동 변경된 행은 ✎ 표시가 붙는다.
// 사용법: 표 셀에 deptSelectHtml(r) + 외주구분을 넣고, render 뒤 bindDeptSelects(()=>render())를 부른다.
// 저장 실패(표 없음/권한) 시 안내하고 원래대로 되돌린다. 과거 스냅샷은 건드리지 않는다.
export function deptSelectHtml(r) {
    const auto = (r && r.department) || "";
    const ov = deptOverrideOf(r);
    const opts = `<option value="">자동: ${esc(auto || "(없음)")}</option>` + DEPARTMENTS_W.map(d => `<option value="${esc(d)}"${ov === d ? " selected" : ""}>${esc(d)}</option>`).join("");
    return `<select class="dept-sel" data-lot="${esc(r.lot_no || "")}" title="부서 변경 (자동으로 되돌리면 원래 분류)">${opts}</select>${ov ? ' <span title="수동으로 바꾼 부서">✎</span>' : ""}`;
}
export function bindDeptSelects(onSaved) {
    document.querySelectorAll(".dept-sel").forEach(sel => {
        sel.onchange = async () => {
            const lot = sel.dataset.lot, dept = sel.value || null;
            const res = await saveDeptOverride(lot, dept);
            if (!res.ok) {
                alert("부서 변경을 저장하지 못했습니다. 다시 시도해 주세요.");
                if (onSaved) onSaved();
                return;
            }
            if (onSaved) onSaved();
        };
    });
}

// 여러 부서를 체크로 골라서 합쳐 보는 선택창 (기존 <select> 를 숨기고 그 자리에 버튼을 만듦)
//  - 아무것도 체크하지 않으면 전체 부서. picker.has(부서명) 으로 지금 선택에 포함되는지 확인.
export function makeDeptPicker(sel, depts, onChange, opt = {}){
    const allLabel = opt.allLabel || "전체 부서", unit = opt.unit || "부서";
    let items = depts.slice();
    if (!document.getElementById("dept-pick-style")){
        const st = document.createElement("style"); st.id = "dept-pick-style";
        st.textContent = ".dept-pick-btn{padding:2px 6px;background:#1c1c1c;color:#eee;border:1px solid #444;border-radius:4px;font-size:11px;letter-spacing:-0.3px;white-space:nowrap;flex:0 0 auto;cursor:pointer;font-weight:normal;}" +
            ".dept-pick-btn.active{background:#0b3d5c;color:#fff;border-color:#4fc3ff;}" +
            ".dept-pick-panel{position:fixed;z-index:9999;background:#1c1c1c;border:1px solid #4fc3ff;border-radius:8px;padding:6px 4px;max-height:70vh;overflow:auto;min-width:170px;box-shadow:0 6px 20px rgba(0,0,0,.6);}" +
            ".dept-pick-panel label{display:flex;align-items:center;gap:8px;padding:7px 12px;font-size:14px;color:#eee;cursor:pointer;white-space:nowrap;}" +
            ".dept-pick-panel label:hover{background:#262e37;}.dept-pick-panel input{width:18px;height:18px;}" +
            ".dept-pick-panel .sep{border-top:1px solid #444;margin-top:4px;padding-top:9px;color:#ffb84d;font-weight:bold;}" +
            ".dept-pick-search{position:sticky;top:0;z-index:2;width:100%;box-sizing:border-box;padding:7px 10px;margin:0 0 4px;background:#111;color:#eee;border:1px solid #444;border-radius:6px;font-size:13px;}" +
            ".dept-pick-foot{display:flex;gap:6px;padding:6px 4px 2px;border-top:1px solid #333;margin-top:4px;}" +
            ".dept-pick-foot button{flex:1;padding:6px;background:#222;color:#eee;border:1px solid #444;border-radius:6px;font-size:12px;cursor:pointer;}" +
            ".ft-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 8px;}" +
            ".ft-chips .ft-label{font-size:12px;color:#888;}" +
            ".ft-chip{padding:5px 10px;background:#1c1c1c;color:#eee;border:1px solid #444;border-radius:999px;font-size:12px;cursor:pointer;}" +
            ".ft-chip.active{background:#0b3d5c;border-color:#4fc3ff;color:#fff;font-weight:bold;}";
        document.head.appendChild(st);
    }
    sel.style.display = "none";
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "dept-pick-btn";
    sel.parentNode.insertBefore(btn, sel);
    const panel = document.createElement("div");
    panel.className = "dept-pick-panel"; panel.style.display = "none";
    document.body.appendChild(panel);
    // 엑셀식 필터 팝업: 위에 값 검색창, (전체) + 값별 체크박스, 아래에 선택 해제/닫기.
    // 검색은 목록만 좁히고 이미 고른 선택은 유지한다 (검색어에 가려진 값도 선택 해제되지 않음).
    const searchEl = document.createElement("input");
    searchEl.type = "text"; searchEl.className = "dept-pick-search"; searchEl.placeholder = "값 검색...";
    searchEl.setAttribute("aria-label", "값 검색");
    const listEl = document.createElement("div");
    const footEl = document.createElement("div"); footEl.className = "dept-pick-foot";
    const clearBtn = document.createElement("button"); clearBtn.type = "button"; clearBtn.textContent = "선택 해제";
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.textContent = "닫기";
    footEl.append(clearBtn, closeBtn);
    panel.append(searchEl, listEl, footEl);
    let query = "";
    searchEl.addEventListener("input", () => { query = searchEl.value.trim().toLowerCase(); buildList(); });
    searchEl.addEventListener("click", e => e.stopPropagation());
    clearBtn.addEventListener("click", e => { e.stopPropagation(); chosen.clear(); label(); buildList(); onChange(); });
    closeBtn.addEventListener("click", e => { e.stopPropagation(); panel.style.display = "none"; });
    const chosen = new Set();
    let countsFn = opt.counts || null; // () => Map(값 -> 건수). 있으면 건수를 표시하고 0건(선택된 값 제외)은 목록에서 숨긴다.
    const getCounts = () => { try { return countsFn ? countsFn() : null; } catch(e){ console.error("필터 건수 계산 실패", e); return null; } };
    const label = () => { btn.textContent = (chosen.size === 0 ? allLabel : chosen.size === 1 ? Array.from(chosen)[0] : chosen.size + "개 " + unit) + " ▾"; };
    const buildList = () => {
        const q = query;
        const counts = getCounts();
        const countOf = d => { if (!counts) return null; if (counts instanceof Map) return counts.get(d) || 0; return counts[d] || 0; };
        const shown = items.filter(d => {
            if (q && d.toString().toLowerCase().indexOf(q) < 0) return false;
            const n = countOf(d);
            return n === null || n > 0 || chosen.has(d); // 0건은 숨김 (단, 이미 고른 값은 해제할 수 있게 남김)
        });
        listEl.innerHTML = `<label><input type="checkbox" data-all${chosen.size === 0 ? " checked" : ""}> (전체)</label>` +
            shown.map(d => { const n = countOf(d); return `<label${d === WAIT_DEPT ? ' class="sep"' : ""}><input type="checkbox" value="${esc(d)}"${chosen.has(d) ? " checked" : ""}> ${esc(d)}${n === null ? "" : " (" + n + ")"}</label>`; }).join("") +
            (items.length && !shown.length ? `<div style="padding:8px 12px;color:#888;font-size:13px;">${counts ? "조건에 맞는 값이 없습니다." : "검색 결과가 없습니다."}</div>` : "");
        listEl.querySelectorAll("input").forEach(cb => {
            cb.onchange = () => {
                if (cb.hasAttribute("data-all")) chosen.clear();
                else if (cb.checked) chosen.add(cb.value); else chosen.delete(cb.value);
                label(); buildList(); onChange();
            };
        });
    };
    const build = buildList;
    btn.onclick = e => {
        e.stopPropagation();
        if (panel.style.display !== "none"){ panel.style.display = "none"; return; }
        buildList();
        const r = btn.getBoundingClientRect();
        panel.style.left = Math.max(4, Math.min(r.left, window.innerWidth - 200)) + "px";
        panel.style.top = (r.bottom + 4) + "px";
        panel.style.display = "block";
        searchEl.focus();
    };
    document.addEventListener("click", e => { if (!panel.contains(e.target) && e.target !== btn) panel.style.display = "none"; });
    label();
    const sync = () => { label(); buildList(); onChange(); };
    return { has: d => chosen.size === 0 || chosen.has(d), size: () => chosen.size, values: () => Array.from(chosen),
        setItems: list => { items = list.slice(); if (panel.style.display !== "none") build(); },
        setCounts: fn => { countsFn = fn; },
        toggle: d => { if (chosen.has(d)) chosen.delete(d); else chosen.add(d); sync(); },
        clear: () => { chosen.clear(); sync(); } };
}

// d.data() 형태로 읽을 수 있게 감싸는 도우미 (기존 코드 호환용)
export const wrap = r => ({ id: r.id, data: () => r });

// Supabase 는 한 번에 1000행까지만 주므로 나눠서 전부 가져옴
export async function fetchAll(build) {
    const out = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await build().order("id").range(from, from + 999);
        if (error) throw error;
        data.forEach(r => out.push(wrap(r)));
        if (data.length < 1000) break;
    }
    return out;
}

export function esc(s) {
    if (s === null || s === undefined) return "";
    return s.toString().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// 한국시간 'YYYY-MM-DD HH:MM:SS' (스케줄러가 저장하는 시각 형식과 동일)
export function kstNow() {
    const p = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());
    return p.replace("T", " ");
}
export const todayKST = () => kstNow().slice(0, 10);

// ===== 실사 회차(날짜) 도우미: 진행률 / 기록조회 / 차이조회가 함께 사용 =====
// 하루(1회) 기준: 한국시간 07:00 ~ 다음날 06:59 를 한 회차로 봄 -> 07:00 이전이면 전날 날짜가 '회차 날짜'
export const ROUND_START_HOUR = 7;
export function roundDateKST() {
    const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });
    return fmt.format(new Date(Date.now() - ROUND_START_HOUR * 3600 * 1000));
}
const _utc = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export function addDays(dateStr, n) {
    return new Date(_utc(dateStr) + n * 86400000).toISOString().slice(0, 10);
}
export function relDayText(date, today = roundDateKST()) {
    const n = Math.round((_utc(today) - _utc(date)) / 86400000);
    return n === 0 ? "오늘" : n === 1 ? "어제" : n > 0 ? `${n}일 전` : `${-n}일 후`;
}

// 실사 기록이 있는 날짜 목록 (최근 순). 오늘 회차는 기록이 없어도 항상 맨 위에 포함.
// 날짜별 건수는 Supabase 뷰 scan_date_counts 에서 가져오고, 뷰가 없으면 scan_log 에서 직접 집계(최근 14일)함.
export async function loadScanDates(days = 365) {
    const today = roundDateKST();
    let list = [];
    try {
        const { data, error } = await sb.from("scan_date_counts").select("*").gte("scan_date", addDays(today, -days));
        if (error) throw error;
        list = (data || []).map(r => ({ date: r.scan_date, scans: Number(r.scans) || 0, entries: Number(r.entries) || 0, lots: Number(r.lots) || 0, entryLots: Number(r.entry_lots) || 0, lastAt: r.last_at || "" }));
    } catch (e) {
        console.error("scan_date_counts 조회 실패 → scan_log 에서 직접 집계(최근 14일)", e);
        try {
            const snap = await fetchAll(() => sb.from("scan_log").select("scan_date,lot_no,actual_qty,scanned_at").gte("scan_date", addDays(today, -14)));
            const m = {};
            snap.forEach(d => {
                const r = d.data(); if (!r.scan_date) return;
                const x = m[r.scan_date] || (m[r.scan_date] = { date: r.scan_date, scans: 0, entries: 0, lotSet: new Set(), entrySet: new Set(), lastAt: "" });
                x.scans++; x.lotSet.add(r.lot_no);
                if (r.actual_qty !== null && r.actual_qty !== undefined) { x.entries++; x.entrySet.add(r.lot_no); }
                if ((r.scanned_at || "") > x.lastAt) x.lastAt = r.scanned_at;
            });
            list = Object.values(m).map(x => ({ date: x.date, scans: x.scans, entries: x.entries, lots: x.lotSet.size, entryLots: x.entrySet.size, lastAt: x.lastAt }));
        } catch (e2) { console.error(e2); }
    }
    if (!list.some(x => x.date === today)) list.push({ date: today, scans: 0, entries: 0, lots: 0, entryLots: 0, lastAt: "" });
    list.sort((a, b) => (a.date < b.date ? 1 : -1));
    return list;
}

// 날짜 선택: '년·월' 선택창 + '일' 선택창 두 단계로 나눠서 보여줌 (기록이 쌓여도 목록이 길어지지 않게)
// - 화면들은 기존처럼 sel(일 선택창)의 value / change 이벤트만 쓰면 됨. 년·월 선택창은 이 함수가 sel 바로 앞에 한 번만 만들어 재사용함.
// - 년·월을 바꾸면 그 달의 가장 최근 날짜가 선택되고 sel 에 change 이벤트가 발생함 (화면이 알아서 다시 조회).
// - 기록 없는 날짜는 숨김(오늘/선택한 날짜는 유지).
// mode: "entry"(수량 입력 건수 기준 - 진행률/차이조회) / "scan"(스캔 횟수 기준 - 기록조회)
export function fillDateSelect(sel, dates, selected, mode = "entry") {
    const today = roundDateKST();
    const list = dates.slice();
    if (selected && !list.some(x => x.date === selected)) list.push({ date: selected, scans: 0, entries: 0, lots: 0, entryLots: 0, lastAt: "" });
    list.sort((a, b) => (a.date < b.date ? 1 : -1));
    const items = [];
    list.forEach(x => {
        const n = mode === "scan" ? x.scans : x.entries, lots = mode === "scan" ? x.lots : x.entryLots;
        if (!n && x.date !== today && x.date !== selected) return;   // 기록 없는 날짜는 숨김
        items.push({ date: x.date, n, lots });
    });
    sel._dateItems = { items, mode, today };

    let msel = sel._monthSel;
    if (!msel) {
        msel = document.createElement("select");
        msel.id = (sel.id || "date") + "Month";
        msel.title = "년·월";
        sel.parentNode.insertBefore(msel, sel);
        sel._monthSel = msel;
        msel.addEventListener("change", () => { fillDayOptions(sel, msel.value); sel.dispatchEvent(new Event("change")); });
    }
    msel.innerHTML = "";
    const seen = new Set();
    items.forEach(it => {
        const ym = it.date.slice(0, 7);
        if (seen.has(ym)) return;
        seen.add(ym);
        const o = document.createElement("option");
        o.value = ym;
        o.textContent = `${ym.slice(0, 4)}년 ${+ym.slice(5, 7)}월`;
        msel.appendChild(o);
    });
    const target = selected || today, ym = target.slice(0, 7);
    msel.value = seen.has(ym) ? ym : (msel.options.length ? msel.options[0].value : "");
    fillDayOptions(sel, msel.value, target);
}
function fillDayOptions(sel, ym, pick) {
    const { items, mode, today } = sel._dateItems;
    sel.innerHTML = "";
    items.filter(it => it.date.slice(0, 7) === ym).forEach(it => {
        const o = document.createElement("option");
        o.value = it.date;
        o.textContent = `${it.date.slice(5)} (${relDayText(it.date, today)}) · ` + (it.n ? (mode === "scan" ? `스캔 ${it.n}회` : `입력 ${it.n}건`) + ` · LOT ${it.lots}개` : "기록 없음");
        sel.appendChild(o);
    });
    if (pick && Array.from(sel.options).some(o => o.value === pick)) sel.value = pick;
    else if (sel.options.length) sel.selectedIndex = 0;
}

// 선택한 회차에 맞는 재고를 가져옴: 그 날짜(upload_date)의 재고 중 가장 최근 실행분.
// 그 날짜 재고가 없으면 가장 가까운 이전 날짜 재고를 쓰고(exact=false), 아무것도 없으면 uploadDate=null (재고는 100일 지나면 삭제됨)
export async function loadStockForRound(date, runPick = "last") {
    // runPick: "last"(그날 마지막 저장분, 기본) / "first"(그날 첫 저장분 = 아침 재고) / 저장 시각 문자열(그 시각의 저장분)
    const { data: top, error } = await sb.from("stock").select("upload_date").lte("upload_date", date).order("upload_date", { ascending: false }).limit(1);
    if (error) throw error;
    if (!top || !top.length) return { uploadDate: null, runAt: "", exact: false, rows: [], byLot: {}, runs: [] };
    const uploadDate = top[0].upload_date;
    const snap = await fetchAll(() => sb.from("stock").select("*").eq("upload_date", uploadDate));
    const key = r => r.run_at || r.uploaded_at || "";
    const byLot = {};   // LOT 별로 그날 가장 최근 실행값
    snap.forEach(d => { const r = d.data(), ex = byLot[r.lot_no]; if (!ex || key(r) > key(ex)) byLot[r.lot_no] = r; });
    const cnt = {}; snap.forEach(d => { const k = key(d.data()); if (k) cnt[k] = (cnt[k] || 0) + 1; });
    const runs = Object.keys(cnt).sort().map(k => ({ key: k, n: cnt[k] }));   // 그날 재고를 저장한 시각 목록(오래된 순)
    let runAt = "";
    if (runs.length){
        if (runPick === "first") runAt = runs[0].key;
        else if (runPick !== "last" && cnt[runPick]) runAt = runPick;
        else runAt = runs[runs.length - 1].key;
    }
    let rows;
    if (runAt){ const m = {}; snap.forEach(d => { const r = d.data(); if (key(r) === runAt) m[r.lot_no] = r; }); rows = Object.values(m); }
    else rows = Object.values(byLot);
    return { uploadDate, runAt, exact: uploadDate === date, rows, byLot, runs };
}

// ===== 미확인 LOT 의 다음 날 수량·상태 변동 (읽기 전용 비교) =====
// 원칙: 과거 스냅샷은 절대 수정하지 않는다. 이 도우미들은 SELECT만 하고,
// 기준일 스냅샷과 "그다음 날짜" 스냅샷을 비교해 표시용으로만 쓴다.
// 기준일 이후의 변화만 보여주고, 기준일 자체의 과거 데이터는 손대지 않는다.
// 다음 날 재고가 그 날짜에 정확히 없으면 비교하지 않는다 (이전 날짜로 대체하지 않음).
export async function loadStockExact(date, runPick = "last") {
    const { data: top, error } = await sb.from("stock").select("upload_date").eq("upload_date", date).limit(1);
    if (error) throw error;
    if (!top || !top.length) return { uploadDate: null, runAt: "", exact: false, rows: [], byLot: {}, runs: [] };
    const snap = await fetchAll(() => sb.from("stock").select("*").eq("upload_date", date));
    const key = r => r.run_at || r.uploaded_at || "";
    const byLot = {};
    snap.forEach(d => { const r = d.data(), ex = byLot[r.lot_no]; if (!ex || key(r) > key(ex)) byLot[r.lot_no] = r; });
    const cnt = {}; snap.forEach(d => { const k = key(d.data()); if (k) cnt[k] = (cnt[k] || 0) + 1; });
    const runs = Object.keys(cnt).sort().map(k => ({ key: k, n: cnt[k] }));
    let runAt = "";
    if (runs.length){
        if (runPick === "first") runAt = runs[0].key;
        else if (runPick !== "last" && cnt[runPick]) runAt = runPick;
        else runAt = runs[runs.length - 1].key;
    }
    let rows;
    if (runAt){ const m = {}; snap.forEach(d => { const r = d.data(); if (key(r) === runAt) m[r.lot_no] = r; }); rows = Object.values(m); }
    else rows = Object.values(byLot);
    return { uploadDate: date, runAt, exact: true, rows, byLot, runs };
}

export async function loadLatestStock() {
    // 가장 최근 upload_date의 마지막 실행분. 기준일 이후의 최신 상태를 보여주는 비교 대상이다.
    // 과거 스냅샷을 수정하지 않고 SELECT만 한다.
    const { data: top, error } = await sb.from("stock").select("upload_date").order("upload_date", { ascending: false }).limit(1);
    if (error) throw error;
    if (!top || !top.length) return { uploadDate: null, runAt: "", exact: false, rows: [], byLot: {}, runs: [] };
    return loadStockExact(top[0].upload_date, "last");
}

export function stockStatusKey(r) {
    if (!r) return "";
    const a = (r.lot_status || "").toString().trim(), b = (r.lot_substatus || "").toString().trim();
    return a ? (b && b !== a ? a + " / " + b : a) : (b || "");
}
const _qtyNum = v => (v === null || v === undefined || v === "" || !isFinite(Number(v))) ? null : Number(v);
// 기준 행(prev)과 다음 날 행(next)을 비교. 변화가 없으면 null.
// disappeared: 다음 날 목록에서 아예 사라진 경우 (전량 소진/이동 등으로 재고에 없음).
export function qtyChangeOf(prev, next) {
    if (!prev) return null;
    const prevQty = _qtyNum(prev.qty);
    const prevStatus = stockStatusKey(prev);
    if (!next) return { prevQty, nextQty: null, diff: prevQty === null ? null : -prevQty, disappeared: true, statusChanged: false, prevStatus, nextStatus: "" };
    const nextQty = _qtyNum(next.qty);
    const nextStatus = stockStatusKey(next);
    const diff = (prevQty !== null && nextQty !== null) ? nextQty - prevQty : null;
    const statusChanged = prevStatus !== nextStatus;
    if (diff === 0 && !statusChanged) return null;
    if (diff === null && !statusChanged) return null;
    return { prevQty, nextQty, diff, disappeared: false, statusChanged, prevStatus, nextStatus };
}
// 기준 행 목록과 다음 날 스냅샷(loadStockExact 결과)으로 변동 맵을 만든다.
// 다음 날 스냅샷이 정확히 없으면 빈 맵을 돌려준다 (이전 날짜로 대체하지 않음).
export function buildQtyChangeMap(prevRows, nextInfo) {
    const map = new Map();
    if (!nextInfo || !nextInfo.exact || !nextInfo.rows) return { map, hasNext: false };
    const nextByLot = {};
    nextInfo.rows.forEach(r => { nextByLot[r.lot_no] = r; });
    (prevRows || []).forEach(prev => {
        const ch = qtyChangeOf(prev, nextByLot[prev.lot_no] || null);
        if (ch) map.set(prev.lot_no, ch);
    });
    return { map, hasNext: true };
}
export function qtyChangeText(ch) {
    if (!ch) return "-";
    const f = v => (v === null || v === undefined) ? "-" : v.toLocaleString("ko-KR");
    if (ch.disappeared) return `사라짐 (${f(ch.prevQty)} → -)`;
    const diffTxt = (ch.diff === null || ch.diff === 0) ? "" : ` (${ch.diff > 0 ? "+" : ""}${f(ch.diff)})`;
    let t = `${f(ch.prevQty)} → ${f(ch.nextQty)}${diffTxt}`;
    if (ch.statusChanged) t += ` · 상태: ${ch.prevStatus || "-"} → ${ch.nextStatus || "-"}`;
    return t;
}

// ===== LOT상태 유형 필터 =====
// 표에 보이는 LOT상태는 lot_status와 lot_substatus를 합친 값이다.
// 예: lot_status="창고이동", lot_substatus="불출" → "창고이동 / 불출".
// 유형 필터는 그 둘을 각각의 토큰으로 나눠서, "불출"만 골라도 "창고이동 / 불출" 행이 나오게 한다.
// 기준은 기준일(표의 LOT상태)이며, 다음 날 변동 상태는 포함하지 않는다.
export function lotStatusTokens(r) {
    const out = [];
    [r && r.lot_status, r && r.lot_substatus].forEach(v => {
        const s = (v === null || v === undefined ? "" : v.toString()).trim();
        if (s && !out.includes(s)) out.push(s);
    });
    return out;
}
export function matchesTypePick(r, typePick) {
    if (!typePick || typePick.size() === 0) return true;
    const toks = lotStatusTokens(r);
    return toks.length > 0 && toks.some(t => typePick.has(t));
}

// 화면 위에 보여줄 '비교한 재고' 안내 문구 (⚠️ 로 시작하면 경고)
export function stockInfoText(date, st) {
    if (!st || !st.uploadDate) return "⚠️ 이 날짜에 비교할 재고가 없습니다 (재고는 100일이 지나면 삭제됩니다)";
    const at = (st.runAt || st.uploadDate).slice(5, 16);
    return st.exact ? `📦 비교한 재고: ${at} 실행분` : `⚠️ ${date} 재고가 없어 ${at} 실행분과 비교합니다`;
}

// ===== 엑셀식 머리말 필터 =====
// 표 머리말(▾ 버튼)을 누르면 뜨는 팝업. 엑셀과 같은 동작: 값 검색, (모두 선택), 값별 체크박스(중복 선택),
// 0건인 값은 숨김(단 이미 고른 값은 해제할 수 있게 남김), 확인을 눌러야만 적용되고 취소/바깥 클릭은 버린다.
// selected: null = 전체, Set = 고른 값만 (빈 Set = 해당 없음). onApply에는 같은 규칙으로 돌려준다.
// 값 목록은 지금 보고 있는 탭(표) 기준이라, 다른 탭의 값은 안 뜰 수 있다. 그럴 때는 팝업 안에 안내가 뜬다.
// 수량 같은 숫자는 체크박스가 아니라 범위 팝업(openRangeFilter)을 쓴다.
let _hfPopup = null, _hfOnDocClick = null;
function ensureHfStyle() {
    if (document.getElementById("hf-style")) return;
    const st = document.createElement("style"); st.id = "hf-style";
    st.textContent = ".hf-btn{margin-left:4px;padding:2px 6px;background:#1c1c1c;color:#eee;border:1px solid #444;border-radius:4px;font-size:11px;cursor:pointer;font-weight:normal;}" +
        ".hf-btn.active{background:#0b3d5c;color:#fff;border-color:#4fc3ff;}" +
        ".hf-popup{position:fixed;z-index:9999;background:#1c1c1c;border:1px solid #4fc3ff;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.6);min-width:220px;max-width:min(320px,92vw);padding:8px;box-sizing:border-box;}" +
        ".hf-title{font-size:13px;font-weight:bold;color:#fff;margin-bottom:6px;}" +
        ".hf-note{font-size:12px;color:#888;margin-bottom:6px;}" +
        ".hf-search{width:100%;box-sizing:border-box;padding:7px 10px;margin-bottom:6px;background:#111;color:#eee;border:1px solid #444;border-radius:6px;font-size:13px;}" +
        ".hf-list{max-height:46vh;overflow:auto;}" +
        ".hf-list label{display:flex;align-items:center;gap:8px;padding:6px 8px;font-size:13px;color:#eee;cursor:pointer;white-space:nowrap;}" +
        ".hf-list label:hover{background:#262e37;}.hf-list input{width:17px;height:17px;}" +
        ".hf-foot{display:flex;gap:6px;margin-top:8px;}" +
        ".hf-foot button{flex:1;padding:7px;background:#222;color:#eee;border:1px solid #444;border-radius:6px;font-size:12px;cursor:pointer;}" +
        ".hf-foot button.primary{background:#4fc3ff;color:#111;border-color:#4fc3ff;font-weight:bold;}" +
        ".hf-range{display:flex;gap:6px;align-items:center;margin-bottom:6px;}" +
        ".hf-range input{flex:1;min-width:0;box-sizing:border-box;padding:7px 8px;background:#111;color:#eee;border:1px solid #444;border-radius:6px;font-size:13px;}";
    document.head.appendChild(st);
}
function placeHfPopup(anchor, pop) {
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(4, Math.min(r.left, window.innerWidth - pop.offsetWidth - 4)) + "px";
    const below = r.bottom + 4;
    pop.style.top = (below + pop.offsetHeight > window.innerHeight && r.top - pop.offsetHeight - 4 > 0 ? Math.max(4, r.top - pop.offsetHeight - 4) : below) + "px";
}
function armHfPopup(pop) {
    _hfPopup = pop;
    _hfOnDocClick = () => closeHeaderFilter();
    setTimeout(() => document.addEventListener("click", _hfOnDocClick), 0);
    document.addEventListener("keydown", function escKey(e) { if (e.key === "Escape") { closeHeaderFilter(); document.removeEventListener("keydown", escKey); } });
}
export function closeHeaderFilter() {
    if (_hfPopup) { _hfPopup.remove(); _hfPopup = null; }
    if (_hfOnDocClick) { document.removeEventListener("click", _hfOnDocClick); _hfOnDocClick = null; }
}
export function closeRangeFilter() { closeHeaderFilter(); }
export function passRange(range, value) {
    if (!range) return true;
    if (value === null || value === undefined || value === "" || isNaN(Number(value))) return false;
    const v = Number(value);
    if (range.min !== null && range.min !== undefined && v < range.min) return false;
    if (range.max !== null && range.max !== undefined && v > range.max) return false;
    return true;
}
export function rangeText(range) {
    if (!range) return "";
    const lo = range.min !== null && range.min !== undefined ? range.min + " 이상" : "";
    const hi = range.max !== null && range.max !== undefined ? range.max + " 이하" : "";
    return [lo, hi].filter(Boolean).join(" · ");
}
// 수량 범위 팝업: 최소/최대 숫자 입력. 비워 두면 제한 없음. 둘 다 비우면 전체. 최소>최대면 서로 바꾼다.
export function openRangeFilter(anchor, cfg) {
    closeHeaderFilter();
    ensureHfStyle();
    const cur = cfg.value || null;
    const pop = document.createElement("div"); pop.className = "hf-popup";
    pop.innerHTML = `<div class="hf-title">${esc(cfg.title || "범위 필터")}</div>` +
        `<div class="hf-note">숫자 범위입니다. 비워 두면 제한이 없습니다.</div>` +
        `<div class="hf-range"><input type="number" class="hf-min" placeholder="최소" aria-label="최소" value="${cur && cur.min !== null && cur.min !== undefined ? esc(cur.min) : ""}"><span>~</span><input type="number" class="hf-max" placeholder="최대" aria-label="최대" value="${cur && cur.max !== null && cur.max !== undefined ? esc(cur.max) : ""}"></div>` +
        `<div class="hf-foot"><button type="button" data-act="clear">해제</button><button type="button" data-act="cancel">취소</button><button type="button" class="primary" data-act="ok">확인</button></div>`;
    const minEl = pop.querySelector(".hf-min"), maxEl = pop.querySelector(".hf-max");
    pop.querySelectorAll("input").forEach(el => el.addEventListener("click", e => e.stopPropagation()));
    pop.querySelector('[data-act="clear"]').onclick = () => { closeHeaderFilter(); cfg.onApply(null); };
    pop.querySelector('[data-act="cancel"]').onclick = () => closeHeaderFilter();
    pop.querySelector('[data-act="ok"]').onclick = () => {
        let mn = minEl.value === "" ? null : Number(minEl.value);
        let mx = maxEl.value === "" ? null : Number(maxEl.value);
        if (mn === null && mx === null) { closeHeaderFilter(); cfg.onApply(null); return; }
        if (mn !== null && mx !== null && mn > mx) { const t = mn; mn = mx; mx = t; }
        closeHeaderFilter(); cfg.onApply({ min: mn, max: mx });
    };
    pop.addEventListener("click", e => e.stopPropagation());
    document.body.appendChild(pop);
    placeHfPopup(anchor, pop);
    armHfPopup(pop);
}
export function openHeaderFilter(anchor, cfg) {
    closeHeaderFilter();
    ensureHfStyle();
    const values = (cfg.values || []).slice();
    const allValues = values.map(v => v.value);
    const draft = cfg.selected === null || cfg.selected === undefined ? new Set(allValues) : new Set(cfg.selected);
    let query = "";
    const pop = document.createElement("div"); pop.className = "hf-popup";
    pop.innerHTML = `<div class="hf-title">${esc(cfg.title || "필터")}</div>` +
        `<div class="hf-note">지금 표에 있는 값만 표시합니다 (0건 숨김).</div>` +
        `<input type="text" class="hf-search" placeholder="값 검색..." aria-label="값 검색">` +
        `<div class="hf-list"></div>` +
        `<div class="hf-foot"><button type="button" class="primary">확인</button><button type="button">취소</button></div>`;
    const searchEl = pop.querySelector(".hf-search"), listEl = pop.querySelector(".hf-list");
    const [okBtn, cancelBtn] = pop.querySelectorAll(".hf-foot button");
    const build = () => {
        const q = query;
        const shown = values.filter(v => !q || v.value.toString().toLowerCase().indexOf(q) >= 0);
        const allChecked = allValues.length > 0 && allValues.every(v => draft.has(v));
        listEl.innerHTML = `<label><input type="checkbox" data-all${allChecked ? " checked" : ""}> (모두 선택)</label>` +
            shown.map(v => `<label><input type="checkbox" value="${esc(v.value)}"${draft.has(v.value) ? " checked" : ""}> ${esc(v.value)} (${v.count})</label>`).join("") +
            (!values.length ? `<div style="padding:8px;color:#888;font-size:13px;">지금 표에는 값이 없습니다. 다른 탭을 보거나 머리말 필터를 초기화해 보세요.</div>` :
                (!shown.length ? `<div style="padding:8px;color:#888;font-size:13px;">검색 결과가 없습니다.</div>` : ""));
        listEl.querySelectorAll("input").forEach(cb => {
            cb.onchange = () => {
                if (cb.hasAttribute("data-all")) { if (cb.checked) allValues.forEach(v => draft.add(v)); else draft.clear(); }
                else if (cb.checked) draft.add(cb.value); else draft.delete(cb.value);
                build();
            };
        });
    };
    searchEl.addEventListener("input", () => { query = searchEl.value.trim().toLowerCase(); build(); });
    searchEl.addEventListener("click", e => e.stopPropagation());
    okBtn.onclick = () => { const sel = draft.size >= allValues.length ? null : new Set(draft); closeHeaderFilter(); cfg.onApply(sel); };
    cancelBtn.onclick = () => closeHeaderFilter();
    pop.addEventListener("click", e => e.stopPropagation());
    document.body.appendChild(pop);
    build();
    placeHfPopup(anchor, pop);
    searchEl.focus();
    armHfPopup(pop);
}

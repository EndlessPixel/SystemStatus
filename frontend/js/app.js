/* SystemStatus 前端入口：调度中枢
 * 数据源：后端 WebSocket /api/ws（每秒推送完整快照）
 * 降级：WebSocket 不可用时回退到 /api/data 轮询
 *
 * 渲染策略：每个模块「结构只构建一次」，后续更新只改文本/进度条宽度/图表数据。
 */

import {
    $, el, lang, charts, refs, lastSnap, built,
    setConnOk, setLastSnap, setBuilt, setAutoCollapsed, setWebUiCfg,
    t,
} from './core.js';
import { applyI18n, initControls, applyBackground, setAppDeps } from './i18n.js';
import { buildBasic, updateBasic } from './panel-basic.js';
import { buildCpu, updateCpu, renderCpuCharts } from './panel-cpu.js';
import { buildMemory, updateMemory, renderMemCharts } from './panel-memory.js';
import { buildDisk, updateDisk, renderDiskCharts } from './panel-disk.js';
import { buildGpu, updateGpu, renderGpuCharts } from './panel-gpu.js';
import { buildSensors, updateSensors } from './panel-sensors.js';
import { buildDocker, updateDocker } from './panel-docker.js';
import { buildNetwork, updateNetwork, renderNetCharts, renderNicChart } from './panel-network.js';
import { buildProcess, updateProcess } from './panel-process.js';
import { buildAbout, updateAbout } from './panel-about.js';
import { buildApiDocs, updateApiDocs } from './panel-api.js';

/* ============ 快照渲染调度 ============ */
export function firstRender(snap) {
    setLastSnap(snap);
    // 重建 DOM 前先销毁旧图表实例：否则启动时序里 rAF 抢先用空快照创建的实例
    // 会绑定在即将被 innerHTML="" 移除的节点上，导致图表只剩空框、数据进不去。
    Object.values(charts).forEach((c) => { try { c && c.dispose(); } catch (e) {} });
    for (const k in charts) delete charts[k];
    buildBasic(); buildCpu(); buildMemory(); buildDisk(); buildGpu(); buildSensors(); buildDocker(); buildNetwork(); buildProcess(); buildAbout(); buildApiDocs();
    updateAll(snap);
    // 基础信息模块默认可见（无图表）；其余模块的图表在「首次激活」时再 init
}
export function updateAll(snap) {
    setLastSnap(snap);
    updateBasic(snap); updateCpu(snap); updateMemory(snap); updateDisk(snap); updateGpu(snap); updateSensors(snap); updateDocker(snap); updateNetwork(snap); updateProcess(snap); updateAbout(); updateApiDocs();
}
// 某模块被激活（可见）时，渲染其图表（此时容器尺寸正确）
export function activateCharts(section) {
    // 首屏数据尚未到达时不要创建图表：否则会生成只有空框的实例，
    // 紧接着又被 firstRender 的 DOM 重建变成孤儿。
    if (!lastSnap) return;
    switch (section) {
        case "cpu":     renderCpuCharts(lastSnap); break;
        case "memory":  renderMemCharts(lastSnap); break;
        case "gpu":     renderGpuCharts(lastSnap); break;
        case "network": renderNetCharts(lastSnap); break;
        case "disk":    renderDiskCharts(lastSnap); break;
    }
}

/* ============ 连接状态 ============ */
// 记录当前连接状态：切换语言时 applyI18n 会把 #status-text 重置回「连接中…」，
// 需在 i18n 刷新后用当前状态重新渲染，否则会一直卡在「连接中…」。
export function setStatus(ok) {
    setConnOk(!!ok);
    const dot = $("#status-dot"), statusText = $("#status-text");
    dot.style.background = ok ? "var(--color-green)" : "var(--color-red)";
    statusText.textContent = ok ? t("connected", "已连接") : t("disconnected", "连接断开");
    // 移动端顶栏也有一个状态点，同步颜色
    const mDot = $("#mobile-status-dot");
    if (mDot) mDot.style.background = ok ? "var(--color-green)" : "var(--color-red)";
}

/* ============ 侧边栏（分组） ============ */
// 系统信息默认展开，面板信息默认折叠；组头点击只切换展开，不影响路由
const NAV_GROUPS = [
    {
        key: "system", i18n: "navGroupSystem", defaultOpen: true,
        items: [
            { i18n: "navBasic",   section: "basic" },
            { i18n: "navCpu",     section: "cpu" },
            { i18n: "navMemory",  section: "memory" },
            { i18n: "navDisk",    section: "disk" },
            { i18n: "navGpu",     section: "gpu" },
            { i18n: "navSensors", section: "sensors" },
            { i18n: "navDocker",  section: "docker" },
            { i18n: "navNetwork", section: "network" },
            { i18n: "navProcess", section: "process" },
        ],
    },
    {
        key: "panel", i18n: "navGroupPanel", defaultOpen: false,
        items: [
            { i18n: "navAbout", section: "about" },
            { i18n: "navApi",   section: "api" },
        ],
    },
];
// 扁平列表供路由/校验使用
export const NAV = NAV_GROUPS.flatMap((g) => g.items);

function buildNav() {
    const nav = $("#sidebar-nav");
    const activeSection = (nav.querySelector(".nav-item.active") || {}).dataset &&
        nav.querySelector(".nav-item.active").dataset.section;
    nav.innerHTML = "";
    NAV_GROUPS.forEach((group) => {
        const box = el("div", "nav-group");
        const head = el("div", "nav-group-head");
        head.dataset.group = group.key;
        head.innerHTML = `<span data-i18n="${group.i18n}">${t(group.i18n, group.key)}</span><span class="nav-group-arrow">▾</span>`;
        const body = el("div", "nav-group-body");
        body.dataset.group = group.key;
        // 若当前激活项在本组，强制展开该组
        const open = group.defaultOpen || group.items.some((it) => it.section === activeSection);
        box.dataset.open = String(open);
        head.addEventListener("click", () => { box.dataset.open = String(box.dataset.open !== "true"); });
        group.items.forEach((item) => {
            const a = el("div", "nav-item");
            if (item.section === activeSection) a.classList.add("active");
            a.dataset.section = item.section;
            a.innerHTML = `<span class="dot"></span><span>${t(item.i18n, item.i18n)}</span>`;
            a.addEventListener("click", () => switchSection(item.section, a));
            body.appendChild(a);
        });
        box.appendChild(head); box.appendChild(body);
        nav.appendChild(box);
    });
}
/* ============ SPA 路由（Hash） ============ */
// URL 形式：#/cpu、#/memory …；无需服务端配合，刷新保留位置，支持前进/后退。
const DEFAULT_SECTION = "basic";
function sectionFromHash() {
    const raw = location.hash.replace(/^#\/?/, "").split(/[?&]/)[0];
    return NAV.some((n) => n.section === raw) ? raw : DEFAULT_SECTION;
}
let currentSection = null;
function switchSection(section, node, pushHistory = true) {
    if (currentSection === section) return; // 路由事件可能重复触发，幂等处理
    currentSection = section;
    document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
    (node || document.querySelector(`.nav-item[data-section="${section}"]`))?.classList.add("active");
    if (isNarrow()) closeDrawer(); // 窄屏选完页面自动收起抽屉
    document.querySelectorAll(".section").forEach((s) => s.classList.remove("active"));
    const target = document.querySelector(`.section[data-section="${section}"]`);
    if (target) target.classList.add("active");
    if (pushHistory) {
        const hash = `#/${section}`;
        if (location.hash !== hash) history.pushState({ section }, "", hash);
    }
    // 下一帧布局完成后渲染该模块图表（容器此时已可见，尺寸正确）
    requestAnimationFrame(() => {
        activateCharts(section);
        Object.values(charts).forEach((c) => c.resize());
    });
}
// 浏览器前进/后退、手动改 hash、外链带 hash 都走这里（此时不要重复 push）
function onRouteChange() {
    switchSection(sectionFromHash(), null, false);
}

/* ============ 移动端抽屉导航 ============ */
const MOBILE_BP = 1024; // 与 CSS @media (max-width:1024px) 保持一致
function isNarrow() { return window.innerWidth <= MOBILE_BP; }
function closeDrawer() {
    const aside = $("#sidebar"), ov = $("#nav-overlay");
    if (aside) aside.classList.remove("open");
    if (ov) ov.classList.remove("open");
}
function initMobileNav() {
    const aside = $("#sidebar"), ov = $("#nav-overlay"), btn = $("#menu-btn");
    if (!aside || !btn) return;
    btn.addEventListener("click", () => {
        const open = aside.classList.toggle("open");
        if (ov) ov.classList.toggle("open", open);
    });
    if (ov) ov.addEventListener("click", closeDrawer);
    // 回到宽屏时复位，避免抽屉状态残留
    window.addEventListener("resize", () => { if (!isNarrow()) closeDrawer(); });
}

/* ============ 语言切换：整体重建界面静态结构 ============ */
// 卡片内大量文本（metric 标签、磁盘/网络/进程表头等）在 build 阶段用 t() 写死，
// 切换语言后仅靠 applyI18n 刷新不了，因此切换语言时整体重建界面静态结构。
export function rebuildUI() {
    // 先释放旧图表实例，避免持有已移除的 DOM
    Object.values(charts).forEach((c) => { try { c && c.dispose(); } catch (e) {} });
    for (const k in charts) delete charts[k];
    // 卡片已被重建（无 collapsed 类），需让自动折叠策略重新应用一次
    setAutoCollapsed(null);
    // 保留用户已选中的网卡，避免切换语言后跳回第一张
    const keepNic = refs.netSelectedNic;
    ["sec-basic", "sec-cpu", "sec-memory", "sec-disk", "sec-gpu", "sec-sensors", "sec-docker", "sec-network", "sec-process", "sec-about", "sec-api"]
        .forEach((id) => { const s = document.getElementById(id); if (s) s.innerHTML = ""; });
    setBuilt(false);
    if (lastSnap) firstRender(lastSnap);
    // 恢复网卡选择（该网卡仍存在时才恢复，否则回退默认第一张）
    if (keepNic) {
        const names = (((lastSnap || {}).hardware_info || {}).network) || [];
        if (names.some((n) => n.name === keepNic)) {
            refs.netSelectedNic = keepNic;
            // 用恢复后的选择重渲染：高亮、标题与网卡图表
            if (lastSnap) updateNetwork(lastSnap);
        }
    }
    applyI18n();
    const active = document.querySelector(".section.active");
    const sec = active ? active.dataset.section : "basic";
    // 等布局完成后再初始化图表，避免容器零尺寸导致图表不渲染
    requestAnimationFrame(() => {
        activateCharts(sec);
        Object.values(charts).forEach((c) => c && c.resize());
    });
}

/* ============ 数据连接 ============ */
function onSnapshot(snap) {
    if (!snap || !snap.real_time_data) return;
    if (!built) { firstRender(snap); setBuilt(true); }
    else updateAll(snap);
}
function startWebSocket() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/api/ws`);
    ws.onopen = () => setStatus(true);
    ws.onmessage = (ev) => { try { onSnapshot(JSON.parse(ev.data)); } catch (e) {} };
    ws.onclose = () => { setStatus(false); startPolling(); };
    ws.onerror = () => { ws.close(); };
}
let pollTimer = null;
function startPolling() {
    if (pollTimer) return;
    const poll = async () => {
        try {
            const r = await fetch("/api/data");
            if (r.ok) { onSnapshot(await r.json()); setStatus(true); }
        } catch (e) { setStatus(false); }
    };
    poll(); pollTimer = setInterval(poll, 2000);
}

function boot() {
    // 先注入反向依赖，打破 app.js ↔ i18n.js 的循环
    setAppDeps({ NAV, setStatus, rebuildUI, activateCharts });
    document.documentElement.lang = lang;
    // 拉取 WebUI 配置（标题自定义等），拿到后再渲染文案
    fetch("/api/config").then((r) => r.json()).then((cfg) => {
        if (cfg && cfg.web_ui) setWebUiCfg(cfg.web_ui);
        applyI18n();
    }).catch(() => {});
    buildNav();
    // 监听路由变化（前进/后退/手动改 hash）
    window.addEventListener("popstate", onRouteChange);
    window.addEventListener("hashchange", onRouteChange);
    // 根据 URL hash 激活初始页面；无 hash 时不强制写入，保持 URL 干净
    const initialSection = sectionFromHash();
    const initialNode = document.querySelector(`.nav-item[data-section="${initialSection}"]`);
    if (initialNode) switchSection(initialSection, initialNode, false);
    initControls();
    initMobileNav();
    applyBackground();
    fetch("/api/cache").then((r) => r.json()).then(onSnapshot).catch(() => {});
    startWebSocket();
    // 视口变化（旋转/分屏）后重设图表：grid 与字号会随宽度调整
    let resizeTimer = null;
    window.addEventListener("resize", () => {
        Object.values(charts).forEach((c) => c && c.resize());
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            const active = document.querySelector(".section.active");
            if (active && lastSnap) activateCharts(active.dataset.section);
        }, 150);
    });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();

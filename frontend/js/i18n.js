/* SystemStatus 前端：多语言 / 主题 / 背景 / 侧边栏控件 */

import {
    LANGS, LANG_ORDER, lang, t, webUiCfg, connOk, lastSnap, charts,
    getCookie, setCookie, setLangState, $, el,
} from './core.js';

// 由 app.js 在启动时注入，避免 app.js ↔ i18n.js 的循环依赖（ESM 循环会让
// 模块级 const/let 在初始化前被访问而抛 TDZ 错误）。声明放最前，始终是已初始化的空对象。
let deps = {};
export function setAppDeps(d) { deps = d; }

// WebUI 标题自定义：config.web_ui 启用且当前语言有配置时，用配置值覆盖 i18n 默认文本
function effectiveText(i18nKey, def) {
    const sub = (webUiCfg || {})[i18nKey];
    if (sub && sub.enable && sub.lang && sub.lang[lang]) {
        return sub.lang[lang];
    }
    return t(i18nKey, def);
}

export function applyI18n() {
    document.querySelectorAll("[data-i18n]").forEach((e) => {
        const key = e.getAttribute("data-i18n");
        // pageTitle（页面大标题）允许被 web_ui.web_title 覆盖
        if (key === "pageTitle") {
            e.textContent = effectiveText("web_title", t("pageTitle", "系统概览"));
        } else {
            e.textContent = t(key, key);
        }
    });
    // 侧边栏导航文字（无 data-i18n 属性，需单独刷新）
    document.querySelectorAll(".nav-item").forEach((n) => {
        const item = (deps.NAV || []).find((x) => x.section === n.dataset.section);
        if (item) n.querySelector("span:last-child").textContent = t(item.i18n, item.i18n);
    });
    // 浏览器标签页标题，可被 web_ui.page_title 覆盖
    document.title = effectiveText("page_title", t("title", "系统监控面板"));
    // #status-text 带 data-i18n="connecting"，上面会被重置回「连接中…」；
    // 若已确定连接状态，用新语言重新渲染真实状态（已连接 / 连接断开）。
    if (connOk !== null && deps.setStatus) deps.setStatus(connOk);
}

export function setLang(next) {
    if (!LANGS[next]) return;
    setLangState(next);
    setCookie("lang", next);
    document.documentElement.lang = next;
    if (deps.rebuildUI) deps.rebuildUI();
    const sel = $("#lang-select"); if (sel) sel.value = next;
}

// 手动可选主题（auto 表示跟随系统，不写 data-theme）
// 用函数返回而非模块级 const：app.js ↔ i18n.js 存在循环依赖，模块级 const 可能在
// i18n.js 模块体尚未执行完时被 initControls 访问，触发 TDZ 报错。
const themes = () => new Set(["light", "dark", "oled", "dark-hc", "light-hc"]);
export function setTheme(mode) {
    if (themes().has(mode)) document.documentElement.dataset.theme = mode;
    else delete document.documentElement.dataset.theme;
    setCookie("theme", mode);
    const sel = $("#theme-select"); if (sel) sel.value = mode;
    // ECharts 在 canvas 渲染，需重渲染以套用新 CSS 变量色
    if (lastSnap) {
        requestAnimationFrame(() => {
            const activeSection = document.querySelector(".section.active");
            const sec = activeSection ? activeSection.dataset.section : "basic";
            if (deps.activateCharts) deps.activateCharts(sec);
            Object.values(charts).forEach((c) => c && c.resize());
        });
    }
}

/* ============ 自定义背景 ============ */
const BG_CANDIDATES = ["/public/background.jpg", "/public/background.png", "/public/background.webp"];
export function applyBackground() {
    const on = getCookie("bg") === "on";
    if (!on) {
        document.body.style.backgroundImage = "";
        document.body.classList.remove("has-custom-bg");
        return;
    }
    // 探测静态目录下存在哪张背景图（jpg/png/webp）
    let i = 0;
    const tryNext = () => {
        if (i >= BG_CANDIDATES.length) return; // 均无则保留默认背景
        const url = BG_CANDIDATES[i++];
        const img = new Image();
        img.onload = () => {
            document.body.style.backgroundImage = `url("${url}")`;
            document.body.style.backgroundSize = "cover";
            document.body.style.backgroundPosition = "center";
            document.body.style.backgroundAttachment = "fixed";
            document.body.classList.add("has-custom-bg");
        };
        img.onerror = tryNext;
        img.src = url;
    };
    tryNext();
}
function setBg(on) {
    setCookie("bg", on ? "on" : "off");
    applyBackground();
}

/* ============ 语言 / 主题控件 ============ */
export function initControls() {
    // 语言下拉
    const langSel = $("#lang-select");
    if (langSel) {
        langSel.innerHTML = "";
        LANG_ORDER.forEach((code) => {
            const cfg = (window.LANGUAGE_CONFIG || {})[code] || {};
            const opt = el("option", null, cfg.nativeName || cfg.name || code);
            opt.value = code;
            langSel.appendChild(opt);
        });
        langSel.value = lang;
        langSel.addEventListener("change", (e) => setLang(e.target.value));
    }
    // 主题下拉
    const themeSel = $("#theme-select");
    if (themeSel) {
        const savedTheme = getCookie("theme") || "auto";
        if (themes().has(savedTheme)) document.documentElement.dataset.theme = savedTheme;
        else delete document.documentElement.dataset.theme;
        themeSel.value = savedTheme;
        themeSel.addEventListener("change", (e) => setTheme(e.target.value));
    }
    // 自定义背景开关
    const bgToggle = $("#bg-toggle");
    if (bgToggle) {
        bgToggle.checked = getCookie("bg") === "on";
        bgToggle.addEventListener("change", (e) => setBg(e.target.checked));
    }
}

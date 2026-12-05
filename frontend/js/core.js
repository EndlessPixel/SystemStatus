/* SystemStatus 前端核心层
 * 共享状态、通用工具、ECharts 基础封装。
 * 可变状态以 ES Module 的 live binding 导出，import 方读取始终是最新值；
 * 写入统一走 setXxx()，避免多处直接赋值导致状态漂移。
 */

export const LANGS = window.LANGUAGES || {};
export const LANG_ORDER = window.LANGUAGE_ORDER || Object.keys(LANGS);

/* ============ cookie ============ */
export function getCookie(name) {
    const m = document.cookie.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
    return m ? decodeURIComponent(m[1]) : null;
}
export function setCookie(name, value, days = 365) {
    const exp = new Date(Date.now() + days * 864e5).toUTCString();
    document.cookie = `${name}=${encodeURIComponent(value)};path=/;expires=${exp};SameSite=Lax`;
}

function detectLang() {
    const saved = getCookie("lang");
    if (saved && LANGS[saved]) return saved;     // cookie 优先
    const nav = (navigator.language || "zh-CN").toLowerCase();
    if (LANGS[nav]) return nav;                 // 完整匹配，如 zh-CN / en-US
    const short = nav.split("-")[0];            // 短码回退，如 zh / en
    if (LANGS[short]) return short;
    const prefix = Object.keys(LANGS).find((k) => k.split("-")[0] === short);
    return prefix || "zh-CN";
}

export let lang = detectLang();
export let T = LANGS[lang] || {};
// web_ui 标题自定义配置（来自 /api/config），默认无覆盖
export let webUiCfg = { page_title: { enable: false, lang: {} }, web_title: { enable: false, lang: {} } };
export function setLangState(next) { lang = next; T = LANGS[next] || {}; }
export function setWebUiCfg(cfg) { webUiCfg = cfg; }

/* ============ 可变运行时状态 ============ */
export let lastSnap = null;
export let connOk = null;
export let built = false;
export let autoCollapsed = null; // CPU 每核卡片上次自动应用的目标；null 表示尚未应用
export function setLastSnap(s) { lastSnap = s; }
export function setConnOk(v) { connOk = v; }
export function setBuilt(v) { built = v; }
export function setAutoCollapsed(v) { autoCollapsed = v; }

export const t = (key, fallback) => (T[key] !== undefined ? T[key] : (fallback !== undefined ? fallback : key));

/* CSS 变量实际计算值（供 ECharts canvas 使用，var() 在 canvas 中不生效） */
export function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
}

/* ============ DOM / 格式化工具 ============ */
export const $ = (sel, root = document) => root.querySelector(sel);
export const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
};
// HTML 转义：用于拼接 innerHTML 的动态数据（网卡名、磁盘/分区名、挂载点等），防止 XSS。
const _ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => (s == null ? "—" : String(s).replace(/[&<>"']/g, (c) => _ESC_MAP[c]));
// 仅做「空值占位」的字符串化：用于 textContent 赋值（不可转义，否则会显示实体）
export const txt = (s) => (s == null ? "—" : String(s));
export const fmtUptime = (bootTime) => {
    if (!bootTime) return "—";
    const s = Math.floor(Date.now() / 1000 - bootTime);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${d}${t("day", "天")} ${h}${t("hour", "时")} ${m}${t("min", "分")}`;
};
export const colorByPct = (p) =>
    p >= 85 ? "var(--color-red)" : p >= 60 ? "var(--color-orange)" : "var(--color-green)";

export function card(titleI18n) {
    const c = el("div", "card");
    const title = el("div", "card-title", t(titleI18n, titleI18n));
    if (titleI18n) title.setAttribute("data-i18n", titleI18n);
    c.appendChild(title);
    return c;
}
export function metricRow(parent, labelI18n, valueId, unit) {
    const row = el("div", "flex items-baseline justify-between py-1.5");
    row.appendChild(el("span", "metric-label", t(labelI18n, labelI18n)));
    const right = el("span");
    const val = el("span", "metric-value");
    val.style.fontSize = "20px";
    if (valueId) val.id = valueId;
    val.textContent = "—";
    right.appendChild(val);
    if (unit) right.appendChild(el("span", "metric-unit", unit));
    row.appendChild(right);
    parent.appendChild(row);
    return val;
}
export function setBar(fillEl, pct) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    fillEl.style.width = p + "%";
    fillEl.style.background = colorByPct(p);
}

/* ============ ECharts 基础 ============ */
export const charts = {};
export const refs = {}; // 保存需要更新的 DOM 引用
export function ensureChart(domId) {
    const dom = document.getElementById(domId);
    if (!dom) return null;
    const existing = charts[domId];
    if (existing) {
        // DOM 曾被 innerHTML="" 重建（firstRender / rebuildUI）时，charts 里可能
        // 残留绑定旧节点的实例。旧节点 isConnected=false，此时必须丢弃重建，
        // 否则 setOption 会更新到脱离文档的孤儿实例上，页面只剩空框。
        const oldDom = existing.getDom && existing.getDom();
        if (oldDom && oldDom.isConnected) return existing;
        try { existing.dispose(); } catch (e) {}
        delete charts[domId];
    }
    // 容器不可见（display:none）时 clientWidth/Height 为 0，
    // 此时不初始化，交由「模块激活」时再 init，避免零尺寸实例。
    if (!dom.clientWidth || !dom.clientHeight) return null;
    charts[domId] = echarts.init(dom);
    return charts[domId];
}
export function lineOption(series, color, unit) {
    const area = color.replace("rgb(", "rgba(").replace(")", ",.18)");
    // 窄屏压缩留白与字号，保证坐标轴标签不被裁掉
    const narrow = window.innerWidth < 640;
    const fs = narrow ? 10 : 11;
    return {
        grid: { left: narrow ? 34 : 44, right: narrow ? 10 : 16, top: 18, bottom: narrow ? 20 : 24 },
        tooltip: { trigger: "axis" },
        xAxis: { type: "time", axisLine: { show: false }, axisTick: { show: false },
            axisLabel: { color: cssVar("--color-faint"), fontSize: fs,
                hideOverlap: true } },
        yAxis: { type: "value", max: (v) => Math.max(100, Math.ceil(v.max / 100) * 100),
            axisLabel: { color: cssVar("--color-faint"), fontSize: fs, formatter: "{value}" + (unit || "") },
            splitLine: { lineStyle: { color: "rgba(128,128,128,.12)" } } },
        series: [{
            type: "line", showSymbol: false, smooth: true, data: series,
            lineStyle: { width: 2, color },
            areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: area }, { offset: 1, color: "rgba(0,0,0,0)" },
            ]) },
        }],
    };
}

/* SystemStatus 前端 —— 侧边栏 + 实时数据渲染
 * 数据源：后端 WebSocket /api/ws（每秒推送完整快照）
 * 降级：WebSocket 不可用时回退到 /api/data 轮询
 *
 * 渲染策略：每个模块「结构只构建一次」，后续更新只改文本/进度条宽度/图表数据，
 *          避免 innerHTML 全量重建导致 ECharts 实例失效、进度条闪烁。
 */

(function () {
    "use strict";

    /* ============ 多语言 ============ */
    const LANGS = window.LANGUAGES || {};
    const LANG_ORDER = window.LANGUAGE_ORDER || Object.keys(LANGS);

    /* cookie 工具 */
    function getCookie(name) {
        const m = document.cookie.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
        return m ? decodeURIComponent(m[1]) : null;
    }
    function setCookie(name, value, days = 365) {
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
    let lang = detectLang();
    let T = LANGS[lang] || {};
    // web_ui 标题自定义配置（来自 /api/config），默认无覆盖
    let webUiCfg = { page_title: { enable: false, lang: {} }, web_title: { enable: false, lang: {} } };
    const t = (key, fallback) => (T[key] !== undefined ? T[key] : (fallback !== undefined ? fallback : key));

    /* CSS 变量实际计算值（供 ECharts canvas 使用，var() 在 canvas 中不生效） */
    function cssVar(name) {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
    }

    /* ============ 工具函数 ============ */
    const $ = (sel, root = document) => root.querySelector(sel);
    const el = (tag, cls, html) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html !== undefined) e.innerHTML = html;
        return e;
    };
    // HTML 转义：用于拼接 innerHTML 的动态数据（网卡名、磁盘/分区名、挂载点等），
    // 防止系统返回的文本携带标签/事件属性造成 XSS。
    const _ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    const esc = (s) => (s == null ? "—" : String(s).replace(/[&<>"']/g, (c) => _ESC_MAP[c]));
    // 仅做「空值占位」的字符串化：用于 textContent 赋值（不可转义，否则会显示实体）
    const txt = (s) => (s == null ? "—" : String(s));
    const fmtUptime = (bootTime) => {
        if (!bootTime) return "—";
        const s = Math.floor(Date.now() / 1000 - bootTime);
        const d = Math.floor(s / 86400);
        const h = Math.floor((s % 86400) / 3600);
        const m = Math.floor((s % 3600) / 60);
        return `${d}${t("day", "天")} ${h}${t("hour", "时")} ${m}${t("min", "分")}`;
    };
    const colorByPct = (p) =>
        p >= 85 ? "var(--color-red)" : p >= 60 ? "var(--color-orange)" : "var(--color-green)";

    function card(titleI18n) {
        const c = el("div", "card");
        const title = el("div", "card-title", t(titleI18n, titleI18n));
        if (titleI18n) title.setAttribute("data-i18n", titleI18n);
        c.appendChild(title);
        return c;
    }
    // 折叠/展开「每核占用」「每核频率」两张卡片（数量对不上时默认收起）
    // 注意：自动策略与用户手动操作要分开。updateCpu 每秒都会跑，若每帧无条件
    // 设置折叠状态，用户手动折叠后会被立刻重置回展开，折叠等于失效。
    let _autoCollapseApplied = null; // 上次自动应用的目标；null 表示尚未应用
    function setCoreCardsCollapsed(collapsed) {
        const cardA = $("#card-cpu-cores"), cardB = $("#card-cpu-core-freq");
        if (!cardA || !cardB) return;
        [cardA, cardB].forEach((cardEl) => {
            cardEl.classList.toggle("collapsed", collapsed);
            const title = cardEl.querySelector(".card-title");
            if (title) title.classList.toggle("collapsible", collapsed);
        });
    }
    function setCoreHint(hint) {
        const hintEl = $("#cpu-cores-hint");
        if (!hintEl) return;
        hintEl.textContent = hint || "";
        hintEl.classList.toggle("hidden", !hint);
    }
    // 自动策略：提示文本每次都更新；折叠状态仅在「目标发生变化」时应用，
    // 因此用户手动折叠后不会被后续数据刷新覆盖。
    function applyCoreAutoCollapse(target, hint) {
        setCoreHint(hint);
        if (_autoCollapseApplied === target) return;
        _autoCollapseApplied = target;
        setCoreCardsCollapsed(target);
    }
    function toggleCoreCards() {
        const cardA = $("#card-cpu-cores");
        if (!cardA) return;
        // 仅切换折叠，不改动自动目标，也不清空提示
        setCoreCardsCollapsed(!cardA.classList.contains("collapsed"));
    }
    function metricRow(parent, labelI18n, valueId, unit) {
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
    function setBar(fillEl, pct) {
        const p = Math.max(0, Math.min(100, Number(pct) || 0));
        fillEl.style.width = p + "%";
        fillEl.style.background = colorByPct(p);
    }

    /* ============ ECharts 折线图 ============ */
    const charts = {};
    function ensureChart(domId) {
        const dom = document.getElementById(domId);
        if (!dom) return null;
        if (charts[domId]) return charts[domId];
        // 容器不可见（display:none）时 clientWidth/Height 为 0，
        // 此时不初始化，交由「模块激活」时再 init，避免零尺寸实例。
        if (!dom.clientWidth || !dom.clientHeight) return null;
        charts[domId] = echarts.init(dom);
        return charts[domId];
    }
    function lineOption(series, color, unit) {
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

    /* ============ 模块构建（仅一次） ============ */
    const refs = {}; // 保存需要更新的 DOM 引用

    function buildBasic() {
        const sec = $("#sec-basic");
        sec.innerHTML = "";
        const grid = el("div", "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5");
        // 概览
        const ov = card("navBasic");
        refs.bCpu = metricRow(ov, "cpu", "b-cpu", "");
        refs.bCore = metricRow(ov, "core", "b-core", "");
        refs.bMem = metricRow(ov, "memory", "b-mem", "GB");
        const gpuLine = el("div", "mt-3 text-[13px] text-[var(--color-subtle)]");
        gpuLine.innerHTML = `${t("gpu", "显卡")}: <span class="font-medium" id="b-gpu">—</span>`;
        const netLine = el("div", "text-[13px] text-[var(--color-subtle)]");
        netLine.innerHTML = `${t("network", "网卡")}: <span class="font-medium" id="b-net">—</span>`;
        ov.appendChild(gpuLine); ov.appendChild(netLine);
        grid.appendChild(ov);
        // 运行时间
        const up = card("uptime");
        refs.bUptime = metricRow(up, "bootTime", "b-uptime", "");
        const loadLine = el("div", "mt-3 text-[13px] text-[var(--color-faint)]");
        loadLine.innerHTML = `${t("sysLoad", "系统负载")}: <span class="font-medium text-[var(--color-ink)]" id="b-load">—</span>`;
        const procLine = el("div", "text-[13px] text-[var(--color-faint)]");
        procLine.innerHTML = `${t("procCount", "进程数")}: <span class="font-medium text-[var(--color-ink)]" id="b-proc">—</span>`;
        up.appendChild(loadLine); up.appendChild(procLine);
        grid.appendChild(up);
        // 系统信息
        const sys = card("sysInfo");
        refs.bOs = metricRow(sys, "sysOs", "b-os", "");
        refs.bArch = metricRow(sys, "sysArch", "b-arch", "");
        refs.bLang = metricRow(sys, "sysLang", "b-lang", "");
        refs.bBoot = metricRow(sys, "bootTime", "b-sysboot", "");
        grid.appendChild(sys);
        // 内存型号
        const mm = card("memModel");
        refs.bMemModel = metricRow(mm, "model", "b-memmodel", "");
        refs.bMemFreq = metricRow(mm, "freq", "b-memfreq", "MHz");
        grid.appendChild(mm);
        sec.appendChild(grid);
    }

    function buildCpu() {
        const sec = $("#sec-cpu");
        sec.innerHTML = "";
        const grid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");
        // 整体占用 + 图表
        const big = card("cpuUsage");
        const head = el("div", "flex items-end gap-2 mb-2");
        const v = el("span", "metric-value"); v.id = "cpu-val"; v.textContent = "0";
        head.appendChild(v); head.appendChild(el("span", "metric-unit", "%"));
        big.appendChild(head);
        const track = el("div", "bar-track mt-2"); const fill = el("div", "bar-fill"); track.appendChild(fill);
        refs.cpuFill = fill; big.appendChild(track);
        const chart = el("div", "chart-box"); chart.id = "cpu-chart"; chart.style.cssText = "height:200px;margin-top:14px";
        big.appendChild(chart);
        grid.appendChild(big);
        // 频率 + 图表
        const freq = card("cpuFreq");
        const fhead = el("div", "flex items-end gap-2 mb-2");
        const fv = el("span", "metric-value"); fv.id = "cpu-freq-val"; fv.textContent = "0";
        fhead.appendChild(fv); fhead.appendChild(el("span", "metric-unit", "MHz"));
        freq.appendChild(fhead);
        const fchart = el("div", "chart-box"); fchart.id = "cpu-freq-chart"; fchart.style.cssText = "height:200px;margin-top:10px";
        freq.appendChild(fchart);
        grid.appendChild(freq);
        // 每核使用率（整行）
        const core = card("perCore");
        core.className += " xl:col-span-2";
        core.id = "card-cpu-cores";
        const cw = el("div", "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-x-4 gap-y-2"); cw.id = "cpu-cores";
        core.appendChild(cw); refs.cpuCores = cw;
        const coreHint = el("div", "cpu-core-hint hidden"); coreHint.id = "cpu-cores-hint";
        core.appendChild(coreHint);
        grid.appendChild(core);
        core.querySelector(".card-title").addEventListener("click", () => toggleCoreCards());
        // 每核频率（整行）
        const coreFreq = card("perCoreFreq");
        coreFreq.className += " xl:col-span-2";
        coreFreq.id = "card-cpu-core-freq";
        const cfw = el("div", "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-x-4 gap-y-2"); cfw.id = "cpu-core-freqs";
        coreFreq.appendChild(cfw); refs.cpuCoreFreqs = cfw;
        grid.appendChild(coreFreq);
        sec.appendChild(grid);
    }

    function buildMemory() {
        const sec = $("#sec-memory");
        sec.innerHTML = "";
        const grid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");
        const usage = card("memUsage");
        const head = el("div", "flex items-end gap-2 mb-1");
        refs.memUsed = el("span", "metric-value"); refs.memUsed.textContent = "0";
        head.appendChild(refs.memUsed); head.appendChild(el("span", "metric-unit", "/ 0 GB"));
        usage.appendChild(head);
        const pctTxt = el("div", "text-[13px] text-[var(--color-faint)] mb-1");
        pctTxt.id = "mem-pct"; pctTxt.textContent = "0%";
        usage.appendChild(pctTxt);
        const track = el("div", "bar-track mt-2"); const fill = el("div", "bar-fill"); track.appendChild(fill);
        refs.memFill = fill; usage.appendChild(track);
        const chart = el("div", "chart-box"); chart.id = "mem-chart"; chart.style.cssText = "height:200px;margin-top:14px";
        usage.appendChild(chart);
        grid.appendChild(usage);

        const detail = card("memDetail");
        refs.memTotal = metricRow(detail, "total", "mem-total", "GB");
        refs.memUsedD = metricRow(detail, "used", "mem-used", "GB");
        refs.memFree = metricRow(detail, "free", "mem-free", "GB");
        refs.memModel = metricRow(detail, "model", "mem-model", "");
        refs.memFreq = metricRow(detail, "freq", "mem-freq", "MHz");
        grid.appendChild(detail);

        // 交换分区 / 页面文件（整行）
        const swap = card("swap");
        swap.className += " xl:col-span-2";
        const shead = el("div", "flex items-end gap-2 mb-1");
        refs.swapUsed = el("span", "metric-value"); refs.swapUsed.textContent = "0";
        shead.appendChild(refs.swapUsed); shead.appendChild(el("span", "metric-unit", "/ 0 GB"));
        swap.appendChild(shead);
        const spct = el("div", "text-[13px] text-[var(--color-faint)] mb-1"); spct.id = "swap-pct"; spct.textContent = "0%";
        swap.appendChild(spct);
        const strack = el("div", "bar-track mt-2"); const sfill = el("div", "bar-fill"); strack.appendChild(sfill);
        refs.swapFill = sfill; swap.appendChild(strack);
        const sgrid = el("div", "grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 mt-3 text-[13px]");
        sgrid.id = "swap-detail"; swap.appendChild(sgrid);
        refs.swapDetail = sgrid;
        grid.appendChild(swap);
        sec.appendChild(grid);
    }

    function buildDisk() {
        const sec = $("#sec-disk");
        sec.innerHTML = "";
        refs.diskGrid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");
        sec.appendChild(refs.diskGrid);
        refs.diskCards = {};  // physical_disk -> {card, parts, fills, chartId}
    }

    function buildGpu() {
        const sec = $("#sec-gpu");
        sec.innerHTML = "";
        const grid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");
        const g = card("gpu");
        refs.gpuModel = metricRow(g, "model", "gpu-model", "");
        refs.gpuUsage = metricRow(g, "usage", "gpu-usage", "%");
        refs.gpuTemp = metricRow(g, "temp", "gpu-temp", "°C");
        refs.gpuFreq = metricRow(g, "freq", "gpu-freq", "MHz");
        // GPU 使用率历史图
        const gchart = el("div", "chart-box"); gchart.id = "gpu-chart"; gchart.style.cssText = "height:160px;margin-top:12px";
        g.appendChild(gchart);
        grid.appendChild(g);
        const gm = card("gpuMem");
        refs.gpuMemTotal = metricRow(gm, "memTotal", "gpu-memtotal", "MB");
        refs.gpuMemUsed = metricRow(gm, "memUsed", "gpu-memused", "MB");
        refs.gpuPower = metricRow(gm, "power", "gpu-power", "W");
        refs.gpuPowerLimit = metricRow(gm, "powerLimit", "gpu-powerlimit", "W");
        grid.appendChild(gm);
        sec.appendChild(grid);
        // 左下角说明：很多信息无法获取的原因
        refs.gpuHint = el("div", "mt-4 text-[13px] leading-relaxed text-[var(--color-faint)] rounded-xl "
            + "bg-[var(--color-hover)] px-4 py-3");
        refs.gpuHint.innerHTML = `💡 ${t("gpuHint", "为什么很多信息无法获取？部分硬件数据依赖底层命令或驱动：")}<br>`
            + `<span class="text-[var(--color-subtle)]">• ${t("gpuHintIntel", "Intel 核显使用率/频率/功耗：需 root 权限并安装 intel-gpu-tools（intel_gpu_top），请用 sudo 运行本程序")}</span><br>`
            + `<span class="text-[var(--color-subtle)]">• ${t("gpuHintNvidia", "NVIDIA 显存/温度/功耗：需安装 nvidia-ml-py（NVML）")}</span><br>`
            + `<span class="text-[var(--color-subtle)]">• ${t("gpuHintReadme", "更多权限与依赖说明请对照 README「Linux 权限说明」章节")}</span>`;
        sec.appendChild(refs.gpuHint);
        refs.gpuEmpty = el("div", "text-[var(--color-faint)] text-[14px]");
        refs.gpuEmpty.textContent = t("noGpu", "未检测到可用的独立显卡（或驱动未安装）");
    }

    function buildSensors() {
        const sec = $("#sec-sensors");
        sec.innerHTML = "";
        const grid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");
        const fans = card("fans");
        refs.fanList = el("div", "flex flex-col gap-1");
        fans.appendChild(refs.fanList);
        grid.appendChild(fans);
        const temps = card("tempSensors");
        refs.tempList = el("div", "flex flex-col gap-1");
        temps.appendChild(refs.tempList);
        grid.appendChild(temps);
        sec.appendChild(grid);
    }

    function updateSensors(snap) {
        const fans = (snap.hardware_info || {}).fans || [];
        if (!refs.fanList) return;
        if (!fans.length) {
            refs.fanList.innerHTML = `<div class="text-[13px] text-[var(--color-faint)]">${t("fansNone", "未检测到风扇转速传感器（Linux 需安装 lm-sensors）")}</div>`;
            return;
        }
        if (refs.fanList.childElementCount !== fans.length) {
            refs.fanList.innerHTML = "";
            fans.forEach(() => {
                const row = el("div", "flex items-center justify-between py-1.5 px-2 rounded-lg");
                row.style.background = "var(--color-hover)";
                const name = el("span", "text-[13px] fan-name");
                const right = el("span");
                const rpm = el("span", "metric-value fan-rpm");
                rpm.style.fontSize = "16px";
                right.appendChild(rpm);
                right.appendChild(el("span", "metric-unit", " RPM"));
                row.appendChild(name); row.appendChild(right);
                refs.fanList.appendChild(row);
            });
        }
        fans.forEach((f, i) => {
            const row = refs.fanList.children[i];
            if (!row) return;
            row.querySelector(".fan-name").textContent = [f.chip, f.label].filter(Boolean).join(" · ") || "—";
            row.querySelector(".fan-rpm").textContent = f.rpm != null ? f.rpm : "—";
        });

        // 温度：按芯片分组展示全部测点，含 high/critical 阈值着色
        const temps = (snap.hardware_info || {}).temperatures || [];
        if (!refs.tempList) return;
        if (!temps.length) {
            refs.tempList.innerHTML = `<div class="text-[13px] text-[var(--color-faint)]">${t("tempSensorsNone", "未检测到温度传感器（Linux 需 lm-sensors 或更高权限）")}</div>`;
            refs.tempList.dataset.count = "0";
            return;
        }
        const rows = [];
        temps.forEach((group) => {
            rows.push({ chip: group.chip });
            (group.entries || []).forEach((e) => rows.push({ chip: group.chip, entry: e }));
        });
        if (refs.tempList.dataset.count !== String(rows.length)) {
            refs.tempList.innerHTML = "";
            refs.tempRows = [];
            rows.forEach((r) => {
                if (!r.entry) {
                    const head = el("div", "text-[12px] font-medium text-[var(--color-subtle)] mt-2 first:mt-0");
                    refs.tempList.appendChild(head);
                    refs.tempRows.push({ head });
                } else {
                    const row = el("div", "flex items-center justify-between py-1 px-2 rounded-lg");
                    row.style.background = "var(--color-hover)";
                    const name = el("span", "text-[13px]");
                    const right = el("span");
                    const val = el("span", "metric-value");
                    val.style.fontSize = "16px";
                    right.appendChild(val);
                    right.appendChild(el("span", "metric-unit", " °C"));
                    row.appendChild(name); row.appendChild(right);
                    refs.tempList.appendChild(row);
                    refs.tempRows.push({ name, val });
                }
            });
            refs.tempList.dataset.count = String(rows.length);
        }
        rows.forEach((r, i) => {
            const ref = refs.tempRows[i];
            if (!ref) return;
            if (ref.head) { ref.head.textContent = r.chip; return; }
            ref.name.textContent = r.entry.label || r.chip;
            ref.val.textContent = r.entry.current != null ? r.entry.current : "—";
            const cur = r.entry.current;
            ref.val.style.color = (cur != null && r.entry.critical != null && cur >= r.entry.critical)
                ? "var(--color-red)"
                : (cur != null && r.entry.high != null && cur >= r.entry.high)
                    ? "var(--color-orange)" : "";
        });
    }

    function buildDocker() {
        const sec = $("#sec-docker");
        sec.innerHTML = "";
        const c = card("docker");
        const hint = el("div", "text-[12px] text-[var(--color-faint)] mb-2",
            t("dockerHint", "数据源：Docker Engine API（需挂载 /var/run/docker.sock）"));
        hint.setAttribute("data-i18n", "dockerHint");
        c.appendChild(hint);
        const wrap = el("div", "overflow-x-auto");
        const table = el("table", "w-full text-[13px] border-collapse");
        table.innerHTML = `<thead>
            <tr class="text-[var(--color-faint)] text-left" style="border-bottom:1px solid var(--color-border)">
                <th class="py-2 pr-3 font-medium">${t("dockerName", "容器")}</th>
                <th class="py-2 pr-3 font-medium">${t("dockerStatus", "状态")}</th>
                <th class="py-2 pr-3 font-medium text-right">CPU</th>
                <th class="py-2 pr-3 font-medium text-right">MEM</th>
                <th class="py-2 pr-3 font-medium text-right">${t("dockerNet", "网络 ↓↑")}</th>
            </tr>
        </thead>`;
        refs.dockerBody = el("tbody");
        table.appendChild(refs.dockerBody);
        wrap.appendChild(table);
        c.appendChild(wrap);
        sec.appendChild(c);
    }

    function updateDocker(snap) {
        const list = (snap.hardware_info || {}).docker || [];
        if (!refs.dockerBody) return;
        if (!list.length) {
            refs.dockerBody.innerHTML = `<tr><td colspan="5" class="py-4 text-center text-[var(--color-faint)]">${t("dockerNone", "未检测到 Docker 容器（需挂载 /var/run/docker.sock 或暂无容器）")}</td></tr>`;
            return;
        }
        if (refs.dockerBody.childElementCount !== list.length || refs.dockerBody.firstElementChild?.querySelector("td[colspan]")) {
            refs.dockerBody.innerHTML = "";
            list.forEach(() => {
                const tr = el("tr");
                tr.style.borderBottom = "1px solid var(--color-border)";
                tr.innerHTML = `<td class="py-1.5 pr-3 dk-name"></td>
                    <td class="py-1.5 pr-3 dk-status"></td>
                    <td class="py-1.5 pr-3 text-right dk-cpu"></td>
                    <td class="py-1.5 pr-3 text-right dk-mem"></td>
                    <td class="py-1.5 pr-3 text-right dk-net text-[12px] text-[var(--color-subtle)]"></td>`;
                refs.dockerBody.appendChild(tr);
            });
        }
        list.forEach((c, i) => {
            const tr = refs.dockerBody.children[i];
            if (!tr) return;
            const name = tr.querySelector(".dk-name");
            name.textContent = c.name;
            name.title = `${c.image} (${c.id})`;
            const st = tr.querySelector(".dk-status");
            st.textContent = c.status;
            st.style.color = c.running ? "var(--color-green)" : "var(--color-faint)";
            const cpu = tr.querySelector(".dk-cpu");
            cpu.textContent = c.cpu_percent != null ? c.cpu_percent + "%" : "—";
            cpu.style.color = c.cpu_percent != null ? colorByPct(c.cpu_percent) : "";
            tr.querySelector(".dk-mem").textContent = c.mem_used_mb != null
                ? `${c.mem_used_mb} / ${c.mem_limit_mb} MB` : "—";
            tr.querySelector(".dk-net").textContent = c.net_rx_mb != null
                ? `↓ ${c.net_rx_mb}  ↑ ${c.net_tx_mb} MB` : "—";
        });
    }

    function buildNetwork() {
        const sec = $("#sec-network");
        sec.innerHTML = "";
        const grid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");
        // 整体流量
        const traffic = card("traffic");
        const head = el("div", "grid grid-cols-2 gap-4 mb-2");
        const down = el("div");
        down.innerHTML = `<div class="text-[12px] text-[var(--color-faint)] mb-1">↓ ${t("download", "下载")}</div>
            <div class="flex items-end gap-1"><span class="metric-value" id="net-down" style="font-size:24px">0</span><span class="metric-unit">KB/s</span></div>`;
        const up = el("div");
        up.innerHTML = `<div class="text-[12px] text-[var(--color-faint)] mb-1">↑ ${t("upload", "上传")}</div>
            <div class="flex items-end gap-1"><span class="metric-value" id="net-up" style="font-size:24px">0</span><span class="metric-unit">KB/s</span></div>`;
        head.appendChild(down); head.appendChild(up);
        traffic.appendChild(head);
        const chart = el("div", "chart-box"); chart.id = "net-chart"; chart.style.cssText = "height:200px";
        traffic.appendChild(chart);
        grid.appendChild(traffic);

        // 各网卡实时上传/下载
        const iface = card("interfaces");
        refs.netList = el("div", "flex flex-col gap-1");
        iface.appendChild(refs.netList);
        grid.appendChild(iface);
        sec.appendChild(grid);

        // 选中网卡的上下行曲线（整行）
        const nicCard = card("nicTraffic");
        nicCard.className += " xl:col-span-2";
        refs.nicSelected = el("div", "text-[12px] text-[var(--color-faint)] mb-1");
        nicCard.appendChild(refs.nicSelected);
        const nicChart = el("div", "chart-box"); nicChart.id = "net-nic-chart"; nicChart.style.cssText = "height:200px";
        nicCard.appendChild(nicChart);
        grid.appendChild(nicCard);
        refs.netSelectedNic = null;
    }

    function buildProcess() {
        const sec = $("#sec-process");
        sec.innerHTML = "";
        const c = card("navProcess");
        const hint = el("div", "text-[12px] text-[var(--color-faint)] mb-3", t("processHint", "按 CPU 占用降序，仅显示前 20 个（只读）"));
        c.appendChild(hint);
        const wrap = el("div", "overflow-x-auto");
        const table = el("table", "w-full text-[13px] border-collapse");
        table.innerHTML = `<thead>
            <tr class="text-[var(--color-faint)] text-left" style="border-bottom:1px solid var(--color-border)">
                <th class="py-2 pr-3 font-medium">PID</th>
                <th class="py-2 pr-3 font-medium">${t("procName", "进程名")}</th>
                <th class="py-2 pr-3 font-medium text-right">CPU</th>
                <th class="py-2 pr-3 font-medium text-right">MEM</th>
                <th class="py-2 pr-3 font-medium text-right">DISK ↓↑</th>
                <th class="py-2 pr-3 font-medium text-right">${t("procNet", "网络 ↓↑")}</th>
                <th class="py-2 pr-3 font-medium text-right">${t("procConns", "连接数")}</th>
                <th class="py-2 pr-3 font-medium text-right">GPU</th>
            </tr>
        </thead>`;
        refs.procBody = el("tbody");
        table.appendChild(refs.procBody);
        wrap.appendChild(table);
        c.appendChild(wrap);
        const netHint = el("div", "text-[11px] text-[var(--color-faint)] mt-2",
            t("procNetHint", "网络速率仅在进程处于独立网络命名空间时可获取；连接数为该进程实际持有的 socket 数量。"));
        netHint.setAttribute("data-i18n", "procNetHint");
        c.appendChild(netHint);
        sec.appendChild(c);
    }

    function updateProcess(snap) {
        const list = snap.real_time_data.processes || snap.processes || [];
        if (!refs.procBody) return;
        if (!list.length) {
            refs.procBody.innerHTML = `<tr><td colspan="8" class="py-4 text-center text-[var(--color-faint)]">—</td></tr>`;
            return;
        }
        // 仅在数量变化时全量重建，避免每秒重排抖动
        if (refs.procBody.childElementCount !== list.length) {
            refs.procBody.innerHTML = "";
            list.forEach(() => {
                const tr = el("tr");
                tr.style.borderBottom = "1px solid var(--color-border)";
                tr.innerHTML = `<td class="py-1.5 pr-3 font-mono text-[12px] text-[var(--color-subtle)] proc-pid"></td>
                    <td class="py-1.5 pr-3 proc-name" style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></td>
                    <td class="py-1.5 pr-3 text-right proc-cpu font-medium"></td>
                    <td class="py-1.5 pr-3 text-right proc-mem"></td>
                    <td class="py-1.5 pr-3 text-right proc-disk text-[12px] text-[var(--color-subtle)]"></td>
                    <td class="py-1.5 pr-3 text-right proc-net text-[12px] text-[var(--color-subtle)]"></td>
                    <td class="py-1.5 pr-3 text-right proc-conns text-[12px] text-[var(--color-subtle)]"></td>
                    <td class="py-1.5 pr-3 text-right proc-gpu"></td>`;
                refs.procBody.appendChild(tr);
            });
        }
        list.forEach((p, i) => {
            const tr = refs.procBody.children[i];
            if (!tr) return;
            tr.querySelector(".proc-pid").textContent = p.pid;
            tr.querySelector(".proc-name").textContent = p.name;
            tr.querySelector(".proc-name").title = p.name;
            const cpu = tr.querySelector(".proc-cpu"); cpu.textContent = p.cpu + "%"; cpu.style.color = colorByPct(p.cpu);
            tr.querySelector(".proc-mem").textContent = p.mem + "%";
            tr.querySelector(".proc-disk").textContent = `${p.disk_read} / ${p.disk_write} KB/s`;
            const netCell = tr.querySelector(".proc-net");
            netCell.textContent = p.net_down != null ? `${p.net_down} / ${p.net_up} KB/s` : "—";
            tr.querySelector(".proc-conns").textContent = p.net_conns != null ? p.net_conns : "—";
            const gpu = tr.querySelector(".proc-gpu");
            gpu.textContent = p.gpu ? p.gpu + " MB" : "—";
            gpu.style.color = p.gpu ? "var(--color-orange)" : "var(--color-faint)";
        });
    }

    /* ============ 模块更新（每次快照） ============ */
    function updateBasic(snap) {
        const hw = snap.hardware_info || {};
        const rt = snap.real_time_data || {};
        const cpu = hw.cpu || {}, mem = hw.memory || {}, net = hw.network || [], gpu = hw.gpu || {};
        refs.bCpu.textContent = txt(cpu.model);
        refs.bCore.textContent = `${cpu.cores || 0} / ${cpu.physical_cores || 0}`;
        refs.bMem.textContent = mem.total != null ? mem.total : "—";
        $("#b-gpu").textContent = txt(gpu.model);
        $("#b-net").textContent = net.map((n) => n.name).join(", ") || "—";
        refs.bUptime.textContent = fmtUptime(rt.boot_time);
        const load = (rt.system_load || []).slice(-1)[0]?.[1];
        $("#b-load").textContent = load != null ? load : "—";
        const proc = (rt.process_count || []).slice(-1)[0]?.[1];
        $("#b-proc").textContent = proc != null ? proc : "—";
        refs.bMemModel.textContent = txt(mem.model);
        refs.bMemFreq.textContent = mem.mem_frequency != null ? mem.mem_frequency : "—";
        const sysinfo = hw.system || {};
        refs.bOs.textContent = txt(sysinfo.os);
        refs.bArch.textContent = txt(sysinfo.arch);
        refs.bLang.textContent = txt(sysinfo.lang);
        refs.bBoot.textContent = fmtUptime(sysinfo.boot_time);
    }

    function updateCpu(snap) {
        const rt = snap.real_time_data || {};
        const usage = rt.cpu_usage || [];
        const last = usage.length ? usage[usage.length - 1][1] : 0;
        $("#cpu-val").textContent = Number(last).toFixed(1);
        setBar(refs.cpuFill, last);

        const cores = rt.cpu_core_usage || [];
        if (cores.length !== refs.cpuCores.childElementCount) {
            refs.cpuCores.innerHTML = "";
            refs.coreFills = [];
            cores.forEach((u, i) => {
                const row = el("div");
                row.innerHTML = `<div class="flex justify-between text-[12px] mb-1">
                    <span class="text-[var(--color-subtle)]">#${i}</span>
                    <span class="font-medium core-val">${Math.round(u)}%</span></div>`;
                const track = el("div", "bar-track"); const fill = el("div", "bar-fill");
                track.appendChild(fill); row.appendChild(track);
                refs.cpuCores.appendChild(row);
                refs.coreFills.push({ fill, val: row.querySelector(".core-val") });
            });
        }
        cores.forEach((u, i) => {
            if (refs.coreFills[i]) { setBar(refs.coreFills[i].fill, u); refs.coreFills[i].val.textContent = Math.round(u) + "%"; }
        });

        // 每核频率（只渲染实际读到的，不强行扩展到与占用核心数一致，
        // 否则虚拟化环境里会多出大量「—」）。
        const coreFreqs = rt.cpu_core_freq || [];
        if (coreFreqs.length !== refs.cpuCoreFreqs.childElementCount) {
            refs.cpuCoreFreqs.innerHTML = "";
            refs.coreFreqVals = [];
            coreFreqs.forEach((_, i) => {
                const row = el("div");
                row.innerHTML = `<div class="flex justify-between text-[12px] mb-1">
                    <span class="text-[var(--color-subtle)]">#${i}</span>
                    <span class="font-medium core-freq-val">—</span></div>`;
                refs.cpuCoreFreqs.appendChild(row);
                refs.coreFreqVals.push(row.querySelector(".core-freq-val"));
            });
        }
        coreFreqs.forEach((v, i) => {
            if (refs.coreFreqVals[i]) {
                refs.coreFreqVals[i].textContent = v != null ? Math.round(v) + " MHz" : "—";
            }
        });

        // 折叠/提示策略：
        //  - 完全读不到频率（cpu_core_freq_available=false）→ 折叠两块并提示
        //  - 读到了但数量与占用核心不一致（QEMU/LXC 常见）→ 不折叠，仅附简短说明
        const freqAvailable = rt.cpu_core_freq_available !== false;
        const consistent = rt.cpu_cores_consistent !== false;
        if (!freqAvailable) {
            applyCoreAutoCollapse(true, t("coreFreqNone", "无法读取每核心频率，已默认收起"));
        } else if (!consistent) {
            applyCoreAutoCollapse(false, t("coreFreqPartial",
                "仅检测到 {n} 个核心频率，无法与 {m} 个占用核心一一对应")
                .replace("{n}", coreFreqs.length).replace("{m}", cores.length));
        } else {
            applyCoreAutoCollapse(false, "");
        }

        const freq = rt.cpu_freq || [];
        const fLast = freq.length ? freq[freq.length - 1][1] : 0;
        $("#cpu-freq-val").textContent = Math.round(fLast);
        renderCpuCharts(snap);
    }
    function renderCpuCharts(snap) {
        const rt = (snap || lastSnap || {}).real_time_data || {};
        const usage = rt.cpu_usage || [];
        const freq = rt.cpu_freq || [];
        const ch = ensureChart("cpu-chart");
        if (ch) ch.setOption(lineOption(usage, "rgb(0,113,227)", "%"));
        const fh = ensureChart("cpu-freq-chart");
        if (fh) fh.setOption(lineOption(freq, "rgb(52,199,89)", ""));
    }

    function updateMemory(snap) {
        const rt = snap.real_time_data || {};
        const mem = (snap.hardware_info || {}).memory || {};
        const usage = rt.mem_usage || [];
        const last = usage.length ? usage[usage.length - 1][1] : 0;
        const totalGb = mem.total || 0;
        const usedGb = (totalGb * last) / 100;
        refs.memUsed.textContent = usedGb.toFixed(1);
        refs.memUsed.nextSibling.textContent = "/ " + totalGb + " GB";
        $("#mem-pct").textContent = Number(last).toFixed(1) + "%";
        setBar(refs.memFill, last);
        refs.memTotal.textContent = totalGb;
        refs.memUsedD.textContent = usedGb.toFixed(1);
        refs.memFree.textContent = (totalGb - usedGb).toFixed(1);
        refs.memModel.textContent = txt(mem.model);
        refs.memFreq.textContent = mem.mem_frequency != null ? mem.mem_frequency : "—";

        // 交换分区 / 页面文件
        const swap = (snap.hardware_info || {}).swap || {};
        const swapTotal = swap.total || 0;
        const swapUsed = swap.used || 0;
        const swapPct = swap.percent || (swapTotal ? (swapUsed / swapTotal * 100) : 0);
        if (swapTotal > 0) {
            refs.swapUsed.textContent = swapUsed.toFixed(1);
            refs.swapUsed.nextSibling.textContent = "/ " + swapTotal + " GB";
            $("#swap-pct").textContent = Number(swapPct).toFixed(1) + "%";
            setBar(refs.swapFill, swapPct);
            let html = `<div><span class="text-[var(--color-subtle)]">${t("swapFree", "空闲")}:</span> <span class="font-medium">${(swap.free || 0).toFixed(1)} GB</span></div>`;
            html += `<div><span class="text-[var(--color-subtle)]">${t("swapSin", "换入")}:</span> <span class="font-medium">${(swap.sin || 0).toFixed(2)} GB</span></div>`;
            html += `<div><span class="text-[var(--color-subtle)]">${t("swapSout", "换出")}:</span> <span class="font-medium">${(swap.sout || 0).toFixed(2)} GB</span></div>`;
            const pfs = swap.pagefiles || [];
            if (pfs.length) {
                pfs.forEach((pf, i) => {
                    const size = pf.system_managed ? t("swapAuto", "系统托管") :
                        `${pf.initial_size_mb}~${pf.maximum_size_mb} MB`;
                    html += `<div class="col-span-2 sm:col-span-3"><span class="text-[var(--color-subtle)]">${esc(pf.name)}:</span> <span class="font-medium">${size}</span></div>`;
                });
            }
            refs.swapDetail.innerHTML = html;
        } else {
            refs.swapUsed.textContent = "0";
            refs.swapUsed.nextSibling.textContent = "/ 0 GB";
            $("#swap-pct").textContent = "—";
            setBar(refs.swapFill, 0);
            refs.swapDetail.innerHTML = `<div class="col-span-2 sm:col-span-3 text-[var(--color-faint)]">${t("swapNone", "未检测到交换分区 / 页面文件")}</div>`;
        }

        renderMemCharts(snap);
    }
    function renderMemCharts(snap) {
        const usage = ((snap || lastSnap || {}).real_time_data || {}).mem_usage || [];
        const ch = ensureChart("mem-chart");
        if (ch) ch.setOption(lineOption(usage, "rgb(255,159,10)", "%"));
    }

    function updateDisk(snap) {
        const hw = snap.hardware_info || {};
        const disks = snap.disk_usage || hw.disks || [];
        const physicalDisks = hw.physical_disks || [];
        if (!disks.length) {
            refs.diskGrid.innerHTML = `<div class="card"><div class="text-[var(--color-faint)] text-[14px]">—</div></div>`;
            return;
        }
        // 按物理磁盘聚合分区
        const byDisk = {};
        disks.forEach((d) => {
            const pd = d.physical_disk || d.device;
            (byDisk[pd] = byDisk[pd] || []).push(d);
        });
        const pdList = physicalDisks.length ? physicalDisks : Object.keys(byDisk);

        // 仅在物理磁盘集合变化时重建卡片
        const curKeys = Object.keys(refs.diskCards);
        if (curKeys.length !== pdList.length || pdList.some((k) => !refs.diskCards[k])) {
            refs.diskGrid.innerHTML = "";
            refs.diskCards = {};
            pdList.forEach((pd) => {
                const parts = byDisk[pd] || [];
                const c = el("div", "card");
                const head = el("div", "flex items-baseline justify-between mb-2");
                const total = parts.reduce((s, p) => s + (p.total || 0), 0);
                head.innerHTML = `<span class="font-medium text-[15px]">${esc(pd)}</span>
                    <span class="text-[12px] text-[var(--color-faint)]">${t("diskTotal", "合计")} ${total.toFixed(1)} GB · ${parts.length} ${t("partitions", "分区")}</span>`;
                c.appendChild(head);
                // 分区列表
                const plist = el("div", "flex flex-col gap-2 mb-2");
                const fills = [];
                parts.forEach((p) => {
                    const row = el("div");
                    row.innerHTML = `<div class="flex items-baseline justify-between text-[13px] mb-1">
                        <span class="font-medium">${esc(p.device)}</span>
                        <span class="text-[12px] text-[var(--color-faint)]">${esc(p.fstype)} · ${esc(p.mountpoint)}</span>
                        <span class="text-[12px] text-[var(--color-subtle)]">${p.used}/${p.total} GB</span>
                        <span class="disk-pct font-medium ml-2" style="min-width:42px;text-align:right">0%</span></div>`;
                    const track = el("div", "bar-track"); const fill = el("div", "bar-fill"); track.appendChild(fill);
                    row.appendChild(track);
                    const inodeLine = el("div", "text-[11px] text-[var(--color-faint)] mt-1 disk-inode");
                    row.appendChild(inodeLine);
                    plist.appendChild(row);
                    fills.push({ fill, pct: row.querySelector(".disk-pct"), inode: inodeLine, data: p });
                });
                c.appendChild(plist);
                // IO 图表（读写 + 等待）
                const chart = el("div", "chart-box"); const chartId = "disk-io-" + pd.replace(/[^a-zA-Z0-9]/g, "_");
                chart.id = chartId; chart.style.cssText = "height:180px;margin-top:8px";
                c.appendChild(chart);
                refs.diskGrid.appendChild(c);
                refs.diskCards[pd] = { card: c, parts: plist, fills, chartId, total };
            });
        }
        // 增量更新分区使用率
        pdList.forEach((pd) => {
            const ref = refs.diskCards[pd];
            if (!ref) return;
            ref.fills.forEach((f) => {
                // 卡片只在磁盘集合变化时重建，因此这里按设备+挂载点取最新数据，
                // 否则容量与 inode 会一直停留在构建卡片那一刻的数值。
                const fresh = disks.find((d) => d.device === f.data.device
                    && d.mountpoint === f.data.mountpoint) || f.data;
                const pct = fresh.usage_percent ?? 0;
                setBar(f.fill, pct);
                f.pct.textContent = pct + "%";
                f.pct.style.color = colorByPct(pct);
                if (f.inode) {
                    if (fresh.inode_percent == null) {
                        f.inode.textContent = t("inodesNone", "不支持 inode 统计");
                        f.inode.style.color = "";
                    } else {
                        f.inode.textContent = `${t("inodes", "inode 使用率")} ${fresh.inode_used}/${fresh.inode_total} (${fresh.inode_percent}%)`;
                        f.inode.style.color = colorByPct(fresh.inode_percent);
                    }
                }
            });
        });
        renderDiskCharts(snap);
    }

    function renderDiskCharts(snap) {
        const diskIo = (snap || lastSnap || {}).real_time_data || {};
        const io = diskIo.disk_io || {};
        Object.keys(refs.diskCards || {}).forEach((pd) => {
            const ref = refs.diskCards[pd];
            const series = io[pd];
            const ch = ensureChart(ref.chartId);
            if (!ch) return;  // 容器隐藏或零尺寸时跳过，待激活时渲染
            if (!series) {
                // 无 IO 数据（如容器无 /proc/diskstats 权限）时给出提示，而非空白图表
                ch.clear();
                ch.setOption({
                    title: {
                        text: t("diskIoNone", "暂无磁盘 IO 数据（可能需要更高权限）"),
                        left: "center", top: "middle",
                        textStyle: { color: cssVar("--color-faint"), fontSize: 12, fontWeight: "normal" }
                    }
                });
                return;
            }
            // 窄屏压缩左右留白与字号，避免标签被裁切
            const narrow = window.innerWidth < 640;
            const gridL = narrow ? 38 : 48, gridR = narrow ? 34 : 48;
            const fs = narrow ? 9 : 10;
            const option = {
                // 显式隐藏提示标题：setOption 默认为合并模式，若不覆盖 title，
                // 之前「无数据」时写入的提示文字会残留在已有图表上。
                title: { show: false },
                grid: { left: gridL, right: gridR, top: 30, bottom: narrow ? 20 : 24 },
                tooltip: { trigger: "axis" },
                legend: {
                    data: [t("read", "读取"), t("write", "写入"), t("ioWait", "等待")],
                    textStyle: { color: cssVar("--color-subtle"), fontSize: fs },
                    top: 0,
                    itemWidth: narrow ? 12 : 25,
                    itemHeight: narrow ? 8 : 14
                },
                xAxis: { type: "time", axisLabel: { color: cssVar("--color-faint"), fontSize: fs, hideOverlap: true }, axisLine: { lineStyle: { color: cssVar("--color-border") } } },
                yAxis: [
                    { type: "value", name: "KB/s", nameTextStyle: { color: cssVar("--color-faint"), fontSize: 10 },
                      axisLabel: { color: cssVar("--color-faint"), fontSize: 10 }, splitLine: { lineStyle: { color: cssVar("--color-border") } } },
                    { type: "value", name: "%", min: 0, max: 100, position: "right",
                      axisLabel: { color: cssVar("--color-faint"), fontSize: 10 }, splitLine: { show: false } }
                ],
                series: [
                    { name: t("read", "读取"), type: "line", showSymbol: false, smooth: true, yAxisIndex: 0,
                      lineStyle: { width: 1.5, color: "rgb(10,132,255)" }, itemStyle: { color: "rgb(10,132,255)" },
                      areaStyle: { color: "rgba(10,132,255,0.12)" }, data: series.read || [] },
                    { name: t("write", "写入"), type: "line", showSymbol: false, smooth: true, yAxisIndex: 0,
                      lineStyle: { width: 1.5, color: "rgb(255,59,48)" }, itemStyle: { color: "rgb(255,59,48)" },
                      areaStyle: { color: "rgba(255,59,48,0.12)" }, data: series.write || [] },
                    { name: t("ioWait", "等待"), type: "line", showSymbol: false, smooth: true, yAxisIndex: 1,
                      lineStyle: { width: 1.5, color: "rgb(255,149,0)", type: "dashed" }, itemStyle: { color: "rgb(255,149,0)" },
                      data: series.busy || [] }
                ]
            };
            ch.setOption(option);
        });
    }

    function updateGpu(snap) {
        const hw = snap.hardware_info || {};
        const info = hw.gpu || {}, det = hw.gpu_details || {};
        const sec = $("#sec-gpu");
        const hasGpu = det.available || info.available;
        // 切换 有/无 显卡视图
        if (hasGpu === refs._gpuHas) {
            // 仅更新数值
        } else {
            refs._gpuHas = hasGpu;
            sec.innerHTML = "";
            if (!hasGpu) { sec.appendChild(refs.gpuEmpty); return; }
            buildGpuContent();
        }
        if (!hasGpu) return;
        refs.gpuModel.textContent = txt(info.model || det.model);
        // 利用率：优先用硬件详情里的静态值，否则回退到实时采集（Intel 等无 NVML 显卡）
        if (det.utilization != null) {
            refs.gpuUsage.textContent = det.utilization;
        } else {
            const last = ((snap.real_time_data || {}).gpu_usage || []);
            refs.gpuUsage.textContent = last.length ? Number(last[last.length - 1][1]).toFixed(1) : "—";
        }
        refs.gpuTemp.textContent = det.temperature != null ? det.temperature : "—";
        // 频率：优先硬件详情静态值，否则回退到实时 Intel 详情
        const intelDet = (snap.real_time_data || {}).gpu_intel_details;
        if (det.frequency != null) {
            refs.gpuFreq.textContent = det.frequency;
        } else if (intelDet && intelDet.frequency != null) {
            refs.gpuFreq.textContent = intelDet.frequency;
        } else {
            refs.gpuFreq.textContent = "—";
        }
        refs.gpuMemTotal.textContent = det.memory_total != null ? det.memory_total : "—";
        refs.gpuMemUsed.textContent = det.memory_used != null ? det.memory_used : "—";
        refs.gpuPower.textContent = det.power_draw != null ? det.power_draw : "—";
        refs.gpuPowerLimit.textContent = det.power_limit != null ? det.power_limit : "—";
        renderGpuCharts(snap);
    }
    function renderGpuCharts(snap) {
        const usage = ((snap || lastSnap || {}).real_time_data || {}).gpu_usage || [];
        const ch = ensureChart("gpu-chart");
        if (ch) ch.setOption(lineOption(usage, "rgb(175,82,222)", "%"));
    }
    function buildGpuContent() {
        const sec = $("#sec-gpu");
        if (charts["gpu-chart"]) { charts["gpu-chart"].dispose(); delete charts["gpu-chart"]; }
        const grid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");
        const g = card("gpu");
        refs.gpuModel = metricRow(g, "model", "gpu-model", "");
        refs.gpuUsage = metricRow(g, "usage", "gpu-usage", "%");
        refs.gpuTemp = metricRow(g, "temp", "gpu-temp", "°C");
        refs.gpuFreq = metricRow(g, "freq", "gpu-freq", "MHz");
        const gchart = el("div", "chart-box"); gchart.id = "gpu-chart"; gchart.style.cssText = "height:160px;margin-top:12px";
        g.appendChild(gchart);
        grid.appendChild(g);
        const gm = card("gpuMem");
        refs.gpuMemTotal = metricRow(gm, "memTotal", "gpu-memtotal", "MB");
        refs.gpuMemUsed = metricRow(gm, "memUsed", "gpu-memused", "MB");
        refs.gpuPower = metricRow(gm, "power", "gpu-power", "W");
        refs.gpuPowerLimit = metricRow(gm, "powerLimit", "gpu-powerlimit", "W");
        grid.appendChild(gm);
        sec.appendChild(grid);
        if (refs.gpuHint) sec.appendChild(refs.gpuHint);
    }

    function updateNetwork(snap) {
        const rt = snap.real_time_data || {};
        const up = rt.net_upload_speed || [], down = rt.net_download_speed || [];
        const upLast = up.length ? up[up.length - 1][1] : 0;
        const downLast = down.length ? down[down.length - 1][1] : 0;
        $("#net-down").textContent = Number(downLast).toFixed(1);
        $("#net-up").textContent = Number(upLast).toFixed(1);

        // 各网卡实时上传/下载
        const net = (snap.hardware_info || {}).network || [];
        const perNic = rt.net_io_per_nic || {};
        const nicOrder = net.map((n) => n.name);
        // 默认选中第一张网卡
        if (!refs.netSelectedNic && nicOrder.length) refs.netSelectedNic = nicOrder[0];

        if (refs.netList.childElementCount !== net.length) {
            refs.netList.innerHTML = "";
            net.forEach((n) => {
                const row = el("div", "flex items-center justify-between py-1.5 px-2 rounded-lg cursor-pointer");
                row.style.transition = "background .15s";
                row.innerHTML = `<span class="metric-label nic-name">${esc(n.name)}</span>
                    <span class="text-[12px] font-mono nic-rate text-[var(--color-subtle)]"></span>`;
                row.addEventListener("click", () => {
                    refs.netSelectedNic = n.name;
                    highlightNic();
                    renderNicChart(snap);
                });
                refs.netList.appendChild(row);
            });
        }
        net.forEach((n, i) => {
            const row = refs.netList.children[i];
            if (!row) return;
            const s = (perNic[n.name] || {});
            const dLast = (s.down || [])[0] ? s.down[s.down.length - 1][1] : 0;
            const uLast = (s.up || [])[0] ? s.up[s.up.length - 1][1] : 0;
            row.querySelector(".nic-rate").textContent = `↓ ${dLast.toFixed(1)}  ↑ ${uLast.toFixed(1)} KB/s`;
        });
        highlightNic();

        renderNetCharts(snap);
        renderNicChart(snap);
    }

    function highlightNic() {
        if (!refs.netList) return;
        Array.from(refs.netList.children).forEach((row) => {
            const active = row.querySelector(".nic-name").textContent === refs.netSelectedNic;
            row.style.background = active ? "var(--color-accent-soft)" : "transparent";
        });
    }
    // 流量图 Y 轴上限：取 P90 并留余量，避免个别尖峰把 Y 轴撑到几千、
    // 日常几十 KB/s 的曲线被压成贴底直线。尖峰仍可见（顶到天花板），tooltip 显示真实值。
    function trafficAxisMax(...seriesList) {
        const vals = [];
        seriesList.forEach((s) => (s || []).forEach((p) => {
            if (p && Number.isFinite(p[1])) vals.push(p[1]);
        }));
        if (!vals.length) return 100;
        vals.sort((a, b) => a - b);
        const q90 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.9))];
        return Math.max(50, Math.ceil(q90 * 1.3 / 50) * 50);
    }

    function renderNetCharts(snap) {
        const rt = (snap || lastSnap || {}).real_time_data || {};
        const up = rt.net_upload_speed || [], down = rt.net_download_speed || [];
        const ch = ensureChart("net-chart");
        if (ch) {
            ch.setOption({
                grid: { left: 44, right: 16, top: 30, bottom: 24 },
                tooltip: { trigger: "axis" },
                legend: { data: [t("download", "下载"), t("upload", "上传")], textStyle: { color: cssVar("--color-subtle") }, top: 0, right: 0 },
                xAxis: { type: "time", axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: cssVar("--color-faint"), fontSize: 11 } },
                yAxis: { type: "value", max: trafficAxisMax(down, up), axisLabel: { color: cssVar("--color-faint"), fontSize: 11 }, splitLine: { lineStyle: { color: "rgba(128,128,128,.12)" } } },
                series: [
                    { name: t("download", "下载"), type: "line", showSymbol: false, smooth: true, data: down, lineStyle: { width: 2, color: "rgb(52,199,89)" }, areaStyle: { color: "rgba(52,199,89,.12)" } },
                    { name: t("upload", "上传"), type: "line", showSymbol: false, smooth: true, data: up, lineStyle: { width: 2, color: "rgb(255,159,10)" }, areaStyle: { color: "rgba(255,159,10,.12)" } },
                ],
            });
        }
    }

    function renderNicChart(snap) {
        const rt = (snap || lastSnap || {}).real_time_data || {};
        const perNic = rt.net_io_per_nic || {};
        const nic = refs.netSelectedNic;
        const ch = ensureChart("net-nic-chart");
        if (!ch) return;
        const series = (nic && perNic[nic]) || { up: [], down: [] };
        if (refs.nicSelected) refs.nicSelected.textContent = `${txt(nic || "—")} · ${t("nicTraffic", "网卡流量")}`;
        ch.setOption({
            grid: { left: 44, right: 16, top: 30, bottom: 24 },
            tooltip: { trigger: "axis" },
            legend: { data: [t("download", "下载"), t("upload", "上传")], textStyle: { color: cssVar("--color-subtle") }, top: 0, right: 0 },
            xAxis: { type: "time", axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: cssVar("--color-faint"), fontSize: 11 } },
            yAxis: { type: "value", max: trafficAxisMax(series.down || [], series.up || []), axisLabel: { color: cssVar("--color-faint"), fontSize: 11 }, splitLine: { lineStyle: { color: "rgba(128,128,128,.12)" } } },
            series: [
                { name: t("download", "下载"), type: "line", showSymbol: false, smooth: true, data: series.down || [], lineStyle: { width: 2, color: "rgb(52,199,89)" }, areaStyle: { color: "rgba(52,199,89,.12)" } },
                { name: t("upload", "上传"), type: "line", showSymbol: false, smooth: true, data: series.up || [], lineStyle: { width: 2, color: "rgb(255,159,10)" }, areaStyle: { color: "rgba(255,159,10,.12)" } },
            ],
        });
    }

    let lastSnap = null;
    function firstRender(snap) {
        lastSnap = snap;
        buildBasic(); buildCpu(); buildMemory(); buildDisk(); buildGpu(); buildSensors(); buildDocker(); buildNetwork(); buildProcess();
        updateAll(snap);
        // 基础信息模块默认可见（无图表）；其余模块的图表在「首次激活」时再 init
    }
    function updateAll(snap) {
        lastSnap = snap;
        updateBasic(snap); updateCpu(snap); updateMemory(snap); updateDisk(snap); updateGpu(snap); updateSensors(snap); updateDocker(snap); updateNetwork(snap); updateProcess(snap);
    }
    // 某模块被激活（可见）时，渲染其图表（此时容器尺寸正确）
    function activateCharts(section) {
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
    let connOk = null;
    function setStatus(ok) {
        connOk = !!ok;
        const dot = $("#status-dot"), txt = $("#status-text");
        dot.style.background = ok ? "var(--color-green)" : "var(--color-red)";
        txt.textContent = ok ? t("connected", "已连接") : t("disconnected", "连接断开");
        // 移动端顶栏也有一个状态点，同步颜色
        const mDot = $("#mobile-status-dot");
        if (mDot) mDot.style.background = ok ? "var(--color-green)" : "var(--color-red)";
    }

    /* ============ 侧边栏 ============ */
    const NAV = [
        { i18n: "navBasic",   section: "basic" },
        { i18n: "navCpu",     section: "cpu" },
        { i18n: "navMemory",  section: "memory" },
        { i18n: "navDisk",    section: "disk" },
        { i18n: "navGpu",     section: "gpu" },
        { i18n: "navSensors", section: "sensors" },
        { i18n: "navDocker",   section: "docker" },
        { i18n: "navNetwork", section: "network" },
        { i18n: "navProcess", section: "process" },
    ];
    function buildNav() {
        const nav = $("#sidebar-nav");
        const activeSection = (nav.querySelector(".nav-item.active") || {}).dataset &&
            nav.querySelector(".nav-item.active").dataset.section;
        nav.innerHTML = "";
        NAV.forEach((item) => {
            const a = el("div", "nav-item");
            if (item.section === activeSection) a.classList.add("active");
            a.dataset.section = item.section;
            a.innerHTML = `<span class="dot"></span><span>${t(item.i18n, item.i18n)}</span>`;
            a.addEventListener("click", () => switchSection(item.section, a));
            nav.appendChild(a);
        });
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

    function switchSection(section, node) {
        document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
        node.classList.add("active");
        if (isNarrow()) closeDrawer(); // 窄屏选完页面自动收起抽屉
        document.querySelectorAll(".section").forEach((s) => s.classList.remove("active"));
        const target = document.querySelector(`.section[data-section="${section}"]`);
        if (target) target.classList.add("active");
        setCookie("section", section);
        // 下一帧布局完成后渲染该模块图表（容器此时已可见，尺寸正确）
        requestAnimationFrame(() => {
            activateCharts(section);
            Object.values(charts).forEach((c) => c.resize());
        });
    }

    // WebUI 标题自定义：config.web_ui 启用且当前语言有配置时，用配置值覆盖 i18n 默认文本
    function effectiveText(i18nKey, def) {
        const sub = (webUiCfg || {})[i18nKey];
        if (sub && sub.enable && sub.lang && sub.lang[lang]) {
            return sub.lang[lang];
        }
        return t(i18nKey, def);
    }

    function applyI18n() {
        document.querySelectorAll("[data-i18n]").forEach((e) => {
            const key = e.getAttribute("data-i18n");
            // pageTitle（页面大标题）允许被 web_ui.web_title 覆盖
            if (key === "pageTitle") {
                e.textContent = effectiveText("web_title", "系统概览");
            } else {
                e.textContent = t(key, key);
            }
        });
        // 侧边栏导航文字（无 data-i18n 属性，需单独刷新）
        document.querySelectorAll(".nav-item").forEach((n) => {
            const item = NAV.find((x) => x.section === n.dataset.section);
            if (item) n.querySelector("span:last-child").textContent = t(item.i18n, item.i18n);
        });
        // 浏览器标签页标题，可被 web_ui.page_title 覆盖
        document.title = effectiveText("page_title", "系统监控面板");
        // #status-text 带 data-i18n="connecting"，上面会被重置回「连接中…」；
        // 若已确定连接状态，用新语言重新渲染真实状态（已连接 / 连接断开）。
        if (connOk !== null) setStatus(connOk);
    }

    /* ============ 语言切换 ============ */
    // 卡片内大量文本（metric 标签、磁盘/网络/进程表头等）在 build 阶段用 t() 写死，
    // 切换语言后仅靠 applyI18n 刷新不了，因此切换语言时整体重建界面静态结构。
    function rebuildUI() {
        // 先释放旧图表实例，避免持有已移除的 DOM
        Object.values(charts).forEach((c) => { try { c && c.dispose(); } catch (e) {} });
        for (const k in charts) delete charts[k];
        // 卡片已被重建（无 collapsed 类），需让自动折叠策略重新应用一次
        _autoCollapseApplied = null;
        // 保留用户已选中的网卡，避免切换语言后跳回第一张
        const keepNic = refs.netSelectedNic;
        ["sec-basic", "sec-cpu", "sec-memory", "sec-disk", "sec-gpu", "sec-sensors", "sec-docker", "sec-network", "sec-process"]
            .forEach((id) => { const s = document.getElementById(id); if (s) s.innerHTML = ""; });
        built = false;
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
    function setLang(next) {
        if (!LANGS[next]) return;
        lang = next;
        T = LANGS[lang] || {};
        setCookie("lang", lang);
        document.documentElement.lang = lang;
        rebuildUI();
        const sel = $("#lang-select"); if (sel) sel.value = lang;
    }

    /* ============ 主题切换 ============ */
    function setTheme(mode) {
        if (mode === "light" || mode === "dark") document.documentElement.dataset.theme = mode;
        else delete document.documentElement.dataset.theme;
        setCookie("theme", mode);
        const sel = $("#theme-select"); if (sel) sel.value = mode;
        // ECharts 在 canvas 渲染，需重渲染以套用新 CSS 变量色
        if (lastSnap) {
            requestAnimationFrame(() => {
                const activeSection = document.querySelector(".section.active");
                const sec = activeSection ? activeSection.dataset.section : "basic";
                activateCharts(sec);
                Object.values(charts).forEach((c) => c && c.resize());
            });
        }
    }

    /* ============ 自定义背景 ============ */
    const BG_CANDIDATES = ["/public/background.jpg", "/public/background.png", "/public/background.webp"];
    function applyBackground() {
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

    /* ============ 数据连接 ============ */
    let built = false;
    function onSnapshot(snap) {
        if (!snap || !snap.real_time_data) return;
        if (!built) { firstRender(snap); built = true; }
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
        document.documentElement.lang = lang;
        // 拉取 WebUI 配置（标题自定义等），拿到后再渲染文案
        fetch("/api/config").then((r) => r.json()).then((cfg) => {
            if (cfg && cfg.web_ui) webUiCfg = cfg.web_ui;
            applyI18n();
        }).catch(() => {});
        buildNav();
        // 恢复上次打开的页面（cookie）
        const savedSection = getCookie("section");
        if (savedSection && NAV.some((n) => n.section === savedSection)) {
            const node = document.querySelector(`.nav-item[data-section="${savedSection}"]`);
            if (node) switchSection(savedSection, node);
        }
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

    /* ============ 语言 / 主题控件 ============ */
    function initControls() {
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
            if (savedTheme === "light" || savedTheme === "dark") document.documentElement.dataset.theme = savedTheme;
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

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
})();

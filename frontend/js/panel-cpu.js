/* CPU 监控面板（含每核卡片折叠策略） */

import {
    $, el, t, refs, lastSnap, card, metricRow, setBar,
    ensureChart, lineOption, autoCollapsed, setAutoCollapsed,
} from './core.js';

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
    if (autoCollapsed === target) return;
    setAutoCollapsed(target);
    setCoreCardsCollapsed(target);
}
export function toggleCoreCards() {
    const cardA = $("#card-cpu-cores");
    if (!cardA) return;
    // 仅切换折叠，不改动自动目标，也不清空提示
    setCoreCardsCollapsed(!cardA.classList.contains("collapsed"));
}

export function buildCpu() {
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

export function updateCpu(snap) {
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

    // 每核频率（只渲染实际读到的，不强行扩展到与占用核心数一致）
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
    //  - 完全读不到频率 → 折叠两块并提示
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

export function renderCpuCharts(snap) {
    const rt = (snap || lastSnap || {}).real_time_data || {};
    const usage = rt.cpu_usage || [];
    const freq = rt.cpu_freq || [];
    const ch = ensureChart("cpu-chart");
    if (ch) ch.setOption(lineOption(usage, "rgb(0,113,227)", "%"));
    const fh = ensureChart("cpu-freq-chart");
    if (fh) fh.setOption(lineOption(freq, "rgb(52,199,89)", ""));
}

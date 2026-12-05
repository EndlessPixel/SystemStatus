/* 网络监控面板（整体流量 + 每网卡列表 + 选中网卡曲线） */

import {
    $, el, t, refs, lastSnap, cssVar, esc, txt, card, ensureChart,
} from './core.js';

// 流量图 Y 轴上限：取 P90 并留余量，避免个别尖峰把 Y 轴撑到几千、
// 日常几十 KB/s 的曲线被压成贴底直线。尖峰仍可见（顶到天花板），tooltip 显示真实值。
export function trafficAxisMax(...seriesList) {
    const vals = [];
    seriesList.forEach((s) => (s || []).forEach((p) => {
        if (p && Number.isFinite(p[1])) vals.push(p[1]);
    }));
    if (!vals.length) return 100;
    vals.sort((a, b) => a - b);
    const q90 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.9))];
    return Math.max(50, Math.ceil(q90 * 1.3 / 50) * 50);
}

export function buildNetwork() {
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

function highlightNic() {
    if (!refs.netList) return;
    Array.from(refs.netList.children).forEach((row) => {
        const active = row.querySelector(".nic-name").textContent === refs.netSelectedNic;
        row.style.background = active ? "var(--color-accent-soft)" : "transparent";
    });
}

export function updateNetwork(snap) {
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

export function renderNetCharts(snap) {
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

export function renderNicChart(snap) {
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

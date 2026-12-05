/* 硬盘监控面板（分区容量 + inode + IO 图表） */

import {
    $, el, t, refs, lastSnap, cssVar, esc, setBar, colorByPct, ensureChart,
} from './core.js';

export function buildDisk() {
    const sec = $("#sec-disk");
    sec.innerHTML = "";
    refs.diskGrid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");
    sec.appendChild(refs.diskGrid);
    refs.diskCards = {};  // physical_disk -> {card, parts, fills, chartId}
}

export function updateDisk(snap) {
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

export function renderDiskCharts(snap) {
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

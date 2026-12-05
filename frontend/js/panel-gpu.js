/* GPU 监控面板 */

import {
    $, el, t, refs, charts, lastSnap, card, metricRow, txt,
    ensureChart, lineOption,
} from './core.js';

export function buildGpu() {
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

export function buildGpuContent() {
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

export function updateGpu(snap) {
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

export function renderGpuCharts(snap) {
    const usage = ((snap || lastSnap || {}).real_time_data || {}).gpu_usage || [];
    const ch = ensureChart("gpu-chart");
    if (ch) ch.setOption(lineOption(usage, "rgb(175,82,222)", "%"));
}

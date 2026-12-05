/* 基础信息面板 */

import { $, el, t, refs, card, metricRow, txt, fmtUptime } from './core.js';

export function buildBasic() {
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

export function updateBasic(snap) {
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

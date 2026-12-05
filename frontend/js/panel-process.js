/* 进程监测面板 */

import { $, el, t, refs, card, colorByPct } from './core.js';

export function buildProcess() {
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

export function updateProcess(snap) {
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

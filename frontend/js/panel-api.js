/* API 文档：从 /api/endpoints 拉取真实接口清单展示 */

import { $, el, t, refs, card } from './core.js';

export function buildApiDocs() {
    const sec = $("#sec-api");
    sec.innerHTML = "";
    refs._apiLoaded = false;
    const c = card("apiDocs");
    const hint = el("div", "text-[12px] text-[var(--color-faint)] mb-3",
        t("apiDocsHint", "以下接口由后端路由实时生成；完整交互式文档见 /docs"));
    c.appendChild(hint);
    const wrap = el("div", "overflow-x-auto");
    const table = el("table", "w-full text-[13px] border-collapse");
    table.innerHTML = `<thead>
        <tr class="text-[var(--color-faint)] text-left" style="border-bottom:1px solid var(--color-border)">
            <th class="py-2 pr-3 font-medium">${t("apiMethod", "方法")}</th>
            <th class="py-2 pr-3 font-medium">${t("apiPath", "路径")}</th>
            <th class="py-2 pr-3 font-medium">${t("apiDesc", "说明")}</th>
        </tr>
    </thead>`;
    refs.apiBody = el("tbody");
    table.appendChild(refs.apiBody);
    wrap.appendChild(table);
    c.appendChild(wrap);
    sec.appendChild(c);
}

export function updateApiDocs() {
    if (refs._apiLoaded) return;
    refs._apiLoaded = true;
    refs.apiBody.innerHTML = `<tr><td colspan="3" class="py-4 text-center text-[var(--color-faint)]">${t("loading", "加载中…")}</td></tr>`;

    fetch("/api/endpoints").then((r) => r.json()).then((d) => {
        if (!refs.apiBody) return;
        const list = d.endpoints || [];
        refs.apiBody.innerHTML = "";
        list.forEach((ep) => {
            const tr = el("tr");
            tr.style.borderBottom = "1px solid var(--color-border)";
            const method = el("td", "py-2 pr-3 font-mono text-[12px] font-medium", ep.method);
            method.style.color = ep.method === "GET" ? "var(--color-green)" : "var(--color-orange)";
            const path = el("td", "py-2 pr-3 font-mono text-[12px]", ep.path);
            path.style.color = "var(--color-accent)";
            const desc = el("td", "py-2 pr-3 text-[var(--color-subtle)]", ep.summary || "—");
            tr.appendChild(method); tr.appendChild(path); tr.appendChild(desc);
            refs.apiBody.appendChild(tr);
        });
    }).catch(() => {
        if (!refs.apiBody) return;
        refs.apiBody.innerHTML = `<tr><td colspan="3" class="py-4 text-center text-[var(--color-red)]">${t("loadFailed", "加载失败")}</td></tr>`;
    });
}

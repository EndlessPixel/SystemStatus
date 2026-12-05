/* 关于面板：GitHub 基本信息 + 现场 git 版本 */

import { $, el, t, refs, card } from './core.js';

export function buildAbout() {
    const sec = $("#sec-about");
    sec.innerHTML = "";
    refs._aboutLoaded = false; // DOM 重建后需重新拉取填充
    const grid = el("div", "grid grid-cols-1 xl:grid-cols-2 gap-5");

    // GitHub 信息
    const gh = card("aboutGitHub");
    refs.aboutLinks = el("div", "flex flex-col gap-2 mt-1");
    gh.appendChild(refs.aboutLinks);
    grid.appendChild(gh);

    // 版本信息
    const ver = card("aboutVersion");
    refs.aboutVersion = el("div", "grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 mt-1 text-[13px]");
    ver.appendChild(refs.aboutVersion);
    grid.appendChild(ver);

    sec.appendChild(grid);
}

function linkRow(label, url) {
    const row = el("div", "flex items-center justify-between py-2 px-2 rounded-lg");
    row.style.background = "var(--color-hover)";
    const left = el("span", "text-[13px] text-[var(--color-subtle)]", label);
    const a = el("a", "text-[13px] font-medium truncate", url.replace(/^https?:\/\//, ""));
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.style.color = "var(--color-accent)";
    a.style.maxWidth = "70%";
    row.appendChild(left); row.appendChild(a);
    return row;
}

function versionRow(label, value, mono = false) {
    const row = el("div", "flex items-baseline justify-between py-1.5");
    row.appendChild(el("span", "text-[13px] text-[var(--color-subtle)]", label));
    const v = el("span", (mono ? "font-mono " : "") + "text-[13px] font-medium", value == null ? "—" : String(value));
    row.appendChild(v);
    return row;
}

export function updateAbout() {
    // 数据按需拉取一次，不进实时快照
    if (refs._aboutLoaded) return;
    refs._aboutLoaded = true;
    refs.aboutLinks.innerHTML = `<div class="text-[13px] text-[var(--color-faint)]">${t("loading", "加载中…")}</div>`;
    refs.aboutVersion.innerHTML = "";

    fetch("/api/about").then((r) => r.json()).then((d) => {
        if (!refs.aboutLinks) return;
        refs.aboutLinks.innerHTML = "";
        refs.aboutLinks.appendChild(linkRow(t("aboutRepo", "GitHub 仓库"), d.repository));
        refs.aboutLinks.appendChild(linkRow(t("aboutIssues", "问题反馈"), d.issues));
        refs.aboutLinks.appendChild(linkRow(t("aboutDocker", "Docker Hub"), d.dockerhub));
        refs.aboutLinks.appendChild(versionRow(t("aboutLicense", "许可证"), d.license));

        const g = d.git || {};
        refs.aboutVersion.innerHTML = "";
        refs.aboutVersion.appendChild(versionRow(t("aboutVersionNum", "面板版本"), g.short, true));
        refs.aboutVersion.appendChild(versionRow(t("aboutCommit", "完整 Commit"), g.commit, true));
        refs.aboutVersion.appendChild(versionRow(t("aboutBranch", "分支"), g.branch, true));
        refs.aboutVersion.appendChild(versionRow(t("aboutCommitTime", "提交时间"), g.commit_time));
        refs.aboutVersion.appendChild(versionRow(t("aboutDirty", "工作区有改动"),
            g.dirty ? t("yes", "是") : t("no", "否")));
    }).catch(() => {
        if (!refs.aboutLinks) return;
        refs.aboutLinks.innerHTML = `<div class="text-[13px] text-[var(--color-red)]">${t("loadFailed", "加载失败")}</div>`;
    });
}

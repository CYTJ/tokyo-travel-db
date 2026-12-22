const PAGE_SIZE = 48;
const SAVED_KEY = "tokyo_travel_db_saved_v1";

const state = {
  data: null,
  byId: new Map(),
  view: "explore",
  mode: "cards",
  q: "",
  scope: "",
  l1: "",
  l2: "",
  l3: "",
  region: "",
  area: "",
  verify: "",
  grade: "",
  tags: new Set(),
  onlySaved: false,
  sort: "grade-desc",
  page: 1,
  saved: new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || "[]")),
  filtered: [],
  activePlaceId: null,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let toastTimer = null;
function showToast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2200);
}

function persistSaved() {
  localStorage.setItem(SAVED_KEY, JSON.stringify([...state.saved]));
  $("#saved-count").textContent = String(state.saved.size);
  $("#btn-export-saved").hidden = !(state.onlySaved && state.saved.size > 0);
}

function toggleSaved(id) {
  if (state.saved.has(id)) {
    state.saved.delete(id);
    showToast("已从行程清单移除");
  } else {
    state.saved.add(id);
    showToast("已加入行程清单");
  }
  persistSaved();
  if (state.onlySaved) {
    applyFilters();
  } else {
    renderResults();
  }
  if (state.activePlaceId === id) {
    updateDrawerSaveButton();
  }
}

async function init() {
  const res = await fetch("./data.json");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  state.data = await res.json();

  for (const p of state.data.places) {
    p._search = `${p.cn} ${p.ja} ${p.al} ${p.l1} ${p.l2} ${p.l3} ${p.rg} ${p.ct} ${p.ar} ${p.hl} ${p.ad} ${p.tr} ${p.tg.join(" ")}`.toLowerCase();
    state.byId.set(p.id, p);
  }

  const m = state.data.meta;
  $("#header-meta").textContent = `${m.total.toLocaleString()} 处地点（东京都 ${m.tokyo_count.toLocaleString()} · 周边一日游 ${m.daytrip_count}）· ${m.themes} 主题 · ${m.l3_covered}/${m.l3_total} 类型覆盖`;
  $("#footer-updated").textContent = `最后构建：${m.built_at}`;
  if (!m.has_xlsx) {
    $("#btn-download-xlsx").hidden = true;
  }

  persistSaved();
  populateFilterOptions();
  renderTagsCloud();
  renderThemesIndex();
  renderAreasIndex();
  bindEvents();
  applyFilters();
  handleHashNavigation();
}

function populateFilterOptions() {
  const { categories, areas } = state.data;
  const l1Order = [];
  const l1Counts = new Map();
  for (const c of categories) {
    if (!l1Counts.has(c.l1)) l1Order.push(c.l1);
    l1Counts.set(c.l1, (l1Counts.get(c.l1) || 0) + c.n);
  }

  const l1Sel = $("#filter-l1");
  l1Sel.innerHTML = `<option value="">全部主题 (${l1Order.length})</option>` +
    l1Order.map((l1) => `<option value="${esc(l1)}">${esc(l1)} (${l1Counts.get(l1)})</option>`).join("");

  updateRegionAndAreaSelects();
}

function updateCategoryCascades() {
  const { categories } = state.data;
  const l2Sel = $("#filter-l2");
  const l3Sel = $("#filter-l3");

  if (!state.l1) {
    l2Sel.disabled = true;
    l2Sel.innerHTML = `<option value="">请先选主题</option>`;
    l3Sel.disabled = true;
    l3Sel.innerHTML = `<option value="">全部类型</option>`;
    return;
  }

  const l2Counts = new Map();
  for (const c of categories) {
    if (c.l1 === state.l1 && c.n > 0) {
      l2Counts.set(c.l2, (l2Counts.get(c.l2) || 0) + c.n);
    }
  }
  l2Sel.disabled = false;
  l2Sel.innerHTML = `<option value="">全部二级分类</option>` +
    [...l2Counts.entries()].map(([l2, n]) => `<option value="${esc(l2)}">${esc(l2)} (${n})</option>`).join("");
  l2Sel.value = state.l2;

  const l3Items = categories.filter((c) => c.l1 === state.l1 && (!state.l2 || c.l2 === state.l2) && c.n > 0);
  l3Sel.disabled = false;
  l3Sel.innerHTML = `<option value="">全部三级类型</option>` +
    l3Items.map((c) => `<option value="${esc(c.l3)}">${esc(c.l3)} (${c.n})</option>`).join("");
  l3Sel.value = state.l3;
}

function updateRegionAndAreaSelects() {
  const { areas } = state.data;
  const scopedAreas = areas.filter((a) => (!state.scope || a.sc === state.scope) && a.n > 0);

  const regionCounts = new Map();
  for (const a of scopedAreas) {
    regionCounts.set(a.rg, (regionCounts.get(a.rg) || 0) + a.n);
  }
  const regSel = $("#filter-region");
  regSel.innerHTML = `<option value="">全部分区与县</option>` +
    [...regionCounts.entries()].map(([rg, n]) => `<option value="${esc(rg)}">${esc(rg)} (${n})</option>`).join("");
  if (!regionCounts.has(state.region)) state.region = "";
  regSel.value = state.region;

  const filteredAreas = scopedAreas.filter((a) => !state.region || a.rg === state.region);
  const areaSel = $("#filter-area");
  areaSel.innerHTML = `<option value="">全部片区 (${filteredAreas.length})</option>` +
    filteredAreas.map((a) => `<option value="${esc(a.aid)}">${esc(a.ar)} · ${esc(a.ct)} (${a.n})</option>`).join("");
  if (!filteredAreas.some((a) => a.aid === state.area)) state.area = "";
  areaSel.value = state.area;
}

function renderTagsCloud() {
  const cloud = $("#tags-cloud");
  cloud.innerHTML = state.data.top_tags
    .map((t) => `<button type="button" class="tag-chip-btn" data-tag="${esc(t)}">${esc(t)}</button>`)
    .join("");
}

function syncTagButtons() {
  $$(".tag-chip-btn").forEach((btn) => {
    btn.classList.toggle("is-active", state.tags.has(btn.dataset.tag));
  });
  const badge = $("#active-tags-badge");
  badge.textContent = String(state.tags.size);
  badge.hidden = state.tags.size === 0;
}

function applyFilters() {
  const terms = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const wantTags = [...state.tags];
  const wantGrade = state.grade ? Number(state.grade) : 0;

  const out = state.data.places.filter((p) => {
    if (state.onlySaved && !state.saved.has(p.id)) return false;
    if (state.scope && p.sc !== state.scope) return false;
    if (state.l1 && p.l1 !== state.l1) return false;
    if (state.l2 && p.l2 !== state.l2) return false;
    if (state.l3 && p.l3 !== state.l3) return false;
    if (state.region && p.rg !== state.region) return false;
    if (state.area && p.aid !== state.area) return false;
    if (state.verify && p.vf !== state.verify) return false;
    if (wantGrade && p.g !== wantGrade) return false;
    for (const t of wantTags) {
      if (!p.tg.includes(t)) return false;
    }
    for (const term of terms) {
      if (!p._search.includes(term)) return false;
    }
    return true;
  });

  if (state.sort === "grade-desc") {
    out.sort((a, b) => b.g - a.g || a.id.localeCompare(b.id));
  } else if (state.sort === "cat-asc") {
    out.sort((a, b) => a.cid.localeCompare(b.cid) || b.g - a.g);
  } else if (state.sort === "area-asc") {
    out.sort((a, b) => a.aid.localeCompare(b.aid) || b.g - a.g);
  } else if (state.sort === "name-asc") {
    out.sort((a, b) => a.cn.localeCompare(b.cn, "zh-Hans-CN"));
  }

  state.filtered = out;
  state.page = 1;
  renderActiveChips();
  renderResults();
}

function renderActiveChips() {
  const chips = [];
  if (state.onlySaved) chips.push({ key: "onlySaved", label: "仅看行程清单" });
  if (state.q.trim()) chips.push({ key: "q", label: `搜索：${state.q.trim()}` });
  if (state.scope) chips.push({ key: "scope", label: `范围：${state.scope}` });
  if (state.l1) chips.push({ key: "l1", label: `主题：${state.l1}` });
  if (state.l2) chips.push({ key: "l2", label: `二级：${state.l2}` });
  if (state.l3) chips.push({ key: "l3", label: `类型：${state.l3}` });
  if (state.region) chips.push({ key: "region", label: `分区：${state.region}` });
  if (state.area) {
    const aObj = state.data.areas.find((a) => a.aid === state.area);
    chips.push({ key: "area", label: `片区：${aObj ? aObj.ar : state.area}` });
  }
  if (state.verify) chips.push({ key: "verify", label: `核实：${state.verify}` });
  if (state.grade) chips.push({ key: "grade", label: `推荐：${state.grade} 级` });
  for (const t of state.tags) {
    chips.push({ key: `tag:${t}`, label: `#${t}` });
  }

  const bar = $("#active-bar");
  bar.hidden = chips.length === 0;
  $("#active-chips").innerHTML = chips
    .map((c) => `<span class="active-chip">${esc(c.label)}<button type="button" data-remove="${esc(c.key)}" aria-label="移除筛选">×</button></span>`)
    .join("");
}

function renderResults() {
  const total = state.filtered.length;
  const visible = state.filtered.slice(0, state.page * PAGE_SIZE);

  $("#results-summary").innerHTML = state.onlySaved
    ? `行程清单：共 <strong>${total}</strong> 处已收藏地点`
    : `共找到 <strong>${total.toLocaleString()}</strong> 处地点`;

  $("#btn-export-saved").hidden = !(state.onlySaved && state.saved.size > 0);

  const empty = $("#empty-state");
  const cardsEl = $("#results-cards");
  const tableWrap = $("#results-table-wrap");
  const pagBar = $("#pagination-bar");

  if (total === 0) {
    empty.hidden = false;
    cardsEl.hidden = true;
    tableWrap.hidden = true;
    pagBar.hidden = true;
    return;
  }

  empty.hidden = true;
  if (state.mode === "cards") {
    cardsEl.hidden = false;
    tableWrap.hidden = true;
    cardsEl.innerHTML = visible.map(renderCard).join("");
  } else {
    cardsEl.hidden = true;
    tableWrap.hidden = false;
    $("#results-table-body").innerHTML = visible.map(renderTableRow).join("");
  }

  if (visible.length < total) {
    pagBar.hidden = false;
    $("#pagination-note").textContent = `已显示 ${visible.length} / ${total}`;
  } else {
    pagBar.hidden = true;
  }
}

function renderCard(p) {
  const saved = state.saved.has(p.id);
  const tagsHtml = p.tg.slice(0, 3).map((t) => `<span class="mini-tag">${esc(t)}</span>`).join("");
  return `
    <article class="place-card" data-id="${esc(p.id)}">
      <div class="card-top">
        <div class="card-badges">
          <span class="grade-badge g-${p.g}">${p.g}</span>
          <span class="type-label" title="${esc(p.l1)} · ${esc(p.l3)}">${esc(p.l3)}</span>
          <span class="area-label">${esc(p.ar)}</span>
        </div>
        <button type="button" class="save-star ${saved ? "is-saved" : ""}" data-save="${esc(p.id)}" title="${saved ? "取消收藏" : "加入行程清单"}" aria-label="收藏">${saved ? "★" : "☆"}</button>
      </div>
      <div>
        <h3 class="card-title">${esc(p.cn)}</h3>
        <p class="card-ja">${esc(p.ja)}</p>
      </div>
      <p class="card-highlight">${esc(p.hl || "暂无简介")}</p>
      <div class="card-footer">
        <div class="card-tags">${tagsHtml || `<span class="mini-tag">${esc(p.vf)}</span>`}</div>
        <div class="card-links">
          <a class="card-link" href="${esc(p.mp)}" target="_blank" rel="noopener" data-stop>地图 ↗</a>
        </div>
      </div>
    </article>`;
}

function renderTableRow(p) {
  const saved = state.saved.has(p.id);
  return `
    <tr data-id="${esc(p.id)}">
      <td><span class="grade-badge g-${p.g}">${p.g}</span></td>
      <td>
        <div class="td-name-cn">${esc(p.cn)}</div>
        <div class="td-name-ja">${esc(p.ja)}</div>
      </td>
      <td>
        <div>${esc(p.l3)}</div>
        <div class="td-sub">${esc(p.l1)}</div>
      </td>
      <td>
        <div>${esc(p.ar)}</div>
        <div class="td-sub">${esc(p.rg)}</div>
      </td>
      <td>${esc(p.hl || "—")}</td>
      <td><span class="mini-tag">${esc(p.vf)}</span></td>
      <td>
        <button type="button" class="save-star ${saved ? "is-saved" : ""}" data-save="${esc(p.id)}" title="收藏">${saved ? "★" : "☆"}</button>
        <a class="card-link" href="${esc(p.mp)}" target="_blank" rel="noopener" data-stop>地图</a>
      </td>
    </tr>`;
}

function renderThemesIndex() {
  const byL1 = new Map();
  for (const c of state.data.categories) {
    if (!byL1.has(c.l1)) byL1.set(c.l1, { total: 0, l2Map: new Map() });
    const g = byL1.get(c.l1);
    g.total += c.n;
    if (!g.l2Map.has(c.l2)) g.l2Map.set(c.l2, []);
    g.l2Map.get(c.l2).push(c);
  }

  const html = [];
  for (const [l1, info] of byL1.entries()) {
    const l2Html = [];
    for (const [l2, items] of info.l2Map.entries()) {
      const l2Total = items.reduce((acc, x) => acc + x.n, 0);
      const chips = items.map((c) => `
        <button type="button" class="index-chip ${c.n === 0 ? "is-zero" : ""}" ${c.n === 0 ? "disabled" : ""} data-jump-l1="${esc(l1)}" data-jump-l2="${esc(l2)}" data-jump-l3="${esc(c.l3)}">
          <span>${esc(c.l3)}</span>
          <span class="index-chip-num">${c.n}</span>
        </button>`).join("");
      l2Html.push(`
        <div class="l2-block">
          <button type="button" class="l2-heading" data-jump-l1="${esc(l1)}" data-jump-l2="${esc(l2)}">${esc(l2)} <span class="index-chip-num">(${l2Total})</span></button>
          <div class="chip-grid">${chips}</div>
        </div>`);
    }
    html.push(`
      <section class="index-group">
        <div class="index-group-header">
          <div class="index-group-title">${esc(l1)} <span class="count-pill">${info.total}</span></div>
          <button type="button" class="link-btn" data-jump-l1="${esc(l1)}">查看全部 →</button>
        </div>
        <div class="index-group-body">${l2Html.join("")}</div>
      </section>`);
  }
  $("#themes-grid").innerHTML = html.join("");
}

function renderAreasIndex() {
  const q = ($("#area-search-input")?.value || "").trim().toLowerCase();
  const hideEmpty = $("#area-hide-empty")?.checked ?? true;

  const byRegion = new Map();
  for (const a of state.data.areas) {
    if (hideEmpty && a.n === 0) continue;
    if (q && !`${a.sc} ${a.rg} ${a.ct} ${a.ar}`.toLowerCase().includes(q)) continue;
    const key = `${a.sc} · ${a.rg}`;
    if (!byRegion.has(key)) byRegion.set(key, { sc: a.sc, rg: a.rg, total: 0, items: [] });
    const g = byRegion.get(key);
    g.total += a.n;
    g.items.push(a);
  }

  const html = [];
  for (const [label, info] of byRegion.entries()) {
    const chips = info.items.map((a) => `
      <button type="button" class="index-chip ${a.n === 0 ? "is-zero" : ""}" ${a.n === 0 ? "disabled" : ""} data-jump-area="${esc(a.aid)}" data-jump-scope="${esc(a.sc)}" data-jump-region="${esc(a.rg)}">
        <span>${esc(a.ar)}</span>
        <span class="index-chip-num">${a.n}</span>
      </button>`).join("");
    html.push(`
      <section class="index-group">
        <div class="index-group-header">
          <div class="index-group-title">${esc(label)} <span class="count-pill">${info.total}</span></div>
          <button type="button" class="link-btn" data-jump-scope="${esc(info.sc)}" data-jump-region="${esc(info.rg)}">查看该区全部 →</button>
        </div>
        <div class="index-group-body"><div class="chip-grid">${chips}</div></div>
      </section>`);
  }
  $("#areas-container").innerHTML = html.length ? html.join("") : `<div class="empty-state"><p class="empty-title">没有匹配的片区</p></div>`;
}

function openDrawer(id) {
  const p = state.byId.get(id);
  if (!p) return;
  state.activePlaceId = id;

  const gBadge = $("#drawer-grade");
  gBadge.textContent = `${p.g} 级`;
  gBadge.className = `grade-badge g-${p.g}`;
  $("#drawer-id").textContent = p.id;

  const vBadge = $("#drawer-verify");
  vBadge.textContent = p.vf;
  vBadge.className = `verify-badge ${p.vf === "单一线索" ? "is-single" : ""}`;

  updateDrawerSaveButton();

  const parent = p.rid ? state.byId.get(p.rid) : null;
  const childIds = state.data.children[p.id] || [];
  const children = childIds.map((cid) => state.byId.get(cid)).filter(Boolean);

  const tagsHtml = p.tg.length
    ? p.tg.map((t) => `<button type="button" class="tag-chip-btn" data-drawer-tag="${esc(t)}">#${esc(t)}</button>`).join("")
    : `<span class="td-sub">暂无标签</span>`;

  let relatedHtml = "";
  if (parent || children.length) {
    const items = [];
    if (parent) {
      items.push(`
        <button type="button" class="related-item" data-open-id="${esc(parent.id)}">
          <span><strong>所属场地：</strong>${esc(parent.cn)}</span>
          <span class="td-sub">${esc(parent.l3)} →</span>
        </button>`);
    }
    for (const ch of children) {
      items.push(`
        <button type="button" class="related-item" data-open-id="${esc(ch.id)}">
          <span><strong>包含地点：</strong>${esc(ch.cn)}</span>
          <span class="td-sub">${esc(ch.l3)} →</span>
        </button>`);
    }
    relatedHtml = `
      <div class="related-section">
        <h3>关联地点 (${items.length})</h3>
        <div class="related-list">${items.join("")}</div>
      </div>`;
  }

  $("#drawer-body").innerHTML = `
    <div>
      <h2 class="drawer-title" id="drawer-title">${esc(p.cn)}</h2>
      <p class="drawer-ja">${esc(p.ja)}</p>
      <div class="drawer-crumbs">
        <span class="type-label">${esc(p.l1)} · ${esc(p.l2)} · ${esc(p.l3)}</span>
        <span class="area-label">${esc(p.sc)} · ${esc(p.rg)} · ${esc(p.ar)}</span>
      </div>
    </div>

    <div class="drawer-highlight">${esc(p.hl || "暂无推荐理由")}</div>

    <div class="drawer-actions">
      <a class="btn btn-primary" href="${esc(p.mp)}" target="_blank" rel="noopener">在 Google 地图打开 ↗</a>
      ${p.su ? `<a class="btn btn-outline" href="${esc(p.su)}" target="_blank" rel="noopener">查看出处 ↗</a>` : ""}
      ${p.eu ? `<a class="btn btn-outline" href="${esc(p.eu)}" target="_blank" rel="noopener">补充页面 ↗</a>` : ""}
    </div>

    <dl class="info-list">
      <dt>地址定位</dt>
      <dd>${esc(p.ad || "待核实")} ${p.ad ? `<button type="button" class="link-btn" data-copy-text="${esc(p.ad)}">复制</button>` : ""}</dd>
      <dt>交通参考</dt>
      <dd>${esc(p.tr || "待核实")}</dd>
      <dt>营业时间</dt>
      <dd>${esc(p.hr || "待核实")}</dd>
      <dt>费用参考</dt>
      <dd>${esc(p.fe || "待核实")}</dd>
      <dt>预约方式</dt>
      <dd>${esc(p.rs || "待核实")}</dd>
      <dt>说明限制</dt>
      <dd>${esc(p.nt || "—")}</dd>
      <dt>开放状态</dt>
      <dd>${esc(p.st || "待核实")} · 核验于 ${esc(p.vd || "—")}（${esc(p.sn || "—")}）</dd>
      ${p.al ? `<dt>检索别名</dt><dd>${esc(p.al)}</dd>` : ""}
      <dt>标签</dt>
      <dd><div class="tags-cloud">${tagsHtml}</div></dd>
    </dl>
    ${relatedHtml}
  `;

  $("#drawer-backdrop").hidden = false;
  $("#detail-drawer").hidden = false;
  document.body.style.overflow = "hidden";
  history.replaceState(null, "", `#place=${encodeURIComponent(id)}`);
}

function updateDrawerSaveButton() {
  const btn = $("#drawer-save-btn");
  const saved = state.saved.has(state.activePlaceId);
  btn.textContent = saved ? "★" : "☆";
  btn.classList.toggle("is-saved", saved);
}

function closeDrawer() {
  state.activePlaceId = null;
  $("#drawer-backdrop").hidden = true;
  $("#detail-drawer").hidden = true;
  document.body.style.overflow = "";
  if (location.hash.startsWith("#place=")) {
    history.replaceState(null, "", location.pathname + location.search);
  }
}

function switchView(view) {
  state.view = view;
  $$(".nav-tab").forEach((b) => b.classList.toggle("is-active", b.dataset.view === view));
  $("#view-explore").hidden = view !== "explore";
  $("#view-themes").hidden = view !== "themes";
  $("#view-areas").hidden = view !== "areas";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetAllFilters() {
  state.q = "";
  state.scope = "";
  state.l1 = "";
  state.l2 = "";
  state.l3 = "";
  state.region = "";
  state.area = "";
  state.verify = "";
  state.grade = "";
  state.onlySaved = false;
  state.tags.clear();

  $("#search-input").value = "";
  $("#search-clear").hidden = true;
  $("#filter-l1").value = "";
  $("#filter-verify").value = "";
  $("#btn-saved-toggle").classList.remove("is-active");
  $$(".seg-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.scope === ""));
  $$(".pill[data-grade]").forEach((b) => b.classList.toggle("is-active", b.dataset.grade === ""));
  updateCategoryCascades();
  updateRegionAndAreaSelects();
  syncTagButtons();
  applyFilters();
}

function exportSavedMarkdown() {
  const savedPlaces = [...state.saved].map((id) => state.byId.get(id)).filter(Boolean);
  savedPlaces.sort((a, b) => a.aid.localeCompare(b.aid) || b.g - a.g);
  const lines = ["# 东京及周边行程收藏清单", ""];
  let curArea = "";
  for (const p of savedPlaces) {
    const areaLabel = `${p.rg} · ${p.ar}`;
    if (areaLabel !== curArea) {
      curArea = areaLabel;
      lines.push(`## ${areaLabel}`);
    }
    lines.push(`- [ ] **${p.cn}**（${p.ja}）· ${p.l3} · ★${p.g} — ${p.hl} [地图](${p.mp})`);
  }
  const text = lines.join("\n");
  navigator.clipboard.writeText(text).then(
    () => showToast(`已复制 ${savedPlaces.length} 处地点到剪贴板（Markdown）`),
    () => showToast("复制失败，请检查浏览器剪贴板权限")
  );
}

function handleHashNavigation() {
  if (location.hash.startsWith("#place=")) {
    const id = decodeURIComponent(location.hash.slice(7));
    if (state.byId.has(id)) openDrawer(id);
  }
}

function bindEvents() {
  $$(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  let searchDebounce = null;
  const searchInput = $("#search-input");
  searchInput.addEventListener("input", () => {
    $("#search-clear").hidden = !searchInput.value;
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.q = searchInput.value;
      applyFilters();
    }, 120);
  });

  $("#search-clear").addEventListener("click", () => {
    searchInput.value = "";
    $("#search-clear").hidden = true;
    state.q = "";
    applyFilters();
    searchInput.focus();
  });

  $$(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.scope = btn.dataset.scope;
      $$(".seg-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      updateRegionAndAreaSelects();
      applyFilters();
    });
  });

  $("#filter-l1").addEventListener("change", (e) => {
    state.l1 = e.target.value;
    state.l2 = "";
    state.l3 = "";
    updateCategoryCascades();
    applyFilters();
  });

  $("#filter-l2").addEventListener("change", (e) => {
    state.l2 = e.target.value;
    state.l3 = "";
    updateCategoryCascades();
    applyFilters();
  });

  $("#filter-l3").addEventListener("change", (e) => {
    state.l3 = e.target.value;
    applyFilters();
  });

  $("#filter-region").addEventListener("change", (e) => {
    state.region = e.target.value;
    state.area = "";
    updateRegionAndAreaSelects();
    applyFilters();
  });

  $("#filter-area").addEventListener("change", (e) => {
    state.area = e.target.value;
    applyFilters();
  });

  $("#filter-verify").addEventListener("change", (e) => {
    state.verify = e.target.value;
    applyFilters();
  });

  $$(".pill[data-grade]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.grade = btn.dataset.grade;
      $$(".pill[data-grade]").forEach((b) => b.classList.toggle("is-active", b === btn));
      applyFilters();
    });
  });

  $("#sort-select").addEventListener("change", (e) => {
    state.sort = e.target.value;
    applyFilters();
  });

  $("#btn-tags-toggle").addEventListener("click", () => {
    const drawer = $("#tags-drawer");
    const open = drawer.hidden;
    drawer.hidden = !open;
    $("#btn-tags-toggle").setAttribute("aria-expanded", String(open));
    $("#btn-tags-toggle").classList.toggle("is-active", open);
  });

  $("#tags-cloud").addEventListener("click", (e) => {
    const btn = e.target.closest(".tag-chip-btn");
    if (!btn) return;
    const t = btn.dataset.tag;
    if (state.tags.has(t)) state.tags.delete(t);
    else state.tags.add(t);
    syncTagButtons();
    applyFilters();
  });

  $("#btn-clear-tags").addEventListener("click", () => {
    state.tags.clear();
    syncTagButtons();
    applyFilters();
  });

  $("#active-chips").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-remove]");
    if (!btn) return;
    const k = btn.dataset.remove;
    if (k === "onlySaved") {
      state.onlySaved = false;
      $("#btn-saved-toggle").classList.remove("is-active");
    } else if (k === "q") {
      state.q = "";
      $("#search-input").value = "";
      $("#search-clear").hidden = true;
    } else if (k === "scope") {
      state.scope = "";
      $$(".seg-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.scope === ""));
      updateRegionAndAreaSelects();
    } else if (k === "l1") {
      state.l1 = ""; state.l2 = ""; state.l3 = "";
      $("#filter-l1").value = "";
      updateCategoryCascades();
    } else if (k === "l2") {
      state.l2 = ""; state.l3 = "";
      updateCategoryCascades();
    } else if (k === "l3") {
      state.l3 = "";
      $("#filter-l3").value = "";
    } else if (k === "region") {
      state.region = ""; state.area = "";
      updateRegionAndAreaSelects();
    } else if (k === "area") {
      state.area = "";
      $("#filter-area").value = "";
    } else if (k === "verify") {
      state.verify = "";
      $("#filter-verify").value = "";
    } else if (k === "grade") {
      state.grade = "";
      $$(".pill[data-grade]").forEach((b) => b.classList.toggle("is-active", b.dataset.grade === ""));
    } else if (k.startsWith("tag:")) {
      state.tags.delete(k.slice(4));
      syncTagButtons();
    }
    applyFilters();
  });

  $("#btn-reset-all").addEventListener("click", resetAllFilters);
  $("#btn-empty-reset").addEventListener("click", resetAllFilters);

  $("#btn-saved-toggle").addEventListener("click", () => {
    if (state.view !== "explore") switchView("explore");
    state.onlySaved = !state.onlySaved;
    $("#btn-saved-toggle").classList.toggle("is-active", state.onlySaved);
    applyFilters();
  });

  $("#btn-export-saved").addEventListener("click", exportSavedMarkdown);

  $$(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode;
      $$(".mode-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderResults();
    });
  });

  $("#btn-load-more").addEventListener("click", () => {
    state.page += 1;
    renderResults();
  });

  const handleResultClick = (e) => {
    if (e.target.closest("[data-stop]")) return;
    const saveBtn = e.target.closest("[data-save]");
    if (saveBtn) {
      e.stopPropagation();
      toggleSaved(saveBtn.dataset.save);
      return;
    }
    const card = e.target.closest("[data-id]");
    if (card) openDrawer(card.dataset.id);
  };
  $("#results-cards").addEventListener("click", handleResultClick);
  $("#results-table-body").addEventListener("click", handleResultClick);

  // Themes index click jump
  $("#themes-grid").addEventListener("click", (e) => {
    const target = e.target.closest("[data-jump-l1]");
    if (!target || target.disabled) return;
    resetAllFilters();
    state.l1 = target.dataset.jumpL1 || "";
    state.l2 = target.dataset.jumpL2 || "";
    state.l3 = target.dataset.jumpL3 || "";
    $("#filter-l1").value = state.l1;
    updateCategoryCascades();
    applyFilters();
    switchView("explore");
  });

  // Areas index search & jump
  $("#area-search-input").addEventListener("input", renderAreasIndex);
  $("#area-hide-empty").addEventListener("change", renderAreasIndex);
  $("#areas-container").addEventListener("click", (e) => {
    const target = e.target.closest("[data-jump-region], [data-jump-area]");
    if (!target || target.disabled) return;
    resetAllFilters();
    state.scope = target.dataset.jumpScope || "";
    state.region = target.dataset.jumpRegion || "";
    state.area = target.dataset.jumpArea || "";
    $$(".seg-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.scope === state.scope));
    updateRegionAndAreaSelects();
    applyFilters();
    switchView("explore");
  });

  // Drawer interactions
  $("#drawer-close").addEventListener("click", closeDrawer);
  $("#drawer-backdrop").addEventListener("click", closeDrawer);
  $("#drawer-save-btn").addEventListener("click", () => {
    if (state.activePlaceId) toggleSaved(state.activePlaceId);
  });
  $("#drawer-copy-link").addEventListener("click", () => {
    navigator.clipboard.writeText(location.href).then(
      () => showToast("已复制直达链接"),
      () => showToast("复制失败")
    );
  });

  $("#drawer-body").addEventListener("click", (e) => {
    const openBtn = e.target.closest("[data-open-id]");
    if (openBtn) {
      openDrawer(openBtn.dataset.openId);
      return;
    }
    const tagBtn = e.target.closest("[data-drawer-tag]");
    if (tagBtn) {
      const t = tagBtn.dataset.drawerTag;
      closeDrawer();
      switchView("explore");
      state.tags.add(t);
      syncTagButtons();
      applyFilters();
      return;
    }
    const copyBtn = e.target.closest("[data-copy-text]");
    if (copyBtn) {
      navigator.clipboard.writeText(copyBtn.dataset.copyText).then(
        () => showToast("地址已复制"),
        () => showToast("复制失败")
      );
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.activePlaceId) {
      closeDrawer();
    } else if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
      e.preventDefault();
      if (state.view !== "explore") switchView("explore");
      $("#search-input").focus();
    }
  });

  window.addEventListener("hashchange", handleHashNavigation);
}

init().catch((err) => {
  console.error(err);
  $("#header-meta").textContent = "资料库加载失败，请刷新重试。";
});

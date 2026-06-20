import { getSettings, saveSettings, testConnection, chat, DEFAULT_ENDPOINT } from "./deepseek.js";
import { storage, ensureHostPermission } from "./platform.js";
import { extractText } from "./pdf.js";
import {
  analyzeHistoryMessages,
  generateTopicsMessages,
  trendReportMessages,
} from "./prompts.js";
import { PLATFORMS, openSearch, openAll } from "./search.js";
import {
  STATUSES,
  statusLabel,
  getNickname,
  setNickname,
  getLibrary,
  addTopic,
  updateStatus,
  removeTopic,
  buildExport,
  importLibrary,
} from "./library.js";

const $ = (id) => document.getElementById(id);

// ---------- 通用工具 ----------
function setHint(el, text, kind = "") {
  el.className = "hint " + kind;
  el.innerHTML = kind === "loading" ? `<span class="spinner"></span>${text}` : text;
}
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 1800);
}
function safeJson(text) {
  // DeepSeek 在 json 模式下应返回纯 JSON；兜底剥离 ```json 包裹。
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1].trim();
  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");
  if (first === -1 || last === -1) {
    throw new Error("AI 没有返回有效内容（可能是接口报错或额度问题），请重试或检查设置。");
  }
  if (first > 0 || last < s.length - 1) s = s.slice(first, last + 1);
  return JSON.parse(s);
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("已复制 ✓");
  } catch {
    toast("复制失败，请手动选择");
  }
}

// ---------- 标签切换 ----------
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    $("tab-" + tab.dataset.tab).classList.add("active");
    if (tab.dataset.tab === "library") renderLibrary();
  });
});

// ---------- 设置 ----------
async function loadSettings() {
  const { key, model, endpoint } = await getSettings();
  if (key) $("ds-key").value = key;
  $("ds-model").value = model;
  // 默认端点时输入框留空（由 placeholder 提示），仅自定义端点才回填并展开高级区
  if (endpoint !== DEFAULT_ENDPOINT) {
    $("ds-endpoint").value = endpoint;
    $("adv-endpoint").open = true;
  }
  if (!key) $("settings").open = true; // 首次使用自动展开
}

async function persistSettings() {
  await saveSettings({
    key: $("ds-key").value,
    model: $("ds-model").value,
    endpoint: $("ds-endpoint").value,
  });
}

$("ds-save").addEventListener("click", async () => {
  const endpoint = $("ds-endpoint").value.trim() || DEFAULT_ENDPOINT;
  try {
    await ensureHostPermission(endpoint);
  } catch (e) {
    return setHint($("ds-status"), e.message, "err");
  }
  await persistSettings();
  setHint($("ds-status"), "已保存 ✓", "ok");
});
$("ds-test").addEventListener("click", async () => {
  const endpoint = $("ds-endpoint").value.trim() || DEFAULT_ENDPOINT;
  try {
    await ensureHostPermission(endpoint);
  } catch (e) {
    return setHint($("ds-status"), e.message, "err");
  }
  await persistSettings();
  setHint($("ds-status"), "正在测试连接…", "loading");
  try {
    const reply = await testConnection();
    setHint($("ds-status"), `连接成功 ✓（模型回复：${reply}）`, "ok");
  } catch (e) {
    setHint($("ds-status"), e.message, "err");
  }
});

// ---------- 风格画像存取 ----------
async function getPortrait() {
  const d = await storage.get("portrait");
  return d.portrait || null;
}
async function setPortrait(p) {
  await storage.set({ portrait: p });
  refreshPortraitHint();
}
async function refreshPortraitHint() {
  const p = await getPortrait();
  const hint = $("gen-portrait-hint");
  const continueBtn = document.querySelector('#gen-mode [data-mode="continue"]');
  const blindBtn = document.querySelector('#gen-mode [data-mode="blindspot"]');
  if (p) {
    hint.hidden = false;
    hint.className = "hint ok";
    hint.textContent = `已记住你的风格：${p.one_line || "（画像已就绪）"}`;
    continueBtn.disabled = false;
    blindBtn.disabled = false;
  } else {
    hint.hidden = true;
    continueBtn.disabled = true;
    blindBtn.disabled = true;
  }
}

// ---------- 选题生成 ----------
let genMode = "fresh";
document.querySelectorAll("#gen-mode .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    if (chip.disabled) return;
    document.querySelectorAll("#gen-mode .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    genMode = chip.dataset.mode;
  });
});

$("gen-run").addEventListener("click", async () => {
  const brief = $("gen-brief").value;
  const count = parseInt($("gen-count").value, 10);
  const portrait = genMode === "fresh" ? null : await getPortrait();
  const box = $("gen-results");
  box.innerHTML = `<div class="empty"><span class="spinner"></span>AI 正在为你想选题…（约 10-20 秒）</div>`;
  $("gen-run").disabled = true;
  try {
    const raw = await chat(
      generateTopicsMessages({ brief, count, mode: genMode, portrait }),
      { json: true, temperature: 1.0 }
    );
    const data = safeJson(raw);
    renderTopics(data.topics || []);
  } catch (e) {
    box.innerHTML = `<div class="hint err">${esc(e.message)}</div>`;
  } finally {
    $("gen-run").disabled = false;
  }
});

function renderTopics(topics) {
  const box = $("gen-results");
  if (!topics.length) {
    box.innerHTML = `<div class="empty">没生成出选题，换个方向再试试。</div>`;
    return;
  }
  box.innerHTML = "";
  topics.forEach((t) => {
    const platforms = (Array.isArray(t.platforms) ? t.platforms : []).map((p) => `<span class="tag">${esc(p)}</span>`).join("");
    const plain =
      `【${t.title}】\n玩法：${t.play}\n为什么现在：${t.why_now}\n` +
      `平台：${(t.platforms || []).join("、")}\n门槛：${t.threshold}\n传播钩子：${t.hook}`;
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="card-title">${esc(t.title)}</div>
      <div class="card-row"><b>玩法</b>：${esc(t.play)}</div>
      <div class="card-row"><b>为什么现在</b>：${esc(t.why_now)}</div>
      <div class="card-row"><b>传播钩子</b>：${esc(t.hook || "")}</div>
      <div class="card-row"><b>门槛</b>：${esc(t.threshold || "")}</div>
      <div style="margin-top:6px">${platforms}</div>
      <div class="card-actions">
        <button class="copy-btn">📋 复制</button>
        <button class="copy-btn fav-btn">⭐ 收藏入库</button>
      </div>`;
    card.querySelector(".copy-btn").addEventListener("click", () => copyText(plain));
    card.querySelector(".fav-btn").addEventListener("click", async () => {
      const nick = await getNickname();
      const src = ($("gen-brief").value.trim() || "AI 发散") + "·" + genMode;
      const r = await addTopic(t, { source: src, addedBy: nick });
      toast(r.added ? "已收藏入库 ⭐" : r.reason || "已在库中");
    });
    box.appendChild(card);
  });
  // 顶部加「复制全部」
  const all = topics
    .map(
      (t, i) =>
        `${i + 1}.【${t.title}】玩法：${t.play}｜为什么现在：${t.why_now}｜平台：${(t.platforms || []).join("、")}`
    )
    .join("\n");
  const bar = document.createElement("button");
  bar.className = "btn ghost small";
  bar.style.cssText = "width:100%;margin-bottom:4px";
  bar.textContent = "📋 一键复制全部选题";
  bar.addEventListener("click", () => copyText(all));
  box.prepend(bar);
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

// ---------- PDF 风格分析 ----------
let pickedFile = null;
$("pdf-input").addEventListener("change", (e) => {
  pickedFile = e.target.files[0] || null;
  const pick = $("pdf-pick");
  if (pickedFile) {
    $("pdf-pick-text").textContent = `📄 ${pickedFile.name}`;
    pick.classList.add("has-file");
    $("pdf-run").disabled = false;
  } else {
    pick.classList.remove("has-file");
    $("pdf-run").disabled = true;
  }
});

$("pdf-run").addEventListener("click", async () => {
  if (!pickedFile) return;
  const status = $("pdf-status");
  const box = $("pdf-results");
  box.innerHTML = "";
  $("pdf-run").disabled = true;
  try {
    setHint(status, "正在解析 PDF…", "loading");
    const { text, pages } = await extractText(pickedFile, ({ page, total }) =>
      setHint(status, `正在解析 PDF… 第 ${page}/${total} 页`, "loading")
    );
    if (!text || text.length < 20) {
      throw new Error("没提取到文字。如果这是扫描版/图片 PDF，目前无法识别其中文字。");
    }
    setHint(status, `已解析 ${pages} 页，AI 正在分析你的选题风格…`, "loading");
    const raw = await chat(analyzeHistoryMessages(text), { json: true, temperature: 0.6 });
    const data = safeJson(raw);
    await setPortrait(data);
    renderPortrait(data);
    setHint(status, "分析完成 ✓ 已记住，去「选题生成」试试「延续我的风格」", "ok");
  } catch (e) {
    setHint(status, e.message, "err");
  } finally {
    $("pdf-run").disabled = false;
  }
});

function renderPortrait(p) {
  const list = (arr) => (arr || []).map((x) => `<li>${esc(x)}</li>`).join("");
  const tags = (arr) => (arr || []).map((x) => `<span class="tag">${esc(x)}</span>`).join("");
  $("pdf-results").innerHTML = `
    <div class="portrait">
      <h3>🎨 你的选题风格画像</h3>
      <div class="one-line">${esc(p.one_line || "")}</div>
      <div>${tags(p.style_keywords)}</div>
      <div class="sub">调性</div><div class="card-row">${esc(p.tone || "")}</div>
      <div class="sub">面向人群</div><div class="card-row">${esc(p.audience || "")}</div>
      <div class="sub">你擅长的方向</div><ul>${list(p.strengths)}</ul>
      <div class="sub">值得补的盲区</div><ul>${list(p.blind_spots)}</ul>
    </div>`;
}

// ---------- 平台搜索 ----------
function renderPlatforms() {
  const box = $("platform-list");
  box.innerHTML = "";
  PLATFORMS.forEach((p) => {
    const item = document.createElement("label");
    item.className = "platform-item";
    item.innerHTML = `
      <input type="checkbox" data-id="${p.id}" checked />
      <span>${p.emoji} ${p.name}</span>
      <button class="go" data-id="${p.id}" type="button">单独打开 ↗</button>`;
    item.querySelector(".go").addEventListener("click", (e) => {
      e.preventDefault();
      const kw = $("search-kw").value;
      if (!kw.trim()) return toast("先输入关键词");
      openSearch(p.id, kw);
    });
    box.appendChild(item);
  });
}

$("search-all").addEventListener("click", () => {
  const kw = $("search-kw").value;
  if (!kw.trim()) return toast("先输入关键词");
  const ids = [...document.querySelectorAll("#platform-list input:checked")].map(
    (c) => c.dataset.id
  );
  if (!ids.length) return toast("至少勾一个平台");
  openAll(kw, ids);
  toast(`已打开 ${ids.length} 个平台搜索`);
});

$("search-expand").addEventListener("click", async () => {
  const kw = $("search-kw").value.trim();
  if (!kw) return toast("先输入关键词");
  const boxEl = $("search-expand-box");
  boxEl.hidden = false;
  boxEl.innerHTML = `<span class="hint loading"><span class="spinner"></span>AI 扩词中…</span>`;
  try {
    const raw = await chat(
      [
        {
          role: "user",
          content: `围绕"${kw}"这个 AIGC 活动方向，给我 8 个适合在抖音/快手/小红书等平台搜索的精准关键词（更具体、更口语、带玩法或人群）。严格输出 JSON：{"keywords":["..."]}`,
        },
      ],
      { json: true, temperature: 0.9 }
    );
    const data = safeJson(raw);
    boxEl.innerHTML = "";
    (data.keywords || []).forEach((k) => {
      const chip = document.createElement("span");
      chip.className = "kw-chip";
      chip.textContent = k;
      chip.addEventListener("click", () => {
        $("search-kw").value = k;
        toast("已填入：" + k);
      });
      boxEl.appendChild(chip);
    });
  } catch (e) {
    boxEl.innerHTML = `<span class="hint err">${esc(e.message)}</span>`;
  }
});

// ---------- 趋势洞察报告 ----------
$("trend-run").addEventListener("click", async () => {
  const domain = $("search-kw").value.trim();
  const findings = $("trend-findings").value;
  const status = $("trend-status");
  const box = $("trend-results");
  box.innerHTML = "";
  setHint(status, "AI 正在生成趋势洞察…", "loading");
  try {
    const raw = await chat(trendReportMessages({ domain, findings }), {
      json: true,
      temperature: 0.7,
    });
    const data = safeJson(raw);
    renderTrend(data);
    setHint(status, "", "");
  } catch (e) {
    setHint(status, e.message, "err");
  }
});

function renderTrend(d) {
  const hot = (d.hot_plays || [])
    .map(
      (h) =>
        `<div class="card-row"><b>${esc(h.name)}</b>（${esc(h.platform || "")}）：${esc(h.desc || "")}</div>`
    )
    .join("");
  const li = (arr) => (arr || []).map((x) => `<li>${esc(x)}</li>`).join("");
  $("trend-results").innerHTML = `
    <div class="portrait">
      <h3>📊 趋势洞察简报</h3>
      <div class="sub">🔥 当下在火</div>${hot}
      <div class="sub">📈 正在冒头</div><ul>${li(d.rising)}</ul>
      <div class="sub">📉 在降温</div><ul>${li(d.fading)}</ul>
      <div class="sub">🎯 可转化的活动切入角度</div><ul>${li(d.angles_for_planner)}</ul>
      <div class="tiny">⚠️ ${esc(d.caveat || "")}</div>
    </div>`;
}

// ---------- 选题库 ----------
async function renderLibrary() {
  const box = $("lib-list");
  const filter = $("lib-filter").value;
  let list = await getLibrary();
  if (filter !== "all") list = list.filter((x) => x.status === filter);
  if (!list.length) {
    box.innerHTML = `<div class="empty">${
      filter === "all" ? "库里还没有选题，去「生成」里点 ⭐收藏。" : "该状态下没有选题。"
    }</div>`;
    return;
  }
  box.innerHTML = "";
  list.forEach((t) => {
    const platforms = (Array.isArray(t.platforms) ? t.platforms : []).map((p) => `<span class="tag">${esc(p)}</span>`).join("");
    const opts = STATUSES.map(
      (s) => `<option value="${s.v}"${s.v === t.status ? " selected" : ""}>${s.label}</option>`
    ).join("");
    const meta = [t.source && `来源：${esc(t.source)}`, t.addedBy && `by ${esc(t.addedBy)}`]
      .filter(Boolean)
      .join(" · ");
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="card-title">${esc(t.title)}</div>
      <div class="card-row"><b>玩法</b>：${esc(t.play)}</div>
      ${t.why_now ? `<div class="card-row"><b>为什么现在</b>：${esc(t.why_now)}</div>` : ""}
      <div style="margin-top:6px">${platforms}</div>
      ${meta ? `<div class="tiny">${meta}</div>` : ""}
      <div class="card-actions">
        <select class="mini-select lib-status-sel">${opts}</select>
        <button class="copy-btn lib-del">🗑 删除</button>
      </div>`;
    card.querySelector(".lib-status-sel").addEventListener("change", async (e) => {
      await updateStatus(t.id, e.target.value);
      toast("状态已更新：" + statusLabel(e.target.value));
    });
    card.querySelector(".lib-del").addEventListener("click", async () => {
      await removeTopic(t.id);
      renderLibrary();
      toast("已删除");
    });
    box.appendChild(card);
  });
}

$("lib-filter").addEventListener("change", renderLibrary);

$("lib-nick").addEventListener("change", async () => {
  await setNickname($("lib-nick").value);
  toast("昵称已保存");
});

$("lib-export").addEventListener("click", async () => {
  const { payload, filename } = await buildExport();
  if (!payload.topics.length) return setHint($("lib-status"), "库是空的，没什么可导出。", "err");
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  // 延迟回收：立即 revoke 在扩展环境/低端机上可能造成 0 字节下载（竞态）
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  setHint($("lib-status"), `已导出 ${payload.topics.length} 条 → ${filename}`, "ok");
});

$("lib-import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const { added, total, overCap } = await importLibrary(text);
    await renderLibrary();
    const capNote = overCap ? `（文件过大，本次只取前 2000 条，跳过 ${overCap} 条）` : "";
    setHint($("lib-status"), `导入完成：新增 ${added} 条，库内共 ${total} 条。${capNote}`, "ok");
  } catch (err) {
    setHint($("lib-status"), err.message, "err");
  } finally {
    e.target.value = ""; // 允许重复导入同一文件
  }
});

// ---------- 初始化 ----------
(async function init() {
  renderPlatforms();
  await loadSettings();
  await refreshPortraitHint();
  $("lib-nick").value = await getNickname();
})();

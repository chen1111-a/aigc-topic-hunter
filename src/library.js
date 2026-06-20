// 选题库：本地存储 + 导出/导入共享。零后端、零网络。
import { storage } from "./platform.js";

const KEY = "library";
const NICK_KEY = "nickname";

export const STATUSES = [
  { v: "todo", label: "待评估" },
  { v: "adopted", label: "已采用" },
  { v: "used", label: "已用" },
  { v: "dropped", label: "废弃" },
];

export function statusLabel(v) {
  return (STATUSES.find((s) => s.v === v) || STATUSES[0]).label;
}

export async function getNickname() {
  const d = await storage.get(NICK_KEY);
  return d[NICK_KEY] || "";
}
export async function setNickname(name) {
  await storage.set({ [NICK_KEY]: (name || "").trim() });
}

export async function getLibrary() {
  const d = await storage.get(KEY);
  return Array.isArray(d[KEY]) ? d[KEY] : [];
}
async function saveLibrary(list) {
  await storage.set({ [KEY]: list });
}

function uid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "id-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
}

// 同标题 + 同玩法视为重复
function dupKey(t) {
  return (t.title || "") + "||" + (t.play || "");
}

// 把任意值安全转成字符串（防导入文件里字段是对象/数字污染库）
const str = (v, d = "") => (typeof v === "string" ? v : v == null ? d : String(v));
const STATUS_VALUES = new Set(STATUSES.map((s) => s.v));
const IMPORT_MAX = 2000; // 单次导入条数上限，防超大文件卡 UI

export async function addTopic(topic, { source = "", addedBy = "" } = {}) {
  const list = await getLibrary();
  if (list.some((x) => dupKey(x) === dupKey(topic))) {
    return { added: false, reason: "已在库中" };
  }
  list.unshift({
    id: uid(),
    title: topic.title || "",
    play: topic.play || "",
    why_now: topic.why_now || "",
    hook: topic.hook || "",
    threshold: topic.threshold || "",
    platforms: Array.isArray(topic.platforms) ? topic.platforms : [],
    source,
    status: "todo",
    addedBy,
    ts: Date.now(),
  });
  await saveLibrary(list);
  return { added: true };
}

export async function updateStatus(id, status) {
  const list = await getLibrary();
  const item = list.find((x) => x.id === id);
  if (item) {
    item.status = status;
    await saveLibrary(list);
  }
}

export async function removeTopic(id) {
  await saveLibrary((await getLibrary()).filter((x) => x.id !== id));
}

export async function buildExport() {
  const topics = await getLibrary();
  const nick = await getNickname();
  const payload = {
    app: "aigc-topic-hunter",
    type: "library",
    version: 1,
    exportedBy: nick,
    exportedAt: Date.now(),
    topics,
  };
  const date = new Date().toISOString().slice(0, 10);
  return { payload, filename: `选题库_${nick || "未命名"}_${date}.json` };
}

// 合并导入：按 id 去重，再按 标题||玩法 去重。返回 {added, total}。
export async function importLibrary(jsonText) {
  let obj;
  try {
    obj = typeof jsonText === "string" ? JSON.parse(jsonText) : jsonText;
  } catch {
    throw new Error("文件不是有效的 JSON，无法导入。");
  }
  const incoming = Array.isArray(obj) ? obj : obj && obj.topics;
  if (!Array.isArray(incoming)) {
    throw new Error("文件里没找到选题列表（应是本插件导出的选题库文件）。");
  }

  const list = await getLibrary();
  const seenId = new Set(list.map((x) => x.id));
  const seenKey = new Set(list.map(dupKey));
  let added = 0;

  const slice = incoming.slice(0, IMPORT_MAX);
  const overCap = Math.max(0, incoming.length - IMPORT_MAX);

  for (const t of slice) {
    // title 必须是非空字符串，挡住对象/数字/null 污染库
    if (!t || typeof t.title !== "string" || !t.title.trim()) continue;
    const item = {
      id: typeof t.id === "string" && t.id ? t.id : uid(),
      title: t.title.trim(),
      play: str(t.play),
      why_now: str(t.why_now),
      hook: str(t.hook),
      threshold: str(t.threshold),
      platforms: Array.isArray(t.platforms) ? t.platforms.map((p) => str(p)).filter(Boolean) : [],
      source: str(t.source) || "导入",
      status: STATUS_VALUES.has(t.status) ? t.status : "todo",
      addedBy: str(t.addedBy),
      ts: typeof t.ts === "number" ? t.ts : Date.now(),
    };
    const key = dupKey(item);
    if (seenId.has(item.id) || seenKey.has(key)) continue;
    list.push(item);
    seenId.add(item.id);
    seenKey.add(key);
    added++;
  }
  await saveLibrary(list);
  return { added, total: list.length, overCap };
}

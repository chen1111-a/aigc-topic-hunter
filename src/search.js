// 平台关键词搜索 URL 拼装。零抓取，只生成搜索结果页链接供一键打开。
import { openTab } from "./platform.js";

export const PLATFORMS = [
  {
    id: "kuaikan",
    name: "快看漫画",
    emoji: "📚",
    build: (kw) => `https://www.kuaikanmanhua.com/search/topic/${encodeURIComponent(kw)}`,
  },
  {
    id: "douyin",
    name: "抖音",
    emoji: "🎵",
    build: (kw) => `https://www.douyin.com/search/${encodeURIComponent(kw)}`,
  },
  {
    id: "kuaishou",
    name: "快手",
    emoji: "⚡",
    build: (kw) => `https://www.kuaishou.com/search/video?searchKey=${encodeURIComponent(kw)}`,
  },
  {
    id: "bilibili",
    name: "B站",
    emoji: "📺",
    build: (kw) => `https://search.bilibili.com/all?keyword=${encodeURIComponent(kw)}`,
  },
  {
    id: "xiaohongshu",
    name: "小红书",
    emoji: "📕",
    build: (kw) => `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(kw)}`,
  },
  {
    id: "weibo",
    name: "微博",
    emoji: "🔥",
    build: (kw) => `https://s.weibo.com/weibo?q=${encodeURIComponent(kw)}`,
  },
];

/** 打开一个新标签到搜索结果页。 */
export function openSearch(platformId, keyword) {
  const p = PLATFORMS.find((x) => x.id === platformId);
  if (!p || !keyword.trim()) return;
  openTab(p.build(keyword.trim()));
}

/** 给定关键词，为所有勾选平台批量打开。 */
export function openAll(keyword, platformIds) {
  if (!keyword.trim()) return;
  PLATFORMS.filter((p) => platformIds.includes(p.id)).forEach((p) =>
    openTab(p.build(keyword.trim()))
  );
}

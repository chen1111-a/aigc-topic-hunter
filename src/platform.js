// 环境适配层：让同一套代码既能作为 Edge 扩展运行，又能作为普通网页（GitHub Pages）运行。
// 检测 chrome.* 是否可用：可用=扩展形态走 chrome API；不可用=网页形态走标准 Web API。

const isExt =
  typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;

// ---- 存储：扩展用 chrome.storage.local，网页用 localStorage（统一成异步接口）----
export const storage = {
  async get(keys) {
    if (isExt) return chrome.storage.local.get(keys);
    const arr = Array.isArray(keys) ? keys : [keys];
    const out = {};
    for (const k of arr) {
      const raw = localStorage.getItem(k);
      if (raw !== null) {
        try {
          out[k] = JSON.parse(raw);
        } catch {
          out[k] = raw;
        }
      }
    }
    return out;
  },
  async set(obj) {
    if (isExt) return chrome.storage.local.set(obj);
    for (const [k, v] of Object.entries(obj)) {
      localStorage.setItem(k, JSON.stringify(v));
    }
  },
};

// ---- 打开新标签：扩展用 chrome.tabs.create，网页用 window.open ----
export function openTab(url) {
  if (isExt && chrome.tabs && chrome.tabs.create) {
    chrome.tabs.create({ url });
  } else {
    window.open(url, "_blank", "noopener");
  }
}

// ---- 资源 URL：扩展用 chrome.runtime.getURL；网页用 document.baseURI 显式锚定成绝对 URL ----
// 用 baseURI 而非裸相对字符串：不依赖 pdf.js 内部以什么为基准解析 workerSrc，
// 根目录/子路径（如 user.github.io/repo/）部署都能正确定位，去掉隐式依赖。
export function resourceUrl(path) {
  if (isExt && chrome.runtime && chrome.runtime.getURL) {
    return chrome.runtime.getURL(path);
  }
  if (typeof document !== "undefined" && document.baseURI) {
    return new URL(path, document.baseURI).href;
  }
  return path;
}

// ---- 主机权限：仅扩展形态、且为自定义端点时才需申请；网页形态 CORS 已开，直接放行 ----
// ⚠️ 扩展形态下调用方必须保证本函数是 click handler 内第一个 await（保住用户手势）。
export async function ensureHostPermission(endpoint) {
  if (!(isExt && chrome.permissions && chrome.permissions.request)) return true; // 网页形态
  if (endpoint.startsWith("https://api.deepseek.com")) return true;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("接口地址格式不对，应以 http:// 或 https:// 开头的完整地址。");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("接口地址必须以 http:// 或 https:// 开头。");
  }
  const pattern = `${url.protocol}//${url.hostname}/*`;
  const granted = await chrome.permissions.request({ origins: [pattern] });
  if (!granted) {
    throw new Error("未授权访问该接口地址。请重新点保存，并在浏览器弹窗里点「允许」。");
  }
  return true;
}

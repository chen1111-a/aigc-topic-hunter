// DeepSeek API 封装
// key 只从本地存储读取，只发往用户配置的官方/公司端点，不发任何第三方。
// 端点可配置：默认公网 DeepSeek，企业内网可改为公司代理或内部 OpenAI 兼容网关。
import { storage } from "./platform.js";

export const DEFAULT_ENDPOINT = "https://api.deepseek.com/chat/completions";

export async function getSettings() {
  const d = await storage.get(["dsKey", "dsModel", "dsEndpoint"]);
  return {
    key: d.dsKey || "",
    model: d.dsModel || "deepseek-chat",
    endpoint: (d.dsEndpoint || "").trim() || DEFAULT_ENDPOINT,
  };
}

export async function saveSettings({ key, model, endpoint }) {
  const patch = {};
  if (key !== undefined) patch.dsKey = key.trim();
  if (model !== undefined) patch.dsModel = model.trim();
  if (endpoint !== undefined) patch.dsEndpoint = endpoint.trim();
  await storage.set(patch);
}

/**
 * 调用 DeepSeek 对话补全。
 * @param {Array<{role:string,content:string}>} messages
 * @param {object} opts { temperature, json, signal, onError }
 * @returns {Promise<string>} 模型文本
 */
export async function chat(messages, opts = {}) {
  const { key, model, endpoint } = await getSettings();
  if (!key) {
    throw new Error("还没填 DeepSeek API Key，请先到下方「设置」里填写并测试连接。");
  }

  const body = {
    model,
    messages,
    temperature: opts.temperature ?? 0.9,
    stream: false,
  };
  if (opts.json) {
    body.response_format = { type: "json_object" };
  }

  let resp;
  try {
    resp = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch (e) {
    throw new Error(
      `网络请求失败，无法访问接口地址（${endpoint}）。` +
        "请确认：①网络/公司代理是否放行该地址 ②内网用户是否需改用公司内部 AI 网关地址 " +
        "③网页版连自定义地址时，该地址需允许跨域(CORS)，否则用扩展版更稳。" +
        (e?.message ? `（${e.message}）` : "")
    );
  }

  if (!resp.ok) {
    let detail = "";
    try {
      const errJson = await resp.json();
      detail = errJson?.error?.message || JSON.stringify(errJson);
    } catch {
      detail = await resp.text().catch(() => "");
    }
    if (resp.status === 401) {
      throw new Error("API Key 无效或已过期（401）。请检查 key 是否正确、是否已充值。");
    }
    if (resp.status === 402) {
      throw new Error("DeepSeek 账户余额不足（402），请前往 platform.deepseek.com 充值。");
    }
    if (resp.status === 429) {
      throw new Error("请求过于频繁（429），稍等片刻再试。");
    }
    throw new Error(`DeepSeek 返回错误（${resp.status}）：${detail}`);
  }

  const data = await resp.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("DeepSeek 返回了空内容，请重试。");
  return text;
}

/** 测试连接：发一条最短消息。 */
export async function testConnection() {
  const reply = await chat(
    [{ role: "user", content: "回复两个字：在线" }],
    { temperature: 0 }
  );
  return reply.trim();
}

// PDF 文本提取封装，使用本地内置的 pdf.js（vendor/），不联网加载。
import * as pdfjsLib from "../vendor/pdf.mjs";
import { resourceUrl } from "./platform.js";

// worker 指向本地文件（扩展=扩展地址，网页=相对路径），不加载远程脚本。
pdfjsLib.GlobalWorkerOptions.workerSrc = resourceUrl("vendor/pdf.worker.mjs");

/**
 * 从 File 对象提取全文文本。
 * @param {File} file
 * @param {(p:{page:number,total:number})=>void} onProgress
 * @returns {Promise<{text:string, pages:number}>}
 */
export async function extractText(file, onProgress) {
  const buf = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: buf });
  const pdf = await loadingTask.promise;
  const total = pdf.numPages;
  const chunks = [];

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((it) => (it.str !== undefined ? it.str : ""))
      .join(" ");
    chunks.push(pageText);
    if (onProgress) onProgress({ page: i, total });
  }

  const text = chunks.join("\n\n").replace(/\s{3,}/g, "  ").trim();
  return { text, pages: total };
}

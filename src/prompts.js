// Prompt 模板。面向「AIGC 活动策划选题」这一具体场景设计。
// 全部要求 DeepSeek 返回严格 JSON，便于前端稳定渲染。

const ROLE = `你是一位资深的 AIGC（AI 生成内容）活动策划专家，服务于内容平台/品牌的运营团队。
你深刻理解：什么样的 AIGC 活动选题能在抖音、快手、快看漫画、小红书、B站等平台引爆参与；
你熟悉 AI 绘画、AI 写作、AI 音乐、数字人、AI 换脸/换装、AI 共创、AIGC 二创等玩法；
你给出的选题必须「具体、可落地、有钩子」，而不是空泛口号。`;

/** 1) 分析历史选题 PDF 文本 → 风格画像 + 盲区 */
export function analyzeHistoryMessages(pdfText) {
  const clipped = pdfText.slice(0, 12000); // 控制 token
  return [
    { role: "system", content: ROLE },
    {
      role: "user",
      content: `下面是某 AIGC 活动策划者过去做过的活动/选题资料（从 PDF 提取，可能有排版噪声）。
请你像一位懂他的搭档一样，分析出他的「选题风格画像」和「盲区」。

资料正文：
"""
${clipped}
"""

请严格输出 JSON，结构如下（不要任何额外文字）：
{
  "style_keywords": ["概括其选题偏好的5-8个关键词"],
  "strengths": ["他擅长/反复用的3-5个方向，每条一句话"],
  "tone": "他的整体调性，一句话（如：偏年轻潮流/偏温情治愈/偏硬核技术展示）",
  "audience": "他主要面向的人群，一句话",
  "blind_spots": ["他明显较少触碰、但值得尝试的3-5个方向，每条说明为什么值得补"],
  "one_line": "用一句话总结这位策划者的选题人格"
}`,
    },
  ];
}

/** 2) 生成可直接用的活动选题。mode: 'fresh' | 'continue' | 'blindspot' */
export function generateTopicsMessages({ brief, count = 6, mode = "fresh", portrait = null }) {
  let modeInstruction = "";
  if (mode === "continue" && portrait) {
    modeInstruction = `特别要求：延续这位策划者已有的风格。他的风格画像：${JSON.stringify(
      portrait
    )}。生成的选题要让他觉得「这就是我会做的，但更新鲜」。`;
  } else if (mode === "blindspot" && portrait) {
    modeInstruction = `特别要求：帮他补盲区、跳出舒适区。他的风格画像：${JSON.stringify(
      portrait
    )}。生成的选题要落在他较少触碰的方向（见 blind_spots），但仍可落地。`;
  }

  return [
    { role: "system", content: ROLE },
    {
      role: "user",
      content: `请为以下需求生成 ${count} 个【可以直接拿去写策划案】的 AIGC 活动选题。

需求/方向：${brief || "（未指定，请覆盖当下最有传播力的 AIGC 活动方向）"}
${modeInstruction}

每个选题必须包含：抓人的标题、一句话玩法、为什么"现在"适合做（结合时下趋势/节点/平台生态）、目标平台、参与门槛。
要求选题之间有区分度，避免雷同；玩法要具体到"用户具体做什么动作"。

严格输出 JSON（不要任何额外文字）：
{
  "topics": [
    {
      "title": "选题标题（有钩子，不超过20字）",
      "play": "一句话玩法：用户具体做什么",
      "why_now": "为什么现在适合做，结合趋势/节点",
      "platforms": ["最适合的1-3个平台"],
      "threshold": "参与门槛：低/中/高 + 一句说明",
      "hook": "传播钩子：为什么用户愿意发出来/转发"
    }
  ]
}`,
    },
  ];
}

/** 3) 趋势洞察报告。grounding 可选：用户粘贴的搜索所见。 */
export function trendReportMessages({ domain, findings = "" }) {
  const groundingNote = findings.trim()
    ? `用户还粘贴了他刚在各平台搜到的真实内容片段，请优先基于这些"真实近况"分析，而不是泛泛而谈：
"""
${findings.slice(0, 8000)}
"""`
    : `注意：你没有联网实时数据，请基于你已掌握的 AIGC 行业认知给出洞察，并在 caveat 字段诚实说明"非实时、建议结合一键搜索结果核对"。`;

  return [
    { role: "system", content: ROLE },
    {
      role: "user",
      content: `请就「${domain || "AIGC 活动/玩法"}」这个方向，输出一份给运营策划看的趋势洞察简报。

${groundingNote}

严格输出 JSON（不要任何额外文字）：
{
  "hot_plays": [
    {"name": "当下在火的玩法/题材名", "desc": "为什么火，一句话", "platform": "主要平台"}
  ],
  "rising": ["正在冒头、值得提前布局的2-4个方向"],
  "fading": ["可能在降温、不建议再追的1-3个方向"],
  "angles_for_planner": ["给策划者的3-5个可直接转化为活动的切入角度"],
  "caveat": "数据时效与使用建议的诚实说明"
}`,
    },
  ];
}

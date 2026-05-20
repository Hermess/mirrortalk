import { ConversationMaterial, ConversationRecord, SceneKey } from "@/store/app-store";
import { buildSceneReportDraft, buildStructuredQaPairs } from "@/lib/report-draft";

type ReportProfile = {
  subtitle: string;
  audience: string;
  decisionLabel: string;
  accent: string;
  softAccent: string;
  modules: string[];
  infoRows: Array<[string, (record: ConversationRecord) => string]>;
};

const reportProfiles: Record<SceneKey, ReportProfile> = {
  interview: {
    subtitle: "面试官视角的能力评估、证据判断与下一轮强化计划。",
    audience: "招聘负责人 / 面试官 / 候选人",
    decisionLabel: "是否通过建议",
    accent: "#8e3b2f",
    softAccent: "#f3ddd5",
    modules: ["目标设定", "结构设计", "关键问答", "能力评估", "差距分析", "强化计划"],
    infoRows: [
      ["报告编号", (record) => `IE-${record.id.slice(-8)}`],
      ["面试日期", (record) => record.startedAt],
      ["面试时长", (record) => record.duration],
      ["应聘者", () => "用户"],
      ["目标岗位", (record) => findManualInput(record, ["岗位", "JD"]) || "见输入快照"],
      ["面试官", (record) => record.roleName],
      ["面试轮次", () => "综合模拟"],
      ["报告状态", () => "自我复盘中"],
    ],
  },
  interviewing: {
    subtitle: "把访谈过程整理成可复用的问题意图、观点提炼和知识沉淀卡片。",
    audience: "访谈作者 / 研究员 / 内容编辑",
    decisionLabel: "知识沉淀状态",
    accent: "#315f72",
    softAccent: "#dcecf0",
    modules: ["访谈目标", "访谈设计", "关键问答", "洞察发现", "局限说明", "后续行动"],
    infoRows: [
      ["报告编号", (record) => `IR-${record.id.slice(-8)}`],
      ["访谈日期", (record) => record.startedAt],
      ["访谈时长", (record) => record.duration],
      ["访谈者", () => "用户"],
      ["访谈对象", (record) => record.roleName],
      ["访谈主题", (record) => findManualInput(record, ["访谈主题", "主题"]) || record.title],
      ["生成时间", () => new Date().toLocaleString("zh-CN", { hour12: false })],
      ["报告状态", () => "审阅中"],
    ],
  },
  briefing: {
    subtitle: "被汇报对象视角的认可条件、关键异议、方案缺口与下一步要求。",
    audience: "汇报人 / 领导 / 客户 / 项目负责人",
    decisionLabel: "满意度与认可状态",
    accent: "#6b4d2e",
    softAccent: "#efe2cf",
    modules: ["汇报目标", "方案概要", "客户反馈", "质量评估", "薄弱点", "后续行动"],
    infoRows: [
      ["报告编号", (record) => `PR-${record.id.slice(-8)}`],
      ["汇报日期", (record) => record.startedAt],
      ["汇报时长", (record) => record.duration],
      ["汇报人", () => "用户"],
      ["方案名称", (record) => findManualInput(record, ["背景", "主题", "汇报"]) || record.title],
      ["被汇报对象", (record) => record.roleName],
      ["汇报阶段", () => "复盘优化"],
      ["报告状态", () => "复盘中"],
    ],
  },
  brainstorm: {
    subtitle: "产品专家共创后的观点演进、决策依据、验证假设与执行清单。",
    audience: "产品负责人 / 产品咨询专家 / 项目团队",
    decisionLabel: "方案成熟度",
    accent: "#4b6846",
    softAccent: "#e2ead6",
    modules: ["风暴目标", "议题拆解", "观点交锋", "产品洞察", "验证假设", "行动计划"],
    infoRows: [
      ["报告编号", (record) => `PS-${record.id.slice(-8)}`],
      ["风暴日期", (record) => record.startedAt],
      ["持续时长", (record) => record.duration],
      ["主理人", () => "用户"],
      ["专家角色", (record) => record.roleName],
      ["核心议题", (record) => findManualInput(record, ["主题", "问题"]) || record.title],
      ["产品阶段", () => "概念验证 / MVP"],
      ["报告状态", () => "提炼中"],
    ],
  },
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeText(value: string) {
  return value
    .replace(/\s+/g, " ")
    .trim();
}

function removeFiller(value: string) {
  return normalizeText(value)
    .replace(/^(你好，?|您好，?|我想|我觉得|就是|然后|那个|这个|嗯|呃|啊|请问|想问一下)+/g, "")
    .replace(/(我的问题是|我想问的是|大概就是这样|我说完了|问完了|汇报结束了)[。！？!?\s]*$/g, "")
    .trim();
}

function compact(value: string, max = 120) {
  const text = removeFiller(value);
  if (text.length <= max) {
    return text || "信息不足";
  }
  return `${text.slice(0, max - 1)}…`;
}

function findManualInput(record: ConversationRecord, labels: string[]) {
  const material = record.materials.find((item) => item.source === "manual" && labels.some((label) => item.label.includes(label)));
  if (!material) {
    return "";
  }
  return compact(getManualInputText(material), 80);
}

function getSceneActionName(sceneId: SceneKey) {
  if (sceneId === "interview") {
    return "面试评价";
  }
  if (sceneId === "interviewing") {
    return "访谈沉淀";
  }
  if (sceneId === "briefing") {
    return "汇报复盘";
  }
  return "产品风暴";
}

function buildSlideShell({
  title,
  kicker,
  body,
}: {
  title: string;
  kicker: string;
  body: string;
}) {
  return `
    <section class="slide">
      <div class="slide-rail"></div>
      <header class="slide-topline">
        <span>觅谈 MirrorTalk</span>
        <span>${escapeHtml(kicker)}</span>
      </header>
      <h2>${escapeHtml(title)}</h2>
      ${body}
    </section>
  `;
}

function buildTable(rows: Array<[string, string]>) {
  return `
    <table class="report-table">
      <tbody>
        ${rows.map(([label, value]) => `
          <tr>
            <th>${escapeHtml(label)}</th>
            <td>${escapeHtml(value || "待补充")}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function buildInlineList(items: string[]) {
  return `<div class="pill-row">${items.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>`;
}

function buildNumberedItems(items: string[]) {
  return `
    <ol class="insight-list">
      ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
    </ol>
  `;
}

type StructuredRow = {
  label: string;
  value: string;
};

function splitLabelValue(value: string): StructuredRow | null {
  const separatorIndex = value.search(/[：:]/);
  if (separatorIndex <= 0) {
    return null;
  }

  const label = value.slice(0, separatorIndex).trim();
  const text = value.slice(separatorIndex + 1).trim();
  if (!label || !text || label.length > 16) {
    return null;
  }

  return { label, value: text };
}

function splitNestedRows(value: string): StructuredRow[] {
  const labels = [
    "回答要点",
    "证据强度",
    "追问方向",
    "汇报人应对",
    "当前缺口",
    "改写建议",
    "核心观点",
    "判断标准",
    "关键路径",
    "边界判断",
    "行动建议",
    "判断依据",
    "后续追问",
    "业务方向",
    "三类抓手",
    "落地要求",
    "落地方法",
    "协同机制",
    "治理边界",
    "关系判断",
    "平台职责",
    "反向倒逼",
    "专家判断",
    "演进观点",
    "下一步",
  ];
  const pattern = new RegExp(`(^|。)\\s*(${labels.join("|")})：`, "g");
  const matches = Array.from(value.matchAll(pattern));
  if (matches.length === 0) {
    return [];
  }

  return matches.map((match, index) => {
    const label = match[2];
    const start = (match.index ?? 0) + match[0].length;
    const next = matches[index + 1];
    const end = next?.index ?? value.length;
    return {
      label,
      value: value.slice(start, end).replace(/^。/, "").trim(),
    };
  }).filter((row) => row.value);
}

function parseStructuredItem(item: string) {
  const chunks = item.split("｜").map((chunk) => chunk.trim()).filter(Boolean);
  const badge = chunks.length > 1 && /^Q\d+/i.test(chunks[0]) ? chunks.shift() : "";
  const rows: StructuredRow[] = [];

  for (const chunk of chunks.length > 0 ? chunks : [item]) {
    const row = splitLabelValue(chunk);
    if (!row) {
      rows.push({ label: "要点", value: chunk });
      continue;
    }

    const nestedRows = splitNestedRows(row.value);
    if (nestedRows.length > 1) {
      rows.push(...nestedRows);
    } else {
      rows.push(row);
    }
  }

  return { badge, rows };
}

function buildStructuredCard(item: string, index: number) {
  const structured = parseStructuredItem(item);

  if (structured.rows.length <= 1 && !structured.badge) {
    return `
      <article class="mini-card">
        <span>${String(index + 1).padStart(2, "0")}</span>
        <p>${escapeHtml(item)}</p>
      </article>
    `;
  }

  return `
    <article class="mini-card structured-card" data-raw="${escapeHtml(item)}">
      <span>${escapeHtml(structured.badge || String(index + 1).padStart(2, "0"))}</span>
      <div class="structured-rows">
        ${structured.rows.map((row) => `
          <div class="structured-row">
            <div class="structured-label">${escapeHtml(row.label)}</div>
            <div class="structured-value">${escapeHtml(row.value)}</div>
          </div>
        `).join("")}
      </div>
    </article>
  `;
}

function buildCardItems(items: string[]) {
  return `
    <div class="card-grid">
      ${items.map((item, index) => buildStructuredCard(item, index)).join("")}
    </div>
  `;
}

function chunkItems<T>(items: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function buildReportIllustration(sceneId: SceneKey) {
  const label = getSceneActionName(sceneId);

  return `
    <svg class="report-illustration" viewBox="0 0 420 280" role="img" aria-label="${escapeHtml(label)} report illustration">
      <rect x="34" y="34" width="220" height="148" rx="16" class="svg-paper" />
      <rect x="66" y="72" width="156" height="12" rx="6" class="svg-line strong" />
      <rect x="66" y="104" width="128" height="10" rx="5" class="svg-line" />
      <rect x="66" y="132" width="176" height="10" rx="5" class="svg-line" />
      <path d="M260 66 C316 62 356 92 364 140 C372 190 334 230 276 222 C220 214 194 172 206 124 C214 92 232 72 260 66 Z" class="svg-accent" />
      <path d="M256 116 L338 116 M256 146 L320 146 M256 176 L346 176" class="svg-stroke" />
      <circle cx="104" cy="216" r="22" class="svg-mark" />
      <path d="M94 216 L102 224 L116 204" class="svg-check" />
      <text x="134" y="224" class="svg-text">${escapeHtml(label)}</text>
    </svg>
  `;
}

export function getMaterialDisplayName(material: ConversationMaterial) {
  return material.fileName === material.label ? material.label : `${material.label} · ${material.fileName}`;
}

export function getManualInputText(material: ConversationMaterial) {
  return material.previewPages.flatMap((page) => page.blocks).join("；") || material.summary;
}

export function buildInputSnapshot(record: ConversationRecord) {
  const manualInputs = record.materials.filter((material) => material.source === "manual");
  const uploadedFiles = record.materials.filter((material) => material.source === "uploaded");

  return { manualInputs, uploadedFiles };
}

function buildQaPairs(record: ConversationRecord) {
  const materialContext = record.materials
    .map((material) => [
      material.label,
      material.fileName,
      material.summary,
      getManualInputText(material),
    ].filter(Boolean).join(" "))
    .join(" ");
  const conversationContext = record.turns.map((turn) => turn.transcript).join(" ");

  return buildStructuredQaPairs({
    sceneId: record.sceneId,
    roleName: record.roleName,
    turns: record.turns,
    contextText: normalizeText([record.title, materialContext, conversationContext].filter(Boolean).join(" ")),
  });
}

function buildBaseStyle() {
  return `
    /* Visual direction: Saul Bass inspired editorial cut-paper illustration with Swiss information layout. */
    * { box-sizing: border-box; }
    html { background: #e8e1d6; }
    body {
      margin: 0;
      color: #201c18;
      font-family: "Inter", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background:
        linear-gradient(90deg, rgba(55,48,41,.045) 1px, transparent 1px) 0 0 / 40px 40px,
        linear-gradient(180deg, rgba(55,48,41,.035) 1px, transparent 1px) 0 0 / 40px 40px,
        #e8e1d6;
    }
    main { width: min(1200px, calc(100vw - 36px)); margin: 0 auto; padding: 32px 0 56px; }
    .deck { display: grid; gap: 26px; }
    .slide {
      position: relative;
      aspect-ratio: 16 / 9;
      min-height: 560px;
      overflow: hidden;
      border: 1px solid rgba(57, 48, 39, .18);
      border-radius: 18px;
      background:
        linear-gradient(135deg, rgba(255,255,255,.96), rgba(255,250,241,.98)),
        #fffaf2;
      padding: 38px 48px;
      box-shadow: 0 30px 90px rgba(55, 48, 39, .16);
    }
    .slide::before {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background:
        linear-gradient(90deg, rgba(32,28,24,.045) 1px, transparent 1px) 0 0 / 56px 56px,
        linear-gradient(180deg, rgba(32,28,24,.035) 1px, transparent 1px) 0 0 / 56px 56px;
      mask-image: linear-gradient(90deg, rgba(0,0,0,.7), transparent 72%);
    }
    .slide-rail {
      position: absolute;
      left: 0;
      top: 0;
      width: 10px;
      height: 100%;
      background: var(--accent);
    }
    .slide-topline {
      position: relative;
      z-index: 1;
      display: flex;
      justify-content: space-between;
      gap: 16px;
      color: #6e6257;
      font-size: 13px;
      letter-spacing: 0;
    }
    h1, h2, h3, p { margin: 0; letter-spacing: 0; }
    h1 {
      position: relative;
      z-index: 1;
      margin-top: 48px;
      max-width: 720px;
      font-size: 52px;
      line-height: 1.1;
      color: #201c18;
    }
    h2 {
      position: relative;
      z-index: 1;
      margin-top: 22px;
      max-width: 860px;
      font-size: 34px;
      line-height: 1.18;
      color: #201c18;
    }
    h3 { font-size: 17px; line-height: 1.35; color: #2f2a24; }
    .lead {
      position: relative;
      z-index: 1;
      margin-top: 18px;
      max-width: 760px;
      color: #61574d;
      font-size: 18px;
      line-height: 1.68;
    }
    .cover-grid { position: relative; z-index: 1; display: grid; grid-template-columns: 1.12fr .88fr; gap: 40px; align-items: end; height: calc(100% - 36px); }
    .cover-meta { margin-top: 30px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; max-width: 720px; }
    .meta-chip, .pill-row span {
      border: 1px solid rgba(47,42,36,.16);
      border-radius: 999px;
      background: rgba(255,255,255,.72);
      padding: 9px 13px;
      color: #5d5349;
      font-size: 13px;
      line-height: 1.25;
    }
    .report-illustration { width: 100%; max-width: 430px; justify-self: end; }
    .svg-paper { fill: #fffdf8; stroke: rgba(32,28,24,.22); stroke-width: 2; }
    .svg-line { fill: rgba(32,28,24,.2); }
    .svg-line.strong { fill: var(--accent); opacity: .85; }
    .svg-accent { fill: var(--accent-soft); stroke: var(--accent); stroke-width: 2; }
    .svg-stroke { fill: none; stroke: var(--accent); stroke-width: 8; stroke-linecap: round; opacity: .88; }
    .svg-mark { fill: var(--accent); }
    .svg-check { fill: none; stroke: #fffaf2; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round; }
    .svg-text { fill: #3d362f; font-size: 18px; font-weight: 700; }
    .pill-row { position: relative; z-index: 1; display: flex; flex-wrap: wrap; gap: 10px; margin-top: 22px; }
    .pill-row span { background: var(--accent-soft); border-color: color-mix(in srgb, var(--accent) 34%, #fff); color: #2f2a24; }
    .two-col { position: relative; z-index: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 24px; }
    .three-col { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 24px; }
    .panel, .mini-card, .metric, .qa-panel {
      border: 1px solid rgba(47,42,36,.16);
      border-radius: 16px;
      background: rgba(255,255,255,.72);
      padding: 18px;
    }
    .panel p, .mini-card p { margin-top: 9px; color: #61574d; font-size: 15px; line-height: 1.6; }
    .report-table { position: relative; z-index: 1; width: 100%; margin-top: 24px; border-collapse: collapse; overflow: hidden; border-radius: 16px; background: rgba(255,255,255,.72); }
    .report-table th, .report-table td { border-bottom: 1px solid rgba(47,42,36,.12); padding: 14px 16px; text-align: left; font-size: 15px; line-height: 1.45; }
    .report-table th { width: 28%; color: #6d5545; background: rgba(255,255,255,.52); font-weight: 700; }
    .report-table td { color: #2f2a24; }
    .metric strong { display: block; margin-top: 10px; color: var(--accent); font-size: 30px; line-height: 1.1; }
    .metric span, .mini-card span, .qa-label { color: #7a6859; font-size: 12px; font-weight: 700; letter-spacing: 0; }
    .metric p { margin-top: 12px; color: #61574d; font-size: 14px; line-height: 1.58; }
    .insight-list { position: relative; z-index: 1; margin: 24px 0 0; padding: 0; list-style: none; counter-reset: insight; display: grid; gap: 13px; }
    .insight-list li {
      counter-increment: insight;
      display: grid;
      grid-template-columns: 40px 1fr;
      gap: 12px;
      align-items: start;
      color: #4f473f;
      font-size: 16px;
      line-height: 1.58;
    }
    .insight-list li::before {
      content: counter(insight, decimal-leading-zero);
      width: 34px;
      height: 34px;
      border-radius: 999px;
      display: inline-grid;
      place-items: center;
      background: var(--accent);
      color: #fffaf2;
      font-size: 12px;
      font-weight: 800;
    }
    .card-grid { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin-top: 24px; }
    .structured-card { padding: 16px; }
    .structured-rows { display: grid; gap: 10px; margin-top: 12px; }
    .structured-row {
      display: grid;
      grid-template-columns: 104px 1fr;
      gap: 12px;
      align-items: start;
      border-top: 1px solid rgba(47,42,36,.1);
      padding-top: 10px;
    }
    .structured-row:first-child { border-top: 0; padding-top: 0; }
    .structured-label {
      color: var(--accent);
      font-size: 12px;
      font-weight: 800;
      line-height: 1.45;
    }
    .structured-value {
      color: #3d362f;
      font-size: 15px;
      line-height: 1.55;
    }
    .qa-grid { position: relative; z-index: 1; display: grid; grid-template-columns: .95fr 1.05fr; gap: 18px; margin-top: 24px; }
    .qa-panel { min-height: 260px; display: flex; flex-direction: column; justify-content: space-between; }
    .qa-text { margin-top: 14px; color: #26211d; font-size: 19px; line-height: 1.56; }
    .qa-panel.answer { background: color-mix(in srgb, var(--accent-soft) 62%, #fff 38%); }
    .qa-grid-brainstorm { grid-template-columns: .86fr 1.14fr; }
    .qa-grid-brainstorm .qa-panel { min-height: 328px; }
    .qa-grid-brainstorm .qa-text { font-size: 17px; line-height: 1.52; }
    .flash-index { position: absolute; right: 38px; bottom: 30px; color: color-mix(in srgb, var(--accent) 32%, #fff 68%); font-size: 58px; line-height: 1; font-weight: 800; }
    .footer-note { position: absolute; left: 48px; right: 48px; bottom: 26px; color: #8a7d70; font-size: 12px; line-height: 1.45; z-index: 1; }
    @media (max-width: 860px) {
      main { width: min(100vw - 20px, 720px); padding-top: 16px; }
      .slide { min-height: auto; aspect-ratio: auto; padding: 26px; border-radius: 16px; }
      .slide-rail { width: 7px; }
      .cover-grid, .two-col, .three-col, .qa-grid, .card-grid { grid-template-columns: 1fr; }
      h1 { margin-top: 34px; font-size: 34px; }
      h2 { font-size: 27px; }
      .report-illustration { max-width: 320px; justify-self: start; }
      .footer-note { position: static; margin-top: 24px; }
      .insight-list li { grid-template-columns: 34px 1fr; font-size: 15px; }
      .structured-row { grid-template-columns: 1fr; gap: 4px; }
    }
    @media print {
      @page { size: landscape; margin: 0; }
      body { background: #fff; }
      main { width: 100%; padding: 0; }
      .deck { gap: 0; }
      .slide { width: 100vw; min-height: 100vh; border: 0; border-radius: 0; box-shadow: none; break-after: page; }
    }
  `;
}

function buildInfoSlide(record: ConversationRecord, profile: ReportProfile) {
  return buildSlideShell({
    title: "基本信息",
    kicker: `${record.sceneName} · ${record.reportType}`,
    body: buildTable(profile.infoRows.map(([label, resolver]) => [label, resolver(record)])),
  });
}

function buildInputSlide(record: ConversationRecord) {
  const { manualInputs, uploadedFiles } = buildInputSnapshot(record);
  const manualInputList = manualInputs.length > 0
    ? manualInputs.map((material) => `
      <article class="panel">
        <h3>${escapeHtml(material.label)}</h3>
        <p>${escapeHtml(compact(getManualInputText(material), 180))}</p>
      </article>
    `).join("")
    : `<article class="panel"><h3>用户输入文字</h3><p>本次报告没有手填文字输入。</p></article>`;
  const uploadedFileList = uploadedFiles.length > 0
    ? uploadedFiles.map((material) => `
      <article class="panel">
        <h3>${escapeHtml(material.label)}</h3>
        <p>${escapeHtml(material.fileName)}</p>
      </article>
    `).join("")
    : `<article class="panel"><h3>上传文件</h3><p>本次报告没有上传文件。</p></article>`;

  return buildSlideShell({
    title: "输入快照",
    kicker: `${record.sceneName} · 资料范围`,
    body: `
      <p class="lead">仅保留手填文字摘要和上传文件名称；不展开完整对话，也不展开上传材料正文。</p>
      <div class="two-col">
        <div>
          <h3>用户输入文字</h3>
          <div class="card-grid">${manualInputList}</div>
        </div>
        <div>
          <h3>上传文件</h3>
          <div class="card-grid">${uploadedFileList}</div>
        </div>
      </div>
    `,
  });
}

function buildMetricsSlide(record: ConversationRecord, profile: ReportProfile) {
  const metrics = record.reportMetrics
    .map((metric) => `
      <article class="metric">
        <span>${escapeHtml(metric.label)}</span>
        <strong>${escapeHtml(metric.value)}</strong>
        <p>${escapeHtml(metric.note)}</p>
      </article>
    `)
    .join("");

  return buildSlideShell({
    title: profile.decisionLabel,
    kicker: `${record.sceneName} · 评估判断`,
    body: `
      <p class="lead">${escapeHtml(record.reportVerdict)}</p>
      <div class="three-col">${metrics}</div>
    `,
  });
}

function buildSectionSlides(record: ConversationRecord) {
  return record.reportSections
    .filter((section) => {
      if (record.sceneId === "interviewing" && section.title === "关键问答记录") {
        return false;
      }
      if (record.sceneId === "brainstorm" && section.title === "风暴过程记录") {
        return false;
      }
      return true;
    })
    .flatMap((section) => {
      const chunks = section.items.length > 4 ? chunkItems(section.items, 4) : [section.items];
      return chunks.map((items, chunkIndex) => buildSlideShell({
        title: chunks.length > 1 ? `${section.title} ${chunkIndex + 1}/${chunks.length}` : section.title,
        kicker: `${record.sceneName} · ${record.reportType}`,
        body: buildCardItems(items),
      }));
    })
    .join("");
}

function buildConversationFlashcardSlides(record: ConversationRecord) {
  if (record.sceneId !== "interviewing" && record.sceneId !== "brainstorm") {
    return "";
  }
  const qaPairs = buildQaPairs(record);
  const isBrainstorm = record.sceneId === "brainstorm";
  const cardTitle = isBrainstorm ? "观点交锋卡" : "访谈闪卡";
  const kicker = isBrainstorm ? "产品风暴闪卡" : "访谈闪卡";
  const leftLabel = isBrainstorm ? "用户议题" : "改写后的提问";
  const rightLabel = isBrainstorm ? `${record.roleName}专家观点` : `${record.roleName}观点提炼`;

  if (qaPairs.length === 0) {
    return buildSlideShell({
      title: cardTitle,
      kicker: `${record.sceneName} · ${kicker}`,
      body: `<p class="lead">本次对话还没有形成可展示的问题意图与观点提炼。</p>`,
    });
  }

  return qaPairs.map((pair, index) => buildSlideShell({
    title: `${cardTitle} ${index + 1}`,
    kicker: `${record.sceneName} · ${pair.timestamp || "未记录时间"}`,
    body: `
      <div class="qa-grid ${isBrainstorm ? "qa-grid-brainstorm" : ""}">
        <article class="qa-panel">
          <div>
            <div class="qa-label">${escapeHtml(leftLabel)}</div>
            <p class="qa-text">${escapeHtml(pair.question)}</p>
          </div>
        </article>
        <article class="qa-panel answer">
          <div>
            <div class="qa-label">${escapeHtml(rightLabel)}</div>
            <p class="qa-text">${escapeHtml(pair.answer)}</p>
          </div>
        </article>
      </div>
      <div class="flash-index">${String(index + 1).padStart(2, "0")}</div>
    `,
  })).join("");
}

function buildUsageSlide(record: ConversationRecord) {
  const suggestions: Record<SceneKey, string[]> = {
    interview: [
      "面试后两小时内补全关键题目的理想回答，进入个人题库。",
      "把薄弱项转成下一轮模拟计划，不把报告当作录用结论。",
      "归档时关联本次简历版本和岗位 JD。",
    ],
    interviewing: [
      "访谈后 24 小时内让访谈对象确认事实、语气和引用边界。",
      "把结构化问答拆成可引用观点、待验证假设和下一轮验证清单。",
      "归档时关联完整对话记录，但报告正文只保留沉淀后的知识资产。",
    ],
    briefing: [
      "把被汇报对象的异议转成下一版材料的修改清单。",
      "区分方案问题和表达问题，避免只美化 PPT。",
      "归档时保留方案版本、被汇报对象、补充材料清单和下次汇报目标。",
    ],
    brainstorm: [
      "把可决策结论和待验证假设分开处理。",
      "进入执行前必须定义最小验证成本、负责人和时间。",
      "被否决方向也要保留原因，避免团队重复论证。",
    ],
  };

  return buildSlideShell({
    title: "归档与使用建议",
    kicker: `${record.sceneName} · 使用说明`,
    body: buildNumberedItems(suggestions[record.sceneId]),
  });
}

export function buildReportHtml(record: ConversationRecord) {
  const normalizedRecord: ConversationRecord = {
    ...record,
    ...buildSceneReportDraft({
      sceneId: record.sceneId,
      roleName: record.roleName,
      turns: record.turns,
      materials: record.materials,
    }),
  };
  record = normalizedRecord;
  const profile = reportProfiles[record.sceneId];
  const materials = record.materials.map((material) => getMaterialDisplayName(material));
  const materialChips = materials.length > 0 ? materials : ["未提供材料"];

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(record.title)} - ${escapeHtml(record.reportType)}</title>
  <style>
    ${buildBaseStyle()}
  </style>
</head>
<body>
  <main style="--accent: ${profile.accent}; --accent-soft: ${profile.softAccent};">
    <div class="deck">
      <section class="slide">
        <div class="slide-rail"></div>
        <header class="slide-topline">
          <span>觅谈 MirrorTalk</span>
          <span>${escapeHtml(record.sceneName)} · ${escapeHtml(record.startedAt)}</span>
        </header>
        <div class="cover-grid">
          <div>
            <h1>${escapeHtml(record.title)}</h1>
            <p class="lead">${escapeHtml(profile.subtitle)}</p>
            <div class="cover-meta">
              <span class="meta-chip">${escapeHtml(record.reportType)}</span>
              <span class="meta-chip">${escapeHtml(profile.decisionLabel)}：${escapeHtml(record.reportMetrics[0]?.value || "待判断")}</span>
              <span class="meta-chip">角色：${escapeHtml(record.roleName)}</span>
              <span class="meta-chip">受众：${escapeHtml(profile.audience)}</span>
            </div>
            ${buildInlineList(materialChips)}
          </div>
          ${buildReportIllustration(record.sceneId)}
        </div>
      </section>
      ${buildInfoSlide(record, profile)}
      ${buildInputSlide(record)}
      ${buildMetricsSlide(record, profile)}
      ${buildConversationFlashcardSlides(record)}
      ${buildSectionSlides(record)}
      ${buildUsageSlide(record)}
    </div>
  </main>
</body>
</html>`;
}

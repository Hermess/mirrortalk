import { ConversationTurn, RoleProfile, SceneKey, SceneMaterial } from "@/store/app-store";

const MAX_MATERIALS_IN_MEMORY = 6;
const MAX_MATERIAL_CHUNKS = 10;
const MATERIAL_CHUNK_SIZE = 520;
const MATERIAL_CHUNK_OVERLAP = 80;

function compact(value: string, limit = 220) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  return `${normalized.slice(0, limit)}...`;
}

function normalizeMarkdown(value: string) {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function chunkLongParagraph(paragraph: string) {
  const chunks: string[] = [];
  let offset = 0;
  while (offset < paragraph.length) {
    const chunk = paragraph.slice(offset, offset + MATERIAL_CHUNK_SIZE).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    if (offset + MATERIAL_CHUNK_SIZE >= paragraph.length) {
      break;
    }
    offset += MATERIAL_CHUNK_SIZE - MATERIAL_CHUNK_OVERLAP;
  }
  return chunks;
}

function splitMaterialChunks(value: string) {
  const normalized = normalizeMarkdown(value);
  if (!normalized) {
    return [];
  }

  const paragraphs = normalized
    .split(/\n{2,}|(?=\n?第\s*\d+\s*(?:页|章|部分|节)\b)/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs.length > 0 ? paragraphs : [normalized]) {
    if (paragraph.length > MATERIAL_CHUNK_SIZE) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      chunks.push(...chunkLongParagraph(paragraph));
      continue;
    }

    const next = current ? `${current}\n${paragraph}` : paragraph;
    if (next.length <= MATERIAL_CHUNK_SIZE) {
      current = next;
      continue;
    }

    if (current) {
      chunks.push(current);
    }
    current = paragraph;
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

function describeMaterialKind(material: SceneMaterial) {
  if (material.inputType === "text") {
    return "用户填写文本";
  }

  const extension = (material.fileType || material.fileName.split(".").pop() || "").toLowerCase();
  if (["doc", "docx", "pdf"].includes(extension)) {
    return "文档材料";
  }
  if (["ppt", "pptx", "key"].includes(extension)) {
    return "演示材料";
  }
  if (["xls", "xlsx", "csv"].includes(extension)) {
    return "表格材料";
  }
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(extension)) {
    return "图片材料";
  }
  if (["mp3", "wav", "m4a", "aac", "flac"].includes(extension)) {
    return "音频材料";
  }
  if (["mp4", "mov", "mkv", "webm"].includes(extension)) {
    return "视频材料";
  }
  return extension ? `${extension.toUpperCase()} 材料` : "文件材料";
}

function sceneGoal(sceneId: SceneKey) {
  if (sceneId === "interview") {
    return "角色是结构化面试官，用户是候选人；面试官根据简历与岗位要求追问证据、指标、取舍和岗位匹配度，角色风格只是外壳，评估职责优先。每轮提问必须对应 JD 能力矩阵，不得脱离评估目标发表个人观点。";
  }
  if (sceneId === "interviewing") {
    return "用户是主持人/采访者，角色是被访谈对象；角色必须用第一视角直接回答主持人的问题。";
  }
  if (sceneId === "briefing") {
    return "用户是汇报人，角色是被汇报的领导或客户；角色点评、追问、表达认可或担忧。";
  }
  return "用户提出想法，角色是共同参加讨论的产品咨询专家；角色发散、质疑并收敛成可执行动作。";
}

function materialLines(materials: SceneMaterial[]) {
  if (materials.length === 0) {
    return ["- 暂无已确认材料。"];
  }

  return materials.slice(0, MAX_MATERIALS_IN_MEMORY).map((material, index) => {
    const content = material.summary || material.content || "";
    return `- M${index + 1} ${material.label}: ${material.fileName}${content ? ` | 摘要: ${compact(content, 180)}` : ""}`;
  });
}

function materialMemoryBlocks(materials: SceneMaterial[]) {
  if (materials.length === 0) {
    return ["- 暂无可压缩材料。"];
  }

  const lines: string[] = [];
  let chunkBudget = MAX_MATERIAL_CHUNKS;
  materials.slice(0, MAX_MATERIALS_IN_MEMORY).forEach((material, materialIndex) => {
    const materialId = `M${materialIndex + 1}`;
    const sourceText = material.content || material.summary || "";
    const chunks = splitMaterialChunks(sourceText).slice(0, Math.max(0, chunkBudget));
    chunkBudget -= chunks.length;

    lines.push(`### ${materialId} ${material.label} - ${material.fileName}`);
    lines.push(`- 材料类型: ${describeMaterialKind(material)}`);
    lines.push(`- 解析状态: ${material.status === "ready" ? "已解析" : material.status}`);
    lines.push(`- 材料摘要: ${compact(material.summary || sourceText, 260) || "暂无摘要"}`);

    if (chunks.length > 0) {
      lines.push("- 可引用切片:");
      chunks.forEach((chunk, chunkIndex) => {
        lines.push(`  - [${materialId}-C${chunkIndex + 1}] ${compact(chunk, MATERIAL_CHUNK_SIZE)}`);
      });
    } else if (material.status === "ready") {
      lines.push("- 可引用切片: 暂未抽取到正文，只能引用文件名和摘要；不要假设正文内容。");
    } else {
      lines.push("- 可引用切片: 材料仍在处理或解析失败，回复时不要假设正文内容。");
    }

    lines.push("");
  });

  if (chunkBudget <= 0) {
    lines.push("- 注: 材料切片已达到本轮上下文预算，后续回复优先引用最靠前的关键材料。");
  }

  return lines.filter((line, index, all) => line !== "" || all[index - 1] !== "");
}

function turnLines(turns: ConversationTurn[]) {
  if (turns.length === 0) {
    return ["- 暂无历史轮次。"];
  }

  return turns.slice(-8).map((turn, index) => {
    const speaker = turn.speaker === "user" ? "用户" : "角色";
    return `- ${index + 1}. ${speaker}: ${compact(turn.transcript, 260)}`;
  });
}

function knownFacts(turns: ConversationTurn[], currentTranscript: string) {
  const userTexts = [
    ...turns.filter((turn) => turn.speaker === "user").map((turn) => turn.transcript),
    currentTranscript,
  ].map((text) => compact(text, 180)).filter(Boolean);

  if (userTexts.length === 0) {
    return ["- 用户尚未提供明确事实。"];
  }

  return userTexts.slice(-5).map((text) => `- 用户已提出/确认: ${text}`);
}

export function buildSessionMemoryMarkdown({
  sceneId,
  sceneName,
  role,
  materials,
  turns,
  currentTranscript,
}: {
  sceneId: SceneKey;
  sceneName: string;
  role: RoleProfile;
  materials: SceneMaterial[];
  turns: ConversationTurn[];
  currentTranscript: string;
}) {
  return [
    "# MirrorTalk 本轮访问记忆",
    "",
    "## 场景与角色",
    `- 场景: ${sceneName}`,
    `- 场景目标: ${sceneGoal(sceneId)}`,
    `- 当前角色: ${role.name}`,
    `- 角色风格: ${role.style || "未配置"}`,
    `- 角色能力: ${role.skills.join("、") || "未配置"}`,
    "",
    "## 材料索引",
    ...materialLines(materials),
    "",
    "## 材料压缩上下文",
    ...materialMemoryBlocks(materials),
    "",
    "## 已发生对话压缩",
    ...turnLines(turns),
    "",
    "## 已确认信息",
    ...knownFacts(turns, currentTranscript),
    "",
    "## 本轮用户输入",
    `- ${compact(currentTranscript, 600) || "空"}`,
    "",
    "## 上下文优先级",
    "- 第一优先级: 本轮用户输入，必须直接回应。",
    "- 第二优先级: 与本轮问题相关的材料切片，引用时优先用切片事实，不要编造材料外信息。",
    "- 第三优先级: 已发生对话压缩，用来避免重复和保持连续追问。",
    "- 如果材料、历史与本轮输入冲突，以本轮输入为准，并用一句话澄清冲突。",
    "",
    "## 回复约束",
    "- 必须直接回答本轮用户输入，不要回到旧问题。",
    "- 如果上一轮已经表达过同一观点，本轮必须推进新信息或提出更具体追问。",
    "- 保持角色第一视角，但不要自我介绍，不要说正在扮演角色。",
    "- 面试场景必须保持结构化评估者立场，不能用角色个人宣言替代 JD 能力追问。",
    "- 面试场景每轮提问必须对应 JD 能力矩阵；连续两轮未覆盖 JD 核心能力时，应主动回到数据治理、跨团队推进、指标体系或失败复盘。",
  ].join("\n");
}

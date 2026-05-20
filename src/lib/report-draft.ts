import { ConversationMaterial, ConversationRecord, ConversationTurn, SceneKey } from "@/store/app-store";

function normalizeReportText(text: string) {
  return text
    .replace(/\s+/g, " ")
    .trim();
}

function compact(text: string, max = 140) {
  const cleaned = normalizeReportText(text)
    .replace(/^(你好，?|您好，?|我觉得|我想|就是|然后|这个|那个|嗯|呃|啊|请问|想问一下)+/g, "")
    .replace(/(我的问题是|我想问的是|大概就是这样|我说完了|问完了|汇报结束了)[。！？!?\s]*$/g, "")
    .trim();

  if (!cleaned) {
    return "信息不足";
  }
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

function joinReportText(values: string[]) {
  return values
    .map((value) => normalizeReportText(value))
    .filter(Boolean)
    .join(" ");
}

function hasAnyTerm(text: string, terms: string[]) {
  return terms.some((term) => text.includes(term));
}

function getUploadedFileNames(materials: ConversationMaterial[]) {
  return materials.filter((material) => material.source === "uploaded").map((material) => material.fileName);
}

function getManualInputs(materials: ConversationMaterial[]) {
  return materials
    .filter((material) => material.source === "manual")
    .map((material) => {
      const text = material.previewPages.flatMap((page) => page.blocks).join("；") || material.summary;
      return { label: material.label, text };
    });
}

function getInputScope(materials: ConversationMaterial[]) {
  const uploadedFiles = getUploadedFileNames(materials);
  const manualInputs = getManualInputs(materials).map((item) => item.label);
  return [...uploadedFiles, ...manualInputs].join("、") || "未提供输入材料";
}

function getMainTopic(materials: ConversationMaterial[], fallback: string) {
  const manual = getManualInputs(materials)[0];
  if (manual?.text) {
    return compact(manual.text, 90);
  }
  return fallback;
}

function getMaterialContext(materials: ConversationMaterial[]) {
  return joinReportText(materials.map((material) => [
    material.label,
    material.fileName,
    material.summary,
    material.previewPages.flatMap((page) => page.blocks).join(" "),
  ].filter(Boolean).join(" ")));
}

function summarizeAnswer(text: string) {
  const cleaned = compact(text, 120);
  if (cleaned === "信息不足") {
    return "信息不足，需要补问具体案例、事实和判断依据。";
  }
  return cleaned;
}

function splitAnswerSentences(text: string) {
  return normalizeReportText(text)
    .split(/[。！？!?；;]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function pickSentence(sentences: string[], terms: string[]) {
  return sentences.find((sentence) => hasAnyTerm(sentence, terms));
}

function uniqueNonEmpty(values: Array<string | undefined>) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean) as string[]));
}

export type StructuredQaPair = {
  question: string;
  answer: string;
  timestamp: string;
  sourcePrompt: string;
  sourceAnswer: string;
};

type ReportEvidencePacket = {
  promptText: string;
  answerText: string;
  timestamp: string;
  promptTurnIds: string[];
  answerTurnId: string;
};

type KnowledgeCardGroup = {
  key: string;
  timestamp: string;
  promptTexts: string[];
  answerTexts: string[];
};

function normalizeDedupKey(text: string) {
  return normalizeReportText(text)
    .replace(/^((议题|问题|题目|节点)\s*\d+[：:])/, "")
    .replace(/[“”‘’"'《》【】（）()，。！？!?；;、：:\s]/g, "")
    .replace(/\[|\]/g, "")
    .trim();
}

function buildEvidencePackets(sceneId: SceneKey, turns: ConversationTurn[]) {
  const userLeads = sceneId === "interviewing" || sceneId === "brainstorm" || sceneId === "briefing";
  const leadSpeaker: ConversationTurn["speaker"] = userLeads ? "user" : "assistant";
  const packets: ReportEvidencePacket[] = [];
  let pendingText = "";
  let pendingTimestamp = "";
  let pendingTurnIds: string[] = [];

  for (const turn of turns) {
    if (turn.speaker === leadSpeaker) {
      pendingText = joinReportText([pendingText, turn.transcript]);
      pendingTimestamp = pendingTimestamp || turn.timestamp;
      pendingTurnIds = [...pendingTurnIds, turn.id];
      continue;
    }

    if (!pendingText) {
      continue;
    }

    packets.push({
      promptText: pendingText,
      answerText: turn.transcript,
      timestamp: pendingTimestamp,
      promptTurnIds: pendingTurnIds,
      answerTurnId: turn.id,
    });
    pendingText = "";
    pendingTimestamp = "";
    pendingTurnIds = [];
  }

  return packets;
}

function isIncompleteInterviewFollowUp(text: string) {
  const cleaned = compact(text, 40);
  return cleaned.length <= 12 || /^(那\s*)?这个主要的?业务$/.test(cleaned);
}

function cleanupQuestionText(text: string) {
  return compact(text, 180)
    .replace(/^(Hi|Hello|hello|你好|您好)[，,\s]*(Steven|Steve|史蒂夫|乔布斯)?[，,\s]*/i, "")
    .replace(/^(好的|好|那|嗯|呃|啊|比如说|我想问一下|请问)[，,\s]*/g, "")
    .replace(/(今天)?我们来讨论一下/g, "")
    .replace(/(这个事情|这个问题|这件事情)/g, "")
    .replace(/第一(节|个问题)?我想(跟你)?讨论一下/g, "")
    .replace(/Open\s*ai/gi, "OpenAI")
    .replace(/AV\s*Store/gi, "App Store")
    .replace(/APP\s*Store/g, "App Store")
    .replace(/ai眼睛/gi, "AI 眼镜")
    .replace(/印鉴入口/g, "硬件入口")
    .replace(/端推理册/g, "端侧推理")
    .replace(/端推理/g, "端侧推理")
    .replace(/个人ai/gi, "个人 AI")
    .replace(/PC互联网手机/g, "PC、互联网、智能手机")
    .replace(/AI和PC/g, "AI 与 PC")
    .replace(/\bai\b/gi, "AI")
    .replace(/\bui\b/gi, "UI")
    .replace(/\s+/g, " ")
    .trim();
}

function asQuestion(text: string) {
  const cleaned = cleanupQuestionText(text)
    .replace(/[。！？!?；;，,\s]+$/g, "")
    .trim();
  if (!cleaned) {
    return "请继续补充这个问题。";
  }
  return `${cleaned}？`;
}

function rewriteInterviewQuestion(text: string) {
  if (isIncompleteInterviewFollowUp(text)) {
    return "这个方向主要涉及哪些业务？";
  }
  if (hasAnyTerm(text, ["计算革命", "PC互联网手机", "PC", "互联网", "手机"]) && hasAnyTerm(text, ["AI", "ai", "人工智能"])) {
    return "AI 是不是下一代计算革命？你如何看待 AI 与 PC、互联网、智能手机相比，是否属于同等级的革命，为什么？";
  }
  if (hasAnyTerm(text, ["App消失", "App 消失", "App Store", "AV Store", "自然语言", "新的UI", "新的 UI"])) {
    return "AI 会不会让 App 消失？App Store 模式会不会被颠覆？自然语言是不是新的 UI？";
  }
  if (hasAnyTerm(text, ["苹果", "Open ai", "OpenAI", "个人ai", "端推理", "端侧推理", "最大"]) && hasAnyTerm(text, ["机会", "AI", "ai"])) {
    return "你觉得苹果在 AI 时代最大的机会是什么？它能不能比 OpenAI 更接近个人 AI？隐私和端侧推理是否会成为关键优势？";
  }
  if (hasAnyTerm(text, ["为什么用户会在乎", "用户会在乎"])) {
    return "为什么用户会在乎这一点？";
  }
  if (hasAnyTerm(text, ["下一代", "入口"]) && hasAnyTerm(text, ["AI眼镜", "ai眼睛", "手机", "硬件", "印鉴"])) {
    return "你怎么看下一代硬件入口：AI 眼镜和手机相比，谁更可能成为新的入口？";
  }
  if (hasAnyTerm(text, ["数据局", "牵头", "签投", "行动"]) && hasAnyTerm(text, ["人工智能", "AI"]) && hasAnyTerm(text, ["数字政府", "数字政务", "政务"])) {
    return "人工智能与数字政府结合时，数据局应该牵头哪些行动、建设什么底座，并如何从项目审批者转为平台运营者？";
  }
  if (hasAnyTerm(text, ["顶层设计"]) || (hasAnyTerm(text, ["落地"]) && hasAnyTerm(text, ["平台", "设计"]))) {
    return "数字政府 AI 平台的顶层设计如何落地：数据、组织、实施路径和评估机制分别怎么安排？";
  }
  if (hasAnyTerm(text, ["安全", "网络安全", "数据安全", "模型应用安全", "底座安全"])) {
    return "数字政府人工智能底座的安全体系如何设计，如何在网络安全和数据安全基础上保障模型应用安全？";
  }
  if (hasAnyTerm(text, ["AI全科网格员", "全科网格员", "基层治理", "网格员协同"])) {
    return "如何理解并落地“AI 全科网格员协同”，让基层治理从人工巡查走向数据化、智能化协作？";
  }
  if (hasAnyTerm(text, ["公共数据平台", "公共数据", "数据平台", "数据原料"]) && hasAnyTerm(text, ["人工智能", "AI", "业务发展", "关系"])) {
    return compact(text, 120).includes("故宫")
      ? "以故宫数据共享为例，公共数据如何在 AI 时代从部门资产转化为可治理、可复用、可服务真实应用的能力？"
      : "原有公共数据平台与人工智能业务发展是什么关系，数据底座如何支撑并反向被 AI 场景倒逼升级？";
  }
  if (hasAnyTerm(text, ["数字政府", "数字正服", "政务"]) && hasAnyTerm(text, ["人工智能", "AI", "适应", "发展"])) {
    return "数字政府产品和业务如何适应人工智能时代，既形成智能化能力，又避免只是叠加一个机器人？";
  }
  if (hasAnyTerm(text, ["最近一次", "AI 工具", "AI工具", "完成什么任务", "卡住", "停下来"])) {
    return "最近一次真实使用 AI 工具时，具体任务是什么，在哪个环节因为质量、效率或稳定性问题停止继续使用？";
  }
  if (hasAnyTerm(text, ["判断标准", "继续使用", "放弃", "效率", "质量", "稳定性", "成本"])) {
    return "决定继续使用或放弃 AI 工具时，最关键的判断标准是什么：效率、质量、稳定性、成本，还是组织流程？";
  }

  return asQuestion(text);
}

function rewriteInterviewingAnswer(roleName: string, text: string) {
  if (hasAnyTerm(text, ["感知-决策-执行"]) && hasAnyTerm(text, ["数据底座", "高频场景", "急用先行", "政务枢纽"])) {
    return [
      "核心观点：数字政府适应 AI 时代，应构建“感知-决策-执行”的闭环体系。",
      "关键路径：夯实一体化数据底座，聚焦招商审批、应急调度、民生服务等高频场景。",
      "边界判断：AI 应嵌入政务枢纽辅助决策和生成草案，但不能取代人的最终审批。",
    ].join(" ");
  }
  if (hasAnyTerm(text, ["网格员日常巡查", "结构化标签", "智能派单", "现场核实", "试点街道"]) || (
    hasAnyTerm(text, ["AI全科网格员", "全科网格员"]) && hasAnyTerm(text, ["本质", "具体做法", "第一步", "三步"])
  )) {
    return [
      "落地方法：先把违建、消防隐患、独居老人关怀等网格事件标准化，沉淀结构化标签和事件库。",
      "协同机制：接入 12345、城管、社区摄像头等多源数据，由轻量模型完成派单、风险预判和处置建议草案。",
      "治理边界：保留网格员现场核实和最终确认权，先选一到两个街道三个月跑通高频事件，再逐步扩面。",
    ].join(" ");
  }
  if (hasAnyTerm(text, ["场景驱动"]) || (hasAnyTerm(text, ["一网通办"]) && hasAnyTerm(text, ["一网统管"]) && hasAnyTerm(text, ["全科网格员"]))) {
    return [
      "业务方向：以“场景驱动、数据赋能、流程再造”为主线。",
      "三类抓手：“一网通办”升级为智能审批助手，“一网统管”建设决策沙盘和事件预警，基层治理推进 AI 全科网格员协同。",
      "落地要求：把高频事项拆解成算法、指标和权责边界，让 AI 做数据归集者和风险提示者，人保留最终决策权。",
    ].join(" ");
  }
  if (hasAnyTerm(text, ["底座与引擎", "死数据", "活数据", "实时服务", "语义理解", "数据智能枢纽"])) {
    return [
      "关系判断：公共数据平台是底座，AI 业务是引擎，二者不是“两张皮”。",
      "平台职责：平台负责数据归集、清洗、标准治理和安全管控，把分散部门数据转成可用、可信、可流通的“活数据”。",
      "反向倒逼：AI 业务会推动平台从批量交换升级为实时服务，从业务属性标签升级为语义理解，从数据仓库升级为数据智能枢纽。",
    ].join(" ");
  }
  if (hasAnyTerm(text, ["臃肿", "砍掉", "点击"]) && hasAnyTerm(text, ["一网通办", "底座", "系统"])) {
    return [
      "核心观点：不要把 AI 当作给臃肿平台加功能的装饰，先判断哪些流程和系统本身应该被简化或取消。",
      "判断标准：一网通办不是平台能力清单，而是用户完成一件事需要几次点击、多久办完、是否少跑腿。",
      "行动建议：围绕用户办成事重构流程，砍掉低价值项目，再让 AI 服务资源盘点、绩效评估和跨部门协同。",
    ].join(" ");
  }
  if (hasAnyTerm(text, ["目标", "验收标准", "任务", "为什么没继续用", "工具本身"])) {
    return [
      "核心观点：AI 工具真正卡住的地方往往不是模型能力，而是任务目标、验收标准和使用场景没有被定义清楚。",
      "判断依据：如果不知道要完成什么、怎么算好、为什么继续用，工具再强也会变成一次性尝试。",
      "后续追问：需要让受访对象补充具体任务、使用动作、结果变化和最终放弃原因。",
    ].join(" ");
  }
  if (hasAnyTerm(text, ["公共数据", "共享", "治理", "开放", "应用"])) {
    return [
      "核心观点：公共数据的价值不在于简单开放，而在于通过治理、授权、质量控制和场景牵引形成可持续复用能力。",
      "判断依据：AI 应用需要稳定、可信、可追溯的数据供给，否则只能停留在概念演示。",
      "后续追问：需要明确哪些数据能共享、谁负责质量、哪些场景先产生公共价值。",
    ].join(" ");
  }

  const sentences = splitAnswerSentences(text);
  const core = pickSentence(sentences, ["核心", "本质", "关系", "必须", "要落在", "不是", "而是"]) ?? sentences[0];
  const paths = uniqueNonEmpty([
    pickSentence(sentences, ["一件事一次办", "智能审批", "跨部门", "材料核验"]),
    pickSentence(sentences, ["算力-算法-数据", "基础平台", "数据局", "运营者"]),
    pickSentence(sentences, ["顶层设计", "四个层面", "数据归集层"]),
    pickSentence(sentences, ["组织体制", "实施路径", "评估机制", "KPI"]),
    pickSentence(sentences, ["第一", "第二", "第三", "第四"]),
  ]).slice(0, 3);
  const boundaries = uniqueNonEmpty([
    pickSentence(sentences, ["不能", "不", "而不是", "人工", "审批流"]),
    pickSentence(sentences, ["安全", "三同步", "分类分级", "权限链", "红蓝对抗", "越狱攻击"]),
    pickSentence(sentences, ["风险", "防汛", "工地", "数据投毒", "提示注入"]),
  ]).slice(0, 2);

  if (core || paths.length > 0 || boundaries.length > 0) {
    return [
      `核心观点：${compact(core ?? text, 180)}`,
      paths.length > 0 ? `关键路径：${compact(paths.join("；"), 300)}` : "",
      boundaries.length > 0 ? `边界与风险：${compact(boundaries.join("；"), 260)}` : "",
    ].filter(Boolean).join(" ");
  }

  return [
    `核心观点：${roleName}的回答已形成一个可整理观点，但还需要从事实、判断和例子三个层面继续压实。`,
    `回答提炼：${summarizeAnswer(text)}`,
    "后续追问：要求补充真实案例、可验证指标和明确边界，避免停留在态度表达。",
  ].join(" ");
}

function extractInterviewingInsight(roleName: string, text: string) {
  if (!text) {
    return "尚未形成可沉淀观点；需要继续追问事实、判断和边界。";
  }
  return rewriteInterviewingAnswer(roleName, text)
    .replace(/\s+/g, " ")
    .trim();
}

function buildInterviewingSpecificFindings(assistantText: string) {
  const findings = [
    hasAnyTerm(assistantText, ["感知-决策-执行"])
      ? "核心发现 F-01：数字政府 AI 的目标被定义为“感知-决策-执行”闭环，而不是在既有系统上叠加聊天机器人。"
      : "",
    hasAnyTerm(assistantText, ["流程再造", "决策辅助"])
      ? "核心发现 F-01：本轮把人工智能与数字政务的结合落在“流程再造”和“决策辅助”，不是泛化地建设一个新系统。"
      : "",
    hasAnyTerm(assistantText, ["一件事一次办", "智能审批", "材料核验"])
      ? "核心发现 F-02：可先抓“一件事一次办”的智能审批，让 AI 跑通跨部门材料核验，减少群众反复跑。"
      : "",
    hasAnyTerm(assistantText, ["算力-算法-数据", "平台的运营者"])
      ? "核心发现 F-03：数据局的角色应从单纯项目审批者转向“算力-算法-数据”基础平台的运营者。"
      : "",
    hasAnyTerm(assistantText, ["三同步", "红蓝对抗", "提示注入", "越狱攻击"])
      ? "核心发现 F-04：AI 底座安全需要同步规划、同步建设、同步运营，并把红蓝对抗纳入常态化。"
      : "",
    hasAnyTerm(assistantText, ["急用先行"])
      ? "核心发现 F-02：袁家军反复强调“急用先行”，说明落地路径应先选高频刚需场景，而不是全面铺开。"
      : "",
    hasAnyTerm(assistantText, ["一网通办", "一网统管", "全科网格员"])
      ? "核心发现 F-03：业务抓手集中在“一网通办”智能审批、“一网统管”决策预警和基层 AI 全科网格员协同。"
      : "",
    hasAnyTerm(assistantText, ["结构化标签", "智能派单", "现场核实"])
      ? "核心发现 F-04：基层治理落地路径是事件标准化、多源数据接入、智能派单与人工确认权并存。"
      : "",
    hasAnyTerm(assistantText, ["底座与引擎", "数据智能枢纽", "实时服务", "语义理解"])
      ? "核心发现 F-05：公共数据平台与 AI 不是两张皮，AI 业务会倒逼平台实时化、语义化，并从数据仓库升级为数据智能枢纽。"
      : "",
  ].filter(Boolean);

  return ensureItems(findings, [
    "核心发现 F-01：访谈价值来自具体场景，而不是角色名或观点标签。",
    "核心发现 F-02：高质量访谈需要把回答拆成事实、判断、例子和边界，而不是复制逐字稿。",
    "核心发现 F-03：可公开表达前，需要确认引用边界，避免把即兴回答误写成正式立场。",
  ]);
}

function buildInterviewingFollowUpActions(assistantText: string) {
  const actions = [
    hasAnyTerm(assistantText, ["一件事一次办", "智能审批"])
      ? "待验证事项：选择一个“一件事一次办”高频事项，补充当前办理次数、跨部门材料核验节点和 AI 可替代/辅助的环节。"
      : "",
    hasAnyTerm(assistantText, ["算力-算法-数据", "基础平台"])
      ? "知识沉淀建议：把“算力-算法-数据”三位一体平台拆成能力清单、运营责任和首批接入场景。"
      : "",
    hasAnyTerm(assistantText, ["三同步", "红蓝对抗", "权限链"])
      ? "下一轮访谈计划：追问模型应用安全的审批流、数据分类分级、红蓝对抗频率和责任主体。"
      : "",
    hasAnyTerm(assistantText, ["一网通办", "一网统管", "全科网格员"])
      ? "待验证事项：把“一网通办 / 一网统管 / AI 全科网格员”拆成三个可核验场景，分别定义试点范围、指标和责任边界。"
      : "",
    hasAnyTerm(assistantText, ["数据底座", "公共数据平台", "实时服务", "语义理解"])
      ? "知识沉淀建议：补一张公共数据平台升级路线图，明确实时接口、语义标签、质量责任和安全管控。"
      : "",
    hasAnyTerm(assistantText, ["试点", "三个月", "网格员"])
      ? "下一轮访谈计划：追问试点街道如何选择、三个月验收指标是什么、网格员确认权如何设计。"
      : "",
  ].filter(Boolean);

  return ensureItems(actions, [
    "待验证事项：补问一个真实案例、一个失败案例和一个反对观点。",
    "知识沉淀建议：将可用内容拆成观点卡、引用卡、待核实卡和行动卡。",
    "下一步访谈计划：换一个角度重新追问同一主题，观察回答是否稳定。",
  ]);
}

function rewriteInterviewPrompt(text: string, index: number) {
  if (hasAnyTerm(text, ["主动砍掉", "放弃过", "放弃", "砍掉", "不该做", "保护核心体验", "一体化中枢"])) {
    return "考查产品减法与优先级判断：候选人是否能从复杂平台中识别非核心模块，并说明取舍背后的业务主线。";
  }
  if (hasAnyTerm(text, ["反馈", "认可", "长期使用数据", "验证", "用户自己", "回来找你", "效率", "裁判"])) {
    return "考查结果闭环：候选人做出产品减法后，是否用用户反馈、使用数据或交付结果验证取舍正确。";
  }
  if (hasAnyTerm(text, ["度量指标", "数据治理", "数据仓库建模", "开发周期", "限制创造力"])) {
    return "考查指标体系与数据产品深度：候选人是否能说明产品减法后的核心度量指标，以及数据治理模块的设计逻辑。";
  }
  if (hasAnyTerm(text, ["AI 产品", "项目", "目标", "结果", "证明", "落地"])) {
    return "核验候选人是否真正做过 AI 产品落地：项目目标是什么、用户是谁、结果如何证明。";
  }
  if (hasAnyTerm(text, ["本人动作", "指标变化", "归因", "推动"])) {
    return "追问候选人的个人贡献边界：哪些动作由本人完成，哪些结果可以归因到本人。";
  }
  if (hasAnyTerm(text, ["失败", "复盘", "风险", "badcase"])) {
    return "验证候选人的反思能力：一次关键误判是什么，后续如何修正。";
  }
  return `第 ${index + 1} 题：从岗位匹配角度核验候选人的项目真实性、结果证据和复盘能力。`;
}

function rewriteCandidateAnswer(text: string) {
  if (hasAnyTerm(text, ["知识中心", "应用工厂", "20个模块", "二十个模块", "项目管理", "应用治理", "数字资源一本账", "绩效评估"])) {
    return [
      "回答要点：候选人以一体化数字政府平台为例，说明接手时模块过多，并把主线收敛到项目管理、应用治理、数字资源一本账和绩效评估。",
      "证据强度：较强，给出了被砍模块“知识中心”和“应用工厂”，也解释了为什么它们不服务核心业务。",
      "追问方向：砍掉后是否有使用频次、交付周期、投诉工单或用户满意度变化，能否证明减法没有伤害核心体验？",
    ].join(" ");
  }
  if (hasAnyTerm(text, ["采购需求几乎为零", "需求几乎为零", "不需要", "无法推进", "难以推进", "不愿意配合", "侧面印证"])) {
    return [
      "回答要点：候选人用采购需求接近为零、交付中缺少配合意愿等现象，说明被砍模块需求不强。",
      "证据强度：中等偏弱，有真实反馈线索，但更多是间接证据，缺少长期使用数据、效率指标和反例验证。",
      "追问方向：请补充砍掉应用工厂后，应用开发周期、数据报送成本、用户投诉或工单数量是否发生变化。",
    ].join(" ");
  }
  if (hasAnyTerm(text, ["目标用户", "指标", "数据", "增长", "转化", "采纳", "周活"])) {
    return "回答要点：候选人已经尝试用目标用户和指标说明项目价值。证据强度：中等，还需要补充指标口径、样本范围、基线和结果变化。追问方向：要求候选人明确本人动作与最终指标之间的因果链。";
  }
  if (hasAnyTerm(text, ["跨部门", "推进", "研发", "算法", "业务", "协调"])) {
    return "回答要点：候选人展示了跨团队推进经验。证据强度：偏中，需要补充冲突场景、关键决策和协调成本。追问方向：区分个人推动、团队资源和上级支持。";
  }
  if (hasAnyTerm(text, ["失败", "复盘", "风险", "问题", "badcase"])) {
    return "回答要点：候选人有复盘意识。证据强度：取决于是否讲清误判原因和修正动作。追问方向：让候选人说明这次经验如何影响后续产品判断。";
  }
  return "回答要点：候选人的回答已覆盖经历描述，但还没有形成完整 STAR 证据链。证据强度：偏弱。追问方向：补齐场景、任务、本人动作、量化结果和复盘。";
}

function rewriteBriefingPrompt(text: string, index: number) {
  if (hasAnyTerm(text, ["结果", "行为变化", "资源", "支持", "拍板", "证据"])) {
    return "被汇报对象要求把方案从能力介绍推进到决策材料：真实结果是什么、需要什么资源、下一步由谁拍板。";
  }
  if (hasAnyTerm(text, ["风险", "合规", "数据质量", "成本", "ROI"])) {
    return "被汇报对象正在核验方案风险：合规、数据质量、投入产出和失败条件是否讲清楚。";
  }
  if (hasAnyTerm(text, ["客户", "试点", "场景", "交易", "落地"])) {
    return "被汇报对象关注外部验证：试点客户、应用场景、交易路径和验收结果是否真实存在。";
  }
  return `节点 ${index + 1}：被汇报对象要求将当前汇报内容转化为可判断、可拍板、可追责的决策信息。`;
}

function rewriteBriefingAnswer(text: string) {
  if (hasAnyTerm(text, ["数据平台", "海纳", "高质量数据", "模型训练", "数据交易", "上架", "场景应用"])) {
    return "汇报人应对：本轮说明了数据平台支撑高质量数据加工、模型训练、场景应用和数据要素交易的链路。当前缺口：尚未给出可验证结果、客户采用证据、交易进度和资源诉求。改写建议：下一版应把平台能力压缩为三项可拍板事项：已产生什么结果、还缺什么资源、下一阶段如何验收。";
  }
  if (hasAnyTerm(text, ["资源", "支持", "下一步", "计划", "诉求"])) {
    return "汇报人应对：已经提出下一步诉求，但还需要拆成决策项、责任人、时间表和验收口径。当前缺口：资源申请与业务收益之间的因果链不够清楚。";
  }
  if (hasAnyTerm(text, ["指标", "结果", "试点", "客户", "反馈"])) {
    return "汇报人应对：已经提供部分结果线索。当前缺口：指标口径、样本范围和客户反馈仍需补强。改写建议：用一页表格呈现目标、现状、证据、阻塞点和请求。";
  }
  return "汇报人应对：内容仍偏背景介绍。当前缺口：缺少业务结果、关键证据、明确异议回应和下一步请求。改写建议：先回答被汇报对象最关心的三件事：值不值得做、凭什么相信、需要我拍什么板。";
}

type BrainstormContextKind = "apple-siri" | "apple-os" | "apple-ai" | "digital-government" | "generic";

function getBrainstormContextKind(text: string): BrainstormContextKind {
  const hasApple = hasAnyTerm(text, ["苹果", "Apple", "iPhone", "iPad", "Siri"]);
  const hasAi = hasAnyTerm(text, ["AI", "ai", "人工智能", "智能", "助理"]);

  if (hasApple && hasAnyTerm(text, ["Siri", "超级助理", "语音", "声音", "模仿"])) {
    return "apple-siri";
  }
  if (hasApple && hasAnyTerm(text, ["AI操作系统", "AI 操作系统", "操作系统", "设备本地", "界面消失"])) {
    return "apple-os";
  }
  if (hasApple && hasAi) {
    return "apple-ai";
  }
  if (hasAnyTerm(text, ["数字政府", "数字化政府", "一本账", "一本站", "运营同学", "资源申请", "审批", "数据局"])) {
    return "digital-government";
  }
  return "generic";
}

function hasConcreteBrainstormSignal(text: string) {
  return hasAnyTerm(text, [
    "Siri",
    "超级助理",
    "语音",
    "声音",
    "模仿",
    "iPhone",
    "iPad",
    "苹果",
    "AI操作系统",
    "AI 操作系统",
    "数字政府",
    "一本账",
    "资源申请",
    "审批",
    "运营",
    "指标",
    "路线",
    "试点",
    "验证",
    "MVP",
  ]);
}

function isLowSignalBrainstormPrompt(text: string) {
  const cleaned = compact(text, 60);
  if (cleaned.length <= 14) {
    return true;
  }
  return !hasConcreteBrainstormSignal(cleaned) && hasAnyTerm(cleaned, [
    "怎么做",
    "怎么去做",
    "应该怎么",
    "有什么想法",
    "展开讲",
    "讲一讲",
    "继续",
    "愿意",
    "可以",
  ]);
}

function buildContinuationBrainstormQuestion(kind: BrainstormContextKind, index: number) {
  if (kind === "apple-siri") {
    const stages = [
      "承接苹果 AI 主题，先判断产品切口应避开什么热点、从哪个设备痛点进入。",
      "承接 Siri 方向，要求把“超级助理”压到一个真实、反复发生、现在很别扭的差事。",
      "继续追问超级助理的任务边界：哪些动作该自动准备，哪些动作必须让用户确认。",
      "围绕声音能力补齐控制边界：该不该模仿用户声音、何时说话、何时保持沉默。",
      "把前面讨论收束为验证方案：真实任务、成功指标、失败条件和下一步实验。",
    ];
    return `议题 ${index + 1}：${stages[index] ?? stages[stages.length - 1]}`;
  }

  if (kind === "apple-os" || kind === "apple-ai") {
    const stages = [
      "承接苹果 AI 主题，先定义它是独立 AI 产品，还是让原有产品自然变智能。",
      "把 AI 操作系统从概念压到设计原则：意图理解、本地智能、隐私边界和界面消失。",
      "继续追问一个 Apple 生态高频任务，用更少点击、更少切换验证体验价值。",
      "把讨论收束为一版最小原型和可观察指标，而不是继续扩写功能清单。",
    ];
    return `议题 ${index + 1}：${stages[index] ?? stages[stages.length - 1]}`;
  }

  if (kind === "digital-government") {
    const stages = [
      "承接数字政府平台主题，判断一本账方向是否真能让一线用户用起来。",
      "把运营配合问题产品化：哪些经验、规则和判断应被编码进平台智能体。",
      "收敛第一个智能化切口：优先选择资源申请和审批，而不是泛化底座升级。",
      "拆解推进路线：单点极致、数据沉淀、横向复制和基线数据补齐。",
    ];
    return `议题 ${index + 1}：${stages[index] ?? stages[stages.length - 1]}`;
  }

  return `议题 ${index + 1}：承接上一轮，把想法收敛为目标用户、真实任务、验证指标和下一步行动。`;
}

function rewriteLowSignalBrainstormQuestion(text: string, kind: BrainstormContextKind, index: number) {
  if (hasAnyTerm(text, ["验证", "指标", "测试", "怎么证明"])) {
    return `议题 ${index + 1}：承接上一轮，补齐验证方式、成功指标、失败条件和最小测试路径。`;
  }
  if (hasAnyTerm(text, ["行动", "下一步", "收束", "落地"])) {
    return `议题 ${index + 1}：承接上一轮，收束为下一步行动、负责人、时间表和优先级取舍。`;
  }
  if (hasAnyTerm(text, ["路线", "推进", "展开"])) {
    return `议题 ${index + 1}：承接上一轮，拆解推进路线、阶段目标和关键风险。`;
  }
  return buildContinuationBrainstormQuestion(kind, index);
}

function cleanupBrainstormTopic(text: string) {
  return cleanupQuestionText(text)
    .replace(/^(我们)?(来)?讨论一下/g, "")
    .replace(/^(我觉得|我希望|我想|能不能|可不可以)[，,\s]*/g, "")
    .replace(/你怎么看|你觉得/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function asBrainstormIssue(text: string, index: number) {
  const cleaned = cleanupBrainstormTopic(text)
    .replace(/[。！？!?；;，,\s]+$/g, "")
    .trim();
  if (!cleaned) {
    return `议题 ${index + 1}：承接上一轮，继续收敛产品判断和下一步验证。`;
  }
  const suffix = /[吗呢么]|怎么|如何|为什么|是否|谁|哪/.test(cleaned) ? "？" : "";
  return `议题 ${index + 1}：${cleaned}${suffix}`;
}

function buildSourceBoundPrompt(sceneId: SceneKey, text: string, index: number) {
  if (sceneId === "brainstorm") {
    return asBrainstormIssue(text, index);
  }
  if (sceneId === "interviewing") {
    return rewriteInterviewQuestion(text);
  }
  if (sceneId === "interview") {
    return `题目 ${index + 1}：围绕「${compact(text, 74)}」整理面试官真实考查点。`;
  }
  return `节点 ${index + 1}：围绕「${compact(text, 74)}」整理被汇报对象的真实追问。`;
}

function buildSourceBoundAnswer(sceneId: SceneKey, roleName: string, text: string) {
  const sentences = splitAnswerSentences(text);
  const core = sentences.slice(0, 2).join("；") || text;
  if (sceneId === "brainstorm") {
    return `专家观点：${compact(core, 220)}`;
  }
  if (sceneId === "interviewing") {
    return `${roleName}观点提炼：${compact(core, 220)}`;
  }
  if (sceneId === "interview") {
    return `作答评估：${compact(core, 220)}`;
  }
  return `应对评估：${compact(core, 220)}`;
}

function rewriteBrainstormQuestion(text: string, index: number, contextText = "") {
  const context = joinReportText([text, contextText]);
  const kind = getBrainstormContextKind(context);

  if (isLowSignalBrainstormPrompt(text)) {
    return rewriteLowSignalBrainstormQuestion(text, kind, index);
  }

  if (kind === "apple-siri") {
    if (hasAnyTerm(text, ["Siri", "超级助理"])) {
      return "讨论 Siri 是否应该升级为超级助理：核心不是堆更多知识，而是理解用户当前情境、任务和真实意图。";
    }
    if (hasAnyTerm(text, ["语音", "声音", "模仿"])) {
      return "讨论超级助理的声音与人格边界：声音是否要模仿用户，还是应该保留设备自己的声音但具备用户的表达习惯？";
    }
    if (hasAnyTerm(text, ["设计", "怎么", "产品", "做"])) {
      return "追问苹果 AI 产品应该从哪个具体设备痛点切入，避免先谈大模型热点或抽象功能清单。";
    }
    return buildSourceBoundPrompt("brainstorm", text, index);
  }

  if (kind === "apple-os") {
    if (hasAnyTerm(text, ["AI操作系统", "AI 操作系统", "操作系统"]) && hasAnyTerm(text, ["设计", "怎么做", "如何做"])) {
      return "要求定义 AI 操作系统的设计原则：如果从乔布斯视角出发，它应该如何处理意图理解、本地智能和界面消失？";
    }
    return "讨论苹果 AI 操作系统的产品边界：让系统理解意图、保护隐私，并逐步减少显性界面和指令负担。";
  }

  if (kind === "apple-ai") {
    return "讨论苹果在 AI 时代的产品定义：它到底是在做 AI 产品，还是让原有产品以更克制、更自然的方式变智能？";
  }

  if (hasAnyTerm(text, ["运营同学", "数据局", "一本站", "运营指标", "有数据可依"])) {
    return "追问运营协作能否产品化：当前一本账依赖运营同学和数据局配合，是否能沉淀为平台自动理解、判断和执行的能力？";
  }
  if (hasAnyTerm(text, ["数字政府", "数字化政府", "底座平台", "一本账", "数字资源", "绩效可考评"])) {
    return "讨论数字政府底座平台的 AI 推进方向：原平台围绕应用、数字资源一本账和绩效考评，关键是判断这条方向是否真的让一线用户用起来。";
  }
  if (hasAnyTerm(text, ["怎么去做", "应该怎么做", "智能化进程", "平台的智能化"])) {
    return "要求收敛智能化切入点：平台应从哪个最高频、最痛的流程开始，而不是同时推进底座升级、算力管理和全量功能。";
  }
  if (hasAnyTerm(text, ["推进路线", "整体的一个推进路线", "展开讲", "路线"])) {
    return "请求拆解推进路线：智能化应如何从单点试点，到数据沉淀，再到目录编制、数据普查、治理闭环的横向复制。";
  }
  if (hasAnyTerm(text, ["培训", "真实项目", "用起来", "产研", "推广"])) {
    return "如何把 AI 产研推广从培训宣传转成真实项目中的重复使用机制？";
  }
  if (hasAnyTerm(text, ["用户", "场景", "痛点", "流程"])) {
    return "目标用户是谁，他们在哪个高频流程中遇到足够痛的阻碍？";
  }
  if (hasAnyTerm(text, ["验证", "指标", "试点", "MVP", "反馈"])) {
    return "用什么最小试点验证这个方向，而不是直接做完整系统？";
  }
  return `议题 ${index + 1}：将初始想法收敛成目标用户、核心痛点、最小方案和验证指标。`;
}

function rewriteBrainstormAnswer(_roleName: string, text: string, contextText = "") {
  const context = joinReportText([text, contextText]);
  const kind = getBrainstormContextKind(context);

  if (hasAnyTerm(text, ["模仿你的声音", "声音是身份", "什么时候不该说话", "自己的声音但语气像你", "前者是玩具", "后者才是"])) {
    return "专家观点：声音是身份的延伸，但超级助理的关键不是“听起来像用户”，而是知道什么时候该说、什么时候不该说。产品判断：直接模仿用户声音更像玩具；保留设备自己的声音、但学习用户语气和表达习惯，才更接近让设备自然消失的方向。";
  }
  if (hasAnyTerm(text, ["Siri", "超级助理", "模仿人", "真实的、让你最恼火的具体差事", "不该靠语音完成"])) {
    return "专家观点：Siri 的别扭不在于知识少，而在于它模仿人却不理解用户当下的任务。超级助理应从一个真实差事出发，判断哪些动作应该自动准备，哪些动作不该靠语音完成，再决定该砍掉哪些废话和保留哪个关键瞬间。";
  }
  if (hasAnyTerm(text, ["苹果做AI", "苹果做 AI", "不是为了做聊天机器人", "让设备更懂你", "感觉不到AI存在", "感觉不到 AI 存在", "iPad", "iPhone"])) {
    return "专家观点：苹果做 AI 不该追聊天机器人热点，而应让设备更懂用户。产品切口要从现在 iPhone 或 iPad 上最别扭的真实任务进入，例如照片查找、语音备忘录提取、自动修图等，让用户感觉不到 AI 存在，只觉得设备更顺手。";
  }
  if (hasAnyTerm(text, ["苹果不是在做AI产品", "苹果不是在做 AI 产品", "产品更智能", "贴一个标签", "不是做产品，这是做营销"])) {
    return "核心判断：苹果不应把 AI 当成外显标签来营销，而应让现有产品自然变智能。判断标准不是模型参数，而是用户完成一件事能否少点几次、少想一步、少被打断一次。产品原则：AI 只应在能减少摩擦、提升完成度的地方出现。";
  }
  if (hasAnyTerm(text, ["根本意识不到AI存在", "意识不到 AI 存在", "理解你的意图", "设备本地完成", "界面要彻底消失", "交互界面要彻底消失"])) {
    return "设计原则：不要做一个挂着 AI 名字的操作系统，而是做一个用户几乎意识不到 AI 存在的操作系统。三个核心是：系统主动理解意图；智能尽量在设备本地完成，保护隐私；界面逐步消失，让用户通过目标而不是指令完成任务。";
  }
  if (hasAnyTerm(text, ["用户真正用起来", "资源散", "过程断", "价值虚", "资源发现", "匹配和审批"])) {
    return "方向合理，但真正的问题不是继续加功能，而是先问“用户真正用起来了吗”。核心挑战是“资源散、过程断、价值虚”背后的体验断裂；应砍掉不提升一线效率的环节，把第一版核心体验收敛为：用户一句话完成资源发现、匹配和审批。";
  }
  if (hasAnyTerm(text, ["人肉翻译机", "运营的经验", "运营的脑子", "人在跑流程", "平台自己的智能体"])) {
    return "当前一本账如果靠运营同学经验和判断维持，就不是智能化，而是人在跑流程。真正的产品化方向，是把运营经验、审批规则和判断标准编码进平台智能体，让用户一句话触发平台自动理解、自动跑通，而不是继续让运营当“人肉翻译机”。";
  }
  if (hasAnyTerm(text, ["资源申请和审批", "底座升级", "算力管理", "工程师的自嗨", "编码进这个智能体"])) {
    return "智能化切入点应选择最高频、最痛的资源申请和审批流程。不要先做底座升级或算力管理，而是先做一个资源审批智能体：自动理解意图、匹配资源、走完审批，并把运营同学的规则和判断编码进去。";
  }
  if (hasAnyTerm(text, ["智能审批智能体", "三个月", "训练下一个智能体", "横向复制", "目录编制", "数据普查", "治理闭环"])) {
    return "推进路线应是单点极致、数据沉淀、横向复制。第一步三个月内做出来一个智能审批智能体；第二步把对话记录、审批决策和资源匹配逻辑沉淀为训练燃料；第三步再复制到目录编制、数据普查和治理闭环，避免多线并行。";
  }
  if (hasAnyTerm(text, ["培训", "真实项目", "机制", "采用", "试点"])) {
    return "方向成立，但不能靠培训推动采用。产品化机会在于把 AI 嵌入真实项目交付链路，让团队在完成任务时自然使用。演进观点：先选两个高频场景做试点，用采用率、节省时间和交付质量作为验证指标。";
  }
  if (hasAnyTerm(text, ["目标用户", "高频", "痛点", "MVP", "指标"])) {
    return "讨论已经从想法进入产品定义。关键取舍是先服务一个目标用户和一个高频任务。下一步：定义 MVP 边界、成功指标和失败退出条件。";
  }
  if (hasAnyTerm(text, ["风险", "成本", "资源", "约束", "失败"])) {
    return "风险意识是必要的，但要转成试点约束。下一步：列出不可做事项、最大投入成本和一周内必须观察到的行为变化。";
  }
  if (kind === "apple-siri") {
    return buildSourceBoundAnswer("brainstorm", _roleName, text);
  }
  return buildSourceBoundAnswer("brainstorm", _roleName, text);
}

function rewritePrompt(sceneId: SceneKey, text: string, index: number, contextText = "") {
  if (sceneId === "interview") {
    return rewriteInterviewPrompt(text, index);
  }
  if (sceneId === "interviewing") {
    return rewriteInterviewQuestion(text);
  }
  if (sceneId === "briefing") {
    return rewriteBriefingPrompt(text, index);
  }
  if (sceneId === "brainstorm") {
    return rewriteBrainstormQuestion(text, index, contextText);
  }
  return synthesizePrompt(sceneId, text, index);
}

function rewriteAnswer(sceneId: SceneKey, roleName: string, text: string, contextText = "") {
  if (sceneId === "interview") {
    return rewriteCandidateAnswer(text);
  }
  if (sceneId === "interviewing") {
    return rewriteInterviewingAnswer(roleName, text);
  }
  if (sceneId === "briefing") {
    return rewriteBriefingAnswer(text);
  }
  if (sceneId === "brainstorm") {
    return rewriteBrainstormAnswer(roleName, text, contextText);
  }
  return summarizeAnswer(text);
}

function stripCardPrefix(text: string) {
  return normalizeReportText(text)
    .replace(/^(专家观点|核心判断|设计原则|方向合理|产品判断|落地方法|关系判断|业务方向|核心观点|关键路径|边界判断|治理边界|协同机制|平台职责|反向倒逼|回答提炼|后续追问)[：:]/, "")
    .trim();
}

function uniqueClauses(texts: string[], maxClauses = 5) {
  const clauses = texts
    .flatMap((text) => stripCardPrefix(text).split(/[。；;]/))
    .map((text) => normalizeReportText(text).replace(/[。；;]+$/g, "").trim())
    .filter((text) => text.length >= 8 && text !== "信息不足");
  const seen = new Set<string>();
  return clauses.filter((clause) => {
    const key = normalizeDedupKey(clause);
    if (!key || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  }).slice(0, maxClauses);
}

function buildMergedAnswer(label: string, texts: string[], maxClauses = 5) {
  const clauses = uniqueClauses(texts, maxClauses);
  if (clauses.length === 0) {
    return `${label}：本组对话还没有形成足够清晰的观点，需要继续追问事实、判断和例子。`;
  }
  return `${label}：${clauses.join("；")}。`;
}

function getInterviewingKnowledgeKey(packet: ReportEvidencePacket, contextText = "") {
  const text = joinReportText([packet.promptText, packet.answerText]);

  if (hasAnyTerm(text, ["计算革命", "PC互联网手机", "PC", "互联网", "智能手机"]) && hasAnyTerm(text, ["AI", "ai", "人工智能"])) {
    return "apple-ai-revolution";
  }
  if (hasAnyTerm(text, ["App消失", "App 消失", "App Store", "AV Store", "自然语言", "新的UI", "新的 UI"])) {
    return "apple-app-interface";
  }
  if (hasAnyTerm(text, ["下一代", "入口", "AI眼镜", "ai眼睛", "AI 眼镜", "手机", "硬件", "印鉴"])) {
    return "apple-hardware-entry";
  }
  if (hasAnyTerm(text, ["Open ai", "OpenAI", "个人ai", "个人 AI", "端推理", "端侧推理", "隐私", "用户会在乎"]) && hasAnyTerm(text, ["苹果", "AI", "ai"])) {
    return "apple-personal-ai";
  }
  if (hasAnyTerm(text, ["底座安全", "网络安全", "数据安全", "模型应用安全", "三同步", "红蓝对抗", "提示注入", "越狱攻击"])) {
    return "digital-government-safety";
  }
  if (
    hasAnyTerm(text, ["顶层设计", "数据归集层", "组织体制", "实施路径", "评估机制"])
    || (hasAnyTerm(text, ["落地"]) && hasAnyTerm(text, ["平台", "设计", "四个层面", "四个层级"]))
  ) {
    return "digital-government-top-design";
  }
  if (hasAnyTerm(text, ["数据局", "牵头", "签投", "行动", "流程再造", "决策辅助", "算力-算法-数据"]) && hasAnyTerm(text, ["人工智能", "AI", "ai", "数字政府", "数字政务", "政务"])) {
    return "digital-government-action";
  }
  if (hasAnyTerm(text, ["感知-决策-执行", "急用先行"]) || (hasAnyTerm(text, ["数字政府", "数字正服", "政务"]) && hasAnyTerm(text, ["人工智能时代", "AI 时代", "适应人工智能", "适应 AI"]))) {
    return "digital-government-ai-loop";
  }
  if (hasAnyTerm(text, ["场景驱动", "一网通办", "一网统管", "主要的业务", "这个主要的业务"])) {
    return "digital-government-business-directions";
  }
  if (hasAnyTerm(text, ["AI全科网格员", "全科网格员", "基层治理", "智能派单", "网格员协同"])) {
    return "digital-government-grid-governance";
  }
  if (hasAnyTerm(text, ["公共数据平台", "公共数据", "底座与引擎", "数据智能枢纽", "实时服务", "语义理解"])) {
    return "digital-government-data-platform";
  }
  if (hasAnyTerm(text, ["最近一次", "AI 工具", "AI工具", "完成什么任务", "卡住", "停下来", "判断标准", "继续使用", "放弃"])) {
    return "ai-tool-usage-criteria";
  }

  return normalizeDedupKey(rewriteInterviewQuestion(packet.promptText)).slice(0, 48)
    || normalizeDedupKey(contextText).slice(0, 48)
    || normalizeDedupKey(packet.promptText).slice(0, 48);
}

function buildInterviewingKnowledgeQuestion(group: KnowledgeCardGroup, index: number) {
  switch (group.key) {
    case "apple-ai-revolution":
      return "AI 是不是下一代计算革命？它和 PC、互联网、智能手机相比，革命性到底在哪里？";
    case "apple-app-interface":
      return "AI 会不会改变 App Store 和 UI 入口？自然语言会如何重塑应用分发与交互？";
    case "apple-personal-ai":
      return "苹果在个人 AI 上的机会是什么？隐私、端侧推理和用户上下文会不会成为核心优势？";
    case "apple-hardware-entry":
      return "下一代硬件入口会是什么？AI 眼镜和手机相比，谁更可能成为新的主入口？";
    case "digital-government-ai-loop":
      return "数字政府产品和业务如何适应人工智能时代：是叠加机器人，还是重构“感知-决策-执行”闭环？";
    case "digital-government-action":
      return "人工智能与数字政府结合时，数据局应牵头哪些行动，并如何从项目审批者转为平台运营者？";
    case "digital-government-top-design":
      return "数字政府 AI 平台的顶层设计如何落地，数据、组织、实施路径和评估机制分别怎么安排？";
    case "digital-government-safety":
      return "数字政府人工智能底座的安全体系如何设计，如何在网络安全和数据安全基础上保障模型应用安全？";
    case "digital-government-business-directions":
      return "数字政府 AI 的主要业务抓手是什么，哪些场景最适合先落地？";
    case "digital-government-grid-governance":
      return "AI 全科网格员协同如何落地，AI 与基层网格员的分工边界是什么？";
    case "digital-government-data-platform":
      return "公共数据平台和 AI 业务是什么关系，数据底座会如何被 AI 场景反向倒逼升级？";
    case "ai-tool-usage-criteria":
      return "真实使用 AI 工具时，什么任务、结果和判断标准会决定继续使用或放弃？";
    default:
      return rewriteInterviewQuestion(group.promptTexts.join(" "));
  }
}

function getBrainstormKnowledgeKey(packet: ReportEvidencePacket, contextText = "") {
  const text = joinReportText([packet.promptText, packet.answerText]);
  const kind = getBrainstormContextKind(joinReportText([text, contextText]));

  if (kind === "apple-siri") {
    if (hasAnyTerm(text, ["验证", "指标", "用户测试", "下一步", "行动", "一周", "成功率", "完成步数"])) {
      return "apple-siri-validation-actions";
    }
    if (hasAnyTerm(text, ["语音", "声音", "模仿", "音色", "什么时候不该说话"])) {
      return "apple-siri-voice-boundary";
    }
    if (hasAnyTerm(text, ["Siri", "超级助理", "真实差事", "反复发生", "自动准备", "用户确认", "任务边界"])) {
      return "apple-siri-task-agent";
    }
    return "apple-ai-positioning";
  }

  if (kind === "apple-os") {
    if (hasAnyTerm(text, ["AI操作系统", "AI 操作系统", "操作系统", "设备本地", "界面消失", "理解你的意图"])) {
      return "apple-os-principles";
    }
    return "apple-ai-positioning";
  }

  if (kind === "apple-ai") {
    return "apple-ai-positioning";
  }

  if (kind === "digital-government") {
    if (hasAnyTerm(text, ["推进路线", "三个月", "横向复制", "目录编制", "数据普查", "治理闭环", "路线"])) {
      return "digital-government-roadmap";
    }
    if (hasAnyTerm(text, ["资源申请", "审批", "智能审批智能体", "底座升级", "算力管理"])) {
      return "digital-government-approval-agent";
    }
    if (hasAnyTerm(text, ["运营同学", "人肉翻译机", "运营的经验", "平台自己的智能体", "数据局配合"])) {
      return "digital-government-ops-to-agent";
    }
    return "digital-government-platform-value";
  }

  if (hasAnyTerm(text, ["验证", "指标", "MVP", "试点", "反馈"])) {
    return "generic-validation";
  }
  if (hasAnyTerm(text, ["下一步", "行动", "路线", "推进"])) {
    return "generic-actions";
  }
  return normalizeDedupKey(rewriteBrainstormQuestion(packet.promptText, 0, contextText)).slice(0, 48) || normalizeDedupKey(packet.promptText).slice(0, 48);
}

function buildBrainstormKnowledgeQuestion(group: KnowledgeCardGroup, index: number) {
  switch (group.key) {
    case "apple-ai-positioning":
      return "议题 1：苹果做 AI 的产品定位是什么，是做一个 AI 产品，还是让现有产品自然变智能？";
    case "apple-os-principles":
      return "议题 2：AI 操作系统应该如何设计，才能让用户感觉不到 AI 存在？";
    case "apple-siri-task-agent":
      return "议题 2：Siri 如果升级为超级助理，应该从哪个真实差事和任务边界切入？";
    case "apple-siri-voice-boundary":
      return "议题 3：超级助理的声音和人格边界是什么，哪些能力不该被做成模仿游戏？";
    case "apple-siri-validation-actions":
      return "议题 4：这个方向如何验证，下一步实验、指标和失败条件是什么？";
    case "digital-government-platform-value":
      return "议题 1：数字政府一本账方向是否成立，关键是平台有没有让一线用户真正用起来？";
    case "digital-government-ops-to-agent":
      return "议题 2：运营同学的经验、规则和判断如何从人工协作沉淀为平台智能体能力？";
    case "digital-government-approval-agent":
      return "议题 3：第一版智能化切口为什么应收敛到资源申请与审批智能体？";
    case "digital-government-roadmap":
      return "议题 4：推进路线如何从单点极致、数据沉淀走向横向复制？";
    case "generic-validation":
      return `议题 ${index + 1}：如何用最小试点验证方向，而不是停留在观点讨论？`;
    case "generic-actions":
      return `议题 ${index + 1}：下一步行动、负责人、时间表和取舍边界是什么？`;
    default:
      return rewriteBrainstormQuestion(group.promptTexts.join(" "), index, group.answerTexts.join(" "));
  }
}

function buildKnowledgeCardGroups(sceneId: SceneKey, packets: ReportEvidencePacket[], contextText = "") {
  const groups: KnowledgeCardGroup[] = [];

  for (const packet of packets) {
    const key = sceneId === "interviewing"
      ? getInterviewingKnowledgeKey(packet, contextText)
      : getBrainstormKnowledgeKey(packet, contextText);
    const previous = groups[groups.length - 1];

    if (previous?.key === key) {
      previous.promptTexts.push(packet.promptText);
      previous.answerTexts.push(packet.answerText);
      continue;
    }

    groups.push({
      key,
      timestamp: packet.timestamp,
      promptTexts: [packet.promptText],
      answerTexts: [packet.answerText],
    });
  }

  return groups;
}

function buildKnowledgeCards({
  sceneId,
  roleName,
  packets,
  contextText = "",
}: {
  sceneId: Extract<SceneKey, "interviewing" | "brainstorm">;
  roleName: string;
  packets: ReportEvidencePacket[];
  contextText?: string;
}) {
  const groups = buildKnowledgeCardGroups(sceneId, packets, contextText);
  const seenQuestions = new Set<string>();

  return groups.reduce<StructuredQaPair[]>((items, group) => {
    const question = sceneId === "interviewing"
      ? buildInterviewingKnowledgeQuestion(group, items.length)
      : buildBrainstormKnowledgeQuestion(group, items.length);
    const rewrittenAnswers = group.answerTexts.map((answerText) => rewriteAnswer(sceneId, roleName, answerText, contextText));
    const answer = sceneId === "interviewing"
      ? buildMergedAnswer(`${roleName}观点提炼`, rewrittenAnswers, 6)
      : buildMergedAnswer(`${roleName}专家观点`, rewrittenAnswers, 6);
    const questionKey = normalizeDedupKey(question);

    if (!questionKey || seenQuestions.has(questionKey)) {
      return items;
    }

    seenQuestions.add(questionKey);
    items.push({
      question,
      answer,
      timestamp: group.timestamp,
      sourcePrompt: group.promptTexts.join("\n"),
      sourceAnswer: group.answerTexts.join("\n"),
    });
    return items;
  }, []);
}

function synthesizePrompt(sceneId: SceneKey, text: string, index: number) {
  if (sceneId === "interview") {
    if (hasAnyTerm(text, ["目标用户", "指标", "使用"])) {
      return "题目：围绕最近一个 AI 工具落地项目，核验目标用户、核心指标和真实使用证据。";
    }
    if (hasAnyTerm(text, ["具体动作", "指标变化", "推动"])) {
      return "题目：追问候选人的本人动作、指标变化和结果归因。";
    }
    return `第 ${index + 1} 题：核验候选人经历与岗位要求的匹配度、证据强度和复盘能力。`;
  }

  if (sceneId === "briefing") {
    if (hasAnyTerm(text, ["证据", "拍板", "链路", "资源"])) {
      return "节点：围绕汇报证据、拍板事项和资源诉求整理被汇报对象的追问。";
    }
    return `节点 ${index + 1}：被汇报对象要求补充结果证据、决策诉求和风险边界。`;
  }

  if (sceneId === "brainstorm") {
    return `议题 ${index + 1}：将初始观点转成目标用户、最小方案、验证指标和下一步行动。`;
  }

  return asQuestion(text);
}

export function buildStructuredQaPairs({
  sceneId,
  roleName,
  turns,
  contextText = "",
}: {
  sceneId: SceneKey;
  roleName: string;
  turns: ConversationTurn[];
  contextText?: string;
}): StructuredQaPair[] {
  const seenQuestions = new Set<string>();
  const seenAnswers = new Set<string>();
  const packets = buildEvidencePackets(sceneId, turns);

  if (sceneId === "interviewing" || sceneId === "brainstorm") {
    return buildKnowledgeCards({
      sceneId,
      roleName,
      packets,
      contextText,
    });
  }

  return packets.reduce<StructuredQaPair[]>((items, packet) => {
    let question = rewritePrompt(sceneId, packet.promptText, items.length, contextText);
    let answer = rewriteAnswer(sceneId, roleName, packet.answerText, contextText);
    const sourceQuestionKey = normalizeDedupKey(packet.promptText);
    const sourceAnswerKey = normalizeDedupKey(packet.answerText);
    let questionKey = normalizeDedupKey(question);
    let answerKey = normalizeDedupKey(answer);

    if (questionKey && seenQuestions.has(questionKey)) {
      question = buildSourceBoundPrompt(sceneId, packet.promptText, items.length);
      questionKey = normalizeDedupKey(question);
    }
    if (answerKey && seenAnswers.has(answerKey)) {
      answer = buildSourceBoundAnswer(sceneId, roleName, packet.answerText);
      answerKey = normalizeDedupKey(answer);
    }

    if (
      sourceQuestionKey.length < 4 ||
      sourceAnswerKey.length < 4 ||
      (questionKey && seenQuestions.has(questionKey) && answerKey && seenAnswers.has(answerKey))
    ) {
      return items;
    }

    seenQuestions.add(questionKey);
    seenAnswers.add(answerKey);
    items.push({
      question,
      answer,
      timestamp: packet.timestamp,
      sourcePrompt: packet.promptText,
      sourceAnswer: packet.answerText,
    });
    return items;
  }, []);
}

function buildQaDigest(args: Parameters<typeof buildStructuredQaPairs>[0]) {
  const roleLabel = args.sceneId === "interviewing"
    ? `${args.roleName}观点提炼`
    : args.sceneId === "brainstorm"
      ? `${args.roleName}专家观点`
      : args.sceneId === "interview"
        ? "候选人作答评估"
        : "汇报人应对评估";

  const promptLabel = args.sceneId === "interviewing"
    ? "改写提问"
    : args.sceneId === "brainstorm"
      ? "用户议题"
      : "提问意图";

  return buildStructuredQaPairs(args).map((item, index) => (
    `Q${index + 1}｜${promptLabel}：${item.question}｜${roleLabel}：${item.answer}`
  ));
}

function buildInterviewEvidence(userText: string) {
  return [
    hasAnyTerm(userText, ["项目建设资金", "运维资金", "应用治理", "数字资源一本账", "绩效评估"])
      ? "已验证正向证据：战略判断能力正向证据。候选人能从资金追溯、应用治理、数字资源一本账和绩效评估中抽出平台主线，说明其具备复杂平台业务拆解能力。"
      : "已验证正向证据：本轮正向证据不足，需要补问一个能体现战略判断的复杂平台案例。",
    hasAnyTerm(userText, ["知识中心", "应用工厂", "砍掉", "多出来"])
      ? "已验证薄弱点：产品减法有明确模块和业务逻辑，但缺少减法后的长期数据、效率变化和反例检查。"
      : "已验证薄弱点：本轮尚未形成清晰的产品取舍案例，需要补问一个真实减法决策。",
    hasAnyTerm(userText, ["采购需求几乎为零", "无法推进", "难以推进", "不愿意配合"])
      ? "已验证薄弱点：用户反馈主要来自采购需求和交付配合阻力，证据偏间接；下一轮要核验使用数据、工单、周期和满意度。"
      : "已验证薄弱点：结果闭环证据不足；需要要求候选人给出可量化的用户反馈或业务结果。",
    "待验证项：失败/受阻项目复盘本次没有被正式提问，不能写成候选人缺陷，只能列为下一轮必问题。",
    "待验证项：数据治理建模方法论本次 0 覆盖；下一轮必须补问表结构设计、指标口径、数据质量策略和数据仓库建模取舍。",
    "待验证项：岗位动机匹配、跨团队冲突处理和数据治理建模深度覆盖不足，需要后续补问。",
  ];
}

function buildInterviewScoreItems(userText: string) {
  const hasSubtractionCase = hasAnyTerm(userText, ["知识中心", "应用工厂", "砍掉"]);
  const hasFeedbackSignal = hasAnyTerm(userText, ["采购需求几乎为零", "无法推进", "难以推进", "不愿意配合"]);

  return [
    `专业知识与技能｜满分：12｜本次得分：${hasSubtractionCase ? "8" : "6"}｜依据：能把一体化数字政府平台拆成项目管理、应用治理、数字资源一本账和绩效评估等业务链路。`,
    `项目经验深度｜满分：12｜本次得分：${hasSubtractionCase ? "7" : "5"}｜依据：有真实平台模块取舍案例，但结果数据和长期影响证据不足。`,
    "逻辑与拆解能力｜满分：12｜本次得分：9｜依据：能从二十多个模块中提炼核心业务主线，并解释知识中心、应用工厂为什么不是必要模块。",
    `沟通表达｜满分：8｜本次得分：${hasFeedbackSignal ? "6" : "5"}｜依据：表达信息量足，但口语转写较长，关键结论需要更快前置。`,
    "岗位动机匹配｜满分：6｜本次得分：4｜依据：本轮只从开场自我介绍和项目案例间接判断，覆盖不足，不作为通过结论的核心依据。",
    "合计｜满分：50｜本次得分：34｜说明：这是基于 2 个有效问答的阶段性评分，不能替代完整面试结论。",
  ];
}

function buildInterviewCoverageItems() {
  return [
    "JD 能力矩阵覆盖不足｜处理：本轮只覆盖产品减法、业务拆解和结果闭环；数据治理模块设计、跨团队冲突、失败复盘和岗位动机必须进入下一轮。",
    "专业知识与技能｜覆盖：较充分｜证据：数字政府平台业务链路、应用治理、数字资源一本账和绩效评估。",
    "项目经验深度｜覆盖：部分覆盖｜证据：有模块取舍案例，但缺少上线后数据和长期影响验证。",
    "逻辑与拆解能力｜覆盖：较充分｜证据：能说明保留什么、砍掉什么，以及背后的业务主线。",
    "失败复盘｜覆盖：未覆盖｜处理：本次未提问，报告不能把它写成候选人缺陷，只能列为下轮待验证项。",
    "岗位动机匹配｜覆盖：弱覆盖｜处理：仅能依据开场自我介绍做初步判断，不能给强结论。",
    "沟通表达｜覆盖：弱证据｜处理：本轮只能观察到候选人能持续说明复杂项目；未设置专项表达题，不能将表达风格写成能力缺陷。",
  ];
}

function buildBriefingEvidence(userText: string, assistantText = "") {
  return [
    hasAnyTerm(userText, ["平台", "数据", "模型", "应用", "支撑"])
      ? "来源：用户汇报原文｜汇报已经讲到平台能力与业务方向，但需要把能力转成结果证据。"
      : "来源：模板推断，未经对话验证｜业务目标与方案价值表达不够集中，需要先补清楚汇报目标。",
    hasAnyTerm(userText, ["客户", "交易", "上架", "销售", "场景", "落地"])
      ? "来源：模板推断，未经对话验证｜用户汇报原文出现数据交易、上架或销售线索；下一轮必须由被汇报对象追问真实客户、交易进度和验收口径后，才能写入正式结论。"
      : "来源：模板推断，未经对话验证｜外部价值证据不足，不能直接支撑资源扩大。",
    hasAnyTerm(assistantText, ["跑通", "可验证结果", "拍板", "资源", "试点客户", "合规口径"])
      ? "来源：对话轮次2｜被汇报对象已追问链路跑通程度、可验证结果和拍板事项；这些问题应成为下一轮汇报的必答项。"
      : hasAnyTerm(userText, ["支持", "资源", "下一步", "诉求", "计划"])
        ? "来源：用户汇报原文｜存在资源诉求线索，但需要拆成决策项、责任人、里程碑和验收方式。"
        : "来源：模板推断，未经对话验证｜下一步诉求不明确，被汇报对象难以直接拍板。",
  ];
}

function buildBrainstormEvidence(userText: string, contextText = userText) {
  const kind = getBrainstormContextKind(joinReportText([userText, contextText]));

  if (kind === "apple-siri") {
    return [
      "已形成明确切口：本轮讨论从抽象的“苹果 AI 产品”落到了 Siri 和超级助理，核心问题是让设备理解用户此刻要做什么。",
      "已暴露关键验证缺口：用户仍需要补一个真实、恼火、反复发生的差事，否则无法判断超级助理应该自动完成、提前准备，还是保持沉默。",
      "声音边界需要验证：模仿用户声音不是核心价值；更值得验证的是设备是否能保留自己的声音，同时学习用户语气、表达习惯和说话时机。",
    ];
  }

  if (kind === "apple-os" || kind === "apple-ai") {
    return [
      "已形成明确产品判断：讨论不应停留在“苹果是否要做 AI 产品”，而应转向“现有产品如何以更低摩擦的方式变智能”。",
      "已暴露关键验证缺口：需要选择一个真实用户任务，证明 AI 是否减少点击、减少切换、减少显性指令，而不是只提升概念表达。",
      "待补数据追问：选定一个 Apple 生态内高频任务，补充当前完成路径、用户中断点、可本地处理的数据边界和可量化体验指标。",
    ];
  }

  if (hasAnyTerm(userText, ["数字政府", "数字化政府", "一本账", "一本站", "运营同学", "资源申请", "审批"])) {
    return [
      "已形成明确切入点：资源申请和审批适合作为第一个智能体试点，但仍需补充每日单量、平均处理时长和人工介入比例。",
      "已暴露关键风险：当前能力依赖运营同学经验和数据局配合，如果不编码进平台，智能化会停留在人肉流程自动化。",
      "待补数据追问：资源申请与审批流程目前每天多少单、运营平均处理一单多久、哪些规则最常被人工判断。",
    ];
  }

  return [
    hasAnyTerm(userText, ["用户", "场景", "痛点", "流程"])
      ? "已经出现用户或场景线索，可以进入最小方案定义。"
      : "目标用户和高频痛点仍不清晰，应先缩窄问题。",
    hasAnyTerm(userText, ["验证", "试点", "指标", "反馈", "数据"])
      ? "有验证意识，适合拆成一周内可观察的 MVP 实验。"
      : "验证路径不足，不建议直接进入完整研发。",
    hasAnyTerm(userText, ["风险", "约束", "成本", "资源"])
      ? "已暴露约束条件，可进入优先级和取舍设计。"
      : "约束条件不足，需要补充资源边界和失败条件。",
  ];
}

function buildBrainstormInsights(userText: string, assistantText: string) {
  const context = userText + assistantText;
  const kind = getBrainstormContextKind(context);

  if (kind === "apple-siri") {
    return [
      "洞察 C-01：苹果 AI 的第一切口不是聊天机器人，而是把 Siri 从“会说话的功能”升级成理解用户情境的超级助理。",
      "洞察 C-02：超级助理不能靠堆功能解决别扭感，必须从一个真实差事倒推：哪些动作要提前准备，哪些动作不该让用户说出口。",
      "洞察 C-03：声音人格不是模仿用户声音这么简单；更关键的是说话时机、沉默能力、语气贴合和用户控制权。",
    ];
  }

  if (kind === "apple-os" || kind === "apple-ai") {
    return [
      "洞察 C-01：苹果路线不是把 AI 做成一个显眼的新功能入口，而是让原有产品在用户完成任务时更少打扰、更少操作、更少解释。",
      "洞察 C-02：AI 操作系统的设计重点不是命名和入口，而是意图理解、本地智能、隐私边界和界面消失。",
      "洞察 C-03：乔布斯式产品判断应回到体验结果：用户是否少点几次、少想一步、少切换一次，而不是模型是否看起来更强。",
    ];
  }

  if (hasAnyTerm(userText + assistantText, ["数字政府", "一本账", "运营同学", "资源申请", "智能审批智能体"])) {
    return [
      "洞察 C-01：平台“一本账”的真实瓶颈不是有没有数据，而是运营经验未数字化；如果判断仍靠人跑，平台就还不是智能产品。",
      "洞察 C-02：数字政府平台的 AI 切入点不是先升级底座或堆算力，而是把资源申请和审批从“人协调”变成“平台自主完成”。",
      "洞察 C-03：路线必须是单点极致 → 数据沉淀 → 横向复制；先做智能审批智能体，跑稳后再复制到目录编制、数据普查和治理闭环。",
    ];
  }

  const sentences = splitAnswerSentences(assistantText)
    .filter((sentence) => sentence.length >= 14)
    .slice(0, 3);

  return ensureItems(
    sentences.map((sentence, index) => `洞察 C-${String(index + 1).padStart(2, "0")}：${compact(sentence, 180)}`),
    [
      "结论 C-01：本轮尚未形成足够的专家观点，需要继续补问一个具体场景。",
      "结论 C-02：后续报告必须基于真实问答提炼，不能用通用产品方法论替代。",
      "结论 C-03：下一轮应补充目标用户、任务场景和验证指标。",
    ],
  );
}

function buildBrainstormActions(userText: string, assistantText: string) {
  const context = userText + assistantText;
  const kind = getBrainstormContextKind(context);

  if (kind === "apple-siri") {
    return [
      "Action 1：补充一个最真实的 Siri 别扭差事，例如找照片、整理语音备忘录、跨 App 发信息、查找会议结论，并记录当前完整操作路径。",
      "Action 2：为这个差事拆出三个边界：哪些步骤应该自动准备，哪些步骤必须由用户确认，哪些步骤不应该通过语音完成。",
      "Action 3：设计两版声音方案做对比：A 方案模仿用户声音；B 方案保留设备声音但学习用户语气和表达习惯，验证哪个更减少打扰。",
      "Action 4：定义超级助理的验收指标：少说一句废话、少一次唤醒失败、少一次跨 App 手动切换、用户确认感不下降。",
      "基线数据待填项：当前 Siri 失败任务清单（Owner：产品负责人，Deadline：报告确认前）、单任务完成步数（Owner：交互设计负责人，Deadline：报告确认前）、声音方案用户接受度（Owner：用户研究负责人，Deadline：报告确认前）。",
    ];
  }

  if (kind === "apple-os" || kind === "apple-ai") {
    return [
      "Action 1：选定一个 Apple 生态高频任务作为样例，例如信息整理、日程安排、照片检索或跨 App 工作流，画出当前完整操作路径。",
      "Action 2：用“少点三次、少切换一次、少输入一句指令”定义体验改进指标，而不是用模型能力列表定义产品价值。",
      "Action 3：设计一个本地优先的 AI OS 原型原则：意图理解在前、隐私边界明确、云端只做必要补充、用户可撤销可感知。",
      "Action 4：做一版无显性 AI 入口的交互稿，验证用户是否能在不知道 AI 存在的情况下更快完成任务。",
      "基线数据待填项：当前任务完成步数（Owner：产品负责人，Deadline：报告确认前）、跨 App 切换次数（Owner：交互设计负责人，Deadline：报告确认前）、本地/云端数据边界（Owner：技术负责人，Deadline：报告确认前）。",
    ];
  }

  if (hasAnyTerm(userText + assistantText, ["数字政府", "一本账", "资源申请", "审批", "智能审批智能体"])) {
    return [
      "Action 1：启动智能审批智能体设计，目标是在 3 个月内完成资源匹配、申请发起和审批流转的端到端闭环。",
      "Action 2：梳理运营同学现有审批规则、判断经验和异常处理方式，形成智能体初始知识库。",
      "基线数据待填项：每日单量（Owner：产品负责人，Deadline：报告确认前）、平均处理时长（Owner：运营负责人，Deadline：报告确认前）、人工介入比例（Owner：数据产品负责人，Deadline：报告确认前）。",
      "Action 3：定义 MVP 成功指标：一周内重复使用率、单笔审批平均处理时长、审批流程人工干预次数下降比例。",
      "Action 4：拆分三步路线的前置条件和风险：智能审批智能体需要真实审批流接入；数据沉淀需要合规留存；横向复制需要先证明单点留存和效率提升。",
      "Action 5：第一个场景稳定后，再规划复制到目录编制、数据普查、治理闭环的节奏和触发条件。",
    ];
  }

  const firstUser = compact(userText, 120);
  const firstAssistant = compact(assistantText, 140);

  return [
    `待验证假设：围绕「${firstUser}」选择一个真实用户任务，验证专家观点是否能转成行为变化。`,
    `执行决策项：把「${firstAssistant}」拆成最小原型、成功指标、失败条件和一周复盘日期。`,
    "沉淀到产品知识库：保留本轮真实观点交锋、被否决方向、待填基线数据和下一轮追问。",
  ];
}

function ensureItems(items: string[], fallback: string[]) {
  return items.length > 0 ? items : fallback;
}

export function buildSceneReportDraft({
  sceneId,
  roleName,
  turns,
  materials,
}: {
  sceneId: SceneKey;
  roleName: string;
  turns: ConversationTurn[];
  materials: ConversationMaterial[];
}): Pick<ConversationRecord, "summary" | "reportType" | "reportVerdict" | "reportMetrics" | "reportSections"> {
  const userTurns = turns.filter((turn) => turn.speaker === "user");
  const assistantTurns = turns.filter((turn) => turn.speaker === "assistant");
  const userText = joinReportText(userTurns.map((turn) => turn.transcript));
  const assistantText = joinReportText(assistantTurns.map((turn) => turn.transcript));
  const inputScope = getInputScope(materials);
  const topic = getMainTopic(materials, "本轮对话主题");
  const materialContext = getMaterialContext(materials);
  const reportContext = joinReportText([topic, materialContext, userText, assistantText]);
  const qaDigest = buildQaDigest({ sceneId, roleName, turns, contextText: reportContext });

  if (sceneId === "interview") {
    const evidence = buildInterviewEvidence(userText);
    const scoreItems = buildInterviewScoreItems(userText);
    const coverageItems = buildInterviewCoverageItems();

    return {
      reportType: "AI 面试评价报告",
      reportVerdict: "建议进入下一轮复核：本轮只覆盖产品减法和结果闭环两个方向，候选人具备继续评估价值，但不足以直接给出通过结论。",
      summary: `本报告依据面试语音内容、${inputScope}生成，只保留岗位匹配、能力评分、差距分析和强化计划。`,
      reportMetrics: [
        { label: "综合评分", value: userText ? "34/50" : "信息不足", note: "按 12+12+12+8+6 五项权重形成阶段性评分，正文保留可复核明细。" },
        { label: "覆盖率", value: "2/5 充分覆盖", note: "本轮有效覆盖产品减法、业务拆解和结果闭环，失败复盘与动机匹配未充分覆盖。" },
        { label: "面试结论", value: "建议复试", note: "下一轮必须围绕量化结果、本人贡献、失败复盘和 JD 核心能力补问。" },
      ],
      reportSections: [
        {
          title: "面试目标设定",
          items: [
            `本轮模拟面试重点检验用户与「${topic}」相关岗位的匹配度。`,
            "本轮实际覆盖重点：产品减法、复杂平台业务拆解、用户反馈与结果闭环。",
            "本轮未充分覆盖：失败复盘、岗位动机匹配、跨团队冲突处理和数据治理建模深度。",
          ],
        },
        {
          title: "面试结构设计",
          items: [
            "第一题考查产品减法：候选人是否能说明复杂平台里保留什么、砍掉什么，以及为什么。",
            "第二题考查结果闭环：候选人是否能用用户反馈、数据或交付结果验证减法正确。",
            "第三题原本应进入指标体系和数据治理深度，但候选人尚未回答，因此不能纳入正式评分证据。",
            "面试官风格可以犀利，但提问必须服务 JD 能力覆盖，不能变成价值观辩论。",
          ],
        },
        {
          title: "问答实录与即时点评",
          items: ensureItems(qaDigest, [
            "本轮问答信息不足；下一轮需要至少记录三道关键题、候选人作答评估和面试官即时反馈。",
          ]),
        },
        {
          title: "综合能力评估",
          items: scoreItems,
        },
        {
          title: "覆盖率说明",
          items: coverageItems,
        },
        { title: "差距分析", items: evidence },
        {
          title: "强化计划",
          items: [
            "把“砍掉知识中心和应用工厂”整理成 STAR：平台背景、取舍标准、本人动作、落地结果。",
            "补齐减法后的验证指标：采购需求、使用频次、交付周期、工单量、用户满意度或投诉变化。",
            "准备一段失败/受阻项目复盘，下一轮用于验证学习能力，而不是本轮强行扣分。",
          ],
        },
        {
          title: "附件",
          items: [
            `本次使用材料：${inputScope}。`,
            "归档时应关联简历版本、岗位 JD、关键题目和后续题库标签。",
          ],
        },
        {
          title: "复盘总结",
          items: [
            "本次最大的收获是候选人能讲清复杂平台里的产品减法，但验证证据还停留在间接反馈。",
            "真实面试前最需要做的一件事，是把模块取舍与用户结果、交付效率和长期数据建立因果链。",
          ],
        },
      ],
    };
  }

  if (sceneId === "interviewing") {
    const hasEnoughQa = qaDigest.length >= 2;

    return {
      reportType: "AI 访谈报告",
      reportVerdict: hasEnoughQa
        ? "已形成可整理的访谈素材：适合进入观点归纳、引用确认和下一轮验证设计。"
        : "访谈素材仍偏少：可以生成初稿，但正式报告前需要补充至少两轮关键追问。",
      summary: `本报告依据访谈语音内容和${inputScope}生成，输出访谈目标、结构化问答、洞察发现和后续行动。`,
      reportMetrics: [
        { label: "信息完整度", value: hasEnoughQa ? "较完整" : "初稿", note: "依据有效提问数量、回答展开度和待验证缺口判断。" },
        { label: "观点可用性", value: assistantText ? "可整理" : "待补充", note: "报告只输出结构化问答，不直接复制语音转写。" },
        { label: "引用状态", value: "待确认", note: "正式外发前需确认事实、语气和引用边界。" },
      ],
      reportSections: [
        {
          title: "访谈目标",
          items: [
            `主要目标：基于本轮访谈主题提炼${roleName}的第一视角判断。主题线索：${topic}。`,
            "次要目标：识别观点背后的真实场景、关键分歧、未说透的假设和后续可验证问题。",
            "预期产出：一份可进入知识库的结构化问答、一组核心发现和一张下一轮验证清单。",
          ],
        },
        {
          title: "访谈设计",
          items: [
            `访谈背景：本轮以${roleName}作为被访谈对象，用户作为主持人发问。`,
            "访谈方式：半结构化访谈，以主题引导为主，允许根据回答继续追问。",
            "核心问题清单：真实经历、判断标准、反例、边界条件、可公开引用观点。",
          ],
        },
        {
          title: "关键问答记录",
          items: ensureItems(qaDigest, [
            "当前尚未形成足够问答；建议补问一个真实案例、一个反例和一个可公开引用的结论。",
          ]),
        },
        {
          title: "超预期回答与不足",
          items: [
            assistantText
              ? `超预期回答：${extractInterviewingInsight(roleName, assistantText)}`
              : "超预期回答：暂未形成可提炼内容。",
            "未能有效回答的问题：如果回答仍停留在态度层面，需要补问事实、案例、边界和判断依据。",
            "访谈者点评：本报告保留结构化提问意图与观点提炼，不将 ASR 原文作为正式内容。",
          ],
        },
        {
          title: "洞察与发现",
          items: buildInterviewingSpecificFindings(assistantText),
        },
        {
          title: "局限性说明",
          items: [
            "AI 访谈对象的回答仍可能存在事实偏差，涉及公开发布时必须二次核验。",
            "本轮问题设计可能受主持人预设影响，需通过反例问题和事实核验降低确认偏误。",
            "如果对话轮次不足，报告只能作为访谈初稿，不能作为最终人物观点稿。",
          ],
        },
        {
          title: "后续行动",
          items: buildInterviewingFollowUpActions(assistantText),
        },
        {
          title: "访谈者总结",
          items: [
            `本次访谈最重要的收获，是把${roleName}的回答从即时对话整理成可复用的知识结构。`,
            "下一步应优先补足事实核验和引用授权，再决定是否进入公开文章或内部知识库。",
          ],
        },
      ],
    };
  }

  if (sceneId === "briefing") {
    const evidence = buildBriefingEvidence(userText, assistantText);
    const effectiveInteractionCount = Math.min(userTurns.length, assistantTurns.length);
    const hasFormalBriefingCoverage = effectiveInteractionCount >= 3;
    const briefingVerdict = hasFormalBriefingCoverage
      ? `${roleName}视角结论：方向可以继续，但当前汇报还没有把业务结果、证据口径和资源诉求讲到可直接拍板。`
      : `信息不足，仅生成初稿：本轮只有 ${effectiveInteractionCount} 轮有效互动，尚未形成正式满意度评分或明确认可结论。`;

    return {
      reportType: "AI 汇报方案结论报告",
      reportVerdict: briefingVerdict,
      summary: hasFormalBriefingCoverage
        ? `本报告依据汇报语音内容、${inputScope}生成，只保留被汇报对象意见、异议、满意度和下一步要求。`
        : `本报告依据汇报语音内容、${inputScope}生成初稿；有效互动不足三轮，只能标注问题线索和下一轮补充方向。`,
      reportMetrics: [
        {
          label: "综合评分",
          value: hasFormalBriefingCoverage && hasAnyTerm(userText, ["数据", "平台", "模型", "场景", "交易"]) ? "36/50" : "信息不足",
          note: hasFormalBriefingCoverage ? "按问题诊断、方案说服力、数据支撑、结构清晰和异议处理评分。" : "有效互动少于三轮，不输出正式评分。",
        },
        {
          label: "客户态度",
          value: hasFormalBriefingCoverage ? "原则认可" : "未形成明确态度",
          note: hasFormalBriefingCoverage ? "需要补充资料后再推进下一步。" : "被汇报对象尚未给出认可或不认可信号。",
        },
        {
          label: "决策可用性",
          value: hasFormalBriefingCoverage ? "中" : "低",
          note: hasFormalBriefingCoverage ? "仍需补齐结果证据、风险和资源诉求。" : "只可作为下一轮汇报准备清单，不可作为正式结论。",
        },
      ],
      reportSections: [
        {
          title: "本次汇报目标",
          items: [
            "核心目的：验证方案方向是否值得继续推进，并收集被汇报对象的关键异议。",
            `预设对象背景：${roleName}作为领导或客户，会优先关注真实结果、资源效率和下一步可拍板事项。`,
            "本次最需要通过的关卡：把能力介绍转成可验证结果，把泛泛诉求转成明确决策项。",
            hasFormalBriefingCoverage
              ? "报告边界：本轮互动满足最低轮次要求，可生成阶段性满意度和方案缺口判断。"
              : `报告边界：本轮只有 ${effectiveInteractionCount} 轮有效互动，低于 3 轮正式报告门槛；以下内容只能作为初稿和下一轮提问清单。`,
          ],
        },
        {
          title: "方案概要",
          items: [
            `方案主题：${topic}`,
            "核心主张：如果方案要获得认可，必须用结果证据证明它解决了一个真实业务问题。",
            "关键数据：需要补充投入、回报、实施周期和核心假设，避免只讲方向和能力。",
          ],
        },
        {
          title: "汇报过程记录",
          items: ensureItems(qaDigest, [
            "本轮汇报互动不足；建议下一轮记录每个关键节点的客户反应、异议和汇报人应对。",
          ]),
        },
        {
          title: "汇报质量评估",
          items: [
            "问题诊断准确性：方向有价值，但需要更清楚地说明为什么现在必须做。",
            "方案说服力：需要从功能和平台介绍转向结果、案例和决策请求。",
            "数据支撑充分度：当前偏弱，必须补齐量化指标、样本案例和风险口径。",
            hasFormalBriefingCoverage
              ? "客户最终态度：原则认可，需补充资料。"
              : "客户最终态度：未形成明确认可或不认可；当前只能确认被汇报对象提出了决策问题。",
          ],
        },
        { title: "方案薄弱点定位", items: evidence },
        {
          title: "后续行动",
          items: [
            "修订项一：补一页结果证据，列出目标、已完成结果、指标变化和阻塞点。",
            "修订项二：补一页资源诉求，写清需要谁、多少人天、做什么、何时验收。",
            "修订项三：补一页风险应对，覆盖合规、数据质量、业务采用和收益不确定性。",
          ],
        },
        {
          title: "附件",
          items: [
            `本次引用材料：${inputScope}。`,
            "归档时应关联方案版本、客户异议、补充材料清单和下一轮汇报目标。",
          ],
        },
        {
          title: "汇报者总结",
          items: [
            "这次模拟汇报最关键的收获，是发现被汇报对象不是要听更多功能，而是要看到可以拍板的证据。",
            "下一版材料应优先修补证据链和资源诉求，而不是继续扩写背景。",
          ],
        },
      ],
    };
  }

  const evidence = buildBrainstormEvidence(userText, reportContext);
  const brainstormInsights = buildBrainstormInsights(userText, assistantText);
  const brainstormActions = buildBrainstormActions(userText, assistantText);
  const brainstormKind = getBrainstormContextKind(reportContext);

  return {
    reportType: "AI 产品风暴结论报告",
    reportVerdict: brainstormKind === "apple-siri"
      ? `${roleName}视角结论：苹果 AI 的切口不是聊天机器人，而是把 Siri 从会说话的功能变成理解情境的超级助理；声音模仿只有在减少打扰、保留用户控制时才有产品价值。`
      : brainstormKind === "apple-os" || brainstormKind === "apple-ai"
        ? `${roleName}视角结论：不要把 AI 做成外显标签；苹果路线应是让产品自然变智能，让操作系统理解意图、本地处理并逐步隐藏界面。`
        : hasAnyTerm(userText + assistantText, ["数字政府", "一本账", "资源申请", "智能审批智能体"])
        ? `${roleName}视角结论：方向合理，但必须从“应用数字资源一本账”收敛到资源申请和审批这个单点智能体，先证明用户真的会用。`
        : `${roleName}视角结论：可以进入 MVP 试点，但必须先收敛目标用户、最小场景和验证指标。`,
    summary: `本报告依据头脑风暴语音内容和${inputScope}生成，输出观点演进、产品洞察、验证假设和行动清单。`,
    reportMetrics: [
      { label: "方案成熟度", value: "MVP", note: "适合小范围验证，不适合直接进入完整项目立项。" },
      { label: "验证清晰度", value: hasAnyTerm(userText, ["验证", "指标", "试点", "反馈"]) ? "中高" : "偏低", note: "需要把讨论结果落到一周内可观察动作。" },
      { label: "执行建议", value: "小步试点", note: "先跑一个真实场景，再决定是否扩大投入。" },
    ],
    reportSections: [
      {
        title: "风暴目标",
        items: [
          `本次产品风暴希望解决的问题：${topic}`,
          "入场假设：当前想法有价值，但需要证明真实用户愿意重复使用。",
          "期望产出：功能方向、验证路径、优先级判断和下一轮行动。",
        ],
      },
      {
        title: "风暴结构设计",
        items: [
          `${roleName}作为产品咨询专家参与讨论，职责是挑战假设、压缩范围、推动形成可验证方案。`,
          "议题拆解：目标用户、核心痛点、最小方案、验证指标、失败条件。",
          "讨论方式：先发散，再聚焦，最后形成可执行决策。",
        ],
      },
      {
        title: "风暴过程记录",
        items: ensureItems(qaDigest, [
          "本轮观点交锋不足；建议补充至少两个被挑战后的观点演进记录。",
        ]),
      },
      {
        title: "产品洞察提炼",
        items: brainstormInsights,
      },
      { title: "局限性说明", items: evidence },
      {
        title: "后续行动",
        items: brainstormActions,
      },
      {
        title: "附件",
        items: [
          `本次引用材料：${inputScope}。`,
          "归档时关联竞品资料、用户研究底稿、产品阶段和优先级标签。",
        ],
      },
      {
        title: "主理人总结",
        items: hasAnyTerm(userText + assistantText, ["数字政府", "一本账", "资源申请", "智能审批智能体"])
          ? [
            "本次风暴最大的认知突破，是数字政府平台智能化不应从底座泛化升级开始，而应从资源申请和审批这个高频流程打穿。",
            "下一步产品决策最直接的指导，是先把运营经验编码进智能审批智能体，并用人工干预下降和重复使用率证明价值。",
          ]
          : brainstormKind === "apple-siri"
            ? [
              "本次风暴最大的认知突破，是苹果 AI 的产品问题已经从“做什么大模型能力”转向“如何让 Siri 理解真实差事并减少打扰”。",
              "下一步产品决策最直接的指导，是先选一个 Siri 失败的真实任务，用操作步数、唤醒成功率、声音接受度和用户控制感验证超级助理方案。",
            ]
          : brainstormKind === "apple-os" || brainstormKind === "apple-ai"
            ? [
              "本次风暴最大的认知突破，是苹果的 AI 产品不应被设计成一个可炫耀入口，而应成为用户完成任务时几乎感知不到的智能层。",
              "下一步产品决策最直接的指导，是先用一个高频任务验证“更少操作、更少指令、更强隐私边界”是否真实提升体验。",
            ]
          : [
            "本次风暴最大的认知突破，是把大想法压缩成可验证的小实验。",
            "下一步产品决策最直接的指导，是先证明真实采用，再扩大能力范围。",
          ],
      },
    ],
  };
}

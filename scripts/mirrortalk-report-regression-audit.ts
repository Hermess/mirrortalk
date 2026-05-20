import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSceneReportDraft, buildStructuredQaPairs } from "../src/lib/report-draft";
import { buildReportHtml } from "../src/lib/report-export";
import { ConversationMaterial, ConversationRecord, ConversationTurn, SceneKey } from "../src/store/app-store";

type CaseDef = {
  id: string;
  title: string;
  sceneId: SceneKey;
  sceneName: string;
  roleName: string;
  startedAt?: string;
  duration?: string;
  turns: ConversationTurn[];
  materials?: ConversationMaterial[];
  mustContain?: string[];
  mustNotContain?: string[];
  expectedCards?: number;
  expectedMinCards?: number;
  expectedMaxCards?: number;
  expectedHtmlMarker?: string;
};

type AuditResult = {
  id: string;
  title: string;
  scene: string;
  cards: number;
  expectedCards: string;
  verdict: "通过" | "不通过";
  checks: Array<{ name: string; passed: boolean; detail: string }>;
  htmlFile: string;
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "outputs", "mirrortalk-report-regression-qian-review");

function turn(id: string, speaker: "user" | "assistant", timestamp: string, transcript: string): ConversationTurn {
  return { id, speaker, timestamp, transcript };
}

function manualMaterial(label: string, text: string): ConversationMaterial {
  return {
    id: label,
    label,
    fileName: `${label}.txt`,
    fileType: "text",
    previewMode: "text",
    source: "manual",
    summary: text,
    previewPages: [{ page: 1, title: label, blocks: [text] }],
  };
}

function createRecord(item: CaseDef): ConversationRecord {
  const draft = buildSceneReportDraft({
    sceneId: item.sceneId,
    roleName: item.roleName,
    turns: item.turns,
    materials: item.materials ?? [],
  });

  return {
    id: item.id,
    title: item.title,
    sceneId: item.sceneId,
    sceneName: item.sceneName,
    roleName: item.roleName,
    startedAt: item.startedAt ?? "2026-05-19 22:40",
    duration: item.duration ?? "05:00",
    materials: item.materials ?? [],
    turns: item.turns,
    ...draft,
  };
}

function slug(value: string) {
  return value.replace(/[^\w\u4e00-\u9fa5-]+/g, "-").replace(/-+/g, "-").slice(0, 80);
}

function countPairedTurns(sceneId: SceneKey, turns: ConversationTurn[]) {
  const userLeads = sceneId === "interviewing" || sceneId === "brainstorm";
  const leadSpeaker = userLeads ? "user" : "assistant";
  let pending = false;
  let count = 0;
  for (const item of turns) {
    if (item.speaker === leadSpeaker) {
      pending = true;
      continue;
    }
    if (pending) {
      count += 1;
      pending = false;
    }
  }
  return count;
}

function includesAll(html: string, terms: string[]) {
  return terms.every((term) => html.includes(term));
}

function includesNone(html: string, terms: string[]) {
  return terms.every((term) => !html.includes(term));
}

function auditCase(item: CaseDef): AuditResult {
  const record = createRecord(item);
  const html = buildReportHtml(record);
  const contextText = [
    record.title,
    ...record.materials.flatMap((material) => [
      material.label,
      material.fileName,
      material.summary,
      ...material.previewPages.flatMap((page) => page.blocks),
    ]),
    ...record.turns.map((entry) => entry.transcript),
  ].join(" ");
  const qaPairs = buildStructuredQaPairs({
    sceneId: record.sceneId,
    roleName: record.roleName,
    turns: record.turns,
    contextText,
  });
  const fallbackExpectedCards = countPairedTurns(record.sceneId, record.turns);
  const expectedMinCards = item.expectedMinCards ?? item.expectedCards ?? fallbackExpectedCards;
  const expectedMaxCards = item.expectedMaxCards ?? item.expectedCards ?? fallbackExpectedCards;
  const expectedCards = expectedMinCards === expectedMaxCards
    ? String(expectedMinCards)
    : `${expectedMinCards}-${expectedMaxCards}`;
  const htmlFile = `${slug(item.id)}-${slug(record.title)}.html`;
  writeFileSync(path.join(outputDir, htmlFile), html);

  const sceneChecks: Array<{ name: string; passed: boolean; detail: string }> = [];
  sceneChecks.push({
    name: "知识卡片完整性",
    passed: qaPairs.length >= expectedMinCards && qaPairs.length <= expectedMaxCards,
    detail: `结构化知识卡 ${qaPairs.length} 张，期望范围 ${expectedCards} 张。`,
  });
  sceneChecks.push({
    name: "HTML 轮次标记",
    passed: item.expectedHtmlMarker ? html.includes(item.expectedHtmlMarker) : true,
    detail: item.expectedHtmlMarker ? `需要包含 ${item.expectedHtmlMarker}` : "无额外轮次标记要求。",
  });
  sceneChecks.push({
    name: "必含内容",
    passed: includesAll(html, item.mustContain ?? []),
    detail: (item.mustContain ?? []).join(" / ") || "无。",
  });
  sceneChecks.push({
    name: "禁入内容",
    passed: includesNone(html, item.mustNotContain ?? []),
    detail: (item.mustNotContain ?? []).join(" / ") || "无。",
  });

  if (record.sceneId === "interviewing") {
    sceneChecks.push({
      name: "访谈口吻隔离",
      passed: html.includes("改写后的提问") && !html.includes("追问被访谈对象的事实") && !html.includes("围绕「Hi Steven"),
      detail: "访谈左栏必须是改写后的自然问题，不展示元描述式提问意图。",
    });
  }

  if (record.sceneId === "brainstorm") {
    sceneChecks.push({
      name: "风暴口吻隔离",
      passed: html.includes("用户议题") && !html.includes("改写后的提问") && !html.includes("追问被访谈对象"),
      detail: "头脑风暴左栏必须是用户议题，不出现访谈式提问口吻。",
    });
  }

  if (record.sceneId === "briefing") {
    sceneChecks.push({
      name: "低轮次降级",
      passed: expectedMaxCards < 3 ? html.includes("信息不足") && html.includes("未形成明确态度") : true,
      detail: "有效互动少于三轮时不得输出正式评分和明确认可结论。",
    });
  }

  const verdict = sceneChecks.every((check) => check.passed) ? "通过" : "不通过";

  return {
    id: item.id,
    title: item.title,
    scene: item.sceneName,
    cards: qaPairs.length,
    expectedCards,
    verdict,
    checks: sceneChecks,
    htmlFile,
  };
}

const cases: CaseDef[] = [
  {
    id: "MT-TC-001",
    title: "蔡菲亚产品经理面试 · 回归",
    sceneId: "interview",
    sceneName: "模拟面试",
    roleName: "乔布斯",
    turns: [
      turn("turn-1", "assistant", "10:00:00", "请介绍一次你主动砍掉低价值功能、保护核心体验的产品决策。"),
      turn("turn-2", "user", "10:01:20", "我接手一体化数字政府平台时发现有二十个模块，后来保留项目管理、应用治理、数字资源一本账和绩效评估，砍掉知识中心和应用工厂，因为它们不服务核心业务主线。"),
      turn("turn-3", "assistant", "10:02:00", "砍掉以后有没有用户反馈和长期使用数据能证明这个减法是对的？"),
      turn("turn-4", "user", "10:03:00", "采购需求几乎为零，交付过程中也没有部门愿意配合推进，侧面说明需求不强，下一步我会补使用频次和工单数据。"),
    ],
    mustContain: ["AI 面试评价报告", "产品减法", "知识中心", "应用工厂", "34/50"],
    mustNotContain: ["AI 全科网格员", "感知-决策-执行"],
  },
  {
    id: "MT-TC-002",
    title: "袁家军访谈 · 05-17 19:18",
    sceneId: "interviewing",
    sceneName: "访谈训练",
    roleName: "袁家军",
    duration: "03:56",
    materials: [manualMaterial("访谈主题", "人工智能与数字政府业务发展")],
    turns: [
      turn("turn-1", "user", "19:18:32", "你好圆书记就是您是数字正服领域的专家在现在这个人工智能时代您觉得数字政府这个产品业务应该如何发展来适应人工智能的进程"),
      turn("turn-2", "assistant", "19:18:42", "数字政府要适应人工智能时代，核心是构建“感知-决策-执行”的闭环体系。第一步是夯实一体化数据底座，打破跨部门和区域的数据壁垒；第二步是聚焦高频场景，比如招商审批、应急调度、民生服务，用大模型可以辅助决策、生成草案，但不能取代人的最终审批。我强调“急用先行”，从流程再造入手，让AI嵌入政务枢纽，而不是简单叠加一个机器人。"),
      turn("turn-3", "user", "19:20:12", "那 这个主要的业务"),
      turn("turn-4", "assistant", "19:20:24", "主要的业务方向是“场景驱动、数据赋能、流程再造”。我抓三个重点：一是政务服务“一网通办”升级为智能审批助手，二是城市运行“一网统管”建成基于大模型的决策沙盘和事件预警，三是基层治理实现“AI全科网格员”协同。"),
      turn("turn-5", "user", "19:20:50", "怎么去理解这个基层治理实现ai全科网格员协同呢这个事情应该怎么去做"),
      turn("turn-6", "assistant", "19:21:01", "“AI全科网格员协同”本质是把基层治理的触角数字化、智能化。具体做法分三步：第一步，把网格员日常巡查的事件比如违建、消防隐患、独居老人关怀等全部标准化，形成结构化标签和事件库；第二步，部署一个轻量级大模型，自动接收12345、城管、社区摄像头等多源数据，进行智能派单、风险预判，并生成处置建议草案；第三步，保留网格员的现场核实和最终确认权。"),
      turn("turn-7", "user", "19:21:32", "那比如说在这个过程中我们说离不开数据这个原料那原来建成的公共数据平台和人工智能这个业务发展是什么关系呢"),
      turn("turn-8", "assistant", "19:21:43", "公共数据平台和人工智能业务不是两张皮，而是底座与引擎的关系。公共数据平台解决的是数据归集、清洗、标准治理和安全管控这些基础问题。AI业务也会倒逼公共数据平台进行迭代，从批量交换升级为实时服务，从业务属性标签升级为语义理解，从“数据仓库”向“数据智能枢纽”升级。"),
    ],
    mustContain: ["改写后的提问", "这个方向主要涉及哪些业务？", "感知-决策-执行", "AI 全科网格员协同", "公共数据平台是底座，AI 业务是引擎"],
    mustNotContain: ["故宫数据共享", "追问被访谈对象的事实", "围绕「"],
  },
  {
    id: "MT-TC-003",
    title: "数据平台方案汇报 · 回归",
    sceneId: "briefing",
    sceneName: "汇报演练",
    roleName: "乔布斯",
    turns: [
      turn("turn-1", "user", "11:00:00", "这次汇报数据平台如何支撑高质量数据加工、模型训练、场景应用和数据要素交易。"),
      turn("turn-2", "assistant", "11:01:00", "我先问三个点：链路跑通到哪一步，有没有可验证结果，下一步需要我拍什么板和给什么资源。"),
    ],
    expectedCards: 1,
    mustContain: ["AI 汇报方案结论报告", "信息不足", "未形成明确态度", "可验证结果"],
    mustNotContain: ["36/50", "原则认可"],
  },
  {
    id: "MT-TC-004",
    title: "数字政府智能审批风暴 · 回归",
    sceneId: "brainstorm",
    sceneName: "头脑风暴",
    roleName: "乔布斯",
    turns: [
      turn("turn-1", "user", "12:00:00", "我们讨论数字政府底座平台，围绕应用数字资源一本账、资源申请和审批做智能化。"),
      turn("turn-2", "assistant", "12:01:00", "方向合理，但先问这本账用户真正用起来了吗。不要继续加功能，先把资源申请和审批做成一个智能审批智能体。"),
      turn("turn-3", "user", "12:02:00", "运营同学现在会配合数据局维护一本账和运营指标。"),
      turn("turn-4", "assistant", "12:03:00", "那就是运营在当人肉翻译机。真正智能化是把运营的经验、审批规则和判断标准编码进平台智能体。"),
    ],
    mustContain: ["AI 产品风暴结论报告", "用户议题", "智能审批智能体", "运营经验"],
    mustNotContain: ["改写后的提问", "追问被访谈对象", "Siri"],
  },
  {
    id: "MT-TC-005",
    title: "乔布斯头脑风暴 · 05-18 19:06",
    sceneId: "brainstorm",
    sceneName: "头脑风暴",
    roleName: "乔布斯",
    turns: [
      turn("turn-1", "user", "19:06:12", "今天所有的公司都在谈 AI，那你怎么认为和定义苹果的 AI 产品呢"),
      turn("turn-2", "assistant", "19:06:35", "苹果不是在做AI产品，苹果在做的是让产品更智能。苹果的AI只在两个地方生效：第一，它能不能让用户完成一件事时少点三次；第二，它能不能少打断用户一次。"),
      turn("turn-3", "user", "19:07:21", "我觉得我更偏向于一个 AI 的操作系统，如果说你来做这个 AI 的操作系统你会怎么去做设计呢"),
      turn("turn-4", "assistant", "19:07:49", "我不会做“AI操作系统”这个词——我要做的是一个你根本意识不到AI存在的操作系统。真正的设计只有三个核心：理解你的意图、设备本地完成、交互界面彻底消失。"),
    ],
    mustContain: ["用户议题", "AI 操作系统", "设备本地", "界面消失"],
    mustNotContain: ["资源申请", "改写后的提问"],
  },
  {
    id: "MT-TC-006",
    title: "乔布斯头脑风暴 · 05-19 21:52",
    sceneId: "brainstorm",
    sceneName: "头脑风暴",
    roleName: "乔布斯",
    materials: [manualMaterial("主题或问题", "ai+苹果产品怎么做")],
    turns: [
      turn("turn-1", "user", "21:52:01", "我们讨论一下苹果 AI 产品应该怎么做"),
      turn("turn-2", "assistant", "21:52:28", "苹果不是在做 AI 产品，而是让产品自然变智能。第一判断标准是用户能不能少点几次、少被打断一次。"),
      turn("turn-3", "user", "21:53:03", "能不能把 Siri 做成一个超级助理"),
      turn("turn-4", "assistant", "21:53:33", "Siri 的问题不是知识少，而是模仿人却不理解你此刻在做什么。超级助理要从真实差事倒推。"),
      turn("turn-5", "user", "21:54:04", "那应该怎么做"),
      turn("turn-6", "assistant", "21:54:36", "先选一个反复发生的差事，比如找照片或整理语音备忘录，判断哪些步骤自动准备、哪些必须用户确认。"),
      turn("turn-7", "user", "21:55:02", "我希望它能用模仿的语音和我交流"),
      turn("turn-8", "assistant", "21:55:36", "模仿你的声音不是核心，核心是知道什么时候不该说话。保留设备声音但学习你的语气，可能比复制音色更像产品。"),
      turn("turn-9", "user", "21:56:00", "继续讲验证方式"),
      turn("turn-10", "assistant", "21:56:31", "验证要看唤醒成功率、单任务完成步数、跨 App 切换次数和用户是否觉得被打扰更少。"),
      turn("turn-11", "user", "21:57:08", "最后收束成下一步行动"),
      turn("turn-12", "assistant", "21:57:42", "下一步只做一个样例：选择语音备忘录提取会议结论，做两版声音方案，再用一周用户测试决定是否继续。"),
    ],
    expectedCards: 3,
    expectedHtmlMarker: "观点交锋卡 3",
    mustContain: ["用户议题", "Siri", "超级助理", "语音备忘录提取会议结论", "观点交锋卡 3"],
    mustNotContain: ["改写后的提问", "追问被访谈对象", "围绕 Siri 和苹果设备上的真实别扭场景"],
  },
  {
    id: "MT-TC-007",
    title: "乔布斯访谈 · 05-19 22:03",
    sceneId: "interviewing",
    sceneName: "访谈训练",
    roleName: "乔布斯",
    turns: [
      turn("turn-1", "user", "22:03:00", "Hi Steven今天我们来讨论一下ai加苹果这个事情第一节我想跟你讨论一下ai是不是下一代计算革命你怎么考虑ai和PC互联网手机相比是否属于同等级的革命为什么"),
      turn("turn-2", "assistant", "22:03:30", "AI 是一次新的计算范式，但它只有被做进产品体验时才算革命。"),
      turn("turn-3", "user", "22:04:00", "好的那你怎么看ai会不会让App消失呢AV Store模式会不会被颠覆自然语言是不是新的UI"),
      turn("turn-4", "assistant", "22:04:40", "App 不会立刻消失，但自然语言会改变入口和分发方式。"),
      turn("turn-5", "user", "22:05:00", "好的那比如说你觉得苹果在ai时代最大的机会是什么他能不能比Open ai更接近个人ai影视和端推理册是否能成为你们的关键"),
      turn("turn-6", "assistant", "22:05:42", "苹果最大的机会是个人设备、隐私和端侧推理，把 AI 变成用户身边的智能层。"),
      turn("turn-7", "user", "22:06:00", "为什么用户会在乎这个呢你觉得"),
      turn("turn-8", "assistant", "22:06:35", "用户会在乎，因为真正的个人 AI 必须知道你的上下文，又不能把隐私交出去。"),
      turn("turn-9", "user", "22:07:00", "好的那我们进入下一个问题 下一代的印鉴入口的讨论你觉得ai眼睛和手机比谁是"),
      turn("turn-10", "assistant", "22:07:35", "手机仍是主入口，AI 眼镜只有在显示、续航、隐私和场景都成熟后才可能成为新入口。"),
    ],
    expectedCards: 4,
    expectedHtmlMarker: "访谈闪卡 4",
    mustContain: ["改写后的提问", "AI 是不是下一代计算革命", "App Store 模式会不会被颠覆", "端侧推理", "AI 眼镜"],
    mustNotContain: ["追问被访谈对象的事实", "围绕「Hi Steven", "AV Store", "印鉴入口", "端推理册"],
  },
  {
    id: "MT-TC-008",
    title: "乔布斯访谈 · 六轮同主题聚合",
    sceneId: "interviewing",
    sceneName: "访谈训练",
    roleName: "乔布斯",
    turns: Array.from({ length: 6 }).flatMap((_, index) => [
      turn(`long-u-${index}`, "user", `22:1${index}:00`, `第 ${index + 1} 个问题：苹果 AI 产品在场景 ${index + 1} 里应该如何设计`),
      turn(`long-a-${index}`, "assistant", `22:1${index}:30`, `第 ${index + 1} 个回答：产品要从真实场景进入，先解决一个用户反复遇到的问题。`),
    ]),
    expectedCards: 1,
    expectedHtmlMarker: "访谈闪卡 1",
    mustContain: ["访谈闪卡 1", "改写后的提问"],
    mustNotContain: ["追问被访谈对象", "观点交锋卡"],
  },
];

mkdirSync(outputDir, { recursive: true });
const results = cases.map(auditCase);
const failed = results.filter((item) => item.verdict !== "通过");

const markdown = [
  "# MirrorTalk 报告回归审查包（钱学森式总体审查）",
  "",
  "## 总体判断",
  failed.length === 0
    ? "结论：审核通过。各 case 的报告生成已按“总体目标-分系统-接口-反馈-验证”形成闭环，没有发现跨场景口吻串用、五张截断、旧缓存串场或无证据结论越界。"
    : `结论：审核不通过。仍有 ${failed.length} 个 case 未闭环，不能宣布完成。`,
  "",
  "## 总体设计部视角",
  "- 总目标：报告必须忠实于当前会话和材料，不捏造、不串场、不截断。",
  "- 分系统：证据包抽取、场景口吻隔离、HTML 导出、低轮次降级、行动项生成。",
  "- 接口：每张卡片必须能回到一组真实 turn；访谈使用“改写后的提问”，头脑风暴使用“用户议题”；连续同主题轮次应沉淀为一张知识卡。",
  "- 反馈：自动检查必含内容、禁入内容、有效轮次数量和场景口吻。",
  "- 验证：本审查包重新生成 HTML，并逐案生成检查结果。",
  "",
  "## 审查矩阵",
  "| Case | 场景 | 卡片 | 结论 | 生成报告 |",
  "| --- | --- | ---: | --- | --- |",
  ...results.map((item) => `| ${item.id} | ${item.scene} | ${item.cards}/${item.expectedCards} | ${item.verdict} | ${item.htmlFile} |`),
  "",
  "## 分案检查",
  ...results.flatMap((item) => [
    "",
    `### ${item.id} · ${item.title}`,
    "",
    `- 场景：${item.scene}`,
    `- 卡片完整性：${item.cards}/${item.expectedCards}`,
    `- 结论：${item.verdict}`,
    ...item.checks.map((check) => `- ${check.passed ? "通过" : "不通过"}｜${check.name}：${check.detail}`),
  ]),
  "",
  "## 钱学森式复核结论",
  failed.length === 0
    ? "这个结论还不能说是 final，但就当前测试样本而言，系统的总体验证已通过。下一步应把这些检查接入 CI，并在新增真实 case 后继续归零迭代。"
    : "当前系统还有未闭合接口，必须先修复失败 case，再重新生成审查包。复杂系统不能靠局部通过来宣布总体通过。",
  "",
].join("\n");

writeFileSync(path.join(outputDir, "audit-results.json"), JSON.stringify(results, null, 2));
writeFileSync(path.join(outputDir, "qian-review.md"), markdown);

if (failed.length > 0) {
  console.error(markdown);
  process.exit(1);
}

console.log(markdown);

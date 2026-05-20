import { describe, expect, it } from "vitest";
import { buildSceneReportDraft, buildStructuredQaPairs } from "@/lib/report-draft";
import { buildReportHtml } from "@/lib/report-export";
import { ConversationMaterial, ConversationRecord, ConversationTurn, SceneKey } from "@/store/app-store";

function createRecord({
  sceneId,
  sceneName,
  roleName,
  title,
  turns,
  materials = [],
}: {
  sceneId: SceneKey;
  sceneName: string;
  roleName: string;
  title: string;
  turns: ConversationTurn[];
  materials?: ConversationMaterial[];
}): ConversationRecord {
  return {
    id: `test-${sceneId}`,
    title,
    sceneId,
    sceneName,
    roleName,
    startedAt: "2026-05-18 16:29",
    duration: "03:56",
    materials,
    summary: "旧缓存摘要",
    reportType: "旧缓存报告",
    reportVerdict: "旧缓存结论",
    reportMetrics: [],
    reportSections: [
      {
        title: "旧缓存关键问答",
        items: ["串场缓存标记：袁家军旧访谈 / AI 全科网格员 / 场景驱动、数据赋能、流程再造"],
      },
    ],
    turns,
  };
}

describe("buildSceneReportDraft", () => {
  it("访谈报告只根据当前对话生成，不混入其他袁家军历史 case 的观点", () => {
    const turns: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "user",
        timestamp: "16:30:13",
        transcript: "请您看一下人工智能和数字政府领域相结合可以做一些什么，作为数据局应该如何牵头这个行动",
      },
      {
        id: "turn-2",
        speaker: "assistant",
        timestamp: "16:31:11",
        transcript: "人工智能和数字政务的结合，核心要落在“流程再造”和“决策辅助”两个维度。数据局首先要抓的是“一件事一次办”的智能审批系统，让AI跑通跨部门的材料核验，而不是让群众反复跑。更关键的是，用AI来做城市运行的风险预判，比如工地安全、防汛调度，把这些感知能力糅进“城市大脑”的底座里。我的思路是先把数据归集好、打通壁垒，再建一个“算力-算法-数据”三位一体的基础平台，数据局要当这个平台的运营者，而不是单纯的项目审批者。",
      },
      {
        id: "turn-3",
        speaker: "user",
        timestamp: "16:31:24",
        transcript: "那这个平台的顶层设计怎么落地呢",
      },
      {
        id: "turn-4",
        speaker: "assistant",
        timestamp: "16:32:31",
        transcript: "顶层设计落地，我把它拆成四个层面。第一是数据归集层：把所有政务数据按统一标准汇聚到市级数据仓。第二层是组织体制：成立跨部门的数字治理领导小组，由分管市领导挂帅，数据局做执行枢纽。第三层是实施路径：先跑通“一件事一次办”和智能审批两个高频场景，再逐步扩展到风险预警和民生服务。第四层是评估机制：用KPI考核部门的数据共享率、系统联通率和AI辅助决策采纳率，倒逼推进。",
      },
      {
        id: "turn-5",
        speaker: "user",
        timestamp: "16:32:49",
        transcript: "那这个数字政府的人工智能底座安全怎么设计，怎么在原有网络安全、数据安全基础上保证模型应用安全",
      },
      {
        id: "turn-6",
        speaker: "assistant",
        timestamp: "16:33:55",
        transcript: "底座安全必须纳入“三同步”原则——安全与业务同步规划、同步建设、同步运营。我强调三道防线：第一，数据分类分级，高敏数据不进训练集，只在“可用不可见”的加密沙箱里做模型调优；第二，模型本身要加输出权限链，AI的每一句答复背后都绑定审批流，不能绕过人工；第三，设立红蓝对抗机制，定期对模型做对抗攻击测试，从数据投毒、提示注入到越狱攻击，都纳入常态化运营。",
      },
    ];

    const draft = buildSceneReportDraft({
      sceneId: "interviewing",
      roleName: "袁家军",
      turns,
      materials: [],
    });
    const reportText = [
      draft.summary,
      draft.reportVerdict,
      ...draft.reportSections.flatMap((section) => [section.title, ...section.items]),
    ].join("\n");

    expect(reportText).toContain("流程再造");
    expect(reportText).toContain("决策辅助");
    expect(reportText).toContain("一件事一次办");
    expect(reportText).toContain("算力-算法-数据");
    expect(reportText).toContain("三同步");
    expect(reportText).toContain("红蓝对抗");
    expect(reportText).not.toContain("AI 全科网格员");
    expect(reportText).not.toContain("招商审批");
    expect(reportText).not.toContain("感知-决策-执行");
    expect(reportText).not.toContain("场景驱动、数据赋能、流程再造");
  });

  it("下载 HTML 时忽略历史缓存报告，只用当前对话重新生成", () => {
    const turns: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "user",
        timestamp: "16:30:13",
        transcript: "来问他你说原价元素是你好那个请您看一下人工智能和数字政府领域相结合可以做一些什么作为数据局他应该如何去签投这个行动",
      },
      {
        id: "turn-2",
        speaker: "assistant",
        timestamp: "16:31:11",
        transcript: "人工智能和数字政务的结合，核心要落在“流程再造”和“决策辅助”两个维度。我一直在推的方向上。数据局首先要抓的是“一件事一次办”的智能审批系统，让AI跑通跨部门的材料核验，而不是让群众反复跑。更关键的是，用AI来做城市运行的风险预判，比如工地安全、防汛调度，把这些感知能力糅进“城市大脑”的底座里。你问我怎么去签投行动？我的思路是先把数据归集好、打通壁垒，再建一个“算力-算法-数据”三位一体的基础平台，数据局要当这个平台的运营者，而不是单纯的项目审批者。可以继续谈这个平台的顶层设计怎么落地。",
      },
      {
        id: "turn-3",
        speaker: "user",
        timestamp: "16:31:24",
        transcript: "那这个平台的顶层设计怎么落地呢",
      },
      {
        id: "turn-4",
        speaker: "assistant",
        timestamp: "16:32:31",
        transcript: "顶层设计落地，我把它拆成四个层面。第一是数据归集层：把所有政务数据按统一标准汇聚到市级数据仓。第二层是组织体制：成立跨部门的数字治理领导小组，由分管市领导挂帅，数据局做执行枢纽。第三层是实施路径：先跑通“一件事一次办”和智能审批两个高频场景，再逐步扩展到风险预警和民生服务。第四层是评估机制：用KPI考核部门的数据共享率、系统联通率和AI辅助决策采纳率，倒逼推进。",
      },
      {
        id: "turn-5",
        speaker: "user",
        timestamp: "16:32:49",
        transcript: "那这个数字政府的人工智能底座安全怎么设计，怎么在原有网络安全、数据安全基础上保证模型应用安全",
      },
      {
        id: "turn-6",
        speaker: "assistant",
        timestamp: "16:33:55",
        transcript: "底座安全必须纳入“三同步”原则——安全与业务同步规划、同步建设、同步运营。我强调三道防线：第一，数据分类分级，高敏数据不进训练集，只在“可用不可见”的加密沙箱里做模型调优；第二，模型本身要加输出权限链，AI的每一句答复背后都绑定审批流，不能绕过人工；第三，设立红蓝对抗机制，定期对模型做对抗攻击测试，从数据投毒、提示注入到越狱攻击，都纳入常态化运营。",
      },
    ];
    const record: ConversationRecord = {
      ...createRecord({
        sceneId: "interviewing",
        sceneName: "访谈进行中",
        roleName: "袁家军",
        title: "袁家军访谈 · 05-18 16:29",
        turns,
      }),
      id: "conv-1779092991217-1779093237729",
      title: "袁家军访谈 · 05-18 16:29",
    };

    const html = buildReportHtml(record);

    expect(html).toContain("袁家军访谈 · 05-18 16:29");
    expect(html).toContain("流程再造");
    expect(html).toContain("决策辅助");
    expect(html).toContain("算力-算法-数据");
    expect(html).toContain("三同步");
    expect(html).not.toContain("AI 全科网格员");
    expect(html).not.toContain("场景驱动、数据赋能、流程再造");
  });

  it("面试报告下载只使用当前面试问答，不混入其他场景缓存", () => {
    const record = createRecord({
      sceneId: "interview",
      sceneName: "模拟面试",
      roleName: "乔布斯",
      title: "蔡菲亚产品经理面试 · 回归",
      turns: [
        {
          id: "turn-1",
          speaker: "assistant",
          timestamp: "10:00:00",
          transcript: "请介绍一次你主动砍掉低价值功能、保护核心体验的产品决策。",
        },
        {
          id: "turn-2",
          speaker: "user",
          timestamp: "10:01:20",
          transcript: "我接手一体化数字政府平台时发现有二十个模块，后来保留项目管理、应用治理、数字资源一本账和绩效评估，砍掉知识中心和应用工厂，因为它们不服务核心业务主线。",
        },
        {
          id: "turn-3",
          speaker: "assistant",
          timestamp: "10:02:00",
          transcript: "砍掉以后有没有用户反馈和长期使用数据能证明这个减法是对的？",
        },
        {
          id: "turn-4",
          speaker: "user",
          timestamp: "10:03:00",
          transcript: "采购需求几乎为零，交付过程中也没有部门愿意配合推进，侧面说明需求不强，下一步我会补使用频次和工单数据。",
        },
      ],
    });

    const html = buildReportHtml(record);

    expect(html).toContain("AI 面试评价报告");
    expect(html).toContain("产品减法");
    expect(html).toContain("知识中心");
    expect(html).toContain("应用工厂");
    expect(html).toContain("34/50");
    expect(html).not.toContain("串场缓存标记");
    expect(html).not.toContain("AI 全科网格员");
  });

  it("汇报报告下载只使用当前汇报互动，不混入其他场景缓存", () => {
    const record = createRecord({
      sceneId: "briefing",
      sceneName: "汇报演练",
      roleName: "乔布斯",
      title: "数据平台方案汇报 · 回归",
      turns: [
        {
          id: "turn-1",
          speaker: "user",
          timestamp: "11:00:00",
          transcript: "这次汇报数据平台如何支撑高质量数据加工、模型训练、场景应用和数据要素交易。",
        },
        {
          id: "turn-2",
          speaker: "assistant",
          timestamp: "11:01:00",
          transcript: "我先问三个点：链路跑通到哪一步，有没有可验证结果，下一步需要我拍什么板和给什么资源。",
        },
      ],
    });

    const html = buildReportHtml(record);

    expect(html).toContain("AI 汇报方案结论报告");
    expect(html).toContain("信息不足");
    expect(html).toContain("有效互动");
    expect(html).toContain("可验证结果");
    expect(html).not.toContain("串场缓存标记");
    expect(html).not.toContain("AI 全科网格员");
  });

  it("头脑风暴报告下载只使用当前风暴对话，不混入其他场景缓存", () => {
    const record = createRecord({
      sceneId: "brainstorm",
      sceneName: "头脑风暴",
      roleName: "乔布斯",
      title: "数字政府智能审批风暴 · 回归",
      turns: [
        {
          id: "turn-1",
          speaker: "user",
          timestamp: "12:00:00",
          transcript: "我们讨论数字政府底座平台，围绕应用数字资源一本账、资源申请和审批做智能化。",
        },
        {
          id: "turn-2",
          speaker: "assistant",
          timestamp: "12:01:00",
          transcript: "方向合理，但先问这本账用户真正用起来了吗。不要继续加功能，先把资源申请和审批做成一个智能审批智能体。",
        },
        {
          id: "turn-3",
          speaker: "user",
          timestamp: "12:02:00",
          transcript: "运营同学现在会配合数据局维护一本账和运营指标。",
        },
        {
          id: "turn-4",
          speaker: "assistant",
          timestamp: "12:03:00",
          transcript: "那就是运营在当人肉翻译机。真正智能化是把运营的经验、审批规则和判断标准编码进平台智能体。",
        },
      ],
    });

    const html = buildReportHtml(record);

    expect(html).toContain("AI 产品风暴结论报告");
    expect(html).toContain("智能审批智能体");
    expect(html).toContain("运营经验");
    expect(html).toContain("资源申请和审批");
    expect(html).not.toContain("串场缓存标记");
  });

  it("乔布斯苹果 AI 头脑风暴报告必须对齐当前对话，不退回通用模板", () => {
    const turns: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "user",
        timestamp: "19:06:12",
        transcript: "今天所有的公司都在谈 AI，那你怎么认为和定义苹果的 AI 产品呢",
      },
      {
        id: "turn-2",
        speaker: "assistant",
        timestamp: "19:06:35",
        transcript: "严谨路线这个词用得不错，但我要纠正一点：苹果不是在做AI产品，苹果在做的是让产品更智能。你看市面上那些公司，急着把AI贴在产品上，像贴一个标签——这不是做产品，这是做营销。苹果的AI只在两个地方生效：第一，它能不能让用户完成一件事时少点三次；第二，它能不能少打断用户一次。",
      },
      {
        id: "turn-3",
        speaker: "user",
        timestamp: "19:07:21",
        transcript: "我觉得我更偏向于一个 AI 的操作系统，如果说你来做这个 AI 的操作系统你会怎么去做设计呢",
      },
      {
        id: "turn-4",
        speaker: "assistant",
        timestamp: "19:07:49",
        transcript: "我不会做“AI操作系统”这个词——我要做的是一个你根本意识不到AI存在的操作系统。真正的设计只有三个核心：第一，系统必须理解你的意图，而不是等你给它指令；第二，所有智能处理都在设备本地完成，用户数据不上云；第三，交互界面要彻底消失，让用户通过目标而不是命令完成任务。",
      },
    ];

    const draft = buildSceneReportDraft({
      sceneId: "brainstorm",
      roleName: "乔布斯",
      turns,
      materials: [],
    });
    const reportText = [
      draft.summary,
      draft.reportVerdict,
      ...draft.reportSections.flatMap((section) => [section.title, ...section.items]),
    ].join("\n");
    const html = buildReportHtml(createRecord({
      sceneId: "brainstorm",
      sceneName: "头脑风暴",
      roleName: "乔布斯",
      title: "乔布斯头脑风暴 · 05-18 19:06",
      turns,
    }));

    expect(reportText).toContain("苹果路线");
    expect(reportText).toContain("产品自然变智能");
    expect(reportText).toContain("AI 操作系统");
    expect(reportText).toContain("意图理解");
    expect(reportText).toContain("设备本地");
    expect(reportText).toContain("界面消失");
    expect(reportText).toContain("少点三次");
    expect(reportText).not.toContain("第一版必须缩小到一个目标用户");
    expect(reportText).not.toContain("确定 MVP 场景");
    expect(html).toContain("乔布斯头脑风暴 · 05-18 19:06");
    expect(html).toContain("AI 操作系统");
    expect(html).toContain("设备本地");
    expect(html).not.toContain("第一版必须缩小到一个目标用户");
    expect(html).not.toContain("确定 MVP 场景");
  });

  it("乔布斯 Siri 头脑风暴报告必须使用材料主题和上下文，不把省略追问误判为旧模板", () => {
    const materials: ConversationMaterial[] = [
      {
        id: "material-1",
        label: "主题或问题",
        fileName: "主题或问题.txt",
        fileType: "text",
        previewMode: "text",
        source: "manual",
        summary: "ai+苹果产品怎么做",
        previewPages: [
          { page: 1, title: "主题或问题", blocks: ["ai+苹果产品怎么做"] },
        ],
      },
    ];
    const turns: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "user",
        timestamp: "10:34:05",
        transcript: "对啊产品应该怎么去做呢你有什么想法",
      },
      {
        id: "turn-2",
        speaker: "assistant",
        timestamp: "10:34:49",
        transcript: "别去追大模型的热点。苹果做AI，不是为了做聊天机器人，而是让设备更懂你。真正该问的不是“AI能加什么功能”，而是“哪些用户痛点是现在的设备死活解决不了的”。比如拍照时自动修掉杂物，或者语音备忘录里直接说“帮我把上周二下午那段讨论提取出来”——要让人感觉不到AI存在，只感觉更顺手。你想到什么具体场景是iPad或iPhone上现在做起来很别扭的？",
      },
      {
        id: "turn-3",
        speaker: "user",
        timestamp: "10:35:00",
        transcript: "我觉得你的Siri很变扭能不能把Siri做成一个超级助理",
      },
      {
        id: "turn-4",
        speaker: "assistant",
        timestamp: "10:35:39",
        transcript: "别扭是因为它一直在模仿人，却从来没真正理解你。超级助理不是让它更有知识，而是让它知道你此刻在做什么、要什么——在你需要前零点几秒就准备好。你觉得别扭的那个点，恰恰是不能靠堆功能解决的。给我一个真实的、让你最恼火的具体差事，我告诉你为什么它不该靠语音完成。",
      },
      {
        id: "turn-5",
        speaker: "user",
        timestamp: "10:36:58",
        transcript: "希望的是那个他的语音用模仿的语音",
      },
      {
        id: "turn-6",
        speaker: "assistant",
        timestamp: "10:37:44",
        transcript: "模仿你的声音？这个想法直觉是对的——声音是身份的延伸。但你要想清楚：超级助理的关键不是听起来像你，而是知道什么时候不该说话。如果它用你的声音说一堆废话，你会更烦躁。真正该问的是：你希望它用你的声音回复你，还是用它自己的声音但语气像你？前者是玩具，后者才是让设备消失的那个切口。",
      },
    ];

    const draft = buildSceneReportDraft({
      sceneId: "brainstorm",
      roleName: "乔布斯",
      turns,
      materials,
    });
    const reportText = [
      draft.summary,
      draft.reportVerdict,
      ...draft.reportSections.flatMap((section) => [section.title, ...section.items]),
    ].join("\n");
    const html = buildReportHtml(createRecord({
      sceneId: "brainstorm",
      sceneName: "头脑风暴",
      roleName: "乔布斯",
      title: "乔布斯头脑风暴 · 05-19 10:33",
      turns,
      materials,
    }));

    expect(reportText).toContain("Siri");
    expect(reportText).toContain("超级助理");
    expect(reportText).toContain("模仿用户声音");
    expect(reportText).toContain("什么时候该说");
    expect(reportText).toContain("iPhone");
    expect(reportText).toContain("iPad");
    expect(html).toContain("乔布斯头脑风暴 · 05-19 10:33");
    expect(html).toContain("Siri");
    expect(html).toContain("超级助理");
    expect(html).not.toContain("资源申请");
    expect(html).not.toContain("底座升级");
    expect(html).not.toContain("定义 MVP 边界");
  });

  it("访谈闪卡只展示改写后的自然问题，不展示元描述式提问意图", () => {
    const turns: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "user",
        timestamp: "22:03:00",
        transcript: "Hi Steven今天我们来讨论一下ai加苹果这个事情第一节我想跟你讨论一下ai是不是下一代计算革命你怎么考虑ai和PC互联网手机相比是否属于同等级的革命为什么",
      },
      {
        id: "turn-2",
        speaker: "assistant",
        timestamp: "22:03:30",
        transcript: "AI 是一次新的计算范式，但它只有被做进产品体验时才算革命。",
      },
      {
        id: "turn-3",
        speaker: "user",
        timestamp: "22:04:00",
        transcript: "好的那你怎么看ai会不会让App消失呢AV Store模式会不会被颠覆自然语言是不是新的UI",
      },
      {
        id: "turn-4",
        speaker: "assistant",
        timestamp: "22:04:40",
        transcript: "App 不会立刻消失，但自然语言会改变入口和分发方式。",
      },
      {
        id: "turn-5",
        speaker: "user",
        timestamp: "22:05:00",
        transcript: "好的那比如说你觉得苹果在ai时代最大的机会是什么他能不能比Open ai更接近个人ai影视和端推理册是否能成为你们的关键",
      },
      {
        id: "turn-6",
        speaker: "assistant",
        timestamp: "22:05:42",
        transcript: "苹果最大的机会是个人设备、隐私和端侧推理，把 AI 变成用户身边的智能层。",
      },
    ];

    const qaPairs = buildStructuredQaPairs({
      sceneId: "interviewing",
      roleName: "乔布斯",
      turns,
      contextText: "AI 苹果 App Store 自然语言 端侧推理",
    });
    const html = buildReportHtml(createRecord({
      sceneId: "interviewing",
      sceneName: "访谈进行中",
      roleName: "乔布斯",
      title: "乔布斯访谈 · 05-19 22:03",
      turns,
    }));

    expect(qaPairs[0].question).toContain("AI 是不是下一代计算革命");
    expect(qaPairs[1].question).toContain("App Store");
    expect(qaPairs[2].question).toContain("个人 AI");
    expect(html).toContain("改写后的提问");
    expect(html).not.toContain("追问被访谈对象的事实");
    expect(html).not.toContain("围绕「Hi Steven");
    expect(html).not.toContain("AV Store");
    expect(html).not.toContain("影视和端推理册");
  });

  it("访谈报告按实际有效知识主题生成闪卡，不截断为 5 张", () => {
    const prompts = [
      "AI 是不是下一代计算革命，和 PC、互联网、智能手机相比为什么重要",
      "AI 会不会让 App 消失，App Store 模式会不会被自然语言颠覆",
      "苹果在 AI 时代最大的机会是什么，隐私和端侧推理能不能成为关键优势",
      "下一代硬件入口里，AI 眼镜和手机相比谁更可能成为新入口",
      "如何理解并落地 AI 全科网格员协同",
      "公共数据平台和人工智能业务发展是什么关系",
    ];
    const answers = [
      "AI 是新的计算范式，但只有做进产品体验里才算革命。",
      "App 不会立刻消失，但自然语言会改变入口和分发方式。",
      "苹果最大的机会是个人设备、隐私和端侧推理，把 AI 变成用户身边的智能层。",
      "手机仍是主入口，AI 眼镜只有在显示、续航、隐私和场景成熟后才可能成为新入口。",
      "AI 全科网格员协同要先做事件标准化，再接入多源数据智能派单，并保留人工确认权。",
      "公共数据平台是底座，AI 是引擎，AI 业务会倒逼平台从批量交换升级为实时服务。",
    ];
    const turns: ConversationTurn[] = prompts.flatMap((prompt, index) => [
      {
        id: `turn-${index * 2 + 1}`,
        speaker: "user" as const,
        timestamp: `22:1${index}:00`,
        transcript: prompt,
      },
      {
        id: `turn-${index * 2 + 2}`,
        speaker: "assistant" as const,
        timestamp: `22:1${index}:30`,
        transcript: answers[index],
      },
    ]);

    const qaPairs = buildStructuredQaPairs({
      sceneId: "interviewing",
      roleName: "乔布斯",
      turns,
      contextText: "苹果 AI 产品 访谈",
    });
    const html = buildReportHtml(createRecord({
      sceneId: "interviewing",
      sceneName: "访谈进行中",
      roleName: "乔布斯",
      title: "乔布斯访谈 · 轮次回归",
      turns,
    }));

    expect(qaPairs).toHaveLength(6);
    expect(html).toContain("访谈闪卡 6");
  });

  it("产品风暴报告把连续轮次沉淀为主题闪卡，不按轮次机械铺开", () => {
    const turns: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "user",
        timestamp: "21:52:01",
        transcript: "我们讨论一下苹果 AI 产品应该怎么做",
      },
      {
        id: "turn-2",
        speaker: "assistant",
        timestamp: "21:52:28",
        transcript: "苹果不是在做 AI 产品，而是让产品自然变智能。第一判断标准是用户能不能少点几次、少被打断一次。",
      },
      {
        id: "turn-3",
        speaker: "user",
        timestamp: "21:53:03",
        transcript: "能不能把 Siri 做成一个超级助理",
      },
      {
        id: "turn-4",
        speaker: "assistant",
        timestamp: "21:53:33",
        transcript: "Siri 的问题不是知识少，而是模仿人却不理解你此刻在做什么。超级助理要从真实差事倒推。",
      },
      {
        id: "turn-5",
        speaker: "user",
        timestamp: "21:54:04",
        transcript: "那应该怎么做",
      },
      {
        id: "turn-6",
        speaker: "assistant",
        timestamp: "21:54:36",
        transcript: "先选一个反复发生的差事，比如找照片或整理语音备忘录，判断哪些步骤自动准备、哪些必须用户确认。",
      },
      {
        id: "turn-7",
        speaker: "user",
        timestamp: "21:55:02",
        transcript: "我希望它能用模仿的语音和我交流",
      },
      {
        id: "turn-8",
        speaker: "assistant",
        timestamp: "21:55:36",
        transcript: "模仿你的声音不是核心，核心是知道什么时候不该说话。保留设备声音但学习你的语气，可能比复制音色更像产品。",
      },
      {
        id: "turn-9",
        speaker: "user",
        timestamp: "21:56:00",
        transcript: "继续讲验证方式",
      },
      {
        id: "turn-10",
        speaker: "assistant",
        timestamp: "21:56:31",
        transcript: "验证要看唤醒成功率、单任务完成步数、跨 App 切换次数和用户是否觉得被打扰更少。",
      },
      {
        id: "turn-11",
        speaker: "user",
        timestamp: "21:57:08",
        transcript: "最后收束成下一步行动",
      },
      {
        id: "turn-12",
        speaker: "assistant",
        timestamp: "21:57:42",
        transcript: "下一步只做一个样例：选择语音备忘录提取会议结论，做两版声音方案，再用一周用户测试决定是否继续。",
      },
    ];

    const qaPairs = buildStructuredQaPairs({
      sceneId: "brainstorm",
      roleName: "乔布斯",
      turns,
      contextText: "苹果 AI Siri 超级助理 语音 模仿 声音 验证方式",
    });
    const html = buildReportHtml(createRecord({
      sceneId: "brainstorm",
      sceneName: "头脑风暴",
      roleName: "乔布斯",
      title: "乔布斯头脑风暴 · 05-19 21:52",
      turns,
    }));

    const questions = qaPairs.map((pair) => pair.question);
    const repeatedGeneric = questions.filter((question) => question.includes("围绕 Siri 和苹果设备上的真实别扭场景")).length;

    expect(qaPairs).toHaveLength(3);
    expect(new Set(questions).size).toBe(3);
    expect(repeatedGeneric).toBe(0);
    expect(html).toContain("用户议题");
    expect(html).not.toContain("改写后的提问");
    expect(html).not.toContain("追问被访谈对象");
    expect(questions.join("\n")).toContain("超级助理");
    expect(questions.join("\n")).toContain("声音");
    expect(questions.join("\n")).toContain("验证");
    expect(html).toContain("观点交锋卡 3");
    expect(html).toContain("语音备忘录提取会议结论");
  });
});

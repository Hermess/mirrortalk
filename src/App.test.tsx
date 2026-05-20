import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import App from "@/App";
import { buildSceneReportDraft } from "@/lib/report-draft";
import { buildReportHtml } from "@/lib/report-export";
import { ConversationMaterial, ConversationRecord, ConversationTurn, useAppStore } from "@/store/app-store";
import { useSessionStore } from "@/store/session-store";

const speechRecognitionInstances: MockSpeechRecognition[] = [];

type MockSpeechRecognitionResultEvent = {
  resultIndex: number;
  results: {
    length: number;
    0: {
      isFinal: boolean;
      0: {
        transcript: string;
      };
    };
  };
};

class MockSpeechRecognition {
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onresult: ((event: MockSpeechRecognitionResultEvent) => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    speechRecognitionInstances.push(this);
  }

  emit(text: string, isFinal = true) {
    this.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal,
          0: { transcript: text },
        },
      },
    });
  }
}

describe("App routing", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useSessionStore.getState().resetSession();
    window.history.pushState({}, "", "/");
    speechRecognitionInstances.length = 0;
    Object.defineProperty(window.navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        } as unknown as MediaStream),
      },
    });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      configurable: true,
      value: MockSpeechRecognition,
    });
  });

  it("根地址直接进入登录页且不展示工作台入口", async () => {
    render(<App />);

    expect(document.title).toBe("觅谈 MirrorTalk");
    expect(await screen.findByRole("heading", { name: "觅谈 MirrorTalk" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "登录" })).toBeInTheDocument();
    expect(screen.getAllByText("让每一次重要对话，都先被好好准备。").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "工作台" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "总览" })).not.toBeInTheDocument();
    expect(screen.queryByText("产品定位")).not.toBeInTheDocument();
    expect(screen.queryByText("开发版登录表单")).not.toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe("/login"));
  });

  it("未登录访问工作台会回到登录页", async () => {
    window.history.pushState({}, "", "/workspace");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "登录" })).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe("/login"));
  });

  it("登录完成后进入工作台", async () => {
    window.history.pushState({}, "", "/login");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "登录并进入" }));

    expect(await screen.findByRole("heading", { name: "你要进入哪一场对话？" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /面试官/ })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/workspace");
    expect(screen.getByRole("link", { name: "对话集锦" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "模型与热词" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "退出登录" })).toBeInTheDocument();
    expect(screen.queryByText(/Phase 2/)).not.toBeInTheDocument();
    expect(screen.queryByText("Ready Check")).not.toBeInTheDocument();
  });

  it("可以进入模型与热词设置并新增热词", async () => {
    window.history.pushState({}, "", "/login");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "登录并进入" }));
    fireEvent.click(await screen.findByRole("link", { name: "模型与热词" }));

    expect(await screen.findByRole("heading", { name: "模型配置" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "热词校准" })).toBeInTheDocument();
    expect(screen.getByText("把用户说话实时转成文字稿，并把热词校准后的结果交给对话模型。")).toBeInTheDocument();
    expect(screen.getByText("把 AI 生成的文字回复合成为语音，负责音色、语速、音调和播放格式。")).toBeInTheDocument();
    expect(screen.getByDisplayValue("豆包语音识别大模型（Seed-ASR）")).toBeInTheDocument();
    expect(screen.getByDisplayValue("豆包语音合成大模型（Seed-TTS 2.0）")).toBeInTheDocument();
    expect(screen.getByDisplayValue("deepseek-v4-flash")).toBeInTheDocument();
    expect(screen.getByDisplayValue("qwen3.6-plus")).toBeInTheDocument();
    expect(screen.getByLabelText("默认语音音色")).toHaveValue("doubao-vivi-2");
    expect(screen.getByRole("heading", { name: "联网搜索增强" })).toBeInTheDocument();
    expect(screen.getByText("访谈和头脑风暴可使用 SearXNG 补充公开知识。")).toBeInTheDocument();
    expect(screen.getByLabelText("开启联网搜索增强")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("开启联网搜索增强"));
    expect(screen.getByLabelText("开启联网搜索增强")).toBeChecked();
    fireEvent.change(screen.getByLabelText("搜索服务地址"), { target: { value: "http://127.0.0.1:8888" } });
    expect(screen.getByDisplayValue("http://127.0.0.1:8888")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "配置语音识别 STT" }));
    expect(screen.getByRole("dialog", { name: "配置语音识别 STT" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Base URL / 网关地址"), { target: { value: "https://api.mirrortalk.test/stt" } });
    expect(screen.getByDisplayValue("https://api.mirrortalk.test/stt")).toBeInTheDocument();
    expect(screen.getByLabelText("请求路径")).toHaveValue("/api/v3/sauc/bigmodel");
    expect(screen.getByLabelText("请求头 JSON")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "连接检查" }));
    expect(screen.getByText("连接正常")).toBeInTheDocument();
    expect(screen.getByLabelText("静音断句毫秒")).toBeInTheDocument();
    expect(screen.getByLabelText("流式识别")).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "保存配置" }));

    fireEvent.click(screen.getByRole("button", { name: "配置对话模型" }));
    expect(screen.getByRole("dialog", { name: "配置对话模型" })).toBeInTheDocument();
    expect(screen.getByLabelText("访谈场景启用联网增强")).toBeChecked();
    expect(screen.getByLabelText("联网搜索服务")).toHaveValue("SearXNG");
    fireEvent.change(screen.getByLabelText("SearXNG 地址"), { target: { value: "http://127.0.0.1:8888" } });
    expect(screen.getByLabelText("SearXNG 地址")).toHaveValue("http://127.0.0.1:8888");
    expect(screen.getByLabelText("搜索结果数")).toHaveValue(4);
    fireEvent.click(screen.getByRole("button", { name: "保存配置" }));

    fireEvent.change(screen.getByLabelText("热词"), { target: { value: "觅谈 MirrorTalk" } });
    fireEvent.click(screen.getByRole("button", { name: "添加热词" }));

    expect(screen.getByText("觅谈 MirrorTalk")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/settings");
  });

  it("可以查看对话集锦和文字详情，并按角色形成合集", async () => {
    window.history.pushState({}, "", "/login");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "登录并进入" }));
    fireEvent.click(await screen.findByRole("link", { name: "对话集锦" }));

    expect(await screen.findByRole("heading", { name: "对话集锦" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "角色集锦" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "场景集锦" })).toBeInTheDocument();
    expect(screen.queryByLabelText("搜索对话集锦")).not.toBeInTheDocument();
    const jobsCollectionLink = screen
      .getAllByRole("link", { name: /乔布斯/ })
      .find((link) => link.getAttribute("href")?.includes("/conversations/collections/roles/"));
    expect(jobsCollectionLink).toBeDefined();
    fireEvent.click(jobsCollectionLink!);
    expect(await screen.findByRole("heading", { name: "乔布斯 · 角色集锦" })).toBeInTheDocument();
    expect(window.location.pathname).toContain("/conversations/collections/roles/");
    expect(screen.getByText("AI 产品经理模拟面试")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "返回对话集锦" }));
    fireEvent.click(await screen.findByRole("link", { name: /全部对话/ }));
    expect(await screen.findByRole("heading", { name: "全部对话" })).toBeInTheDocument();
    expect(screen.getByLabelText("搜索对话集锦")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("搜索对话集锦"), { target: { value: "汇报质量评估" } });
    expect(screen.getByText("AI 产研流程推广汇报演练")).toBeInTheDocument();
    expect(screen.queryByText("AI 产品经理模拟面试")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("搜索对话集锦"), { target: { value: "AI 产品经理" } });
    fireEvent.click(screen.getByRole("link", { name: /AI 产品经理模拟面试/ }));

    expect(await screen.findByRole("heading", { name: "AI 产品经理模拟面试" })).toBeInTheDocument();
    expect(screen.getAllByText("用户语音文字稿").length).toBeGreaterThan(0);
    expect(screen.getAllByText("AI 语音回复文字稿").length).toBeGreaterThan(0);
    expect(screen.getByText("AI 面试评价报告")).toBeInTheDocument();
    expect(screen.getByText("综合评分")).toBeInTheDocument();
    expect(screen.getAllByText(/建议进入下一轮/).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "材料在线预览" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "预览 候选人简历.pdf" })).toBeInTheDocument();
    expect(screen.getByText("PDF 在线预览")).toBeInTheDocument();
    expect(screen.getByTitle("候选人简历.pdf 在线预览")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "预览 岗位 JD" }));
    expect(screen.getByText("手填文本预览")).toBeInTheDocument();
    expect(screen.getByText("JD 原文摘录")).toBeInTheDocument();
    expect(screen.getByText("下载 HTML 报告")).toBeInTheDocument();
    expect(screen.getAllByText(/目标用户是谁/).length).toBeGreaterThan(0);
    expect(window.location.pathname).toBe("/conversations/conv-interview-demo");
  });

  it("导出的场景报告不包含完整对话和上传材料正文，只保留输入文字与文件名", () => {
    const record = useAppStore.getState().conversationRecords.find((item) => item.id === "conv-interview-demo");
    expect(record).toBeDefined();

    const html = buildReportHtml(record!);

    expect(html).toContain("用户输入文字");
    expect(html).toContain("岗位 JD");
    expect(html).toContain("负责 AI 助手类产品规划");
    expect(html).toContain("上传文件");
    expect(html).toContain("候选人简历.pdf");
    expect(html).toContain("不展开完整对话");
    expect(html).not.toContain("目标用户是谁");
    expect(html).not.toContain("研发知识助手");
    expect(html).not.toContain("AI 语音回复文字稿");
    expect(html).not.toContain("用户语音文字稿");
  });

  it("面试报告按真实问答评分并区分已验证薄弱点和待验证项", () => {
    const baseRecord = useAppStore.getState().conversationRecords.find((item) => item.id === "conv-interview-demo");
    expect(baseRecord).toBeDefined();

    const html = buildReportHtml({
      ...baseRecord!,
      id: "conv-jobs-interview-review",
      title: "乔布斯面试 · 05-17 19:31",
      roleName: "乔布斯",
      duration: "05:39",
      turns: [
        {
          id: "assistant-subtract",
          speaker: "assistant",
          timestamp: "19:32:29",
          transcript: "你说你擅长做业务和技术之间的桥梁——这听起来像是被动适应。但对我来说，产品经理不是桥梁，是导火索。你要点燃研发、点燃业务、点燃用户。你做过七年平台产品，但我没听你讲过你主动砍掉过什么。告诉我，在数字政府那个“一体化中枢”里，你放弃过哪个功能、哪个模块来保护核心体验？",
        },
        {
          id: "user-subtract-answer",
          speaker: "user",
          timestamp: "19:34:39",
          transcript: "我以一体化数字政府平台为例，这个平台功能非常冗余，多达20个模块。我梳理出核心业务主线是以项目为源头追溯项目建设资金和运维资金，以应用为核心进行应用治理，围绕应用的数字资源一本账登记、资源超市申请审批、应用指标计算、评估报告和绩效评估。额外多出来的知识中心没有必要，因为它管的是应用，不是给运维人员建设知识；应用工厂也不是非必要，因为用户只要把核心数据报过来，不需要统一监管实际开发，所以这一部分可以砍掉。",
        },
        {
          id: "assistant-feedback",
          speaker: "assistant",
          timestamp: "19:35:20",
          transcript: "好，你砍掉了知识中心和应用工厂，知道不该做什么，这很好。但我要追问你——砍掉之后你看到真正的反馈了吗？用户自己认可你的取舍吗？他们有没有回来找你，说没了应用工厂他们的开发更痛苦了？你的平台现在是在提供服务，还是在限制创造力？你砍掉之后，用户的长期使用数据能验证你的这次减法是对的吗？",
        },
        {
          id: "user-feedback-answer",
          speaker: "user",
          timestamp: "19:36:00",
          transcript: "可以的，我们在实际项目过程中发现用户对这两块的采购需求几乎为零，实际上是不需要的，很好地印证了我们不需要往这一块进行研发投入。第二是在交付过程中发现这一块工作基本没人愿意配合，无法推进，因此也侧面印证了需求不强烈。",
        },
        {
          id: "assistant-third-unanswered",
          speaker: "assistant",
          timestamp: "19:36:42",
          transcript: "用户沉默不等于你做得对。我问你：砍掉之后，有没有出现过因为缺少应用工厂，导致数据应用开发周期变长的情况？还有，你简历里说要做数据治理、数据仓库建模，这些模块你做减法的逻辑是什么？告诉我你真正在意的那个度量指标。",
        },
      ],
    } as ConversationRecord);

    expect(html).toContain("考查产品减法与优先级判断");
    expect(html).toContain("考查结果闭环");
    expect(html).toContain("知识中心");
    expect(html).toContain("应用工厂");
    expect(html).toContain("采购需求接近为零");
    expect(html).toContain("专业知识与技能");
    expect(html).toContain("满分");
    expect(html).toContain("本次得分");
    expect(html).toContain("覆盖率说明");
    expect(html).toContain("失败/受阻项目复盘本次没有被正式提问");
    expect(html).toContain("待验证项");
    expect(html).toContain("战略判断能力正向证据");
    expect(html).toContain("JD 能力矩阵覆盖不足");
    expect(html).toContain("数据治理建模方法论本次 0 覆盖");
    expect(html).not.toContain("需要训练更短、更结构化表达");
    expect(html).not.toContain("失败复盘缺失");
    expect(html).not.toContain("我从来不做用户调研");
    expect(html).not.toContain("产品决策最后只有两个裁判");
  });

  it("访谈导出为 HTML 闪卡，其他报告导出为 16:9 页面", () => {
    const interviewing = useAppStore.getState().conversationRecords.find((item) => item.id === "conv-interviewing-demo");
    const briefing = useAppStore.getState().conversationRecords.find((item) => item.id === "conv-briefing-demo");
    expect(interviewing).toBeDefined();
    expect(briefing).toBeDefined();

    const flashcardHtml = buildReportHtml(interviewing!);
    const briefingHtml = buildReportHtml(briefing!);

    expect(flashcardHtml).toContain("访谈目标");
    expect(flashcardHtml).toContain("访谈闪卡 1");
    expect(flashcardHtml).toContain("提问意图");
    expect(flashcardHtml).toContain("费曼观点提炼");
    expect(flashcardHtml).toContain("核心观点");
    expect(flashcardHtml).toContain("structured-row");
    expect(flashcardHtml).toContain("aspect-ratio: 16 / 9");
    expect(briefingHtml).toContain("本次汇报目标");
    expect(briefingHtml).toContain("汇报质量评估");
    expect(briefingHtml).toContain("方案薄弱点定位");
    expect(briefingHtml).toContain("Saul Bass");
  });

  it("四个场景报告都输出专业场景结论，不退化成简单纪要", () => {
    const turns: ConversationTurn[] = [
      { id: "t-1", speaker: "user", transcript: "我汇报数据平台已经支撑模型训练和数据交易试点，下一步需要资源支持。", timestamp: "19:00:00" },
      { id: "t-2", speaker: "assistant", transcript: "我需要看到链路跑通证据和拍板事项。", timestamp: "19:00:08" },
    ];
    const materials: ConversationMaterial[] = [
      {
        id: "m-1",
        label: "汇报材料",
        fileName: "项目进展.pptx",
        fileType: "pptx",
        source: "uploaded" as const,
        previewMode: "converted-pdf" as const,
        summary: "项目进展材料",
        previewPages: [],
      },
    ];
    const briefing = buildSceneReportDraft({ sceneId: "briefing", roleName: "乔布斯", turns, materials });
    const interview = buildSceneReportDraft({ sceneId: "interview", roleName: "乔布斯", turns, materials: [] });
    const interviewing = buildSceneReportDraft({ sceneId: "interviewing", roleName: "乔布斯", turns, materials: [] });
    const brainstorm = buildSceneReportDraft({ sceneId: "brainstorm", roleName: "乔布斯", turns, materials: [] });

    expect(briefing.reportSections.map((section) => section.title)).toEqual(
      expect.arrayContaining(["本次汇报目标", "汇报质量评估", "后续行动"]),
    );
    expect(briefing.reportSections.flatMap((section) => section.items).join("")).toContain("被汇报对象");
    expect(briefing.reportSections.flatMap((section) => section.items).join("")).toContain("领导或客户");
    expect(interview.reportSections.map((section) => section.title)).toContain("综合能力评估");
    expect(interview.reportSections.flatMap((section) => section.items).join("")).toContain("面试官");
    expect(interviewing.reportSections.map((section) => section.title)).toContain("关键问答记录");
    expect(interviewing.reportSections.flatMap((section) => section.items).join("")).toContain("被访谈对象");
    expect(brainstorm.reportSections.map((section) => section.title)).toContain("产品洞察提炼");
    expect(brainstorm.reportSections.flatMap((section) => section.items).join("")).toContain("产品咨询专家");
  });

  it("访谈闪卡按知识主题忠实沉淀，不编造不存在的案例或复制其他轮次", () => {
    const baseRecord = useAppStore.getState().conversationRecords.find((item) => item.id === "conv-interviewing-demo");
    expect(baseRecord).toBeDefined();

    const html = buildReportHtml({
      ...baseRecord!,
      id: "conv-yuan-jiajun-review",
      title: "袁家军访谈 · 05-17 19:18",
      roleName: "袁家军",
      turns: [
        {
          id: "user-digital-government",
          speaker: "user",
          timestamp: "19:18:32",
          transcript: "你好圆书记就是您是数字正服领域的专家在现在这个人工智能时代您觉得数字政府这个产品业务应该如何发展来适应人工智能的进程",
        },
        {
          id: "assistant-digital-government",
          speaker: "assistant",
          timestamp: "19:18:42",
          transcript: "数字政府要适应人工智能时代，核心是构建“感知-决策-执行”的闭环体系。第一步是夯实一体化数据底座，打破跨部门和区域的数据壁垒；第二步是聚焦高频场景，比如招商审批、应急调度、民生服务，用大模型可以辅助决策、生成草案，但不能取代人的最终审批。我强调“急用先行”，从流程再造入手，让AI嵌入政务枢纽，而不是简单叠加一个机器人。后续可以深入谈谈AI驱动下的“整体智治”如何落地。",
        },
        {
          id: "user-business",
          speaker: "user",
          timestamp: "19:20:12",
          transcript: "那 这个主要的业务",
        },
        {
          id: "assistant-business",
          speaker: "assistant",
          timestamp: "19:20:24",
          transcript: "主要的业务方向是“场景驱动、数据赋能、流程再造”。我抓三个重点：一是政务服务“一网通办”升级为智能审批助手，二是城市运行“一网统管”建成基于大模型的决策沙盘和事件预警，三是基层治理实现“AI全科网格员”协同。关键不是上一套模型就完事，而是把高频事项拆解成算法、建指标、定权责，让AI做数据的归集者和风险的提示者，人做最终决策者。如果继续深入，我可以谈谈具体哪个场景的落地做法。",
        },
        {
          id: "user-grid",
          speaker: "user",
          timestamp: "19:20:50",
          transcript: "怎么去理解这个基层治理实现ai全科网格员协同呢这个事情应该怎么去做",
        },
        {
          id: "assistant-grid",
          speaker: "assistant",
          timestamp: "19:21:01",
          transcript: "“AI全科网格员协同”本质是把基层治理的触角数字化、智能化。具体做法分三步：第一步，把网格员日常巡查的事件比如违建、消防隐患、独居老人关怀等全部标准化，形成结构化标签和事件库；第二步，部署一个轻量级大模型，自动接收12345、城管、社区摄像头等多源数据，进行智能派单、风险预判，并生成处置建议草案；第三步，保留网格员的现场核实和最终确认权，AI只做减负工具，不替代人。我特别强调要选取一到两个街道先试点，三个月内跑通高频事件，再逐步扩面。",
        },
        {
          id: "user-data-platform",
          speaker: "user",
          timestamp: "19:21:32",
          transcript: "那比如说在这个过程中我们说离不开数据这个原料那原来建成的公共数据平台和人工智能这个业务发展是什么关系呢",
        },
        {
          id: "assistant-data-platform",
          speaker: "assistant",
          timestamp: "19:21:43",
          transcript: "公共数据平台和人工智能业务不是两张皮，而是底座与引擎的关系。公共数据平台解决的是数据归集、清洗、标准治理和安全管控这些基础问题，它把分散在各部门的“死数据”变成可用、可信、可流通的“活数据”。AI模型能不能跑通、跑准，很大程度上取决于这个底座的厚度和质量。我反复讲“急用先行”，但数据底座得先行一步。同时反过来，AI业务也会倒逼公共数据平台进行迭代——比如要支撑大模型推理就必须把接口从批量交换升级为实时服务、把数据标签从业务属性升级为语义理解。这本质上是一场从“数据仓库”向“数据智能枢纽”的升级。",
        },
      ],
    } as ConversationRecord);

    expect(html).toContain("改写后的提问");
    expect(html).toContain("数字政府产品和业务如何适应人工智能时代");
    expect(html).toContain("这个方向主要涉及哪些业务？");
    expect(html).toContain("AI 全科网格员协同");
    expect(html).toContain("原有公共数据平台与人工智能业务发展是什么关系");
    expect(html).toContain("感知-决策-执行");
    expect(html).toContain("场景驱动、数据赋能、流程再造");
    expect(html).toContain("结构化标签和事件库");
    expect(html).toContain("公共数据平台是底座，AI 业务是引擎");
    expect(html).toContain("AI 业务会倒逼平台实时化、语义化");
    expect(html).toContain("structured-row");
    expect(html).toContain("业务方向");
    expect(html).toContain("反向倒逼");
    expect(html).not.toContain("故宫");
    expect(html).not.toContain("资源盘点");
    expect(html).not.toContain("臃肿平台");
    expect(html).not.toContain("不要把 AI 当作给臃肿平台加功能的装饰");
    expect(html).not.toContain("整理后的提问");
    expect(html).not.toContain("数字正服");
  });

  it("产品风暴报告忠实对应数字政府一本账智能化对话，不退回通用占位模板", () => {
    const html = buildReportHtml({
      id: "conv-brainstorm-review",
      sceneId: "brainstorm",
      sceneName: "头脑风暴",
      roleName: "乔布斯",
      title: "乔布斯头脑风暴 · 05-17 19:45",
      startedAt: "2026-05-17 19:45",
      duration: "05:31",
      materials: [
        {
          id: "material-platform",
          label: "参考材料",
          fileName: "平台智能化2.0_方向说明.pdf",
          fileType: "pdf",
          source: "uploaded",
          previewMode: "native-pdf",
          summary: "数字政府平台智能化材料",
          previewPages: [],
        },
      ],
      turns: [
        {
          id: "user-platform",
          speaker: "user",
          timestamp: "19:46:57",
          transcript: "Hello我们现在来讨论一下人工智能加数字政府到底能做一些什么。原有平台是为政府数字化业务提供支撑的底座平台，核心会管应用以及应用配套的数字资源，形成应用数字资源一本账，保证数字政府建设有成效合一有绩效可考评。你觉得参考材料给出的数字化推进方向合理吗？",
        },
        {
          id: "assistant-platform",
          speaker: "assistant",
          timestamp: "19:47:52",
          transcript: "方向是合理的，但我有一个更尖锐的问题。你们现在这本账，用户真正用起来了吗？材料里提到“资源散、过程断、价值虚”——这三个问题本质上是同一个问题：平台没有给用户一个让人忍不住想用的体验。你们不是在加功能，而是在重构用户和资源之间的关系。我的建议是：先砍掉所有不直接提升一线用户效率的环节，只保留一个核心体验——用户只要说一句话，平台就能自动完成资源发现、匹配和审批。你觉得这个单点体验能做到吗？",
        },
        {
          id: "user-operation",
          speaker: "user",
          timestamp: "19:48:15",
          transcript: "我觉得可以做到，目前各地只要运营同学开展整体运营都是有数据可依的，各个数据局也会特别配合我们去完成这个一本账以及相关核心运营指标的监控。",
        },
        {
          id: "assistant-operation",
          speaker: "assistant",
          timestamp: "19:49:08",
          transcript: "你说运营同学能配合，那很好，但这就是我想问的核心问题——你们是打算让运营一直当人肉翻译机吗？我的直觉是，你们现在这套“一本账”靠的是运营同学的经验和判断，那不是智能，那是人在跑流程。真正的智能化，不是让运营手动配合，而是把运营的经验、规则、判断直接变成平台自己的智能体。用户一句话，平台自己理解、自己跑通，不需要再找运营。你们认真想过怎么把运营的脑子装进平台吗？",
        },
        {
          id: "user-how",
          speaker: "user",
          timestamp: "19:49:23",
          transcript: "那你觉得我们应该怎么去做呢，这个平台的智能化进程？",
        },
        {
          id: "assistant-how",
          speaker: "assistant",
          timestamp: "19:50:11",
          transcript: "第一步，砍掉所有不直接产生价值的中间层。不要先搞底座升级，也不要先做算力管理——那些都是工程师的自嗨。选一个最高频、最痛的点：资源申请和审批。做一个智能体，用户只需要说一句话，平台自动理解意图、匹配资源、走完审批。把运营同学的经验、规则、判断全部编码进这个智能体里。其他能力以后再加。你们愿意从这一个点开始吗？",
        },
        {
          id: "user-route",
          speaker: "user",
          timestamp: "19:50:24",
          transcript: "愿意的，那你能展开讲一讲我们整体的推进路线吗？",
        },
        {
          id: "assistant-route",
          speaker: "assistant",
          timestamp: "19:51:22",
          transcript: "好，路线很简单，就三步。第一步，智能审批智能体，三个月内做出来，做到极致——用户说一句话，平台自动匹配资源、走完审批，运营不需要介入。第二步，这个智能体跑通之后，把它的对话记录、审批决策、资源匹配逻辑全部沉淀成数据——那些数据就是你们训练下一个智能体的燃料。第三步，等这个单点站稳了，再横向复制到目录编制、数据普查、治理闭环。别贪多，别同时开工。你们评估一下，三个月够不够把一个场景做到让人惊艳？",
        },
      ],
    } as ConversationRecord);

    expect(html).toContain("应用数字资源一本账");
    expect(html).toContain("观点交锋卡 1");
    expect(html).toContain("观点交锋卡 3");
    expect(html).toContain("乔布斯专家观点");
    expect(html).toContain("用户真正用起来了吗");
    expect(html).toContain("人肉翻译机");
    expect(html).toContain("资源申请和审批");
    expect(html).toContain("智能审批智能体");
    expect(html).toContain("三个月内做出来");
    expect(html).toContain("运营经验未数字化");
    expect(html).toContain("单点极致");
    expect(html).toContain("后续行动 1/2");
    expect(html).toContain("后续行动 2/2");
    expect(html).toContain("基线数据待填项");
    expect(html).toContain("Owner：产品负责人");
    expect(html).toContain("Deadline：报告确认前");
    expect(html).toContain("每日单量");
    expect(html).toContain("审批流程人工干预次数");
    expect(html).not.toContain("<h2>风暴过程记录</h2>");
    expect(html).not.toContain("乔布斯专家观点：乔布斯专家观点");
    expect(html).not.toContain("将初始想法收敛成目标用户");
    expect(html).not.toContain("风险意识是必要的");
    expect(html).not.toContain("确定 MVP 场景、负责人、成功指标和复盘日期");
  });

  it("汇报报告在有效互动少于三轮时只生成初稿并标注薄弱点来源", () => {
    const html = buildReportHtml({
      id: "conv-briefing-thin-review",
      sceneId: "briefing",
      sceneName: "汇报演练",
      roleName: "乔布斯",
      title: "乔布斯汇报演练 · 高质量数据加工",
      startedAt: "2026-05-17 18:43",
      duration: "02:00",
      materials: [
        {
          id: "material-briefing",
          label: "汇报材料",
          fileName: "数栖平台产品介绍-V5.6.0.pptx",
          fileType: "pptx",
          source: "uploaded",
          previewMode: "converted-pdf",
          summary: "数据平台/高质量数据加工/模型训练/数据要素交易相关材料。",
          previewPages: [],
        },
      ],
      turns: [
        {
          id: "user-briefing-one",
          speaker: "user",
          timestamp: "18:43:00",
          transcript: "您好，本次我想汇报海纳数据平台如何支撑高质量数据及加工。高质量数据通过平台采集、加工、标注，形成可供模型训练或读取的数据，支撑重大场景应用开发，并转为可交易数据上架到杭州数交所进行数据要素推广销售。我的汇报结束了。",
        },
        {
          id: "assistant-briefing-one",
          speaker: "assistant",
          timestamp: "18:43:34",
          transcript: "我现在只追问三个决策点：这条链路今天跑通到哪一步？已经产生了哪些可验证结果？下一步你要我拍板的是资源、试点客户，还是合规口径？",
        },
      ],
    } as ConversationRecord);

    expect(html).toContain("信息不足，仅生成初稿");
    expect(html).toContain("本轮只有 1 轮有效互动");
    expect(html).toContain("综合评分");
    expect(html).toContain("信息不足");
    expect(html).toContain("客户态度");
    expect(html).toContain("未形成明确态度");
    expect(html).toContain("来源：用户汇报原文");
    expect(html).toContain("来源：模板推断，未经对话验证");
    expect(html).toContain("来源：对话轮次2");
    expect(html).not.toContain("36/50");
    expect(html).not.toContain("原则认可");
  });

  it("工作台补齐材料后进入实时对话页", async () => {
    window.history.pushState({}, "", "/login");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "登录并进入" }));
    fireEvent.click(await screen.findByRole("button", { name: /面试官/ }));
    fireEvent.change(await screen.findByLabelText("选择简历文件"), {
      target: { files: [new File(["resume"], "候选人简历.pdf", { type: "application/pdf" })] },
    });
    await waitFor(() => {
      expect(useAppStore.getState().materials.find((material) => material.label === "简历")?.status).toBe("ready");
    });
    fireEvent.change(screen.getByLabelText("填写岗位 JD"), {
      target: { value: "负责 AI 助手规划、用户研究和跨团队推进。" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存岗位 JD" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "进入实时对话" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "进入实时对话" }));

    expect(await screen.findByRole("heading", { name: "模拟面试" })).toBeInTheDocument();
    expect(screen.getByText("点麦克风开始持续对话")).toBeInTheDocument();
    expect(screen.getByText("内容由 AI 生成")).toBeInTheDocument();
    expect(screen.getAllByText("一场真正的面试").length).toBeGreaterThan(0);
    expect(screen.getByText("简历与岗位要求")).toBeInTheDocument();
    expect(await screen.findByText("PDF 原文预览")).toBeInTheDocument();
    expect(screen.getAllByText("候选人简历.pdf").length).toBeGreaterThan(0);
    expect(screen.getByText("最终产物：AI 面试评价报告")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "隐藏字幕" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始语音会话" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开启麦克风" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "隐藏材料" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "关闭语音播报" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "结束对话" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "发送" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    await waitFor(() => expect(screen.getByText("麦克风已打开，正在采集语音")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "关闭麦克风" })).toBeInTheDocument();
    expect(screen.getByText("正在听")).toBeInTheDocument();
    expect(screen.getByText("你开始说话后，字幕会出现在这里。")).toBeInTheDocument();
    expect(screen.getByText(/自然停顿 5.5 秒/)).toBeInTheDocument();
    await act(async () => {
      speechRecognitionInstances[0].emit("我负责过 AI 助手项目", true);
    });
    expect(screen.getByText("我负责过 AI 助手项目")).toBeInTheDocument();
    expect(screen.getByText(/这一段还偏短，继续说几句我再接/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "结束本轮并让 AI 回复" }));
    expect(screen.getByText("通话字幕")).toBeInTheDocument();
    expect(screen.getByText("我在想")).toBeInTheDocument();
    expect(screen.queryByText(/我什么时候接话/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "打断 AI 回复" }));
    expect(screen.getByRole("button", { name: "暂停语音交流" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "暂停语音交流" }));
    expect(screen.getByText("已暂停")).toBeInTheDocument();
    expect(screen.getByText("点击中央按钮恢复")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "恢复语音交流" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "隐藏材料" }));
    expect(screen.getByRole("button", { name: "查看材料" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "隐藏字幕" }));
    expect(screen.getByRole("button", { name: "显示字幕" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    expect(screen.getByRole("button", { name: "开启语音播报" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/conversation");
  });

  it("旧的语音识别实例停止后不会在下一轮重连造成重复应答", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            reply_text: "我是乔布斯。这个回答我收到，我会继续追问真实指标。",
          },
        }),
      }),
    );
    useSessionStore.getState().login("qa@example.com");
    const store = useAppStore.getState();
    store.upsertMaterial({
      sceneId: "interview",
      label: "简历",
      fileName: "候选人简历.pdf",
      fileType: "pdf",
      previewMode: "native-pdf",
      previewMimeType: "application/pdf",
      previewUrl: "data:application/pdf;base64,JVBERi0xLjQK",
      summary: "候选人负责 AI 产品落地。",
    });
    store.upsertMaterial({
      sceneId: "interview",
      label: "岗位 JD",
      fileName: "岗位 JD",
      inputType: "text",
      previewMode: "text",
      summary: "负责 AI 助手规划、用户研究和跨团队推进。",
    });
    window.history.pushState({}, "", "/conversation");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "关闭语音播报" }));
    fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    await waitFor(() => expect(screen.getByText("麦克风已打开，正在采集语音")).toBeInTheDocument());

    const firstRecognition = speechRecognitionInstances[0];
    await act(async () => {
      firstRecognition.emit("我负责过 AI 助手项目，从需求调研到上线复盘都参与了，结果也形成了团队模板", true);
    });
    fireEvent.click(screen.getByRole("button", { name: "结束本轮并让 AI 回复" }));

    await waitFor(() => expect(firstRecognition.onend).toBeNull());
    await waitFor(() => expect(speechRecognitionInstances.length).toBe(2));
    const recognitionCountAfterReply = speechRecognitionInstances.length;

    await act(async () => {
      firstRecognition.onend?.();
    });

    expect(speechRecognitionInstances).toHaveLength(recognitionCountAfterReply);
    expect(screen.queryByText(/我是乔布斯。这个回答我收到/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/这个回答我收到，我会继续追问真实指标/)).toHaveLength(1);
  });
});

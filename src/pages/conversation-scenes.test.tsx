import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Conversation from "@/pages/Conversation";
import { SceneKey, useAppStore } from "@/store/app-store";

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

class MockSpeechSynthesisUtterance {
  text: string;
  lang = "";
  rate = 1;
  pitch = 1;
  volume = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

function renderConversation(sceneId: SceneKey) {
  const store = useAppStore.getState();
  store.resetWorkspaceDraft();
  store.setSelectedScene(sceneId);

  if (sceneId === "interview") {
    store.upsertMaterial({
      sceneId,
      label: "简历",
      fileName: "候选人简历.pdf",
      fileType: "pdf",
      previewUrl: "data:application/pdf;base64,JVBERi0=",
      previewMimeType: "application/pdf",
      previewMode: "native-pdf",
      previewMessage: "PDF 原文已载入，可直接在线预览。",
      summary: "候选人真实简历内容",
      content: "候选人真实简历内容",
    });
    store.upsertMaterial({ sceneId, label: "岗位 JD", fileName: "岗位 JD.txt", inputType: "text", summary: "负责模型应用落地", content: "负责模型应用落地" });
  }

  if (sceneId === "interviewing") {
    store.upsertMaterial({ sceneId, label: "访谈主题", fileName: "访谈主题.txt", inputType: "text", summary: "AI 工具采用访谈", content: "AI 工具采用访谈\n最近一次使用 AI 工具的场景\n放弃原因" });
  }

  if (sceneId === "briefing") {
    store.upsertMaterial({
      sceneId,
      label: "汇报材料",
      fileName: "三中枢人工智能应用实践.pptx",
      fileType: "pptx",
      previewUrl: "data:application/pdf;base64,JVBERi0=",
      previewMimeType: "application/pdf",
      previewMode: "converted-pdf",
      previewMessage: "LibreOffice 已转换为 PDF 预览。",
      summary: "真实汇报材料",
      content: "第 1 页\n汇报目标\n第 2 页\n关键进展",
    });
  }

  if (sceneId === "brainstorm") {
    store.upsertMaterial({ sceneId, label: "主题或问题", fileName: "主题或问题.txt", inputType: "text", summary: "提升 AI 产研流程采用率", content: "提升 AI 产研流程采用率\n约束：不能只做培训" });
  }

  return render(
    <MemoryRouter>
      <Conversation />
    </MemoryRouter>,
  );
}

describe("Conversation scenes", () => {
  beforeEach(() => {
    vi.useRealTimers();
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

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ["interview", "模拟面试", "简历与岗位要求", "AI 面试评价报告", "PDF 原文预览"],
    ["interviewing", "访谈进行中", "访谈主题与提纲", "AI 访谈报告", "已读取文件文本"],
    ["briefing", "汇报演练", "汇报材料翻页预览", "AI 汇报方案结论报告", "LibreOffice PDF 预览"],
    ["brainstorm", "头脑风暴", "讨论主题与参考材料", "AI 产品风暴结论报告", "已读取文件文本"],
  ] as const)("检查 %s 场景的材料预览和产物定位", (sceneId, title, materialTitle, reportName, previewLabel) => {
    renderConversation(sceneId);

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: materialTitle })).toBeInTheDocument();
    expect(screen.getByText(`最终产物：${reportName}`)).toBeInTheDocument();
    expect(screen.getByText(previewLabel)).toBeInTheDocument();
  });

  it("对话页底部提供补充材料入口，材料面板提示只读和引用高亮规则", () => {
    renderConversation("interview");

    expect(screen.getByRole("button", { name: "补充材料" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加材料" })).toBeInTheDocument();
    expect(screen.getByText("材料面板只读")).toBeInTheDocument();
    expect(screen.getByText("AI 引用过的片段会在这里高亮，补充新材料后会从下一轮起进入上下文。")).toBeInTheDocument();
  });

  it("点击补充材料会打开可上传和填写的材料弹窗", () => {
    renderConversation("interview");

    fireEvent.click(screen.getByRole("button", { name: "补充材料" }));

    expect(screen.getByRole("dialog", { name: "补充材料" })).toBeInTheDocument();
    expect(screen.getByLabelText("补充选择简历文件")).toBeInTheDocument();
    expect(screen.getByLabelText("补充填写岗位 JD")).toBeInTheDocument();
  });

  it("补充上传的材料会被解析入库，并进入下一轮模型请求上下文", async () => {
    let dialogueRequestBody: unknown = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url === "/api/attachments/preview") {
          return {
            ok: false,
            json: async () => ({}),
          } as Response;
        }

        if (url === "/api/dialogue/reply") {
          dialogueRequestBody = JSON.parse(String(init?.body ?? "{}"));
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                reply_text: "先把资源申请和审批做成一个最小闭环，再看数据是否能复用。",
              },
            }),
          } as Response;
        }

        return {
          ok: true,
          json: async () => ({ success: true, data: {} }),
        } as Response;
      }),
    );
    renderConversation("brainstorm");

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    fireEvent.click(screen.getByRole("button", { name: "补充材料" }));
    fireEvent.change(screen.getByLabelText("补充选择参考文档文件"), {
      target: {
        files: [new File(["竞品 A 的审批流程有三步，平均 2 天，用户抱怨资料重复提交。"], "竞品调研.txt", { type: "text/plain" })],
      },
    });

    await waitFor(() => {
      const material = useAppStore.getState().materials.find((item) => item.sceneId === "brainstorm" && item.label === "参考文档");
      expect(material?.status).toBe("ready");
      expect(material?.content).toContain("平均 2 天");
    });

    fireEvent.click(screen.getByRole("button", { name: "关闭补充材料" }));
    fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    await waitFor(() => expect(screen.getByText("麦克风已打开，正在采集语音")).toBeInTheDocument());
    await act(async () => {
      speechRecognitionInstances[0].emit("我们要做智能审批智能体，怎么设计最小可用版本", true);
    });
    fireEvent.click(screen.getByRole("button", { name: "结束本轮并让 AI 回复" }));

    await waitFor(() => expect(dialogueRequestBody).not.toBeNull());
    expect(dialogueRequestBody).toMatchObject({
      scene_id: "brainstorm",
      materials: expect.arrayContaining([
        expect.objectContaining({
          label: "参考文档",
          file_name: "竞品调研.txt",
          content: expect.stringContaining("平均 2 天"),
        }),
      ]),
      session_memory_md: expect.stringContaining("竞品调研.txt"),
    });
    expect(JSON.stringify(dialogueRequestBody)).toContain("用户抱怨资料重复提交");
  });

  it("访谈场景中用户是主持人，所选角色是被访谈对象", () => {
    renderConversation("interviewing");

    expect(screen.getByText("你主持提问")).toBeInTheDocument();
    expect(screen.getByText("你是主持人。直接向被访谈对象提出第一个问题；所选角色会用第一视角回答。")).toBeInTheDocument();
    expect(screen.getByText(/访谈对象回应/)).toBeInTheDocument();
    expect(screen.queryByText(/我们先从一个具体场景开始/)).not.toBeInTheDocument();
    expect(screen.queryByText(/最近一次真正使用 AI 工具时，想完成什么任务/)).not.toBeInTheDocument();
  });

  it.each([
    ["interview", /面试官首问/, /候选人作答后/],
    ["briefing", "给领导或客户做一次真实汇报", /领导\/客户点评追问/],
    ["brainstorm", "和产品咨询专家共创方案", /产品咨询专家回应/],
  ] as const)("校准 %s 场景的业务身份文案", (sceneId, heading, replyLabel) => {
    renderConversation(sceneId);

    if (typeof heading === "string") {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    } else {
      expect(screen.getByText(heading)).toBeInTheDocument();
    }
    expect(screen.getByText(replyLabel)).toBeInTheDocument();
  });

  it("检测到结束语气词后等待 2.5 秒再触发 AI 语音回复", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { reply_text: "我是乔布斯。我先验证目标用户和最小动作。" },
        }),
      })
      .mockRejectedValue(new Error("tts offline"));
    const speak = vi.fn((utterance: MockSpeechSynthesisUtterance) => {
      window.setTimeout(() => utterance.onend?.(), 10);
    });
    vi.stubGlobal("fetch", fetch);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak,
        cancel: vi.fn(),
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);
    renderConversation("brainstorm");

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });
    expect(screen.getByText("麦克风已打开，正在采集语音")).toBeInTheDocument();

    await act(async () => {
      speechRecognitionInstances[0].emit("这个方案我想先这样", true);
    });

    expect(screen.getByText(/我再等 2.5 秒/)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2499));
    expect(speak).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(181);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(speak).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(121);
      await Promise.resolve();
    });
    expect(screen.getByText("通话字幕")).toBeInTheDocument();
    expect(screen.getByText("我先验证目标用户和最小动作。")).toBeInTheDocument();
  });

  it.each([
    ["interview", "我负责过一个复杂平台项目，先梳理业务主线，再砍掉低价值模块，并用交付结果验证取舍。", 5500],
    ["interviewing", "袁书记您好，公共数据平台在人工智能时代应该怎么支撑数字政府治理能力升级", 3000],
    ["briefing", "本次汇报主要说明数据平台如何支撑高质量数据加工、模型训练、场景应用和数据要素交易，目前已跑通试点链路。", 8000],
    ["brainstorm", "我们想做一个数字政府智能审批智能体，先从资源申请和审批这个高频流程切入", 3500],
  ] as const)("仅收到 interim 临时字幕时，%s 场景停顿后也会自动接话", async (sceneId, transcript, silenceMs) => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { reply_text: "我已经收到这一轮，会基于当前内容直接回应。" },
      }),
    });
    vi.stubGlobal("fetch", fetch);
    renderConversation(sceneId);

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });
    await act(async () => {
      speechRecognitionInstances[0].emit(transcript, false);
    });

    expect(screen.getByText(/如果停顿/)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(silenceMs - 1);
    });
    expect(fetch).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(181);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenCalledWith("/api/dialogue/reply", expect.any(Object));
    const requestBody = JSON.parse(fetch.mock.calls[0][1]?.body as string);
    expect(requestBody.transcript).toContain(transcript.slice(0, 12));
  });

  it("模型失败时不输出本地兜底角色回答", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockRejectedValue(new Error("model offline"));
    vi.stubGlobal("fetch", fetch);
    renderConversation("interviewing");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });
    await act(async () => {
      speechRecognitionInstances[0].emit("袁书记您好，公共数据共享在人工智能里能做什么，问完了", true);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2681);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await Promise.resolve();
    });
    for (let index = 0; index < 8; index += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/api/dialogue/reply", expect.any(Object));
    expect(screen.queryByText(/我的直接感受是/)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/模型回复失败，没有生成本轮角色回答/);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1501);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("TTS 失败时保留模型文字回复并继续对话", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { reply_text: "我是乔布斯。先把真实用户、最小动作和验证指标固定下来。" },
        }),
      })
      .mockRejectedValueOnce(new Error("tts offline"));
    vi.stubGlobal("fetch", fetch);
    renderConversation("brainstorm");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });
    await act(async () => {
      speechRecognitionInstances[0].emit("这个方案我想先这样", true);
    });
    await act(async () => {
      vi.advanceTimersByTime(2801);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(121);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("先把真实用户、最小动作和验证指标固定下来。")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/语音生成失败，已显示文字回复/);
    expect(screen.queryByText(/没有生成本轮角色回答/)).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1501);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("豆包音频被浏览器拦截时改用浏览器语音播报", async () => {
    vi.useFakeTimers();
    class MockAudio {
      src: string;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      pause = vi.fn();
      removeAttribute = vi.fn();
      load = vi.fn();
      play = vi.fn().mockRejectedValue(new Error("autoplay blocked"));

      constructor(src: string) {
        this.src = src;
      }
    }

    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { reply_text: "先从苹果生态里选一个高频任务，验证 AI 是否真的减少操作。" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { audio_url: "data:audio/mpeg;base64,AAAA", provider: "豆包语音" },
        }),
      });
    const speak = vi.fn((utterance: MockSpeechSynthesisUtterance) => {
      window.setTimeout(() => utterance.onend?.(), 10);
    });
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("Audio", MockAudio);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak,
        cancel: vi.fn(),
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);
    renderConversation("brainstorm");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
      await Promise.resolve();
    });
    await act(async () => {
      speechRecognitionInstances[0].emit("我们讨论苹果的 AI 产品怎么做，先这样", true);
    });
    await act(async () => {
      vi.advanceTimersByTime(2681);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(121);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(11);
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(screen.getByText("先从苹果生态里选一个高频任务，验证 AI 是否真的减少操作。")).toBeInTheDocument();
    expect(screen.queryByText(/语音播放失败，已显示文字回复/)).not.toBeInTheDocument();
  });

  it("AI 思考或播报时不把接话规则显示成正在听的字幕内容", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementationOnce(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetch);
    renderConversation("brainstorm");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });
    await act(async () => {
      speechRecognitionInstances[0].emit("这个方案我想先这样", true);
    });
    await act(async () => {
      vi.advanceTimersByTime(2801);
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenCalledWith("/api/dialogue/reply", expect.any(Object));
    expect(screen.getByText("我在想")).toBeInTheDocument();
    expect(screen.queryByText(/我什么时候接话/)).not.toBeInTheDocument();
    expect(screen.queryByText(/我准备好了/)).not.toBeInTheDocument();
  });

  it("联网搜索开启后在对话页显示检索状态、查询词和来源", async () => {
    vi.useFakeTimers();
    const store = useAppStore.getState();
    store.updateModelRuntimeConfig("conversation", {
      params: {
        webSearchEnabled: true,
        webSearchEndpoint: "http://127.0.0.1:8888",
        webSearchMaxResults: 3,
      },
    });
    const fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          reply_text: "公共数据要先解决授权边界和高频场景，不要先追求大而全平台。",
          search_trace: {
            enabled: true,
            provider: "SearXNG",
            status: "completed",
            reason: "访谈对象需要事实背景支撑第一视角回答。",
            queries: ["公共数据 人工智能 数字政府"],
            results: [
              {
                title: "公共数据授权运营政策解读",
                url: "https://example.com/policy",
                content: "公共数据授权运营需要明确授权边界、应用场景和安全责任。",
              },
            ],
          },
        },
      }),
    });
    vi.stubGlobal("fetch", fetch);
    renderConversation("interviewing");

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });
    await act(async () => {
      speechRecognitionInstances[0].emit("袁书记您好，公共数据在人工智能里能做什么，问完了", true);
    });

    expect(screen.getByRole("button", { name: "关闭联网搜索" })).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(2501);
      await Promise.resolve();
    });
    expect(screen.getByLabelText("本轮检索过程")).toHaveTextContent("正在检索公开资料");

    await act(async () => {
      vi.advanceTimersByTime(181);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(121);
      await Promise.resolve();
    });

    const requestBody = JSON.parse(fetch.mock.calls[0][1]?.body as string);
    expect(requestBody.web_search_enabled).toBe(true);
    expect(screen.getByLabelText("本轮检索过程")).toHaveTextContent("已查阅 1 个来源");
    expect(screen.getByText("公共数据 人工智能 数字政府")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "公共数据授权运营政策解读" })).toHaveAttribute("href", "https://example.com/policy");
    expect(screen.getByText("公共数据要先解决授权边界和高频场景，不要先追求大而全平台。")).toBeInTheDocument();
  });

  it("联网搜索首轮失败后自动关闭搜索重试，并继续生成回答", async () => {
    vi.useFakeTimers();
    const store = useAppStore.getState();
    store.updateModelRuntimeConfig("conversation", {
      params: {
        webSearchEnabled: true,
        webSearchEndpoint: "http://127.0.0.1:8888",
        webSearchMaxResults: 3,
      },
    });
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ detail: "SearXNG unavailable" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            reply_text: "检索先放下，我直接基于材料判断：先把智能审批做成最小闭环。",
            search_trace: {
              enabled: false,
              provider: "SearXNG",
              status: "disabled",
              reason: "已关闭联网搜索重试。",
              queries: [],
              results: [],
            },
          },
        }),
      });
    vi.stubGlobal("fetch", fetch);
    renderConversation("brainstorm");

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });
    await act(async () => {
      speechRecognitionInstances[0].emit("我们想做数字政府智能审批智能体，先从资源申请和审批切入", true);
    });

    await act(async () => {
      vi.advanceTimersByTime(3501);
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(181);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    const firstRequestBody = JSON.parse(fetch.mock.calls[0][1]?.body as string);
    const retryRequestBody = JSON.parse(fetch.mock.calls[1][1]?.body as string);
    expect(firstRequestBody.web_search_enabled).toBe(true);
    expect(retryRequestBody.web_search_enabled).toBe(false);
    expect(screen.getByLabelText("本轮检索过程")).toHaveTextContent("检索失败，已改用材料上下文完成回答");
    expect(screen.getByText("检索先放下，我直接基于材料判断：先把智能审批做成最小闭环。")).toBeInTheDocument();
    expect(screen.queryByText(/没有生成本轮角色回答/)).not.toBeInTheDocument();
  });

  it("汇报结束语优先接话，不再等满长汇报停顿", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { reply_text: "我是乔布斯。我先追问真实进展、可验证结果和下一步需要我拍板的资源。" },
        }),
      })
      .mockRejectedValue(new Error("tts offline"));
    vi.stubGlobal("fetch", fetch);
    renderConversation("briefing");

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });

    await act(async () => {
      speechRecognitionInstances[0].emit("本次汇报讲高质量暑加工和杭州塑胶锁 我的汇报结束了", true);
      speechRecognitionInstances[0].emit("嗯", false);
    });

    expect(screen.getByText(/我再等 1.8 秒/)).toBeInTheDocument();
    expect(screen.getByText(/高质量数据加工/)).toBeInTheDocument();
    expect(screen.getByText(/杭州数据交易所/)).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1799));
    expect(fetch).toHaveBeenCalledTimes(0);

    await act(async () => {
      vi.advanceTimersByTime(182);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenCalled();
    expect(fetch.mock.calls[0][0]).toBe("/api/dialogue/reply");
    await act(async () => {
      vi.advanceTimersByTime(121);
      await Promise.resolve();
    });
    expect(screen.getByText("我先追问真实进展、可验证结果和下一步需要我拍板的资源。")).toBeInTheDocument();
  });

  it("结束对话会取消未完成的模型回复，避免离开后继续播报", async () => {
    vi.useFakeTimers();
    let resolveDialogue: (value: { ok: boolean; json: () => Promise<{ success: boolean; data: { reply_text: string } }> }) => void = () => {};
    const fetch = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveDialogue = resolve;
      }))
      .mockRejectedValue(new Error("tts should not run after ending"));
    const speak = vi.fn();
    vi.stubGlobal("fetch", fetch);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak,
        cancel: vi.fn(),
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);
    renderConversation("brainstorm");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });

    await act(async () => {
      speechRecognitionInstances[0].emit("这个方案我想先这样", true);
    });
    expect(screen.getByText(/我再等 2.5 秒/)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(2681);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenCalledTimes(1);

    act(() => {
      fireEvent.click(screen.getByRole("link", { name: "结束对话" }));
    });

    await act(async () => {
      resolveDialogue({
        ok: true,
        json: async () => ({
          success: true,
          data: { reply_text: "我是乔布斯。这条回复不应该在结束对话后被播报。" },
        }),
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenCalledWith("/api/conversations", expect.any(Object));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(speak).not.toHaveBeenCalled();
  });

  it("场景对话结束后会保存到历史记录", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { reply_text: "我是乔布斯。先把目标用户、最小验证动作和本周 ToDo 固定下来。" },
        }),
      })
      .mockRejectedValue(new Error("tts offline"));
    const speak = vi.fn((utterance: MockSpeechSynthesisUtterance) => {
      window.setTimeout(() => utterance.onend?.(), 10);
    });
    vi.stubGlobal("fetch", fetch);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak,
        cancel: vi.fn(),
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);

    renderConversation("brainstorm");
    const beforeCount = useAppStore.getState().conversationRecords.length;

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });

    await act(async () => {
      speechRecognitionInstances[0].emit("这个方案我想先这样", true);
    });

    await act(async () => {
      vi.advanceTimersByTime(2681);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(121);
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("link", { name: "结束对话" }));

    const records = useAppStore.getState().conversationRecords;
    expect(records).toHaveLength(beforeCount + 1);
    expect(records[0]).toMatchObject({
      sceneId: "brainstorm",
      sceneName: "头脑风暴",
      roleName: "乔布斯",
      reportType: "AI 产品风暴结论报告",
    });
    expect(records[0].turns.map((turn) => turn.transcript)).toEqual([
      "这个方案我想先这样",
      "先把目标用户、最小验证动作和本周 ToDo 固定下来。",
    ]);
    expect(records[0].materials.map((material) => material.label)).toContain("主题或问题");
  });

  it("字幕按真实轮次顺序展示用户和角色回应", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { reply_text: "我是乔布斯。第一轮先确认目标用户。" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { reply_text: "我是乔布斯。第二轮再收敛最小验证。" },
        }),
      });
    vi.stubGlobal("fetch", fetch);
    renderConversation("brainstorm");

    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "开启麦克风" }));
    });

    await act(async () => {
      speechRecognitionInstances[0].emit("第一个想法先这样", true);
    });
    await act(async () => {
      vi.advanceTimersByTime(2681);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(121);
      await Promise.resolve();
    });

    await act(async () => {
      speechRecognitionInstances[speechRecognitionInstances.length - 1].emit("第二个想法先这样", true);
    });
    await act(async () => {
      vi.advanceTimersByTime(2681);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(121);
      await Promise.resolve();
    });

    const transcriptText = screen.getByLabelText("通话字幕").textContent ?? "";
    expect(transcriptText.indexOf("第一个想法先这样")).toBeLessThan(transcriptText.indexOf("第一轮先确认目标用户。"));
    expect(transcriptText.indexOf("第一轮先确认目标用户。")).toBeLessThan(transcriptText.indexOf("第二个想法先这样"));
    expect(transcriptText.indexOf("第二个想法先这样")).toBeLessThan(transcriptText.indexOf("第二轮再收敛最小验证。"));
    const secondRequest = JSON.parse(fetch.mock.calls[1][1]?.body as string);
    expect(secondRequest.session_memory_md).toContain("# MirrorTalk 本轮访问记忆");
    expect(secondRequest.session_memory_md).toContain("第一轮先确认目标用户");
    expect(secondRequest.session_memory_md).toContain("第二个想法先这样");
  });

  it("底部语音和字幕按钮会给出明确状态", () => {
    renderConversation("interviewing");

    expect(screen.getByText("播报开")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "关闭语音播报" }));
    expect(screen.getByRole("button", { name: "开启语音播报" })).toBeInTheDocument();
    expect(screen.getByText("播报关")).toBeInTheDocument();

    expect(screen.getByText("字幕开")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "隐藏字幕" }));
    expect(screen.getByRole("button", { name: "显示字幕" })).toBeInTheDocument();
    expect(screen.getByText("字幕关")).toBeInTheDocument();
  });
});

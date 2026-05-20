import { describe, expect, it } from "vitest";
import { buildSessionMemoryMarkdown } from "@/lib/session-memory";
import { ConversationTurn, RoleProfile, SceneMaterial } from "@/store/app-store";

const role: RoleProfile = {
  id: "role-jobs",
  name: "乔布斯",
  mdContent: "# 乔布斯",
  style: "追问体验和取舍",
  skills: ["产品判断", "发布叙事"],
  isFavorite: true,
  isDefault: true,
  version: 1,
  updatedAt: "2026-05-17T00:00:00.000Z",
};

function material(overrides: Partial<SceneMaterial>): SceneMaterial {
  return {
    id: "mat-1",
    sceneId: "briefing",
    label: "汇报材料",
    inputType: "file",
    fileName: "方案汇报.pptx",
    fileType: "pptx",
    summary: "方案围绕数据治理平台、试点应用和下一步资源诉求展开。",
    content: "",
    status: "ready",
    updatedAt: "2026-05-17T00:00:00.000Z",
    ...overrides,
  };
}

describe("buildSessionMemoryMarkdown", () => {
  it("把场景材料切成可引用 chunk 并写入本轮 memory.md", () => {
    const content = [
      "第 1 页\n汇报目标\n说明为什么要建设统一的数据治理平台，并解释本阶段需要获得什么支持。",
      "第 2 页\n关键进展\n已经完成三个试点部门的数据盘点，形成资源目录、治理流程和验收口径。",
      "第 3 页\n风险与诉求\n需要领导协调跨部门授权，否则试点只能停留在样板间，无法形成规模化业务闭环。",
    ].join("\n\n");
    const turns: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "user",
        transcript: "上一轮我已经讲了试点部门和资源目录。",
        timestamp: "2026-05-17T00:00:01.000Z",
      },
      {
        id: "turn-2",
        speaker: "assistant",
        transcript: "我追问过你下一步到底需要什么资源。",
        timestamp: "2026-05-17T00:00:02.000Z",
      },
    ];

    const markdown = buildSessionMemoryMarkdown({
      sceneId: "briefing",
      sceneName: "汇报演练",
      role,
      materials: [material({ content })],
      turns,
      currentTranscript: "我补充一下，需要领导协调跨部门授权。",
    });

    expect(markdown).toContain("## 材料压缩上下文");
    expect(markdown).toContain("### M1 汇报材料 - 方案汇报.pptx");
    expect(markdown).toContain("[M1-C1]");
    expect(markdown).toContain("第 2 页");
    expect(markdown).toContain("## 已发生对话压缩");
    expect(markdown).toContain("上一轮我已经讲了试点部门和资源目录");
    expect(markdown).toContain("## 上下文优先级");
    expect(markdown).toContain("必须直接回应");
  });

  it("图片和视频材料没有解析正文时会显式提醒模型不要编造", () => {
    const markdown = buildSessionMemoryMarkdown({
      sceneId: "brainstorm",
      sceneName: "头脑风暴",
      role,
      materials: [
        material({
          label: "参考图片",
          fileName: "竞品截图.png",
          fileType: "png",
          summary: "",
          content: "",
        }),
      ],
      turns: [],
      currentTranscript: "请结合这张截图讨论信息架构。",
    });

    expect(markdown).toContain("材料类型: 图片材料");
    expect(markdown).toContain("暂未抽取到正文");
    expect(markdown).toContain("不要假设正文内容");
  });
});

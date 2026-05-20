import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nuwaRoleTemplates } from "@/data/nuwa-roles";
import { ConversationRecord, getSceneReadiness, useAppStore } from "@/store/app-store";

function minimalConversationRecord(overrides: Partial<ConversationRecord> = {}): ConversationRecord {
  return {
    id: "conv-test",
    title: "测试对话",
    sceneId: "brainstorm",
    sceneName: "头脑风暴",
    roleName: "乔布斯",
    startedAt: "2026-05-17 10:00",
    duration: "01:00",
    materials: [],
    summary: "测试摘要",
    reportType: "AI 产品风暴结论报告",
    reportVerdict: "测试结论",
    reportMetrics: [],
    reportSections: [],
    turns: [
      { id: "turn-1", speaker: "user", transcript: "我们讨论一个产品想法。", timestamp: "10:00:01" },
    ],
    ...overrides,
  };
}

describe("useAppStore", () => {
  beforeEach(() => {
    useAppStore.getState().resetWorkspaceDraft();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("允许切换当前场景", () => {
    useAppStore.getState().setSelectedScene("brainstorm");

    expect(useAppStore.getState().selectedScene).toBe("brainstorm");
  });

  it("默认内置女娲已蒸馏的全部角色 skills", () => {
    const state = useAppStore.getState();
    const sourceSkills = state.roles.map((role) => role.sourceSkill);

    expect(nuwaRoleTemplates).toHaveLength(18);
    expect(state.roles).toHaveLength(nuwaRoleTemplates.length);
    expect(sourceSkills).toContain("steve-jobs-perspective");
    expect(sourceSkills).toContain("zheng-yuanjie-perspective");
    expect(sourceSkills).toContain("x-mastery-mentor");
    expect(new Set(sourceSkills).size).toBe(sourceSkills.length);
  });

  it("可以从后端系统角色模板刷新工作台角色库", async () => {
    const rolesFromApi = [
      {
        id: "role-remote-jobs",
        name: "乔布斯远程模板",
        source_skill: "steve-jobs-perspective",
        md_content: "# 乔布斯远程模板",
        parsed_profile: {
          style: "端到端体验",
          skills: ["产品审美", "极简取舍"],
        },
        version: 1,
      },
    ];

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          roles: rolesFromApi,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await useAppStore.getState().loadSystemRoles();

    const state = useAppStore.getState();

    expect(fetchMock).toHaveBeenCalledWith("/api/system-roles");
    expect(state.roles).toHaveLength(1);
    expect(state.roles[0]).toMatchObject({
      id: "role-remote-jobs",
      name: "乔布斯远程模板",
      sourceSkill: "steve-jobs-perspective",
      style: "端到端体验",
      skills: ["产品审美", "极简取舍"],
    });
    expect(state.selectedRoleId).toBe("role-remote-jobs");
  });

  it("上传角色 markdown 后会生成新版本角色并自动选中", () => {
    const initialCount = useAppStore.getState().roles.length;

    useAppStore.getState().addRoleFromMarkdown({
      name: "增长面试官",
      mdContent: "# 增长面试官\n擅长拆解增长项目、指标口径和复盘质量。",
      style: "追问业务影响与复盘深度",
      skills: ["增长项目", "指标拆解"],
    });

    const state = useAppStore.getState();
    const createdRole = state.roles.find((role) => role.name === "增长面试官");

    expect(state.roles).toHaveLength(initialCount + 1);
    expect(createdRole?.version).toBe(1);
    expect(createdRole?.mdContent).toContain("增长面试官");
    expect(state.selectedRoleId).toBe(createdRole?.id);
  });

  it("面试场景只用 JD 做启动拦截，简历作为推荐补充", () => {
    const state = useAppStore.getState();

    expect(getSceneReadiness(state, "interview")).toMatchObject({
      readyRequiredCount: 0,
      requiredCount: 1,
      completenessStatus: "blocked",
      canStartConversation: false,
    });

    state.upsertMaterial({
      sceneId: "interview",
      label: "简历",
      fileName: "pm-resume.pdf",
      summary: "8 年产品经历，负责增长和商业化。",
    });
    expect(getSceneReadiness(useAppStore.getState(), "interview").canStartConversation).toBe(false);

    state.upsertMaterial({
      sceneId: "interview",
      label: "岗位 JD",
      fileName: "jd.md",
      summary: "需要负责 AI 助手产品规划、数据分析和跨团队协作。",
    });

    expect(getSceneReadiness(useAppStore.getState(), "interview")).toMatchObject({
      readyRequiredCount: 1,
      requiredCount: 1,
      recommendedMissingLabels: [],
      completenessStatus: "sufficient",
      canStartConversation: true,
    });
  });

  it("面试场景 JD 就绪但推荐材料缺失时允许启动并标记为部分完整", () => {
    const state = useAppStore.getState();

    state.upsertMaterial({
      sceneId: "interview",
      label: "岗位 JD",
      fileName: "岗位 JD.txt",
      summary: "负责 AI 助手产品规划和跨团队推进。",
      inputType: "text",
    });

    expect(getSceneReadiness(useAppStore.getState(), "interview")).toMatchObject({
      readyRequiredCount: 1,
      requiredCount: 1,
      canStartConversation: true,
      completenessStatus: "partial",
      recommendedMissingLabels: ["简历"],
    });
  });

  it("面试场景要求简历上传 Word/PDF，岗位 JD 手填", () => {
    const interview = useAppStore.getState().scenes.find((scene) => scene.id === "interview");

    expect(interview?.materialRules["简历"]).toMatchObject({
      inputType: "file",
      accepts: ["PDF", "DOC", "DOCX"],
    });
    expect(interview?.materialRules["岗位 JD"]).toMatchObject({
      inputType: "text",
    });
  });

  it("保存对话时会保留本地历史，同时后台同步到服务端", () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { record: minimalConversationRecord() } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    useAppStore.getState().saveConversationRecord(minimalConversationRecord());

    expect(useAppStore.getState().conversationRecords[0].id).toBe("conv-test");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/conversations",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      }),
    );
  });

  it("可以把旧 localStorage 历史迁移到服务端，并标记迁移完成", async () => {
    const legacyRecord = minimalConversationRecord({
      id: "legacy-conv",
      materials: [
        {
          id: "legacy-file",
          label: "汇报材料",
          fileName: "旧汇报.pptx",
          fileType: "pptx",
          previewMode: "converted-pdf",
          source: "uploaded",
          summary: "旧材料摘要",
          previewPages: [],
        },
      ],
    });
    window.localStorage.setItem("mirrortalk.conversationRecords.v1", JSON.stringify([legacyRecord]));

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          migrated_count: 1,
          records: [
            {
              ...legacyRecord,
              materials: [
                {
                  ...legacyRecord.materials[0],
                  previewMode: "unsupported",
                  previewMessage: "旧历史只迁移了文件名，请重新上传原文件。",
                },
              ],
            },
          ],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await useAppStore.getState().migrateLegacyConversationRecords();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/migrations/local-conversations",
      expect.objectContaining({
        method: "POST",
      }),
    );
    expect(window.localStorage.getItem("mirrortalk.migration.v2.completed")).toBe("true");
    expect(useAppStore.getState().conversationRecords[0].id).toBe("legacy-conv");
    expect(useAppStore.getState().conversationRecords[0].materials[0].previewMessage).toContain("重新上传原文件");
  });

  it("可以从服务端刷新对话历史，本地示例只作为补位", async () => {
    const serverRecord = minimalConversationRecord({
      id: "server-history",
      title: "服务端历史",
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          records: [serverRecord],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await useAppStore.getState().loadConversationRecordsFromServer();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/conversations",
      expect.objectContaining({
        method: "GET",
      }),
    );
    expect(useAppStore.getState().conversationRecords[0].id).toBe("server-history");
    expect(useAppStore.getState().conversationRecords.some((record) => record.id === "conv-interview-demo")).toBe(true);
  });
});

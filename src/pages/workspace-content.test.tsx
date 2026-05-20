import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Workspace from "@/pages/Workspace";
import { useAppStore } from "@/store/app-store";

describe("Workspace", () => {
  beforeEach(() => {
    useAppStore.getState().resetWorkspaceDraft();
  });

  it("先展示绑定场景的角色入口，点击后进入材料准备详情", () => {
    render(
      <MemoryRouter>
        <Workspace />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "你要进入哪一场对话？" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /面试官/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /被访者/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /评审席/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /产品顾问/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "开始一场对话" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "选择对话角色" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("填写岗位 JD")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /面试官/ }));

    expect(screen.getByRole("heading", { name: "准备面试模拟" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "开始一场对话" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "选择对话角色" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /乔布斯/ })).toBeInTheDocument();
    expect(screen.getAllByText("0/1 启动必需材料就绪").length).toBeGreaterThan(0);
    expect(screen.getAllByText("材料完整性：blocked").length).toBeGreaterThan(0);
    expect(screen.getByText("简历")).toBeInTheDocument();
    expect(screen.getByText("岗位 JD")).toBeInTheDocument();
    expect(screen.getByText("上传候选人简历，首期支持 Word 或 PDF。")).toBeInTheDocument();
    expect(screen.getByText("手填或粘贴 JD 原文，系统会提取能力要求和追问方向。")).toBeInTheDocument();
    expect(screen.getByText("启动必需材料就绪即可进入；推荐材料不足时会在对话中引导补充。")).toBeInTheDocument();
    expect(screen.getByText("启动必需材料未就绪：岗位 JD")).toBeInTheDocument();
    expect(screen.getByText("推荐补充：简历")).toBeInTheDocument();
    expect(screen.queryByText(/Phase 2/)).not.toBeInTheDocument();
    expect(screen.queryByText("Ready Check")).not.toBeInTheDocument();
    expect(screen.queryByText("Material Checklist")).not.toBeInTheDocument();
    expect(screen.getByLabelText("选择简历文件")).toBeInTheDocument();
    expect(screen.getByLabelText("填写岗位 JD")).toBeInTheDocument();
  });

  it("用户可以通过名称和 MD 文件创建个人角色", async () => {
    render(
      <MemoryRouter>
        <Workspace />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /面试官/ }));
    fireEvent.click(screen.getByRole("button", { name: "创建个人角色" }));
    fireEvent.change(screen.getByLabelText("角色名称"), { target: { value: "增长面试官" } });
    fireEvent.change(screen.getByLabelText("上传角色 MD 文件"), {
      target: {
        files: [
          new File(
            ["# 增长面试官\n风格：追问业务影响与证据链\n技能：增长项目、指标拆解、实验复盘\n- 识别虚假增长\n- 检查实验设计"],
            "growth-interviewer.md",
            { type: "text/markdown" },
          ),
        ],
      },
    });

    expect(await screen.findByText("growth-interviewer.md")).toBeInTheDocument();
    expect(screen.getByText("追问业务影响与证据链")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog", { name: "创建个人角色" })).getByRole("button", { name: "创建个人角色" }));

    await waitFor(() => expect(screen.getByRole("button", { name: /增长面试官/ })).toBeInTheDocument());
    expect(screen.getByText("个人")).toBeInTheDocument();
    expect(useAppStore.getState().selectedRoleId).toMatch(/^role-custom-/);
  });

  it("只填写 JD 后允许进入通用面试，并提示推荐补充材料", async () => {
    render(
      <MemoryRouter>
        <Workspace />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /面试官/ }));
    fireEvent.change(screen.getByLabelText("填写岗位 JD"), {
      target: { value: "负责 AI 助手规划、用户研究和跨团队推进。" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存岗位 JD" }));

    await waitFor(() => expect(screen.getAllByText("1/1 启动必需材料就绪").length).toBeGreaterThan(0));
    expect(screen.getByText("可以进入对话")).toBeInTheDocument();
    expect(screen.getAllByText("材料完整性：partial").length).toBeGreaterThan(0);
    expect(screen.getByText("可开始通用 JD 面试；简历缺失时，候选人经历相关判断会标为待验证。")).toBeInTheDocument();
    expect(screen.getByText("推荐补充：简历")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "进入实时对话" })).toBeEnabled();
  });
});

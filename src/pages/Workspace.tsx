import { ChangeEvent, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  FileStack,
  MessagesSquare,
  Plus,
  Presentation,
  Sparkles,
  StickyNote,
  UploadCloud,
  UserRoundCheck,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AppFrame } from "@/components/layout/AppFrame";
import { analyzeMaterialFile } from "@/lib/material-preview";
import { StatusPill } from "@/components/ui/StatusPill";
import { cn } from "@/lib/utils";
import { getSceneReadiness, MaterialStatus, useAppStore } from "@/store/app-store";

const statusLabels: Record<MaterialStatus, string> = {
  missing: "未补齐",
  processing: "解析中",
  ready: "已就绪",
  failed: "解析失败",
};

function MaterialStatusBadge({ status }: { status: MaterialStatus }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center rounded-full px-3 text-[11px] font-medium",
        status === "ready" && "bg-emerald-50 text-emerald-700",
        status === "processing" && "bg-amber-50 text-amber-700",
        status === "failed" && "bg-red-50 text-red-700",
        status === "missing" && "bg-stone-100 text-stone-500",
      )}
    >
      {statusLabels[status]}
    </span>
  );
}

const toAcceptAttribute = (accepts?: string[]) => accepts?.map((item) => `.${item.toLowerCase()}`).join(",");

const buildTextSummary = (label: string, value: string) => {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > 96 ? `${normalized.slice(0, 96)}...` : normalized || `${label} 已填写。`;
};

const officePreviewExtensions = new Set(["doc", "docx", "ppt", "pptx", "xls", "xlsx"]);

function buildProcessingSummary(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const sizeMb = file.size / (1024 * 1024);

  if (officePreviewExtensions.has(extension) && sizeMb >= 20) {
    return `正在调用 LibreOffice 转成 PDF 预览，${sizeMb.toFixed(0)}MB 文件通常需要 10-30 秒。`;
  }

  return `正在读取 ${file.name} 的真实内容并生成预览。`;
}

const parseMarkdownRole = (content: string) => {
  const lines = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const heading = lines.find((line) => line.startsWith("# "))?.replace(/^#\s+/, "").trim();
  const styleLine = lines.find((line) => /^(风格|表达风格|style)[：:]/i.test(line));
  const skillLine = lines.find((line) => /^(技能|技能点|skills)[：:]/i.test(line));
  const bullets = lines
    .filter((line) => /^[-*]\s+/.test(line))
    .map((line) => line.replace(/^[-*]\s+/, "").trim())
    .filter(Boolean);
  const fallbackSummary = lines.find((line) => !line.startsWith("#") && !/^[-*]\s+/.test(line));

  return {
    heading,
    style: styleLine?.replace(/^(风格|表达风格|style)[：:]\s*/i, "").trim() || fallbackSummary || "自定义角色风格，基于上传 MD 生成。",
    skills: skillLine
      ? skillLine.replace(/^(技能|技能点|skills)[：:]\s*/i, "").split(/[、,，/]/).map((item) => item.trim()).filter(Boolean).slice(0, 6)
      : bullets.slice(0, 6),
  };
};

const readFileAsText = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("角色 MD 文件读取失败。"));
    reader.readAsText(file);
  });

const sceneStarters = [
  {
    sceneId: "interview" as const,
    title: "面试官",
    description: "把 JD 变成一场有压迫感但有证据的面试。",
    icon: BriefcaseBusiness,
    accent: "text-[#b44734]",
  },
  {
    sceneId: "interviewing" as const,
    title: "被访者",
    description: "像一对一访谈一样，追问一个人的判断和经历。",
    icon: UserRoundCheck,
    accent: "text-[#31708e]",
  },
  {
    sceneId: "briefing" as const,
    title: "评审席",
    description: "让领导或客户当场听汇报、追问、给结论。",
    icon: Presentation,
    accent: "text-[#8b6338]",
  },
  {
    sceneId: "brainstorm" as const,
    title: "产品顾问",
    description: "把一个想法推到可以验证、可以行动的形态。",
    icon: Sparkles,
    accent: "text-[#2c8f64]",
  },
];

export default function Workspace() {
  const [textDrafts, setTextDrafts] = useState<Record<string, string>>({});
  const [roleNameDraft, setRoleNameDraft] = useState("");
  const [roleMdContent, setRoleMdContent] = useState("");
  const [roleMdFileName, setRoleMdFileName] = useState("");
  const [roleUploadError, setRoleUploadError] = useState("");
  const [isRoleDialogOpen, setIsRoleDialogOpen] = useState(false);
  const [isSetupOpen, setIsSetupOpen] = useState(false);
  const navigate = useNavigate();
  const state = useAppStore();
  const {
    scenes,
    selectedScene,
    setSelectedScene,
    roles,
    selectedRoleId,
    selectRole,
    addRoleFromMarkdown,
    loadSystemRoles,
    upsertMaterial,
    removeMaterial,
  } = state;
  const readiness = getSceneReadiness(state);
  const activeRole = roles.find((role) => role.id === selectedRoleId) ?? roles[0];
  const rolePreview = roleMdContent ? parseMarkdownRole(roleMdContent) : null;

  useEffect(() => {
    void loadSystemRoles().catch(() => undefined);
  }, [loadSystemRoles]);

  const handleFileMaterial = async (label: string, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    event.target.value = "";
    upsertMaterial({
      sceneId: selectedScene,
      label,
      fileName: file.name,
      inputType: "file",
      status: "processing",
      summary: buildProcessingSummary(file),
      content: "",
    });

    const analysis = await analyzeMaterialFile(file, label);
    upsertMaterial({
      sceneId: selectedScene,
      label,
      fileName: file.name,
      fileType: analysis.fileType,
      previewUrl: analysis.previewUrl,
      previewMimeType: analysis.previewMimeType,
      previewMode: analysis.previewMode,
      previewMessage: analysis.previewMessage,
      inputType: "file",
      status: analysis.status,
      summary: analysis.summary,
      content: analysis.content,
    });
  };

  const handleTextMaterial = (label: string) => {
    const value = textDrafts[`${selectedScene}-${label}`]?.trim();
    if (!value) {
      return;
    }

    upsertMaterial({
      sceneId: selectedScene,
      label,
      fileName: `${label}.txt`,
      inputType: "text",
      summary: buildTextSummary(label, value),
      content: value,
    });
  };

  const handleRoleMarkdown = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (!file.name.toLowerCase().endsWith(".md")) {
      setRoleUploadError("请上传 .md 格式的角色文件。");
      event.target.value = "";
      return;
    }

    const content = await readFileAsText(file);
    const parsed = parseMarkdownRole(content);
    setRoleMdContent(content);
    setRoleMdFileName(file.name);
    setRoleUploadError("");
    if (!roleNameDraft.trim() && parsed.heading) {
      setRoleNameDraft(parsed.heading);
    }
    event.target.value = "";
  };

  const createCustomRole = () => {
    const name = roleNameDraft.trim();
    if (!name || !roleMdContent.trim()) {
      setRoleUploadError("请先填写角色名称并上传 .md 文件。");
      return;
    }

    const parsed = parseMarkdownRole(roleMdContent);
    addRoleFromMarkdown({
      name,
      mdContent: roleMdContent,
      style: parsed.style,
      skills: parsed.skills.length > 0 ? parsed.skills : ["自定义角色", "MD 心智模型"],
    });
    setRoleNameDraft("");
    setRoleMdContent("");
    setRoleMdFileName("");
    setRoleUploadError("");
    setIsRoleDialogOpen(false);
  };

  const sendMessage = () => {
    if (!readiness.canStartConversation) {
      return;
    }

    navigate("/conversation");
  };

  const openSceneSetup = (sceneId: typeof selectedScene) => {
    setSelectedScene(sceneId);
    setIsSetupOpen(true);
  };

  return (
    <AppFrame>
      {!isSetupOpen ? (
        <section className="overflow-hidden rounded-[30px] border border-stone-300/80 bg-white/70 px-5 py-10 text-center shadow-[0_22px_70px_rgba(70,49,31,0.08)] sm:px-8 sm:py-14">
          <div className="mx-auto max-w-3xl">
            <p className="text-xs font-medium uppercase tracking-[0.28em] text-stone-500">MirrorTalk Studio</p>
            <h1 className="mt-5 font-display text-4xl font-semibold leading-tight text-ink sm:text-6xl">
              你要进入哪一场对话？
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-stone-600 sm:text-base">
              先选今天想聊什么，其余的交给我们。
            </p>
          </div>
          <div className="mx-auto mt-10 grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {sceneStarters.map((starter) => {
              const Icon = starter.icon;
              const scene = scenes.find((item) => item.id === starter.sceneId);

              return (
                <button
                  key={starter.sceneId}
                  type="button"
                  onClick={() => openSceneSetup(starter.sceneId)}
                  className="group rounded-[26px] border border-stone-300/80 bg-white/75 p-5 text-left transition hover:-translate-y-1 hover:border-[#2f2a24] hover:bg-white hover:shadow-[0_22px_55px_rgba(70,49,31,0.12)]"
                >
                  <Icon className={cn("size-8", starter.accent)} />
                  <p className="mt-7 text-lg font-semibold text-ink">{starter.title}</p>
                  <p className="mt-1 text-xs font-medium text-stone-500">绑定场景：{scene?.name}</p>
                  <p className="mt-4 min-h-[72px] text-sm leading-6 text-stone-600">{starter.description}</p>
                  <span className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#111827] px-4 py-2 text-xs font-semibold text-white transition group-hover:bg-[#2f2a24]">
                    进入详情
                    <ArrowRight className="size-3.5" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <>
          <section className="mb-5 rounded-[26px] border border-stone-300/80 bg-white/65 p-5 shadow-[0_18px_60px_rgba(70,49,31,0.08)]">
            <button
              type="button"
              onClick={() => setIsSetupOpen(false)}
              className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 transition hover:text-ink"
            >
              <ArrowLeft className="size-4" />
              返回场景首页
            </button>
            <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.24em] text-stone-500">Scene Setup</p>
                <h1 className="mt-2 text-3xl font-semibold text-ink sm:text-4xl">准备{readiness.scene.name}</h1>
                <p className="mt-2 text-sm leading-6 text-stone-600">在这里选择对话人物，并上传本场景需要的材料。</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill label={`${readiness.readyRequiredCount}/${readiness.requiredCount} 启动必需材料就绪`} tone={readiness.canStartConversation ? "success" : "accent"} />
                <StatusPill label={`材料完整性：${readiness.completenessStatus}`} tone={readiness.completenessStatus === "sufficient" ? "success" : readiness.completenessStatus === "partial" ? "accent" : "neutral"} />
              </div>
            </div>
          </section>

      <div className="grid min-h-0 gap-4 lg:gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="order-2 flex min-h-0 flex-col overflow-hidden rounded-[20px] border border-stone-300/80 bg-parchment/90 p-4 shadow-[0_18px_60px_rgba(70,49,31,0.08)] sm:p-5 xl:order-1 xl:max-h-[calc(100dvh-132px)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-stone-500">角色</p>
              <h2 className="mt-2 text-xl font-semibold text-ink sm:text-2xl">选择对话角色</h2>
              <p className="mt-1 text-xs text-stone-500">{roles.filter((role) => role.sourceSkill).length} 个内置角色 · {roles.filter((role) => !role.sourceSkill).length} 个个人角色</p>
            </div>
            <button
              type="button"
              aria-label="创建个人角色"
              onClick={() => setIsRoleDialogOpen(true)}
              className="flex size-10 shrink-0 items-center justify-center rounded-full border border-stone-300 bg-white/70 text-clay transition hover:bg-white hover:text-ink"
            >
              <Plus className="size-5" />
            </button>
          </div>
          <div className="mt-6 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            {roles.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => selectRole(role.id)}
                className={cn(
                  "w-full rounded-2xl border px-4 py-4 text-left transition",
                  role.id === selectedRoleId
                    ? "border-[#2f2a24] bg-[#2f2a24] text-[#fffaf3]"
                    : "border-stone-300/80 bg-white/55 hover:border-stone-400 hover:bg-white",
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className={cn("text-sm font-medium", role.id === selectedRoleId ? "text-[#fffaf3]" : "text-ink")}>{role.name}</p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!role.sourceSkill ? (
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px]", role.id === selectedRoleId ? "bg-white/10 text-[#fffaf3]" : "bg-[#f6e6dc] text-[#8d3f2d]")}>
                        个人
                      </span>
                    ) : (
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px]", role.id === selectedRoleId ? "bg-white/10 text-[#fffaf3]" : "bg-stone-100 text-stone-600")}>
                        内置
                      </span>
                    )}
                    {role.id === selectedRoleId ? <CheckCircle2 className="size-4 text-[#e6b59f]" /> : null}
                  </div>
                </div>
                <p className={cn("mt-2 text-xs leading-5", role.id === selectedRoleId ? "text-[#d8cabb]" : "text-stone-600")}>{role.style}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {role.skills.map((skill) => (
                    <span key={skill} className={cn("rounded-full border px-2 py-1 text-[11px]", role.id === selectedRoleId ? "border-white/15 bg-white/10 text-[#fffaf3]" : "border-stone-300 bg-stone-50 text-stone-600")}>
                      {skill}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </aside>

        <section className="order-1 rounded-[20px] border border-stone-300/80 bg-parchment/85 p-4 shadow-[0_18px_60px_rgba(70,49,31,0.08)] sm:p-5 xl:order-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-300/80 pb-5">
            <div>
              <p className="text-[11px] font-medium text-stone-500">对话准备</p>
              <h2 className="mt-2 text-2xl font-semibold text-ink sm:text-3xl">开始一场对话</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill label={`${readiness.readyRequiredCount}/${readiness.requiredCount} 启动必需材料就绪`} tone={readiness.canStartConversation ? "success" : "accent"} />
              <StatusPill label={`材料完整性：${readiness.completenessStatus}`} tone={readiness.completenessStatus === "sufficient" ? "success" : readiness.completenessStatus === "partial" ? "accent" : "neutral"} />
              <StatusPill label={readiness.canStartConversation ? "可以进入对话" : "材料待补齐"} tone={readiness.canStartConversation ? "success" : "neutral"} />
            </div>
          </div>

          <div className="mt-5 rounded-[20px] border border-stone-300/80 bg-white/55 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium text-stone-500">材料清单</p>
                <h3 className="mt-2 text-xl font-semibold text-ink sm:text-2xl">{readiness.scene.name}</h3>
              </div>
              <p className="max-w-[330px] text-xs leading-5 text-stone-500">
                启动必需材料就绪即可进入；推荐材料不足时会在对话中引导补充。
              </p>
            </div>
            <div className="mt-4 rounded-2xl border border-stone-300/70 bg-parchment/70 px-4 py-3 text-sm leading-6 text-stone-700">
              <p>{readiness.completenessGuidance}</p>
              {readiness.recommendedMissingLabels.length > 0 ? (
                <p className="mt-1 text-xs text-stone-500">推荐补充：{readiness.recommendedMissingLabels.join("、")}</p>
              ) : null}
            </div>

            <div className="mt-5 space-y-3">
              {[...readiness.requiredItems, ...readiness.optionalItems].map((item) => (
                <div key={`${readiness.scene.id}-${item.label}`} className="rounded-2xl border border-stone-300/80 bg-parchment/70 p-4">
                  {(() => {
                    const rule = readiness.scene.materialRules[item.label];
                    const inputId = `${readiness.scene.id}-${item.label}-input`;
                    const draftKey = `${selectedScene}-${item.label}`;
                    const draftValue = textDrafts[draftKey] ?? "";
                    const isText = rule?.inputType === "text";

                    return (
                      <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "flex size-8 items-center justify-center rounded-full border",
                          item.status === "ready"
                            ? "border-emerald-700/20 bg-emerald-50 text-emerald-800"
                            : "border-stone-300 bg-stone-50 text-stone-500",
                        )}
                      >
                        {item.status === "ready" ? <CheckCircle2 className="size-4" /> : <FileStack className="size-4" />}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-ink">{item.label}</p>
                        <p className="mt-1 text-xs text-stone-500">
                          {item.required ? "启动必需" : "推荐补充"} · {rule?.inputType === "text" ? "手填文本" : "文件上传"}
                          {rule?.accepts?.length ? ` · ${rule.accepts.join("/")}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <MaterialStatusBadge status={item.status} />
                      {item.status === "ready" ? (
                        <button
                          type="button"
                          aria-label={`删除${item.label}`}
                          onClick={() => removeMaterial(selectedScene, item.label)}
                          className="flex size-8 items-center justify-center rounded-full border border-stone-300 bg-white/60 text-stone-500 transition hover:border-red-300 hover:text-red-700"
                        >
                          <X className="size-4" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {rule?.helper ? <p className="mt-3 text-xs leading-5 text-stone-500">{rule.helper}</p> : null}
                  {item.status !== "ready" && isText ? (
                    <div className="mt-4 space-y-3">
                      <label htmlFor={inputId} className="sr-only">
                        {`填写${item.label}`}
                      </label>
                      <textarea
                        id={inputId}
                        value={draftValue}
                        rows={4}
                        placeholder={rule?.placeholder}
                        onChange={(event) => setTextDrafts((drafts) => ({ ...drafts, [draftKey]: event.target.value }))}
                        className="min-h-28 w-full resize-none rounded-2xl border border-stone-300 bg-white/70 px-4 py-3 text-sm leading-6 text-stone-800 outline-none transition placeholder:text-stone-400 focus:border-[#2f2a24] focus:bg-white"
                      />
                      <button
                        type="button"
                        aria-label={`保存${item.label}`}
                        disabled={!draftValue.trim()}
                        onClick={() => handleTextMaterial(item.label)}
                        className={cn(
                          "inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium transition",
                          draftValue.trim()
                            ? "bg-[#2f2a24] text-[#fffaf3] hover:bg-[#473f36]"
                            : "cursor-not-allowed bg-stone-200 text-stone-500",
                        )}
                      >
                        <StickyNote className="size-4" />
                        保存文本
                      </button>
                    </div>
                  ) : null}
                  {item.status !== "ready" && !isText ? (
                    <div className="mt-4">
                      <input
                        id={inputId}
                        type="file"
                        accept={toAcceptAttribute(rule?.accepts)}
                        className="sr-only"
                        aria-label={`选择${item.label}文件`}
                        onChange={(event) => handleFileMaterial(item.label, event)}
                      />
                      <label
                        htmlFor={inputId}
                        className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#2f2a24] px-4 py-2.5 text-sm font-medium text-[#fffaf3] transition hover:bg-[#473f36]"
                      >
                        <UploadCloud className="size-4" />
                        选择文件
                      </label>
                    </div>
                  ) : null}
                  {item.summary ? (
                    <div className="mt-3 rounded-xl border border-stone-300/70 bg-white/65 px-3 py-2 text-xs leading-5 text-stone-700">
                      <span className="text-stone-500">{item.fileName}</span>
                      <p className="mt-1">{item.summary}</p>
                    </div>
                  ) : null}
                      </>
                    );
                  })()}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 grid gap-4 rounded-[22px] border border-[#dfc3b4] bg-[#f6e6dc] p-4 sm:p-5 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="text-[11px] font-medium text-[#8d3f2d]">准备状态</p>
              <div className="mt-2 grid gap-1 text-sm leading-6 text-stone-800 sm:grid-cols-2">
                <p>角色：{activeRole.name}</p>
                <p>场景：{readiness.scene.name}</p>
                <p>注入材料：{readiness.readyRequiredCount + readiness.readyOptionalCount} 份摘要</p>
                <p>结束产物：{readiness.scene.name === "面试模拟" ? "AI 面试评价报告" : readiness.scene.name === "访谈训练" ? "AI 访谈报告" : readiness.scene.name === "汇报演练" ? "AI 汇报方案结论报告" : "AI 产品风暴结论报告"}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={!readiness.canStartConversation}
              onClick={sendMessage}
              className={cn(
                "inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-medium transition",
                readiness.canStartConversation
                  ? "bg-[#2f2a24] text-[#fffaf3] hover:bg-[#473f36]"
                  : "cursor-not-allowed border border-stone-300 bg-white/40 text-stone-500",
              )}
            >
              <MessagesSquare className="size-4" />
              进入实时对话
            </button>
          </div>
        </section>
      </div>
        </>
      )}

      {isSetupOpen && isRoleDialogOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-3 sm:items-center">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="custom-role-title"
            className="max-h-[92dvh] w-full max-w-xl overflow-auto rounded-[28px] border border-stone-300 bg-parchment p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-300/80 pb-4">
              <div>
                <p className="text-[11px] font-medium text-stone-500">个人角色</p>
                <h3 id="custom-role-title" className="mt-2 text-2xl font-semibold text-ink">创建个人角色</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">填写名称并上传 `.md` 心智模型文件，创建后生成个人角色 v1 并自动选中。</p>
              </div>
              <button
                type="button"
                aria-label="关闭个人角色弹窗"
                onClick={() => setIsRoleDialogOpen(false)}
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-stone-300 bg-white/70 text-stone-600 hover:bg-white hover:text-ink"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-stone-700">角色名称</span>
                <input
                  value={roleNameDraft}
                  aria-label="角色名称"
                  onChange={(event) => setRoleNameDraft(event.target.value)}
                  placeholder="例如：增长面试官"
                  className="mt-2 h-11 w-full rounded-2xl border border-stone-300 bg-white/70 px-3 text-sm text-stone-800 outline-none placeholder:text-stone-400 focus:border-[#2f2a24]"
                />
              </label>
              <div>
                <input id="custom-role-md" type="file" accept=".md,text/markdown" className="sr-only" aria-label="上传角色 MD 文件" onChange={handleRoleMarkdown} />
                <label
                  htmlFor="custom-role-md"
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-stone-300 bg-white/70 px-4 py-2.5 text-sm font-medium text-stone-700 transition hover:border-stone-400 hover:bg-white"
                >
                  <UploadCloud className="size-4" />
                  上传角色 MD 文件
                </label>
              </div>
              {roleMdFileName ? (
                <div className="rounded-2xl border border-stone-300/80 bg-white/60 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-medium text-ink">{roleMdFileName}</p>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">已读取</span>
                  </div>
                  <p className="mt-3 line-clamp-4 text-sm leading-6 text-stone-600">{rolePreview?.style}</p>
                  {rolePreview?.skills.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {rolePreview.skills.map((skill) => (
                        <span key={skill} className="rounded-full border border-stone-300 bg-stone-50 px-2 py-0.5 text-[11px] text-stone-600">
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {roleUploadError ? <p className="text-xs leading-5 text-red-700">{roleUploadError}</p> : null}
              <button
                type="button"
                onClick={createCustomRole}
                disabled={!roleNameDraft.trim() || !roleMdContent.trim()}
                className={cn(
                  "inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-medium transition",
                  roleNameDraft.trim() && roleMdContent.trim()
                    ? "bg-[#2f2a24] text-[#fffaf3] hover:bg-[#473f36]"
                    : "cursor-not-allowed bg-stone-200 text-stone-500",
                )}
              >
                <Plus className="size-4" />
                创建个人角色
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </AppFrame>
  );
}

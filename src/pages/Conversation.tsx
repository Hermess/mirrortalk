import {
  AudioLines,
  Bot,
  BriefcaseBusiness,
  Captions,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  Lightbulb,
  Mic,
  PanelRight,
  Paperclip,
  PhoneOff,
  Presentation,
  Search,
  StickyNote,
  UploadCloud,
  UserRound,
  Volume2,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { analyzeMaterialFile } from "@/lib/material-preview";
import { buildSceneReportDraft } from "@/lib/report-draft";
import { isNearDuplicateReply, sanitizeAssistantReply } from "@/lib/dialogue-guards";
import { buildSessionMemoryMarkdown } from "@/lib/session-memory";
import { cn } from "@/lib/utils";
import {
  ConversationMaterial,
  ConversationRecord,
  ConversationTurn,
  defaultVoicePresets,
  getSceneReadiness,
  Hotword,
  RoleProfile,
  SceneKey,
  SceneMaterial,
  useAppStore,
} from "@/store/app-store";

type BrowserSpeechRecognitionAlternative = {
  transcript: string;
};

type BrowserSpeechRecognitionResult = {
  isFinal: boolean;
  0?: BrowserSpeechRecognitionAlternative;
};

type BrowserSpeechRecognitionEvent = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
};

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type SpeechRecognitionWindow = Window & typeof globalThis & {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
};

type SceneFlow = {
  title: string;
  materialTitle: string;
  materialHint: string;
  conversationMode: string;
  firstSpeaker: "model" | "user";
  openingLabel: string;
  openingText: string;
  replyLabel: string;
  replyText: string;
  liveStatus: string;
  transcriptHint: string;
  reportName: string;
  stageSteps: string[];
};

type ConversationTurnPhase = "idle" | "listening" | "thinking" | "speaking";

type TurnSubmitReason = "silence" | "manual" | "finish-cue";
type WebSearchResult = {
  title: string;
  url: string;
  content: string;
};
type WebSearchTrace = {
  enabled: boolean;
  provider: string;
  status: "disabled" | "searching" | "not_triggered" | "completed" | "empty" | "failed";
  reason: string;
  queries: string[];
  results: WebSearchResult[];
};

const emptySearchTrace: WebSearchTrace = {
  enabled: false,
  provider: "SearXNG",
  status: "disabled",
  reason: "联网搜索未开启。",
  queries: [],
  results: [],
};
type FinishCueMatch = {
  cue: string;
  kind: "explicit" | "soft";
};

type SceneTurnPolicy = {
  silenceMs: number;
  finishCueMs: number;
  minChars: number;
  finishCues: string[];
  softFinishCues: string[];
  label: string;
};

const AI_THINKING_MS = 180;
const DIALOGUE_REPLY_TIMEOUT_MS = 30000;
const TTS_SYNTHESIS_TIMEOUT_MS = 18000;
const DEFAULT_FINISH_CUE_MS = 2500;

const toAcceptAttribute = (accepts?: string[]) => accepts?.map((item) => `.${item.toLowerCase()}`).join(",");

const officePreviewExtensions = new Set(["doc", "docx", "ppt", "pptx", "xls", "xlsx"]);

const materialStatusLabels: Record<SceneMaterial["status"], string> = {
  missing: "未补齐",
  processing: "解析中",
  ready: "已就绪",
  failed: "解析失败",
};

function buildTextSummary(label: string, value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > 96 ? `${normalized.slice(0, 96)}...` : normalized || `${label} 已填写。`;
}

function buildProcessingSummary(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const sizeMb = file.size / (1024 * 1024);

  if (officePreviewExtensions.has(extension) && sizeMb >= 20) {
    return `正在调用 LibreOffice 转成 PDF 预览，${sizeMb.toFixed(0)}MB 文件通常需要 10-30 秒。`;
  }

  return `正在读取 ${file.name} 的真实内容并生成预览。`;
}

const sceneFlows: Record<SceneKey, SceneFlow> = {
  interview: {
    title: "模拟面试",
    materialTitle: "简历与岗位要求",
    materialHint: "把简历和 JD 给我。所选角色会作为面试官，从真实经历里追问证据。",
    conversationMode: "一场真正的面试",
    firstSpeaker: "model",
    openingLabel: "面试官首问",
    openingText: "我看过你的简历和这份 JD。请用 3 分钟介绍你最有代表性的一段产品经历：目标是什么，你具体做了什么，结果怎么证明？",
    replyLabel: "候选人作答",
    replyText: "你作为候选人正常回答。面试官会听完整段，再追关键证据。",
    liveStatus: "正在听你的回答",
    transcriptHint: "结束后产出 AI 面试评价报告，重点看证据、能力匹配和是否建议进入下一轮。",
    reportName: "AI 面试评价报告",
    stageSteps: ["材料核验", "模型首问", "追问证据链", "生成 AI 面试评价报告"],
  },
  interviewing: {
    title: "访谈进行中",
    materialTitle: "访谈主题与提纲",
    materialHint: "给我主题和问题线索。你提问，我以角色本人身份回答。",
    conversationMode: "像一次一对一访谈",
    firstSpeaker: "user",
    openingLabel: "主持人提问",
    openingText: "你是主持人。直接向被访谈对象提出第一个问题；所选角色会用第一视角回答。",
    replyLabel: "访谈对象回应",
    replyText: "我会直接用第一人称回答，不解释自己在扮演谁。",
    liveStatus: "正在听你的问题",
    transcriptHint: "结束后产出 AI 访谈报告，保留结构化问题意图、第一视角观点提炼和可引用观点。",
    reportName: "AI 访谈报告",
    stageSteps: ["预览访谈内容", "用户首问", "对象应答", "整理访谈闪卡"],
  },
  briefing: {
    title: "汇报演练",
    materialTitle: "汇报材料翻页预览",
    materialHint: "打开材料，像真实汇报一样讲。所选角色会作为领导或客户听取并追问。",
    conversationMode: "给领导或客户做一次真实汇报",
    firstSpeaker: "user",
    openingLabel: "汇报人开场",
    openingText: "我先按材料汇报：这次重点不是讲功能，而是说明项目进展、真实变化和下一步需要的支持。",
    replyLabel: "领导/客户点评追问",
    replyText: "我会先判断这次汇报是否让我放心，再问最关键的问题和拍板条件。",
    liveStatus: "正在听你的汇报",
    transcriptHint: "结束后产出 AI 汇报方案结论报告，写清认可条件、关键异议、方案缺口和下一步要求。",
    reportName: "AI 汇报方案结论报告",
    stageSteps: ["材料翻页", "用户汇报", "对象点评追问", "生成方案结论"],
  },
  brainstorm: {
    title: "头脑风暴",
    materialTitle: "讨论主题与参考材料",
    materialHint: "先说想法，不用完整。所选角色会作为共同参会的产品咨询专家一起打磨。",
    conversationMode: "和产品咨询专家共创方案",
    firstSpeaker: "user",
    openingLabel: "用户想法",
    openingText: "我的初始想法是：别把 AI 产研推广做成培训，要让团队在真实项目里用起来。",
    replyLabel: "产品咨询专家回应",
    replyText: "我会先挑战这个想法，再把它收敛成产品雏形和下一步。",
    liveStatus: "正在听你的想法",
    transcriptHint: "结束后产出 AI 产品风暴结论报告，沉淀观点演进、关键假设和 ToDo。",
    reportName: "AI 产品风暴结论报告",
    stageSteps: ["确认主题", "用户发起想法", "专家共创", "生成方案和 ToDo"],
  },
};

const sceneTurnPolicies: Record<SceneKey, SceneTurnPolicy> = {
  interview: {
    silenceMs: 5500,
    finishCueMs: DEFAULT_FINISH_CUE_MS,
    minChars: 24,
    finishCues: ["回答完毕", "我的回答完毕", "我的回答结束", "说完了", "我说完了", "以上就是我的回答", "就这些", "大概这样", "差不多这些"],
    softFinishCues: ["嗯", "嗯嗯", "好", "好的", "对"],
    label: "长回答模式",
  },
  interviewing: {
    silenceMs: 3000,
    finishCueMs: DEFAULT_FINISH_CUE_MS,
    minChars: 8,
    finishCues: ["问完了", "请回答", "你怎么看", "说完了", "就这些", "先这样"],
    softFinishCues: ["嗯", "嗯嗯", "好", "好的", "对"],
    label: "访谈提问模式",
  },
  briefing: {
    silenceMs: 8000,
    finishCueMs: 1800,
    minChars: 50,
    finishCues: ["汇报完毕", "我的汇报完毕", "汇报结束", "我的汇报结束", "我的汇报结束了", "汇报完了", "我的汇报完了", "本次汇报结束", "本次汇报完毕", "以上是本次汇报", "我讲完了", "先汇报到这里", "说完了", "大概就是这些"],
    softFinishCues: ["嗯", "嗯嗯", "好", "好的"],
    label: "长汇报模式",
  },
  brainstorm: {
    silenceMs: 3500,
    finishCueMs: DEFAULT_FINISH_CUE_MS,
    minChars: 12,
    finishCues: ["说完了", "先这样", "你怎么看", "请继续", "以上", "就这些", "大概这样"],
    softFinishCues: ["嗯", "嗯嗯", "好", "好的", "对"],
    label: "共创讨论模式",
  },
};

function formatSeconds(milliseconds: number) {
  return `${(milliseconds / 1000).toFixed(1)} 秒`;
}

function normalizeTranscript(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

const transcriptCorrectionPairs: Array<[string, string]> = [
  ["高质量暑加工", "高质量数据加工"],
  ["高质量数据及加工", "高质量数据加工"],
  ["高质量数据几加工", "高质量数据加工"],
  ["元书记", "袁书记"],
  ["人工智能家可以", "人工智能可以"],
  ["人工智能家这个", "人工智能这个"],
  ["人工智能家产业", "人工智能产业"],
  ["人工智能夹产业", "人工智能产业"],
  ["美丽看一下", "为例看一下"],
  ["可以共模型训练", "可以供模型训练"],
  ["可共模型训练", "可供模型训练"],
  ["共模型训练", "供模型训练"],
  ["杭州与辽阔", "杭州数据交易所"],
  ["杭州塑胶锁", "杭州数据交易所"],
  ["杭州数交锁", "杭州数据交易所"],
  ["数据要素推广销售", "数据要素推广和销售"],
];

function applyTranscriptCorrections(text: string, hotwords: Hotword[]) {
  let corrected = text;

  for (const [wrong, right] of transcriptCorrectionPairs) {
    corrected = corrected.split(wrong).join(right);
  }

  for (const hotword of hotwords) {
    if (!hotword.replacement?.trim()) {
      continue;
    }

    corrected = corrected.split(hotword.term).join(hotword.replacement.trim());
  }

  return corrected;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeout);
  }
}

function findFinishCue(text: string, policy: SceneTurnPolicy): FinishCueMatch | null {
  const compactText = text.replace(/\s+/g, "");
  const explicitCue = policy.finishCues.find((cue) => compactText.includes(cue.replace(/\s+/g, "")));
  if (explicitCue) {
    return { cue: explicitCue, kind: "explicit" };
  }

  const tail = compactText.slice(-12);
  const softCue = policy.softFinishCues.find((cue) => tail.endsWith(cue.replace(/\s+/g, "")));
  return softCue ? { cue: softCue, kind: "soft" } : null;
}

function getRoleShortName(roleName: string) {
  return roleName.trim() || "当前角色";
}

function buildOpeningText(sceneId: SceneKey, flow: SceneFlow) {
  if (sceneId === "interview") {
    return "我看过你的简历和这份 JD。请用 3 分钟介绍你最有代表性的一段产品经历：目标是什么，你具体做了什么，结果怎么证明？";
  }

  return flow.openingText;
}

function buildOpeningLabel(sceneId: SceneKey, flow: SceneFlow, roleName: string) {
  const name = getRoleShortName(roleName);

  if (flow.firstSpeaker === "model") {
    if (sceneId === "interview") {
      return `${name}面试官首问`;
    }
    return `${name}首问`;
  }

  if (sceneId === "interviewing") {
    return "你主持提问";
  }

  if (sceneId === "briefing") {
    return "你开始汇报";
  }

  return "你发起想法";
}

function buildReplyLabel(sceneId: SceneKey, roleName: string) {
  const name = getRoleShortName(roleName);

  if (sceneId === "interview") {
    return `候选人作答后，${name}面试官追问`;
  }

  if (sceneId === "briefing") {
    return `${name}领导/客户点评追问`;
  }

  if (sceneId === "brainstorm") {
    return `${name}产品咨询专家回应`;
  }

  return `${name}访谈对象回应`;
}

async function generateAssistantReply({
  sceneId,
  transcript,
  role,
  materials,
  history,
  sessionMemoryMd,
  webSearch,
}: {
  sceneId: SceneKey;
  transcript: string;
  role: RoleProfile;
  materials: SceneMaterial[];
  history: ConversationTurn[];
  sessionMemoryMd: string;
  webSearch: {
    enabled: boolean;
    provider: string;
    endpoint: string;
    maxResults: number;
  };
}) {
  const response = await fetchWithTimeout("/api/dialogue/reply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      scene_id: sceneId,
      transcript,
      role: {
        name: role.name,
        style: role.style,
        skills: role.skills,
        md_content: role.mdContent,
      },
      materials: materials.map((material) => ({
        label: material.label,
        input_type: material.inputType,
        file_name: material.fileName,
        file_type: material.fileType,
        summary: material.summary,
        content: material.content ?? "",
      })),
      history: history.slice(-8).map((turn) => ({
        speaker: turn.speaker,
        transcript: turn.transcript,
      })),
      session_memory_md: sessionMemoryMd,
      web_search_enabled: webSearch.enabled,
      web_search_provider: webSearch.provider,
      web_search_endpoint: webSearch.endpoint,
      web_search_max_results: webSearch.maxResults,
    }),
  }, DIALOGUE_REPLY_TIMEOUT_MS);

  if (!response.ok) {
    let message = "模型网关调用失败";
    try {
      const errorPayload = await response.json() as { detail?: string };
      message = errorPayload.detail || message;
    } catch {
      // Keep the generic message when the backend did not return JSON.
    }
    throw new Error(message);
  }

  const payload = await response.json() as {
    success?: boolean;
    data?: {
      reply_text?: string;
      search_trace?: Partial<WebSearchTrace>;
    };
  };
  const replyText = payload.data?.reply_text?.trim();
  if (!payload.success || !replyText) {
    throw new Error("模型网关返回为空");
  }

  const rawTrace = payload.data?.search_trace;
  const searchTrace: WebSearchTrace | null = rawTrace
    ? {
      enabled: Boolean(rawTrace.enabled),
      provider: String(rawTrace.provider || webSearch.provider),
      status: (rawTrace.status as WebSearchTrace["status"]) || (rawTrace.enabled ? "completed" : "disabled"),
      reason: String(rawTrace.reason || ""),
      queries: Array.isArray(rawTrace.queries) ? rawTrace.queries.map(String) : [],
      results: Array.isArray(rawTrace.results)
        ? rawTrace.results.map((result) => ({
          title: String(result.title || ""),
          url: String(result.url || ""),
          content: String(result.content || ""),
        })).filter((result) => result.title && result.url)
        : [],
    }
    : null;

  const sanitizedReply = sanitizeAssistantReply(replyText, role.name);
  if (!sanitizedReply) {
    throw new Error("模型回复无有效内容");
  }

  return {
    replyText: sanitizedReply,
    searchTrace,
  };
}

async function synthesizeRemoteTts({
  text,
  voiceType,
  speedRatio,
  pitchRatio,
}: {
  text: string;
  voiceType: string;
  speedRatio: number;
  pitchRatio: number;
}) {
  const response = await fetchWithTimeout("/api/voice/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      voice_type: voiceType,
      speed_ratio: speedRatio,
      pitch_ratio: pitchRatio,
      encoding: "mp3",
    }),
  }, TTS_SYNTHESIS_TIMEOUT_MS);

  if (!response.ok) {
    throw new Error("TTS synthesis failed");
  }

  const payload = await response.json() as { success?: boolean; data?: { audio_url?: string; provider?: string; voice_type?: string } };
  const audioUrl = payload.data?.audio_url;
  if (!payload.success || !audioUrl) {
    throw new Error("TTS audio missing");
  }
  return {
    audioUrl,
    provider: payload.data?.provider ?? "豆包语音",
    voiceType: payload.data?.voice_type ?? "",
  };
}

type LivePreviewPage = {
  page: number;
  title: string;
  blocks: string[];
};

function getMaterialFileType(material: SceneMaterial) {
  return material.fileType ?? material.fileName.split(".").pop()?.toLowerCase() ?? (material.inputType === "text" ? "text" : "file");
}

function splitPreviewText(value: string) {
  return value
    .split(/\r?\n|。|；|;|\n/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function buildPreviewPages(sceneId: SceneKey, material: SceneMaterial): LivePreviewPage[] {
  const blocks = splitPreviewText(material.content ?? material.summary);
  const pageSize = sceneId === "briefing" ? 6 : 8;
  const pages: LivePreviewPage[] = [];

  for (let index = 0; index < blocks.length; index += pageSize) {
    pages.push({
      page: pages.length + 1,
      title: material.label,
      blocks: blocks.slice(index, index + pageSize),
    });
  }

  return pages.length > 0 ? pages : [
    {
      page: 1,
      title: material.label,
      blocks: [material.previewMessage ?? material.summary],
    },
  ];
}

function formatDateTime(date: Date) {
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatClock(date = new Date()) {
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatDuration(milliseconds: number) {
  const totalSeconds = Math.max(1, Math.round(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

function getHistoryFileType(material: SceneMaterial): ConversationMaterial["fileType"] {
  const rawType = getMaterialFileType(material).toLowerCase();

  if (rawType === "pdf") {
    return "pdf";
  }
  if (rawType === "doc" || rawType === "docx") {
    return "docx";
  }
  if (rawType === "ppt" || rawType === "pptx") {
    return "pptx";
  }
  if (rawType === "xls" || rawType === "xlsx") {
    return "xlsx";
  }
  if (rawType === "md" || rawType === "markdown") {
    return "md";
  }

  return "text";
}

function toHistoryMaterial(sceneId: SceneKey, material: SceneMaterial): ConversationMaterial {
  return {
    id: material.id,
    label: material.label,
    fileName: material.fileName,
    fileType: getHistoryFileType(material),
    previewMode: material.previewMode ?? (material.inputType === "text" ? "text" : "unsupported"),
    previewUrl: material.previewUrl,
    previewMimeType: material.previewMimeType,
    previewMessage: material.previewMessage,
    source: material.inputType === "text" ? "manual" : "uploaded",
    summary: material.summary,
    previewPages: buildPreviewPages(sceneId, material),
  };
}

function buildConversationTitle(sceneId: SceneKey, roleName: string, startedAt: Date) {
  const dateLabel = formatDateTime(startedAt).slice(5);
  if (sceneId === "interview") {
    return `${roleName}面试 · ${dateLabel}`;
  }
  if (sceneId === "interviewing") {
    return `${roleName}访谈 · ${dateLabel}`;
  }
  if (sceneId === "briefing") {
    return `${roleName}汇报演练 · ${dateLabel}`;
  }
  return `${roleName}头脑风暴 · ${dateLabel}`;
}

function MaterialPreview({
  sceneId,
  materials,
  activeMaterialId,
  pageIndex,
  onMaterialChange,
  onPageChange,
  onSupplementMaterial,
}: {
  sceneId: SceneKey;
  materials: SceneMaterial[];
  activeMaterialId: string;
  pageIndex: number;
  onMaterialChange: (materialId: string) => void;
  onPageChange: (index: number) => void;
  onSupplementMaterial: () => void;
}) {
  const flow = sceneFlows[sceneId];
  const activeMaterial =
    materials.find((material) => material.id === activeMaterialId)
    ?? materials.find((material) => material.inputType === "file")
    ?? materials[0];
  const pages = activeMaterial ? buildPreviewPages(sceneId, activeMaterial) : [];
  const currentPage = pages[Math.min(pageIndex, pages.length - 1)];
  const fileType = activeMaterial ? getMaterialFileType(activeMaterial).toUpperCase() : "";
  const canInlinePdf = Boolean(activeMaterial?.previewUrl && activeMaterial.previewMimeType === "application/pdf");
  const hasPageRail = !canInlinePdf && pages.length > 1;
  const previewLabel = activeMaterial.previewMimeType === "application/pdf"
    ? activeMaterial.previewMode === "converted-pdf"
      ? "LibreOffice PDF 预览"
      : "PDF 原文预览"
    : activeMaterial.previewMode === "unsupported"
      ? "暂不可预览"
      : "已读取文件文本";

  return (
    <aside className="min-h-0 overflow-auto rounded-[28px] border border-white/60 bg-[#f8f5f0]/90 p-4 shadow-[0_20px_70px_rgba(91,70,82,0.12)] backdrop-blur xl:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-[#8c7a85]">材料预览</p>
          <h2 className="mt-2 text-xl font-semibold text-[#2b252a]">{flow.materialTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-[#766b74]">{flow.materialHint}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          {sceneId === "briefing" ? <Presentation className="size-5 text-[#7c5368]" /> : <ClipboardList className="size-5 text-[#7c5368]" />}
          <button
            type="button"
            aria-label="添加材料"
            onClick={onSupplementMaterial}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d7cbd4] bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#5f5560] transition hover:bg-white"
          >
            <Paperclip className="size-3.5" />
            添加材料
          </button>
        </div>
      </div>
      <div className="mt-4 rounded-2xl border border-[#d7cbd4] bg-white/55 px-3 py-2 text-xs leading-5 text-[#766b74]">
        <span className="font-semibold text-[#4f4650]">材料面板只读</span>
        <span className="ml-2">AI 引用过的片段会在这里高亮，补充新材料后会从下一轮起进入上下文。</span>
      </div>

      {materials.length > 0 && activeMaterial && currentPage ? (
        <section className="mt-5 overflow-hidden rounded-[24px] border border-[#d7cbd4] bg-[#efebe6]">
          <div className="flex items-center gap-2 border-b border-[#d7cbd4] bg-white/70 px-3 py-2">
            <div className="flex size-8 items-center justify-center rounded-full bg-[#2f2a24] text-white">
              {sceneId === "briefing" ? <Presentation className="size-4" /> : <FileText className="size-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#2b252a]">{activeMaterial.fileName}</p>
              <p className="text-[11px] text-[#7d727b]">{previewLabel}</p>
            </div>
            <span className="rounded-full border border-[#d7cbd4] bg-white px-2.5 py-1 text-[11px] font-medium text-[#6f6570]">{fileType}</span>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-[#d7cbd4] bg-[#faf7f3] px-3 py-2">
            {materials.map((material) => (
              <button
                key={material.id}
                type="button"
                onClick={() => {
                  onMaterialChange(material.id);
                  onPageChange(0);
                }}
                className={cn(
                  "max-w-full rounded-full px-3 py-1.5 text-xs font-medium transition",
                  material.id === activeMaterial.id ? "bg-[#2f2a24] text-[#fffaf3]" : "bg-white text-[#6f6570] hover:text-[#2f2a24]",
                )}
              >
                <span className="block truncate">{material.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 border-b border-[#d7cbd4] bg-white/55 px-3 py-2">
            <button
              type="button"
              aria-label="上一页材料"
              onClick={() => onPageChange(Math.max(0, pageIndex - 1))}
              disabled={pageIndex === 0}
              className="flex size-9 items-center justify-center rounded-full border border-[#d7cbd4] bg-white text-[#625863] disabled:opacity-35"
            >
              <ChevronLeft className="size-5" />
            </button>
            <p className="text-xs font-medium text-[#7a6c76]">第 {currentPage.page} / {pages.length} 页 · 100%</p>
            <button
              type="button"
              aria-label="下一页材料"
              onClick={() => onPageChange(Math.min(pages.length - 1, pageIndex + 1))}
              disabled={pageIndex === pages.length - 1}
              className="flex size-9 items-center justify-center rounded-full border border-[#d7cbd4] bg-white text-[#625863] disabled:opacity-35"
            >
              <ChevronRight className="size-5" />
            </button>
          </div>

          {activeMaterial.previewMessage ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d7cbd4] bg-[#fffaf4] px-3 py-2 text-xs leading-5 text-[#746872]">
              <span>{activeMaterial.previewMessage}</span>
              {canInlinePdf && activeMaterial.previewUrl ? (
                <a
                  href={activeMaterial.previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#2f2a24] underline-offset-4 hover:underline"
                >
                  打开 PDF
                </a>
              ) : null}
            </div>
          ) : null}

          <div className={cn("p-3", hasPageRail && "grid gap-3 sm:grid-cols-[76px_minmax(0,1fr)]")}>
            {hasPageRail ? (
              <div className="hidden space-y-2 sm:block">
                {pages.map((page, index) => (
                  <button
                    key={page.page}
                    type="button"
                    aria-label={`预览第 ${page.page} 页`}
                    onClick={() => onPageChange(index)}
                    className={cn(
                      "aspect-video w-full rounded-lg border bg-white text-[10px] font-semibold text-[#625863]",
                      index === pageIndex ? "border-[#2f2a24] ring-2 ring-[#2f2a24]/20" : "border-[#d7cbd4]",
                    )}
                  >
                    {page.page}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="min-h-[390px] rounded-[18px] bg-[#ded9d2] p-3 shadow-inner">
              {canInlinePdf ? (
                <iframe
                  title={`${activeMaterial.fileName} 预览`}
                  src={activeMaterial.previewUrl}
                  className="h-[520px] w-full rounded-xl border border-[#cfc7bf] bg-white"
                />
              ) : (
                <article className={cn("mx-auto min-h-[500px] max-w-[380px] rounded-sm border border-[#cfc7bf] bg-white px-7 py-8 shadow-[0_20px_60px_rgba(65,55,45,0.2)]", activeMaterial.previewMode === "unsupported" && "border-dashed")}>
                  <p className="text-xs text-[#958994]">{activeMaterial.fileName}</p>
                  <h3 className="mt-4 text-xl font-semibold leading-tight text-[#2b252a]">{currentPage.title}</h3>
                  <div className="mt-6 space-y-4 text-sm leading-7 text-[#625863]">
                    {currentPage.blocks.map((block) => (
                      <p key={block}>{block}</p>
                    ))}
                  </div>
                </article>
              )}
            </div>
          </div>
        </section>
      ) : (
        <div className="mt-5 rounded-[22px] border border-dashed border-[#d7cbd4] bg-white/45 p-4 text-sm leading-6 text-[#766b74]">
          当前没有可预览材料，请回到工作台补齐场景材料。
        </div>
      )}
    </aside>
  );
}

type ReadinessScene = ReturnType<typeof getSceneReadiness>["scene"];

function SupplementMaterialDialog({
  scene,
  materials,
  textDrafts,
  onTextDraftChange,
  onTextSave,
  onFileChange,
  onClose,
}: {
  scene: ReadinessScene;
  materials: SceneMaterial[];
  textDrafts: Record<string, string>;
  onTextDraftChange: (label: string, value: string) => void;
  onTextSave: (label: string) => void;
  onFileChange: (label: string, event: ChangeEvent<HTMLInputElement>) => void;
  onClose: () => void;
}) {
  const materialLabels = [...scene.required, ...scene.optional];

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-[#2b252a]/35 px-3 py-4 backdrop-blur-sm sm:items-center">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="supplement-material-title"
        className="max-h-[88dvh] w-full max-w-2xl overflow-auto rounded-[28px] border border-white/70 bg-[#fffaf5] p-4 shadow-[0_28px_90px_rgba(50,35,48,0.26)] sm:p-5"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#e4d8df] pb-4">
          <div>
            <p className="text-[11px] font-medium text-[#8c7a85]">{scene.name}</p>
            <h2 id="supplement-material-title" className="mt-1 text-2xl font-semibold text-[#2b252a]">
              补充材料
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#766b74]">
              上传或粘贴后会立即进入材料面板，从下一轮对话开始进入上下文；替换同类材料时会覆盖当前版本。
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭补充材料"
            onClick={onClose}
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#d7cbd4] bg-white text-[#4f4650] transition hover:bg-[#f8f1ed]"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {materialLabels.map((label) => {
            const rule = scene.materialRules[label];
            const existing = materials.find((material) => material.label === label);
            const status = existing?.status ?? "missing";
            const isText = rule?.inputType === "text";
            const draftValue = textDrafts[label] ?? "";
            const inputId = `conversation-supplement-${scene.id}-${label}`;

            return (
              <article key={label} className="rounded-2xl border border-[#e4d8df] bg-white/70 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#2b252a]">{label}</p>
                    <p className="mt-1 text-xs leading-5 text-[#817783]">
                      {scene.required.includes(label) ? "启动必需" : "推荐补充"} · {isText ? "手填文本" : "文件上传"}
                      {rule?.accepts?.length ? ` · ${rule.accepts.join("/")}` : ""}
                    </p>
                  </div>
                  <span className={cn(
                    "rounded-full px-3 py-1 text-[11px] font-medium",
                    status === "ready" && "bg-emerald-50 text-emerald-700",
                    status === "processing" && "bg-amber-50 text-amber-700",
                    status === "failed" && "bg-red-50 text-red-700",
                    status === "missing" && "bg-stone-100 text-stone-500",
                  )}>
                    {materialStatusLabels[status]}
                  </span>
                </div>
                {rule?.helper ? <p className="mt-3 text-xs leading-5 text-[#817783]">{rule.helper}</p> : null}

                {isText ? (
                  <div className="mt-3 space-y-3">
                    <label htmlFor={inputId} className="sr-only">{`补充填写${label}`}</label>
                    <textarea
                      id={inputId}
                      aria-label={`补充填写${label}`}
                      value={draftValue}
                      rows={3}
                      placeholder={rule?.placeholder}
                      onChange={(event) => onTextDraftChange(label, event.target.value)}
                      className="min-h-24 w-full resize-none rounded-2xl border border-[#d7cbd4] bg-white px-4 py-3 text-sm leading-6 text-[#2b252a] outline-none transition placeholder:text-[#aaa0aa] focus:border-[#2f2a24]"
                    />
                    <button
                      type="button"
                      disabled={!draftValue.trim()}
                      onClick={() => onTextSave(label)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition",
                        draftValue.trim() ? "bg-[#2f2a24] text-[#fffaf3] hover:bg-[#473f36]" : "cursor-not-allowed bg-stone-200 text-stone-500",
                      )}
                    >
                      <StickyNote className="size-4" />
                      保存到上下文
                    </button>
                  </div>
                ) : (
                  <div className="mt-3">
                    <input
                      id={inputId}
                      type="file"
                      accept={toAcceptAttribute(rule?.accepts)}
                      className="sr-only"
                      aria-label={`补充选择${label}文件`}
                      onChange={(event) => onFileChange(label, event)}
                    />
                    <label
                      htmlFor={inputId}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#2f2a24] px-4 py-2 text-sm font-semibold text-[#fffaf3] transition hover:bg-[#473f36]"
                    >
                      <UploadCloud className="size-4" />
                      选择文件
                    </label>
                  </div>
                )}

                {existing?.summary ? (
                  <div className="mt-3 rounded-xl border border-[#e4d8df] bg-[#fffaf5] px-3 py-2 text-xs leading-5 text-[#6f6570]">
                    <span className="font-medium text-[#4f4650]">{existing.fileName}</span>
                    <p className="mt-1">{existing.summary}</p>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function SearchProcess({
  supportsWebSearch,
  isEnabled,
  trace,
}: {
  supportsWebSearch: boolean;
  isEnabled: boolean;
  trace: WebSearchTrace;
}) {
  if (!supportsWebSearch || !isEnabled) {
    return null;
  }

  const statusText = trace.status === "searching"
    ? "正在检索公开资料"
    : trace.status === "completed"
      ? `已查阅 ${trace.results.length} 个来源`
      : trace.status === "empty"
        ? "没有找到可用来源"
        : trace.status === "failed"
          ? "检索失败，已继续使用材料上下文"
          : "等待本轮问题触发检索";

  return (
    <div aria-label="本轮检索过程" className="mt-4 rounded-2xl border border-white/60 bg-white/45 p-3 text-left text-xs leading-5 text-[#756a74]">
      <div className="flex flex-wrap items-center gap-2 font-medium text-[#4f4650]">
        <Search className="size-4" />
        <span>检索过程</span>
        <span className="rounded-full bg-white/70 px-2 py-0.5 text-[11px] text-[#6d626c]">{statusText}</span>
        {trace.provider ? <span className="text-[11px] text-[#948893]">{trace.provider}</span> : null}
      </div>
      {trace.queries.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {trace.queries.map((query) => (
            <span key={query} className="rounded-full bg-white/70 px-3 py-1 text-xs font-medium text-[#514852]">{query}</span>
          ))}
        </div>
      ) : null}

      {trace.reason ? <p className="mt-2">{trace.reason}</p> : null}

      {trace.results.length > 0 ? (
        <div className="mt-2 space-y-2">
          {trace.results.map((result) => (
            <a
              key={`${result.title}-${result.url}`}
              href={result.url}
              aria-label={result.title}
              target="_blank"
              rel="noreferrer"
              className="block rounded-2xl border border-white/70 bg-white/60 px-3 py-2 text-left transition hover:bg-white"
            >
              <span className="block text-sm font-semibold text-[#2f2a24]">{result.title}</span>
              {result.content ? <span className="mt-1 line-clamp-2 block text-xs leading-5 text-[#817783]">{result.content}</span> : null}
              <span className="mt-1 block truncate text-[11px] text-[#9a8f99]">{result.url}</span>
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function Conversation() {
  const [materialPageIndex, setMaterialPageIndex] = useState(0);
  const [activeMaterialId, setActiveMaterialId] = useState("");
  const [materialsOpen, setMaterialsOpen] = useState(true);
  const [isSupplementDialogOpen, setIsSupplementDialogOpen] = useState(false);
  const [supplementTextDrafts, setSupplementTextDrafts] = useState<Record<string, string>>({});
  const [captionsVisible, setCaptionsVisible] = useState(true);
  const [isMicOn, setIsMicOn] = useState(false);
  const [isVoicePaused, setIsVoicePaused] = useState(false);
  const [isTtsPlaybackOn, setIsTtsPlaybackOn] = useState(true);
  const [micStatus, setMicStatus] = useState("麦克风未开启");
  const [micError, setMicError] = useState("");
  const [transcriptStatus, setTranscriptStatus] = useState("等待麦克风开启");
  const [finalTranscript, setFinalTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [turnPhase, setTurnPhase] = useState<ConversationTurnPhase>("idle");
  const [turnTriggerStatus, setTurnTriggerStatus] = useState("麦克风开启后开始聆听");
  const [submittedTranscript, setSubmittedTranscript] = useState("");
  const [assistantReplyText, setAssistantReplyText] = useState("");
  const [assistantSpeechStatus, setAssistantSpeechStatus] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [searchTrace, setSearchTrace] = useState<WebSearchTrace>(emptySearchTrace);
  const [localSearchEnabled, setLocalSearchEnabled] = useState(false);
  const [conversationTurns, setConversationTurns] = useState<ConversationTurn[]>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recognitionShouldRunRef = useRef(false);
  const recognitionSessionRef = useRef(0);
  const turnSilenceTimerRef = useRef<number | null>(null);
  const assistantTimersRef = useRef<number[]>([]);
  const speechFallbackTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastSubmittedTranscriptRef = useRef("");
  const assistantTurnRef = useRef(0);
  const finishedAssistantTurnIdsRef = useRef<Set<number>>(new Set());
  const isMountedRef = useRef(true);
  const currentAssistantReplyRef = useRef("");
  const currentAssistantPolicyRef = useRef<SceneTurnPolicy | null>(null);
  const conversationStartedAtRef = useRef(new Date());
  const conversationSavedRef = useRef(false);
  const conversationTurnsRef = useRef<ConversationTurn[]>([]);
  const state = useAppStore();
  const readiness = getSceneReadiness(state);
  const flow = sceneFlows[readiness.scene.id];
  const turnPolicy = sceneTurnPolicies[readiness.scene.id];
  const activeRole = state.roles.find((role) => role.id === state.selectedRoleId) ?? state.roles[0];
  const conversationRuntime = state.modelRuntimeConfigs.conversation;
  const activeVoicePreset = defaultVoicePresets.find((preset) => preset.id === state.modelConfig.voicePresetId) ?? defaultVoicePresets[0];
  const ttsSpeedRatio = Math.min(1.4, Math.max(0.6, Number(state.modelConfig.voiceSpeed) || 0.96));
  const ttsPitchRatio = Math.min(1.4, Math.max(0.6, 1 + (Number(state.modelConfig.voicePitch) || 0) * 0.05));
  const supportsWebSearch = readiness.scene.id === "interviewing" || readiness.scene.id === "brainstorm";
  const webSearchEndpoint = String(conversationRuntime.params.webSearchEndpoint || "");
  const webSearchProvider = String(conversationRuntime.params.webSearchProvider || "SearXNG");
  const webSearchMaxResults = Number(conversationRuntime.params.webSearchMaxResults || 4);
  const isWebSearchEnabled = supportsWebSearch && localSearchEnabled;
  const materialOrder = [...readiness.scene.required, ...readiness.scene.optional];
  const hotwords = state.hotwords;
  const sceneAllMaterials = state.materials
    .filter((material) => material.sceneId === readiness.scene.id)
    .sort((left, right) => materialOrder.indexOf(left.label) - materialOrder.indexOf(right.label));
  const sceneMaterials = state.materials
    .filter((material) => material.sceneId === readiness.scene.id && material.status === "ready")
    .sort((left, right) => materialOrder.indexOf(left.label) - materialOrder.indexOf(right.label));

  const appendConversationTurn = useCallback((turn: Omit<ConversationTurn, "id" | "timestamp">) => {
    const transcript = normalizeTranscript(turn.transcript);
    if (!transcript) {
      return;
    }

    const exists = conversationTurnsRef.current.some(
      (item) => item.speaker === turn.speaker && item.transcript === transcript,
    );
    if (exists) {
      return;
    }

    const nextTurn: ConversationTurn = {
      ...turn,
      transcript,
      id: `turn-${Date.now()}-${conversationTurnsRef.current.length + 1}`,
      timestamp: formatClock(),
    };
    const nextTurns = [...conversationTurnsRef.current, nextTurn];
    conversationTurnsRef.current = nextTurns;
    setConversationTurns(nextTurns);
  }, []);

  const showConversationTip = useCallback((message: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage("");
      toastTimerRef.current = null;
    }, 1500);
  }, []);

  const buildTurnsForSave = useCallback(() => {
    const turns = [...conversationTurnsRef.current];
    const appendIfMissing = (turn: Omit<ConversationTurn, "id" | "timestamp">) => {
      const transcript = normalizeTranscript(turn.transcript);
      if (!transcript) {
        return;
      }
      if (turns.some((item) => item.speaker === turn.speaker && item.transcript === transcript)) {
        return;
      }
      turns.push({
        ...turn,
        transcript,
        id: `turn-save-${Date.now()}-${turns.length + 1}`,
        timestamp: formatClock(),
      });
    };

    appendIfMissing({ speaker: "user", transcript: submittedTranscript, audioStatus: "captured" });
    appendIfMissing({
      speaker: "assistant",
      transcript: assistantReplyText || currentAssistantReplyRef.current,
      audioStatus: "tts-played",
    });

    return turns;
  }, [assistantReplyText, submittedTranscript]);

  const saveConversationToHistory = useCallback(() => {
    if (conversationSavedRef.current) {
      return;
    }

    const turns = buildTurnsForSave();
    if (turns.length === 0) {
      return;
    }

    const startedAt = conversationStartedAtRef.current;
    const materials = sceneMaterials.map((material) => toHistoryMaterial(readiness.scene.id, material));
    const reportDraft = buildSceneReportDraft({
      sceneId: readiness.scene.id,
      roleName: activeRole.name,
      turns,
      materials,
    });
    const record: ConversationRecord = {
      id: `conv-${startedAt.getTime()}-${Date.now()}`,
      title: buildConversationTitle(readiness.scene.id, activeRole.name, startedAt),
      sceneId: readiness.scene.id,
      sceneName: readiness.scene.name,
      roleName: activeRole.name,
      startedAt: formatDateTime(startedAt),
      duration: formatDuration(Date.now() - startedAt.getTime()),
      materials,
      turns,
      ...reportDraft,
    };

    state.saveConversationRecord(record);
    conversationSavedRef.current = true;
  }, [activeRole.name, buildTurnsForSave, readiness.scene.id, readiness.scene.name, sceneMaterials, state]);

  useEffect(() => {
    const firstMaterialId = (sceneMaterials.find((material) => material.inputType === "file") ?? sceneMaterials[0])?.id ?? "";
    if (activeMaterialId && sceneMaterials.some((material) => material.id === activeMaterialId)) {
      return;
    }

    setActiveMaterialId(firstMaterialId);
    setMaterialPageIndex(0);
  }, [activeMaterialId, sceneMaterials]);

  useEffect(() => {
    setLocalSearchEnabled(Boolean(conversationRuntime.params.webSearchEnabled));
  }, [conversationRuntime.params.webSearchEnabled]);

  useEffect(() => {
    setSearchTrace({
      ...emptySearchTrace,
      provider: webSearchProvider,
      enabled: isWebSearchEnabled,
      status: isWebSearchEnabled ? "not_triggered" : "disabled",
      reason: isWebSearchEnabled ? "等待本轮问题触发检索。" : supportsWebSearch ? "联网搜索未开启。" : "当前场景不使用联网搜索。",
    });
  }, [isWebSearchEnabled, readiness.scene.id, supportsWebSearch, webSearchProvider]);

  const clearTurnSilenceTimer = useCallback(() => {
    if (turnSilenceTimerRef.current) {
      window.clearTimeout(turnSilenceTimerRef.current);
      turnSilenceTimerRef.current = null;
    }
  }, []);

  const stopAssistantOutput = useCallback(() => {
    assistantTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    assistantTimersRef.current = [];
    if (speechFallbackTimerRef.current) {
      window.clearTimeout(speechFallbackTimerRef.current);
      speechFallbackTimerRef.current = null;
    }
    if (remoteAudioRef.current) {
      const audio = remoteAudioRef.current;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      try {
        audio.load();
      } catch {
        // Some browsers throw when reloading a detached data URL; the audio is already stopped.
      }
      remoteAudioRef.current = null;
    }
    window.speechSynthesis?.cancel();
  }, []);

  const clearAssistantTimers = useCallback(() => {
    assistantTurnRef.current += 1;
    stopAssistantOutput();
  }, [stopAssistantOutput]);

  const isAssistantTurnCurrent = useCallback((turnId: number) => {
    return isMountedRef.current && assistantTurnRef.current === turnId;
  }, []);

  const stopSpeechRecognition = useCallback(() => {
    recognitionShouldRunRef.current = false;
    recognitionSessionRef.current += 1;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        if (recognition.abort) {
          recognition.abort();
        } else {
          recognition.stop();
        }
      } catch {
        // The browser may already have stopped this recognition instance.
      }
    }
    setInterimTranscript("");
  }, []);

  const startSpeechRecognition = useCallback(() => {
    const SpeechRecognition =
      (window as SpeechRecognitionWindow).SpeechRecognition ??
      (window as SpeechRecognitionWindow).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setTranscriptStatus("当前浏览器不支持实时转写，已开始录音但不会自动出字。");
      return;
    }

    const previousRecognition = recognitionRef.current;
    if (previousRecognition) {
      previousRecognition.onresult = null;
      previousRecognition.onerror = null;
      previousRecognition.onend = null;
      try {
        if (previousRecognition.abort) {
          previousRecognition.abort();
        } else {
          previousRecognition.stop();
        }
      } catch {
        // Ignore stale recognition instances; the new session below becomes authoritative.
      }
    }

    const recognition = new SpeechRecognition();
    recognitionSessionRef.current += 1;
    const sessionId = recognitionSessionRef.current;
    recognition.lang = "zh-CN";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionShouldRunRef.current = true;

    recognition.onresult = (event) => {
      if (recognitionSessionRef.current !== sessionId || recognitionRef.current !== recognition) {
        return;
      }

      let interimText = "";
      let finalText = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const text = result?.[0]?.transcript?.trim() ?? "";
        if (!text) {
          continue;
        }

        if (result.isFinal) {
          finalText += `${text} `;
        } else {
          interimText += `${text} `;
        }
      }

      if (finalText.trim()) {
        setFinalTranscript((current) => `${current}${current ? " " : ""}${finalText.trim()}`);
        setTranscriptStatus("已更新用户语音文字稿");
      } else if (interimText.trim()) {
        setTranscriptStatus("正在实时转写");
      } else {
        setTranscriptStatus("正在聆听，请开始说话");
      }

      setInterimTranscript(interimText.trim());
    };

    recognition.onerror = (event) => {
      if (recognitionSessionRef.current !== sessionId || recognitionRef.current !== recognition) {
        return;
      }

      if (event.error === "aborted") {
        if (recognitionShouldRunRef.current) {
          setTranscriptStatus("实时转写正在重连");
        }
        return;
      }

      const error = event.error ? `：${event.error}` : "";
      setTranscriptStatus(`实时转写暂不可用${error}`);
    };

    recognition.onend = () => {
      if (!recognitionShouldRunRef.current || recognitionSessionRef.current !== sessionId || recognitionRef.current !== recognition) {
        return;
      }

      window.setTimeout(() => {
        if (!recognitionShouldRunRef.current || recognitionSessionRef.current !== sessionId || recognitionRef.current !== recognition) {
          return;
        }

        try {
          recognition.start();
        } catch {
          setTranscriptStatus("实时转写正在重连");
        }
      }, 250);
    };

    recognitionRef.current = recognition;
    setTranscriptStatus("正在启动实时转写");

    try {
      recognition.start();
    } catch {
      setTranscriptStatus("实时转写启动失败，请重新点击麦克风");
    }
  }, []);

  const finishAssistantTurn = useCallback((replyText: string, policy: SceneTurnPolicy, turnId: number, finalStatus = "已回答，文字稿已归入字幕") => {
    if (!isAssistantTurnCurrent(turnId)) {
      return;
    }
    if (finishedAssistantTurnIdsRef.current.has(turnId)) {
      return;
    }
    finishedAssistantTurnIdsRef.current.add(turnId);

    if (speechFallbackTimerRef.current) {
      window.clearTimeout(speechFallbackTimerRef.current);
      speechFallbackTimerRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.onended = null;
      remoteAudioRef.current.onerror = null;
      remoteAudioRef.current = null;
    }

    setAssistantReplyText(replyText);
    setAssistantSpeechStatus(finalStatus);
    appendConversationTurn({ speaker: "assistant", transcript: replyText, audioStatus: "tts-played" });

    if (isMicOn && !isVoicePaused) {
      setTurnPhase("listening");
      setTurnTriggerStatus(`我说完了，你可以继续；${policy.label}下停顿 ${formatSeconds(policy.silenceMs)} 后我会接话`);
      startSpeechRecognition();
      return;
    }

    setTurnPhase("idle");
    setTurnTriggerStatus("这一轮已完成");
  }, [appendConversationTurn, isAssistantTurnCurrent, isMicOn, isVoicePaused, startSpeechRecognition]);

  const failAssistantTurn = useCallback((message: string, policy: SceneTurnPolicy, turnId: number) => {
    if (!isAssistantTurnCurrent(turnId)) {
      return;
    }
    if (finishedAssistantTurnIdsRef.current.has(turnId)) {
      return;
    }
    finishedAssistantTurnIdsRef.current.add(turnId);

    currentAssistantReplyRef.current = "";
    setAssistantReplyText("");
    setAssistantSpeechStatus("");
    setTranscriptStatus("继续说话即可");
    showConversationTip(message);

    if (isMicOn && !isVoicePaused) {
      setTurnPhase("listening");
      setTurnTriggerStatus(`刚才没有拿到模型回复。你可以继续追问，${policy.label}下停顿 ${formatSeconds(policy.silenceMs)} 后我会再试`);
      startSpeechRecognition();
      return;
    }

    setTurnPhase("idle");
    setTurnTriggerStatus("刚才没有拿到模型回复");
  }, [isAssistantTurnCurrent, isMicOn, isVoicePaused, showConversationTip, startSpeechRecognition]);

  const playBrowserSpeechFallback = useCallback((
    replyText: string,
    policy: SceneTurnPolicy,
    turnId: number,
    reason: string,
  ) => {
    if (!isAssistantTurnCurrent(turnId)) {
      return;
    }

    const speechSynthesis = window.speechSynthesis;
    const SpeechSynthesisUtteranceCtor = globalThis.SpeechSynthesisUtterance;
    if (!speechSynthesis || !SpeechSynthesisUtteranceCtor) {
      showConversationTip(`${reason}，已显示文字回复`);
      finishAssistantTurn(replyText, policy, turnId, `${reason}，文字稿已显示`);
      return;
    }

    try {
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtteranceCtor(replyText);
      utterance.lang = "zh-CN";
      utterance.rate = Math.min(1.2, Math.max(0.8, ttsSpeedRatio));
      utterance.pitch = Math.min(1.4, Math.max(0.6, ttsPitchRatio));
      utterance.volume = 1;

      let settled = false;
      const settle = (status: string) => {
        if (settled || !isAssistantTurnCurrent(turnId)) {
          return;
        }
        settled = true;
        finishAssistantTurn(replyText, policy, turnId, status);
      };

      utterance.onend = () => settle("浏览器语音已播报，文字稿已归入字幕");
      utterance.onerror = () => {
        showConversationTip(`${reason}，浏览器语音兜底也失败，已显示文字回复`);
        settle("语音播放失败，文字稿已显示");
      };

      setAssistantSpeechStatus(`${reason}，正在改用浏览器语音播报`);
      speechSynthesis.speak(utterance);
      speechFallbackTimerRef.current = window.setTimeout(() => {
        settle("浏览器语音播报超时，文字稿已归入字幕");
      }, Math.max(4000, Math.min(20000, replyText.length * 220)));
    } catch {
      showConversationTip(`${reason}，已显示文字回复`);
      finishAssistantTurn(replyText, policy, turnId, `${reason}，文字稿已显示`);
    }
  }, [finishAssistantTurn, isAssistantTurnCurrent, showConversationTip, ttsPitchRatio, ttsSpeedRatio]);

  const playAssistantReply = useCallback((replyText: string, policy: SceneTurnPolicy, turnId: number) => {
    if (!isAssistantTurnCurrent(turnId)) {
      return;
    }

    stopAssistantOutput();
    currentAssistantReplyRef.current = replyText;
    currentAssistantPolicyRef.current = policy;
    setTurnPhase("speaking");

    if (!isTtsPlaybackOn) {
      setAssistantReplyText(replyText);
      setAssistantSpeechStatus("播报已关闭，文字已显示");
      finishAssistantTurn(replyText, policy, turnId);
      return;
    }

    setAssistantReplyText("");
    setAssistantSpeechStatus("回答已准备好，正在生成语音");

    void synthesizeRemoteTts({
      text: replyText,
      voiceType: activeVoicePreset.voiceType,
      speedRatio: ttsSpeedRatio,
      pitchRatio: ttsPitchRatio,
    })
      .then(({ audioUrl, provider }) => {
        if (!isAssistantTurnCurrent(turnId)) {
          return;
        }

        const audio = new Audio(audioUrl);
        let audioFallbackStarted = false;
        const fallbackToBrowserSpeech = (reason: string) => {
          if (audioFallbackStarted || !isAssistantTurnCurrent(turnId)) {
            return;
          }
          audioFallbackStarted = true;
          audio.onended = null;
          audio.onerror = null;
          remoteAudioRef.current = null;
          playBrowserSpeechFallback(replyText, policy, turnId, reason);
        };
        remoteAudioRef.current = audio;
        setAssistantSpeechStatus(`${provider}正在播放`);
        audio.onended = () => finishAssistantTurn(replyText, policy, turnId);
        audio.onerror = () => fallbackToBrowserSpeech("豆包音频播放失败");
        return audio.play().catch(() => {
          fallbackToBrowserSpeech("浏览器拦截豆包音频自动播放");
        });
      })
      .catch((error) => {
        if (isAssistantTurnCurrent(turnId)) {
          const message = error instanceof Error && error.name === "AbortError"
            ? "豆包语音生成超时"
            : "豆包语音生成失败";
          playBrowserSpeechFallback(replyText, policy, turnId, message);
        }
      });
  }, [activeVoicePreset.voiceType, finishAssistantTurn, isAssistantTurnCurrent, isTtsPlaybackOn, playBrowserSpeechFallback, stopAssistantOutput, ttsPitchRatio, ttsSpeedRatio]);

  const submitUserTurn = useCallback((rawTranscript: string, reason: TurnSubmitReason) => {
    const transcript = normalizeTranscript(applyTranscriptCorrections(rawTranscript, hotwords));
    const policy = sceneTurnPolicies[readiness.scene.id];
    const requiredChars = reason === "silence" ? policy.minChars : Math.min(policy.minChars, 8);

    if (transcript.length < requiredChars || lastSubmittedTranscriptRef.current === transcript) {
      return;
    }

    clearTurnSilenceTimer();
    clearAssistantTimers();
    stopSpeechRecognition();
    assistantTurnRef.current += 1;
    const turnId = assistantTurnRef.current;
    currentAssistantReplyRef.current = "";
    currentAssistantPolicyRef.current = policy;
    lastSubmittedTranscriptRef.current = transcript;
    appendConversationTurn({ speaker: "user", transcript, audioStatus: "captured" });
    const sessionMemoryMd = buildSessionMemoryMarkdown({
      sceneId: readiness.scene.id,
      sceneName: readiness.scene.name,
      role: activeRole,
      materials: sceneMaterials,
      turns: conversationTurnsRef.current,
      currentTranscript: transcript,
    });
    setSubmittedTranscript(transcript);
    setFinalTranscript("");
    setInterimTranscript("");
    setAssistantReplyText("");
    setAssistantSpeechStatus("");
    setSearchTrace({
      ...emptySearchTrace,
      enabled: isWebSearchEnabled,
      provider: webSearchProvider,
      status: isWebSearchEnabled ? "searching" : "disabled",
      reason: isWebSearchEnabled ? "正在根据本轮语音提炼搜索词。" : supportsWebSearch ? "联网搜索未开启。" : "当前场景不使用联网搜索。",
      queries: [],
      results: [],
    });
    setTurnPhase("thinking");
    setTranscriptStatus("已收到这一轮");
    setTurnTriggerStatus(
      reason === "manual"
        ? "我来回答"
        : reason === "finish-cue"
          ? "听到你说完了，我来回答"
          : "你停了一会儿，我来接话",
    );

    const thinkingTimer = window.setTimeout(() => {
      if (!isAssistantTurnCurrent(turnId)) {
        return;
      }

      setTurnTriggerStatus(isTtsPlaybackOn ? "我准备好了，正在播放语音" : "我准备好了，文字先给你");
      const requestReply = (webSearchEnabled: boolean) => generateAssistantReply({
        sceneId: readiness.scene.id,
        transcript,
        role: activeRole,
        materials: sceneMaterials,
        history: conversationTurnsRef.current,
        sessionMemoryMd,
        webSearch: {
          enabled: webSearchEnabled,
          provider: webSearchProvider,
          endpoint: webSearchEndpoint,
          maxResults: webSearchMaxResults,
        },
      });
      const playReplyResult = ({ replyText, searchTrace: nextSearchTrace }: Awaited<ReturnType<typeof generateAssistantReply>>, shouldApplySearchTrace = true) => {
        if (isAssistantTurnCurrent(turnId)) {
          if (shouldApplySearchTrace && nextSearchTrace) {
            setSearchTrace(nextSearchTrace);
          }
          const normalizedReply = normalizeTranscript(replyText);
          const lastAssistantTurn = [...conversationTurnsRef.current].reverse().find((turn) => turn.speaker === "assistant");
          if (lastAssistantTurn && isNearDuplicateReply(lastAssistantTurn.transcript, normalizedReply)) {
            throw new Error("duplicate dialogue reply");
          }
          playAssistantReply(normalizedReply, policy, turnId);
        }
      };

      void requestReply(isWebSearchEnabled).then((result) => playReplyResult(result)).catch((error) => {
        const message = error instanceof Error && error.message ? error.message : "未知错误";
        if (isWebSearchEnabled && isAssistantTurnCurrent(turnId)) {
          setSearchTrace((current) => ({
            ...current,
            status: "failed",
            reason: `检索或首轮模型请求失败，正在改用材料上下文重试：${message}`,
          }));
          void requestReply(false).then((result) => {
            if (!isAssistantTurnCurrent(turnId)) {
              return;
            }
            setSearchTrace((current) => ({
              ...current,
              enabled: true,
              provider: webSearchProvider,
              status: "failed",
              reason: "检索失败，已改用材料上下文完成回答。",
              results: [],
            }));
            playReplyResult(result, false);
          }).catch((retryError) => {
            const retryMessage = retryError instanceof Error && retryError.message ? retryError.message : message;
            failAssistantTurn(`模型回复失败，没有生成本轮角色回答：${retryMessage}`, policy, turnId);
          });
          return;
        }
        failAssistantTurn(`模型回复失败，没有生成本轮角色回答：${message}`, policy, turnId);
      });
    }, AI_THINKING_MS);

    assistantTimersRef.current = [thinkingTimer];
  }, [activeRole, appendConversationTurn, clearAssistantTimers, clearTurnSilenceTimer, failAssistantTurn, hotwords, isAssistantTurnCurrent, isTtsPlaybackOn, isWebSearchEnabled, playAssistantReply, readiness.scene.id, readiness.scene.name, sceneMaterials, stopSpeechRecognition, supportsWebSearch, webSearchEndpoint, webSearchMaxResults, webSearchProvider]);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      clearTurnSilenceTimer();
      clearAssistantTimers();
      recognitionShouldRunRef.current = false;
      recognitionSessionRef.current += 1;
      const recognition = recognitionRef.current;
      if (recognition) {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        try {
          if (recognition.abort) {
            recognition.abort();
          } else {
            recognition.stop();
          }
        } catch {
          // The recognition instance may already be closed during route changes.
        }
      }
      micStreamRef.current?.getTracks().forEach((track) => track.stop());
      recognitionRef.current = null;
      micStreamRef.current = null;
    };
  }, [clearAssistantTimers, clearTurnSilenceTimer]);

  useEffect(() => {
    clearTurnSilenceTimer();

    if (!isMicOn || isVoicePaused || turnPhase !== "listening") {
      return;
    }

    const finalText = normalizeTranscript(applyTranscriptCorrections(finalTranscript, hotwords));
    const interimText = normalizeTranscript(interimTranscript);
    const finishCue = findFinishCue(finalText, turnPolicy);

    if (finishCue && finalText.length >= Math.min(turnPolicy.minChars, 8) && (finishCue.kind === "explicit" || !interimText)) {
      setTurnTriggerStatus(`听到“${finishCue.cue}”，我再等 ${formatSeconds(turnPolicy.finishCueMs)}，确认你不补充就回答`);
      turnSilenceTimerRef.current = window.setTimeout(() => {
        submitUserTurn(finalText, "finish-cue");
      }, turnPolicy.finishCueMs);
      return clearTurnSilenceTimer;
    }

    if (interimText) {
      const pendingText = [finalText, interimText].filter(Boolean).join(finalText && interimText ? " " : "");

      if (pendingText.length < turnPolicy.minChars) {
        setTurnTriggerStatus("正在听你说话；这一段还偏短，继续说几句我再接");
        return;
      }

      setTurnTriggerStatus(`正在听你说话；如果停顿 ${formatSeconds(turnPolicy.silenceMs)}，我会接话`);
      turnSilenceTimerRef.current = window.setTimeout(() => {
        submitUserTurn(pendingText, "silence");
      }, turnPolicy.silenceMs);
      return clearTurnSilenceTimer;
    }

    if (!finalText) {
      setTurnTriggerStatus(`开始说就行；${turnPolicy.label}下我会等你停顿 ${formatSeconds(turnPolicy.silenceMs)} 后再接话`);
      return;
    }

    if (finalText.length < turnPolicy.minChars) {
      setTurnTriggerStatus(`我还在听。这一段还偏短，继续说几句我再接`);
      return;
    }

    setTurnTriggerStatus(`你停下来了。我等 ${formatSeconds(turnPolicy.silenceMs)}；你继续说就不会打断`);
    turnSilenceTimerRef.current = window.setTimeout(() => {
      submitUserTurn(finalText, "silence");
    }, turnPolicy.silenceMs);

    return clearTurnSilenceTimer;
  }, [clearTurnSilenceTimer, finalTranscript, hotwords, interimTranscript, isMicOn, isVoicePaused, submitUserTurn, turnPhase, turnPolicy]);

  const stopMicrophone = () => {
    clearTurnSilenceTimer();
    clearAssistantTimers();
    stopSpeechRecognition();
    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    micStreamRef.current = null;
    setIsMicOn(false);
    setTurnPhase("idle");
    setAssistantSpeechStatus("");
    setMicStatus("麦克风已关闭");
    setTranscriptStatus(finalTranscript ? "语音文字稿已保留" : "等待麦克风开启");
    setTurnTriggerStatus("麦克风已关闭");
  };

  const toggleMicrophone = async () => {
    if (isMicOn) {
      stopMicrophone();
      return;
    }

    setMicError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicStatus("麦克风不可用");
      setMicError("当前浏览器不支持麦克风采集，请更换支持录音权限的浏览器。");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      setIsMicOn(true);
      setIsVoicePaused(false);
      setTurnPhase("listening");
      setMicStatus("麦克风已打开，正在采集语音");
      setTranscriptStatus("正在启动实时转写");
      setTurnTriggerStatus(`开始说就行；${turnPolicy.label}下我会等你停顿 ${formatSeconds(turnPolicy.silenceMs)} 后再接话`);
      startSpeechRecognition();
    } catch {
      setIsMicOn(false);
      setTurnPhase("idle");
      setMicStatus("麦克风开启失败");
      setMicError("无法启用麦克风，请检查浏览器麦克风权限。");
      setTranscriptStatus("等待麦克风开启");
      setTurnTriggerStatus("麦克风开启失败");
    }
  };

  const correctedFinalTranscript = normalizeTranscript(applyTranscriptCorrections(finalTranscript, hotwords));
  const userTranscriptText = [correctedFinalTranscript, interimTranscript].filter(Boolean).join(correctedFinalTranscript && interimTranscript ? " " : "");
  const isAssistantBusy = turnPhase === "thinking" || turnPhase === "speaking";
  const showLiveTranscript = captionsVisible && !isAssistantBusy && (isMicOn || Boolean(userTranscriptText));
  const statusTitleText = isVoicePaused
    ? "已暂停"
    : turnPhase === "thinking"
      ? "正在思考"
      : turnPhase === "speaking"
        ? "正在回答"
        : isMicOn
          ? "正在听你说"
          : "准备开始";
  const liveStatusText = isVoicePaused
    ? "点击中央按钮恢复"
    : turnPhase === "thinking"
      ? "我已收住麦克风，正在组织回答"
      : turnPhase === "speaking"
        ? "我在播报，点击中央按钮可打断"
        : isMicOn
          ? `${flow.liveStatus}，停顿后我会接话`
          : "点麦克风开始持续对话";
  const statusOrbLabel = turnPhase === "thinking" || turnPhase === "speaking"
    ? "打断 AI 回复"
    : userTranscriptText
      ? "结束本轮并让 AI 回复"
      : isVoicePaused
      ? "恢复语音交流"
      : isMicOn
      ? "暂停语音交流"
      : "开始语音会话";
  const StatusIcon = turnPhase === "speaking"
    ? Volume2
    : turnPhase === "thinking"
      ? AudioLines
      : isMicOn && !isVoicePaused
        ? Mic
        : PhoneOff;
  const openingLabel = buildOpeningLabel(readiness.scene.id, flow, activeRole.name);
  const openingText = buildOpeningText(readiness.scene.id, flow);
  const replyLabel = buildReplyLabel(readiness.scene.id, activeRole.name);

  const toggleVoicePause = () => {
    clearTurnSilenceTimer();

    if (isVoicePaused) {
      setIsVoicePaused(false);
      if (isMicOn) {
        setTurnPhase("listening");
        setTurnTriggerStatus(`继续聆听；${turnPolicy.label}下停顿 ${formatSeconds(turnPolicy.silenceMs)} 后 AI 会接话`);
        startSpeechRecognition();
      }
      return;
    }

    setIsVoicePaused(true);
    setTurnPhase("idle");
    setTurnTriggerStatus("语音交流已暂停");
    stopSpeechRecognition();
  };

  const toggleTtsPlayback = () => {
    if (isTtsPlaybackOn) {
      setIsTtsPlaybackOn(false);

      if (turnPhase === "speaking") {
        const replyText = currentAssistantReplyRef.current;
        const policy = currentAssistantPolicyRef.current ?? turnPolicy;
        clearAssistantTimers();

        if (replyText) {
          setAssistantReplyText(replyText);
          setAssistantSpeechStatus("语音播报已关闭，已显示文字稿");
          appendConversationTurn({ speaker: "assistant", transcript: replyText, audioStatus: "tts-played" });

          if (isMicOn && !isVoicePaused) {
            setTurnPhase("listening");
            setTurnTriggerStatus(`语音播报已关闭，继续聆听；${policy.label}下停顿 ${formatSeconds(policy.silenceMs)} 后我会接话`);
            startSpeechRecognition();
            return;
          }
        }

        setTurnPhase("idle");
        return;
      }

      setAssistantSpeechStatus("语音播报已关闭");
      return;
    }

    setIsTtsPlaybackOn(true);
    setAssistantSpeechStatus("语音播报已开启");
  };

  const toggleWebSearch = () => {
    if (!supportsWebSearch) {
      showConversationTip("当前场景默认不使用联网搜索");
      return;
    }

    const nextEnabled = !localSearchEnabled;
    setLocalSearchEnabled(nextEnabled);
    state.updateModelRuntimeConfig("conversation", { params: { webSearchEnabled: nextEnabled } });
    setSearchTrace({
      ...emptySearchTrace,
      enabled: nextEnabled,
      provider: webSearchProvider,
      status: nextEnabled ? "not_triggered" : "disabled",
      reason: nextEnabled ? "已开启。下一轮会根据你的问题检索公开资料。" : "已关闭。本轮之后只使用角色、材料和对话记忆。",
    });
  };

  const handleSupplementMaterial = () => {
    setMaterialsOpen(true);
    setIsSupplementDialogOpen(true);
  };

  const handleSupplementTextDraftChange = (label: string, value: string) => {
    setSupplementTextDrafts((drafts) => ({ ...drafts, [label]: value }));
  };

  const handleSupplementTextMaterial = (label: string) => {
    const value = supplementTextDrafts[label]?.trim();
    if (!value) {
      return;
    }

    state.upsertMaterial({
      sceneId: readiness.scene.id,
      label,
      fileName: `${label}.txt`,
      inputType: "text",
      summary: buildTextSummary(label, value),
      content: value,
    });
    setActiveMaterialId(`${readiness.scene.id}-${label}`);
    setMaterialPageIndex(0);
    setSupplementTextDrafts((drafts) => ({ ...drafts, [label]: "" }));
    showConversationTip(`${label}已补充，从下一轮起进入上下文`);
  };

  const handleSupplementFileMaterial = async (label: string, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    event.target.value = "";
    state.upsertMaterial({
      sceneId: readiness.scene.id,
      label,
      fileName: file.name,
      inputType: "file",
      status: "processing",
      summary: buildProcessingSummary(file),
      content: "",
    });
    showConversationTip(`正在读取${label}`);

    const analysis = await analyzeMaterialFile(file, label);
    state.upsertMaterial({
      sceneId: readiness.scene.id,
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
    setActiveMaterialId(`${readiness.scene.id}-${label}`);
    setMaterialPageIndex(0);
    showConversationTip(analysis.status === "ready" ? `${label}已补充，从下一轮起进入上下文` : `${label}解析失败，请换一个文件或回到工作台处理`);
  };

  const handleEndConversation = () => {
    saveConversationToHistory();
    clearTurnSilenceTimer();
    clearAssistantTimers();
    stopSpeechRecognition();
    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    micStreamRef.current = null;
    setIsMicOn(false);
    setIsVoicePaused(false);
    setTurnPhase("idle");
  };

  const handleStatusOrbClick = () => {
    if (turnPhase === "thinking" || turnPhase === "speaking") {
      clearAssistantTimers();
      setTurnPhase(isMicOn && !isVoicePaused ? "listening" : "idle");
      setAssistantSpeechStatus("已打断 AI 语音回复");
      setTurnTriggerStatus("已打断 AI 回复，继续聆听");
      if (isMicOn && !isVoicePaused) {
        startSpeechRecognition();
      }
      return;
    }

    if (!isMicOn) {
      void toggleMicrophone();
      return;
    }

    if (userTranscriptText) {
      submitUserTurn(userTranscriptText, "manual");
      return;
    }

    toggleVoicePause();
  };

  return (
    <main className="h-[100dvh] overflow-hidden bg-[#f6edf5] text-[#29252a]">
      {toastMessage ? (
        <div className="pointer-events-none fixed left-1/2 top-5 z-50 w-[calc(100%-32px)] max-w-md -translate-x-1/2">
          <div
            role="status"
            aria-live="polite"
            className="rounded-full border border-[#dfc3b4]/70 bg-[#fffaf5]/95 px-4 py-3 text-center text-sm font-medium text-[#5f4a42] shadow-[0_16px_50px_rgba(74,52,68,0.18)] backdrop-blur"
          >
            {toastMessage}
          </div>
        </div>
      ) : null}
      {isSupplementDialogOpen ? (
        <SupplementMaterialDialog
          scene={readiness.scene}
          materials={sceneAllMaterials}
          textDrafts={supplementTextDrafts}
          onTextDraftChange={handleSupplementTextDraftChange}
          onTextSave={handleSupplementTextMaterial}
          onFileChange={handleSupplementFileMaterial}
          onClose={() => setIsSupplementDialogOpen(false)}
        />
      ) : null}
      <div
        className={cn(
          "mx-auto grid h-full min-h-0 max-w-7xl gap-4 p-3 sm:p-4 lg:grid-rows-none",
          materialsOpen
            ? "grid-rows-[minmax(230px,0.42fr)_minmax(0,1fr)] lg:grid-cols-[420px_minmax(0,1fr)]"
            : "grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)]",
        )}
      >
        {materialsOpen ? (
          <MaterialPreview
            sceneId={readiness.scene.id}
            materials={sceneMaterials}
            activeMaterialId={activeMaterialId}
            pageIndex={materialPageIndex}
            onMaterialChange={setActiveMaterialId}
            onPageChange={setMaterialPageIndex}
            onSupplementMaterial={handleSupplementMaterial}
          />
        ) : null}

        <section className="flex min-h-0 flex-col overflow-hidden rounded-[32px] bg-[linear-gradient(160deg,#f8d8e8_0%,#f8edf5_42%,#ece8ff_100%)] px-4 pb-4 pt-4 shadow-[0_20px_80px_rgba(70,49,80,0.16)] sm:px-5">
          <header className="flex shrink-0 items-center justify-between gap-3">
            <Link
              to="/workspace"
              aria-label="返回工作台"
              onClick={handleEndConversation}
              className="flex size-11 items-center justify-center rounded-full bg-white/80 text-[#2d2930] shadow-sm backdrop-blur sm:size-12"
            >
              <ChevronLeft className="size-6" />
            </Link>

            <div className="flex min-w-0 items-center gap-2 rounded-full bg-white/55 px-4 py-3 shadow-sm backdrop-blur">
              <BriefcaseBusiness className="size-5 shrink-0 text-[#7c5368]" />
              <h1 className="truncate text-base font-semibold sm:text-lg">{flow.title}</h1>
              <span className="hidden h-5 w-px bg-[#bbaab5] sm:block" />
              <span className="hidden max-w-[180px] truncate text-xs text-[#766b74] sm:block">{flow.conversationMode}</span>
              <Link to="/workspace" aria-label="关闭对话" onClick={handleEndConversation} className="text-[#2d2930]">
                <X className="size-6" />
              </Link>
            </div>

            <button
              type="button"
              aria-label={captionsVisible ? "隐藏字幕" : "显示字幕"}
              aria-pressed={captionsVisible}
              onClick={() => setCaptionsVisible((value) => !value)}
              className={cn(
                "flex items-center gap-1 rounded-full px-3 py-3 text-sm font-semibold shadow-sm backdrop-blur sm:px-4 sm:text-base",
                captionsVisible ? "bg-white/85 text-[#2d2930]" : "bg-white/35 text-[#8a8089]",
              )}
            >
              <Captions className="size-5" />
              {captionsVisible ? "字幕开" : "字幕关"}
            </button>
          </header>

          <section className="min-h-0 flex-1 overflow-auto px-1 py-5 sm:px-4 sm:py-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-sm text-[#8b828e]">{readiness.scene.name} · {activeRole.name}</p>
              <h2 className="mt-3 text-2xl font-semibold tracking-normal text-[#29252a] sm:text-4xl">{flow.conversationMode}</h2>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {flow.stageSteps.map((step, index) => (
                  <span key={step} className={cn("rounded-full px-3 py-1 text-xs font-medium", index === 1 ? "bg-[#2f2a24] text-[#fffaf3]" : "bg-white/50 text-[#736974]")}>
                    {step}
                  </span>
                ))}
              </div>
            </div>

            <div className="mx-auto mt-7 max-w-3xl space-y-4">
              <article className={cn("rounded-[28px] border p-4 sm:p-5", flow.firstSpeaker === "model" ? "border-[#dfc3b4] bg-[#f6e6dc]/75" : "border-white/65 bg-white/45")}>
                <div className="flex items-center gap-2 text-sm font-medium text-[#6f6670]">
                  <span className="flex size-8 items-center justify-center rounded-full bg-[#2f2a24] text-[#fffaf3]">
                    {flow.firstSpeaker === "model" ? <Bot className="size-4" /> : <UserRound className="size-4" />}
                  </span>
                  {openingLabel}
                </div>
                <p className="mt-4 text-xl leading-[1.55] tracking-normal text-[#29252a] sm:text-[26px]">{openingText}</p>
              </article>

              <article className="rounded-[28px] border border-white/60 bg-white/30 p-4 text-sm leading-6 text-[#817783] backdrop-blur sm:p-5">
                  <div className="flex items-center gap-2 text-[#6f6670]">
                    <Volume2 className="size-4" />
                    {replyLabel}
                  </div>
                  <p className="mt-2">{flow.replyText}</p>
              </article>

              {captionsVisible && conversationTurns.length > 0 ? (
                <section aria-label="通话字幕" className="space-y-3">
                  <div className="flex items-center gap-2 px-1 text-sm font-medium text-[#5b525b]">
                    <Captions className="size-4" />
                    通话字幕
                  </div>
                  {conversationTurns.map((turn) => {
                    const isAssistant = turn.speaker === "assistant";

                    return (
                      <article
                        key={turn.id}
                        className={cn(
                          "rounded-[28px] border p-4 text-sm leading-6 backdrop-blur sm:p-5",
                          isAssistant ? "border-[#dfc3b4] bg-[#f6e6dc]/75 text-[#6d626c]" : "border-white/65 bg-white/55 text-[#6d626c]",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 font-medium text-[#4f4650]">
                            {isAssistant ? <Volume2 className="size-4" /> : <UserRound className="size-4" />}
                            {isAssistant ? `${activeRole.name}回应` : "你说"}
                          </div>
                          <span className="text-xs text-[#8b808a]">{turn.timestamp}</span>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap text-lg leading-8 tracking-normal text-[#29252a]">{turn.transcript}</p>
                      </article>
                    );
                  })}
                </section>
              ) : null}

              {showLiveTranscript ? (
                <article aria-live="polite" className="rounded-[28px] border border-white/65 bg-white/55 p-4 text-sm leading-6 text-[#6d626c] backdrop-blur sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 font-medium text-[#4f4650]">
                      <Mic className="size-4" />
                      正在听
                    </div>
                    <span className="rounded-full bg-white/70 px-2.5 py-1 text-[11px] font-medium text-[#857883]">{transcriptStatus}</span>
                  </div>
                  <p className={cn("mt-3 min-h-12 whitespace-pre-wrap text-lg leading-8 tracking-normal text-[#29252a]", !userTranscriptText && "text-[#928691]")}>
                    {userTranscriptText || "你开始说话后，字幕会出现在这里。"}
                  </p>
                  <div className="mt-3 rounded-2xl border border-white/55 bg-white/45 px-3 py-2 text-xs leading-5 text-[#817783]">
                    <span className="font-medium text-[#514852]">我什么时候接话：</span>
                    麦克风会持续开着。你自然停顿 {formatSeconds(turnPolicy.silenceMs)}，或说“{turnPolicy.finishCues[0]}”，我会再等 {formatSeconds(turnPolicy.finishCueMs)}，确认你不补充再回答。
                    <span className="mt-1 block text-[#5f5560]">{turnTriggerStatus}</span>
                  </div>
                </article>
              ) : null}

              {isWebSearchEnabled && !["disabled", "not_triggered"].includes(searchTrace.status) ? (
                <SearchProcess supportsWebSearch={supportsWebSearch} isEnabled={isWebSearchEnabled} trace={searchTrace} />
              ) : null}

              {turnPhase === "thinking" ? (
                <article className="rounded-[28px] border border-white/65 bg-white/45 p-4 text-sm leading-6 text-[#6d626c] backdrop-blur sm:p-5">
                  <div className="flex items-center gap-2 font-medium text-[#4f4650]">
                    <AudioLines className="size-4" />
                    我在想
                  </div>
                  <p className="mt-3 text-base leading-7 text-[#817783]">先收住麦克风，避免把我的回答又听成你的声音。</p>
                </article>
              ) : null}

              {turnPhase === "speaking" && !assistantReplyText ? (
                <article className="rounded-[28px] border border-[#dfc3b4] bg-[#f6e6dc]/75 p-4 text-sm leading-6 text-[#6d626c] sm:p-5">
                  <div className="flex items-center gap-2 font-medium text-[#4f4650]">
                    <Volume2 className="size-4" />
                    正在回答
                  </div>
                  <p className="mt-3 text-base leading-7 text-[#817783]">{assistantSpeechStatus || "正在播放语音，结束后字幕会排到下面。"}</p>
                </article>
              ) : null}

              {!captionsVisible && (conversationTurns.length > 0 || userTranscriptText) ? (
                <article className="rounded-[24px] border border-white/60 bg-white/25 p-4 text-sm leading-6 text-[#817783] backdrop-blur">
                  字幕已隐藏，通话继续。再次点击右上角字幕可查看完整时间线。
                </article>
              ) : null}

              <article className="rounded-[24px] border border-[#ded2dc] bg-white/40 p-4">
                <div className="flex items-center gap-2 text-sm font-medium text-[#6f6670]">
                  <Lightbulb className="size-4" />
                  最终产物：{flow.reportName}
                </div>
                <p className="mt-2 text-sm leading-6 text-[#817783]">{flow.transcriptHint}</p>
              </article>
            </div>
          </section>

          <footer className="shrink-0 pb-1">
            <div className="flex flex-col items-center">
              <button
                type="button"
                aria-label={statusOrbLabel}
                aria-pressed={!isVoicePaused}
                onClick={handleStatusOrbClick}
                className={cn(
                  "conversation-status-orb mb-4",
                  isVoicePaused && "conversation-status-orb--paused",
                  !isMicOn && "conversation-status-orb--paused",
                  isMicOn && turnPhase === "listening" && "conversation-status-orb--listening",
                  turnPhase === "thinking" && "conversation-status-orb--thinking",
                  turnPhase === "speaking" && "conversation-status-orb--speaking",
                )}
              >
                <span className="conversation-status-halo" />
                <StatusIcon className="relative z-10 size-6" />
                {isMicOn && !isVoicePaused ? (
                  <span className="conversation-equalizer" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                ) : null}
              </button>
              <p className="text-lg font-semibold text-[#4f4650] sm:text-xl">{statusTitleText}</p>
              <p className="mt-1 text-base text-[#807783] sm:text-lg">{liveStatusText}</p>
              <p className={cn("mt-1 text-sm", micError ? "text-[#bf3b30]" : "text-[#9b9099]")}>{micError || micStatus}</p>
            </div>

            <div className="mx-auto mt-5 grid max-w-xl grid-cols-6 gap-3 sm:gap-4">
              <button
                type="button"
                aria-label={isMicOn ? "关闭麦克风" : "开启麦克风"}
                aria-pressed={isMicOn}
                onClick={toggleMicrophone}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center gap-1 rounded-full text-[11px] font-semibold shadow-sm backdrop-blur transition sm:text-xs",
                  isMicOn ? "bg-[#2f2a24] text-white" : "bg-white/35 text-black",
                )}
              >
                <Mic className="size-7 sm:size-8" />
                <span>{isMicOn ? "收音中" : "麦克风"}</span>
              </button>
              <button
                type="button"
                aria-label="补充材料"
                onClick={handleSupplementMaterial}
                className="flex aspect-square flex-col items-center justify-center gap-1 rounded-full bg-white/35 text-black text-[11px] font-semibold shadow-sm backdrop-blur transition hover:bg-white/55 sm:text-xs"
              >
                <Paperclip className="size-6 sm:size-7" />
                <span>补材料</span>
              </button>
              <button
                type="button"
                aria-label={isWebSearchEnabled ? "关闭联网搜索" : "开启联网搜索"}
                aria-pressed={isWebSearchEnabled}
                onClick={toggleWebSearch}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center gap-1 rounded-full text-[11px] font-semibold shadow-sm backdrop-blur transition sm:text-xs",
                  isWebSearchEnabled ? "bg-[#2f2a24] text-white" : "bg-white/35 text-black",
                  !supportsWebSearch && "opacity-45",
                )}
              >
                <Search className="size-6 sm:size-7" />
                <span>{isWebSearchEnabled ? "搜索开" : "搜索"}</span>
              </button>
              <button
                type="button"
                aria-label={materialsOpen ? "隐藏材料" : "查看材料"}
                aria-pressed={materialsOpen}
                onClick={() => setMaterialsOpen((value) => !value)}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center gap-1 rounded-full text-[11px] font-semibold shadow-sm backdrop-blur transition sm:text-xs",
                  materialsOpen ? "bg-white/45 text-[#2f2a24]" : "bg-white/25 text-[#8a838b]",
                )}
              >
                <PanelRight className="size-6 sm:size-7" />
                <span>{materialsOpen ? "材料开" : "材料关"}</span>
              </button>
              <button
                type="button"
                aria-label={isTtsPlaybackOn ? "关闭语音播报" : "开启语音播报"}
                aria-pressed={isTtsPlaybackOn}
                onClick={toggleTtsPlayback}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center gap-1 rounded-full text-[11px] font-semibold shadow-sm backdrop-blur transition sm:text-xs",
                  isTtsPlaybackOn ? "bg-white/45 text-[#2f2a24]" : "bg-white/25 text-[#8a838b]",
                )}
              >
                <Volume2 className="size-6 sm:size-7" />
                <span>{isTtsPlaybackOn ? "播报开" : "播报关"}</span>
              </button>
              <Link
                to="/workspace"
                aria-label="结束对话"
                onClick={handleEndConversation}
                className="flex aspect-square flex-col items-center justify-center gap-1 rounded-full bg-white/30 text-[#ff3b30] text-[11px] font-semibold shadow-sm backdrop-blur transition sm:text-xs"
              >
                <X className="size-8 sm:size-9" />
                <span>结束</span>
              </Link>
            </div>

            <div className="mt-4 flex items-center justify-center gap-2 text-sm text-[#c2b7c0]">
              <span>内容由 AI 生成</span>
              <PhoneOff className="size-4" />
            </div>
          </footer>
        </section>
      </div>
    </main>
  );
}

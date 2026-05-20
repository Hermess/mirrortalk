import { create } from "zustand";
import { nuwaRoleTemplates } from "@/data/nuwa-roles";

export type SceneKey = "interview" | "interviewing" | "briefing" | "brainstorm";
export type MaterialStatus = "missing" | "processing" | "ready" | "failed";
export type MaterialInputType = "file" | "text";
export type MaterialCompletenessStatus = "blocked" | "partial" | "sufficient";

export type MaterialRule = {
  inputType: MaterialInputType;
  helper: string;
  accepts?: string[];
  placeholder?: string;
};

export type SceneOption = {
  id: SceneKey;
  name: string;
  subtitle: string;
  required: string[];
  optional: string[];
  materialRules: Record<string, MaterialRule>;
};

export type RoleProfile = {
  id: string;
  name: string;
  sourceSkill?: string;
  mdContent: string;
  style: string;
  skills: string[];
  isFavorite: boolean;
  isDefault: boolean;
  version: number;
  updatedAt: string;
};

export type SceneMaterial = {
  id: string;
  sceneId: SceneKey;
  label: string;
  inputType: MaterialInputType;
  fileName: string;
  fileType?: string;
  previewUrl?: string;
  previewMimeType?: string;
  previewMode?: "native-pdf" | "converted-pdf" | "text" | "unsupported";
  previewMessage?: string;
  summary: string;
  content?: string;
  status: MaterialStatus;
  updatedAt: string;
};

export type ModelConfig = {
  sttModel: string;
  ttsModel: string;
  conversationModel: string;
  summaryModel: string;
  voicePresetId: string;
  voiceSpeed: number;
  voicePitch: number;
};

export type ModelRuntimeKey = "stt" | "tts" | "conversation" | "summary";
export type ModelConnectionMode = "builtin" | "custom-gateway";

export type ModelRuntimeConfig = {
  connectionMode: ModelConnectionMode;
  provider: string;
  model: string;
  endpoint: string;
  apiKey: string;
  gatewayPath: string;
  healthCheckUrl: string;
  requestHeaders: string;
  timeoutMs: number;
  lastCheckStatus?: "未检查" | "连接正常" | "检查失败";
  params: Record<string, string | number | boolean>;
};

export type HotwordCategory = "人名" | "公司" | "产品" | "地名" | "专业术语" | "模型";

export type Hotword = {
  id: string;
  term: string;
  category: HotwordCategory;
  replacement?: string;
};

export type VoicePreset = {
  id: string;
  name: string;
  provider: string;
  voiceType: string;
  language: string;
  scene: string;
  licenseNote: string;
  commercialSafe: boolean;
};

export type ConversationTurn = {
  id: string;
  speaker: "user" | "assistant";
  transcript: string;
  timestamp: string;
  audioStatus?: "captured" | "tts-played";
};

export type ConversationReportSection = {
  title: string;
  items: string[];
};

export type ConversationReportMetric = {
  label: string;
  value: string;
  note: string;
};

export type ConversationMaterialPreviewPage = {
  page: number;
  title: string;
  blocks: string[];
};

export type ConversationMaterial = {
  id: string;
  label: string;
  fileName: string;
  fileType: "pdf" | "docx" | "pptx" | "xlsx" | "text" | "md";
  previewMode: "native-pdf" | "converted-pdf" | "text" | "unsupported";
  previewUrl?: string;
  previewMimeType?: string;
  previewMessage?: string;
  source: "uploaded" | "manual";
  summary: string;
  previewPages: ConversationMaterialPreviewPage[];
};

export type ConversationRecord = {
  id: string;
  title: string;
  sceneId: SceneKey;
  sceneName: string;
  roleName: string;
  startedAt: string;
  duration: string;
  materials: ConversationMaterial[];
  summary: string;
  reportType: string;
  reportVerdict: string;
  reportMetrics: ConversationReportMetric[];
  reportSections: ConversationReportSection[];
  turns: ConversationTurn[];
};

type AddRoleInput = {
  name: string;
  mdContent: string;
  style: string;
  skills: string[];
};

type UpsertMaterialInput = {
  sceneId: SceneKey;
  label: string;
  fileName: string;
  fileType?: string;
  previewUrl?: string;
  previewMimeType?: string;
  previewMode?: SceneMaterial["previewMode"];
  previewMessage?: string;
  summary: string;
  content?: string;
  inputType?: MaterialInputType;
  status?: Exclude<MaterialStatus, "missing">;
};

type AddHotwordInput = {
  term: string;
  category: HotwordCategory;
  replacement?: string;
};

type UpdateModelRuntimeInput = Partial<Omit<ModelRuntimeConfig, "params">> & {
  params?: Partial<ModelRuntimeConfig["params"]>;
};

type ApiRole = {
  id: string;
  name: string;
  source_skill?: string;
  sourceSkill?: string;
  md_content?: string;
  mdContent?: string;
  parsed_profile?: {
    style?: string;
    skills?: string[];
  };
  style?: string;
  skills?: string[];
  is_favorite?: boolean;
  is_default?: boolean;
  version?: number;
  updated_at?: string;
};

const VOLCENGINE_SAUC_WS_URL = "wss://openspeech.bytedance.com/api/v3/sauc/bigmodel";
const VOLCENGINE_SAUC_HEADERS =
  "{\"Authorization\":\"Bearer; ${VOLCENGINE_SAUC_ACCESS_KEY}\",\"Content-Type\":\"application/json\"}";
const VOLCENGINE_TTS_HEADERS =
  "{\"Authorization\":\"Bearer;${VOLCENGINE_TTS_ACCESS_TOKEN}\",\"Content-Type\":\"application/json\"}";
const MODEL_GATEWAY_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const MODEL_GATEWAY_CHAT_PATH = "/chat/completions";
const MODEL_GATEWAY_HEADERS = "{\"Authorization\":\"Bearer ${MODEL_GATEWAY_API_KEY}\",\"Content-Type\":\"application/json\"}";

export const volcengineVoiceDefaults = {
  sauc: {
    wsUrl: VOLCENGINE_SAUC_WS_URL,
    endpoint: "wss://openspeech.bytedance.com",
    gatewayPath: "/api/v3/sauc/bigmodel",
    healthCheckUrl: "wss://openspeech.bytedance.com/api/v3/sauc/bigmodel",
    requestHeaders: VOLCENGINE_SAUC_HEADERS,
    resourceId: "volc.bigasr.sauc.duration",
  },
  tts: {
    endpoint: "https://openspeech.bytedance.com",
    gatewayPath: "/api/v1/tts",
    healthCheckUrl: "https://openspeech.bytedance.com/api/v1/tts",
    requestHeaders: VOLCENGINE_TTS_HEADERS,
    cluster: "volcano_tts",
  },
} as const;

export const modelGatewayDefaults = {
  endpoint: MODEL_GATEWAY_BASE_URL,
  gatewayPath: MODEL_GATEWAY_CHAT_PATH,
  healthCheckUrl: `${MODEL_GATEWAY_BASE_URL}/models`,
  requestHeaders: MODEL_GATEWAY_HEADERS,
  apiKey: "${MODEL_GATEWAY_API_KEY}",
} as const;

type AppState = {
  selectedScene: SceneKey;
  selectedRoleId: string;
  modelConfig: ModelConfig;
  modelRuntimeConfigs: Record<ModelRuntimeKey, ModelRuntimeConfig>;
  hotwords: Hotword[];
  conversationRecords: ConversationRecord[];
  phases: { label: string; status: "done" | "current" | "next" }[];
  scenes: SceneOption[];
  roles: RoleProfile[];
  materials: SceneMaterial[];
  setSelectedScene: (scene: SceneKey) => void;
  selectRole: (roleId: string) => void;
  addRoleFromMarkdown: (input: AddRoleInput) => void;
  loadSystemRoles: () => Promise<void>;
  upsertMaterial: (input: UpsertMaterialInput) => void;
  removeMaterial: (sceneId: SceneKey, label: string) => void;
  updateModelConfig: (input: Partial<ModelConfig>) => void;
  updateModelRuntimeConfig: (key: ModelRuntimeKey, input: UpdateModelRuntimeInput) => void;
  addHotword: (input: AddHotwordInput) => void;
  removeHotword: (id: string) => void;
  saveConversationRecord: (record: ConversationRecord) => void;
  loadConversationRecordsFromServer: () => Promise<void>;
  migrateLegacyConversationRecords: () => Promise<void>;
  resetWorkspaceDraft: () => void;
};

const scenes: SceneOption[] = [
  {
    id: "interview",
    name: "面试模拟",
    subtitle: "所选角色作为面试官先问，用户作为候选人回答",
    required: ["岗位 JD"],
    optional: ["简历"],
    materialRules: {
      简历: {
        inputType: "file",
        accepts: ["PDF", "DOC", "DOCX"],
        helper: "上传候选人简历，首期支持 Word 或 PDF。",
      },
      "岗位 JD": {
        inputType: "text",
        helper: "手填或粘贴 JD 原文，系统会提取能力要求和追问方向。",
        placeholder: "粘贴岗位职责、任职要求、加分项和面试重点。",
      },
    },
  },
  {
    id: "interviewing",
    name: "访谈训练",
    subtitle: "用户作为主持人提问，所选角色作为被访谈对象回答",
    required: ["访谈主题"],
    optional: ["补充资料"],
    materialRules: {
      访谈主题: {
        inputType: "text",
        helper: "手填访谈目标、希望了解的问题和约束边界。",
        placeholder: "例如：访谈一线业务同学使用 AI 工具的真实阻碍。",
      },
      补充资料: {
        inputType: "file",
        accepts: ["PDF", "DOC", "DOCX", "TXT", "MD"],
        helper: "上传访谈提纲、新闻稿、博客或前期资料；访谈对象由所选角色决定。",
      },
    },
  },
  {
    id: "briefing",
    name: "汇报演练",
    subtitle: "用户汇报，所选角色作为领导或客户点评追问",
    required: ["汇报材料"],
    optional: ["背景描述"],
    materialRules: {
      汇报材料: {
        inputType: "file",
        accepts: ["PDF", "PPT", "PPTX", "XLS", "XLSX", "DOC", "DOCX"],
        helper: "上传汇报稿、PPT、表格或正式材料。",
      },
      背景描述: {
        inputType: "text",
        helper: "手填汇报对象、会议背景、时间窗口和希望争取的资源。",
        placeholder: "例如：面向部门负责人汇报试点进展，希望争取 2 名研发支持。",
      },
    },
  },
  {
    id: "brainstorm",
    name: "头脑风暴",
    subtitle: "用户发起想法，所选角色作为产品咨询专家共同讨论",
    required: ["主题或问题"],
    optional: ["参考文档"],
    materialRules: {
      主题或问题: {
        inputType: "text",
        helper: "手填要发散的问题、目标用户、约束和理想输出。",
        placeholder: "例如：如何提升 AI 产研流程推广的真实采用率。",
      },
      参考文档: {
        inputType: "file",
        accepts: ["PDF", "DOC", "DOCX", "TXT", "MD", "PPT", "PPTX"],
        helper: "上传已有研究、竞品分析、用户反馈或复盘资料。",
      },
    },
  },
];

const defaultRoles: RoleProfile[] = nuwaRoleTemplates.map((role, index) => ({
  ...role,
  isFavorite: index < 4,
  isDefault: index === 0,
  version: 1,
  updatedAt: "2026-05-15T00:00:00.000Z",
}));

const defaultModelConfig: ModelConfig = {
  sttModel: "豆包语音识别大模型（Seed-ASR）",
  ttsModel: "豆包语音合成大模型（Seed-TTS 2.0）",
  conversationModel: "deepseek-v4-flash",
  summaryModel: "qwen3.6-plus",
  voicePresetId: "doubao-vivi-2",
  voiceSpeed: 1,
  voicePitch: 0,
};

export const defaultVoicePresets: VoicePreset[] = [
  {
    id: "doubao-vivi-2",
    name: "Vivi 2.0",
    provider: "火山引擎豆包语音合成模型 2.0",
    voiceType: "zh_female_vv_uranus_bigtts",
    language: "中文、英语",
    scene: "默认访谈助手，清晰、自然、偏通用女声",
    licenseNote: "官方 TTS 音色，按火山引擎账号、服务开通和商业条款使用。",
    commercialSafe: true,
  },
  {
    id: "doubao-xiaohe-2",
    name: "小何 2.0",
    provider: "火山引擎豆包语音合成模型 2.0",
    voiceType: "zh_female_xiaohe_uranus_bigtts",
    language: "中文",
    scene: "面试官/访谈主持，语气柔和但不夸张",
    licenseNote: "官方 TTS 音色，按火山引擎账号、服务开通和商业条款使用。",
    commercialSafe: true,
  },
  {
    id: "doubao-yunzhou-2",
    name: "云舟 2.0",
    provider: "火山引擎豆包语音合成模型 2.0",
    voiceType: "zh_male_m191_uranus_bigtts",
    language: "中文",
    scene: "汇报评审、理性追问、偏稳重男声",
    licenseNote: "官方 TTS 音色，按火山引擎账号、服务开通和商业条款使用。",
    commercialSafe: true,
  },
];

const defaultModelRuntimeConfigs: Record<ModelRuntimeKey, ModelRuntimeConfig> = {
  stt: {
    connectionMode: "builtin",
    provider: "火山引擎豆包语音",
    model: "豆包语音识别大模型（Seed-ASR）",
    endpoint: volcengineVoiceDefaults.sauc.endpoint,
    apiKey: "${VOLCENGINE_SAUC_ACCESS_KEY}",
    gatewayPath: volcengineVoiceDefaults.sauc.gatewayPath,
    healthCheckUrl: volcengineVoiceDefaults.sauc.healthCheckUrl,
    requestHeaders: volcengineVoiceDefaults.sauc.requestHeaders,
    timeoutMs: 30000,
    lastCheckStatus: "连接正常",
    params: {
      wsUrl: volcengineVoiceDefaults.sauc.wsUrl,
      stsUrl: "https://openspeech.bytedance.com/api/v1/sts/token",
      appId: "${VOLCENGINE_SAUC_APP_ID}",
      accessKeyRef: "VOLCENGINE_SAUC_ACCESS_KEY",
      jwtTokenRef: "VOLCENGINE_SAUC_JWT_TOKEN",
      resourceId: volcengineVoiceDefaults.sauc.resourceId,
      connectId: "${VOLCENGINE_SAUC_CONNECT_ID}",
      authQuery: "api_resource_id=${VOLCENGINE_SAUC_RESOURCE_ID}&api_app_key=${VOLCENGINE_SAUC_APP_ID}&api_access_key=Jwt; ${VOLCENGINE_SAUC_JWT_TOKEN}",
      language: "zh-CN",
      audioFormat: "pcm",
      sampleRate: 16000,
      bits: 16,
      channel: 1,
      vadSilenceMs: 900,
      enableHotwords: true,
      punctuation: true,
      enableStreaming: true,
      showUtterances: true,
    },
  },
  tts: {
    connectionMode: "builtin",
    provider: "火山引擎豆包语音",
    model: "豆包语音合成大模型（Seed-TTS 2.0）",
    endpoint: volcengineVoiceDefaults.tts.endpoint,
    apiKey: "${VOLCENGINE_TTS_ACCESS_TOKEN}",
    gatewayPath: volcengineVoiceDefaults.tts.gatewayPath,
    healthCheckUrl: volcengineVoiceDefaults.tts.healthCheckUrl,
    requestHeaders: volcengineVoiceDefaults.tts.requestHeaders,
    timeoutMs: 30000,
    lastCheckStatus: "连接正常",
    params: {
      appId: "${VOLCENGINE_TTS_APP_ID}",
      accessTokenRef: "VOLCENGINE_TTS_ACCESS_TOKEN",
      secretKeyRef: "VOLCENGINE_TTS_SECRET_KEY",
      cluster: volcengineVoiceDefaults.tts.cluster,
      userId: "mirrortalk",
      operation: "query",
      voicePresetId: "doubao-vivi-2",
      voiceName: "Vivi 2.0",
      voice: "zh_female_vv_uranus_bigtts",
      voiceLicense: "官方 TTS 音色，按火山引擎账号、服务开通和商业条款使用。",
      textType: "plain",
      format: "mp3",
      sampleRate: 24000,
      speed: 1,
      pitch: 0,
      streaming: true,
    },
  },
  conversation: {
    connectionMode: "custom-gateway",
    provider: "阿里云百炼",
    model: "deepseek-v4-flash",
    endpoint: modelGatewayDefaults.endpoint,
    apiKey: modelGatewayDefaults.apiKey,
    gatewayPath: modelGatewayDefaults.gatewayPath,
    healthCheckUrl: modelGatewayDefaults.healthCheckUrl,
    requestHeaders: modelGatewayDefaults.requestHeaders,
    timeoutMs: 60000,
    lastCheckStatus: "连接正常",
    params: {
      temperature: 0.7,
      topP: 0.9,
      maxTokens: 1200,
      webSearchEnabled: false,
      webSearchProvider: "SearXNG",
      webSearchEndpoint: "http://127.0.0.1:8888",
      webSearchMaxResults: 4,
      systemPrompt: "你是实时场景对话角色，会根据场景分别作为面试官、被访谈对象、被汇报领导/客户或产品咨询专家发言。",
    },
  },
  summary: {
    connectionMode: "custom-gateway",
    provider: "阿里云百炼",
    model: "qwen3.6-plus",
    endpoint: modelGatewayDefaults.endpoint,
    apiKey: modelGatewayDefaults.apiKey,
    gatewayPath: modelGatewayDefaults.gatewayPath,
    healthCheckUrl: modelGatewayDefaults.healthCheckUrl,
    requestHeaders: modelGatewayDefaults.requestHeaders,
    timeoutMs: 60000,
    lastCheckStatus: "连接正常",
    params: {
      temperature: 0.2,
      maxTokens: 900,
      format: "按场景输出专属报告",
      includeActions: true,
      includeRisks: true,
    },
  },
};

const defaultHotwords: Hotword[] = [
  { id: "hotword-mirrortalk-name", term: "密谈", category: "产品", replacement: "觅谈 MirrorTalk" },
  { id: "hotword-doubao-asr", term: "豆包语音识别大模型", category: "模型" },
  { id: "hotword-doubao-tts", term: "豆包语音合成大模型", category: "模型" },
  { id: "hotword-qwen-3-6", term: "qwen3.6-plus", category: "模型" },
  { id: "hotword-deepseek-v4-flash", term: "deepseek-v4-flash", category: "模型" },
  { id: "hotword-postgresql", term: "PostgreSQL", category: "专业术语" },
  { id: "hotword-fastapi", term: "FastAPI", category: "专业术语" },
];

const DEMO_PDF_PREVIEW_URL =
  "data:application/pdf;base64,JVBERi0xLjEKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCAzMjAgMTgwXSAvQ29udGVudHMgNCAwIFIgL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgNSAwIFIgPj4gPj4gPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCA1MiA+PgpzdHJlYW0KQlQgL0YxIDE4IFRmIDM2IDEwOCBUZCAoTWlycm9yVGFsayBQcmV2aWV3KSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCjUgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA2NCAwMDAwMCBuIAowMDAwMDAwMTIxIDAwMDAwIG4gCjAwMDAwMDAyNTkgMDAwMDAgbiAKMDAwMDAwMDM2MSAwMDAwMCBuIAp0cmFpbGVyCjw8IC9Sb290IDEgMCBSIC9TaXplIDYgPj4Kc3RhcnR4cmVmCjQzMQolJUVPRgo=";

const defaultConversationRecords: ConversationRecord[] = [
  {
    id: "conv-interview-demo",
    title: "AI 产品经理模拟面试",
    sceneId: "interview",
    sceneName: "面试模拟",
    roleName: "乔布斯",
    startedAt: "2026-05-16 07:18",
    duration: "08:42",
    materials: [
      {
        id: "mat-interview-resume",
        label: "简历",
        fileName: "候选人简历.pdf",
        fileType: "pdf",
        previewMode: "native-pdf",
        previewUrl: DEMO_PDF_PREVIEW_URL,
        previewMimeType: "application/pdf",
        previewMessage: "PDF 原文已载入。",
        source: "uploaded",
        summary: "候选人有 AI 工具产品化、需求调研、指标拆解和跨部门推进经验。",
        previewPages: [
          {
            page: 1,
            title: "产品化经历摘要",
            blocks: [
              "姓名：林澈｜目标岗位：AI 产品经理",
              "近三年负责内部 AI 工具从需求调研、原型验证到试点上线的完整流程。",
              "核心能力：用户访谈、指标体系设计、跨研发/算法/业务团队推进。",
            ],
          },
          {
            page: 2,
            title: "AI 产品项目经历",
            blocks: [
              "项目：研发知识助手。目标是降低项目经理整理需求和会议纪要的时间成本。",
              "关键指标：周活、任务创建率、AI 内容采纳率、节省人时。",
              "结果：完成三个团队试点，形成模板和 badcase 反馈机制。",
            ],
          },
        ],
      },
      {
        id: "mat-interview-jd",
        label: "岗位 JD",
        fileName: "岗位 JD",
        fileType: "text",
        previewMode: "text",
        source: "manual",
        summary: "JD 强调 AI 助手规划、用户研究、跨团队推进、数据指标和落地复盘。",
        previewPages: [
          {
            page: 1,
            title: "JD 原文摘录",
            blocks: [
              "负责 AI 助手类产品规划，识别业务场景并拆解产品路线图。",
              "能独立完成用户研究、需求优先级判断、指标定义和上线复盘。",
              "具备跨研发、算法、业务团队协同推进经验。",
            ],
          },
        ],
      },
    ],
    summary: "本报告依据候选人面试表达、简历和岗位 JD 生成，重点评估岗位匹配、证据强度、风险项和下一轮追问。",
    reportType: "面试评价报告",
    reportVerdict: "建议进入下一轮：产品化经验匹配，但需要复核指标定义和跨团队推进证据。",
    reportMetrics: [
      { label: "岗位匹配度", value: "78/100", note: "AI 产品落地经验匹配，战略抽象与数据闭环仍需复核。" },
      { label: "面试结论", value: "建议复试", note: "进入下一轮，但下一轮必须围绕真实项目证据链追问。" },
      { label: "风险等级", value: "中", note: "表达完整，但关键指标和失败复盘略泛。" },
    ],
    reportSections: [
      {
        title: "面试官详细评价",
        items: ["候选人与 AI 产品经理岗位具备初步匹配度，但面试官仍需核验指标口径、本人贡献和失败复盘。", "当前表达能说明做过 AI 工具产品化，但还没有把项目目标、关键动作、结果变化和岗位能力完全闭环。", "建议进入下一轮复核，不建议仅凭本轮直接通过。"],
      },
      {
        title: "证据评价",
        items: ["候选人能表达 AI 工具落地流程和基本指标意识。", "周活、任务创建率、AI 内容采纳率等指标需要补充口径与前后对比。", "跨团队推进案例需要明确本人承担的关键动作、冲突处理和结果归因。"],
      },
      {
        title: "是否通过与原因",
        items: ["结论为建议复试。候选人具备继续评估价值，但关键证据链还不足以支撑直接通过。", "如果下一轮能补齐真实上线指标、本人不可替代贡献和反例复盘，可上调为通过建议。", "如果仍停留在职责罗列，不能说明结果变化和推动细节，应下调为不通过。"],
      },
      {
        title: "下一轮追问清单",
        items: ["请复盘最近一次失败项目，说明判断错误、修正动作和后续影响。", "请区分使用、有效使用和业务结果，并给出真实指标。", "请说明研发、业务、算法目标不一致时如何推进决策。"],
      },
    ],
    turns: [
      {
        id: "turn-1-user",
        speaker: "user",
        transcript: "你好，我想先介绍一下我的经历。我过去主要负责 AI 工具产品化，包括需求调研、指标拆解和跨部门推进。",
        timestamp: "07:18:12",
        audioStatus: "captured",
      },
      {
        id: "turn-1-assistant",
        speaker: "assistant",
        transcript: "好的。先从你最近一个 AI 工具落地项目开始讲：目标用户是谁，最核心的指标是什么，你怎么判断它真的被使用了？",
        timestamp: "07:18:31",
        audioStatus: "tts-played",
      },
      {
        id: "turn-2-user",
        speaker: "user",
        transcript: "目标用户是内部研发和项目经理，我们看周活、任务创建率，以及 AI 生成内容被采纳的比例。",
        timestamp: "07:19:20",
        audioStatus: "captured",
      },
      {
        id: "turn-2-assistant",
        speaker: "assistant",
        transcript: "这些指标还不够锋利。你需要区分使用、有效使用和带来业务结果。请补充一个你推动指标变化的具体动作。",
        timestamp: "07:19:42",
        audioStatus: "tts-played",
      },
    ],
  },
  {
    id: "conv-briefing-demo",
    title: "AI 产研流程推广汇报演练",
    sceneId: "briefing",
    sceneName: "汇报演练",
    roleName: "张一鸣",
    startedAt: "2026-05-15 21:06",
    duration: "06:10",
    materials: [
      {
        id: "mat-briefing-deck",
        label: "汇报材料",
        fileName: "阶段汇报.pptx",
        fileType: "pptx",
        previewMode: "converted-pdf",
        previewUrl: DEMO_PDF_PREVIEW_URL,
        previewMimeType: "application/pdf",
        previewMessage: "演示材料已转换为 PDF 快照。",
        source: "uploaded",
        summary: "阶段汇报展示三个团队试点、场景模板沉淀、badcase 反馈和下一阶段诉求。",
        previewPages: [
          {
            page: 1,
            title: "AI 产研流程推广阶段进展",
            blocks: [
              "本阶段目标：验证 AI 产研流程能否进入真实项目节奏。",
              "试点范围：三个团队，覆盖需求评审、会议纪要、项目复盘。",
              "核心问题：真实采用是否发生，采用质量如何衡量。",
            ],
          },
          {
            page: 2,
            title: "试点结果与证据",
            blocks: [
              "团队 A：需求初稿生成频次提升，复用模板 12 次。",
              "团队 B：会议纪要自动生成进入例会流程，但人工修订比例仍高。",
              "团队 C：采用率低，主要卡在责任边界和输出质量信任。",
            ],
          },
          {
            page: 3,
            title: "下一阶段诉求",
            blocks: [
              "补齐 owner、里程碑、badcase 反馈闭环。",
              "增加低采用率团队的阻碍分析。",
              "申请两周研发支持用于模板化和数据看板。",
            ],
          },
        ],
      },
      {
        id: "mat-briefing-context",
        label: "背景描述",
        fileName: "背景描述",
        fileType: "text",
        previewMode: "text",
        source: "manual",
        summary: "部门希望判断 AI 产研流程是否值得扩大试点。",
        previewPages: [
          {
            page: 1,
            title: "汇报背景",
            blocks: [
              "被汇报对象关注：真实采用、成本收益、试点扩大风险。",
              "汇报人诉求：争取下一阶段研发资源和项目 owner 支持。",
            ],
          },
        ],
      },
    ],
    summary: "本报告依据汇报演练表达、背景输入和上传文件名称生成，重点判断满意度、认可边界、关键缺口和下一步期望。",
    reportType: "汇报满意度与期望报告",
    reportVerdict: "有条件认可：方向成立，补齐试点证据、风险清单和 owner 后可进入下一阶段。",
    reportMetrics: [
      { label: "汇报满意度", value: "82/100", note: "方向清楚，材料组织完整，但证据密度还不够。" },
      { label: "认可状态", value: "有条件认可", note: "可继续推进试点，不建议立即全量铺开。" },
      { label: "期望动作", value: "补证据", note: "补齐样本、badcase、owner 和里程碑。" },
    ],
    reportSections: [
      {
        title: "被汇报人详细意见",
        items: ["张一鸣作为被汇报的领导或客户，会认可 AI 产研流程推广方向和阶段试点价值，但当前认可范围仅限继续验证，不等于认可全量铺开。", "下一轮汇报必须证明真实行为变化和可持续采用，不能只展示完成了培训、模板和宣发。", "如果希望争取资源，必须把试点证据、owner、里程碑、验收口径和资源诉求拆成可直接拍板的事项。"],
      },
      {
        title: "关键缺口",
        items: ["补充三个试点团队的真实行为变化，避免只展示动作完成。", "补充坏案例、低采用率原因和处理闭环。", "补齐六月、七月里程碑、负责人、验收口径和资源需求。"],
      },
      {
        title: "拍板条件",
        items: ["给出一页结果表：试点目标、完成状态、行为变化、关键指标和下一步阻塞。", "给出一页资源诉求：需要谁、多少人天、做什么交付物、什么时候验收。", "明确被汇报对象需要做的决策，不要只描述项目进展。"],
      },
      {
        title: "下次汇报必须带来的材料",
        items: ["减少抽象口号，改用样本、指标和前后对比说明价值。", "把资源诉求拆成可拍板事项，包括人天、交付物、时间点和验收方式。", "明确被汇报对象需要做的决策，而不是只描述项目进展。"],
      },
    ],
    turns: [
      {
        id: "briefing-turn-1-user",
        speaker: "user",
        transcript: "我准备向部门汇报 AI 产研流程推广，目前已经完成了三个团队的试点。",
        timestamp: "21:06:08",
        audioStatus: "captured",
      },
      {
        id: "briefing-turn-1-assistant",
        speaker: "assistant",
        transcript: "不要先讲完成了什么，先讲变化是否真实发生。三个团队里谁的行为改变最大，证据是什么？",
        timestamp: "21:06:27",
        audioStatus: "tts-played",
      },
    ],
  },
  {
    id: "conv-interviewing-demo",
    title: "业务负责人 AI 工具访谈",
    sceneId: "interviewing",
    sceneName: "访谈训练",
    roleName: "费曼",
    startedAt: "2026-05-15 17:30",
    duration: "11:18",
    materials: [
      {
        id: "mat-interviewing-topic",
        label: "访谈主题",
        fileName: "访谈主题",
        fileType: "text",
        previewMode: "text",
        source: "manual",
        summary: "了解业务负责人为何没有持续使用 AI 工具。",
        previewPages: [
          {
            page: 1,
            title: "访谈主题与目标",
            blocks: [
              "主题：业务负责人对 AI 工具的真实使用体验和持续使用阻碍。",
              "目标：提炼高频任务、卡点、可改进机制和后续补访问题。",
            ],
          },
        ],
      },
      {
        id: "mat-interviewing-profile",
        label: "补充资料",
        fileName: "访谈补充资料.docx",
        fileType: "docx",
        previewMode: "converted-pdf",
        previewUrl: DEMO_PDF_PREVIEW_URL,
        previewMimeType: "application/pdf",
        previewMessage: "演示材料已转换为 PDF 快照。",
        source: "uploaded",
        summary: "补充资料记录业务团队常见任务、阻碍和可追问方向；访谈对象由所选角色决定。",
        previewPages: [
          {
            page: 1,
            title: "补充背景",
            blocks: [
              "业务团队常处理多个项目的需求优先级和交付节奏。",
              "高频工作：需求初稿、会议纪要、进度同步、汇报材料润色。",
            ],
          },
          {
            page: 2,
            title: "已知使用阻碍",
            blocks: [
              "AI 输出质量不稳定，修改成本不可预期。",
              "团队不知道哪些内容可以放心交给 AI，责任边界不清。",
            ],
          },
        ],
      },
    ],
    summary: "本报告依据访谈训练表达和访谈主题输入生成，重点沉淀观点归纳、问题线索、引用边界和补访问题。",
    reportType: "访谈报告",
    reportVerdict: "访谈初稿可进入编辑整理，但正式外发前仍需确认对象授权、引用边界和事实准确性。",
    reportMetrics: [
      { label: "观点确认度", value: "高", note: "对象对关键判断有明确回应，适合沉淀正式访谈报告。" },
      { label: "信息完整度", value: "76/100", note: "高频任务和阻碍已覆盖，还需补样本和引用授权。" },
      { label: "可引用状态", value: "待确认", note: "正式引用前需再次确认对象是否允许公开。" },
    ],
    reportSections: [
      {
        title: "访谈对象认可稿",
        items: ["费曼在本场景中是被访谈对象，报告整理的是其第一视角回答，不替主持人输出观点。", "一线团队愿意尝试 AI，但工具必须嵌入真实工作流程。", "当前阻碍集中在场景不稳定、口径不统一、反馈无人承接。", "培训不是首要问题，持续反馈机制和责任边界更关键。"],
      },
      {
        title: "可引用观点",
        items: ["AI 工具是否有用，不能看它会不会生成内容，而要看它有没有减少真实工作里的核事实、改口径和返工。", "如果没有反馈闭环，团队会很快失去信任，因为每一次 badcase 都会抵消一次宣传。", "最有价值的改进不是多一个入口，而是让它在原来的工作流里稳定完成一个具体动作。"],
      },
      {
        title: "问题与答案提纲",
        items: ["围绕最近一次真实使用 AI 工具的任务展开，追问任务目标、使用结果和放弃原因。", "围绕持续使用阻碍展开，区分输出质量、责任边界、流程嵌入和反馈闭环。", "围绕改进诉求展开，确认模板、示例、可追溯反馈入口是否真正解决问题。"],
      },
      {
        title: "补访问题",
        items: ["补访一个项目经理样本", "获取两份真实 AI 输出 badcase", "确认访谈对象是否认可公开引用"],
      },
    ],
    turns: [
      {
        id: "interviewing-turn-1-user",
        speaker: "user",
        transcript: "你最近一次真正使用 AI 工具时，想完成什么任务，哪里让你停了下来？",
        timestamp: "17:30:10",
        audioStatus: "captured",
      },
      {
        id: "interviewing-turn-1-assistant",
        speaker: "assistant",
        transcript: "我最近一次是想把项目周报自动整理出来。真正卡住的不是会不会生成文字，而是它抓不住哪些变化值得上报，最后我还要重新核事实、改口径，所以没有持续用下去。",
        timestamp: "17:30:29",
        audioStatus: "tts-played",
      },
    ],
  },
  {
    id: "conv-brainstorm-demo",
    title: "AI 产研流程推广方案头脑风暴",
    sceneId: "brainstorm",
    sceneName: "头脑风暴",
    roleName: "Paul Graham",
    startedAt: "2026-05-14 22:12",
    duration: "14:05",
    materials: [
      {
        id: "mat-brainstorm-topic",
        label: "主题或问题",
        fileName: "主题或问题",
        fileType: "text",
        previewMode: "text",
        source: "manual",
        summary: "如何让 AI 产研流程推广从培训宣传变成真实采用。",
        previewPages: [
          {
            page: 1,
            title: "讨论主题",
            blocks: [
              "问题：AI 产研流程推广容易停留在培训和宣传，真实采用不足。",
              "目标：找到能被团队自然重复使用的低摩擦试点方案。",
            ],
          },
        ],
      },
      {
        id: "mat-brainstorm-reference",
        label: "参考文档",
        fileName: "参考文档.pdf",
        fileType: "pdf",
        previewMode: "native-pdf",
        previewUrl: DEMO_PDF_PREVIEW_URL,
        previewMimeType: "application/pdf",
        previewMessage: "PDF 原文已载入。",
        source: "uploaded",
        summary: "参考文档包含现有推广动作、团队反馈、低采用率原因和试点指标。",
        previewPages: [
          {
            page: 1,
            title: "现有推广动作",
            blocks: [
              "已完成培训、模板宣发和案例分享。",
              "多数团队听过但没有形成持续使用习惯。",
            ],
          },
          {
            page: 2,
            title: "反馈与约束",
            blocks: [
              "正反馈：会议纪要和需求初稿最容易落地。",
              "负反馈：输出不稳定、模板太泛、缺少 badcase 处理入口。",
            ],
          },
        ],
      },
    ],
    summary: "本报告依据头脑风暴表达、主题输入和上传文件名称生成，重点沉淀方案雏形、关键假设、验证路径和 ToDo。",
    reportType: "产品头脑风暴结果报告",
    reportVerdict: "已形成 MVP 方案草案：先做双场景试点，不做大而全平台推广。",
    reportMetrics: [
      { label: "方案成熟度", value: "MVP", note: "方向清楚，适合小范围试点，还不是完整项目计划。" },
      { label: "可执行性", value: "高", note: "ToDo 已能拆到本周动作和负责人。" },
      { label: "创新密度", value: "中高", note: "关键创新在 badcase 反馈闭环和场景化模板。" },
    ],
    reportSections: [
      {
        title: "方案雏形",
        items: ["Paul Graham 在本场景中是共同参会的产品咨询专家，报告沉淀共创后的产品判断，而不是会议纪要。", "选择需求评审和会议纪要两个高频场景作为 MVP。", "每个场景建立模板、示例和 badcase 反馈入口。", "首期指标聚焦真实采用率、复用率、节省时间和反馈处理速度。"],
      },
      {
        title: "关键假设",
        items: ["真实采用不是靠培训发生，而是靠低摩擦场景和明确反馈闭环发生。", "需求评审和会议纪要是最容易观察节省时间和复用率的两个场景。", "badcase 能否被快速处理，决定团队是否愿意持续信任这套流程。"],
      },
      {
        title: "方案评审意见",
        items: ["当前方案应先窄后宽，不要一开始做成大而全平台。", "第一阶段不要用功能数量证明价值，要用真实行为变化证明价值。", "如果两周后试点团队没有重复使用，应回到问题定义而不是继续扩功能。"],
      },
      {
        title: "ToDo",
        items: ["本周确定两个试点团队和一个场景 owner。", "整理 10 个真实 badcase，标注来源、影响和修复方式。", "制作场景模板 v0.1，并在两周后复盘采用率和反馈质量。"],
      },
    ],
    turns: [
      {
        id: "brainstorm-turn-1-user",
        speaker: "user",
        transcript: "我们想让 AI 产研流程推广更容易被真实采用，不要停留在培训和宣传。",
        timestamp: "22:12:11",
        audioStatus: "captured",
      },
      {
        id: "brainstorm-turn-1-assistant",
        speaker: "assistant",
        transcript: "那就先砍掉泛化目标。找一个高频、低风险、能立刻看出好坏的流程场景，先让十个人反复用。",
        timestamp: "22:12:34",
        audioStatus: "tts-played",
      },
    ],
  },
];

const CONVERSATION_RECORDS_STORAGE_KEY = "mirrortalk.conversationRecords.v1";
const CONVERSATION_RECORDS_MIGRATION_KEY = "mirrortalk.migration.v2.completed";

function hydrateConversationRecord(record: ConversationRecord) {
  const defaultRecord = defaultConversationRecords.find((item) => item.id === record.id);
  const materials = record.materials.map((material) => {
    const defaultMaterial = defaultRecord?.materials.find((item) => item.id === material.id);
    const shouldHavePdfPreview = material.previewMode === "native-pdf" || material.previewMode === "converted-pdf";

    return {
      ...material,
      previewUrl: material.previewUrl ?? defaultMaterial?.previewUrl,
      previewMimeType: material.previewMimeType ?? defaultMaterial?.previewMimeType,
      previewMessage:
        material.previewMessage ??
        defaultMaterial?.previewMessage ??
        (shouldHavePdfPreview
          ? "这条历史记录保存时未保留原文件快照；新结束的对话会保存可回看的 PDF 预览。"
          : undefined),
    };
  });

  return {
    ...record,
    materials,
  };
}

function loadConversationRecords() {
  if (typeof window === "undefined") {
    return defaultConversationRecords;
  }

  try {
    const storedValue = window.localStorage.getItem(CONVERSATION_RECORDS_STORAGE_KEY);
    const storedRecords = storedValue ? JSON.parse(storedValue) as ConversationRecord[] : [];
    if (!Array.isArray(storedRecords) || storedRecords.length === 0) {
      return defaultConversationRecords;
    }

    const hydratedRecords = storedRecords.map(hydrateConversationRecord);
    const storedIds = new Set(hydratedRecords.map((record) => record.id));
    return [
      ...hydratedRecords,
      ...defaultConversationRecords.filter((record) => !storedIds.has(record.id)),
    ];
  } catch {
    return defaultConversationRecords;
  }
}

function persistConversationRecords(records: ConversationRecord[]) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(CONVERSATION_RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // History remains available in-memory if browser storage is blocked.
  }
}

function getUserIdForConversationSync() {
  if (typeof window === "undefined") {
    return "demo-user";
  }

  try {
    const sessionValue = window.localStorage.getItem("mirrortalk-session");
    if (!sessionValue) {
      return "demo-user";
    }
    const session = JSON.parse(sessionValue) as { email?: string; user?: { id?: string; email?: string } };
    return session.user?.id || session.user?.email || session.email || "demo-user";
  } catch {
    return "demo-user";
  }
}

function syncConversationRecordToServer(record: ConversationRecord) {
  if (typeof fetch === "undefined") {
    return;
  }

  void fetch("/api/conversations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-User-Id": getUserIdForConversationSync(),
    },
    body: JSON.stringify(record),
  }).catch(() => undefined);
}

function mergeConversationRecords(primary: ConversationRecord[], fallback: ConversationRecord[]) {
  const ids = new Set(primary.map((record) => record.id));
  return [
    ...primary,
    ...fallback.filter((record) => !ids.has(record.id)),
  ];
}

const getMaterialId = (sceneId: SceneKey, label: string) => `${sceneId}-${label}`;

const createInitialDraft = () => ({
  selectedScene: "interview" as SceneKey,
  selectedRoleId: defaultRoles[0].id,
  roles: defaultRoles.map((role) => ({ ...role, skills: [...role.skills] })),
  materials: [] as SceneMaterial[],
});

const mapApiRole = (role: ApiRole, index: number): RoleProfile => ({
  id: role.id,
  name: role.name,
  sourceSkill: role.source_skill ?? role.sourceSkill,
  mdContent: role.md_content ?? role.mdContent ?? "",
  style: role.parsed_profile?.style ?? role.style ?? "系统角色模板",
  skills: role.parsed_profile?.skills ?? role.skills ?? [],
  isFavorite: role.is_favorite ?? index < 4,
  isDefault: role.is_default ?? index === 0,
  version: role.version ?? 1,
  updatedAt: role.updated_at ?? new Date().toISOString(),
});

export function getSceneReadiness(state: AppState, sceneId = state.selectedScene) {
  const scene = state.scenes.find((item) => item.id === sceneId) ?? state.scenes[0];
  const sceneMaterials = state.materials.filter((material) => material.sceneId === scene.id);

  const buildItems = (labels: string[], required: boolean) =>
    labels.map((label) => {
      const material = sceneMaterials.find((item) => item.label === label);

      return {
        label,
        required,
        status: material?.status ?? "missing",
        fileName: material?.fileName,
        summary: material?.summary,
        content: material?.content,
      };
    });

  const requiredItems = buildItems(scene.required, true);
  const optionalItems = buildItems(scene.optional, false);
  const readyRequiredCount = requiredItems.filter((item) => item.status === "ready").length;
  const readyOptionalCount = optionalItems.filter((item) => item.status === "ready").length;
  const missingRequiredLabels = requiredItems.filter((item) => item.status !== "ready").map((item) => item.label);
  const recommendedMissingLabels = optionalItems.filter((item) => item.status !== "ready").map((item) => item.label);
  const canStartConversation = Boolean(state.selectedRoleId) && readyRequiredCount === requiredItems.length;
  const completenessStatus: MaterialCompletenessStatus = !canStartConversation
    ? "blocked"
    : recommendedMissingLabels.length > 0
      ? "partial"
      : "sufficient";
  const completenessGuidance = (() => {
    if (!canStartConversation) {
      return `启动必需材料未就绪：${missingRequiredLabels.join("、") || "请选择角色"}`;
    }
    if (scene.id === "interview" && recommendedMissingLabels.length > 0) {
      return "可开始通用 JD 面试；简历缺失时，候选人经历相关判断会标为待验证。";
    }
    if (recommendedMissingLabels.length > 0) {
      return `可开始对话；建议补充 ${recommendedMissingLabels.join("、")} 以提升回答和报告质量。`;
    }
    return "材料已完整，可进入高质量对话。";
  })();

  return {
    scene,
    requiredItems,
    optionalItems,
    requiredCount: requiredItems.length,
    readyRequiredCount,
    optionalCount: optionalItems.length,
    readyOptionalCount,
    missingRequiredLabels,
    recommendedMissingLabels,
    completenessStatus,
    completenessGuidance,
    canStartConversation,
  };
}

const initialDraft = createInitialDraft();

export const useAppStore = create<AppState>((set) => ({
  ...initialDraft,
  modelConfig: defaultModelConfig,
  modelRuntimeConfigs: defaultModelRuntimeConfigs,
  hotwords: defaultHotwords,
  conversationRecords: loadConversationRecords(),
  phases: [
    { label: "登录完成", status: "done" },
    { label: "选择角色", status: "done" },
    { label: "补齐材料", status: "current" },
  ],
  scenes,
  setSelectedScene: (selectedScene) => set({ selectedScene }),
  selectRole: (roleId) =>
    set((state) => ({
      selectedRoleId: state.roles.some((role) => role.id === roleId) ? roleId : state.selectedRoleId,
    })),
  addRoleFromMarkdown: (input) =>
    set((state) => {
      const id = `role-custom-${state.roles.length + 1}`;
      const role: RoleProfile = {
        id,
        name: input.name,
        mdContent: input.mdContent,
        style: input.style,
        skills: input.skills,
        isFavorite: false,
        isDefault: false,
        version: 1,
        updatedAt: new Date().toISOString(),
      };

      return {
        roles: [...state.roles, role],
        selectedRoleId: id,
      };
    }),
  loadSystemRoles: async () => {
    const response = await fetch("/api/system-roles");
    if (!response.ok) {
      throw new Error("系统角色加载失败");
    }

    const payload = await response.json();
    const roles = (payload.data?.roles ?? []).map(mapApiRole);
    if (roles.length === 0) {
      return;
    }

    set({
      roles,
      selectedRoleId: roles[0].id,
    });
  },
  upsertMaterial: (input) =>
    set((state) => {
      const scene = state.scenes.find((item) => item.id === input.sceneId);
      const inputType = input.inputType ?? scene?.materialRules[input.label]?.inputType ?? "file";
      const material: SceneMaterial = {
        id: getMaterialId(input.sceneId, input.label),
        sceneId: input.sceneId,
        label: input.label,
        inputType,
        fileName: input.fileName,
        fileType: input.fileType,
        previewUrl: input.previewUrl,
        previewMimeType: input.previewMimeType,
        previewMode: input.previewMode,
        previewMessage: input.previewMessage,
        summary: input.summary,
        content: input.content,
        status: input.status ?? "ready",
        updatedAt: new Date().toISOString(),
      };

      return {
        materials: [
          ...state.materials.filter((item) => item.id !== material.id),
          material,
        ],
      };
    }),
  removeMaterial: (sceneId, label) =>
    set((state) => ({
      materials: state.materials.filter((item) => item.id !== getMaterialId(sceneId, label)),
    })),
  updateModelConfig: (input) =>
    set((state) => ({
      modelConfig: {
        ...state.modelConfig,
        ...input,
      },
    })),
  updateModelRuntimeConfig: (key, input) =>
    set((state) => ({
      modelRuntimeConfigs: {
        ...state.modelRuntimeConfigs,
        [key]: {
          ...state.modelRuntimeConfigs[key],
          ...input,
          params: {
            ...state.modelRuntimeConfigs[key].params,
            ...input.params,
          },
        },
      },
    })),
  addHotword: (input) =>
    set((state) => {
      const term = input.term.trim();
      if (!term) {
        return {};
      }

      return {
        hotwords: [
          ...state.hotwords,
          {
            id: `hotword-${Date.now()}`,
            term,
            category: input.category,
            replacement: input.replacement?.trim() || undefined,
          },
        ],
      };
    }),
  removeHotword: (id) =>
    set((state) => ({
      hotwords: state.hotwords.filter((item) => item.id !== id),
    })),
  saveConversationRecord: (record) =>
    set((state) => {
      const conversationRecords = [
        record,
        ...state.conversationRecords.filter((item) => item.id !== record.id),
      ];
      persistConversationRecords(conversationRecords);
      syncConversationRecordToServer(record);

      return { conversationRecords };
    }),
  loadConversationRecordsFromServer: async () => {
    if (typeof fetch === "undefined") {
      return;
    }

    let response: Response;
    try {
      response = await fetch("/api/conversations", {
        method: "GET",
        headers: {
          "X-User-Id": getUserIdForConversationSync(),
        },
      });
    } catch {
      return;
    }

    if (!response.ok) {
      return;
    }

    const payload = await response.json() as {
      success?: boolean;
      data?: { records?: ConversationRecord[] };
    };
    const serverRecords = payload.data?.records ?? [];
    if (!payload.success) {
      return;
    }

    const hydratedRecords = serverRecords.map(hydrateConversationRecord);
    set((state) => {
      const conversationRecords = mergeConversationRecords(hydratedRecords, state.conversationRecords);
      persistConversationRecords(conversationRecords);
      return { conversationRecords };
    });
  },
  migrateLegacyConversationRecords: async () => {
    if (typeof window === "undefined" || typeof fetch === "undefined") {
      return;
    }

    const alreadyMigrated = window.localStorage.getItem(CONVERSATION_RECORDS_MIGRATION_KEY) === "true";
    const legacyValue = window.localStorage.getItem(CONVERSATION_RECORDS_STORAGE_KEY);
    if (alreadyMigrated || !legacyValue) {
      return;
    }

    let legacyRecords: ConversationRecord[] = [];
    try {
      const parsed = JSON.parse(legacyValue) as unknown;
      if (Array.isArray(parsed)) {
        legacyRecords = parsed as ConversationRecord[];
      }
    } catch {
      window.localStorage.setItem(CONVERSATION_RECORDS_MIGRATION_KEY, "true");
      return;
    }

    if (legacyRecords.length === 0) {
      window.localStorage.setItem(CONVERSATION_RECORDS_MIGRATION_KEY, "true");
      return;
    }

    const response = await fetch("/api/migrations/local-conversations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-User-Id": getUserIdForConversationSync(),
      },
      body: JSON.stringify({ records: legacyRecords }),
    });

    if (!response.ok) {
      throw new Error("历史对话迁移失败");
    }

    const payload = await response.json() as {
      success?: boolean;
      data?: { records?: ConversationRecord[] };
    };
    const migratedRecords = payload.data?.records ?? [];
    if (!payload.success || migratedRecords.length === 0) {
      throw new Error("历史对话迁移结果为空");
    }

    const hydratedRecords = migratedRecords.map(hydrateConversationRecord);
    set((state) => {
      const conversationRecords = mergeConversationRecords(hydratedRecords, state.conversationRecords);
      persistConversationRecords(conversationRecords);
      return { conversationRecords };
    });
    window.localStorage.setItem(CONVERSATION_RECORDS_MIGRATION_KEY, "true");
  },
  resetWorkspaceDraft: () => set(createInitialDraft()),
}));

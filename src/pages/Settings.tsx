import { FormEvent, ReactNode, useState } from "react";
import { Bot, FileText, Mic, Plus, Search, Settings2, SlidersHorizontal, Trash2, Volume2, X } from "lucide-react";
import { AppFrame } from "@/components/layout/AppFrame";
import { cn } from "@/lib/utils";
import {
  defaultVoicePresets,
  HotwordCategory,
  ModelConfig,
  ModelConnectionMode,
  ModelRuntimeConfig,
  ModelRuntimeKey,
  modelGatewayDefaults,
  useAppStore,
  volcengineVoiceDefaults,
} from "@/store/app-store";

const hotwordCategories: HotwordCategory[] = ["人名", "公司", "产品", "地名", "专业术语", "模型"];

const modelOptions: Record<keyof Pick<ModelConfig, "sttModel" | "ttsModel" | "conversationModel" | "summaryModel">, string[]> = {
  sttModel: ["豆包语音识别大模型（Seed-ASR）"],
  ttsModel: ["豆包语音合成大模型（Seed-TTS 2.0）"],
  conversationModel: ["deepseek-v4-flash"],
  summaryModel: ["qwen3.6-plus"],
};

type RuntimePreset = Partial<Omit<ModelRuntimeConfig, "params">> & {
  params?: Partial<ModelRuntimeConfig["params"]>;
};

const modelRuntimePresets: Partial<Record<string, RuntimePreset>> = {
  "豆包语音识别大模型（Seed-ASR）": {
    connectionMode: "builtin",
    provider: "火山引擎豆包语音",
    endpoint: volcengineVoiceDefaults.sauc.endpoint,
    apiKey: "${VOLCENGINE_SAUC_ACCESS_KEY}",
    gatewayPath: volcengineVoiceDefaults.sauc.gatewayPath,
    healthCheckUrl: volcengineVoiceDefaults.sauc.healthCheckUrl,
    requestHeaders: volcengineVoiceDefaults.sauc.requestHeaders,
    timeoutMs: 30000,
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
      enableStreaming: true,
      enableHotwords: true,
      punctuation: true,
      showUtterances: true,
    },
  },
  "豆包语音合成大模型（Seed-TTS 2.0）": {
    connectionMode: "builtin",
    provider: "火山引擎豆包语音",
    endpoint: volcengineVoiceDefaults.tts.endpoint,
    apiKey: "${VOLCENGINE_TTS_ACCESS_TOKEN}",
    gatewayPath: volcengineVoiceDefaults.tts.gatewayPath,
    healthCheckUrl: volcengineVoiceDefaults.tts.healthCheckUrl,
    requestHeaders: volcengineVoiceDefaults.tts.requestHeaders,
    timeoutMs: 30000,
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
      streaming: false,
    },
  },
  "qwen3.6-plus": {
    connectionMode: "custom-gateway",
    provider: "阿里云百炼",
    endpoint: modelGatewayDefaults.endpoint,
    apiKey: modelGatewayDefaults.apiKey,
    gatewayPath: modelGatewayDefaults.gatewayPath,
    healthCheckUrl: modelGatewayDefaults.healthCheckUrl,
    requestHeaders: modelGatewayDefaults.requestHeaders,
    timeoutMs: 60000,
  },
  "deepseek-v4-flash": {
    connectionMode: "custom-gateway",
    provider: "阿里云百炼",
    endpoint: modelGatewayDefaults.endpoint,
    apiKey: modelGatewayDefaults.apiKey,
    gatewayPath: modelGatewayDefaults.gatewayPath,
    healthCheckUrl: modelGatewayDefaults.healthCheckUrl,
    requestHeaders: modelGatewayDefaults.requestHeaders,
    timeoutMs: 60000,
  },
};

const modelCards: Array<{
  key: ModelRuntimeKey;
  field: keyof Pick<ModelConfig, "sttModel" | "ttsModel" | "conversationModel" | "summaryModel">;
  title: string;
  shortName: string;
  purpose: string;
  icon: typeof Mic;
}> = [
  {
    key: "stt",
    field: "sttModel",
    title: "语音识别 STT",
    shortName: "STT",
    purpose: "把用户说话实时转成文字稿，并把热词校准后的结果交给对话模型。",
    icon: Mic,
  },
  {
    key: "tts",
    field: "ttsModel",
    title: "语音输出 TTS",
    shortName: "TTS",
    purpose: "把 AI 生成的文字回复合成为语音，负责音色、语速、音调和播放格式。",
    icon: Volume2,
  },
  {
    key: "conversation",
    field: "conversationModel",
    title: "对话模型",
    shortName: "LLM",
    purpose: "读取角色、场景、材料摘要和用户语音文字稿，生成追问、回答或访谈推进。",
    icon: Bot,
  },
  {
    key: "summary",
    field: "summaryModel",
    title: "场景报告模型",
    shortName: "Report",
    purpose: "会话结束后按场景生成报告：面试评价、访谈确认、方案 ToDo 或汇报认可。",
    icon: FileText,
  },
];

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      <div className="mt-2">{children}</div>
    </label>
  );
}

export default function Settings() {
  const { modelConfig, modelRuntimeConfigs, updateModelConfig, updateModelRuntimeConfig, hotwords, addHotword, removeHotword } = useAppStore();
  const [activeModel, setActiveModel] = useState<ModelRuntimeKey | null>(null);
  const [term, setTerm] = useState("");
  const [replacement, setReplacement] = useState("");
  const [category, setCategory] = useState<HotwordCategory>("专业术语");
  const activeMeta = modelCards.find((item) => item.key === activeModel);
  const activeRuntime = activeModel ? modelRuntimeConfigs[activeModel] : null;
  const conversationRuntime = modelRuntimeConfigs.conversation;
  const activeVoicePreset = defaultVoicePresets.find((preset) => preset.id === modelConfig.voicePresetId) ?? defaultVoicePresets[0];

  const updateSelectedModel = (key: ModelRuntimeKey, field: keyof Pick<ModelConfig, "sttModel" | "ttsModel" | "conversationModel" | "summaryModel">, model: string) => {
    const preset = modelRuntimePresets[model];
    updateModelConfig({ [field]: model } as Partial<ModelConfig>);
    updateModelRuntimeConfig(key, { ...(preset ?? {}), model, lastCheckStatus: "未检查" });
  };

  const updateRuntimeParam = (param: string, value: string | number | boolean) => {
    if (!activeModel) {
      return;
    }
    updateModelRuntimeConfig(activeModel, { params: { [param]: value } });
  };

  const updateConversationSearchParam = (param: string, value: string | number | boolean) => {
    updateModelRuntimeConfig("conversation", { params: { [param]: value } });
  };

  const updateVoicePreset = (voicePresetId: string) => {
    const preset = defaultVoicePresets.find((item) => item.id === voicePresetId);

    if (!preset) {
      return;
    }

    updateModelConfig({ voicePresetId });
    updateModelRuntimeConfig("tts", {
      params: {
        voicePresetId,
        voiceName: preset.name,
        voice: preset.voiceType,
        voiceLicense: preset.licenseNote,
      },
    });
  };

  const checkRuntimeConnection = () => {
    if (!activeModel || !activeRuntime) {
      return;
    }

    const requiredFieldsReady = Boolean(activeRuntime.endpoint.trim() && activeRuntime.gatewayPath.trim());
    let headersReady = true;

    if (activeRuntime.requestHeaders.trim()) {
      try {
        JSON.parse(activeRuntime.requestHeaders);
      } catch {
        headersReady = false;
      }
    }

    updateModelRuntimeConfig(activeModel, {
      lastCheckStatus: requiredFieldsReady && headersReady ? "连接正常" : "检查失败",
    });
  };

  const submitHotword = (event: FormEvent) => {
    event.preventDefault();
    addHotword({ term, replacement, category });
    setTerm("");
    setReplacement("");
  };

  return (
    <AppFrame>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="rounded-[24px] border border-stone-300/80 bg-parchment/90 p-5 shadow-[0_18px_60px_rgba(70,49,31,0.08)] sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-stone-300/80 pb-5">
            <div>
              <p className="text-[11px] font-medium text-stone-500">Settings</p>
              <h2 className="mt-2 text-2xl font-semibold text-ink sm:text-3xl">模型配置</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">只展示当前已经配置并用于本机链路的模型：豆包语音负责听和说，deepseek-v4-flash 负责实时对话，qwen3.6-plus 负责场景报告。</p>
            </div>
            <Settings2 className="size-6 text-clay" />
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {modelCards.map((card) => {
              const Icon = card.icon;

              return (
                <article key={card.key} className="rounded-[22px] border border-stone-300/80 bg-white/55 p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#2f2a24] text-[#fffaf3]">
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold text-ink">{card.title}</h3>
                        <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-medium text-stone-600">{card.shortName}</span>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-stone-600">{card.purpose}</p>
                    </div>
                  </div>
                  <select
                    value={modelConfig[card.field]}
                    aria-label={`${card.title}模型`}
                    onChange={(event) => updateSelectedModel(card.key, card.field, event.target.value)}
                    className="mt-4 h-11 w-full rounded-2xl border border-stone-300 bg-white/80 px-3 text-sm text-stone-800 outline-none transition focus:border-[#2f2a24] focus:bg-white"
                  >
                    {modelOptions[card.field].map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p className="truncate text-xs text-stone-500">{modelRuntimeConfigs[card.key].provider} · {modelRuntimeConfigs[card.key].endpoint}</p>
                    <button
                      type="button"
                      onClick={() => setActiveModel(card.key)}
                      className="shrink-0 rounded-full bg-[#2f2a24] px-3 py-2 text-xs font-medium text-[#fffaf3] transition hover:bg-[#473f36]"
                    >
                      配置{card.title}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-7 grid gap-4 rounded-[22px] border border-stone-300/80 bg-white/50 p-4 md:grid-cols-2">
            <label className="md:col-span-2">
              <span className="flex items-center gap-2 text-sm font-medium text-stone-700">
                <Volume2 className="size-4" />
                默认语音音色
              </span>
              <select
                value={modelConfig.voicePresetId}
                aria-label="默认语音音色"
                onChange={(event) => updateVoicePreset(event.target.value)}
                className="mt-3 h-11 w-full rounded-2xl border border-stone-300 bg-white/80 px-3 text-sm text-stone-800 outline-none transition focus:border-[#2f2a24] focus:bg-white"
              >
                {defaultVoicePresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name} · {preset.scene}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs leading-5 text-stone-500">{activeVoicePreset.provider} · {activeVoicePreset.voiceType} · {activeVoicePreset.licenseNote}</p>
            </label>
            <label>
              <span className="flex items-center gap-2 text-sm font-medium text-stone-700">
                <Volume2 className="size-4" />
                TTS 语速：{modelConfig.voiceSpeed.toFixed(1)}x
              </span>
              <input
                type="range"
                min="0.7"
                max="1.4"
                step="0.1"
                value={modelConfig.voiceSpeed}
                onChange={(event) => {
                  const voiceSpeed = Number(event.target.value);
                  updateModelConfig({ voiceSpeed });
                  updateModelRuntimeConfig("tts", { params: { speed: voiceSpeed } });
                }}
                className="mt-4 w-full accent-[#2f2a24]"
              />
            </label>
            <label>
              <span className="flex items-center gap-2 text-sm font-medium text-stone-700">
                <SlidersHorizontal className="size-4" />
                TTS 音调：{modelConfig.voicePitch > 0 ? "+" : ""}{modelConfig.voicePitch}
              </span>
              <input
                type="range"
                min="-3"
                max="3"
                step="1"
                value={modelConfig.voicePitch}
                onChange={(event) => {
                  const voicePitch = Number(event.target.value);
                  updateModelConfig({ voicePitch });
                  updateModelRuntimeConfig("tts", { params: { pitch: voicePitch } });
                }}
                className="mt-4 w-full accent-[#2f2a24]"
              />
            </label>
          </div>

          <section className="mt-5 rounded-[22px] border border-stone-300/80 bg-white/55 p-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[11px] font-medium text-stone-500">
                  <Search className="size-4" />
                  Web Search
                </p>
                <h3 className="mt-2 text-xl font-semibold text-ink">联网搜索增强</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">访谈和头脑风暴可使用 SearXNG 补充公开知识。</p>
                <p className="mt-1 text-xs leading-5 text-stone-500">搜索只发送本轮问题和文件名，不发送上传材料正文。</p>
              </div>
              <label className="flex shrink-0 items-center gap-2 rounded-full border border-stone-300 bg-white/75 px-3 py-2 text-sm font-medium text-stone-700">
                <input
                  type="checkbox"
                  aria-label="开启联网搜索增强"
                  checked={Boolean(conversationRuntime.params.webSearchEnabled)}
                  onChange={(event) => updateConversationSearchParam("webSearchEnabled", event.target.checked)}
                  className="size-4 accent-[#2f2a24]"
                />
                {conversationRuntime.params.webSearchEnabled ? "已开启" : "未开启"}
              </label>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <Field label="搜索服务">
                <select
                  value={String(conversationRuntime.params.webSearchProvider || "SearXNG")}
                  aria-label="搜索服务"
                  onChange={(event) => updateConversationSearchParam("webSearchProvider", event.target.value)}
                  className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                >
                  <option value="SearXNG">SearXNG</option>
                </select>
              </Field>
              <Field label="搜索服务地址">
                <input
                  value={String(conversationRuntime.params.webSearchEndpoint || "")}
                  aria-label="搜索服务地址"
                  onChange={(event) => updateConversationSearchParam("webSearchEndpoint", event.target.value)}
                  className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                />
              </Field>
              <Field label="每轮最多来源">
                <input
                  type="number"
                  min="1"
                  max="8"
                  value={Number(conversationRuntime.params.webSearchMaxResults || 4)}
                  aria-label="每轮最多来源"
                  onChange={(event) => updateConversationSearchParam("webSearchMaxResults", Number(event.target.value))}
                  className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                />
              </Field>
            </div>
          </section>
        </section>

        <aside className="rounded-[24px] border border-stone-300/80 bg-parchment/90 p-5 shadow-[0_18px_60px_rgba(70,49,31,0.08)] sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-stone-500">Hotwords</p>
              <h2 className="mt-2 text-2xl font-semibold text-ink">热词校准</h2>
            </div>
            <Mic className="size-6 text-clay" />
          </div>

          <form onSubmit={submitHotword} className="mt-5 space-y-3">
            <input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="输入人名、公司名或专业词"
              aria-label="热词"
              className="h-12 w-full rounded-2xl border border-stone-300 bg-white/70 px-4 text-sm text-stone-800 outline-none transition placeholder:text-stone-400 focus:border-[#2f2a24] focus:bg-white"
            />
            <div className="grid grid-cols-[1fr_1fr] gap-2">
              <select
                value={category}
                aria-label="热词分类"
                onChange={(event) => setCategory(event.target.value as HotwordCategory)}
                className="h-11 rounded-2xl border border-stone-300 bg-white/70 px-3 text-sm text-stone-800 outline-none focus:border-[#2f2a24]"
              >
                {hotwordCategories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <input
                value={replacement}
                onChange={(event) => setReplacement(event.target.value)}
                placeholder="可选替换词"
                aria-label="替换词"
                className="h-11 rounded-2xl border border-stone-300 bg-white/70 px-3 text-sm text-stone-800 outline-none placeholder:text-stone-400 focus:border-[#2f2a24]"
              />
            </div>
            <button
              type="submit"
              disabled={!term.trim()}
              className={cn(
                "inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-medium transition",
                term.trim() ? "bg-[#2f2a24] text-[#fffaf3] hover:bg-[#473f36]" : "cursor-not-allowed bg-stone-200 text-stone-500",
              )}
            >
              <Plus className="size-4" />
              添加热词
            </button>
          </form>

          <div className="mt-5 space-y-2">
            {hotwords.map((hotword) => (
              <div key={hotword.id} className="flex items-center justify-between gap-3 rounded-2xl border border-stone-300/80 bg-white/55 px-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{hotword.term}</p>
                  <p className="mt-1 text-xs text-stone-500">
                    {hotword.category}
                    {hotword.replacement ? ` -> ${hotword.replacement}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`删除热词${hotword.term}`}
                  onClick={() => removeHotword(hotword.id)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full border border-stone-300 bg-white/70 text-stone-500 transition hover:border-red-300 hover:text-red-700"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {activeMeta && activeRuntime ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-3 sm:items-center">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="model-config-title"
            className="max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-[28px] border border-stone-300 bg-parchment p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-300/80 pb-4">
              <div>
                <p className="text-[11px] font-medium text-stone-500">Runtime Config</p>
                <h3 id="model-config-title" className="mt-2 text-2xl font-semibold text-ink">配置{activeMeta.title}</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">{activeMeta.purpose}</p>
              </div>
              <button
                type="button"
                aria-label="关闭配置弹窗"
                onClick={() => setActiveModel(null)}
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-stone-300 bg-white/70 text-stone-600 hover:bg-white hover:text-ink"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="mt-5 rounded-[22px] border border-stone-300/80 bg-white/45 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-ink">接入方式</h4>
	                  <p className="mt-1 text-xs leading-5 text-stone-500">当前只保留已配置模型。对话与场景报告走 OpenAI 兼容模型网关，语音走豆包语音服务；API Key 不会写入仓库。</p>
                </div>
                <span className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium",
                  activeRuntime.lastCheckStatus === "连接正常"
                    ? "bg-emerald-50 text-emerald-700"
                    : activeRuntime.lastCheckStatus === "检查失败"
                      ? "bg-red-50 text-red-700"
                      : "bg-stone-100 text-stone-600",
                )}>
                  {activeRuntime.lastCheckStatus ?? "未检查"}
                </span>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Field label="接入方式">
                  <select
                    value={activeRuntime.connectionMode}
                    aria-label="接入方式"
                    onChange={(event) => updateModelRuntimeConfig(activeMeta.key, { connectionMode: event.target.value as ModelConnectionMode, lastCheckStatus: "未检查" })}
                    className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                  >
	                    <option value="builtin">已配置服务</option>
                    <option value="custom-gateway">自定义模型网关</option>
                  </select>
                </Field>
                <Field label="服务商">
                  <input
                    value={activeRuntime.provider}
                    aria-label="服务商"
                    onChange={(event) => updateModelRuntimeConfig(activeMeta.key, { provider: event.target.value, lastCheckStatus: "未检查" })}
                    className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                  />
                </Field>
                <Field label="模型名称">
                  <input
                    value={activeRuntime.model}
                    aria-label="模型名称"
                    onChange={(event) => {
                      const model = event.target.value;
                      updateModelRuntimeConfig(activeMeta.key, { model, lastCheckStatus: "未检查" });
                      updateModelConfig({ [activeMeta.field]: model } as Partial<ModelConfig>);
                    }}
                    className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                  />
                </Field>
                <Field label="Base URL / 网关地址">
                  <input
                    value={activeRuntime.endpoint}
                    aria-label="Base URL / 网关地址"
                    onChange={(event) => updateModelRuntimeConfig(activeMeta.key, { endpoint: event.target.value, lastCheckStatus: "未检查" })}
                    className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                  />
                </Field>
                <Field label="请求路径">
                  <input
                    value={activeRuntime.gatewayPath}
                    aria-label="请求路径"
                    onChange={(event) => updateModelRuntimeConfig(activeMeta.key, { gatewayPath: event.target.value, lastCheckStatus: "未检查" })}
                    className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                  />
                </Field>
                <Field label="健康检查地址">
                  <input
                    value={activeRuntime.healthCheckUrl}
                    aria-label="健康检查地址"
                    onChange={(event) => updateModelRuntimeConfig(activeMeta.key, { healthCheckUrl: event.target.value, lastCheckStatus: "未检查" })}
                    className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                  />
                </Field>
                <Field label="API Key">
                  <input
                    value={activeRuntime.apiKey}
                    aria-label="API Key"
                    type="password"
                    placeholder="运行时由后端环境变量注入更安全"
                    onChange={(event) => updateModelRuntimeConfig(activeMeta.key, { apiKey: event.target.value, lastCheckStatus: "未检查" })}
                    className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none placeholder:text-stone-400 focus:border-[#2f2a24]"
                  />
                </Field>
                <Field label="超时毫秒">
                  <input
                    type="number"
                    value={activeRuntime.timeoutMs}
                    aria-label="超时毫秒"
                    onChange={(event) => updateModelRuntimeConfig(activeMeta.key, { timeoutMs: Number(event.target.value), lastCheckStatus: "未检查" })}
                    className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]"
                  />
                </Field>
                <label className="block md:col-span-2">
                  <span className="text-sm font-medium text-stone-700">请求头 JSON</span>
                  <textarea
                    value={activeRuntime.requestHeaders}
                    aria-label="请求头 JSON"
                    rows={3}
                    onChange={(event) => updateModelRuntimeConfig(activeMeta.key, { requestHeaders: event.target.value, lastCheckStatus: "未检查" })}
                    className="mt-2 w-full resize-none rounded-2xl border border-stone-300 bg-white/75 px-3 py-3 font-mono text-xs leading-5 outline-none focus:border-[#2f2a24]"
                  />
                </label>
                <button
                  type="button"
                  onClick={checkRuntimeConnection}
                  className="md:col-span-2 rounded-full border border-stone-300 bg-white/75 px-4 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-white"
                >
                  连接检查
                </button>
              </div>
            </div>

            <div className="mt-5 rounded-[22px] border border-stone-300/80 bg-white/55 p-4">
              <h4 className="text-sm font-semibold text-ink">参数</h4>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {activeMeta.key === "stt" ? (
                  <>
                    <Field label="识别语言">
                      <input value={String(activeRuntime.params.language)} aria-label="识别语言" onChange={(event) => updateRuntimeParam("language", event.target.value)} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]" />
                    </Field>
                    <Field label="静音断句毫秒">
                      <input type="number" value={Number(activeRuntime.params.vadSilenceMs)} aria-label="静音断句毫秒" onChange={(event) => updateRuntimeParam("vadSilenceMs", Number(event.target.value))} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]" />
                    </Field>
                    <label className="flex items-center gap-2 text-sm text-stone-700">
                      <input type="checkbox" checked={Boolean(activeRuntime.params.enableHotwords)} onChange={(event) => updateRuntimeParam("enableHotwords", event.target.checked)} className="size-4 accent-[#2f2a24]" />
                      启用热词增强
                    </label>
                    <label className="flex items-center gap-2 text-sm text-stone-700">
                      <input type="checkbox" checked={Boolean(activeRuntime.params.punctuation)} onChange={(event) => updateRuntimeParam("punctuation", event.target.checked)} className="size-4 accent-[#2f2a24]" />
                      自动标点
                    </label>
                    <label className="flex items-center gap-2 text-sm text-stone-700">
                      <input type="checkbox" checked={Boolean(activeRuntime.params.enableStreaming)} onChange={(event) => updateRuntimeParam("enableStreaming", event.target.checked)} className="size-4 accent-[#2f2a24]" />
                      流式识别
                    </label>
                  </>
                ) : null}

                {activeMeta.key === "tts" ? (
                  <>
                    <Field label="内置音色">
                      <select value={modelConfig.voicePresetId} aria-label="内置音色" onChange={(event) => updateVoicePreset(event.target.value)} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]">
                        {defaultVoicePresets.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.name} · {preset.voiceType}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="音色 ID">
                      <input value={String(activeRuntime.params.voice)} aria-label="音色 ID" onChange={(event) => updateRuntimeParam("voice", event.target.value)} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]" />
                    </Field>
                    <Field label="音频格式">
                      <select value={String(activeRuntime.params.format)} aria-label="音频格式" onChange={(event) => updateRuntimeParam("format", event.target.value)} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]">
                        <option value="mp3">mp3</option>
                        <option value="wav">wav</option>
                        <option value="opus">opus</option>
                      </select>
                    </Field>
                    <Field label={`语速 ${Number(activeRuntime.params.speed).toFixed(1)}x`}>
                      <input type="range" min="0.7" max="1.4" step="0.1" value={Number(activeRuntime.params.speed)} aria-label="弹窗语速" onChange={(event) => updateRuntimeParam("speed", Number(event.target.value))} className="w-full accent-[#2f2a24]" />
                    </Field>
                    <Field label={`音调 ${Number(activeRuntime.params.pitch)}`}>
                      <input type="range" min="-3" max="3" step="1" value={Number(activeRuntime.params.pitch)} aria-label="弹窗音调" onChange={(event) => updateRuntimeParam("pitch", Number(event.target.value))} className="w-full accent-[#2f2a24]" />
                    </Field>
                    <label className="flex items-center gap-2 text-sm text-stone-700">
                      <input type="checkbox" checked={Boolean(activeRuntime.params.streaming)} onChange={(event) => updateRuntimeParam("streaming", event.target.checked)} className="size-4 accent-[#2f2a24]" />
                      流式播放
                    </label>
                    <Field label="采样率">
                      <input type="number" value={Number(activeRuntime.params.sampleRate)} aria-label="TTS 采样率" onChange={(event) => updateRuntimeParam("sampleRate", Number(event.target.value))} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]" />
                    </Field>
                  </>
                ) : null}

                {activeMeta.key === "conversation" ? (
                  <>
                    <label className="flex items-center gap-2 rounded-2xl border border-stone-300/80 bg-white/55 px-3 py-3 text-sm text-stone-700 md:col-span-2">
                      <input type="checkbox" checked={Boolean(activeRuntime.params.webSearchEnabled)} onChange={(event) => updateRuntimeParam("webSearchEnabled", event.target.checked)} className="size-4 accent-[#2f2a24]" />
                      访谈场景启用联网增强
                    </label>
                    <Field label="联网搜索服务">
                      <select value={String(activeRuntime.params.webSearchProvider)} aria-label="联网搜索服务" onChange={(event) => updateRuntimeParam("webSearchProvider", event.target.value)} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]">
                        <option value="SearXNG">SearXNG</option>
                      </select>
                    </Field>
                    <Field label="SearXNG 地址">
                      <input value={String(activeRuntime.params.webSearchEndpoint)} aria-label="SearXNG 地址" onChange={(event) => updateRuntimeParam("webSearchEndpoint", event.target.value)} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]" />
                    </Field>
                    <Field label="搜索结果数">
                      <input type="number" min="1" max="8" value={Number(activeRuntime.params.webSearchMaxResults)} aria-label="搜索结果数" onChange={(event) => updateRuntimeParam("webSearchMaxResults", Number(event.target.value))} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]" />
                    </Field>
                    <Field label={`温度 ${Number(activeRuntime.params.temperature).toFixed(1)}`}>
                      <input type="range" min="0" max="1.2" step="0.1" value={Number(activeRuntime.params.temperature)} aria-label="温度" onChange={(event) => updateRuntimeParam("temperature", Number(event.target.value))} className="w-full accent-[#2f2a24]" />
                    </Field>
                    <Field label={`Top P ${Number(activeRuntime.params.topP).toFixed(1)}`}>
                      <input type="range" min="0.1" max="1" step="0.1" value={Number(activeRuntime.params.topP)} aria-label="Top P" onChange={(event) => updateRuntimeParam("topP", Number(event.target.value))} className="w-full accent-[#2f2a24]" />
                    </Field>
                    <Field label="最大输出 Token">
                      <input type="number" value={Number(activeRuntime.params.maxTokens)} aria-label="最大输出 Token" onChange={(event) => updateRuntimeParam("maxTokens", Number(event.target.value))} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]" />
                    </Field>
                    <label className="block md:col-span-2">
                      <span className="text-sm font-medium text-stone-700">系统提示词</span>
                      <textarea value={String(activeRuntime.params.systemPrompt)} aria-label="系统提示词" rows={4} onChange={(event) => updateRuntimeParam("systemPrompt", event.target.value)} className="mt-2 w-full resize-none rounded-2xl border border-stone-300 bg-white/75 px-3 py-3 text-sm leading-6 outline-none focus:border-[#2f2a24]" />
                    </label>
                  </>
                ) : null}

                {activeMeta.key === "summary" ? (
                  <>
                    <Field label="报告格式">
                      <select value={String(activeRuntime.params.format)} aria-label="报告格式" onChange={(event) => updateRuntimeParam("format", event.target.value)} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]">
                        <option value="按场景输出专属报告">按场景输出专属报告</option>
                        <option value="结构化 Markdown">结构化 Markdown</option>
                        <option value="JSON">JSON</option>
                        <option value="AI 面试评价报告">AI 面试评价报告</option>
                        <option value="AI 访谈报告">AI 访谈报告</option>
                        <option value="AI 汇报方案结论报告">AI 汇报方案结论报告</option>
                        <option value="AI 产品风暴结论报告">AI 产品风暴结论报告</option>
                      </select>
                    </Field>
	                    <Field label={`温度 ${Number(activeRuntime.params.temperature).toFixed(1)}`}>
	                      <input type="range" min="0" max="0.8" step="0.1" value={Number(activeRuntime.params.temperature)} aria-label="场景报告温度" onChange={(event) => updateRuntimeParam("temperature", Number(event.target.value))} className="w-full accent-[#2f2a24]" />
	                    </Field>
	                    <Field label="最大输出 Token">
	                      <input type="number" value={Number(activeRuntime.params.maxTokens)} aria-label="场景报告最大输出 Token" onChange={(event) => updateRuntimeParam("maxTokens", Number(event.target.value))} className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 px-3 text-sm outline-none focus:border-[#2f2a24]" />
	                    </Field>
                    <label className="flex items-center gap-2 text-sm text-stone-700">
                      <input type="checkbox" checked={Boolean(activeRuntime.params.includeActions)} onChange={(event) => updateRuntimeParam("includeActions", event.target.checked)} className="size-4 accent-[#2f2a24]" />
                      输出行动项
                    </label>
                    <label className="flex items-center gap-2 text-sm text-stone-700">
                      <input type="checkbox" checked={Boolean(activeRuntime.params.includeRisks)} onChange={(event) => updateRuntimeParam("includeRisks", event.target.checked)} className="size-4 accent-[#2f2a24]" />
                      输出风险点
                    </label>
                  </>
                ) : null}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setActiveModel(null)} className="rounded-full border border-stone-300 bg-white/70 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-white">
                保存配置
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </AppFrame>
  );
}

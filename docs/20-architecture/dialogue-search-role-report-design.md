# MirrorTalk 对话上下文、联网搜索、角色注入与报告生成 V3 设计方案

本文档根据第二轮评审意见修订。V3 的重点不是继续补概念，而是把“后端权威状态、上下文管理、实时语音状态机、服务端报告、安全合规”定义到工程可拆解的层级。

## 1. V3 修订摘要

### 1.1 本轮评审问题与修改

| 评审问题 | V3 修改 |
| --- | --- |
| V2 架构方向正确但机制不深 | 增加数据模型、上下文服务实现、语音状态机、异步搜索、报告任务、安全 checklist |
| Context → Search 同步阻塞可能拉高 TTFT | 搜索改为 ASR final 后异步预取，LLM 最多等待短窗口，晚到结果进入下一轮或二段补充 |
| rolling summary 触发规则缺失 | 定义按轮次、token 阈值、场景结束、报告生成前四类触发 |
| retrieval trace 格式不清楚 | 增加 `retrieval_trace` JSON schema，支持报告证据引用和调试 |
| 上下文预算魔法数字未根治 | 增加 `context_budget` 配置结构，按模型窗口比例切换 |
| TTS/ASR 健壮性仍不够 | 增加状态机、事件表、异常分支、场景 endpointing 参数和提交条件 |
| 安全合规仍像问题清单 | 增加文件、数据、搜索、审计、删除、密钥的最低实现要求 |
| 数据模型缺失 | 增加 ER 图、核心表结构、状态枚举和 ID 规则 |

### 1.2 V3 设计原则

- 前端只负责体验，后端负责状态、智能、存储、审计。
- 所有可追溯对象必须有服务端稳定 ID。
- 上下文不是 prompt 字符串，而是可持久化、可回放、可比较的 `context_snapshot`。
- 搜索不阻塞首轮回复；只有在短等待窗口内返回的结果进入本轮。
- 语音链路按状态机实现，不允许散落在按钮回调和 timer 里。
- 报告由后端异步生成；前端只渲染 `ReportArtifact`。
- 失败必须有状态、原因、重试策略和用户可见反馈。

## 2. 目标架构

### 2.1 服务分层

```mermaid
flowchart TD
  FE["Web / Mobile Frontend"] --> API["API Gateway"]

  API --> Auth["Auth Service"]
  API --> Role["Role Service"]
  API --> Attachment["Attachment Service"]
  API --> Conversation["Conversation Service"]
  API --> Speech["Speech Orchestrator"]
  API --> Report["Report Service"]

  Attachment --> Parser["Parser Worker Pool"]
  Parser --> ObjectStore["Object Storage"]
  Parser --> DB["PostgreSQL"]
  Parser --> Index["Fulltext / Vector Index"]

  Speech --> ASR["Doubao ASR"]
  Speech --> TTS["Doubao TTS"]
  Speech --> DB

  Conversation --> Context["Context Service"]
  Context --> Retriever["Retrieval Service"]
  Retriever --> Index
  Context --> Search["Search Service"]
  Search --> SearXNG["SearXNG / Search API"]
  Context --> LLM["Dialogue Model Gateway"]

  Report --> ReportLLM["Report Model Gateway"]
  Report --> DB
  Conversation --> DB
  Role --> DB
  Auth --> DB
```

### 2.2 前后端职责边界

| 模块 | 前端职责 | 后端职责 |
| --- | --- | --- |
| 登录 | 表单、验证码输入、会话态展示 | 认证、session、用户隔离 |
| 材料 | 上传、进度、预览、错误提示 | 存储、扫描、解析、chunk、摘要、索引 |
| 对话 | 录音、字幕、状态展示、打断按钮 | turns 持久化、上下文构建、模型调用、上下文快照 |
| 语音 | 麦克风权限、播放控制、UI 状态 | ASR/TTS 编排、失败记录、事件持久化 |
| 搜索 | 开关、配置入口、结果来源提示 | 意图判断、query rewrite、异步预取、结果过滤、trace |
| 角色 | 选择、创建、编辑入口 | 版本、结构化 profile、场景 adapter |
| 报告 | 展示、下载、重新生成按钮 | 骨架生成、模型生成、schema 校验、版本保存 |
| 历史 | 列表、搜索 UI、详情页 | 服务端查询、分页、权限、全文搜索 |

## 3. 服务端数据模型

当前开发版先使用 SQLite 持久化 `conversations`，路径由 `MIRRORTALK_CONVERSATION_DB_PATH` 控制；生产版迁移到 PostgreSQL 后保持同一份实体与接口语义。

### 3.1 ER 图

```mermaid
erDiagram
  users ||--o{ conversations : owns
  users ||--o{ attachments : owns
  users ||--o{ roles : owns
  roles ||--o{ role_versions : has
  role_versions ||--|| role_profiles : parsed_as
  conversations ||--o{ conversation_turns : has
  conversations ||--o{ conversation_attachments : uses
  attachments ||--o{ attachment_chunks : parsed_to
  conversations ||--o{ conversation_context_snapshots : has
  conversation_turns ||--o{ conversation_context_snapshots : triggers
  conversations ||--o{ speech_events : records
  conversations ||--o{ search_events : records
  conversations ||--o{ reports : produces
  reports ||--o{ report_versions : has
```

### 3.2 表结构

#### users

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 用户 ID |
| email | varchar | 邮箱 |
| status | varchar | active / disabled / deleted |
| created_at | timestamp | 创建时间 |
| updated_at | timestamp | 更新时间 |

#### roles

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 角色 ID |
| user_id | uuid | 用户 ID；系统角色可为空或 system |
| source_type | varchar | system / custom / copied_system |
| name | varchar | 角色名 |
| current_version_id | uuid | 当前版本 |
| status | varchar | active / archived / deleted |
| created_at | timestamp | 创建时间 |
| updated_at | timestamp | 更新时间 |

#### role_versions

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 版本 ID |
| role_id | uuid | 角色 ID |
| md_content | text | 原始 MD |
| style | text | 用户填写或解析出的风格 |
| skills | jsonb | 技能标签 |
| version_no | integer | 版本号 |
| created_at | timestamp | 创建时间 |

#### role_profiles

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | profile ID |
| role_version_id | uuid | 角色版本 |
| identity | varchar | 身份名称 |
| domains | jsonb | 知识领域 |
| speaking_style | jsonb | 说话风格 |
| decision_principles | jsonb | 判断原则 |
| forbidden_behaviors | jsonb | 禁止行为 |
| signature_moves | jsonb | 典型动作 |
| knowledge_boundary | text | 知识边界 |
| generated_by | varchar | parser / llm / manual |

#### attachments

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 材料 ID |
| user_id | uuid | 用户 ID |
| original_filename | varchar | 原始文件名 |
| file_type | varchar | pdf / pptx / docx / image / video 等 |
| mime_type | varchar | MIME |
| file_size | bigint | 字节 |
| storage_key | text | 对象存储路径 |
| scan_status | varchar | pending / clean / infected / failed |
| parse_status | varchar | pending / parsing / parsed / failed / unsupported |
| summary_md | text | 文档级摘要 |
| created_at | timestamp | 创建时间 |

#### attachment_chunks

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | chunk ID |
| attachment_id | uuid | 材料 ID |
| chunk_index | integer | 全文顺序 |
| page_index | integer | 页码，可为空 |
| section_title | varchar | 章节/页标题 |
| content_md | text | Markdown 内容 |
| token_count | integer | 估算 token |
| embedding_id | varchar | 向量索引 ID，可为空 |
| checksum | varchar | 内容校验 |

#### conversations

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 会话 ID |
| user_id | uuid | 用户 ID |
| scene_id | varchar | interview / interviewing / briefing / brainstorm |
| role_version_id | uuid | 本轮锁定角色版本 |
| title | varchar | 标题 |
| status | varchar | preparing / running / completed / failed / archived |
| started_at | timestamp | 开始时间 |
| ended_at | timestamp | 结束时间 |

#### conversation_attachments

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| conversation_id | uuid | 会话 ID |
| attachment_id | uuid | 材料 ID |
| label | varchar | 简历 / JD / 汇报材料等 |
| required | boolean | 是否必填 |
| display_order | integer | 展示顺序 |

#### conversation_turns

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | turn ID |
| conversation_id | uuid | 会话 ID |
| turn_index | integer | 轮次顺序 |
| speaker | varchar | user / assistant |
| text | text | 文字稿 |
| audio_url | text | 音频地址，可为空 |
| asr_confidence | numeric | ASR 置信度 |
| tts_status | varchar | none / pending / playing / completed / failed / interrupted |
| committed_at | timestamp | 写入时间 |

#### conversation_context_snapshots

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | snapshot ID |
| conversation_id | uuid | 会话 ID |
| trigger_turn_id | uuid | 触发本次回复的用户 turn |
| role_version_id | uuid | 角色版本 |
| context_budget_json | jsonb | 本轮预算配置与实际使用 |
| rolling_summary_md | text | 长期摘要 |
| recent_turn_ids | jsonb | 近期 turn ID |
| selected_chunk_ids | jsonb | 被召回 chunk ID |
| retrieval_trace_json | jsonb | 检索轨迹 |
| search_event_ids | jsonb | 搜索事件 |
| rendered_prompt_md | text | 实际渲染 prompt，可加密或仅开发环境保留 |
| created_at | timestamp | 创建时间 |

#### search_events

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 搜索事件 ID |
| conversation_id | uuid | 会话 ID |
| trigger_turn_id | uuid | 触发 turn |
| search_intent | varchar | fact_lookup / background_enrich / no_search |
| rewritten_queries | jsonb | 重写后的 query |
| provider | varchar | SearXNG / Search API |
| status | varchar | pending / completed / timeout / failed / skipped |
| results_json | jsonb | 标题、URL、摘要，不保存完整网页 |
| latency_ms | integer | 耗时 |

#### speech_events

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 语音事件 ID |
| conversation_id | uuid | 会话 ID |
| turn_id | uuid | 关联 turn，可为空 |
| event_type | varchar | mic_on / asr_partial / asr_final / tts_start / tts_end / interrupt / error |
| payload_json | jsonb | 状态、错误码、时长、置信度 |
| created_at | timestamp | 事件时间 |

#### reports / report_versions

| 表 | 关键字段 |
| --- | --- |
| reports | id, conversation_id, user_id, scene_id, current_version_id, status, created_at |
| report_versions | id, report_id, version_no, status, schema_json, html_storage_key, error_code, error_message, generated_by, created_at |

### 3.3 状态枚举

| 对象 | 状态 |
| --- | --- |
| conversation | preparing / running / completed / failed / archived |
| attachment parse | pending / parsing / parsed / failed / unsupported |
| speech turn | listening / capturing / endpointing / thinking / speaking / interrupted / failed |
| report | draft / generating / completed / failed_timeout / failed_schema / failed_validation / blocked_material_pending |
| search | skipped / pending / completed / timeout / failed |

### 3.4 稳定 ID 与证据快照

服务端负责生成稳定 ID，前端生成的临时 ID 不进入正式证据链。

| 对象 | ID 前缀 | 证据引用规则 |
| --- | --- | --- |
| conversation | `conv_` | 历史、报告、导出根对象 |
| turn | `turn_` | 报告引用用户/角色发言；同时保留 `turn_index` |
| attachment | `att_` | 只引用文件名、类型、版本，不引用本地路径 |
| chunk | `chunk_` | 由 attachment + checksum + chunk_index 生成或绑定 |
| context snapshot | `ctx_` | 冻结本轮 prompt 使用的 turns、chunks、search events |
| search event | `search_` | 引用 query、URL、摘要、时间，不引用完整网页 |
| report version | `rptv_` | 每次重新生成报告生成新版本 |

报告生成必须读取会话结束时的 snapshot，而不是重新扫描当前材料状态。这样即使用户后来删除或替换材料，历史报告仍能解释“当时模型依据了什么”。

### 3.5 localStorage 迁移策略

localStorage 只允许作为旧版本数据迁移入口和非敏感 UI 草稿，不再作为生产数据源。

迁移流程：

1. 用户登录后前端检查 `mirrortalk.conversationRecords.v1`。
2. 如果存在旧记录，调用 `POST /api/migrations/local-conversations`。
3. 请求体只包含旧 conversation、turns、report metadata、文件名和用户输入文本；不上传明文 API Key，不上传本地文件路径。
4. 后端按 `client_record_id` 去重，创建 conversations、turns、reports draft。
5. 对旧附件只生成 `attachment_stub`，状态为 `missing_source`，提示用户重新上传原文件后才能预览或作为材料上下文。
6. 迁移成功后前端写入 `mirrortalk.migration.v2.completed=true`，旧 localStorage 可由用户确认后清理。

迁移失败处理：

| 失败 | 处理 |
| --- | --- |
| 单条记录损坏 | 跳过该条，返回可读错误列表 |
| 服务端超时 | 保留本地数据，下次登录继续迁移 |
| 用户取消 | 不删除本地数据 |
| 账号不匹配 | 拒绝迁移，要求用户确认历史来源 |

## 4. 上下文服务设计

### 4.1 Context Snapshot 生成时机

每轮用户 turn 写入后，Conversation Service 创建 context snapshot：

```text
ASR final
→ 写入 conversation_turns(user)
→ 触发 async search prefetch
→ Context Service 构建 snapshot
→ 调用 Dialogue Model
→ 写入 conversation_turns(assistant)
```

### 4.2 rolling summary 触发规则

rolling summary 是持久化对话记忆，不由前端生成。

触发条件：

| 触发 | 条件 | 行为 |
| --- | --- | --- |
| 轮次触发 | 每新增 6 个 user turns | 将更早 turn 压缩进 summary |
| token 触发 | recent_turns 超过预算的 80% | 压缩最老的 30-50% turns |
| 场景阶段触发 | 汇报翻页、面试题切换、访谈主题切换 | 追加阶段小结 |
| 报告前触发 | 用户结束会话 | 生成 report_summary_md 供报告模型使用 |

summary 输出结构：

```md
## 已确认事实
- ...

## 用户本轮立场/需求
- ...

## 角色已表达观点
- ...

## 未解决问题
- ...

## 下一轮应避免重复
- ...
```

### 4.3 retrieval trace

retrieval trace 用于调试和报告证据引用。

```json
{
  "trace_id": "rt_01J...",
  "query_source": {
    "turn_id": "turn_01J...",
    "raw_text": "用户本轮文字稿",
    "rewritten_query": "数据治理平台 资源盘点 绩效评估"
  },
  "candidate_chunks": [
    {
      "chunk_id": "chunk_01J...",
      "attachment_id": "att_01J...",
      "score_keyword": 0.72,
      "score_vector": 0.81,
      "score_scene_boost": 0.15,
      "final_score": 0.88,
      "reason": "命中汇报材料第 3 页资源盘点与绩效评估"
    }
  ],
  "selected_chunk_ids": ["chunk_01J..."],
  "dropped_reasons": [
    { "chunk_id": "chunk_01K...", "reason": "低相关" }
  ]
}
```

### 4.4 context budget 配置

预算不使用硬编码字符数，按模型窗口和比例配置。

```json
{
  "context_budget": {
    "model": "deepseek-v4-flash",
    "model_context_window": 128000,
    "system_prompt_ratio": 0.10,
    "role_profile_ratio": 0.08,
    "rolling_summary_ratio": 0.10,
    "recent_turns_ratio": 0.25,
    "material_chunks_ratio": 0.30,
    "search_results_ratio": 0.10,
    "reserved_for_output_ratio": 0.07,
    "max_recent_turns": 8,
    "max_material_chunks": 12,
    "max_search_results": 4
  }
}
```

约束：

- 所有 ratio 总和必须小于等于 1.0。
- 切换模型时优先改 `model_context_window`。
- 如果模型窗口小于 32k，优先减少 search 和 material chunks。
- 本轮输入、场景身份、用户权限规则不可裁剪。

### 4.5 Chunk 召回策略

MVP：

- PostgreSQL full-text / trigram 检索。
- 场景加权：面试优先简历/JD，汇报优先当前页和相邻页。
- 关键词 query 来自本轮 turn 的轻量重写。

增强：

- embedding 召回 Top 30。
- reranker 选 Top 8-12。
- retrieval trace 写入 context snapshot。

## 5. 搜索服务设计

### 5.1 异步预取

V3 不让搜索成为 TTFT 的硬阻塞。

```mermaid
sequenceDiagram
  participant FE as Frontend
  participant ASR as ASR
  participant Conv as Conversation Service
  participant Search as Search Service
  participant LLM as Dialogue Model

  FE->>ASR: audio stream
  ASR-->>Conv: final transcript
  par Search prefetch
    Conv->>Search: classify + rewrite + search
  and Context build
    Conv->>Conv: build local context
  end
  Conv->>Conv: wait search up to search_max_wait_ms
  alt search returned in window
    Conv->>LLM: prompt with search results
  else search late
    Conv->>LLM: prompt without search results
    Search-->>Conv: save late results for next turn
  end
```

默认参数：

```json
{
  "search_prefetch": {
    "enabled": false,
    "search_max_wait_ms": 800,
    "stream_merge_policy": "before_first_token_only",
    "late_result_policy": "save_for_next_turn",
    "max_queries": 2,
    "max_results": 4
  }
}
```

合并策略：

| 策略 | 行为 | 适用 |
| --- | --- | --- |
| before_first_token_only | 搜索在模型首 token 前返回，则注入本轮；首 token 后不再改写本轮上下文 | 默认，避免回答中途变口径 |
| save_for_next_turn | 搜索晚到后只进入下一轮 snapshot 和报告候选证据 | 稳定性优先 |
| explicit_followup | 搜索晚到且发现强相关事实时，生成“补充信息可用”状态，由用户决定是否追问 | 访谈/头脑风暴增强 |

不采用“模型已经开始播报后强行拼接搜索事实”的默认策略，因为它会造成 TTS 正在说的内容与后续文字不一致。需要低延迟联网模式时，可以在企业版开启 `before_first_token_only` 并把 `search_max_wait_ms` 调到 1200-1500ms。

### 5.2 搜索 query rewrite 与意图判断

输入：

- scene_id
- role profile
- current turn text
- rolling summary
- material titles

输出：

```json
{
  "should_search": true,
  "search_type": "fact_lookup",
  "queries": [
    "公共数据共享 数字政府 AI 应用",
    "一网通办 政务服务 人工智能 改造"
  ],
  "privacy_check": "safe",
  "reason": "用户询问公开政策与行业背景"
}
```

规则：

- 不发送完整对话或完整材料到搜索服务。
- 不把角色名机械加入 query，除非用户问该角色公开观点。
- query 最多 40 个汉字或 12 个英文词。
- 面试、汇报默认关闭；访谈、头脑风暴可开启。

### 5.3 搜索失败策略

| 情况 | 处理 |
| --- | --- |
| 搜索超时 | 标记 timeout，不阻断模型首答 |
| 搜索无结果 | 保存 empty result，不注入假来源 |
| endpoint 配置错误 | 本轮跳过搜索并提示配置异常 |
| 搜索结果晚到 | 进入下一轮 context 或报告引用候选 |
| 结果含低可信来源 | 降权或丢弃 |

## 6. 角色服务设计

### 6.1 Role Profile 结构化

角色 MD 上传或系统角色复制后，后端生成 role profile：

```json
{
  "identity": "乔布斯",
  "domains": ["产品", "设计", "发布", "组织管理"],
  "speaking_style": ["直接", "少解释过程", "先判断后追问"],
  "decision_principles": ["用户体验优先", "少即是多", "端到端负责"],
  "forbidden_behaviors": [
    "不要说自己正在扮演",
    "不要每轮自我介绍",
    "不要输出 AI 免责声明",
    "不要重复上一轮原话"
  ],
  "signature_moves": [
    "压缩到一个关键取舍",
    "追问是否改变真实行为",
    "要求用用户体验或结果证明"
  ],
  "knowledge_boundary": "公开资料、角色 MD、用户材料和搜索结果范围内"
}
```

### 6.2 Scene Adapter

| 场景 | 用户身份 | 角色身份 | adapter 目标 |
| --- | --- | --- | --- |
| 面试 | 候选人 | 面试官 | 追问证据、指标、岗位匹配、反例 |
| 访谈 | 主持人 | 被访谈对象 | 第一人称回答、给观点和边界，不反问主持人 |
| 汇报 | 汇报人 | 领导/客户 | 判断能否拍板、指出异议、给认可条件 |
| 头脑风暴 | 想法发起人 | 产品咨询专家 | 发散、质疑、收敛、给 ToDo |

Prompt 生成顺序：

```text
system base
→ safety rules
→ scene adapter
→ role profile
→ context snapshot
→ current user turn
```

### 6.3 Response Guard

后端生成后进行轻量校验：

| 检查项 | 处理 |
| --- | --- |
| 开头自我介绍 | 删除或要求重写 |
| 中间出现“作为 AI” | 判定失败，重试一次 |
| 访谈结尾反问用户 | 改写为陈述或边界说明 |
| 与上一轮高度相似 | 要求补充新信息 |
| 引用未解析材料 | 标记风险，重试或失败 |

## 7. TTS/ASR 状态机

### 7.1 状态图

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> listening: mic_on
  listening --> capturing: speech_detected
  capturing --> endpointing: silence_or_finish_cue
  endpointing --> thinking: asr_final_committed
  thinking --> speaking: reply_generated_and_tts_ready
  speaking --> listening: tts_completed_and_mic_active
  speaking --> interrupted: user_interrupt_or_barge_in
  interrupted --> listening: resume_mic
  thinking --> failed: model_error_or_timeout
  speaking --> failed: tts_error_or_timeout
  failed --> listening: retry_or_continue
  listening --> ended: end_conversation
```

### 7.2 场景 endpointing 参数

| 场景 | 普通停顿 | 最短字数 | 最大等待 | 结束语气词 |
| --- | --- | --- | --- | --- |
| 面试 | 3-5s | 8-12 | 60-90s | 答完了 / 说完了 |
| 访谈 | 2.5-3s | 6-8 | 45-60s | 问完了 / 就这些 |
| 汇报 | 6-12s | 20-40 | 180-300s | 汇报结束 / 这页讲完了 |
| 头脑风暴 | 3-5s | 8-12 | 60-90s | 先这样 / 说完了 |

### 7.3 异常分支

| 场景 | 行为定义 |
| --- | --- |
| TTS 播放中用户开口 | 开启 barge-in；用户音量连续超过阈值 300-500ms 时停止 TTS，记录 interrupt，切回 capturing |
| ASR 长静音 | 普通场景 1.5s 开始 endpoint 判断；汇报场景按 6-12s；超过最大等待提示是否接话 |
| ASR 返回空结果 | 不写入 turn；提示“没听清，可以再说一遍”；连续 2 次失败显示麦克风/网络检查 |
| TTS 网络失败 | 不播浏览器假声音；保留文字，允许重试 TTS 或关闭播报 |
| 模型流式中断 | 已生成文字标记 partial；未播完的 TTS 停止；用户可重试本轮 |
| 用户点击 X | 停止 ASR、TTS、模型 pending 请求；保存已提交 turn，未完成 assistant turn 标记 interrupted |

### 7.4 speech_events 记录

每个语音关键节点写入：

```json
{
  "event_type": "tts_interrupted",
  "conversation_id": "conv_01J...",
  "turn_id": "turn_01J...",
  "payload": {
    "reason": "barge_in",
    "played_ms": 2300,
    "remaining_text_chars": 87
  },
  "created_at": "2026-05-17T10:00:00+08:00"
}
```

## 8. 报告服务设计

### 8.1 后端生成流程

```text
用户结束对话
→ conversation status = completed
→ 创建 report draft
→ 收集 turns + chunks + context snapshots + search events
→ 生成确定性骨架
→ 调用 qwen3.6-plus 报告模型
→ JSON schema 校验
→ 保存 report_version
→ 前端渲染 HTML/PDF
```

### 8.2 报告 schema

```json
{
  "report_type": "AI 汇报方案结论报告",
  "status": "completed",
  "verdict": "...",
  "summary": "...",
  "metrics": [
    { "label": "满意度", "value": "原则认可", "note": "..." }
  ],
  "sections": [
    {
      "title": "关键异议",
      "items": [
        {
          "text": "...",
          "evidence_refs": [
            { "type": "turn", "id": "turn_01J...", "index": 3 },
            { "type": "chunk", "id": "chunk_01J...", "file_name": "方案.pptx", "page_index": 5 }
          ]
        }
      ]
    }
  ],
  "qa_cards": [
    {
      "question_intent": "...",
      "answer_synthesis": "...",
      "evidence_refs": [
        { "type": "turn", "id": "turn_01J...", "index": 1 }
      ]
    }
  ],
  "actions": ["..."],
  "risks": ["..."]
}
```

### 8.3 失败策略

| 失败类型 | 状态 | 处理 |
| --- | --- | --- |
| 模型超时 | failed_timeout | 自动重试 1 次；仍失败保存失败状态 |
| 非 JSON | failed_schema | 尝试 repair 一次；失败则不生成正式报告 |
| 缺关键字段 | failed_validation | 保留 draft 骨架，禁止标记 completed |
| 用户关闭页面 | generating | 后端继续任务；回历史详情查看状态 |
| 材料解析未完成 | blocked_material_pending | 用户选择等待或仅基于对话生成 |

原则：

- 不生成虚假正式报告。
- draft 可以下载，但必须标注 incomplete。
- completed 报告必须有 schema、证据引用和生成版本。

## 9. 安全与合规基线

### 9.1 文件上传

- MIME 白名单和扩展名白名单双校验。
- 单文件大小限制：默认 50MB，可按租户配置。
- 文件数量限制：单会话默认最多 10 个。
- 文件名清洗，禁止路径穿越。
- 文件先落隔离区，扫描通过后进入解析队列。
- 病毒扫描：ClamAV 或云安全扫描服务。
- LibreOffice / Docling worker 沙箱执行，限制 CPU、内存、时间和网络访问。

### 9.2 数据隐私

- 用户数据按 user_id / tenant_id 隔离。
- 对话、材料、报告默认不用于训练。
- API Key 不入前端、不入 localStorage。
- 敏感配置使用环境变量或密钥服务引用。
- 支持用户删除会话，级联删除 turns、attachments、chunks、reports、search traces。
- 数据留存期限可配置，例如默认 180 天，企业版按合同配置。

### 9.3 搜索合规

- 搜索默认关闭。
- 开启前明确提示会发送重写 query 到外部搜索服务。
- 不发送完整材料、完整对话、邮箱、手机号、身份证号等隐私内容。
- 不缓存原始网页，只保存标题、URL、摘要、时间。
- 报告引用搜索结果必须标注来源。

### 9.4 审计日志

必须记录：

- 文件上传、解析、删除。
- 搜索开启、query rewrite、结果数量。
- 报告生成、下载、删除。
- 模型调用状态和错误码。
- 权限失败和异常访问。

审计日志不得记录：

- 明文 API Key。
- 完整上传文件正文。
- 不必要的完整 prompt，除非开发环境且已脱敏。

## 10. 实施路线

### P0: 生产稳定性底座

1. 服务端存储：conversations / turns / attachments / reports。
2. localStorage 降级为非敏感 UI 草稿。
3. TTS/ASR 状态机、打断、失败、重试。
4. 文件上传安全扫描与解析 worker 隔离。
5. 基础权限、用户隔离、删除链路。

### P1: 智能链路后端化

1. Context Service：rolling summary、budget、retrieval trace、snapshot。
2. Report Service：后端骨架、qwen3.6-plus、JSON schema、版本。
3. Docling 接入 PDF/Office。
4. 稳定 ID 证据引用。

### P2: 体验与质量增强

1. 搜索异步预取 + query rewrite。
2. Role Profile 结构化 + Scene Adapter。
3. Chunk 语义检索 + rerank。
4. 图片 OCR、音视频材料解析。
5. 角色稳定性自动评测。

## 11. V3 结论

V3 将 MirrorTalk 的设计从“能跑的前端闭环”推进到“可生产化的实时语音智能系统”：

- 数据不再依赖浏览器。
- 上下文不再是临时 prompt。
- 搜索不再阻塞首答。
- 角色不再只靠一句 system prompt 和后处理。
- 语音不再靠散落 timer 和按钮状态。
- 报告不再是前端关键词模板。
- 安全合规进入 P0。

下一阶段不建议继续优先打磨报告样式。应先完成 P0 底座，否则对话越长、材料越多、用户越真实，系统越容易出现数据丢失、语音错乱、报告不可追溯和合规风险。

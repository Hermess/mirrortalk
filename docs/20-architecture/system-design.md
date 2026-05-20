# 系统设计文档

## 1. 文档信息

- 文档版本：v1.1-review
- 文档状态：待审核
- 产品名称：觅谈 MirrorTalk
- 目标：把 PRD 转成可实施的模块边界、数据模型、接口、状态机和分阶段技术方案

## 2. 技术基线

- 前端：React + TypeScript + Vite
- 状态管理：Zustand
- 样式：Tailwind CSS，采用 Claude 风格的克制纸感界面
- 后端：FastAPI
- 数据库：PostgreSQL
- 缓存与任务状态：Redis
- 对象存储：兼容 S3 的文件存储
- 实时能力：Phase 3 可先用 HTTP + 轮询，Phase 4 再接 WebSocket/SSE
- AI 能力：STT、LLM、TTS、场景报告模型通过模型适配层接入，默认支持豆包语音与 OpenAI 兼容模型网关

## 3. 总体架构

```text
Client Web/Mobile
  -> Auth Guard
  -> Workbench UI
     -> Scene Module
     -> Role Module
     -> Material Module
     -> Conversation Module
     -> Report Module
     -> Settings Module
  -> FastAPI
     -> Auth Service
     -> Scene Service
     -> Role Service
     -> Attachment Service
     -> Conversation Service
     -> Model Orchestrator
     -> Hotword Service
     -> Report Service
     -> Export Service
  -> Storage
     -> PostgreSQL
     -> Object Storage
     -> Redis
  -> AI Providers
     -> STT
     -> LLM
     -> TTS
```

## 4. 模块职责

### 4.1 Auth Service

- 邮箱验证码发送与校验
- Token 或 Session 生成
- 用户上下文注入
- 登录失效处理

### 4.2 Scene Service

- 提供四类场景配置
- 返回每个场景的必填/可选材料规则
- 计算场景材料就绪状态
- 支持后续扩展自定义场景

### 4.3 Role Service

- 管理系统内置女娲角色模板
- 管理用户自定义角色
- 解析 `.md` 角色文件
- 用户创建角色时必须提供角色名称和 `.md` 文件；系统解析标题、风格、技能点并生成预览
- 生成角色版本快照
- 提供收藏、默认、复制内置角色为个人角色

### 4.4 Attachment Service

- 接收文件或文本材料
- 校验类型、大小、用户权限和所属场景
- 写入对象存储
- 创建解析任务
- 维护 `pending / processing / ready / failed / deleted` 状态
- 输出提取文本、摘要、失败原因和预览信息

### 4.5 Conversation Service

- 创建会话草稿
- 校验场景必填材料是否就绪
- 写入消息
- 绑定角色版本快照和材料快照
- 查询历史会话
- 维护场景对话策略：面试由模型首问，访谈/头脑风暴由用户首问，汇报由用户先讲解材料后模型点评追问

### 4.6 Model Orchestrator

- 组装模型上下文
- 执行 STT、热词校准、LLM 对话、TTS 生成
- 访谈场景可选执行 SearXNG 联网检索，将结构化结果注入模型上下文
- 在语音对话页持续接收用户语音转写结果，自动判断回合边界
- AI 回复生成后先产出 TTS 音频，再把文字稿展示到前端
- 控制超时、重试和降级
- 记录模型调用日志和耗时

### 4.7 Report Service

- 基于会话回合、语音文字稿和材料摘要生成场景报告
- 面试输出面试评价报告，访谈输出访谈报告，头脑风暴输出产品头脑风暴结果报告，汇报输出汇报满意度与期望报告
- 支持首期 16:9 HTML 下载：访谈为闪卡，其余场景为结构化页面，用户可投屏或打印为 PDF
- 支持用户编辑后的版本留存

### 4.8 Export Service

- 生成 Markdown 导出
- P1 扩展 PDF / DOCX
- 记录导出任务、文件路径和生成状态

## 5. 核心状态机

### 5.1 附件状态

```text
pending -> processing -> ready
                    \-> failed -> processing
ready -> deleted
failed -> deleted
```

状态说明：

- `pending`：记录已创建，尚未开始解析
- `processing`：解析任务运行中
- `ready`：摘要和可用文本已生成
- `failed`：解析失败，保留失败原因，可重试
- `deleted`：用户删除，后续上下文不可再引用

### 5.2 会话状态

```text
draft -> ready -> running -> completed
              \-> blocked
running -> failed -> running
```

状态说明：

- `draft`：会话草稿已创建
- `ready`：场景、角色、必填材料均就绪
- `blocked`：缺少必填材料或角色
- `running`：正在对话
- `completed`：用户结束并生成总结
- `failed`：模型或存储异常，可重试

## 6. 数据模型

### 6.1 users

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| email | varchar | 邮箱 |
| status | varchar | active / disabled |
| created_at | timestamp | 创建时间 |

### 6.2 system_roles

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | varchar | 内置角色 ID |
| name | varchar | 角色名称 |
| source_skill | varchar | 来源 skill |
| md_content | text | 内置角色内容 |
| parsed_profile | jsonb | 结构化角色 |
| enabled | boolean | 是否启用 |

### 6.3 roles

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| user_id | uuid | 所属用户 |
| name | varchar | 角色名称 |
| source_type | varchar | custom / copied_system |
| source_role_id | varchar | 来源系统角色，可为空 |
| is_favorite | boolean | 是否收藏 |
| is_default | boolean | 是否默认 |
| current_version_id | uuid | 当前版本 |
| created_at | timestamp | 创建时间 |
| updated_at | timestamp | 更新时间 |

### 6.4 role_versions

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| role_id | uuid | 角色 ID |
| version | integer | 版本号 |
| md_content | text | 原始 MD |
| parsed_profile | jsonb | 解析结果 |
| created_at | timestamp | 创建时间 |

### 6.5 conversations

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| user_id | uuid | 用户 ID |
| scene | varchar | 场景 |
| role_version_id | uuid | 角色版本快照 |
| title | varchar | 标题 |
| status | varchar | draft / ready / running / completed / failed |
| created_at | timestamp | 创建时间 |
| updated_at | timestamp | 更新时间 |

### 6.6 conversation_messages

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| conversation_id | uuid | 会话 ID |
| sender_type | varchar | user / assistant / system |
| content_text | text | 文本 |
| audio_url | text | 音频地址 |
| metadata | jsonb | 模型、耗时、热词替换等信息 |
| created_at | timestamp | 创建时间 |

### 6.7 attachments

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| user_id | uuid | 用户 ID |
| conversation_id | uuid | 会话 ID，可为空 |
| scene | varchar | 场景 |
| label | varchar | 材料标签，如简历、岗位 JD |
| input_type | varchar | file / text |
| file_name | varchar | 原始文件名 |
| file_type | varchar | 文件类型 |
| file_size | integer | 字节数 |
| storage_key | text | 对象存储路径 |
| parse_status | varchar | 解析状态 |
| extracted_text | text | 提取文本 |
| summary_text | text | 摘要 |
| error_message | text | 失败原因 |
| created_at | timestamp | 创建时间 |
| updated_at | timestamp | 更新时间 |

### 6.7.1 material context engine

材料解析和模型上下文不再只使用文件名或一句摘要。系统需要将场景输入和上传材料统一归一为 Markdown，形成可切片、可压缩、可追溯的 `session_memory.md`。

详见：[material-context-engine.md](./material-context-engine.md)

推荐解析分工：

- Docling：PDF / Word / PPT / Excel 等办公文档转结构化 Markdown。
- LibreOffice：只负责 Word / PPT / Excel 的在线 PDF 预览，不作为主要语义解析器。
- PaddleOCR / RapidOCR：图片、扫描件、截图 OCR。
- ffmpeg + 豆包 ASR / faster-whisper：音视频先抽音轨转写，再归一为 Markdown。
- MarkItDown：网页、Markdown、纯文本和轻量 Office 兜底。

模型上下文优先级：

1. 本轮用户输入。
2. 与本轮问题相关的材料 chunk。
3. 本轮会话历史压缩。
4. 角色 MD 与场景规则。

### 6.8 hotwords

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| user_id | uuid | 用户 ID |
| category | varchar | 分类 |
| word | varchar | 热词 |
| replacement | varchar | 替换词，可为空 |
| created_at | timestamp | 创建时间 |

### 6.9 model_configs

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| user_id | uuid | 用户 ID |
| stt_model | varchar | STT 模型 |
| tts_model | varchar | TTS 模型 |
| llm_model | varchar | 对话模型 |
| report_model | varchar | 场景报告模型 |
| connection_mode | varchar | builtin / custom-gateway |
| endpoint | text | Base URL / 网关地址 |
| gateway_path | text | 请求路径 |
| request_headers | jsonb | 请求头模板 |
| timeout_ms | integer | 超时毫秒 |
| voice_preset_id | varchar | 默认 TTS 音色 |
| prompt_templates | jsonb | 用户模板 |
| created_at | timestamp | 创建时间 |
| updated_at | timestamp | 更新时间 |

### 6.10 reports

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| conversation_id | uuid | 会话 ID |
| report_type | varchar | 面试评价 / 访谈确认 / 方案 ToDo / 汇报认可 |
| verdict | text | 报告结论 |
| report_html | text | 可下载 HTML 内容 |
| summary_text | text | 报告摘要 |
| action_items | jsonb | 行动项 |
| risks | jsonb | 风险点 |
| next_steps | jsonb | 后续建议 |
| created_at | timestamp | 创建时间 |

## 7. API 设计

### 7.1 鉴权

- `POST /api/auth/request-code`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

### 7.2 场景

- `GET /api/scenes`
- `GET /api/scenes/{scene}/requirements`

### 7.3 角色

- `GET /api/system-roles`
- `GET /api/roles`
- `POST /api/roles`
- `POST /api/roles/from-system/{system_role_id}`
- `GET /api/roles/{role_id}`
- `PUT /api/roles/{role_id}`
- `POST /api/roles/{role_id}/versions`
- `GET /api/roles/{role_id}/versions`
- `DELETE /api/roles/{role_id}`

### 7.4 材料

- `POST /api/attachments`
- `POST /api/attachments/text`
- `GET /api/attachments`
- `GET /api/attachments/{attachment_id}`
- `POST /api/attachments/{attachment_id}/retry`
- `DELETE /api/attachments/{attachment_id}`

### 7.5 会话与消息

- `POST /api/conversations`
- `GET /api/conversations`
- `GET /api/conversations/{conversation_id}`
- `POST /api/conversations/{conversation_id}/messages`
- `POST /api/conversations/{conversation_id}/complete`

### 7.6 热词与配置

- `GET /api/hotwords`
- `POST /api/hotwords`
- `PUT /api/hotwords/{hotword_id}`
- `DELETE /api/hotwords/{hotword_id}`
- `GET /api/model-config`
- `PUT /api/model-config`

### 7.7 场景报告与导出

- `POST /api/conversations/{conversation_id}/report`
- `GET /api/conversations/{conversation_id}/report`
- `POST /api/conversations/{conversation_id}/exports`
- `GET /api/exports/{export_id}`

### 7.8 模型网关配置

- `GET /api/model-config/runtime`
- `PUT /api/model-config/runtime/{runtime_key}`
- `POST /api/model-config/runtime/{runtime_key}/health-check`

模型网关按 OpenAI 兼容协议接入：

- 对话与报告：`/v1/chat/completions`
- Embedding：`/v1/embeddings`
- Rerank：`/v1/rerank`

前端只展示配置，生产 API Key 应由后端密钥管理服务或环境变量注入。

## 8. 模型上下文组装

上下文顺序建议：

1. 系统安全与输出格式约束
2. 场景任务说明
3. 角色版本快照
4. 必填材料摘要
5. 可选材料摘要
6. 热词与专有名词表
7. 最近 N 轮对话
8. 用户当前输入

控制策略：

- 附件摘要优先于完整原文
- 超长材料采用摘要截断，首期不做 RAG
- 每次模型调用记录 role_version_id 和 attachment_ids
- 模型失败时保留用户消息，允许重试

## 9. 异步任务

| 任务 | 触发 | 输出 | 首期策略 |
| --- | --- | --- | --- |
| 附件解析 | 上传后 | extracted_text, summary_text | 必做 |
| STT 转写 | 音频上传后 | transcript | P1 |
| TTS 生成 | 回复生成后 | audio_url | P1 |
| 场景报告生成 | 会话完成后 | report_type, verdict, sections | Phase 3 |
| 导出生成 | 用户点击导出 | HTML file / export file | P1 |

## 10. 安全与权限

- 每个业务表必须带用户隔离字段或通过父对象隔离
- 业务查询必须校验当前用户是否拥有目标对象
- 对象存储路径建议使用 `users/{user_id}/attachments/{attachment_id}/...`
- 上传文件校验 MIME、扩展名、大小
- 解析失败文件不得进入模型上下文
- 删除附件采用软删除或状态删除，避免历史审计断链

## 11. 前端路由与布局

- `/` 重定向到 `/login`
- `/login` 登录页
- `/workspace` 工作台
- `/conversation` 实时对话页
- `/conversations` 对话历史页
- `/conversations/:conversationId` 对话文字详情页
- `/settings` 模型与热词设置页
- 后续可拆：`/roles`

Web 布局：

- 工作台：角色、场景、材料和准入状态
- 实时对话页：桌面端左侧展示材料预览，右侧展示通话面板；移动端上方压缩材料预览、下方保留通话控制
- 汇报场景必须支持 PPT、Word、PDF 等材料的滑动或翻页预览，方便边讲边演练

Mobile 布局：

- 登录页首屏优先展示表单
- 工作台移动端优先展示场景和材料准备，角色库后置
- 实时对话页底部固定麦克风、材料、字幕播报和结束按钮；不出现手动发送作为主路径

## 12. 首期技术边界

- 先完成真实后端角色与材料 API，再进入 LLM 对话
- 先支持文本材料解析和文件摘要，不做 OCR
- 先用 HTTP 状态轮询处理解析任务
- 先支持 HTML 报告下载，用户可打印为 PDF
- 先保证响应式 Web，暂不启动原生移动端工程

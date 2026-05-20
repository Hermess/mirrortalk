# MirrorTalk 上下文压缩与记忆拼装设计

## 1. 设计目标

MirrorTalk 的对话不是普通聊天，而是“场景任务 + 角色身份 + 用户材料 + 多轮语音”的实时协作。因此上下文管理必须满足四个要求：

| 目标 | 说明 |
| --- | --- |
| 忠实 | 不编造用户没说过的事实，不把材料外信息写成已确认结论。 |
| 有界 | 不把完整材料和完整历史无限塞入模型，按预算裁剪。 |
| 可追溯 | 每轮模型回答、最终报告都能追溯到对话轮次、材料片段或搜索结果。 |
| 场景感知 | 面试、访谈、汇报、头脑风暴的上下文重点不同，不能共用一套平铺摘要。 |

当前前端已有 `session_memory.md` 拼装能力，用于开发验证；生产形态应由后端 `Context Service` 负责生成、持久化和审计，前端只上传当前轮输入、材料引用和用户配置。

迁移状态标注：

| 层级 | 状态 | 处理原则 |
| --- | --- | --- |
| 前端 `session_memory.md` | `[CURRENT DEV]` | 仅用于本地开发和前后端联调，后续保留为调试视图。 |
| 后端 `Context Service` | `[TARGET]` | 生产唯一上下文拼装入口。 |
| 前端硬编码参数 | `[DEPRECATED AFTER BACKEND]` | 后端上线后删除或只作为默认 UI 展示，不参与模型调用。 |
| Context Snapshot | `[TARGET]` | 每轮模型调用前必须保存，用于复现回答和生成报告。 |

## 2. 当前实现基线

当前代码入口：

| 文件 | 职责 |
| --- | --- |
| `src/lib/session-memory.ts` | 构建 `# MirrorTalk 本轮访问记忆` Markdown。 |
| `src/pages/Conversation.tsx` | 在 `/api/dialogue/reply` 请求中提交 `session_memory_md`。 |
| `src/lib/session-memory.test.ts` | 验证材料、历史、事实和回复约束进入记忆。 |

当前开发参数：

| 参数 | 当前值 | 含义 |
| --- | ---: | --- |
| `MAX_MATERIALS_IN_MEMORY` | 6 | 单轮最多纳入 6 份材料摘要。 |
| `MAX_MATERIAL_CHUNKS` | 10 | 单轮最多纳入 10 个材料片段。 |
| `MATERIAL_CHUNK_SIZE` | 520 字符 | 文本材料切片长度。 |
| `MATERIAL_CHUNK_OVERLAP` | 80 字符 | 相邻切片重叠。 |
| 对话历史 | 最近 8 轮 | 前端请求只提交最近对话，长记忆依赖压缩摘要。 |

这些数值只适合本地开发，不应作为生产硬编码。生产应按照模型上下文窗口、场景复杂度和材料规模动态分配。

## 3. 输入对象

每轮上下文由以下对象组成：

| 输入 | 来源 | 是否持久化 | 说明 |
| --- | --- | --- | --- |
| `scene_id` | 前端 | 是 | 四个固定场景之一。 |
| `role_version_id` | 前端/后端 | 是 | 对话开始时锁定，不随用户后续修改角色而漂移。 |
| `role_profile_snapshot` | Role Service | 是 | 本轮固化的角色结构化副本，不只保存 ID。 |
| `scene_adapter_snapshot` | Context Service | 是 | 本轮固化的场景职责、禁用行为和输出契约。 |
| `current_transcript` | ASR/文本输入 | 是 | 本轮用户最终表达。 |
| `recent_turns` | 对话服务 | 是 | 最近若干轮用户和 AI 文本。 |
| `rolling_summary` | Context Service | 是 | 长对话滚动摘要。 |
| `materials` | Material Service | 是 | 上传文件、手填文本、解析状态、chunk 快照。 |
| `retrieval_trace` | Context/Search Service | 是 | 本轮选中的材料 chunk、搜索 query 和来源。 |
| `hotwords` | 用户配置 | 是 | ASR 校准和专有名词修正。 |

## 4. 标准流水线

```mermaid
flowchart TD
  A["用户语音/文本结束"] --> B["ASR 后处理与热词校准"]
  B --> C["Context Service 接收本轮输入"]
  C --> D["读取角色版本与场景适配器"]
  C --> E["读取材料解析快照"]
  C --> F["检索相关材料 chunk"]
  C --> G["加载 rolling summary 与最近 turns"]
  F --> H["按预算选择上下文"]
  G --> H
  D --> H
  E --> H
  H --> I["生成 prompt bundle"]
  I --> J["保存 context snapshot"]
  J --> K["调用对话模型"]
```

## 5. 材料解析与切片

材料不直接以文件名进入模型。每份材料应经过统一归一化：

| 类型 | 解析方案 | 输出 |
| --- | --- | --- |
| PDF | `pdf.js` / `pypdf` / Docling | 页级文本、标题、表格摘要、页码。 |
| Word | LibreOffice 转 PDF + Docling，或 `mammoth` 文本提取 | 段落、标题、表格、页码近似。 |
| PPT | LibreOffice 转 PDF + 每页截图/OCR + 备注文本 | 幻灯片页级 Markdown、图片 OCR、页码。 |
| Excel | `xlsx` / pandas | 工作表名、表头、关键行、统计摘要。 |
| 图片 | OCR + 可选视觉模型 | 图片描述、文字提取、版面说明。 |
| 视频/音频 | ASR + 关键帧 OCR | 分段字幕、时间戳、关键画面说明。 |

生产推荐保留两层内容：

1. `material_summary_md`：整篇材料的压缩摘要，适合固定进入上下文。
2. `material_chunks`：带页码、sheet、时间戳或段落位置的 chunk，按当前问题召回。

## 6. 上下文预算

预算不使用 6000/900 这类固定数字，而按模型窗口比例分配。示例：

```json
{
  "context_budget": {
    "model_context_window": 128000,
    "scene_adapter": 0.08,
    "role_profile": 0.10,
    "current_turn": 0.10,
    "recent_turns": 0.20,
    "rolling_summary": 0.14,
    "material_chunks": 0.26,
    "search_results": 0.06,
    "safety_and_output": 0.06
  }
}
```

约束：

- 各项比例总和必须等于 1.0。
- `current_turn`、`scene_adapter`、`safety_and_output` 不可被挤出。
- `material_chunks` 和 `search_results` 只能使用带来源的片段。
- 如果模型窗口变小，优先压缩材料与旧历史，不压缩当前用户表达。

写入和启动校验：

```ts
const total = Object.values(context_budget)
  .filter((value) => typeof value === "number")
  .reduce((sum, value) => sum + value, 0);

if (Math.abs(total - 1) > 0.0001) {
  throw new Error(`Invalid context budget ratio total: ${total}`);
}
```

校验规则：

| 时机 | 行为 |
| --- | --- |
| 系统启动 | 读取默认预算，sum 不等于 1.0 时 fail-fast。 |
| 管理后台保存 | 保存前校验 sum，失败时拒绝保存并提示具体差值。 |
| 模型切换 | 只更新 `model_context_window`，比例不自动漂移。 |
| 单轮调用 | 记录本轮实际 token 使用量，与预算比例一起写入 snapshot。 |

## 7. Rolling Summary 触发

`rolling_summary` 不是每轮重新截断，而是逐步更新。

触发条件：

| 条件 | 动作 |
| --- | --- |
| 每 6 个用户-AI pair | 压缩一次历史摘要。 |
| `recent_turns` 超过预算 35% | 触发摘要并裁剪更早 turns。 |
| 用户切换材料或补充关键输入 | 生成新的材料上下文摘要。 |
| 对话结束准备生成报告 | 固化最终 summary 和 retrieval trace。 |

摘要必须使用结构化 JSON，而不是自由 Markdown。字段必须区分：

```json
{
  "confirmed_facts": [
    { "fact": "用户希望先从资源申请和审批智能体切入", "evidence_turns": [5, 6] }
  ],
  "user_positions": [
    { "position": "现有运营同学有数据可依，地方数据局愿意配合", "evidence_turns": [3] }
  ],
  "assistant_suggestions": [
    { "suggestion": "把运营经验、规则、判断编码进平台智能体", "evidence_turns": [4] }
  ],
  "unverified_assumptions": [
    { "assumption": "资源申请审批是最高频痛点", "evidence_turns": [6], "needs_verification": true }
  ],
  "followup_questions": [
    { "question": "资源申请审批每天有多少单，平均处理时长是多少？", "priority": "high" }
  ]
}
```

摘要 prompt 必须包含以下硬约束：

```text
只允许基于输入 turns 和 material chunks 归纳。
不得把用户观点改写为已确认事实。
每条 confirmed_fact 必须附 evidence_turns 或 evidence_chunks。
找不到证据时写入 unverified_assumptions，不得写入 confirmed_facts。
```

语义漂移审计：

| 审计项 | 规则 |
| --- | --- |
| 新增已确认事实 | 必须有 `evidence_turns` 或 `evidence_chunks`。 |
| 用户观点迁移 | 若内容来源是用户表达，只能进入 `user_positions`，除非材料或 AI 后续验证。 |
| AI 建议迁移 | AI 追问、建议、判断不得进入 `confirmed_facts`。 |
| diff 审计 | 新 summary 与上一版 summary diff，所有新增 facts 进入审计日志。 |
| 审计失败 | 本次 rolling summary 不覆盖旧版本，本轮上下文生成失败并弹 toast。 |

## 8. 检索策略

材料检索与联网搜索都应留下 trace。

材料检索：

1. 对当前 transcript 做 query rewrite。
2. 从材料 chunk 中召回 TopK。
3. 保底加入每份必填材料的 `material_summary_md`。
4. 保存 `selected_chunks`，包含 `material_index`、`chunk_index`、`page_or_slide`、`score`、`reason`。

预算溢出时的降级顺序：

```text
当前问题 TopK chunk
> 必填材料 summary
> 与当前问题弱相关的必填材料 chunk
> 非必填材料 summary
> 非必填材料 chunk
```

如果仍然超出预算，必须写入 `truncation_trace`：

```json
{
  "budget_key": "material_chunks",
  "allowed_tokens": 33280,
  "used_tokens": 33140,
  "dropped": [
    {
      "material_id": "uuid",
      "chunk_index": 12,
      "reason": "non_required_low_relevance",
      "score": 0.41
    }
  ]
}
```

不能静默丢弃材料片段。报告生成阶段如果引用不到对应 chunk，必须把该信息标为“未引用材料证据”。

联网搜索：

1. 搜索默认关闭，由用户在底部控制区开启。
2. 开启后只发送重写 query，不发送完整材料正文。
3. 搜索结果若在首 token 前返回，可进入本轮；晚到则进入下一轮或报告候选证据。
4. 搜索失败不阻断对话，但必须在 trace 中标记 `timeout/error/empty`，不能伪造来源。

## 9. Context Snapshot 数据模型

建议新增表：

```sql
create table conversation_context_snapshots (
  id uuid primary key,
  conversation_id uuid not null,
  turn_id uuid not null,
  user_id uuid not null,
  scene_id varchar not null,
  role_version_id uuid not null,
  role_profile_snapshot_json jsonb not null,
  scene_adapter_snapshot_json jsonb not null,
  model_name varchar not null,
  context_window int not null,
  budget_json jsonb not null,
  rolling_summary_md text,
  recent_turns_json jsonb not null,
  selected_material_chunks_json jsonb not null,
  truncation_trace_json jsonb,
  search_trace_json jsonb,
  prompt_hash varchar not null,
  created_at timestamptz not null default now()
);
```

其中 `selected_material_chunks_json` 用于快速复现 prompt；跨会话查询和报告证据引用需要独立关联表：

```sql
create table context_selected_chunks (
  id uuid primary key,
  snapshot_id uuid not null references conversation_context_snapshots(id),
  conversation_id uuid not null,
  turn_id uuid not null,
  material_id uuid not null,
  chunk_index int not null,
  page_or_slide varchar,
  score float,
  reason text,
  token_count int,
  created_at timestamptz not null default now()
);

create index idx_context_chunks_material
  on context_selected_chunks(material_id, chunk_index);

create index idx_context_chunks_snapshot
  on context_selected_chunks(snapshot_id);
```

报告生成时必须使用同一会话保存的 turns、materials、chunks、role profile snapshot、scene adapter snapshot 和 context snapshots，而不是重新从浏览器状态拼装。

材料解析失败与知识边界：

| 材料状态 | 是否进入 knowledge boundary | 模型可用信息 |
| --- | --- | --- |
| `parsed` | 是 | 材料 summary、chunks、页码/slide。 |
| `partial` | 是，但必须标注局限 | 已解析页/段，未解析部分不可推断。 |
| `failed` | 否，不可声称阅读过正文 | 文件名、用户手填描述、失败原因。 |
| `pending` | 否 | 仅文件名和上传状态。 |

## 10. 失败边界

MirrorTalk 不允许用虚假兜底内容冒充成功。

| 失败点 | 行为 |
| --- | --- |
| 材料解析失败 | 材料标记失败；对话可继续，但模型只能使用文件名和用户输入，不能声称读过正文。 |
| 上下文生成失败 | 本轮模型调用失败，弹出短 toast；不把错误写入对话。 |
| 检索失败 | 记录 trace；本轮仅使用材料和历史，UI 显示“检索未使用”。 |
| 模型输出缺失 | 本轮失败；不生成 AI 回答，不触发 TTS。 |
| 报告 schema 不合法 | 报告任务失败，可重试；不生成模板化假报告。 |

## 11. 迁移计划

| 阶段 | 目标 | 前端职责 | 后端职责 |
| --- | --- | --- | --- |
| M0 当前 | 本地验证 | 构建 `session_memory.md` 并随请求提交 | 接收上下文字符串。 |
| M1 后端上下文并行 | 双写对比 | 同时提交调试版 memory，展示后端 snapshot ID | 生成 prompt bundle、snapshot、trace。 |
| M2 后端接管 | 生产调用 | 只提交当前 transcript、材料 ID、角色 ID、配置 | 唯一生成上下文并调用模型。 |
| M3 前端降级 | 清理旧实现 | `session_memory.md` 仅作为开发调试面板 | 提供 snapshot inspect API。 |

## 12. 验收用例

| 用例 | 通过标准 |
| --- | --- |
| 长对话 20 轮 | 后续回答仍能引用前面已确认事实，不重复第一轮回答。 |
| 上传 PPT + 追问第 3 页 | 模型能引用对应页 chunk；报告中能追溯页码。 |
| 材料解析失败 | UI 明确提示失败，模型不声称已阅读。 |
| 搜索开启但超时 | 对话仍能基于材料回答，检索过程显示超时。 |
| 报告生成 | 只引用保存的 turns/chunks/snapshots，不生成对话中不存在的案例。 |

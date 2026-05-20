# MirrorTalk 材料上下文引擎设计

## 1. 目标

材料上传不是附件展示功能，而是对话理解能力的一部分。用户选定场景后填写的文本、上传的简历、JD、PPT、Word、PDF、图片、音视频，都需要被转成可追踪、可压缩、可引用的 `memory.md`，并在每一轮对话中作为模型上下文输入。

核心原则：

- 对话时不直接塞整份文件，先归一为 Markdown，再切片、摘要、按场景取用。
- 本轮用户语音文字稿优先级最高，其次是相关材料切片，再是历史对话压缩。
- 没有被解析出来的内容不能让模型猜；只能引用文件名、用户手填文本和已抽取内容。
- 历史对话和材料都要形成可解释的 Markdown，而不是隐藏在不可检查的 prompt 拼接里。

## 2. 解析工具选型

| 类型 | 首选工具 | 兜底工具 | 输出 |
| --- | --- | --- | --- |
| PDF / Word / PPT / Excel / HTML / CSV | Docling | MarkItDown / 当前 OOXML 文本抽取 | `source.md` + `source.json` |
| 预览版式 | LibreOffice headless | PDF 原文 / 文本预览 | `preview.pdf` |
| 图片 / 扫描件 | PaddleOCR / RapidOCR | 视觉模型描述 | `ocr.md` |
| 音频 | 豆包 ASR / faster-whisper | 本地 Whisper 服务 | `transcript.md` |
| 视频 | ffmpeg 抽音轨 + ASR；关键帧 OCR | Docling video ASR extra | `transcript.md` + `keyframes.md` |
| 网页 / Markdown / TXT | MarkItDown / 原文清洗 | 纯文本解析 | `source.md` |

推荐落地顺序：

1. 当前版本：保持轻量解析，先把已有 `content` / `summary` 统一切片进入 `memory.md`。
2. 近端版本：后端接入 Docling，把 PDF、DOCX、PPTX、XLSX 统一转成 Markdown；LibreOffice 继续只做在线预览。
3. 增强版本：图片接 PaddleOCR，音视频接 ASR，所有结果进入同一个 Markdown 和 chunk 管线。
4. 企业版本：把 chunk 存入向量库或全文索引，按本轮问题检索相关 chunk，而不是固定取前若干段。

## 3. 标准数据流

```text
用户选择场景
→ 填写文本 / 上传材料
→ 文件解析为 source.md
→ 生成摘要 summary.md
→ 切片 chunks[]
→ 生成 session_memory.md
→ 每轮语音转写完成后拼接本轮输入
→ 对话模型生成回复
→ 新一轮历史压缩追加进 session_memory.md
```

## 4. Markdown 结构

每轮模型请求都应包含：

```md
# MirrorTalk 本轮访问记忆

## 场景与角色
- 场景
- 当前角色
- 角色目标

## 材料索引
- M1 简历: candidate.pdf
- M2 岗位 JD: 用户填写文本

## 材料压缩上下文
### M1 简历 - candidate.pdf
- 材料类型: 文档材料
- 材料摘要: ...
- 可引用切片:
  - [M1-C1] ...
  - [M1-C2] ...

## 已发生对话压缩
- 用户: ...
- 角色: ...

## 本轮用户输入
- ...

## 上下文优先级
- 第一优先级: 本轮用户输入
- 第二优先级: 相关材料切片
- 第三优先级: 已发生对话压缩
```

## 5. Chunk 策略

当前实现采用段落优先切片：

- 以 Markdown 段落、PPT 页、章节标题作为天然边界。
- 单个 chunk 控制在约 520 个中文字符，长段落使用 80 字符重叠窗口。
- 每轮最多放入 6 份材料、10 个材料 chunk，避免慢和重复。
- 每个 chunk 都有稳定引用 ID，例如 `[M1-C2]`，方便报告和调试追溯。

后续接入检索后：

- 文档级摘要：进入每轮 prompt。
- Chunk：按本轮问题检索 TopK。
- 大文件：保留全文 Markdown，不直接进 prompt。
- 报告生成：使用全文 Markdown + 对话历史，不受实时对话 chunk 预算限制。

## 6. 场景化取用规则

| 场景 | 材料重点 | 模型使用方式 |
| --- | --- | --- |
| 面试 | 简历、岗位 JD | 面试官先用材料生成首问，追问候选人证据、指标和岗位匹配 |
| 访谈 | 访谈主题、问题提纲、可选参考资料 | 被访谈对象围绕主持人问题回答，材料只做背景，不反向采访用户 |
| 汇报 | PPT、Word、PDF、Excel、背景描述 | 领导/客户依据材料和用户汇报点评、追问、给出认可条件 |
| 头脑风暴 | 主题、约束、参考资料 | 产品咨询专家结合材料发散、质疑、收敛方案和 Todo |

## 7. 失败边界

- 文件解析失败：`memory.md` 只写文件名、类型、失败原因，模型不得假设内容。
- PDF 只有图片没有文字：必须走 OCR，否则只允许引用文件名。
- 音视频未完成转写：不得把媒体内容当作已知事实。
- 用户本轮输入与材料冲突：以本轮输入为准，并让模型用一句话澄清冲突。

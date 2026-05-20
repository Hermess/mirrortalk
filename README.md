# 觅谈 MirrorTalk

MirrorTalk is an AI role-play rehearsal app for job interviews, stakeholder presentations, expert interviews, and product brainstorms.

它不是普通聊天窗口，而是一个会接话的 AI 陪练对象。你可以上传材料，选择一个具体角色，用语音完成一轮接近真实现场的预演，最后导出结构化复盘报告。

![MirrorTalk cover](outputs/mirrortalk-xhs-promo/screenshots/01.png)

## Why MirrorTalk

很多职场沟通的问题，不是不会说，而是第一次说出口就发生在正式现场。

MirrorTalk 的目标很简单：

- 重要面试前，先被 AI 面试官追问一轮。
- 重要汇报前，先让 AI 领导或客户指出漏洞。
- 重要访谈前，先练怎么问深、怎么追问出观点。
- 产品讨论前，先和 AI 产品专家把想法压成方案。

10 分钟练一轮，带走一份复盘报告。不是替你上场，是让你上场前心里有底。

## Product Preview

![MirrorTalk Xiaohongshu promo overview](outputs/mirrortalk-xhs-promo/screenshots/contact-sheet.png)

## Core Scenarios

| Scenario | Your Role | AI Role | Materials | Output |
| --- | --- | --- | --- | --- |
| 面试模拟 | 候选人 | 面试官 | JD、简历、作品集 | 面试评价报告 |
| 汇报演练 | 汇报人 | 领导、客户、评审 | PPT、Word、PDF、背景说明 | 汇报反馈与行动建议 |
| 访谈训练 | 主持人、研究者 | 被访谈对象 | 访谈主题、提纲、背景材料 | 观点闪卡与访谈报告 |
| 头脑风暴 | 产品主理人 | 产品顾问、行业专家 | 议题、竞品、约束条件 | 方案雏形与 Todo |

## Key Features

### Material-grounded rehearsal

MirrorTalk does not ask generic questions when useful context is available. It uses uploaded JD, resume, PPT, PDF, Word, topic notes, and other materials as context so the AI can ask about concrete facts, metrics, risks, and next steps.

### Voice-first dialogue

The conversation page is designed as a rehearsal surface, not a text chat. You speak naturally, the system listens, waits for your pause, sends the turn to the model, generates the AI response, plays TTS, and then shows the transcript.

### Built-in expert personas

The app includes distilled role skills such as:

- 乔布斯
- 马斯克
- 张一鸣
- 袁家军
- 费曼
- Karpathy
- Ilya
- Paul Graham
- 芒格
- Naval
- 塔勒布
- 张雪峰
- 郑渊洁
- 金志鹏

The point is not to change an avatar. It is to change the evaluation lens. The same presentation will be challenged differently by a product thinker, a governance leader, or a technical expert.

### Structured reports

Each scenario has its own report logic:

- 面试：JD coverage, evidence quality, scoring, gaps, next interview plan.
- 汇报：decision attitude, objections, weak points, required support, next actions.
- 访谈：rewritten questions, first-person answer synthesis, insights, unanswered gaps.
- 头脑风暴：idea evolution, key disagreements, decisions, assumptions to verify.

Reports should be grounded in the actual conversation and uploaded materials. The product explicitly avoids fake fallback reports when the model or evidence chain fails.

## Product Flow

```text
Login
  -> Workspace
  -> Choose scenario
  -> Choose role
  -> Upload or paste materials
  -> Start voice dialogue
  -> Generate scenario report
  -> Review in history
```

## Tech Stack

- Frontend: React, TypeScript, Vite, Zustand, Tailwind CSS
- Backend: FastAPI, Pydantic Settings
- Voice: Volcengine Doubao ASR and TTS integration hooks
- LLM: OpenAI-compatible model gateway, configured through environment variables
- Testing: Vitest, React Testing Library, Pytest

## Repository Structure

```text
.
├── api/                       # FastAPI backend
│   ├── app/routers/            # Auth, roles, dialogue, voice, reports, attachments
│   └── app/services/           # Dialogue, context, reports, voice, search, materials
├── docs/                       # PRD, architecture, report quality, delivery docs
├── migrations/                 # Database initialization scripts
├── outputs/                    # Generated promo/report preview artifacts
├── public/                     # Static assets
├── src/                        # React frontend
│   ├── components/             # Layout, brand, UI components
│   ├── data/                   # Built-in role data
│   ├── lib/                    # Reports, guards, memory, material preview
│   ├── pages/                  # Login, workspace, conversation, history, settings
│   └── store/                  # App/session state
└── README.md
```

## Local Development

### 1. Install frontend dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy the example file and fill in your own keys:

```bash
cp .env.example .env.local
```

Important:

- Keep model and voice secrets in `.env.local`.
- Do not commit real API keys.
- The frontend reads `VITE_API_BASE_URL`.
- The backend reads model gateway and Volcengine settings from environment variables.

### 3. Start the backend

```bash
python3 -m pip install -r api/requirements.txt
npm run dev:api
```

Backend default:

```text
http://127.0.0.1:8000
```

Health check:

```bash
curl http://127.0.0.1:8000/api/health
```

### 4. Start the frontend

```bash
npm run dev
```

Vite will print the local URL, usually:

```text
http://127.0.0.1:5173
```

If the port is occupied, Vite will choose the next available port.

## Scripts

```bash
npm run dev        # start Vite frontend
npm run dev:api    # start FastAPI backend
npm run build      # type-check and build frontend
npm run check      # TypeScript check
npm run test       # frontend tests
npm run check:all  # TypeScript check + frontend tests
```

Backend tests:

```bash
python3 -m pytest api/tests/test_app.py
```

## Documentation

- Overall PRD: `docs/10-prd/mirrortalk-overall-product-prd.md`
- Product requirements: `docs/10-prd/product-requirements.md`
- System design: `docs/20-architecture/system-design.md`
- Context compression design: `docs/20-architecture/context-compression-design.md`
- Role identity injection design: `docs/20-architecture/role-identity-injection-design.md`
- Material context engine: `docs/20-architecture/material-context-engine.md`
- Report quality plan: `docs/20-architecture/mirrortalk-v4-report-quality-optimization-plan.md`
- Test cases: `docs/30-delivery/system-check-use-cases.md`

## Current Status

MirrorTalk is currently a local Web MVP under active iteration.

Implemented slices include:

- Login-first app flow.
- Workspace with four scene entries.
- Scene preparation page with role selection and material readiness.
- Built-in Nuwa-distilled roles.
- Voice dialogue page and conversation transcript surfaces.
- Model and hotword settings page.
- History and conversation detail page.
- Scenario-specific HTML report export.
- Initial FastAPI backend routes for auth, roles, conversations, dialogue, voice, attachments, reports, and health checks.

Known active work:

- Hardening ASR/TTS interruption and failure states.
- Moving more report generation logic to backend services.
- Improving material parsing and context snapshot persistence.
- Strengthening report evidence boundaries against hallucination and cross-case mixups.
- Replacing local-only storage with production-ready persistence.

## Design Principle

MirrorTalk should feel less like "AI generated a paragraph for me" and more like "I survived the first round before the real one."

The product is useful only when it does three things well:

1. It listens to the real material.
2. It asks the uncomfortable next question.
3. It leaves behind a report that helps the next version get better.


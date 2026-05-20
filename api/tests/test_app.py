import asyncio
import importlib
from fastapi.testclient import TestClient
from io import BytesIO
from zipfile import ZipFile

from api.app.config import Settings
from api.app.services.context import build_context_snapshot, build_search_request
from api.app.services.dialogue import DialogueReplyResult, _build_material_context, generate_dialogue_reply, generate_dialogue_reply_result
from api.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/api/health")
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["status"] == "healthy"


def test_login_endpoint() -> None:
    response = client.post(
        "/api/auth/login",
        json={"email": "product@example.com", "verification_code": "123456"},
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["data"]["user"]["email"] == "product@example.com"


def test_system_roles_endpoint_returns_nuwa_templates() -> None:
    response = client.get("/api/system-roles")
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert len(payload["data"]["roles"]) == 18
    assert payload["data"]["roles"][0]["source_type"] == "system"
    assert payload["data"]["roles"][0]["editable"] is False
    assert "steve-jobs-perspective" in {
        role["source_skill"] for role in payload["data"]["roles"]
    }


def test_copy_system_role_creates_user_role_version() -> None:
    response = client.post("/api/roles/from-system/role-steve-jobs")
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["role"]["source_type"] == "copied_system"
    assert payload["data"]["role"]["source_role_id"] == "role-steve-jobs"
    assert payload["data"]["role"]["version"] == 1
    assert payload["data"]["role"]["current_version_id"] is not None


def test_custom_role_versions_are_user_scoped() -> None:
    created = client.post(
        "/api/roles",
        headers={"X-User-Id": "user-a"},
        json={
            "name": "增长面试官",
            "md_content": "# 增长面试官\n擅长追问指标、实验和复盘。",
            "style": "追问证据链",
            "skills": ["指标拆解", "实验复盘"],
        },
    ).json()["data"]["role"]

    updated_response = client.post(
        f"/api/roles/{created['id']}/versions",
        headers={"X-User-Id": "user-a"},
        json={
            "md_content": "# 增长面试官 v2\n增加商业化和组织协作追问。",
            "style": "追问增长质量",
            "skills": ["增长质量", "商业化"],
        },
    )
    updated_payload = updated_response.json()

    isolated_response = client.get(
        "/api/roles",
        headers={"X-User-Id": "user-b"},
    )

    assert updated_response.status_code == 200
    assert updated_payload["data"]["role"]["version"] == 2
    assert updated_payload["data"]["role"]["md_content"].startswith("# 增长面试官 v2")
    assert isolated_response.json()["data"]["roles"] == []


def test_attachment_preview_reads_text_files() -> None:
    response = client.post(
        "/api/attachments/preview",
        data={"label": "访谈主题"},
        files={"file": ("topic.md", b"# AI adoption\nusers stop after first try", "text/markdown")},
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["preview_mode"] == "text"
    assert "users stop" in payload["data"]["extracted_text"]


def test_attachment_preview_serves_pdf_by_preview_url() -> None:
    response = client.post(
        "/api/attachments/preview",
        data={"label": "简历"},
        files={"file": ("resume.pdf", b"%PDF-1.4\n%mirrortalk\n", "application/pdf")},
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["preview_mode"] == "native-pdf"
    assert payload["data"]["preview_url"].startswith("/api/attachments/previews/")

    preview_response = client.get(payload["data"]["preview_url"])
    assert preview_response.status_code == 200
    assert preview_response.headers["content-type"] == "application/pdf"
    assert preview_response.headers["content-disposition"].startswith("inline;")
    assert preview_response.content.startswith(b"%PDF-1.4")


def test_attachment_preview_extracts_docx_text_without_fake_preview() -> None:
    docx = BytesIO()
    with ZipFile(docx, "w") as archive:
        archive.writestr(
            "word/document.xml",
            "<w:document xmlns:w='http://schemas.openxmlformats.org/wordprocessingml/2006/main'>"
            "<w:body><w:p><w:r><w:t>真实简历内容</w:t></w:r></w:p></w:body></w:document>",
        )

    response = client.post(
        "/api/attachments/preview",
        data={"label": "简历"},
        files={
            "file": (
                "resume.docx",
                docx.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ),
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert "真实简历内容" in payload["data"]["extracted_text"]
    assert payload["data"]["preview_mode"] in {"text", "converted-pdf"}


def test_attachment_preview_converts_pptx_to_inline_pdf(monkeypatch) -> None:
    def fake_convert_to_pdf(payload: bytes, filename: str) -> tuple[bytes, str]:
        assert filename == "deck.pptx"
        assert payload
        return b"%PDF-1.7\n%mirrortalk ppt\n", "LibreOffice 已转换为 PDF 预览。"

    monkeypatch.setattr("api.app.services.attachments._convert_to_pdf", fake_convert_to_pdf)
    pptx = BytesIO()
    with ZipFile(pptx, "w") as archive:
        archive.writestr(
            "ppt/slides/slide1.xml",
            "<p:sld xmlns:p='http://schemas.openxmlformats.org/presentationml/2006/main'>"
            "<p:cSld><p:spTree><p:sp><p:txBody><a:p xmlns:a='http://schemas.openxmlformats.org/drawingml/2006/main'>"
            "<a:r><a:t>真实汇报目标</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>",
        )

    response = client.post(
        "/api/attachments/preview",
        data={"label": "汇报材料"},
        files={
            "file": (
                "deck.pptx",
                pptx.getvalue(),
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            ),
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["preview_mode"] == "converted-pdf"
    assert "真实汇报目标" in payload["data"]["extracted_text"]

    preview_response = client.get(payload["data"]["preview_url"])
    assert preview_response.status_code == 200
    assert preview_response.headers["content-disposition"].startswith("inline;")
    assert preview_response.content.startswith(b"%PDF-1.7")


def test_dialogue_reply_route_strips_repetitive_role_intro(monkeypatch) -> None:
    async def fake_generate_dialogue_reply_result(**kwargs):
        assert kwargs["scene_id"] == "briefing"
        assert kwargs["role"]["name"] == "乔布斯"
        assert kwargs["materials"][0]["label"] == "汇报材料"
        assert kwargs["materials"][0].get("input_type") == "file"
        assert kwargs["materials"][0].get("file_type") == "pptx"
        assert kwargs["history"][0]["speaker"] == "user"
        assert "MirrorTalk 本轮访问记忆" in kwargs["session_memory_md"]
        assert kwargs["web_search_enabled"] is False
        return DialogueReplyResult(
            reply_text="我是乔布斯。我先追问证据链和下一步资源诉求。",
            search_trace={"enabled": False, "provider": "SearXNG", "status": "disabled", "reason": "联网搜索未开启。", "queries": [], "results": []},
        )

    monkeypatch.setattr(
        "api.app.routers.dialogue.generate_dialogue_reply_result",
        fake_generate_dialogue_reply_result,
    )

    response = client.post(
        "/api/dialogue/reply",
        json={
            "scene_id": "briefing",
            "transcript": "我先汇报本阶段试点情况",
            "role": {"name": "乔布斯", "style": "产品审美", "skills": ["体验"], "md_content": "# 乔布斯"},
            "materials": [{"label": "汇报材料", "input_type": "file", "file_name": "report.pptx", "file_type": "pptx", "summary": "试点进展", "content": ""}],
            "history": [{"speaker": "user", "transcript": "我先汇报本阶段试点情况"}],
            "session_memory_md": "# MirrorTalk 本轮访问记忆\n- 场景: 汇报演练",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["reply_text"] == "我先追问证据链和下一步资源诉求。"


def test_material_context_keeps_chunk_ids_and_file_type() -> None:
    context = _build_material_context(
        [
            {
                "label": "汇报材料",
                "input_type": "file",
                "file_name": "方案汇报.pptx",
                "file_type": "pptx",
                "summary": "数据治理平台汇报。",
                "content": "第 1 页\n汇报目标\n说明平台建设目标。\n\n第 2 页\n关键进展\n已经完成三个部门试点。\n\n第 3 页\n资源诉求\n需要跨部门授权。",
            }
        ]
    )

    assert "### M1 汇报材料 - 方案汇报.pptx" in context
    assert "材料类型: 演示材料" in context
    assert "[M1-C1]" in context
    assert "第 2 页" in context


def test_context_snapshot_has_budget_trace_and_selected_material_chunks() -> None:
    snapshot = build_context_snapshot(
        scene_id="briefing",
        transcript="本轮汇报需要补充数据资源盘点和绩效评估。",
        role={"name": "乔布斯", "style": "追问证据", "skills": ["产品"]},
        materials=[
            {
                "label": "汇报材料",
                "input_type": "file",
                "file_name": "方案汇报.pptx",
                "file_type": "pptx",
                "summary": "数据资源盘点和绩效评估方案。",
                "content": "第 1 页\n资源盘点\n已经完成三个部门试点。\n\n第 2 页\n绩效评估\n按应用成效进行验收。",
            }
        ],
        history=[
            {"speaker": "user", "transcript": "上一轮我讲了试点范围。"},
            {"speaker": "assistant", "transcript": "我追问过验收口径。"},
        ],
    )

    assert snapshot["id"].startswith("ctx_")
    assert snapshot["context_budget"]["model_context_window"] == 128000
    assert "## 已确认事实" in snapshot["rolling_summary_md"]
    assert snapshot["retrieval_trace"]["query_source"]["turn_id"].startswith("turn_")
    assert snapshot["selected_chunk_ids"]
    assert snapshot["retrieval_trace"]["candidate_chunks"][0]["reason"]


def test_search_rewrite_uses_semantic_query_without_leaking_material_body() -> None:
    search_request = build_search_request(
        scene_id="interviewing",
        transcript="元书记您好，想以故宫数据共享为例，看公共数据在人工智能里能做什么？",
        role={"name": "袁家军"},
        materials=[
            {
                "label": "补充资料",
                "file_name": "内部资料.docx",
                "summary": "公共数据授权运营背景。",
                "content": "SECRET_INTERNAL_CONTEXT" * 50,
            }
        ],
    )
    joined_queries = " ".join(search_request["queries"])

    assert search_request["should_search"] is True
    assert search_request["search_type"] == "fact_lookup"
    assert "袁家军" not in joined_queries
    assert "SECRET_INTERNAL_CONTEXT" not in joined_queries
    assert all(len(query) <= 40 for query in search_request["queries"])


def test_dialogue_reply_route_accepts_web_search_config(monkeypatch) -> None:
    async def fake_generate_dialogue_reply_result(**kwargs):
        assert kwargs["scene_id"] == "interviewing"
        assert kwargs["web_search_enabled"] is True
        assert kwargs["web_search_provider"] == "SearXNG"
        assert kwargs["web_search_endpoint"] == "http://127.0.0.1:8888"
        assert kwargs["web_search_max_results"] == 3
        return DialogueReplyResult(
            reply_text="公共数据共享要先解决数据质量和授权边界。",
            search_trace={
                "enabled": True,
                "provider": "SearXNG",
                "status": "completed",
                "reason": "访谈对象需要事实背景支撑第一视角回答。",
                "queries": ["公共数据 人工智能"],
                "results": [{"title": "公共数据政策", "url": "https://example.com", "content": "政策摘要"}],
            },
        )

    monkeypatch.setattr(
        "api.app.routers.dialogue.generate_dialogue_reply_result",
        fake_generate_dialogue_reply_result,
    )

    response = client.post(
        "/api/dialogue/reply",
        json={
            "scene_id": "interviewing",
            "transcript": "公共数据共享在人工智能里能做什么？",
            "role": {"name": "袁家军", "style": "务实", "skills": ["数字政府"], "md_content": "# 袁家军"},
            "web_search_enabled": True,
            "web_search_provider": "SearXNG",
            "web_search_endpoint": "http://127.0.0.1:8888",
            "web_search_max_results": 3,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["reply_text"] == "公共数据共享要先解决数据质量和授权边界。"
    assert payload["data"]["search_trace"]["status"] == "completed"


def test_local_conversation_migration_endpoint_creates_attachment_stub(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("MIRRORTALK_CONVERSATION_DB_PATH", str(tmp_path / "conversations.sqlite3"))
    response = client.post(
        "/api/migrations/local-conversations",
        headers={"X-User-Id": "user-migrate"},
        json={
            "records": [
                {
                    "id": "legacy-conv",
                    "title": "旧汇报演练",
                    "sceneId": "briefing",
                    "sceneName": "汇报演练",
                    "roleName": "乔布斯",
                    "startedAt": "2026-05-17 10:00",
                    "duration": "01:00",
                    "materials": [
                        {
                            "id": "legacy-file",
                            "label": "汇报材料",
                            "fileName": "旧汇报.pptx",
                            "fileType": "pptx",
                            "previewMode": "converted-pdf",
                            "source": "uploaded",
                            "summary": "旧材料摘要",
                            "previewPages": [],
                        }
                    ],
                    "summary": "旧摘要",
                    "reportType": "AI 汇报方案结论报告",
                    "reportVerdict": "旧结论",
                    "reportMetrics": [],
                    "reportSections": [],
                    "turns": [
                        {"id": "turn-legacy", "speaker": "user", "transcript": "旧文字稿", "timestamp": "10:00:01"}
                    ],
                }
            ]
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["migrated_count"] == 1
    record = payload["data"]["records"][0]
    assert record["id"] == "legacy-conv"
    assert record["materials"][0]["previewMode"] == "unsupported"
    assert record["materials"][0]["previewMessage"] == "旧历史只迁移了文件名，请重新上传原文件后再预览或作为上下文。"

    list_response = client.get("/api/conversations", headers={"X-User-Id": "user-migrate"})
    assert list_response.status_code == 200
    assert list_response.json()["data"]["records"][0]["id"] == "legacy-conv"


def test_conversation_records_survive_service_reload(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("MIRRORTALK_CONVERSATION_DB_PATH", str(tmp_path / "conversations.sqlite3"))
    import api.app.services.conversations as conversation_service

    conversation_service = importlib.reload(conversation_service)
    conversation_service.upsert_conversation_record(
        "persist-user",
        {
            "id": "persist-conv",
            "title": "持久化对话",
            "sceneId": "brainstorm",
            "materials": [],
            "turns": [{"id": "turn-1", "speaker": "user", "transcript": "先讨论产品采用率。"}],
        },
    )

    conversation_service = importlib.reload(conversation_service)
    records = conversation_service.list_conversation_records("persist-user")

    assert records[0]["id"] == "persist-conv"
    assert records[0]["turns"][0]["transcript"] == "先讨论产品采用率。"


def test_report_draft_endpoint_generates_structured_interviewing_artifact() -> None:
    response = client.post(
        "/api/reports/draft",
        json={
            "scene_id": "interviewing",
            "scene_name": "访谈训练",
            "role_name": "乔布斯",
            "materials": [
                {
                    "label": "访谈主题",
                    "file_name": "访谈主题",
                    "source": "manual",
                    "summary": "访谈数字政府 AI 应用边界。",
                    "content": "这段材料正文不应该完整出现在报告里。",
                },
                {
                    "label": "补充资料",
                    "file_name": "公开资料.pdf",
                    "source": "uploaded",
                    "summary": "公开资料摘要",
                    "content": "上传文件正文不应该进入报告。",
                },
            ],
            "turns": [
                {
                    "speaker": "user",
                    "transcript": "以故宫数据共享为例，公共数据在人工智能里能做什么？",
                    "timestamp": "10:00:01",
                },
                {
                    "speaker": "assistant",
                    "transcript": "公共数据的价值不在于简单开放，而在于治理、授权、质量控制和场景牵引。",
                    "timestamp": "10:00:18",
                },
            ],
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    artifact = payload["data"]["artifact"]
    assert artifact["report_type"] == "AI 访谈报告"
    assert artifact["status"] == "draft"
    assert artifact["input_scope"]["uploaded_files"] == ["公开资料.pdf"]
    assert artifact["input_scope"]["manual_inputs"][0]["label"] == "访谈主题"
    assert "上传文件正文不应该进入报告" not in str(artifact)
    assert "这段材料正文不应该完整出现在报告里" not in str(artifact)
    assert artifact["sections"][0]["title"] == "关键问答提纲"
    assert "以故宫数据共享为例" in artifact["sections"][0]["items"][0]["question"]
    assert "简单开放" in artifact["sections"][0]["items"][0]["answer_synthesis"]


def test_dialogue_service_uses_deepseek_dialogue_model(monkeypatch) -> None:
    captured: dict = {}

    class FakeResponse:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"choices": [{"message": {"content": "我会先看数据质量和业务闭环。"}}]}

    class FakeAsyncClient:
        def __init__(self, timeout: int) -> None:
            self.timeout = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            return None

        async def post(self, endpoint: str, *, headers: dict, json: dict):
            captured["endpoint"] = endpoint
            captured["headers"] = headers
            captured["json"] = json
            return FakeResponse()

    monkeypatch.setattr("api.app.services.dialogue.httpx.AsyncClient", FakeAsyncClient)
    settings = Settings(
        model_gateway_base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        model_gateway_api_key="test-key",
        model_gateway_default_model="qwen3.6-plus",
        model_gateway_dialogue_model="deepseek-v4-flash",
        model_gateway_report_model="qwen3.6-plus",
    )

    reply = asyncio.run(
        generate_dialogue_reply(
            settings=settings,
            scene_id="interviewing",
            transcript="公共数据共享在人工智能里能做什么？",
            role={"name": "袁家军", "style": "务实", "skills": ["数字政府"], "md_content": "# 袁家军"},
            materials=[],
            history=[],
            session_memory_md="# MirrorTalk 本轮访问记忆",
        )
    )

    assert reply == "我会先看数据质量和业务闭环。"
    assert captured["endpoint"] == "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"
    assert captured["json"]["model"] == "deepseek-v4-flash"


def test_interviewing_prompt_keeps_user_as_host(monkeypatch) -> None:
    captured: dict = {}

    class FakeResponse:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"choices": [{"message": {"content": "我会直接回答主持人的问题。"}}]}

    class FakeAsyncClient:
        def __init__(self, timeout: int) -> None:
            self.timeout = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            return None

        async def post(self, endpoint: str, *, headers: dict, json: dict):
            captured["json"] = json
            return FakeResponse()

    monkeypatch.setattr("api.app.services.dialogue.httpx.AsyncClient", FakeAsyncClient)
    settings = Settings(model_gateway_api_key="test-key")

    asyncio.run(
        generate_dialogue_reply(
            settings=settings,
            scene_id="interviewing",
            transcript="你怎么看公共数据共享？",
            role={"name": "袁家军", "style": "务实", "skills": ["数字政府"], "md_content": "# 袁家军"},
            materials=[],
            history=[],
            session_memory_md="# MirrorTalk 本轮访问记忆",
        )
    )

    system_prompt = captured["json"]["messages"][0]["content"]
    user_prompt = captured["json"]["messages"][1]["content"]
    assert "用户是主持人/采访者" in system_prompt
    assert "你担任被访谈对象" in system_prompt
    assert "不要反向采访用户" in system_prompt
    assert "不要把问题抛回给用户" in user_prompt
    assert "不要用问句结尾" in system_prompt
    assert "只用一句陈述句指出可继续展开的方向" in user_prompt


def test_interviewing_prompt_injects_enabled_web_search(monkeypatch) -> None:
    captured: dict = {}

    class FakeResponse:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"choices": [{"message": {"content": "我会从数据质量、授权边界和治理机制三件事讲。"}}]}

    class FakeAsyncClient:
        def __init__(self, timeout: int) -> None:
            self.timeout = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            return None

        async def post(self, endpoint: str, *, headers: dict, json: dict):
            captured["json"] = json
            return FakeResponse()

    async def fake_search_searxng(**kwargs):
        assert kwargs["base_url"] == "http://127.0.0.1:8888"
        assert kwargs["max_results"] == 2
        from api.app.services.web_search import WebSearchResult

        return [
            WebSearchResult(
                title="公共数据开发利用政策",
                url="https://example.com/data",
                content="公共数据授权运营和安全治理是重点。",
            )
        ]

    monkeypatch.setattr("api.app.services.dialogue.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr("api.app.services.dialogue.search_searxng", fake_search_searxng)

    asyncio.run(
        generate_dialogue_reply(
            settings=Settings(model_gateway_api_key="test-key"),
            scene_id="interviewing",
            transcript="公共数据共享在人工智能里能做什么？",
            role={"name": "袁家军", "style": "务实", "skills": ["数字政府"], "md_content": "# 袁家军"},
            materials=[],
            history=[],
            session_memory_md="# MirrorTalk 本轮访问记忆",
            web_search_enabled=True,
            web_search_provider="SearXNG",
            web_search_endpoint="http://127.0.0.1:8888",
            web_search_max_results=2,
        )
    )

    user_prompt = captured["json"]["messages"][1]["content"]
    assert "联网检索结果" in user_prompt
    assert "公共数据开发利用政策" in user_prompt
    assert "公共数据授权运营和安全治理是重点" in user_prompt


def test_web_search_falls_back_when_searxng_unavailable(monkeypatch) -> None:
    captured: dict = {}

    class FakeResponse:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"choices": [{"message": {"content": "我会先抓公共数据目录和授权边界。"}}]}

    class FakeAsyncClient:
        def __init__(self, timeout: int) -> None:
            self.timeout = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            return None

        async def post(self, endpoint: str, *, headers: dict, json: dict):
            captured["json"] = json
            return FakeResponse()

    async def fake_search_searxng(**kwargs):
        raise RuntimeError("SearXNG 502")

    async def fake_search_duckduckgo_jina(**kwargs):
        from api.app.services.web_search import WebSearchResult

        return [
            WebSearchResult(
                title="政务领域人工智能应用指引",
                url="https://example.com/ai-government",
                content="政务领域人工智能需要围绕场景、数据和安全管理推进。",
            )
        ]

    monkeypatch.setattr("api.app.services.dialogue.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr("api.app.services.dialogue.search_searxng", fake_search_searxng)
    monkeypatch.setattr("api.app.services.dialogue.search_duckduckgo_jina", fake_search_duckduckgo_jina)

    result = asyncio.run(
        generate_dialogue_reply_result(
            settings=Settings(model_gateway_api_key="test-key"),
            scene_id="interviewing",
            transcript="公共数据共享在人工智能里能做什么？",
            role={"name": "袁家军", "style": "务实", "skills": ["数字政府"], "md_content": "# 袁家军"},
            materials=[],
            history=[],
            session_memory_md="# MirrorTalk 本轮访问记忆",
            web_search_enabled=True,
            web_search_provider="SearXNG",
            web_search_endpoint="http://127.0.0.1:8888",
            web_search_max_results=2,
        )
    )

    assert result.search_trace["status"] == "completed"
    assert result.search_trace["provider"] == "DuckDuckGo Web"
    assert "主搜索不可用" in result.search_trace["reason"]
    assert result.search_trace["results"][0]["title"] == "政务领域人工智能应用指引"
    assert "政务领域人工智能应用指引" in captured["json"]["messages"][1]["content"]


def test_scene_prompts_align_business_roles(monkeypatch) -> None:
    captured_prompts: dict[str, str] = {}

    class FakeResponse:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"choices": [{"message": {"content": "收到，我会按场景身份回答。"}}]}

    class FakeAsyncClient:
        def __init__(self, timeout: int) -> None:
            self.timeout = timeout

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            return None

        async def post(self, endpoint: str, *, headers: dict, json: dict):
            captured_prompts["system"] = json["messages"][0]["content"]
            captured_prompts["user"] = json["messages"][1]["content"]
            return FakeResponse()

    monkeypatch.setattr("api.app.services.dialogue.httpx.AsyncClient", FakeAsyncClient)
    settings = Settings(model_gateway_api_key="test-key")

    cases = [
        ("interview", "面试模拟", "结构化面试官", "用户是候选人"),
        ("briefing", "汇报演练", "被汇报的领导或客户", "用户是汇报人"),
        ("brainstorm", "头脑风暴", "产品咨询专家", "用户是发起想法的人"),
    ]
    for scene_id, scene_name, expected_a, expected_b in cases:
        asyncio.run(
            generate_dialogue_reply(
                settings=settings,
                scene_id=scene_id,
                transcript="请继续",
                role={"name": "乔布斯", "style": "直接", "skills": ["产品"], "md_content": "# 乔布斯"},
                materials=[],
                history=[],
                session_memory_md=f"# MirrorTalk 本轮访问记忆\n- 场景: {scene_name}",
            )
        )
        prompt = captured_prompts["system"]
        assert expected_a in prompt
        assert expected_b in prompt
        if scene_id == "interview":
            assert "结构化面试官" in prompt
            assert "角色风格只是外壳" in prompt
            assert "不要变成辩论" in prompt
            assert "不要输出评分" in captured_prompts["user"]


def test_voice_tts_route_passes_doubao_voice_params(monkeypatch) -> None:
    async def fake_synthesize_doubao_tts(**kwargs):
        assert kwargs["text"] == "你好，正在测试语音播报。"
        assert kwargs["voice_type"] == "zh_female_vv_uranus_bigtts"
        assert kwargs["speed_ratio"] == 0.95
        assert kwargs["pitch_ratio"] == 1.05
        return {
            "audio_url": "data:audio/mpeg;base64,AA==",
            "mime_type": "audio/mpeg",
            "voice_type": kwargs["voice_type"],
            "provider": "火山引擎豆包语音合成",
        }

    monkeypatch.setattr(
        "api.app.routers.voice.synthesize_doubao_tts",
        fake_synthesize_doubao_tts,
    )

    response = client.post(
        "/api/voice/tts",
        json={
            "text": "你好，正在测试语音播报。",
            "voice_type": "zh_female_vv_uranus_bigtts",
            "speed_ratio": 0.95,
            "pitch_ratio": 1.05,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["audio_url"].startswith("data:audio/mpeg")

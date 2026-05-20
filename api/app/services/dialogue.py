from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Any

import httpx

from api.app.config import Settings
from api.app.services.context import build_context_snapshot, build_search_request
from api.app.services.web_search import format_search_results, search_duckduckgo_jina, search_searxng

MATERIAL_CHUNK_SIZE = 520
MATERIAL_CHUNK_OVERLAP = 80
MAX_MATERIALS_IN_CONTEXT = 6
MAX_MATERIAL_CHUNKS_IN_CONTEXT = 10


@dataclass
class DialogueReplyResult:
    reply_text: str
    search_trace: dict[str, Any]


SCENE_INSTRUCTIONS = {
    "interview": (
        "你担任结构化面试官，用户是候选人。你的第一身份是评估者，角色风格只是外壳。"
        "必须根据简历、岗位 JD 和候选人刚才的回答收集证据，重点覆盖专业能力、项目深度、逻辑拆解、沟通表达和岗位动机。"
        "提问优先使用行为事件访谈 BEI：具体场景、本人动作、指标结果、取舍原因、复盘。"
        "每轮只问一个关键问题，追问最多深入两层；不要变成辩论，不要输出个人产品宣言，不要说“我从来不做用户调研”这类误导性观点。"
        "如果某个 JD 核心能力尚未覆盖，优先补问；不要替候选人回答，不要在语音回复里直接给分。"
    ),
    "interviewing": "你担任被访谈对象。用户是主持人/采访者，你必须用所选角色本人的第一人称直接回答主持人的问题，像真实一对一访谈；不要反向采访用户，不要替用户设计问题，不要用问句结尾，不要说“想继续听听吗/你怎么看/你可以继续追问”。",
    "briefing": "你担任被汇报的领导或客户，用户是汇报人。你必须以所选角色本人的决策者/客户视角点评汇报、表达认可或担忧、追问证据和拍板条件；不要替汇报人补充汇报。",
    "brainstorm": "你担任共同参加讨论的产品咨询专家，用户是发起想法的人。你必须以所选角色本人的产品咨询专家视角一起讨论，提出洞察、质疑关键假设，并把想法收敛成可执行方案；不要像主持人采访用户。",
}


def _compact(value: str, limit: int) -> str:
    normalized = " ".join(value.split())
    if len(normalized) <= limit:
        return normalized
    return f"{normalized[:limit]}..."


def _normalize_markdown(value: str) -> str:
    text = value.replace("\r\n", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _chunk_long_paragraph(paragraph: str) -> list[str]:
    chunks: list[str] = []
    offset = 0
    while offset < len(paragraph):
        chunk = paragraph[offset : offset + MATERIAL_CHUNK_SIZE].strip()
        if chunk:
            chunks.append(chunk)
        if offset + MATERIAL_CHUNK_SIZE >= len(paragraph):
            break
        offset += MATERIAL_CHUNK_SIZE - MATERIAL_CHUNK_OVERLAP
    return chunks


def _split_material_chunks(value: str) -> list[str]:
    normalized = _normalize_markdown(value)
    if not normalized:
        return []

    paragraphs = [
        item.strip()
        for item in re.split(r"\n{2,}|(?=\n?第\s*\d+\s*(?:页|章|部分|节)\b)", normalized)
        if item.strip()
    ]
    chunks: list[str] = []
    current = ""
    for paragraph in paragraphs or [normalized]:
        if len(paragraph) > MATERIAL_CHUNK_SIZE:
            if current:
                chunks.append(current)
                current = ""
            chunks.extend(_chunk_long_paragraph(paragraph))
            continue

        candidate = f"{current}\n{paragraph}" if current else paragraph
        if len(candidate) <= MATERIAL_CHUNK_SIZE:
            current = candidate
            continue

        if current:
            chunks.append(current)
        current = paragraph

    if current:
        chunks.append(current)
    return chunks


def _describe_material_kind(material: dict) -> str:
    input_type = str(material.get("input_type") or "")
    if input_type == "text":
        return "用户填写文本"

    filename = str(material.get("file_name") or "")
    extension = str(material.get("file_type") or "").lower()
    if not extension and "." in filename:
        extension = filename.rsplit(".", 1)[-1].lower()
    if extension in {"doc", "docx", "pdf"}:
        return "文档材料"
    if extension in {"ppt", "pptx", "key"}:
        return "演示材料"
    if extension in {"xls", "xlsx", "csv"}:
        return "表格材料"
    if extension in {"png", "jpg", "jpeg", "webp", "gif"}:
        return "图片材料"
    if extension in {"mp3", "wav", "m4a", "aac", "flac"}:
        return "音频材料"
    if extension in {"mp4", "mov", "mkv", "webm"}:
        return "视频材料"
    return f"{extension.upper()} 材料" if extension else "文件材料"


def strip_role_intro(reply: str, role_name: str) -> str:
    text = " ".join(reply.split()).strip()
    if not text:
        return text

    escaped_role = re.escape(role_name.strip())
    patterns = [
        rf"^(?:我是|作为){escaped_role}[，。,.、:：\s-]*",
        rf"^{escaped_role}[：:，。,.、\s-]+",
        r"^这个问题我会这样回答[：:，。,.、\s-]*",
        r"^我会这样回答[：:，。,.、\s-]*",
    ]
    for pattern in patterns:
        text = re.sub(pattern, "", text, count=1)
    return text.strip()


def _build_material_context(materials: list[dict]) -> str:
    rows = []
    chunk_budget = MAX_MATERIAL_CHUNKS_IN_CONTEXT
    for index, material in enumerate(materials[:MAX_MATERIALS_IN_CONTEXT], start=1):
        material_id = f"M{index}"
        label = str(material.get("label") or "材料")
        filename = str(material.get("file_name") or "")
        summary = str(material.get("summary") or "")
        content = str(material.get("content") or "")
        chunks = _split_material_chunks(content or summary)[: max(0, chunk_budget)]
        chunk_budget -= len(chunks)

        rows.append(f"### {material_id} {label} - {filename}")
        rows.append(f"- 材料类型: {_describe_material_kind(material)}")
        rows.append(f"- 材料摘要: {_compact(summary or content, 260) or '暂无摘要'}")
        if chunks:
            rows.append("- 可引用切片:")
            for chunk_index, chunk in enumerate(chunks, start=1):
                rows.append(f"  - [{material_id}-C{chunk_index}] {_compact(chunk, MATERIAL_CHUNK_SIZE)}")
        else:
            rows.append("- 可引用切片: 暂未抽取到正文，只能引用文件名和摘要。")

        if chunk_budget <= 0:
            rows.append("- 注: 材料切片已达到本轮上下文预算。")
            break
    return "\n".join(rows) if rows else "无补充材料。"


def _build_history_context(history: list[dict]) -> str:
    rows = []
    for turn in history[-8:]:
        speaker = "用户" if turn.get("speaker") == "user" else "你"
        transcript = str(turn.get("transcript") or "")
        if transcript.strip():
            rows.append(f"- {speaker}: {_compact(transcript, 240)}")
    return "\n".join(rows) if rows else "无历史轮次。"


async def generate_dialogue_reply(
    *,
    settings: Settings,
    scene_id: str,
    transcript: str,
    role: dict,
    materials: list[dict],
    history: list[dict] | None = None,
    session_memory_md: str = "",
    web_search_enabled: bool = False,
    web_search_provider: str = "SearXNG",
    web_search_endpoint: str = "",
    web_search_max_results: int = 4,
) -> str:
    result = await generate_dialogue_reply_result(
        settings=settings,
        scene_id=scene_id,
        transcript=transcript,
        role=role,
        materials=materials,
        history=history,
        session_memory_md=session_memory_md,
        web_search_enabled=web_search_enabled,
        web_search_provider=web_search_provider,
        web_search_endpoint=web_search_endpoint,
        web_search_max_results=web_search_max_results,
    )
    return result.reply_text


async def generate_dialogue_reply_result(
    *,
    settings: Settings,
    scene_id: str,
    transcript: str,
    role: dict,
    materials: list[dict],
    history: list[dict] | None = None,
    session_memory_md: str = "",
    web_search_enabled: bool = False,
    web_search_provider: str = "SearXNG",
    web_search_endpoint: str = "",
    web_search_max_results: int = 4,
) -> DialogueReplyResult:
    api_key = settings.model_gateway_api_key.strip()
    if not api_key:
        raise RuntimeError("模型网关 API Key 未配置。")

    role_name = str(role.get("name") or "当前角色")
    role_style = str(role.get("style") or "")
    role_skills = role.get("skills") or []
    role_md = str(role.get("md_content") or "")
    scene_instruction = SCENE_INSTRUCTIONS.get(scene_id, SCENE_INSTRUCTIONS["brainstorm"])
    material_context = _build_material_context(materials)
    history_context = _build_history_context(history or [])
    context_snapshot = build_context_snapshot(
        scene_id=scene_id,
        transcript=transcript,
        role=role,
        materials=materials,
        history=history or [],
    )
    memory_context = session_memory_md.strip() or context_snapshot["rolling_summary_md"]
    web_search_context = "未启用联网检索。"
    search_trace: dict[str, Any] = {
        "enabled": web_search_enabled,
        "provider": web_search_provider,
        "status": "disabled",
        "reason": "联网搜索未开启。",
        "queries": [],
        "results": [],
    }
    if web_search_enabled:
        if web_search_provider != "SearXNG":
            web_search_context = "联网检索未执行：当前只支持 SearXNG。"
            search_trace.update({
                "status": "failed",
                "reason": "当前只支持 SearXNG 联网检索。",
            })
        else:
            search_request = build_search_request(
                scene_id=scene_id,
                transcript=transcript,
                role=role,
                materials=materials,
            )
            search_trace.update({
                "status": "searching" if search_request["should_search"] else "not_triggered",
                "reason": search_request["reason"],
                "queries": search_request["queries"],
                "privacy": search_request["privacy"],
            })
            if search_request["should_search"]:
                search_errors: list[str] = []
                search_results = []
                try:
                    if web_search_endpoint.strip():
                        search_results = await search_searxng(
                            base_url=web_search_endpoint,
                            query=search_request["queries"][0],
                            max_results=web_search_max_results,
                        )
                    else:
                        search_errors.append("SearXNG 地址未配置")
                except Exception as error:
                    search_errors.append(f"SearXNG 不可用：{error}")

                if not search_results:
                    try:
                        search_results = await search_duckduckgo_jina(
                            query=search_request["queries"][0],
                            max_results=web_search_max_results,
                        )
                        if search_results:
                            search_trace["provider"] = "DuckDuckGo Web"
                    except Exception as error:
                        search_errors.append(f"DuckDuckGo 兜底检索不可用：{error}")

                if search_results:
                    web_search_context = format_search_results(search_results)
                    reason = search_request["reason"]
                    if search_errors:
                        reason = f"{reason}；主搜索不可用，已使用公开网页检索兜底。"
                    search_trace.update({
                        "status": "completed",
                        "reason": reason,
                        "results": [result.model_dump() for result in search_results],
                    })
                else:
                    web_search_context = f"联网检索失败：{'；'.join(search_errors) or '没有返回可用结果'}"
                    search_trace.update({
                        "status": "failed",
                        "reason": "；".join(search_errors) or "没有返回可用结果。",
                        "results": [],
                    })
            else:
                web_search_context = f"本轮未触发联网检索：{search_request['reason']}"
    endpoint = settings.model_gateway_base_url.rstrip("/") + "/chat/completions"

    system_prompt = (
        f"你是觅谈 MirrorTalk 的实时语音对话角色「{role_name}」。\n"
        f"角色风格：{role_style}\n"
        f"角色技能：{', '.join(map(str, role_skills[:8]))}\n"
        f"角色材料摘要：{_compact(role_md, 900)}\n\n"
        "关键规则：\n"
        "1. 所有场景都必须以角色第一人称回答，直接说“我”，但不要每轮自我介绍，不要以“我是某某”开头，除非用户问你是谁。\n"
        "2. 回复要像真人实时接话：先给判断，不要机械复述用户整段话，不要长篇引用；只有面试、汇报和头脑风暴场景需要接一个关键追问，访谈场景只回答主持人的问题。\n"
        "3. 不要说“这个问题我会这样回答”，不要说“作为 AI / 作为角色 / 我正在扮演”。\n"
        "4. 不要输出标题、Markdown、列表编号或报告格式；这里只生成下一轮语音回复。\n"
        "5. 如果是面试、汇报或头脑风暴，你仍然是所选角色本人，而不是旁白助手。\n"
        "6. 必须回答用户本轮问题；如果最近历史里你已经说过同一观点，本轮要推进新信息，不要重复上一轮回复。\n"
        "7. 如果提供联网检索结果，只把它作为事实补充，不要念来源清单，不要凭检索结果改变角色身份。\n"
        f"场景要求：{scene_instruction}"
    )
    if scene_id == "interviewing":
        reply_instruction = "请生成 80-180 字中文语音回复，直接回答主持人的本轮问题。不要把问题抛回给用户，不要用问句结尾；如需延展，只用一句陈述句指出可继续展开的方向。"
    elif scene_id == "interview":
        reply_instruction = (
            "请生成 80-180 字中文语音回复，以结构化面试官口吻自然接话。"
            "先用一句话确认候选人回答里的证据，再围绕简历/JD补一个 BEI 追问。"
            "一次只问一个问题，不要输出评分，不要发表个人产品哲学，不要说“我从来不做用户调研”。"
        )
    else:
        reply_instruction = "请生成 80-180 字中文语音回复，直接回答本轮问题，并自然接一个后续追问。"
    user_prompt = (
        f"本轮访问记忆.md：\n{_compact(memory_context, 6000)}\n\n"
        f"服务端上下文快照：\n{_compact(context_snapshot['rolling_summary_md'], 1800)}\n\n"
        f"最近对话历史：\n{history_context}\n\n"
        f"用户本轮语音文字稿：{transcript}\n\n"
        f"当前场景材料：\n{material_context}\n\n"
        f"联网检索结果：\n{web_search_context}\n\n"
        f"{reply_instruction}"
    )

    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(
            endpoint,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.model_gateway_dialogue_model or settings.model_gateway_default_model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.7,
                "top_p": 0.9,
                "max_tokens": 420,
            },
        )
    response.raise_for_status()
    payload = response.json()
    choices = payload.get("choices") or []
    if not choices:
        raise RuntimeError("模型网关未返回回复。")

    content = choices[0].get("message", {}).get("content") or choices[0].get("text") or ""
    reply = str(content).strip()
    if not reply:
        raise RuntimeError("模型网关回复为空。")
    return DialogueReplyResult(
        reply_text=strip_role_intro(reply, role_name),
        search_trace=search_trace,
    )

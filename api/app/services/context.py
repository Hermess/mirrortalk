from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone
from typing import Any


DEFAULT_CONTEXT_BUDGET = {
    "model_context_window": 128000,
    "system_prompt_ratio": 0.10,
    "role_profile_ratio": 0.08,
    "rolling_summary_ratio": 0.10,
    "recent_turns_ratio": 0.30,
    "material_chunks_ratio": 0.25,
    "search_results_ratio": 0.10,
    "reserved_for_output": 0.07,
}

MATERIAL_CHUNK_SIZE = 520
MATERIAL_CHUNK_OVERLAP = 80
MAX_SELECTED_CHUNKS = 8


SCENE_SEARCH_POLICIES = {
    "interviewing": {
        "enabled_by_default": True,
        "type": "fact_lookup",
        "reason": "访谈对象需要事实背景支撑第一视角回答。",
    },
    "brainstorm": {
        "enabled_by_default": True,
        "type": "market_context",
        "reason": "产品风暴可补充外部事实和竞品线索。",
    },
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _stable_id(prefix: str, value: str) -> str:
    digest = hashlib.sha1(value.encode("utf-8")).hexdigest()[:12]
    return f"{prefix}_{digest}"


def _compact(value: str, limit: int) -> str:
    normalized = " ".join(str(value or "").split())
    if len(normalized) <= limit:
        return normalized
    return normalized[: max(0, limit - 1)].rstrip() + "…"


def _normalize_text(value: str) -> str:
    text = str(value or "").replace("\r\n", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _material_filename(material: dict[str, Any]) -> str:
    return str(material.get("file_name") or material.get("fileName") or "")


def _material_label(material: dict[str, Any]) -> str:
    return str(material.get("label") or "材料")


def _material_content(material: dict[str, Any]) -> str:
    return str(material.get("content") or material.get("summary") or "")


def _material_summary(material: dict[str, Any]) -> str:
    return str(material.get("summary") or "")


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


def split_material_chunks(value: str) -> list[str]:
    normalized = _normalize_text(value)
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


def _tokenize_query_source(value: str) -> list[str]:
    stopwords = {
        "你好",
        "您好",
        "请问",
        "想问",
        "觉得",
        "就是",
        "一下",
        "这个",
        "事情",
        "我们",
        "可以",
        "什么",
        "如何",
        "怎么看",
        "作为",
    }
    normalized = re.sub(r"[，。！？、：；,.!?:;\s\"'“”‘’（）()【】\[\]{}<>《》]", " ", value)
    tokens = [item.strip() for item in normalized.split() if item.strip()]

    Chinese_keyword_pattern = re.compile(
        r"(数字政府|公共数据|数据共享|人工智能|数据要素|故宫|一网通办|政务服务|模型网关|AI工具|大模型|用户访谈|产品风暴|竞品|数据资源)"
    )
    keyword_tokens = Chinese_keyword_pattern.findall(value)
    all_tokens = keyword_tokens if keyword_tokens else tokens
    filtered: list[str] = []
    for token in all_tokens:
        token = token.strip()
        if not token or token in stopwords or len(token) < 2:
            continue
        if len(token) > 18:
            continue
        if token not in filtered:
            filtered.append(token)
    return filtered


def _rewrite_search_queries(transcript: str, role_name: str) -> list[str]:
    source = transcript
    if role_name:
        source = source.replace(role_name, "")
    source = source.replace("元书记", "").replace("袁书记", "")
    source = re.sub(r"^[^，。！？]{0,10}(您好|你好)[，。！？\s]*", "", source)
    source = re.sub(r"(请检索|检索|公开资料|第一人称|回答|这件事|最该|先抓|再用|用)", " ", source)

    tokens = _tokenize_query_source(source)
    if not tokens:
        fallback = _compact(source, 40)
        return [fallback] if fallback else []

    first = " ".join(tokens[:5])
    second = " ".join(tokens[5:10])
    return [query for query in [_compact(first, 40), _compact(second, 40)] if query]


def build_search_request(
    *,
    scene_id: str,
    transcript: str,
    role: dict[str, Any],
    materials: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    role_name = str(role.get("name") or "")
    policy = SCENE_SEARCH_POLICIES.get(scene_id)
    queries = _rewrite_search_queries(transcript, role_name)
    material_names = [
        _compact(_material_filename(material) or _material_label(material), 40)
        for material in (materials or [])[:4]
    ]

    should_search = bool(policy and queries)
    return {
        "should_search": should_search,
        "search_type": policy["type"] if policy else "none",
        "queries": queries[:2],
        "query_source": {
            "turn_id": _stable_id("turn", transcript),
            "raw_text": _compact(transcript, 240),
            "material_names": [name for name in material_names if name],
            "rewrite_method": "rule_based_query_rewrite_v1",
        },
        "privacy": {
            "uses_material_body": False,
            "redaction": "only transcript, material filenames and labels may enter search query",
        },
        "reason": policy["reason"] if policy else "当前场景默认不触发联网检索。",
    }


def _score_chunk(chunk: str, transcript: str, label: str, filename: str) -> tuple[int, list[str]]:
    reasons: list[str] = []
    score = 0
    keywords = _tokenize_query_source(transcript)
    for keyword in keywords:
        if keyword and keyword in chunk:
            score += 3
            reasons.append(f"匹配本轮关键词「{keyword}」")
    if label and label in transcript:
        score += 2
        reasons.append(f"匹配材料标签「{label}」")
    if filename and filename in transcript:
        score += 2
        reasons.append("匹配上传文件名")
    if score == 0:
        score = 1
        reasons.append("保留场景材料基础上下文")
    return score, reasons


def _build_material_chunk_candidates(
    *,
    materials: list[dict[str, Any]],
    transcript: str,
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    for material_index, material in enumerate(materials, start=1):
        label = _material_label(material)
        filename = _material_filename(material)
        chunks = split_material_chunks(_material_content(material) or _material_summary(material))
        if not chunks and (_material_summary(material) or filename):
            chunks = [_material_summary(material) or filename]

        for chunk_index, chunk in enumerate(chunks, start=1):
            chunk_id = f"M{material_index}-C{chunk_index}"
            score, reasons = _score_chunk(chunk, transcript, label, filename)
            candidates.append(
                {
                    "chunk_id": chunk_id,
                    "material_index": material_index - 1,
                    "chunk_index": chunk_index - 1,
                    "label": label,
                    "filename": filename,
                    "score": score,
                    "reason": "；".join(reasons),
                    "content": _compact(chunk, MATERIAL_CHUNK_SIZE),
                }
            )
    return sorted(candidates, key=lambda item: item["score"], reverse=True)


def _build_rolling_summary(
    *,
    scene_id: str,
    transcript: str,
    role_name: str,
    history: list[dict[str, Any]],
    selected_chunks: list[dict[str, Any]],
) -> str:
    user_turns = [
        str(turn.get("transcript") or "")
        for turn in history
        if turn.get("speaker") == "user" and str(turn.get("transcript") or "").strip()
    ]
    assistant_turns = [
        str(turn.get("transcript") or "")
        for turn in history
        if turn.get("speaker") == "assistant" and str(turn.get("transcript") or "").strip()
    ]
    chunk_lines = [
        f"- {chunk['chunk_id']}（{chunk['label']}）：{_compact(chunk['content'], 120)}"
        for chunk in selected_chunks[:4]
    ] or ["- 暂无可用材料切片。"]

    return "\n".join(
        [
            "# MirrorTalk Context Snapshot",
            "",
            "## 已确认事实",
            f"- 当前场景: {scene_id}",
            f"- 当前角色: {role_name or '未命名角色'}",
            f"- 本轮用户输入: {_compact(transcript, 220)}",
            *chunk_lines,
            "",
            "## 用户本轮立场/需求",
            f"- {_compact(user_turns[-1], 220) if user_turns else _compact(transcript, 220)}",
            "",
            "## 角色已表达观点",
            f"- {_compact(assistant_turns[-1], 220) if assistant_turns else '本轮尚未形成角色回复。'}",
            "",
            "## 未解决问题",
            "- 下一轮必须围绕用户本轮真实问题推进，不复述上一轮答案。",
            "",
            "## 下一轮应避免重复",
            f"- 避免重复: {_compact(assistant_turns[-1], 180) if assistant_turns else '无'}",
        ]
    )


def build_context_snapshot(
    *,
    scene_id: str,
    transcript: str,
    role: dict[str, Any],
    materials: list[dict[str, Any]] | None = None,
    history: list[dict[str, Any]] | None = None,
    model_context_window: int = 128000,
) -> dict[str, Any]:
    role_name = str(role.get("name") or "")
    material_candidates = _build_material_chunk_candidates(
        materials=materials or [],
        transcript=transcript,
    )
    selected_chunks = material_candidates[:MAX_SELECTED_CHUNKS]
    selected_chunk_ids = [chunk["chunk_id"] for chunk in selected_chunks]
    turn_id = _stable_id("turn", transcript)
    search_request = build_search_request(
        scene_id=scene_id,
        transcript=transcript,
        role=role,
        materials=materials or [],
    )
    rolling_summary_md = _build_rolling_summary(
        scene_id=scene_id,
        transcript=transcript,
        role_name=role_name,
        history=history or [],
        selected_chunks=selected_chunks,
    )
    budget = {
        **DEFAULT_CONTEXT_BUDGET,
        "model_context_window": model_context_window,
    }

    return {
        "id": _stable_id("ctx", f"{scene_id}|{role_name}|{transcript}|{selected_chunk_ids}"),
        "created_at": _now_iso(),
        "scene_id": scene_id,
        "turn_id": turn_id,
        "context_budget": budget,
        "rolling_summary_md": rolling_summary_md,
        "recent_turn_ids": [
            str(turn.get("id") or _stable_id("turn", str(turn.get("transcript") or "")))
            for turn in (history or [])[-8:]
        ],
        "selected_chunk_ids": selected_chunk_ids,
        "material_chunks": selected_chunks,
        "retrieval_trace": {
            "query_source": {
                **search_request["query_source"],
                "turn_id": turn_id,
                "rewritten_queries": search_request["queries"],
            },
            "candidate_chunks": material_candidates,
            "selected_chunk_ids": selected_chunk_ids,
        },
    }

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any


REPORT_TYPES = {
    "interview": "AI 面试评价报告",
    "interviewing": "AI 访谈报告",
    "briefing": "AI 汇报方案结论报告",
    "brainstorm": "AI 产品风暴结论报告",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _compact(value: str, limit: int = 160) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    text = re.sub(r"^(你好，?|您好，?|我觉得|我想|就是|然后|这个|那个|嗯|呃|啊)+", "", text).strip()
    if not text:
        return "信息不足"
    if len(text) <= limit:
        return text
    return text[: max(0, limit - 1)].rstrip() + "…"


def _material_filename(material: dict[str, Any]) -> str:
    return str(material.get("file_name") or material.get("fileName") or "")


def _material_label(material: dict[str, Any]) -> str:
    return str(material.get("label") or "材料")


def _material_source(material: dict[str, Any]) -> str:
    return str(material.get("source") or "")


def _material_summary(material: dict[str, Any]) -> str:
    return str(material.get("summary") or "")


def _input_scope(materials: list[dict[str, Any]]) -> dict[str, Any]:
    uploaded_files = [
        _material_filename(material)
        for material in materials
        if _material_source(material) == "uploaded" and _material_filename(material)
    ]
    manual_inputs = [
        {
            "label": _material_label(material),
            "summary": _compact(_material_summary(material), 120),
        }
        for material in materials
        if _material_source(material) != "uploaded"
    ]
    return {
        "uploaded_files": uploaded_files,
        "manual_inputs": manual_inputs,
    }


def _pair_turns(turns: list[dict[str, Any]]) -> list[dict[str, Any]]:
    pairs: list[dict[str, Any]] = []
    pending_user: dict[str, Any] | None = None
    for turn in turns:
        if turn.get("speaker") == "user":
            pending_user = turn
            continue
        if turn.get("speaker") == "assistant" and pending_user:
            pairs.append(
                {
                    "question": _compact(str(pending_user.get("transcript") or ""), 180),
                    "answer_synthesis": _compact(str(turn.get("transcript") or ""), 220),
                    "timestamp": str(turn.get("timestamp") or pending_user.get("timestamp") or ""),
                }
            )
            pending_user = None
    return pairs


def _build_sections(scene_id: str, role_name: str, turns: list[dict[str, Any]]) -> list[dict[str, Any]]:
    pairs = _pair_turns(turns)
    if scene_id == "interviewing":
        return [
            {
                "title": "关键问答提纲",
                "items": pairs or [
                    {
                        "question": "信息不足",
                        "answer_synthesis": "尚未形成可整理的被访谈对象第一视角回答。",
                        "timestamp": "",
                    }
                ],
            },
            {
                "title": "受访对象观点归纳",
                "items": [
                    {
                        "text": _compact(pair["answer_synthesis"], 180),
                        "source_question": _compact(pair["question"], 80),
                    }
                    for pair in pairs[:5]
                ],
            },
        ]

    if scene_id == "interview":
        return [
            {
                "title": "面试关键题目与回答评估",
                "items": [
                    {
                        "question": pair["question"],
                        "candidate_answer": pair["answer_synthesis"],
                        "evaluation": "需从岗位匹配、证据强度、STAR 完整度和追问风险继续评估。",
                    }
                    for pair in pairs
                ],
            }
        ]

    if scene_id == "briefing":
        return [
            {
                "title": "被汇报对象意见",
                "items": [
                    {
                        "reported_point": pair["question"],
                        "review_opinion": pair["answer_synthesis"],
                        "decision_focus": "需要明确结果证据、资源诉求、风险边界和下一步拍板事项。",
                    }
                    for pair in pairs
                ],
            }
        ]

    return [
        {
            "title": "产品风暴结论",
            "items": [
                {
                    "initial_idea": pair["question"],
                    "expert_challenge": pair["answer_synthesis"],
                    "next_step": "沉淀为目标用户、核心痛点、最小方案、验证指标和下一步 ToDo。",
                }
                for pair in pairs
            ],
        }
    ]


def build_report_draft(
    *,
    scene_id: str,
    scene_name: str,
    role_name: str,
    materials: list[dict[str, Any]],
    turns: list[dict[str, Any]],
) -> dict[str, Any]:
    report_type = REPORT_TYPES.get(scene_id, "AI 场景报告")
    sections = _build_sections(scene_id, role_name, turns)
    return {
        "report_type": report_type,
        "status": "draft",
        "scene_id": scene_id,
        "scene_name": scene_name,
        "role_name": role_name,
        "generated_at": _now_iso(),
        "input_scope": _input_scope(materials),
        "verdict": f"{report_type}草案已生成，等待报告模型进一步润色与校验。",
        "summary": f"本草案由服务端根据{scene_name or scene_id}对话文字稿、手填输入摘要和上传文件名生成。",
        "sections": sections,
    }

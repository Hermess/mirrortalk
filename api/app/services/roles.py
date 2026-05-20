from copy import deepcopy
from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from fastapi import HTTPException

from api.app.data.nuwa_roles import NUWA_ROLE_TEMPLATES
from api.app.schemas.roles import RoleCreatePayload, RoleUpdatePayload, RoleVersionPayload

_roles: dict[str, dict] = {}
_role_versions: dict[str, list[dict]] = {}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _profile(style: Optional[str], skills: Optional[list[str]], md_content: str) -> dict:
    first_content_line = next(
        (line.strip("# ").strip() for line in md_content.splitlines() if line.strip()),
        "未命名角色",
    )

    return {
        "style": style or first_content_line,
        "skills": skills or [],
        "summary": first_content_line,
    }


def list_system_roles() -> list[dict]:
    return [
        {
            **deepcopy(role),
            "source_type": "system",
            "editable": False,
            "enabled": True,
            "version": 1,
            "parsed_profile": {
                "style": role["style"],
                "skills": deepcopy(role["skills"]),
                "summary": role["md_content"].splitlines()[0].strip("# "),
            },
        }
        for role in NUWA_ROLE_TEMPLATES
    ]


def _find_system_role(system_role_id: str) -> dict:
    for role in list_system_roles():
        if role["id"] == system_role_id:
            return role
    raise HTTPException(status_code=404, detail="系统角色不存在")


def _to_role_response(role: dict) -> dict:
    current_version = next(
        version for version in _role_versions[role["id"]] if version["id"] == role["current_version_id"]
    )
    return {
        **deepcopy(role),
        "version": current_version["version"],
        "md_content": current_version["md_content"],
        "parsed_profile": deepcopy(current_version["parsed_profile"]),
    }


def list_user_roles(user_id: str) -> list[dict]:
    return [
        _to_role_response(role)
        for role in _roles.values()
        if role["user_id"] == user_id and role["status"] != "deleted"
    ]


def get_user_role(user_id: str, role_id: str) -> dict:
    role = _roles.get(role_id)
    if not role or role["user_id"] != user_id or role["status"] == "deleted":
        raise HTTPException(status_code=404, detail="角色不存在")
    return _to_role_response(role)


def _create_role(
    user_id: str,
    name: str,
    md_content: str,
    style: Optional[str],
    skills: list[str],
    source_type: str,
    source_role_id: Optional[str] = None,
) -> dict:
    now = _now()
    role_id = str(uuid4())
    version_id = str(uuid4())
    parsed_profile = _profile(style, skills, md_content)
    role = {
        "id": role_id,
        "user_id": user_id,
        "name": name,
        "source_type": source_type,
        "source_role_id": source_role_id,
        "is_favorite": False,
        "is_default": False,
        "current_version_id": version_id,
        "status": "active",
        "created_at": now,
        "updated_at": now,
    }
    _roles[role_id] = role
    _role_versions[role_id] = [
        {
            "id": version_id,
            "role_id": role_id,
            "version": 1,
            "md_content": md_content,
            "parsed_profile": parsed_profile,
            "created_at": now,
        }
    ]
    return _to_role_response(role)


def create_custom_role(user_id: str, payload: RoleCreatePayload) -> dict:
    return _create_role(
        user_id=user_id,
        name=payload.name,
        md_content=payload.md_content,
        style=payload.style,
        skills=payload.skills,
        source_type="custom",
    )


def copy_system_role(user_id: str, system_role_id: str) -> dict:
    system_role = _find_system_role(system_role_id)
    profile = system_role["parsed_profile"]
    return _create_role(
        user_id=user_id,
        name=system_role["name"],
        md_content=system_role["md_content"],
        style=profile["style"],
        skills=profile["skills"],
        source_type="copied_system",
        source_role_id=system_role["id"],
    )


def update_role(user_id: str, role_id: str, payload: RoleUpdatePayload) -> dict:
    role = _roles.get(role_id)
    if not role or role["user_id"] != user_id or role["status"] == "deleted":
        raise HTTPException(status_code=404, detail="角色不存在")

    if payload.name is not None:
        role["name"] = payload.name
    if payload.is_favorite is not None:
        role["is_favorite"] = payload.is_favorite
    if payload.is_default is not None:
        role["is_default"] = payload.is_default
    role["updated_at"] = _now()
    return _to_role_response(role)


def create_role_version(user_id: str, role_id: str, payload: RoleVersionPayload) -> dict:
    role = _roles.get(role_id)
    if not role or role["user_id"] != user_id or role["status"] == "deleted":
        raise HTTPException(status_code=404, detail="角色不存在")

    current_versions = _role_versions[role_id]
    next_version = max(version["version"] for version in current_versions) + 1
    version_id = str(uuid4())
    now = _now()
    parsed_profile = _profile(payload.style, payload.skills, payload.md_content)
    current_versions.append(
        {
            "id": version_id,
            "role_id": role_id,
            "version": next_version,
            "md_content": payload.md_content,
            "parsed_profile": parsed_profile,
            "created_at": now,
        }
    )
    role["current_version_id"] = version_id
    role["updated_at"] = now
    return _to_role_response(role)


def list_role_versions(user_id: str, role_id: str) -> list[dict]:
    get_user_role(user_id, role_id)
    return deepcopy(_role_versions[role_id])


def delete_role(user_id: str, role_id: str) -> None:
    role = _roles.get(role_id)
    if not role or role["user_id"] != user_id or role["status"] == "deleted":
        raise HTTPException(status_code=404, detail="角色不存在")
    role["status"] = "deleted"
    role["updated_at"] = _now()

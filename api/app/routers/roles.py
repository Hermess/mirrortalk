from fastapi import APIRouter, Depends

from api.app.dependencies import get_current_user_id
from api.app.schemas.roles import RoleCreatePayload, RoleUpdatePayload, RoleVersionPayload
from api.app.services.roles import (
    copy_system_role,
    create_custom_role,
    create_role_version,
    delete_role,
    get_user_role,
    list_role_versions,
    list_system_roles,
    list_user_roles,
    update_role,
)

router = APIRouter(tags=["roles"])


@router.get("/system-roles")
def get_system_roles() -> dict:
    return {
        "success": True,
        "message": "ok",
        "data": {
            "roles": list_system_roles(),
        },
    }


@router.get("/roles")
def get_roles(user_id: str = Depends(get_current_user_id)) -> dict:
    return {
        "success": True,
        "message": "ok",
        "data": {
            "roles": list_user_roles(user_id),
        },
    }


@router.post("/roles")
def post_role(payload: RoleCreatePayload, user_id: str = Depends(get_current_user_id)) -> dict:
    return {
        "success": True,
        "message": "角色已创建",
        "data": {
            "role": create_custom_role(user_id, payload),
        },
    }


@router.post("/roles/from-system/{system_role_id}")
def post_role_from_system(system_role_id: str, user_id: str = Depends(get_current_user_id)) -> dict:
    return {
        "success": True,
        "message": "系统角色已复制为个人角色",
        "data": {
            "role": copy_system_role(user_id, system_role_id),
        },
    }


@router.get("/roles/{role_id}")
def get_role(role_id: str, user_id: str = Depends(get_current_user_id)) -> dict:
    return {
        "success": True,
        "message": "ok",
        "data": {
            "role": get_user_role(user_id, role_id),
        },
    }


@router.put("/roles/{role_id}")
def put_role(
    role_id: str,
    payload: RoleUpdatePayload,
    user_id: str = Depends(get_current_user_id),
) -> dict:
    return {
        "success": True,
        "message": "角色已更新",
        "data": {
            "role": update_role(user_id, role_id, payload),
        },
    }


@router.post("/roles/{role_id}/versions")
def post_role_version(
    role_id: str,
    payload: RoleVersionPayload,
    user_id: str = Depends(get_current_user_id),
) -> dict:
    return {
        "success": True,
        "message": "角色版本已创建",
        "data": {
            "role": create_role_version(user_id, role_id, payload),
        },
    }


@router.get("/roles/{role_id}/versions")
def get_versions(role_id: str, user_id: str = Depends(get_current_user_id)) -> dict:
    return {
        "success": True,
        "message": "ok",
        "data": {
            "versions": list_role_versions(user_id, role_id),
        },
    }


@router.delete("/roles/{role_id}")
def delete_role_endpoint(role_id: str, user_id: str = Depends(get_current_user_id)) -> dict:
    delete_role(user_id, role_id)
    return {
        "success": True,
        "message": "角色已删除",
        "data": {},
    }

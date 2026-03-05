from __future__ import annotations

from pydantic import BaseModel


class LoginRequest(BaseModel):
    username: str
    password: str


class UserProfile(BaseModel):
    id: int
    username: str
    display_name: str


class ModuleItem(BaseModel):
    module_key: str
    display_name: str
    description: str | None = None
    kind: str
    service_base_url: str | None = None
    frontend_url: str | None = None

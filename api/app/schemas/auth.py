from pydantic import BaseModel, EmailStr


class RequestCodePayload(BaseModel):
    email: EmailStr


class LoginPayload(BaseModel):
    email: EmailStr
    verification_code: str

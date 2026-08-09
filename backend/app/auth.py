from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

import httpx
from fastapi import HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import Settings, get_settings

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(slots=True, frozen=True)
class AuthenticatedUser:
    id: UUID
    email: str | None
    access_token: str


async def require_user(request: Request) -> AuthenticatedUser:
    credentials: HTTPAuthorizationCredentials | None = await bearer_scheme(request)
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Faça login para continuar.")

    settings: Settings = get_settings()
    client: httpx.AsyncClient = request.app.state.http
    try:
        response = await client.get(
            f"{settings.supabase_url}/auth/v1/user",
            headers={
                "apikey": settings.publishable_key,
                "Authorization": f"Bearer {credentials.credentials}",
            },
            timeout=10,
        )
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Não foi possível validar a sessão.") from exc

    if response.status_code != 200:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão expirada ou inválida.")
    payload = response.json()
    try:
        user_id = UUID(payload["id"])
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Resposta de autenticação inválida.") from exc
    return AuthenticatedUser(user_id, payload.get("email"), credentials.credentials)

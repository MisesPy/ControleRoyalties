from __future__ import annotations

import asyncio
import json
import time
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import Any

import httpx
from tusclient import client as tus_client

from .config import Settings


class SupabaseRequestError(RuntimeError):
    def __init__(self, status_code: int, message: str, payload: Any = None):
        super().__init__(message)
        self.status_code = status_code
        self.payload = payload


class SupabaseDataClient:
    def __init__(self, settings: Settings, http: httpx.AsyncClient, access_token: str):
        self.settings = settings
        self.http = http
        self.access_token = access_token

    @property
    def headers(self) -> dict[str, str]:
        return {
            "apikey": self.settings.publishable_key,
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }

    async def request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        payload: Any = None,
        prefer: str | None = None,
        retries: int = 3,
        timeout: float = 45,
    ) -> httpx.Response:
        headers = self.headers
        if prefer:
            headers["Prefer"] = prefer
        url = f"{self.settings.supabase_url}/rest/v1/{path.lstrip('/')}"
        last_error: Exception | None = None

        for attempt in range(retries + 1):
            try:
                response = await self.http.request(
                    method,
                    url,
                    headers=headers,
                    params=params,
                    json=payload,
                    timeout=timeout,
                )
            except httpx.HTTPError as exc:
                last_error = exc
                if attempt >= retries:
                    raise SupabaseRequestError(503, "Falha de conexão com o Supabase.") from exc
                await asyncio.sleep(min(2**attempt, 4))
                continue

            if response.status_code < 400:
                return response
            if response.status_code in {408, 425, 429, 500, 502, 503, 504} and attempt < retries:
                retry_after = response.headers.get("retry-after")
                delay = float(retry_after) if retry_after and retry_after.isdigit() else min(2**attempt, 4)
                await asyncio.sleep(delay)
                continue

            try:
                error_payload = response.json()
            except json.JSONDecodeError:
                error_payload = {"message": response.text[:500]}
            message = (
                error_payload.get("message")
                or error_payload.get("error_description")
                or error_payload.get("hint")
                or f"Supabase respondeu HTTP {response.status_code}."
            )
            raise SupabaseRequestError(response.status_code, str(message), error_payload)

        raise SupabaseRequestError(503, f"Falha de conexão: {last_error}")

    async def select(
        self,
        resource: str,
        *,
        params: dict[str, Any] | None = None,
        count: bool = False,
    ) -> tuple[list[dict[str, Any]], int | None]:
        response = await self.request(
            "GET",
            resource,
            params=params,
            prefer="count=exact" if count else None,
        )
        data = response.json()
        total: int | None = None
        content_range = response.headers.get("content-range")
        if count and content_range and "/" in content_range:
            suffix = content_range.rsplit("/", 1)[1]
            total = int(suffix) if suffix.isdigit() else None
        return data, total

    async def insert(
        self,
        resource: str,
        rows: dict[str, Any] | list[dict[str, Any]],
        *,
        on_conflict: str | None = None,
        merge_duplicates: bool = False,
        ignore_duplicates: bool = False,
        returning: bool = False,
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {}
        if on_conflict:
            params["on_conflict"] = on_conflict
        preferences: list[str] = []
        if merge_duplicates:
            preferences.append("resolution=merge-duplicates")
        if ignore_duplicates:
            preferences.append("resolution=ignore-duplicates")
        preferences.append("return=representation" if returning else "return=minimal")
        response = await self.request(
            "POST",
            resource,
            params=params or None,
            payload=rows,
            prefer=",".join(preferences),
            timeout=90,
        )
        if not returning or response.status_code == 204 or not response.content:
            return []
        return response.json()

    async def update(
        self,
        resource: str,
        values: dict[str, Any],
        *,
        params: dict[str, Any],
        returning: bool = False,
    ) -> list[dict[str, Any]]:
        response = await self.request(
            "PATCH",
            resource,
            params=params,
            payload=values,
            prefer="return=representation" if returning else "return=minimal",
        )
        if not returning or response.status_code == 204 or not response.content:
            return []
        return response.json()

    async def rpc(self, function_name: str, arguments: dict[str, Any]) -> Any:
        response = await self.request(
            "POST",
            f"rpc/{function_name}",
            payload=arguments,
            prefer="return=representation",
            timeout=120,
        )
        return response.json() if response.content else None


def chunked(items: list[dict[str, Any]], size: int) -> Iterable[list[dict[str, Any]]]:
    for start in range(0, len(items), size):
        yield items[start : start + size]


def upload_file_tus(
    settings: Settings,
    access_token: str,
    file_path: Path,
    object_name: str,
    content_type: str,
    progress: Callable[[int, int], None] | None = None,
) -> None:
    headers = {
        "Authorization": f"Bearer {access_token}",
        "apikey": settings.publishable_key,
        "x-upsert": "false",
    }
    client = tus_client.TusClient(settings.storage_tus_url, headers=headers)
    uploader = client.uploader(
        file_path=str(file_path),
        chunk_size=6 * 1024 * 1024,
        retries=3,
        retry_delay=2,
        metadata={
            "bucketName": "ledger-source-files",
            "objectName": object_name,
            "contentType": content_type,
            "cacheControl": "3600",
        },
    )
    total = file_path.stat().st_size
    while uploader.offset < total:
        uploader.upload_chunk()
        if progress:
            progress(min(uploader.offset, total), total)
        time.sleep(0)

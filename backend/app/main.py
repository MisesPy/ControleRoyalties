from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .api import router
from .config import get_settings
from .supabase_client import SupabaseRequestError


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient()
    app.state.background_tasks = set()
    yield
    tasks = list(app.state.background_tasks)
    for task in tasks:
        task.cancel()
    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)
    await app.state.http.aclose()


app = FastAPI(
    title="Razão Cloud",
    version="1.0.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)


@app.exception_handler(SupabaseRequestError)
async def supabase_error_handler(_request: Request, exc: SupabaseRequestError):
    status_code = exc.status_code if exc.status_code in {400, 401, 403, 404, 409, 422} else 502
    return JSONResponse(
        {"detail": str(exc), "source": "supabase"},
        status_code=status_code,
    )


@app.middleware("http")
async def no_store_api(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    return response


settings = get_settings()
assets_dir = settings.frontend_dist / "assets"
if assets_dir.exists():
    app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")


@app.get("/favicon.svg", include_in_schema=False)
async def favicon():
    favicon_file = settings.frontend_dist / "favicon.svg"
    if favicon_file.exists():
        return FileResponse(favicon_file, media_type="image/svg+xml")
    return JSONResponse({"detail": "Ícone ainda não compilado."}, status_code=404)


@app.get("/{path:path}", include_in_schema=False)
async def frontend(path: str):
    index_file = settings.frontend_dist / "index.html"
    if index_file.exists():
        return FileResponse(index_file, headers={"Cache-Control": "no-store"})
    if path:
        return JSONResponse({"detail": "Frontend ainda não compilado."}, status_code=404)
    return {
        "name": "Razão Cloud",
        "status": "backend-ready",
        "next": "Compile o frontend para abrir a interface.",
    }

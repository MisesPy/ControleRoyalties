from __future__ import annotations

import threading
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from .schemas import ImportStatus


@dataclass(slots=True)
class ImportJob:
    user_id: UUID
    access_token: str
    filename: str
    file_size_bytes: int
    file_sha256: str
    temp_path: Path
    id: str = field(default_factory=lambda: str(uuid4()))
    status: ImportStatus = ImportStatus.QUEUED
    stage: str = "queued"
    progress: float = 0
    message: str = "Arquivo recebido; aguardando processamento."
    sequence: int = 0
    import_id: int | None = None
    existing_import: bool = False
    summary: dict[str, Any] | None = None
    issues: list[dict[str, Any]] = field(default_factory=list)
    details: dict[str, Any] = field(default_factory=dict)
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    def public_dict(self) -> dict[str, Any]:
        return {
            "job_id": self.id,
            "status": self.status,
            "stage": self.stage,
            "progress": round(self.progress, 2),
            "message": self.message,
            "sequence": self.sequence,
            "filename": self.filename,
            "file_size_bytes": self.file_size_bytes,
            "file_sha256": self.file_sha256,
            "import_id": self.import_id,
            "existing_import": self.existing_import,
            "summary": self.summary,
            "issues": self.issues,
            "details": self.details,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }


class JobManager:
    def __init__(self) -> None:
        self._jobs: dict[str, ImportJob] = {}
        self._lock = threading.RLock()

    def add(self, job: ImportJob) -> ImportJob:
        with self._lock:
            self._jobs[job.id] = job
            return job

    def get(self, job_id: str, user_id: UUID | None = None) -> ImportJob | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None or (user_id is not None and job.user_id != user_id):
                return None
            return job

    def snapshot(self, job_id: str, user_id: UUID) -> dict[str, Any] | None:
        with self._lock:
            job = self.get(job_id, user_id)
            return job.public_dict() if job else None

    def update(self, job_id: str, **changes: Any) -> ImportJob | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return None
            for key, value in changes.items():
                if hasattr(job, key):
                    setattr(job, key, value)
            job.sequence += 1
            job.updated_at = datetime.now(UTC)
            return job


job_manager = JobManager()

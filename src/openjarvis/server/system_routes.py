"""Live machine stats (CPU, memory, GPU, disk) for the app's System card."""

from __future__ import annotations

import asyncio
import logging
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, Query

from openjarvis.server.cloud_router import _ollama_host

logger = logging.getLogger(__name__)

system_router = APIRouter(prefix="/v1/system", tags=["system"])

_GPU_UTIL_RE = re.compile(r'"Device Utilization %"\s*=\s*(\d+)')


def _apple_gpu_percent() -> float | None:
    """GPU busy % on Apple Silicon, read from IOKit without root; else None."""
    if sys.platform != "darwin" or shutil.which("ioreg") is None:
        return None
    try:
        out = subprocess.run(
            ["ioreg", "-r", "-d", "1", "-c", "IOAccelerator"],
            capture_output=True,
            text=True,
            timeout=1.5,
            check=False,
        ).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    match = _GPU_UTIL_RE.search(out)
    return float(match.group(1)) if match else None


def _nvidia_gpu_percent() -> float | None:
    if shutil.which("nvidia-smi") is None:
        return None
    try:
        out = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=1.5,
            check=False,
        ).stdout
        values = [float(v) for v in out.split() if v.strip()]
    except (OSError, subprocess.SubprocessError, ValueError):
        return None
    return max(values) if values else None


def collect_system_stats() -> dict[str, Any]:
    """Snapshot of machine load. Fields are None when unavailable."""
    import psutil

    memory = psutil.virtual_memory()
    try:
        disk = psutil.disk_usage(str(Path.home()))
        disk_free, disk_total = disk.free, disk.total
    except OSError:
        disk_free = disk_total = None
    gpu = _apple_gpu_percent()
    if gpu is None:
        gpu = _nvidia_gpu_percent()
    return {
        # Since the previous call; the first call after start-up reports 0.
        "cpu_percent": psutil.cpu_percent(interval=None),
        "memory_percent": memory.percent,
        "memory_total_bytes": memory.total,
        "memory_used_bytes": memory.total - memory.available,
        "disk_free_bytes": disk_free,
        "disk_total_bytes": disk_total,
        "gpu_percent": gpu,
    }


@system_router.get("/stats")
async def system_stats() -> dict[str, Any]:
    """CPU, memory, GPU and disk usage of the machine running the server."""
    return await asyncio.to_thread(collect_system_stats)


def _context_length(model_info: dict[str, Any]) -> int | None:
    """Ollama keys the context length by architecture, e.g. "qwen3.context_length"."""
    for key, value in model_info.items():
        if key.endswith(".context_length") and isinstance(value, int):
            return value
    return None


async def fetch_model_details(name: str) -> dict[str, Any]:
    """Size, parameters, quantisation and context window of an Ollama model.

    Fields are None when Ollama is unreachable or the model is not local.
    """
    details: dict[str, Any] = {
        "name": name,
        "size_bytes": None,
        "parameter_size": None,
        "quantization": None,
        "context_length": None,
        "family": None,
    }
    host = _ollama_host()
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            show = await client.post(f"{host}/api/show", json={"model": name})
            if show.status_code == 200:
                data = show.json()
                info = data.get("details", {}) or {}
                details["parameter_size"] = info.get("parameter_size")
                details["quantization"] = info.get("quantization_level")
                details["family"] = info.get("family")
                details["context_length"] = _context_length(
                    data.get("model_info", {}) or {}
                )
            tags = await client.get(f"{host}/api/tags")
            if tags.status_code == 200:
                for model in tags.json().get("models", []):
                    if model.get("name") in (name, f"{name}:latest"):
                        details["size_bytes"] = model.get("size")
                        break
    except (httpx.HTTPError, ValueError) as exc:
        logger.debug("Model details unavailable for %s: %s", name, exc)
    return details


@system_router.get("/model")
async def model_details(name: str = Query(..., min_length=1, max_length=200)):
    """Details of a local Ollama model for the app's engine card."""
    return await fetch_model_details(name)

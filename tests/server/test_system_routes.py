"""Tests for the /v1/system/stats endpoint."""

import subprocess
from types import SimpleNamespace
from unittest.mock import patch

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("psutil")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from openjarvis.server import system_routes  # noqa: E402


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(system_routes.system_router)
    return TestClient(app)


def test_stats_shape(client):
    with (
        patch.object(system_routes, "_apple_gpu_percent", return_value=None),
        patch.object(system_routes, "_nvidia_gpu_percent", return_value=None),
    ):
        data = client.get("/v1/system/stats").json()
    assert 0 <= data["cpu_percent"] <= 100
    assert 0 <= data["memory_percent"] <= 100
    assert data["memory_total_bytes"] > 0
    assert 0 < data["memory_used_bytes"] <= data["memory_total_bytes"]
    assert data["gpu_percent"] is None


def test_apple_gpu_parsed_from_ioreg():
    out = (
        '"PerformanceStatistics" = '
        '{"Device Utilization %"=37,"Renderer Utilization %"=30}'
    )
    with (
        patch.object(system_routes.sys, "platform", "darwin"),
        patch.object(system_routes.shutil, "which", return_value="/usr/sbin/ioreg"),
        patch.object(
            system_routes.subprocess, "run", return_value=SimpleNamespace(stdout=out)
        ),
    ):
        assert system_routes._apple_gpu_percent() == 37.0


def test_gpu_none_when_tool_fails():
    with (
        patch.object(system_routes.sys, "platform", "darwin"),
        patch.object(system_routes.shutil, "which", return_value="/usr/sbin/ioreg"),
        patch.object(
            system_routes.subprocess,
            "run",
            side_effect=subprocess.TimeoutExpired("ioreg", 1.5),
        ),
    ):
        assert system_routes._apple_gpu_percent() is None


def test_context_length_found_by_architecture_suffix():
    info = {"general.architecture": "qwen3", "qwen3.context_length": 40960}
    assert system_routes._context_length(info) == 40960
    assert system_routes._context_length({}) is None


def test_model_details_unavailable_when_ollama_down(client):
    with patch.object(
        system_routes.httpx.AsyncClient,
        "post",
        side_effect=system_routes.httpx.ConnectError("down"),
    ):
        data = client.get("/v1/system/model", params={"name": "qwen3.5:2b"}).json()
    assert data["name"] == "qwen3.5:2b"
    assert data["size_bytes"] is None
    assert data["context_length"] is None

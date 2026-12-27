"""连接配置只在临时目录读写。"""

import json

import pytest

from assistant.models import ModelConnectionError
from assistant.models.storage import ModelStorage


def test_new_provider_defaults_do_not_rewrite_existing_configuration(tmp_path):
    path = tmp_path / "connections.json"
    original = {"first": {"key": "test"}, "pending": {"state": "pending"}}
    path.write_text(json.dumps(original))
    storage = ModelStorage(path, ["first", "second"])
    assert storage.read()["second"]["models"] == []
    assert json.loads(path.read_text()) == original
    with storage.edit() as state:
        state["second"]["key"] = "other"
    saved = json.loads(path.read_text())
    assert saved["first"] == original["first"]
    assert saved["pending"] == original["pending"]


def test_failed_replace_keeps_original_and_removes_temporary_file(tmp_path, monkeypatch):
    path = tmp_path / "connections.json"
    storage = ModelStorage(path, ["first"])
    with storage.edit() as state:
        state["first"]["key"] = "original"
    files = set(tmp_path.iterdir())

    def fail(*args):
        raise OSError("disk error")

    monkeypatch.setattr("assistant.models.storage.os.replace", fail)
    with pytest.raises(ModelConnectionError, match="保存"):
        with storage.edit() as state:
            state["first"]["key"] = "replacement"
    assert storage.read()["first"]["key"] == "original"
    assert set(tmp_path.iterdir()) == files

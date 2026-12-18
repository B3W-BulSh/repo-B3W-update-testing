"""Read and write the OpenAPI document of the backend (deliverable 08).

The YAML is the committed input of the API specification (07). It is converted from
the Swashbuckle JSON of the running backend by ``scripts/docs/export_openapi.py``.
"""
from __future__ import annotations

import json
import subprocess
from functools import lru_cache
from pathlib import Path

import yaml

from . import sources as src

YAML_NAME = "08. OpenAPI Specification.yaml"
YAML_PATH = src.DELIVERABLES / YAML_NAME
GENERATED_FROM = "x-generated-from"
METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")


class _Dumper(yaml.SafeDumper):
    def ignore_aliases(self, data):  # never emit &id001 / *id001
        return True


def dump_yaml(doc: dict) -> str:
    """Deterministic YAML: source key order, unicode kept, no line folding."""
    return yaml.dump(doc, Dumper=_Dumper, sort_keys=False, allow_unicode=True,
                     default_flow_style=False, indent=2, width=10 ** 9)


def head_commit() -> str | None:
    """Commit hash of HEAD (read only); None when git is not available."""
    try:
        out = subprocess.run(["git", "rev-parse", "HEAD"], cwd=src.ROOT, capture_output=True,
                             text=True, timeout=20, check=True).stdout.strip()
        return out or None
    except (OSError, subprocess.SubprocessError):
        return None


def convert(doc: dict, commit: str | None) -> str:
    """OpenAPI JSON object -> YAML text, adding ``info.x-generated-from`` when a commit is known."""
    doc = json.loads(json.dumps(doc))  # detached copy
    if commit:
        doc["info"][GENERATED_FROM] = f"Swashbuckle export of the Development backend at git commit {commit}"
    return dump_yaml(doc)


def strip_generated(doc: dict) -> dict:
    """The document without the field ``convert`` adds (for comparison with the source JSON)."""
    doc = json.loads(json.dumps(doc))
    doc.get("info", {}).pop(GENERATED_FROM, None)
    return doc


@lru_cache(maxsize=1)
def load_committed() -> dict:
    return yaml.load(YAML_PATH.read_text(encoding="utf-8"), Loader=yaml.CSafeLoader)


def operations(doc: dict):
    """(path, method, operation) for every operation, in document order."""
    for path, item in doc["paths"].items():
        for method, op in item.items():
            if method in METHODS:
                yield path, method, op

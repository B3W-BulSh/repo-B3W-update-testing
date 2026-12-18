#!/usr/bin/env python3
"""Export the backend OpenAPI document to docs/deliverables/08. OpenAPI Specification.yaml.

Start the backend first (Development environment exposes Swagger):

    cd backend/SelfStorageSystem
    dotnet run --launch-profile http          # ASPNETCORE_ENVIRONMENT=Development

then, from the repo root:

    python scripts/docs/export_openapi.py --url http://localhost:51283/swagger/v1/swagger.json
    python scripts/docs/export_openapi.py --from-file swagger.json     # a saved copy instead

Only localhost / 127.0.0.1 is accepted for --url. The output is deterministic: keys keep
the order of the source, no timestamp is written, and ``info.x-generated-from`` records
the git commit of HEAD (read with ``git rev-parse HEAD``; nothing in git is changed).
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gobox_docx import openapi  # noqa: E402

ALLOWED_HOSTS = ("localhost", "127.0.0.1")


class UrlRefused(ValueError):
    pass


def check_url(url: str) -> None:
    u = urlparse(url)
    if u.scheme not in ("http", "https") or u.hostname not in ALLOWED_HOSTS:
        raise UrlRefused(f"refused: only http(s)://localhost or 127.0.0.1 is allowed, got {url!r}")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def fetch(url: str) -> dict:
    check_url(url)
    opener = urllib.request.build_opener(_NoRedirect)
    with opener.open(url, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--url", help="swagger.json URL of the local backend")
    g.add_argument("--from-file", type=Path, help="OpenAPI JSON file")
    ap.add_argument("--out", type=Path, default=openapi.YAML_PATH, help="output file (default: docs/deliverables)")
    a = ap.parse_args(argv)
    try:
        if a.url:
            doc = fetch(a.url)
        else:
            doc = json.loads(a.from_file.read_text(encoding="utf-8"))
    except UrlRefused as e:
        print(e, file=sys.stderr)
        return 2
    except (OSError, urllib.error.URLError, json.JSONDecodeError) as e:
        print(f"cannot read the OpenAPI document: {e}", file=sys.stderr)
        return 1
    text = openapi.convert(doc, openapi.head_commit())
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(text, encoding="utf-8", newline="\n")
    n_ops = sum(1 for _ in openapi.operations(doc))
    print(f"wrote {a.out} ({len(doc['paths'])} paths, {n_ops} operations, {len(doc['components']['schemas'])} schemas)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

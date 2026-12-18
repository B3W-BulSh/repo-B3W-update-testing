#!/usr/bin/env python3
"""Build the .docx deliverables in docs/deliverables from the repo sources.

    python scripts/docs/build_docx.py            # build everything
    python scripts/docs/build_docx.py --only srs
    python scripts/docs/build_docx.py --check    # exit 1 if a committed file differs
"""
from __future__ import annotations

import argparse
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from gobox_docx import sources, srs  # noqa: E402
from gobox_docx import api_spec, data_model  # noqa: E402
from gobox_docx import architecture, business_rules, nfr  # noqa: E402

# name -> (output file name, build function(path) -> list of gaps)
DOCUMENTS = {
    "br": (business_rules.FILE_NAME, business_rules.build),
    "nfr": (nfr.FILE_NAME, nfr.build),
    "arch": (architecture.FILE_NAME, architecture.build),
    "ldm": (data_model.FILE_NAME, data_model.build),
    "api": (api_spec.FILE_NAME, api_spec.build),
    "srs": (srs.FILE_NAME, srs.build),
}


def build_all(out_dir: Path, only: list[str] | None = None, verbose: bool = False) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    built = []
    for key, (name, fn) in DOCUMENTS.items():
        if only and key not in only:
            continue
        path = out_dir / name
        gaps = fn(path)
        built.append(path)
        print(f"built {path}")
        if verbose:
            for slot, source in gaps:
                print(f"  no source: {slot} (see {source})")
    return built


def check(only: list[str] | None) -> int:
    with tempfile.TemporaryDirectory() as tmp:
        built = build_all(Path(tmp), only)
        bad = []
        for p in built:
            committed = sources.DELIVERABLES / p.name
            if not committed.exists():
                bad.append(f"{committed.name}: missing")
            elif committed.read_bytes() != p.read_bytes():
                bad.append(f"{committed.name}: differs from a fresh build")
    for line in bad:
        print(f"OUT OF DATE: {line}")
    if bad:
        print("Run: python scripts/docs/build_docx.py")
        return 1
    print("deliverables are up to date")
    return 0


def _only_keys(value: str) -> list[str]:
    keys = [k.strip() for k in value.split(",") if k.strip()]
    bad = [k for k in keys if k not in DOCUMENTS]
    if bad:
        raise argparse.ArgumentTypeError(f"invalid document {', '.join(bad)} (choose from {', '.join(sorted(DOCUMENTS))})")
    return keys


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", action="append", type=_only_keys,
                    help="build the named documents: repeat the option or use a comma list (e.g. ldm,api)")
    ap.add_argument("--check", action="store_true", help="fail if docs/deliverables is out of date")
    ap.add_argument("-v", "--verbose", action="store_true", help="list slots without source content")
    a = ap.parse_args(argv)
    if a.only:
        a.only = [k for group in a.only for k in group]
    if a.check:
        return check(a.only)
    build_all(sources.DELIVERABLES, a.only, a.verbose)
    return 0


if __name__ == "__main__":
    sys.exit(main())

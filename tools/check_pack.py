#!/usr/bin/env python3
"""Fail if a .pck does not list data/map.txt.

This is the cheap, dependency-free guard that runs in CI before deploy. The
native check in tools/check_export.gd goes further: it loads the pack and counts
the trees.
"""
from __future__ import annotations

import sys
from pathlib import Path


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: check_pack.py <index.pck>")
        return 2
    path = Path(sys.argv[1])
    if not path.exists():
        print("pack not found: %s" % path, file=sys.stderr)
        return 1
    data = path.read_bytes()
    if b"data/map.txt" not in data:
        print("FAIL: data/map.txt is not inside %s" % path, file=sys.stderr)
        return 1
    print("OK: data/map.txt is packed in %s" % path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

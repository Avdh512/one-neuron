#!/usr/bin/env python3
"""Parallel balance runner. Splits seed ranges across headless Godot processes.

    python tools/balance.py --seeds 200 --strategies silent,mixed
    python tools/balance.py --seeds 200 --birth --doubt
    python tools/balance.py --seeds 50 --strategies mixed --json out.json

Each worker runs tests/bot.gd with BOT_START / BOT_SEEDS / BOT_ONLY set.
Nothing here touches the simulation; it is the same bot the README documents.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_GODOT = os.path.expandvars(
    r"%USERPROFILE%\.local\godot472\Godot_v4.7.2-stable_win64_console.exe"
)
LINE = re.compile(
    r"^(silent|spam|mixed)\s+wins\s+(\d+)\s*/\s*(\d+)\s+\(\s*(\d+)%\)\s+"
    r"mean faith ([\d.]+)\s+alive ([\d.]+)\s+day ([\d.]+)\s+deaths (\d+)"
)


def run_chunk(godot: str, strategy: str, start: int, count: int, flags: dict) -> dict:
    env = os.environ.copy()
    env["BOT_START"] = str(start)
    env["BOT_SEEDS"] = str(count)
    env["BOT_ONLY"] = strategy
    for key, value in flags.items():
        if value:
            env[key] = value
    proc = subprocess.run(
        [godot, "--headless", "--path", ROOT, "-s", "tests/bot.gd"],
        capture_output=True,
        text=True,
        env=env,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stdout + proc.stderr)
    for line in proc.stdout.splitlines():
        m = LINE.match(line.strip())
        if m and m.group(1) == strategy:
            return {
                "wins": int(m.group(2)),
                "n": int(m.group(3)),
                "faith": float(m.group(5)),
                "alive": float(m.group(6)),
                "day": float(m.group(7)),
                "deaths": int(m.group(8)),
            }
    raise RuntimeError("no result line for %s\n%s" % (strategy, proc.stdout))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", type=int, default=200)
    ap.add_argument("--strategies", default="silent,spam,mixed")
    ap.add_argument("--workers", type=int, default=max(1, min(8, (os.cpu_count() or 4) - 2)))
    ap.add_argument("--godot", default=os.environ.get("GODOT", DEFAULT_GODOT))
    ap.add_argument("--birth", action="store_true")
    ap.add_argument("--doubt", action="store_true")
    ap.add_argument("--rain", action="store_true")
    ap.add_argument("--doubt-rate", type=float, default=None)
    ap.add_argument("--doubt-days", type=int, default=None)
    ap.add_argument("--home-radius", type=float, default=None)
    ap.add_argument("--omen-cost", type=float, default=None)
    ap.add_argument("--omen-fail", type=float, default=None)
    ap.add_argument("--json", default="")
    args = ap.parse_args()

    if not os.path.exists(args.godot):
        print("godot not found: %s" % args.godot, file=sys.stderr)
        return 2

    flags = {
        "BOT_BIRTH": "1" if args.birth else "",
        "BOT_DOUBT": "1" if args.doubt else "",
        "BOT_RAIN": "1" if args.rain else "",
        "BOT_DOUBT_RATE": "" if args.doubt_rate is None else str(args.doubt_rate),
        "BOT_DOUBT_DAYS": "" if args.doubt_days is None else str(args.doubt_days),
        "BOT_HOME_RADIUS": "" if args.home_radius is None else str(args.home_radius),
        "BOT_OMEN_COST": "" if args.omen_cost is None else str(args.omen_cost),
        "BOT_OMEN_FAIL": "" if args.omen_fail is None else str(args.omen_fail),
    }
    strategies = [s.strip() for s in args.strategies.split(",") if s.strip()]
    chunk = max(1, args.seeds // max(1, args.workers))
    jobs = []
    for strategy in strategies:
        start = 0
        while start < args.seeds:
            count = min(chunk, args.seeds - start)
            jobs.append((strategy, start, count))
            start += count

    print(
        "running %d jobs: %d seeds x %s, flags %s"
        % (len(jobs), args.seeds, ",".join(strategies), flags)
    )
    totals = {s: {"wins": 0, "n": 0, "faith": 0.0, "alive": 0.0, "day": 0.0, "deaths": 0} for s in strategies}
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {
            pool.submit(run_chunk, args.godot, s, start, count, flags): (s, start, count)
            for s, start, count in jobs
        }
        for fut in concurrent.futures.as_completed(futures):
            strategy, start, count = futures[fut]
            r = fut.result()
            t = totals[strategy]
            for key in ("wins", "n", "deaths"):
                t[key] += r[key]
            for key in ("faith", "alive", "day"):
                t[key] += r[key] * r["n"]
            print("  %-6s seeds %3d..%3d  %2d/%2d" % (strategy, start, start + count - 1, r["wins"], r["n"]))

    rows = []
    for strategy in strategies:
        t = totals[strategy]
        n = max(1, t["n"])
        row = {
            "strategy": strategy,
            "wins": t["wins"],
            "n": t["n"],
            "pct": 100.0 * t["wins"] / n,
            "faith": t["faith"] / n,
            "alive": t["alive"] / n,
            "day": t["day"] / n,
            "deaths": t["deaths"],
        }
        rows.append(row)

    print("\n%-7s %8s %8s %8s %8s %7s" % ("strategy", "wins", "mean", "alive", "day", "deaths"))
    for r in rows:
        print(
            "%-7s %3d/%-4d %7.2f %8.1f %8.1f %7d"
            % (r["strategy"], r["wins"], r["n"], r["faith"], r["alive"], r["day"], r["deaths"])
        )
    if args.json:
        with open(args.json, "w", encoding="utf-8") as fh:
            json.dump({"flags": flags, "seeds": args.seeds, "rows": rows}, fh, indent=2)
        print("wrote " + args.json)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

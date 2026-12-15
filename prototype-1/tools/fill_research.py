#!/usr/bin/env python3
"""Fills RESEARCH.md placeholders from a playtest run.json and commits the JSON.

    python tools/fill_research.py build/play/run.json
"""
from __future__ import annotations

import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOC = os.path.join(ROOT, "RESEARCH.md")
OUT = os.path.join(ROOT, "docs", "research")


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: fill_research.py build/play/run.json")
        return 1
    with open(sys.argv[1], encoding="utf-8") as f:
        run = json.load(f)
    os.makedirs(OUT, exist_ok=True)
    shutil.copyfile(sys.argv[1], os.path.join(OUT, "run.json"))

    timeline = run.get("timeline", [])
    start_faith = timeline[0]["mean_faith"] if timeline else run.get("mean_faith", 0)
    outcome = "a win" if run.get("won") else ("a loss" if run.get("over") else "the session hit its time limit")
    casts = run.get("casts", {})
    cast_note = (
        f"The player spent the session on {casts.get('small', 0)} small miracles, "
        f"{casts.get('omen', 0)} omens, {casts.get('dream', 0)} dreams, "
        f"{casts.get('great', 0)} great miracles and {casts.get('silence', 0)} silences. "
        f"Every omen is a label the valley can believe; every silence is a day the "
        f"neuron learns nothing."
    )

    births = run.get("births", 0)
    deaths = run.get("deaths", 0)
    homes = run.get("homes_done", 0)
    pop_note = (
        f"The valley started with six and ended with {run.get('alive', 0)}. "
        f"{deaths} villagers died and {births} children were born across the run; "
        f"{homes} homes were finished. Births replace the dead only when a home is "
        f"complete and two adults are fed and calm at dawn."
    )

    rows = ["| Day | Alive | Mean faith | Presence | Berries | Homes |",
            "|:---:|:---:|:---:|:---:|:---:|:---:|"]
    for r in timeline:
        rows.append("| %d | %d | %.2f | %.1f | %d | %d |" % (
            r["day"], r["alive"], r["mean_faith"], r["presence"],
            r["berries"], r["homes_done"]))

    values = {
        "{{SEED}}": str(run.get("seed", "?")),
        "{{DAYS}}": str(run.get("days", 0)),
        "{{SECONDS}}": str(run.get("seconds", 0)),
        "{{ALIVE}}": str(run.get("alive", 0)),
        "{{FAITHFUL}}": str(run.get("faithful", 0)),
        "{{MEAN}}": "%.2f" % run.get("mean_faith", 0),
        "{{OUTCOME}}": outcome,
        "{{FAITH_START}}": "%.2f" % start_faith,
        "{{POPULATION_NOTE}}": pop_note,
        "{{CAST_NOTE}}": cast_note,
        "{{P95}}": "%.2f" % run.get("frame_p95_ms", 0),
        "{{FPS}}": "%.0f" % run.get("fps_avg", 0),
        "{{SIM}}": "%.2f" % run.get("sim_ms", 0),
        "{{TIMELINE_TABLE}}": "\n".join(rows),
    }
    with open(DOC, encoding="utf-8") as f:
        text = f.read()
    for k, v in values.items():
        text = text.replace(k, v)
    # insert the timeline table just before the open-issues heading
    marker = "### 4.5 Open issues"
    if "{{TIMELINE_TABLE}}" not in text and marker in text:
        text = text.replace(marker, "#### Day by day\n\n" + values["{{TIMELINE_TABLE}}"] + "\n\n" + marker, 1)
    else:
        text = text.replace("{{TIMELINE_TABLE}}", values["{{TIMELINE_TABLE}}"])
    with open(DOC, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    left = [m for m in ("{{", "}}") if m in text]
    print("filled", DOC, "leftover placeholders:", left)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

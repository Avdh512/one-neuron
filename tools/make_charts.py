#!/usr/bin/env python3
"""Builds the figures for RESEARCH.md from a playtest run and the 50-seed bot.

    python tools/make_charts.py build/play/run.json

Palette and font come from the game itself so the figures match the build.
"""
from __future__ import annotations

import json
import math
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.patches import Rectangle
from matplotlib.ticker import MaxNLocator

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "research")

BG = "#0d0b14"
PANEL = "#2a2438"
GRID = "#4a4458"
TEXT = "#d9d4c7"
DIM = "#7d7a86"
CYAN = "#39d0d8"
GREEN = "#8a9a52"
FIRE = "#e8913a"
BLOOD = "#a83a32"
STONE = "#7d7a86"

FONT_PATH = os.path.join(ROOT, "assets", "font", "Silkscreen-Regular.ttf")
FONT = font_manager.FontProperties(fname=FONT_PATH) if os.path.exists(FONT_PATH) else None
FONT_B = FONT


def style(ax, title=None, xlabel=None, ylabel=None):
    ax.set_facecolor(PANEL)
    for spine in ax.spines.values():
        spine.set_color(GRID)
        spine.set_linewidth(1)
    ax.tick_params(colors=DIM, labelsize=8)
    if FONT:
        for lab in ax.get_xticklabels() + ax.get_yticklabels():
            lab.set_fontproperties(FONT)
    ax.grid(True, color=GRID, linewidth=0.6, alpha=0.55)
    ax.set_axisbelow(True)
    if title:
        ax.set_title(title, color=TEXT, fontsize=12, fontproperties=FONT, pad=10)
    if xlabel:
        ax.set_xlabel(xlabel, color=DIM, fontsize=8, fontproperties=FONT)
    if ylabel:
        ax.set_ylabel(ylabel, color=DIM, fontsize=8, fontproperties=FONT)


def save(fig, name):
    path = os.path.join(OUT, name)
    fig.savefig(path, dpi=140, facecolor=BG, bbox_inches="tight", pad_inches=0.35)
    plt.close(fig)
    print("wrote", path)


def wilson(wins, n, z=1.96):
    p = wins / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return max(0.0, centre - half), min(1.0, centre + half)


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: make_charts.py build/play/run.json")
        return 1
    with open(sys.argv[1], encoding="utf-8") as f:
        run = json.load(f)
    os.makedirs(OUT, exist_ok=True)
    days = [r["day"] for r in run["timeline"]]
    faith = [r["mean_faith"] for r in run["timeline"]]
    alive = [r["alive"] for r in run["timeline"]]
    presence = [r["presence"] for r in run["timeline"]]
    berries = [r["berries"] for r in run["timeline"]]
    deaths = [r["deaths"] for r in run["timeline"]]
    births = [r["births"] for r in run["timeline"]]
    homes = [r["homes_done"] for r in run["timeline"]]
    if not days:
        days = [1]
        faith = [run.get("mean_faith", 0)]
        alive = [run.get("alive", 0)]
        presence = [0]
        berries = [0]
        deaths = [0]
        births = [0]
        homes = [0]

    # 1. faith against the win line
    fig, (ax, ax2) = plt.subplots(2, 1, figsize=(8.2, 5.0), sharex=True,
                                  gridspec_kw={"height_ratios": [2, 1]})
    fig.patch.set_facecolor(BG)
    ax.plot(days, faith, color=CYAN, linewidth=2, marker="o", markersize=3, label="mean faith")
    ax.axhline(0.5, color=FIRE, linestyle="--", linewidth=1.2)
    ax.text(days[0] + 0.2, 0.52, "win threshold 0.50", color=FIRE, fontsize=8,
            fontproperties=FONT, va="bottom", ha="left")
    ax.fill_between(days, 0, faith, color=CYAN, alpha=0.10)
    ax.set_ylim(0, 1)
    style(ax, "Mean faith across the valley", None, "faith y")
    ax.text(days[-1], faith[-1] + 0.04, f"{faith[-1]:.2f}", color=CYAN, fontsize=9,
            ha="right", fontproperties=FONT)
    ax2.bar(days, alive, color=GREEN, width=0.7)
    style(ax2, None, "day", "alive")
    ax2.set_ylim(0, 9)
    ax2.xaxis.set_major_locator(MaxNLocator(integer=True))
    ax.xaxis.set_major_locator(MaxNLocator(integer=True))
    save(fig, "faith.png")

    # 2. presence and food
    fig, (ax, ax2) = plt.subplots(2, 1, figsize=(8.2, 5.0), sharex=True)
    fig.patch.set_facecolor(BG)
    ax.plot(days, presence, color=FIRE, linewidth=2, marker="o", markersize=3)
    ax.fill_between(days, 0, presence, color=FIRE, alpha=0.12)
    ax.set_ylim(0, 31)
    style(ax, "Presence spent and earned", None, "presence")
    ax2.plot(days, berries, color=GREEN, linewidth=2, marker="o", markersize=3)
    ax2.set_ylim(0, 22)
    style(ax2, None, "day", "berries")
    ax.xaxis.set_major_locator(MaxNLocator(integer=True))
    ax2.xaxis.set_major_locator(MaxNLocator(integer=True))
    save(fig, "resources.png")

    # 3. population change
    fig, ax = plt.subplots(figsize=(8.2, 3.6))
    fig.patch.set_facecolor(BG)
    ax.step(days, deaths, where="post", color=BLOOD, linewidth=2, label="deaths")
    ax.step(days, births, where="post", color=CYAN, linewidth=2, label="born")
    ax.step(days, homes, where="post", color=GREEN, linewidth=2, linestyle="--", label="finished homes")
    ax.legend(facecolor=PANEL, edgecolor=GRID, labelcolor=TEXT, fontsize=8, prop=FONT)
    style(ax, "Population and homes", "day", "count")
    ax.xaxis.set_major_locator(MaxNLocator(integer=True))
    save(fig, "population.png")

    # 4. action mix
    casts = run.get("casts", {})
    order = ["omen", "dream", "small", "great", "silence"]
    labels = ["omen", "dream", "small\nmiracle", "great\nmiracle", "silence"]
    values = [casts.get(k, 0) for k in order]
    fig, ax = plt.subplots(figsize=(7.4, 3.4))
    fig.patch.set_facecolor(BG)
    bars = ax.bar(labels, values, color=[CYAN, STONE, FIRE, "#e8913a", DIM], width=0.6)
    for b, v in zip(bars, values):
        ax.text(b.get_x() + b.get_width() / 2, v + max(values) * 0.02, str(v),
                ha="center", color=TEXT, fontsize=9, fontproperties=FONT)
    style(ax, "Acts cast by the player this session", None, "casts")
    save(fig, "actions.png")

    # 5. win rates with Wilson intervals (200 seeds, tools/balance.py)
    strategies = ["silent", "spam", "mixed"]
    wins = [16, 116, 129]
    n = 200
    fig, ax = plt.subplots(figsize=(7.4, 3.4))
    fig.patch.set_facecolor(BG)
    lows, highs = zip(*[wilson(w, n) for w in wins])
    colours = [STONE, BLOOD, CYAN]
    ax.barh(strategies, [w / n for w in wins], color=colours, height=0.55, alpha=0.9)
    for i, w in enumerate(wins):
        ax.plot([lows[i], highs[i]], [i + 0.32, i + 0.32], color=TEXT, linewidth=1.4)
        ax.plot([lows[i], highs[i]], [i + 0.32, i + 0.32], linestyle="none", marker="|",
                color=TEXT, markersize=6)
        ax.plot([w / n], [i + 0.32], marker="o", color=TEXT, markersize=4)
        ax.text(w / n, i - 0.22, f"{w}/{n}", va="center", ha="center", color=TEXT,
                fontsize=9, fontproperties=FONT)
    ax.set_xlim(0, 0.8)
    ax.set_ylim(-0.6, 2.6)
    ax.axvline(0.6, color=FIRE, linestyle=":", linewidth=1)
    ax.text(0.61, -0.5, "design target 60%", color=FIRE, fontsize=8, fontproperties=FONT)
    style(ax, "Win rate, 200 seeds each (95% Wilson interval)", "win rate", None)
    save(fig, "winrate.png")

    print("charts done")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

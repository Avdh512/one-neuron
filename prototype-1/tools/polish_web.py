#!/usr/bin/env python3
"""Restyles the exported Godot web page: One Neuron loading screen with a
progress bar, a WebGL 2 error message and a tap-to-start hint.

    python tools/polish_web.py build/web/index.html
"""
import io
import sys

STYLE = """
<style>
  html, body { margin: 0; height: 100%; background: #0d0b14; color: #d9d4c7;
    font-family: ui-monospace, "Courier New", monospace; overflow: hidden; }
  #status {
    background: transparent;
  }
  #status-progress {
    width: 300px; height: 6px; background: #2a2438;
    border: 1px solid #4a4458; border-radius: 0;
  }
  #status-progress-inner {
    background: #39d0d8; height: 6px; border-radius: 0;
  }
  #status-indeterminate { display: none; }
  #status-notice {
    color: #7d7a86; font-size: 12px; line-height: 1.6; max-width: 420px;
    text-align: center; margin-top: 24px;
  }
  #brand {
    z-index: 10;
    position: absolute; top: 50%; left: 50%; transform: translate(-50%, -150px);
    text-align: center; pointer-events: none; user-select: none;
  }
  #brand h1 {
    margin: 0; font-size: 30px; letter-spacing: 6px; color: #d9d4c7;
    font-weight: 700;
  }
  #brand h1 span { color: #8a9a52; }
  #brand p {
    margin: 10px 0 0; font-size: 10px; letter-spacing: 3px; color: #7d7a86;
  }
  #tap {
    z-index: 10;
    position: absolute; bottom: 40px; left: 0; width: 100%; text-align: center;
    font-size: 10px; letter-spacing: 3px; color: #8a9a52;
  }
  #glfail {
    z-index: 10;
    display: none; position: absolute; top: 50%; left: 50%;
    transform: translate(-50%, -50%); max-width: 460px; text-align: center;
    color: #a83a32; font-size: 13px; line-height: 1.7; letter-spacing: 1px;
  }
</style>
"""

BODY = """
<div id="brand">
  <h1>ONE <span>NEURON</span></h1>
  <p>A FAKE GOD WITH A MIRACLE BUDGET</p>
</div>
<div id="tap">LOADING &middot; TAP TO START WITH SOUND</div>
<div id="glfail">THIS GAME NEEDS WEBGL 2.<br>USE A CURRENT CHROME, FIREFOX OR SAFARI,<br>OR ENABLE HARDWARE ACCELERATION.</div>
<script>
(function () {
  var notice = document.getElementById('status-notice');
  var fail = document.getElementById('glfail');
  try {
    var probe = document.createElement('canvas');
    if (!probe.getContext('webgl2')) {
      if (fail) fail.style.display = 'block';
      var brand = document.getElementById('brand');
      if (brand) brand.style.display = 'none';
      var tap = document.getElementById('tap');
      if (tap) tap.style.display = 'none';
      var status = document.getElementById('status');
      if (status) status.style.display = 'none';
    }
  } catch (e) {}
  function hide() {
    var t = document.getElementById('tap');
    if (t) t.style.display = 'none';
  }
  function hide_brand() {
    var b = document.getElementById('brand');
    if (b) b.style.display = 'none';
    hide();
  }
  window.addEventListener('pointerdown', hide_brand, { once: true });
  window.addEventListener('keydown', hide_brand, { once: true });
  // Godot removes #status from the DOM when the game is ready; it does not
  // just flip its style. Watching the element therefore misses the moment and
  // leaves the loading wordmark painted over the title screen forever.
  function ready() {
    var s = document.getElementById('status');
    return !s || s.style.display === 'none';
  }
  if (window.MutationObserver) {
    new MutationObserver(function () {
      if (ready()) hide_brand();
    }).observe(document.body, {
      childList: true, subtree: true,
      attributes: true, attributeFilter: ['style']
    });
  }
  var poll = setInterval(function () {
    if (ready()) { hide_brand(); clearInterval(poll); }
  }, 250);
})();
</script>
"""


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: polish_web.py path/to/index.html")
        return 1
    path = sys.argv[1]
    html = io.open(path, encoding="utf-8").read()
    if "ONE <span>NEURON</span>" in html:
        print("already polished")
        return 0
    if "</head>" not in html:
        print("no </head> found")
        return 1
    html = html.replace("</head>", STYLE + "</head>", 1)
    if "<body" in html:
        idx = html.index(">", html.index("<body")) + 1
        html = html[:idx] + BODY + html[idx:]
    else:
        html = html.replace("</head>", "</head>" + BODY, 1)
    io.open(path, "w", encoding="utf-8", newline="\n").write(html)
    print("polished", path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

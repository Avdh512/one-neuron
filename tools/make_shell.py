"""Build web/shell.html from Godot 4.7.2's official shell, with a custom loading
screen (progress bar + %), a WebGL 2 error message, and tap-to-start boot."""
import pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / "shell_src.html").read_text(encoding="utf-8")

STYLE = """
html, body, #canvas { margin: 0; padding: 0; border: 0; }
body {
	background: #0d0b14; color: #d9d4c7; overflow: hidden; touch-action: none;
	font-family: 'Courier New', ui-monospace, monospace;
}
#canvas { display: block; width: 100vw; height: 100vh; }
#canvas:focus { outline: none; }

#status, #intro {
	position: fixed; inset: 0; display: flex; flex-direction: column;
	justify-content: center; align-items: center; gap: 1.2rem;
	background: radial-gradient(120% 90% at 50% 0%, #1b1830 0%, #0d0b14 70%);
	z-index: 10;
}
#intro { z-index: 20; cursor: pointer; }
.title {
	font-size: clamp(2rem, 6vw, 4.5rem); letter-spacing: 0.35em; color: #d9d4c7;
	text-shadow: 0 0 24px rgba(57, 208, 216, 0.35);
}
.tagline { font-size: clamp(0.7rem, 1.6vw, 1rem); color: #8f8b99; letter-spacing: 0.18em; }
.rule { width: min(520px, 62vw); height: 2px; background: linear-gradient(90deg, transparent, #39d0d8, transparent); opacity: 0.6; }
#status-splash { max-width: min(420px, 60vw); image-rendering: pixelated; }
#status { visibility: hidden; }
#status.visible { visibility: visible; }
#status-progress { width: min(560px, 64vw); height: 14px; appearance: none; border: 2px solid #2a2438; background: #14111f; }
#status-progress::-webkit-progress-bar { background: #14111f; }
#status-progress::-webkit-progress-value { background: #39d0d8; }
#status-progress::-moz-progress-bar { background: #39d0d8; }
#status-label { font-size: 0.9rem; letter-spacing: 0.2em; color: #8f8b99; }
#status-notice {
	max-width: min(680px, 80vw); padding: 1.4rem 1.6rem; border: 2px solid #a83a32;
	background: #1a1118; color: #e6e1d6; line-height: 1.5; text-align: center;
	font-size: 0.95rem;
}
#start {
	margin-top: 0.4rem; padding: 0.9rem 2.6rem; border: 2px solid #39d0d8;
	color: #39d0d8; background: transparent; letter-spacing: 0.3em; font-size: 0.95rem;
	font-family: inherit; cursor: pointer;
}
#start:hover { background: rgba(57, 208, 216, 0.12); }
.hint { font-size: 0.72rem; color: #6d6976; letter-spacing: 0.16em; }
"""

BODY = """
		<canvas id="canvas">Your browser does not support the canvas tag.</canvas>
		<noscript>Your browser does not support JavaScript.</noscript>

		<div id="status">
			<div class="title">ONE NEURON</div>
			<div class="tagline">SIX VILLAGERS &middot; ONE NEURON EACH</div>
			<div class="rule"></div>
			<progress id="status-progress" value="0" max="1"></progress>
			<div id="status-label">LOADING 0%</div>
			<div id="status-notice"></div>
		</div>

		<div id="intro">
			<div class="title">ONE NEURON</div>
			<div class="tagline">A FAKE GOD WITH A MIRACLE BUDGET</div>
			<div class="rule"></div>
			<button id="start">TAP TO START</button>
			<div class="hint">CLICK OR TAP &middot; SOUND ENABLES ON START</div>
		</div>
"""

src = src.replace("<title>$GODOT_PROJECT_NAME</title>", "<title>$GODOT_PROJECT_NAME — tap to start</title>")

# Replace the <style> block.
start = src.index("<style>")
end = src.index("</style>") + len("</style>")
src = src[:start] + "<style>" + STYLE + "</style>" + src[end:]

# Replace the status markup block.
b0 = src.index('<div id="status">')
b1 = src.index("</div>", src.index('<div id="status-notice">')) + len("</div>")
# The status block ends after the notice div closes, then the outer </div>.
b1 = src.index("</div>", b1) + len("</div>")
src = src[:b0] + BODY.strip() + src[b1:]

# Defer the engine boot until the player taps START.
src = src.replace("""(function () {
	const statusOverlay = document.getElementById('status');""",
"""function godotBoot() {
	const statusOverlay = document.getElementById('status');""", 1)

# Close the boot function where the IIFE closed, then wire the tap handler.
idx = src.rfind("}());")
if idx < 0:
    raise SystemExit("could not find IIFE close")
src = src[:idx] + """}

// --- custom shell: WebGL 2 check, progress label, tap to start ---------------
const startBtn = document.getElementById('start');
const intro = document.getElementById('intro');
const statusEl = document.getElementById('status');
const progressEl = document.getElementById('status-progress');
const labelEl = document.getElementById('status-label');
const noticeEl = document.getElementById('status-notice');

function webgl2ok() {
	try {
		const c = document.createElement('canvas');
		return !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
	} catch (e) {
		return false;
	}
}

function showFatal(text) {
	intro.style.display = 'none';
	statusEl.classList.add('visible');
	progressEl.style.display = 'none';
	labelEl.style.display = 'none';
	noticeEl.style.display = 'block';
	noticeEl.textContent = text;
}

if (!webgl2ok()) {
	showFatal('This game needs WebGL 2, which this browser or device does not provide.\\n' +
		'Try a recent Chrome, Firefox, Edge or Safari, and make sure hardware acceleration is on.');
} else {
	startBtn.addEventListener('click', () => {
		intro.style.display = 'none';
		statusEl.classList.add('visible');
		godotBoot();
	});
	// Keep the progress label in sync with the engine's progress element.
	setInterval(() => {
		if (progressEl.max > 0) {
			const pct = Math.round((progressEl.value / progressEl.max) * 100);
			if (labelEl.textContent !== 'LOADING ' + pct + '%') {
				labelEl.textContent = 'LOADING ' + pct + '%';
			}
		}
	}, 120);
}
""" + src[idx + len("}());"):]

out = ROOT / "web" / "shell.html"
out.parent.mkdir(exist_ok=True)
out.write_text(src, encoding="utf-8")
print("wrote", out, len(src), "bytes")

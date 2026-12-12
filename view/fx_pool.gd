class_name FxPool
extends Node2D
## Pooled miracle/punish bursts, per-villager omen glyphs and floating text.
## All sprites/labels are created in _ready and reused; no allocation in play.

var sim: Sim
var _bursts: Array[Sprite2D] = []
var _burst_life: Array[float] = []
var _burst_kind: Array[int] = []  # 0 miracle, 1 punish
var _burst_frames_miracle: Array = []
var _burst_frames_punish: Array = []
var _omens: Array[Sprite2D] = []
var _omen_frames: Array = []
var _labels: Array[Label] = []
var _label_life: Array[float] = []

func _ready() -> void:
	_frames("res://assets/miracle.png", 16, 16, 8, _burst_frames_miracle)
	_frames("res://assets/punish.png", 16, 16, 6, _burst_frames_punish)
	_frames("res://assets/omen.png", 8, 8, 6, _omen_frames)
	for i in range(12):
		var s: Sprite2D = _sprite()
		_bursts.append(s)
		_burst_life.append(0.0)
		_burst_kind.append(0)
	for i in range(6):
		var o: Sprite2D = _sprite()
		o.offset = Vector2(0, -8)
		_omens.append(o)
	for i in range(10):
		var l: Label = Label.new()
		l.add_theme_font_size_override("font_size", 8)
		l.visible = false
		add_child(l)
		_labels.append(l)
		_label_life.append(0.0)

func _sprite() -> Sprite2D:
	var s: Sprite2D = Sprite2D.new()
	s.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	s.visible = false
	add_child(s)
	return s

func _frames(path: String, fw: int, fh: int, cols: int, out: Array) -> void:
	var tex: Texture2D = load(path)
	for c in range(cols):
		var at: AtlasTexture = AtlasTexture.new()
		at.atlas = tex
		at.region = Rect2(c * fw, 0, fw, fh)
		out.append(at)

func set_sim(sim_ref: Sim) -> void:
	sim = sim_ref

func spawn_burst(kind: int, tile_pos: Vector2) -> void:
	for i in range(_bursts.size()):
		if _burst_life[i] <= 0.0:
			_burst_life[i] = 0.9
			_burst_kind[i] = kind
			_bursts[i].position = tile_pos * 8.0
			_bursts[i].visible = true
			return

func spawn_floating(text: String, tile_pos: Vector2) -> void:
	for i in range(_labels.size()):
		if _label_life[i] <= 0.0:
			_label_life[i] = 1.6
			_labels[i].text = text
			_labels[i].position = tile_pos * 8.0 + Vector2(-8, -18)
			_labels[i].visible = true
			return

func _process(dt: float) -> void:
	for i in range(_bursts.size()):
		if _burst_life[i] > 0.0:
			_burst_life[i] -= dt
			var t: float = 1.0 - _burst_life[i] / 0.9
			if _burst_kind[i] == 0:
				var f: int = mini(int(t * 8.0), 7)
				_bursts[i].texture = _burst_frames_miracle[f]
			else:
				var f2: int = mini(int(t * 6.0), 5)
				_bursts[i].texture = _burst_frames_punish[f2]
			_bursts[i].modulate = Color(1, 1, 1, clampf(_burst_life[i] / 0.3, 0.0, 1.0))
			if _burst_life[i] <= 0.0:
				_bursts[i].visible = false
	for i in range(_labels.size()):
		if _label_life[i] > 0.0:
			_label_life[i] -= dt
			_labels[i].position.y -= 6.0 * dt
			_labels[i].modulate = Color(1, 1, 1, clampf(_label_life[i] / 0.5, 0.0, 1.0))
			if _label_life[i] <= 0.0:
				_labels[i].visible = false
	if sim != null:
		for i in range(6):
			var v: Villager = sim.villagers[i]
			_omens[i].visible = v.omen_pending and v.alive
			if _omens[i].visible:
				_omens[i].position = v.pos * 8.0
				_omens[i].texture = _omen_frames[int(sim.tick / 10) % 6]

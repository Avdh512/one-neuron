class_name FxPool
extends Node2D
## Preallocated sprites for omens, miracles, punishments and floating text.
## Nothing is created or freed while playing.

const OMEN_FRAMES := 6
const MIRACLE_FRAMES := 8
const PUNISH_FRAMES := 6

var omen: Sprite2D
var bursts: Array[Sprite2D] = []
var labels: Array[Label] = []
var _omen_t := -1.0
var _omen_elapsed := 0.0
var _burst_t: Array[float] = []
var _burst_speed: Array[float] = []
var _label_t: Array[float] = []
var _spark_pos := PackedVector2Array()
var _spark_vel := PackedVector2Array()
var _spark_t := PackedFloat32Array()
var _spark_col := PackedColorArray()
var _spark_n := 0
var _omen_tex: Texture2D
var _miracle_tex: Texture2D
var _punish_tex: Texture2D
var _font: Font


func _ready() -> void:
	z_index = 6
	_omen_tex = load("res://assets/omen.png")
	_miracle_tex = load("res://assets/miracle.png")
	_punish_tex = load("res://assets/punish.png")
	_font = load("res://assets/font/Silkscreen-Regular.ttf")

	omen = Sprite2D.new()
	omen.texture = _omen_tex
	omen.hframes = OMEN_FRAMES
	omen.centered = true
	omen.visible = false
	add_child(omen)

	for i in 4:
		var s := Sprite2D.new()
		s.centered = true
		s.visible = false
		add_child(s)
		bursts.append(s)
		_burst_t.append(-1.0)
		_burst_speed.append(1.0)

	for i in 8:
		var l := Label.new()
		l.visible = false
		l.z_index = 6
		l.add_theme_font_override("font", _font)
		l.add_theme_font_size_override("font_size", 8)
		l.add_theme_color_override("font_color", Color(0.850980, 0.831373, 0.780392, 1.0))
		add_child(l)
		labels.append(l)
		_label_t.append(-1.0)

	_spark_pos.resize(16)
	_spark_vel.resize(16)
	_spark_t.resize(16)
	_spark_col.resize(16)
	_spark_t.fill(-1.0)
	_spark_n = 0


func play_omen(at: Vector2, seconds: float) -> void:
	if omen == null:
		return
	omen.visible = true
	omen.position = at.round()
	omen.frame = 0
	omen.modulate = Color(0.223529, 0.815686, 0.847059, 1.0)
	_omen_t = seconds
	_omen_elapsed = 0.0


func play_burst(at: Vector2, kind: int) -> void:
	# kind: 0 small miracle, 1 great miracle, 2 punish
	for i in bursts.size():
		if _burst_t[i] > 0.0:
			continue
		var s := bursts[i]
		s.texture = _punish_tex if kind == 2 else _miracle_tex
		s.hframes = PUNISH_FRAMES if kind == 2 else MIRACLE_FRAMES
		s.frame = 0
		s.position = at.round()
		s.scale = Vector2(1.5, 1.5) if kind == 1 else Vector2.ONE
		s.modulate = Color(1, 1, 1, 1) if kind != 2 else Color(0.659, 0.227, 0.196, 1)
		s.visible = true
		_burst_t[i] = 0.9 if kind == 1 else 0.6
		_burst_speed[i] = 8.0 if kind != 2 else 7.0
		return


func float_text(at: Vector2, text: String, positive: bool) -> void:
	for i in labels.size():
		if _label_t[i] > 0.0:
			continue
		var l := labels[i]
		l.text = text
		l.position = at + Vector2(-12, -20)
		l.visible = true
		l.modulate = Color(0.223529, 0.815686, 0.847059, 1.0) if positive else Color(0.659, 0.227, 0.196, 1.0)
		_label_t[i] = 1.1
		return


func play_spark(at: Vector2, positive: bool) -> void:
	# six one-pixel sparks: cyan for rising faith, red for falling
	var col := Color(0.223529, 0.815686, 0.847059, 1.0) if positive else Color(0.659, 0.227, 0.196, 1.0)
	for k in 6:
		var i := -1
		for j in _spark_t.size():
			if _spark_t[j] <= 0.0:
				i = j
				break
		if i < 0:
			return
		var a := float(_spark_n * 2.399) + float(k) * 1.047
		_spark_n += 1
		_spark_pos[i] = at
		_spark_vel[i] = Vector2(cos(a), sin(a) - 0.4) * 18.0
		_spark_t[i] = 0.5 + 0.05 * float(k % 3)
		_spark_col[i] = col
	queue_redraw()


func tick(dt: float) -> void:
	if omen != null and _omen_t > 0.0:
		_omen_t -= dt
		_omen_elapsed += dt
		omen.frame = posmod(int(_omen_elapsed * 8.0), OMEN_FRAMES)
		if _omen_t <= 0.0:
			omen.visible = false
	for i in bursts.size():
		if _burst_t[i] <= 0.0:
			continue
		_burst_t[i] -= dt
		var s := bursts[i]
		s.frame = int((1.0 - maxf(_burst_t[i], 0.0)) * _burst_speed[i]) % s.hframes
		s.modulate.a = clampf(_burst_t[i] * 2.0, 0.0, 1.0)
		if _burst_t[i] <= 0.0:
			s.visible = false
	for i in labels.size():
		if _label_t[i] <= 0.0:
			continue
		_label_t[i] -= dt
		var l := labels[i]
		l.position.y -= 8.0 * dt
		l.modulate.a = clampf(_label_t[i] * 2.0, 0.0, 1.0)
		if _label_t[i] <= 0.0:
			l.visible = false
	var any := false
	for i in _spark_t.size():
		if _spark_t[i] <= 0.0:
			continue
		any = true
		_spark_t[i] -= dt
		_spark_pos[i] += _spark_vel[i] * dt
		_spark_vel[i].y += 34.0 * dt
	if any:
		queue_redraw()


func _draw() -> void:
	for i in _spark_t.size():
		if _spark_t[i] <= 0.0:
			continue
		var c := _spark_col[i]
		c.a = clampf(_spark_t[i] * 2.4, 0.0, 1.0)
		draw_rect(Rect2(_spark_pos[i].round(), Vector2(1, 1)), c)

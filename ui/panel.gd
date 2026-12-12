class_name SidePanel
extends Control
## The heart of the game: day, presence, every villager's faith, and the
## selected villager's eight features, weights and faith. Redraws at 10 Hz.

signal villager_picked(id: int)
signal log_toggled

const FEATURE_ROWS := 8
const ROW_TOP := 105.0
const ROW_H := 8.0

var sim: Sim
var selected: int = 0
var log_lines: Array[String] = []
var vlogs: Array[Array] = [[], [], [], [], [], []]
var expanded: bool = false
var reduce_flashing: bool = false
var show_perf: bool = false
var perf_text: String = ""
var font: Font
var fs: int = 8
var flash: PackedFloat32Array = PackedFloat32Array()
var _prev_w: Array[PackedFloat32Array] = []


func _ready() -> void:
	custom_minimum_size = Vector2(160, 270)
	mouse_filter = Control.MOUSE_FILTER_STOP
	font = load("res://assets/font/Silkscreen-Regular.ttf")
	flash.resize(FEATURE_ROWS)
	flash.fill(0.0)
	for i in 6:
		var w := PackedFloat32Array()
		w.resize(8)
		w.fill(0.0)
		_prev_w.append(w)


func bind(sim_ref: Sim) -> void:
	sim = sim_ref


func refresh(dt: float) -> void:
	if sim == null:
		return
	for i in FEATURE_ROWS:
		flash[i] = maxf(0.0, flash[i] - dt)
	if not reduce_flashing and selected >= 0 and selected < sim.villagers.size():
		var v: Villager = sim.villagers[selected]
		var prev: PackedFloat32Array = _prev_w[selected]
		for i in FEATURE_ROWS:
			if absf(v.neuron.w[i] - prev[i]) > 0.0005:
				prev[i] = v.neuron.w[i]
				flash[i] = 0.4
	queue_redraw()


func _draw() -> void:
	if sim == null:
		return
	_draw_panel_bg()
	var w := sim.world
	var x0 := 5.0
	var xr := 155.0

	# ---- header
	_text(Vector2(x0, 10), "DAY %d/%d" % [sim.day, sim.cfg.days_to_survive], Pal.BONE)
	_text_right(xr, 10, "ALIVE %d" % sim.alive_count, Pal.BONE)
	var pres := sim.god.presence
	_text(Vector2(x0, 20), "PRESENCE", Pal.STONE_L)
	_text_right(xr, 20, "%d/%d" % [int(pres), int(sim.cfg.presence_max)], Pal.STONE_L)
	_bar(Rect2(x0, 22, 150, 4), pres / sim.cfg.presence_max, Pal.DIVINE, Pal.SHADOW)
	_text(Vector2(x0, 35), "MEAN %.2f" % sim.mean_faith, Pal.BONE)
	_text_right(xr, 35, "%d BELIEVE" % sim.faithful_count(), Pal.STONE_L)
	_hline(39)

	# ---- six villagers
	for i in 6:
		var v: Villager = sim.villagers[i]
		var y := 43.0 + i * 7.0
		var c := Pal.DIVINE if i == selected else Pal.BONE
		_text(Vector2(x0, y + 5), "V%d" % i, c)
		_bar(Rect2(19, y, 84, 4), v.faith, Pal.DIVINE if v.alive else Pal.STONE_D, Pal.SHADOW)
		_bar(Rect2(19, y + 4, 84, 1), v.health / 100.0, Pal.BLOOD if v.alive else Pal.SHADOW, Pal.OUTLINE)
		if v.alive:
			_text(Vector2(106, y + 5), "%d" % int(v.faith * 100.0), Pal.STONE_L)
			var sx := 128.0
			if v.praying:
				_text(Vector2(sx, y + 5), "P", Pal.DIVINE)
			elif v.sleeping:
				_text(Vector2(sx, y + 5), "Z", Pal.STONE_L)
			elif v.action == Defs.Action.FLEE:
				_text(Vector2(sx, y + 5), "!", Pal.BLOOD)
			if v.fever:
				_text(Vector2(sx + 8, y + 5), "F", Pal.BLOOD)
			if v.action == Defs.Action.EAT:
				_text(Vector2(sx + 16, y + 5), "E", Pal.BONE)
		else:
			_text(Vector2(106, y + 5), "DEAD", Pal.STONE_D)
	_hline(86)

	# ---- selected villager
	var sv: Villager = sim.villagers[selected]
	var act_name := Defs.action_name(sv.action).to_upper()
	if not sv.alive:
		act_name = "DEAD"
	_text(Vector2(x0, 97), "V%d %s" % [selected, act_name], Pal.DIVINE if sv.alive else Pal.STONE_D)
	_text_right(xr, 97, "%d" % int(sv.health), Pal.STONE_L)

	for i in FEATURE_ROWS:
		var ry := ROW_TOP + i * ROW_H
		var feat := sv.x[i]
		var weight := sv.neuron.w[i]
		var col := Pal.BONE
		if flash[i] > 0.0:
			col = Pal.DIVINE
		_text(Vector2(x0, ry + 7), _short(Defs.FEATURES[i]), col)
		_bar(Rect2(34, ry + 2, 38, 4), clampf(feat, 0.0, 1.0), Pal.BONE, Pal.SHADOW)
		var cx := 92.0
		draw_line(Vector2(cx, ry + 1), Vector2(cx, ry + 7), Pal.STONE_D, 1.0)
		var half := 20.0
		var ww := clampf(weight / 3.0, -1.0, 1.0) * half
		var wcol := Pal.DIVINE if weight >= 0.0 else Pal.BLOOD
		if absf(ww) >= 1.0:
			draw_rect(Rect2(cx + minf(ww, 0.0), ry + 3, absf(ww), 3), wcol)
		_text_right(xr, ry + 7, "%+.1f" % weight, col)
	_hline(178)

	_text(Vector2(x0, 188), "FAITH %.2f" % sv.faith, Pal.DIVINE)
	var delta := sv.last_delta
	if absf(delta) >= 0.001:
		_text_right(xr, 188, "%+.2f" % delta, Pal.DIVINE if delta > 0.0 else Pal.BLOOD)
	var last := ""
	if selected < vlogs.size() and vlogs[selected].size() > 0:
		last = vlogs[selected][vlogs[selected].size() - 1]
	_text(Vector2(x0, 198), _clip(last, 30), Pal.STONE_L)

	# ---- log
	_hline(202)
	_text(Vector2(x0, 210), "LOG", Pal.STONE_L)
	if expanded:
		_text_right(xr, 210, "TAP TO CLOSE", Pal.STONE_D)
	var count := 7 if expanded else 5
	var start := maxi(0, log_lines.size() - count)
	var ly := 219.0
	for i in range(start, log_lines.size()):
		_text(Vector2(x0, ly), _clip(log_lines[i], 30), Pal.BONE)
		ly += 7.0

	if show_perf:
		_text(Vector2(x0, 265), perf_text, Pal.STONE_L)


func _short(name: String) -> String:
	match name:
		"fear": return "FEAR"
		"hunger": return "HUNGER"
		"miracle": return "MIRC"
		"omen": return "OMEN"
		"peers": return "PEER"
		"trust": return "TRST"
		"lonely": return "LONE"
		"charisma": return "CHAR"
	return name.to_upper()


func _draw_panel_bg() -> void:
	var sb := get_theme_stylebox("panel", "Panel")
	if sb != null:
		sb.draw(get_canvas_item(), Rect2(Vector2.ZERO, Vector2(160, 270)))
	else:
		draw_rect(Rect2(0, 0, 160, 270), Pal.SHADOW)


func _text(pos: Vector2, text: String, col: Color) -> void:
	draw_string(font, pos, text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, col)


func _text_right(right_x: float, y: float, text: String, col: Color) -> void:
	var w := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
	draw_string(font, Vector2(right_x - w, y), text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, col)


func _bar(rect: Rect2, value: float, col: Color, bg: Color) -> void:
	draw_rect(rect, bg)
	var v := clampf(value, 0.0, 1.0)
	if v > 0.0:
		draw_rect(Rect2(rect.position, Vector2(rect.size.x * v, rect.size.y)), col)


func _hline(y: float) -> void:
	draw_line(Vector2(5, y), Vector2(155, y), Pal.STONE_D, 1.0)


func _clip(text: String, max_chars: int) -> String:
	if text.length() <= max_chars:
		return text
	return text.substr(0, max_chars - 2) + ".."


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		var p: Vector2 = event.position
		if p.y >= 202.0:
			emit_signal("log_toggled")
			accept_event()
			return
		if p.y >= 39.0 and p.y < 86.0:
			var idx := int((p.y - 43.0) / 7.0)
			if idx >= 0 and idx < 6:
				emit_signal("villager_picked", idx)
				accept_event()
			return
	elif event is InputEventScreenTouch and event.pressed:
		var p: Vector2 = event.position
		if p.y >= 202.0:
			emit_signal("log_toggled")
			return
		if p.y >= 39.0 and p.y < 86.0:
			var idx := int((p.y - 43.0) / 7.0)
			if idx >= 0 and idx < 6:
				emit_signal("villager_picked", idx)

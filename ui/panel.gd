class_name SidePanel
extends Control
## The heart of the game: day, presence, every villager's faith, and the
## selected villager's portrait, eight features, weights and home.

signal villager_picked(id: int)
signal log_toggled

const FEATURE_ROWS := 8
const ROW_TOP := 141.0
const ROW_STEP := 7.0


var sim: Sim
var selected: int = 0
var log_lines: Array[String] = []
var vlogs: Array[Array] = [[], [], [], [], [], []]
var expanded: bool = false
var reduce_flashing: bool = false
var show_perf: bool = false
var perf_text: String = ""
var font: Font
var villager_tex: Texture2D
var fs: int = 8
var flash: PackedFloat32Array = PackedFloat32Array()
var _prev_w: Array[PackedFloat32Array] = []


func _ready() -> void:
	custom_minimum_size = Vector2(160, 270)
	mouse_filter = Control.MOUSE_FILTER_STOP
	font = load("res://assets/font/Silkscreen-Regular.ttf")
	villager_tex = load("res://assets/villagers.png")
	flash.resize(FEATURE_ROWS)
	flash.fill(0.0)
	for i in 6:
		var w := PackedFloat32Array()
		w.resize(8)
		w.fill(0.0)
		_prev_w.append(w)


func bind(sim_ref: Sim) -> void:
	sim = sim_ref


func push_villager_event(id: int, line: String) -> void:
	if id < 0 or id >= vlogs.size():
		return
	var arr: Array = vlogs[id]
	arr.append(line)
	while arr.size() > 3:
		arr.pop_front()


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
	var x0 := 5.0
	var xr := 155.0

	# ---- header
	_text(Vector2(x0, 11), "DAY %d/%d" % [sim.day, sim.cfg.days_to_survive], Pal.BONE)
	_text_right(xr, 11, "ALIVE %d" % sim.alive_count, Pal.BONE)
	_text(Vector2(x0, 21), "PRESENCE", Pal.STONE_L)
	_text_right(xr, 21, "%d/%d" % [int(sim.god.presence), int(sim.cfg.presence_max)], Pal.STONE_L)
	_presence_bar(5, 24, 150, 5)
	_text(Vector2(x0, 37), "MEAN %.2f" % sim.mean_faith, Pal.BONE)
	_text_right(xr, 37, "%d BELIEVE" % sim.faithful_count(), Pal.STONE_L)
	_hline(41)

	# ---- six villagers, by name
	var row := 0
	for i in sim.villagers.size():
		var v: Villager = sim.villagers[i]
		if v.unborn:
			continue
		var y := 44.0 + row * 8.0
		row += 1
		var c := Pal.DIVINE if i == selected else Pal.BONE
		_text(Vector2(x0, y + 8), v.vname.substr(0, 6), c)
		_bar(Rect2(37, y + 4, 66, 4), v.faith, Pal.DIVINE if v.alive else Pal.STONE_D, Pal.SHADOW)
		if v.alive:
			_text(Vector2(106, y + 8), "%d" % int(v.faith * 100.0), Pal.STONE_L)
			var sx := 126.0
			if v.has_home:
				_text(Vector2(sx, y + 8), "H", Pal.GRASS_L)
			elif v.home_cell.x >= 0:
				_text(Vector2(sx, y + 8), "h", Pal.GRASS)
			if v.praying:
				_text(Vector2(sx + 8, y + 8), "P", Pal.DIVINE)
			elif v.sleeping:
				_text(Vector2(sx + 8, y + 8), "Z", Pal.STONE_L)
			elif v.action == Defs.Action.FLEE:
				_text(Vector2(sx + 8, y + 8), "!", Pal.BLOOD)
			if v.fever:
				_text(Vector2(sx + 16, y + 8), "F", Pal.BLOOD)
		else:
			_text(Vector2(106, y + 8), "DEAD", Pal.STONE_D)
	_hline(109)

	# ---- selected villager
	var sv: Villager = sim.villagers[selected]
	draw_texture_rect_region(villager_tex, Rect2(5, 113, 16, 24),
		Rect2(0, sv.variant * 12, 8, 12))
	_text(Vector2(25, 121), sv.vname.to_upper(), Pal.DIVINE if sv.alive else Pal.STONE_D)
	_text(Vector2(25, 131), Defs.action_name(sv.action).to_upper(), Pal.STONE_L)
	_text_right(xr, 131, "%.2f" % sv.faith, Pal.DIVINE)
	_bar(Rect2(5, 139, 16, 2), sv.health / 100.0, Pal.BLOOD, Pal.SHADOW)

	for i in FEATURE_ROWS:
		var ry := ROW_TOP + i * ROW_STEP
		var feat := sv.x[i]
		var weight := sv.neuron.w[i]
		var col := Pal.BONE
		if flash[i] > 0.0:
			col = Pal.DIVINE
		_text(Vector2(x0, ry + 6), _short(Defs.FEATURES[i]), col)
		_bar(Rect2(37, ry + 1, 32, 4), clampf(feat, 0.0, 1.0), Pal.BONE, Pal.SHADOW)
		var cx := 88.0
		draw_rect(Rect2(cx - 18, ry + 4, 36, 1), Pal.SHADOW)
		draw_line(Vector2(cx, ry + 1), Vector2(cx, ry + 7), Pal.STONE_D, 1.0)
		var half := 18.0
		var ww := clampf(weight / 3.0, -1.0, 1.0) * half
		var wcol := Pal.DIVINE if weight >= 0.0 else Pal.BLOOD
		if absf(ww) >= 1.0:
			draw_rect(Rect2(cx + minf(ww, 0.0), ry + 3, absf(ww), 3), wcol)
		_text_right(xr, ry + 6, "%+.1f" % weight, col)
	_hline(199)

	var home_text := "NO HOME"
	if sv.has_home:
		home_text = "HOME %d/%d" % [sv.home_stage, sim.cfg.home_stages]
	elif sv.home_cell.x >= 0:
		home_text = "BUILDING %d/%d" % [sv.home_stage, sim.cfg.home_stages]
	_text(Vector2(x0, 207), home_text, Pal.GRASS_L if sv.has_home else Pal.STONE_L)
	_text(Vector2(92, 207), "GEN %d" % maxi(1, sv.gen), Pal.STONE_L)
	var delta := sv.last_delta
	if absf(delta) >= 0.001:
		_text_right(xr, 207, "%+.2f" % delta, Pal.DIVINE if delta > 0.0 else Pal.BLOOD)

	# ---- log
	_hline(211)
	_text(Vector2(x0, 219), "LOG", Pal.STONE_L)
	if expanded:
		_text_right(xr, 219, "TAP TO CLOSE", Pal.STONE_D)
	var count := 6 if expanded else 5
	var start := maxi(0, log_lines.size() - count)
	var ly := 228.0
	var step := 7.0 if expanded else 8.0
	for i in range(start, log_lines.size()):
		_text(Vector2(x0, ly), _clip(log_lines[i], 30), Pal.BONE)
		ly += step

	if show_perf:
		_text(Vector2(x0, 266), perf_text, Pal.STONE_L)


func _presence_bar(x: float, y: float, w: float, h: float) -> void:
	var segments := 10
	var gap := 1.0
	var sw := (w - gap * (segments - 1)) / segments
	var filled := sim.god.presence / sim.cfg.presence_max * segments
	for i in segments:
		var r := Rect2(x + i * (sw + gap), y, sw, h)
		draw_rect(r, Pal.SHADOW)
		var fill := clampf(filled - i, 0.0, 1.0)
		if fill > 0.0:
			draw_rect(Rect2(r.position, Vector2(sw * fill, h)), Pal.DIVINE if fill >= 1.0 else Pal.WATER)


func _short(name: String) -> String:
	match name:
		"fear": return "FEAR"
		"hunger": return "HUNGR"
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


func _row_villager(row: int) -> int:
	var seen := 0
	for i in sim.villagers.size():
		if sim.villagers[i].unborn:
			continue
		if seen == row:
			return i
		seen += 1
	return -1


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		var p: Vector2 = event.position
		if p.y >= 211.0:
			emit_signal("log_toggled")
			accept_event()
			return
		if p.y >= 41.0 and p.y < 100.0:
			var idx := _row_villager(int((p.y - 44.0) / 8.0))
			if idx >= 0:
				emit_signal("villager_picked", idx)
				accept_event()
			return
	elif event is InputEventScreenTouch and event.pressed:
		var p: Vector2 = event.position
		if p.y >= 211.0:
			emit_signal("log_toggled")
			return
		if p.y >= 41.0 and p.y < 100.0:
			var idx := _row_villager(int((p.y - 44.0) / 8.0))
			if idx >= 0:
				emit_signal("villager_picked", idx)

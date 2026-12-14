class_name SidePanel
extends Control
## The heart of the game: day, presence, every villager's faith, and the
## selected villager's portrait, eight features, weights and home.
##
## Three ways to read one mind:
##   WEIGHTS  raw w[i] beside the feature value x[i]
##   WHY      w[i]*x[i], sorted by influence, plus the bias and z
##   CMP      two villagers' weights in the same row
## Tap the portrait for WHY, the footer for CMP. The log expands into the
## selected villager's faith graph and their last events.

signal villager_picked(id: int)
signal log_toggled

const FEATURE_ROWS := 8
const ROW_TOP := 142.0
const ROW_STEP := 7.0
const LOG_TOP := 228.0
const VILLAGER_COLORS := [Pal.BLOOD, Pal.WATER, Pal.BONE, Pal.DIRT, Pal.FIRE, Pal.STONE_D]


var sim: Sim
var selected: int = 0
var compare_id: int = -1
var why_mode: bool = false
var log_lines: Array[String] = []
var vlogs: Array[Array] = [[], [], [], [], [], [], [], []]
var expanded: bool = false
var reduce_flashing: bool = false
var show_perf: bool = false
var perf_text: String = ""
var font: Font
var villager_tex: Texture2D
var fs: int = 8
var flash: PackedFloat32Array = PackedFloat32Array()
var _prev_w: Array[PackedFloat32Array] = []
var learn_t: float = 0.0
var learn_old: float = 0.0
var learn_new: float = 0.0
var status_text: String = ""
var status_t: float = 0.0


func _ready() -> void:
	custom_minimum_size = Vector2(160, 270)
	mouse_filter = Control.MOUSE_FILTER_STOP
	font = load("res://assets/font/Silkscreen-Regular.ttf")
	villager_tex = load("res://assets/villagers.png")
	flash.resize(FEATURE_ROWS)
	flash.fill(0.0)
	for i in 8:
		var w := PackedFloat32Array()
		w.resize(8)
		w.fill(0.0)
		_prev_w.append(w)


func bind(sim_ref: Sim) -> void:
	sim = sim_ref


func push_villager_event(id: int, day: int, source: int, delta: float) -> void:
	if id < 0 or id >= vlogs.size():
		return
	var arr: Array = vlogs[id]
	arr.append({"day": day, "source": source, "delta": delta})
	while arr.size() > 8:
		arr.pop_front()


func show_learning(old_value: float, new_value: float) -> void:
	learn_old = old_value
	learn_new = new_value
	learn_t = 1.4


func flash_status(text: String, seconds: float) -> void:
	status_text = text
	status_t = maxf(0.5, seconds)
	queue_redraw()


func toggle_why() -> void:
	why_mode = not why_mode
	compare_id = -1
	queue_redraw()


func toggle_compare() -> void:
	if compare_id >= 0:
		compare_id = -1
		queue_redraw()
		return
	compare_id = _next_alive(selected)
	why_mode = false
	queue_redraw()


func _next_alive(from: int) -> int:
	if sim == null:
		return -1
	for k in range(1, sim.villagers.size()):
		var i := (from + k) % sim.villagers.size()
		if sim.villagers[i].alive:
			return i
	return -1


func refresh(dt: float) -> void:
	if sim == null:
		return
	learn_t = maxf(0.0, learn_t - dt)
	status_t = maxf(0.0, status_t - dt)
	for i in FEATURE_ROWS:
		flash[i] = maxf(0.0, flash[i] - dt)
	if selected < 0 or selected >= sim.villagers.size():
		selected = _next_alive(-1)
	if compare_id >= 0 and (compare_id >= sim.villagers.size() or not sim.villagers[compare_id].alive or compare_id == selected):
		compare_id = -1
	if not reduce_flashing and selected >= 0 and selected < sim.villagers.size():
		var v: Villager = sim.villagers[selected]
		var prev: PackedFloat32Array = _prev_w[selected]
		for i in FEATURE_ROWS:
			if absf(v.neuron.w[i] - prev[i]) > 0.0005:
				prev[i] = v.neuron.w[i]
				flash[i] = 0.5
	queue_redraw()


func _draw() -> void:
	if sim == null:
		return
	_draw_panel_bg()
	var x0 := 5.0
	var xr := 155.0

	# ---- header
	_text(Vector2(x0, 11), "DAY %d/%d %s" % [sim.day, sim.cfg.days_to_survive, sim.season_name()], Pal.BONE)
	_text_right(xr, 11, "ALIVE %d" % sim.alive_count, Pal.BONE)
	_text(Vector2(x0, 21), "PRESENCE", Pal.STONE_L)
	_text_right(xr, 21, "%d/%d" % [int(sim.god.presence), int(sim.cfg.presence_max)], Pal.STONE_L)
	_presence_bar(5, 24, 150, 5)
	_text(Vector2(x0, 37), "MEAN %.2f  %d/%d BEL" % [sim.mean_faith, sim.faithful_count(), sim.cfg.win_count], Pal.BONE)
	_text_right_small(xr, 37, "B%d W%d S%d" % [sim.world.store_berries, sim.world.store_wood, sim.world.store_stone], Pal.STONE_L)
	_hline(41)

	# ---- every villager, by name
	var row := 0
	for i in sim.villagers.size():
		var v: Villager = sim.villagers[i]
		if v.unborn:
			continue
		var y := 44.0 + row * 8.0
		row += 1
		var c: Color = Pal.DIVINE if i == selected else VILLAGER_COLORS[v.variant % VILLAGER_COLORS.size()]
		_text(Vector2(5, y + 8), v.vname.substr(0, 6), c)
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
	draw_texture_rect_region(villager_tex, Rect2(5, 109, 24, 32),
		Rect2(4 * 24, sv.variant * 32, 24, 32))
	var cv: Villager = null
	if compare_id >= 0:
		cv = sim.villagers[compare_id]
	if cv != null:
		_text(Vector2(32, 121), "%s|%s" % [sv.vname.substr(0, 5).to_upper(), cv.vname.substr(0, 5).to_upper()], Pal.BONE)
	else:
		_text(Vector2(32, 121), sv.vname.to_upper(), Pal.DIVINE if sv.alive else Pal.STONE_D)
	var kind := Defs.action_name(sv.action).to_upper()
	var title := sv.title(sim.day)
	if not title.is_empty():
		kind += " / " + title.to_upper()
	_text(Vector2(32, 131), kind, Pal.STONE_L)
	_text_right(xr, 131, "%.2f" % sv.faith, Pal.DIVINE)
	_bar(Rect2(5, 143, 24, 2), sv.health / 100.0, Pal.BLOOD, Pal.SHADOW)

	if cv != null:
		_draw_compare(sv, cv)
	elif why_mode:
		_draw_why(sv)
	else:
		_draw_weights(sv)
	_hline(201)

	# ---- footer: mode switches, bias, last lesson
	var why_col := Pal.DIVINE if why_mode else Pal.STONE_L
	var cmp_col := Pal.FIRE if cv != null else Pal.STONE_L
	_text(Vector2(x0, 209), "WHY", why_col)
	_text(Vector2(31, 209), "CMP", cmp_col)
	var bias := sv.neuron.b
	_text(Vector2(58, 209), "B %+.2f" % bias, Pal.STONE_L)
	if cv != null:
		_text_right(xr, 209, "%+.1f|%+.1f" % [sv.neuron.b, cv.neuron.b], Pal.STONE_L)
	elif why_mode:
		pass
	elif learn_t > 0.0:
		_text_right(xr, 209, "%.2f>%.2f" % [learn_old, learn_new], Pal.DIVINE if learn_new >= learn_old else Pal.BLOOD)
	else:
		var delta := sv.last_delta
		if absf(delta) >= 0.001:
			_text_right(xr, 209, "%+.2f" % delta, Pal.DIVINE if delta > 0.0 else Pal.BLOOD)
		else:
			_text_right(xr, 209, "GEN %d" % maxi(1, sv.gen), Pal.STONE_L)

	# ---- log, or the selected villager's story
	_hline(212)
	if status_t > 0.0:
		_text(Vector2(x0, 220), _clip(status_text.to_upper(), 31), Pal.DIVINE)
	elif expanded:
		_draw_story(sv)
	else:
		_text(Vector2(x0, 220), "LOG", Pal.STONE_L)
		_text_right(xr, 220, "TAP FOR STORY", Pal.STONE_D)
		var count := 3
		var start := maxi(0, log_lines.size() - count)
		var ly := LOG_TOP
		for i in range(start, log_lines.size()):
			var wrapped := _wrap2(log_lines[i], 31)
			for k in wrapped.size():
				_text_small(Vector2(x0, ly), wrapped[k], Pal.BONE if k == 0 else Pal.STONE_L)
				ly += 7.0
			ly += 1.0
	if status_t > 0.0 and expanded:
		_draw_story_body(sv)

	if show_perf:
		_text(Vector2(x0, 266), perf_text, Pal.STONE_L)


func _draw_weights(v: Villager) -> void:
	for i in FEATURE_ROWS:
		var ry := ROW_TOP + i * ROW_STEP
		var feat := v.x[i]
		var weight := v.neuron.w[i]
		var col := Pal.BONE
		if flash[i] > 0.0:
			col = Pal.DIVINE
		_text(Vector2(5, ry + 6), _short(Defs.FEATURES[i]), col)
		_bar(Rect2(37, ry + 1, 32, 4), clampf(feat, 0.0, 1.0), Pal.BONE, Pal.SHADOW)
		var cx := 88.0
		draw_rect(Rect2(cx - 18, ry + 4, 36, 1), Pal.SHADOW)
		draw_line(Vector2(cx, ry + 1), Vector2(cx, ry + 7), Pal.STONE_D, 1.0)
		var half := 18.0
		var ww := clampf(weight / 3.0, -1.0, 1.0) * half
		var wcol := Pal.DIVINE if weight >= 0.0 else Pal.BLOOD
		if absf(ww) >= 1.0:
			draw_rect(Rect2(cx + minf(ww, 0.0), ry + 3, absf(ww), 3), wcol)
		_text_right(155, ry + 6, "%+.1f" % weight, col)


func _draw_why(v: Villager) -> void:
	var order: Array[int] = []
	for i in FEATURE_ROWS:
		order.append(i)
	# insertion sort: biggest |w*x| first (no lambda, keeps the parser happy)
	for i in range(1, order.size()):
		var key: int = order[i]
		var j := i - 1
		while j >= 0 and absf(v.neuron.w[order[j]] * v.x[order[j]]) < absf(v.neuron.w[key] * v.x[key]):
			order[j + 1] = order[j]
			j -= 1
		order[j + 1] = key
	for row in FEATURE_ROWS:
		var i: int = order[row]
		var ry := ROW_TOP + row * ROW_STEP
		var part := v.neuron.w[i] * v.x[i]
		var col := Pal.DIVINE if part >= 0.0 else Pal.BLOOD
		_text(Vector2(5, ry + 6), _short(Defs.FEATURES[i]), Pal.BONE)
		var cx := 84.0
		var half := 28.0
		draw_rect(Rect2(cx - half, ry + 4, half * 2, 1), Pal.SHADOW)
		draw_line(Vector2(cx, ry + 1), Vector2(cx, ry + 7), Pal.STONE_D, 1.0)
		var ww := clampf(part / 2.0, -1.0, 1.0) * half
		if absf(ww) >= 1.0:
			draw_rect(Rect2(cx + minf(ww, 0.0), ry + 3, absf(ww), 3), col)
		_text_right(155, ry + 6, "%+.2f" % part, col)
	var z := v.neuron.b
	for i in FEATURE_ROWS:
		z += v.neuron.w[i] * v.x[i]
	_text_right(155, 209, "Z %+.2f" % z, Pal.BONE)


func _draw_compare(a: Villager, b: Villager) -> void:
	for i in FEATURE_ROWS:
		var ry := ROW_TOP + i * ROW_STEP
		_text(Vector2(5, ry + 6), _short(Defs.FEATURES[i]), Pal.BONE)
		var wa := a.neuron.w[i]
		var wb := b.neuron.w[i]
		draw_rect(Rect2(37, ry + 1, 50, 6), Pal.SHADOW)
		draw_line(Vector2(62, ry + 1), Vector2(62, ry + 7), Pal.STONE_D, 1.0)
		var aw := clampf(wa / 3.0, -1.0, 1.0) * 24.0
		var bw := clampf(wb / 3.0, -1.0, 1.0) * 24.0
		if absf(aw) >= 1.0:
			draw_rect(Rect2(62 + minf(aw, 0.0), ry + 1, absf(aw), 2), Pal.BONE)
		if absf(bw) >= 1.0:
			draw_rect(Rect2(62 + minf(bw, 0.0), ry + 5, absf(bw), 2), Pal.FIRE)
		_text_right(118, ry + 6, "%+.1f" % wa, Pal.BONE)
		_text_right(155, ry + 6, "%+.1f" % wb, Pal.FIRE)


func _draw_story(v: Villager) -> void:
	_text(Vector2(5, 220), "%s'S STORY" % v.vname.substr(0, 8).to_upper(), Pal.DIVINE)
	_text_right(155, 220, "TAP TO CLOSE", Pal.STONE_D)
	_draw_story_body(v)


func _draw_story_body(v: Villager) -> void:
	var rect := Rect2(5, 224, 150, 24)
	draw_rect(rect, Pal.SHADOW)
	var n := v.history.size()
	if n >= 2:
		var pts := PackedVector2Array()
		for i in n:
			var x := rect.position.x + rect.size.x * float(i) / float(maxi(1, n - 1))
			var y := rect.position.y + rect.size.y * (1.0 - clampf(v.history[i], 0.0, 1.0))
			pts.append(Vector2(x, y))
		draw_line(Vector2(rect.position.x, rect.position.y + rect.size.y * 0.5),
			Vector2(rect.end.x, rect.position.y + rect.size.y * 0.5), Pal.STONE_D, 1.0)
		draw_polyline(pts, Pal.DIVINE, 1.0)
		_text_small(Vector2(rect.position.x + 1, rect.position.y + 7), "1.0", Pal.STONE_L)
		_text_small(Vector2(rect.end.x - 18, rect.position.y + 7), "D%d" % sim.day, Pal.STONE_L)
	else:
		_text_small(Vector2(rect.position.x + 4, rect.position.y + 14), "WAITING FOR DAWN", Pal.STONE_L)

	var arr: Array = vlogs[selected] if selected >= 0 and selected < vlogs.size() else []
	var start := maxi(0, arr.size() - 3)
	var ly := 254.0
	if arr.is_empty():
		_text_small(Vector2(5, ly), "NO SIGNS YET", Pal.STONE_L)
	for i in range(start, arr.size()):
		var e: Dictionary = arr[i]
		var src := _source_text(int(e.get("source", 0)))
		var d := float(e.get("delta", 0.0))
		var col := Pal.DIVINE if d >= 0.0 else Pal.BLOOD
		_text_small(Vector2(5, ly), "D%d %s" % [int(e.get("day", 0)), src], Pal.BONE)
		_text_right(155, ly, "%+.2f" % d, col)
		ly += 7.0


func _source_text(source: int) -> String:
	match source:
		Defs.LearnSource.OMEN_TRUE: return "omen true"
		Defs.LearnSource.OMEN_FALSE: return "omen false"
		Defs.LearnSource.DREAM: return "dream"
		Defs.LearnSource.SMALL: return "miracle"
		Defs.LearnSource.GREAT: return "great"
		Defs.LearnSource.PUNISH: return "punish"
		Defs.LearnSource.DEATH: return "death"
		Defs.LearnSource.WOLF: return "wolf"
		Defs.LearnSource.MOURN: return "mourn"
		Defs.LearnSource.RUMOUR: return "rumour"
		Defs.LearnSource.PROMISE: return "promise"
	return "event"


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


func _text_small(pos: Vector2, text: String, col: Color) -> void:
	draw_string(font, pos, text, HORIZONTAL_ALIGNMENT_LEFT, -1, 7, col)


func _text_right(right_x: float, y: float, text: String, col: Color) -> void:
	var w := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
	draw_string(font, Vector2(right_x - w, y), text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, col)


func _text_right_small(right_x: float, y: float, text: String, col: Color) -> void:
	var w := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 7).x
	draw_string(font, Vector2(right_x - w, y), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 7, col)


func _bar(rect: Rect2, value: float, col: Color, bg: Color) -> void:
	draw_rect(rect, bg)
	var v := clampf(value, 0.0, 1.0)
	if v > 0.0:
		draw_rect(Rect2(rect.position, Vector2(rect.size.x * v, rect.size.y)), col)


func _hline(y: float) -> void:
	draw_line(Vector2(5, y), Vector2(155, y), Pal.STONE_D, 1.0)


func _wrap2(text: String, max_chars: int) -> PackedStringArray:
	var out := PackedStringArray()
	if text.length() <= max_chars:
		out.append(text)
		return out
	var cut := text.rfind(" ", max_chars)
	if cut <= 0:
		cut = max_chars
	out.append(text.substr(0, cut))
	var rest := text.substr(cut).strip_edges()
	if rest.length() > max_chars:
		rest = rest.substr(0, max_chars - 2) + ".."
	out.append(rest)
	return out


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


func _is_why_tap(p: Vector2) -> bool:
	return p.y >= 202.0 and p.y < 211.0 and p.x < 29.0


func _is_cmp_tap(p: Vector2) -> bool:
	return p.y >= 202.0 and p.y < 211.0 and p.x >= 29.0 and p.x < 56.0


func _handle_tap(p: Vector2) -> bool:
	if p.y >= 212.0:
		emit_signal("log_toggled")
		return true
	if _is_why_tap(p):
		toggle_why()
		return true
	if _is_cmp_tap(p):
		toggle_compare()
		return true
	if p.y >= 112.0 and p.y < 140.0:
		toggle_why()
		return true
	if p.y >= 41.0 and p.y < 100.0:
		var idx := _row_villager(int((p.y - 44.0) / 8.0))
		if idx >= 0:
			emit_signal("villager_picked", idx)
			return true
	return false


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if _handle_tap(event.position):
			accept_event()
	elif event is InputEventScreenTouch and event.pressed:
		_handle_tap(event.position)

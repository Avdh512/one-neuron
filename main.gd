extends Node3D
## Game shell: owns the Sim, drives it from _physics_process (60 Hz),
## renders through the 3D world view, and forwards view events to FX/audio.
## The view never writes sim state; player input becomes tick-stamped commands.

var cfg: Config
var sim: Sim
var world3d: World3DView
var hud: Hud
var menus: Menus
var ui_layer: CanvasLayer

var started: bool = false
var paused_flag: bool = false
var selected_villager: int = 0
var targeting_act: int = -1
var pending_tile: Vector2i = Vector2i(-99, -99)
var current_seed_text: String = "12345"
var end_shown: bool = false

var muted: bool = false
var reduce_flashing: bool = false
var audio_started: bool = false
var sfx_players: Array[AudioStreamPlayer] = []
var sfx_index: int = 0
var streams: Dictionary = {}

var _hud_accum: float = 0.0
var _sim_us_ema: float = 0.0
var _ev_seen: int = 0
var _ev_synced: bool = false
var _size_accum: float = 0.0
var _world_accum: float = 0.0
var low_quality: bool = false

func _ready() -> void:
	cfg = load("res://data/config.tres") as Config
	if cfg == null:
		cfg = Config.new()
	_load_settings()
	# Low quality on phones: no shadows, fewer particles (High elsewhere).
	if OS.has_feature("mobile") or DisplayServer.window_get_size().x < 900:
		low_quality = true
	_build_world()
	_build_ui()
	_build_audio()
	menus.show_title()
	hud.visible = false
	var shot_path: String = _arg_value("--screenshot=")
	if shot_path.length() > 0:
		_run_screenshot(shot_path)

## The same mixed strategy the battery measures (used for demo captures only).
func _bot_act() -> void:
	if not sim.fire_lit and sim.god.presence >= sim.cfg.cost_small_miracle:
		sim.cast_act(Sim.GOD_SMALL, -1)
	elif sim.god.is_raining(sim.tick) and sim.god.presence >= sim.cfg.cost_small_miracle:
		sim.cast_act(Sim.GOD_SMALL, -1)
	elif not sim.wolves.is_empty() and sim.god.presence >= sim.cfg.cost_great_miracle:
		sim.cast_act(Sim.GOD_GREAT, -1)
	elif sim.god.presence >= sim.cfg.cost_punish and _starving_believer() >= 0:
		sim.cast_act(Sim.GOD_PUNISH, _starving_believer())
	elif sim.day_time < 15.0 and sim.mean_faith > 0.55 and sim.god.presence >= sim.cfg.cost_punish + 4.0 and sim.fire_lit:
		sim.cast_act(Sim.GOD_PUNISH, _best_faith())
	elif sim.god.presence >= sim.cfg.cost_omen + 5.0 and sim.wolves.is_empty() and sim.day_time < 15.0 and sim.mean_faith < 0.5:
		sim.cast_act(Sim.GOD_OMEN, _most_central())
	elif sim.mean_faith < 0.35 and sim.god.presence >= sim.cfg.cost_great_miracle + 5.0:
		sim.cast_act(Sim.GOD_GREAT, _best_faith())
	elif sim.mean_faith < 0.4 and sim.god.presence >= sim.cfg.cost_small_miracle + 5.0 and sim.day_time < 15.0:
		sim.cast_act(Sim.GOD_SMALL, _best_faith())

func _starving_believer() -> int:
	for v in sim.villagers:
		if v.alive and v.faith > 0.7 and v.satiety < 25.0:
			return v.id
	return -1

func _most_central() -> int:
	var altar: Vector2 = Vector2(sim.world.altar_tile) + Vector2(0.5, 0.5)
	var best: int = -1
	var best_d: float = 1e9
	for v in sim.villagers:
		if v.alive:
			var d: float = v.pos.distance_to(altar)
			if d < best_d:
				best_d = d
				best = v.id
	return best

func _best_faith() -> int:
	var best: int = -1
	var best_val: float = -1.0
	for v in sim.villagers:
		if v.alive and v.faith > best_val:
			best_val = v.faith
			best = v.id
	return best

func _arg_value(prefix: String) -> String:
	for a in OS.get_cmdline_user_args():
		if a.begins_with(prefix):
			return a.substr(prefix.length())
	return ""

func _build_world() -> void:
	world3d = World3DView.new()
	add_child(world3d)
	world3d.low_quality = low_quality

func _build_ui() -> void:
	var font: Font = load("res://assets/font/Silkscreen-Regular.ttf")
	var theme: Theme = load("res://data/theme.tres") as Theme
	if theme == null:
		theme = ThemeFactory.make_theme(font)
	# Controls must live under a CanvasLayer to render over the 3D world.
	ui_layer = CanvasLayer.new()
	ui_layer.layer = 5
	add_child(ui_layer)
	hud = load("res://ui/hud.tscn").instantiate()
	hud.theme = theme
	ui_layer.add_child(hud)
	hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hud.size = get_viewport().get_visible_rect().size
	get_viewport().size_changed.connect(func() -> void:
		hud.size = get_viewport().get_visible_rect().size)
	hud.act_selected.connect(_on_act_selected)
	hud.mute_toggled.connect(_on_mute_toggled)
	hud.flashing_toggled.connect(_on_flashing_toggled)
	hud.pause_pressed.connect(_toggle_pause)
	hud.panel.set_muted(muted)
	hud.panel.set_reduce_flashing(reduce_flashing)
	menus = load("res://ui/menus.tscn").instantiate()
	add_child(menus)
	menus.title_box.theme = theme
	menus.pause_box.theme = theme
	menus.end_box.theme = theme
	menus.play_seed.connect(_on_play_seed)
	menus.resume_pressed.connect(func() -> void: _set_paused(false))
	menus.restart_pressed.connect(func() -> void: start_game(current_seed_text))
	menus.copy_seed_pressed.connect(func() -> void: DisplayServer.clipboard_set(current_seed_text))
	menus.title_pressed.connect(_to_title)

func _build_audio() -> void:
	for name in ["wind_loop", "fire_loop", "bell", "howl", "death", "ui_click"]:
		streams[name] = load("res://assets/audio/%s.wav" % name)
	for i in range(3):
		var p: AudioStreamPlayer = AudioStreamPlayer.new()
		add_child(p)
		sfx_players.append(p)

func _start_loops() -> void:
	if audio_started:
		return
	audio_started = true
	for name in ["wind_loop", "fire_loop"]:
		var p: AudioStreamPlayer = AudioStreamPlayer.new()
		p.stream = streams[name]
		p.volume_db = -26.0
		p.playback_type = AudioServer.PLAYBACK_TYPE_STREAM
		add_child(p)
		p.play()

func _play_sfx(name: String) -> void:
	if muted or not audio_started:
		return
	var p: AudioStreamPlayer = sfx_players[sfx_index]
	sfx_index = (sfx_index + 1) % sfx_players.size()
	p.stream = streams[name]
	p.volume_db = -12.0
	p.play()

func _load_settings() -> void:
	var cf: ConfigFile = ConfigFile.new()
	if cf.load("user://settings.cfg") == OK:
		muted = bool(cf.get_value("settings", "muted", false))
		reduce_flashing = bool(cf.get_value("settings", "reduce_flashing", false))

func _save_settings() -> void:
	var cf: ConfigFile = ConfigFile.new()
	cf.set_value("settings", "muted", muted)
	cf.set_value("settings", "reduce_flashing", reduce_flashing)
	cf.save("user://settings.cfg")

# ---------------------------------------------------------------- game flow
func _parse_seed(text: String) -> int:
	var t: String = text.strip_edges()
	if t.is_valid_int():
		return int(t)
	return int(t.hash())

func _on_play_seed(seed_text: String) -> void:
	_start_loops()
	start_game(seed_text)

func start_game(seed_text: String) -> void:
	current_seed_text = seed_text.strip_edges() if seed_text.strip_edges().length() > 0 else "12345"
	sim = Sim.new(_parse_seed(current_seed_text), cfg)
	world3d.set_sim(sim)
	world3d.selected_id = 0
	selected_villager = 0
	targeting_act = -1
	pending_tile = Vector2i(-99, -99)
	paused_flag = false
	end_shown = false
	started = true
	_ev_seen = sim.ev_head
	_ev_synced = true
	menus.hide_all()
	hud.visible = true
	hud.set_message("Day 1 — keep them alive. 1-6 for god acts.")
	_play_sfx("bell")

func _to_title() -> void:
	started = false
	paused_flag = false
	targeting_act = -1
	menus.show_title()
	hud.visible = false

func _set_paused(on: bool) -> void:
	paused_flag = on
	menus.show_pause(on)

func _toggle_pause() -> void:
	if started and sim != null and sim.state == Sim.STATE_RUNNING:
		_set_paused(not paused_flag)

func _on_mute_toggled(on: bool) -> void:
	muted = on
	_save_settings()

func _on_flashing_toggled(on: bool) -> void:
	reduce_flashing = on
	if hud != null and hud.panel != null:
		hud.panel.reduce_flashing = on
	_save_settings()

func _costs() -> Array:
	return [cfg.cost_omen, cfg.cost_dream, cfg.cost_small_miracle, cfg.cost_great_miracle, cfg.cost_punish, 0.0]

# ---------------------------------------------------------------- loop
func _physics_process(_delta: float) -> void:
	if not started or paused_flag or sim == null:
		return
	var t0: int = Time.get_ticks_usec()
	sim.step()
	var us: float = float(Time.get_ticks_usec() - t0)
	_sim_us_ema = _sim_us_ema * 0.9 + us * 0.1
	_poll_events()
	if sim.state != Sim.STATE_RUNNING and not end_shown:
		end_shown = true
		var lines: Array[String] = sim.recent_log_lines(3)
		var epitaph: String = "The valley remembers:\n" + "\n".join(lines)
		menus.show_end(sim.state == Sim.STATE_WON, sim.end_reason, epitaph, current_seed_text)

func _poll_events() -> void:
	if sim == null or not _ev_synced:
		return
	while _ev_seen != sim.ev_head:
		var i: int = _ev_seen
		_handle_event(sim.ev_kind[i], sim.ev_a[i], float(sim.ev_x[i]), float(sim.ev_y[i]))
		_ev_seen = (_ev_seen + 1) % Sim.EV_CAP

func _handle_event(kind: int, a: int, x: float, y: float) -> void:
	var pos: Vector2 = Vector2(x, y)
	match kind:
		Sim.EV_MIRACLE:
			world3d.spawn_burst(0, pos)
			_play_sfx("bell")
		Sim.EV_PUNISH:
			world3d.spawn_burst(1, pos)
			_play_sfx("death")
		Sim.EV_OMEN:
			_play_sfx("bell")
		Sim.EV_DEATH:
			_play_sfx("death")
			world3d.spawn_floating("V%d died" % a, pos)
		Sim.EV_LEARN:
			if a >= 0 and a < sim.villagers.size():
				var d: float = sim.villagers[a].neuron.last_delta
				if absf(d) >= 0.04:
					world3d.spawn_floating("%+.2f" % d, pos + Vector2(0.5, 0))
		Sim.EV_BITE:
			world3d.spawn_floating("-%d" % int(sim.cfg.wolf_damage), pos)
			_play_sfx("howl")

func _process(delta: float) -> void:
	if sim != null and started:
		_hud_accum += delta
		if _hud_accum >= 0.1:
			_hud_accum = 0.0
			hud.refresh(sim, selected_villager, sim.god.presence, _costs())
			hud.action_bar.set_selected_act(targeting_act)
			if hud.perf_label.visible:
				var msg: String = "sim %.2f ms  fps %d\ncalls %d nodes %d" % [
					_sim_us_ema / 1000.0, Engine.get_frames_per_second(),
					int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)),
					int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))]
				hud.set_perf_text(msg)
	_size_accum += delta
	if _size_accum >= 0.5:
		_size_accum = 0.0
		var ws: Vector2i = DisplayServer.window_get_size()
		var small: bool = ws.x < 700 or ws.y < 420
		if hud != null:
			hud.apply_small_screen(small)
		if menus != null:
			menus.set_rotate_visible(started and ws.y > ws.x)

# ---------------------------------------------------------------- input
func _input(event: InputEvent) -> void:
	if not started or sim == null:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var k: InputEventKey = event as InputEventKey
		match k.keycode:
			KEY_ESCAPE:
				if targeting_act >= 0:
					_cancel_targeting()
				else:
					_toggle_pause()
				get_viewport().set_input_as_handled()
			KEY_SPACE:
				_toggle_pause()
				get_viewport().set_input_as_handled()
			KEY_TAB:
				selected_villager = (selected_villager + 1) % 6
				world3d.selected_id = selected_villager
				get_viewport().set_input_as_handled()
			KEY_P:
				hud.set_perf_visible(not hud.perf_label.visible)
				get_viewport().set_input_as_handled()
			KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6:
				_on_act_selected(k.keycode - KEY_1)
				get_viewport().set_input_as_handled()
	if event is InputEventMouseButton and event.pressed:
		var mb: InputEventMouseButton = event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_RIGHT:
			_cancel_targeting()

func _cancel_targeting() -> void:
	targeting_act = -1
	pending_tile = Vector2i(-99, -99)
	world3d.targeting_act = -1
	world3d.pending_tile = pending_tile
	if hud != null:
		hud.set_message("")

func _unhandled_input(event: InputEvent) -> void:
	if not started or paused_flag or sim == null or sim.state != Sim.STATE_RUNNING:
		return
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		_handle_map_press(event.position, false)
	elif event is InputEventScreenTouch and event.pressed:
		_handle_map_press(event.position, true)

func _villager_at(world_pos: Vector2) -> int:
	var best: int = -1
	var best_d: float = 1.6
	for v in sim.villagers:
		var d: float = v.pos.distance_to(world_pos)
		if d < best_d:
			best_d = d
			best = v.id
	return best

func _handle_map_press(screen_pos: Vector2, is_touch: bool) -> void:
	if screen_pos.x >= 320.0 or screen_pos.y >= 240.0:
		return  # side panel / action bar handled by GUI
	_start_loops()
	var world_pos: Vector2 = world3d.screen_to_world(screen_pos)
	var tile: Vector2i = Vector2i(int(floor(world_pos.x)), int(floor(world_pos.y)))
	var vid: int = _villager_at(world_pos)
	if targeting_act < 0:
		if vid >= 0:
			selected_villager = vid
			world3d.selected_id = vid
			hud.set_message("V%d selected — faith %.2f" % [vid, sim.villagers[vid].faith])
		return
	# Targeting a god act.
	if targeting_act in [Sim.GOD_OMEN, Sim.GOD_DREAM, Sim.GOD_PUNISH] and vid < 0:
		hud.set_message("pick a villager (Esc cancels)")
		return
	if is_touch and pending_tile != tile:
		pending_tile = tile
		world3d.pending_tile = tile
		hud.set_message("tap again to confirm")
		return
	pending_tile = Vector2i(-99, -99)
	world3d.pending_tile = pending_tile
	var act: int = targeting_act
	targeting_act = -1
	world3d.targeting_act = -1
	var ok: bool = sim.cast_act(act, vid, tile)
	if ok:
		hud.set_message("")
		_play_sfx("ui_click")
	else:
		hud.set_message(sim.last_cast_error if sim.last_cast_error.length() > 0 else "cannot do that")

func _on_act_selected(act: int) -> void:
	if not started or sim == null or sim.state != Sim.STATE_RUNNING:
		return
	_start_loops()
	if act == Sim.GOD_SILENCE:
		sim.cast_act(Sim.GOD_SILENCE)
		hud.set_message("You said nothing.")
		_play_sfx("ui_click")
		return
	var cost: float = _costs()[act]
	if sim.god.presence < cost:
		hud.set_message(sim.last_cast_error if sim.last_cast_error.length() > 0 else "need %d more Presence" % int(ceil(cost - sim.god.presence)))
		return
	targeting_act = act
	world3d.targeting_act = act
	pending_tile = Vector2i(-99, -99)
	world3d.pending_tile = pending_tile
	hud.set_message("aim %s — click a target (Esc cancels)" % ["omen", "dream", "small miracle", "great miracle", "punish", "silence"][act])
	_play_sfx("ui_click")

# ---------------------------------------------------------------- screenshots
func _run_screenshot(path: String) -> void:
	if OS.get_cmdline_user_args().has("--title-shot"):
		await get_tree().process_frame
		await get_tree().process_frame
		var timg: Image = get_viewport().get_texture().get_image()
		var terr: Error = timg.save_png(path)
		print("SCREENSHOT ", path, " err=", terr, " size=", timg.get_size())
		get_tree().quit(0 if terr == OK else 1)
		return
	_start_loops()
	var shot_seed: String = _arg_value("--shotseed=")
	start_game(shot_seed if shot_seed.length() > 0 else "2026")
	var ff: int = int(_arg_value("--fastforward=")) if _arg_value("--fastforward=").length() > 0 else 3600
	var use_bot: bool = OS.get_cmdline_user_args().has("--bot")
	for i in range(ff):
		if use_bot and sim.tick > 0 and sim.tick % 120 == 0:
			_bot_act()
		elif not use_bot:
			if sim.tick == 300:
				sim.cast_act(Sim.GOD_SMALL, 0)
			elif sim.tick == 900:
				sim.cast_act(Sim.GOD_OMEN, 1)
		sim.step()
		if sim.state != Sim.STATE_RUNNING:
			break
	selected_villager = 2
	world3d.selected_id = 2
	hud.set_perf_visible(true)
	for i in range(40):
		await get_tree().process_frame
	print("PERF triangles=", int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)),
		" draw_calls=", int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)),
		" nodes=", int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)))
	print("PERFMON draw_calls=", int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)),
		" nodes=", int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)),
		" objects=", int(Performance.get_monitor(Performance.RENDER_TOTAL_OBJECTS_IN_FRAME)))
	var img: Image = get_viewport().get_texture().get_image()
	var err: Error = img.save_png(path)
	print("SCREENSHOT ", path, " err=", err, " size=", img.get_size())
	get_tree().quit(0 if err == OK else 1)

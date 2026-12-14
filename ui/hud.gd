class_name HUD
extends Control
## Everything on screen after Play: the valley, the act bar, the villager
## panel, the log, pause and the end of the run.

signal run_finished(won: bool, epitaph: String)
signal restart_requested
signal quit_requested

const MAP_W := 320.0
const MAP_H := 240.0

var sim: Sim
var world_view: WorldView
var panel: SidePanel
var bar: ActionBar
var loading_layer: Control
var loading_fill: ColorRect
var loading_title: Label
var suppress_autosave: bool = false
var pause_layer: Control
var pause_btn: Button
var mute_btn: Button
var flash_btn: Button
var speed_btn: Button
var observer_btn: Button
var volume_slider: HSlider
var seed_label: Label
var rename_layer: Control
var name_edits: Array[LineEdit] = []
var name_rows: Array[HBoxContainer] = []

var selected: int = 0
var targeting: int = 0
var paused: bool = false
var log_lines: Array[String] = []
var last_seq: int = 0
var seed_text: String = ""

var mute: bool = false
var reduce_flashing: bool = false
var show_perf: bool = false
var sim_ms: float = 0.0
var sim_speed: int = 1
var observer: bool = false
var tutorial_step: int = 0
var tutorial_done: bool = false
var volume: float = 1.0
var _focus_id: int = -2
var _tutorial_t: float = 0.0
var _tutorial_msg: String = ""

var _ui_acc: float = 0.0
var _perf_t: float = 0.0
var _perf: String = ""
var _settings := ConfigFile.new()
var _wind: AudioStreamPlayer
var _fire: AudioStreamPlayer
var _sfx: AudioStreamPlayer
var _audio_started: bool = false
var _finished: bool = false
var _touch_target: int = -1
var _touch_time: float = -1.0


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	panel = preload("res://ui/panel.tscn").instantiate() as SidePanel
	panel.position = Vector2(320, 0)
	add_child(panel)
	panel.villager_picked.connect(_on_villager_picked)
	panel.log_toggled.connect(_on_log_toggled)

	bar = preload("res://ui/action_bar.tscn").instantiate() as ActionBar
	bar.position = Vector2(0, 240)
	add_child(bar)
	bar.act_clicked.connect(_on_act_clicked)

	_build_pause()
	_build_rename()
	_build_loading()
	_setup_audio()
	_load_settings()


func start(sim_ref: Sim, seed_value: String, world_ref: WorldView) -> void:
	sim = sim_ref
	seed_text = seed_value
	world_view = world_ref
	panel.bind(sim)
	bar.bind(sim)
	last_seq = sim.events.total
	panel.selected = selected
	if seed_label != null:
		seed_label.text = "SEED " + seed_text
	# the valley itself is left clean: tutorial/help lives in the side panel
	if sim.day == 1 and not tutorial_done:
		_tutorial_begin(1, "PRESS 1, THEN TAP A VILLAGER", 9999.0)


# ------------------------------------------------------------------- audio ---
func _setup_audio() -> void:
	_wind = AudioStreamPlayer.new()
	_fire = AudioStreamPlayer.new()
	_sfx = AudioStreamPlayer.new()
	add_child(_wind)
	add_child(_fire)
	add_child(_sfx)
	var wind: AudioStreamWAV = load("res://assets/audio/wind_loop.wav")
	if wind != null:
		wind.loop_mode = AudioStreamWAV.LOOP_FORWARD
		wind.loop_end = int(wind.data.size() / 2)
		_wind.stream = wind
		_wind.volume_db = -22.0
	var fire: AudioStreamWAV = load("res://assets/audio/fire_loop.wav")
	if fire != null:
		fire.loop_mode = AudioStreamWAV.LOOP_FORWARD
		fire.loop_end = int(fire.data.size() / 2)
		_fire.stream = fire
		_fire.volume_db = -20.0
	_sfx.stream = load("res://assets/audio/ui_click.wav")
	_sfx.volume_db = -10.0


func _ensure_audio() -> void:
	if _audio_started:
		return
	_audio_started = true
	if _wind.stream != null:
		_wind.play()
	if _fire.stream != null:
		_fire.play()


func _sfx_play(path: String) -> void:
	if not _audio_started or _sfx == null:
		return
	var s: AudioStream = load(path)
	if s != null:
		_sfx.stream = s
		_sfx.play()


# ---------------------------------------------------------------- lifecycle ---
func _process(delta: float) -> void:
	if sim == null:
		return
	if not paused:
		_consume_events()
		_tutorial_tick(delta)
		world_view.refresh(delta)
		_fire_audio()
		_ui_acc += delta
		if _ui_acc >= 1.0 / sim.cfg.ui_hz:
			_ui_acc = 0.0
			panel.refresh(delta)
			bar.promise_act = sim.god.promise_act if sim.god.promise_pending else 0
			bar.queue_redraw()
			_villager_targets()
		_perf_t += delta
		if _perf_t >= 0.5:
			_perf_t = 0.0
			_update_perf()
		if sim.over and not _finished:
			_finished = true
			emit_signal("run_finished", sim.won, _epitaph())


func _villager_targets() -> void:
	if world_view != null:
		world_view.villager_view.targeting = targeting != 0
		world_view.villager_view.selected_id = selected if targeting == 0 else -1
		if selected >= 0 and selected < sim.villagers.size():
			if selected != _focus_id:
				_focus_id = selected
				world_view.focus_on_cell(sim.villagers[selected].cell)


func _fire_audio() -> void:
	if not _audio_started or _fire == null:
		return
	if sim.world.fire_lit and not world_view.night == null:
		_fire.volume_db = -20.0 if sim.is_night else -30.0
	else:
		_fire.volume_db = -80.0


# ------------------------------------------------------------------ events ---
func _consume_events() -> void:
	var total := sim.events.total
	if total <= last_seq:
		return
	var n := mini(total - last_seq, SimEvents.CAP)
	var start := total - n
	for seq in range(start, total):
		var i := sim.events.slot(seq)
		_handle_event(sim.events.type[i], sim.events.a[i], sim.events.b[i], sim.events.c[i], sim.events.d[i])
	last_seq = total


func _name(id: int) -> String:
	if id >= 0 and id < sim.villagers.size():
		return sim.villagers[id].vname
	return "V%d" % id


func _handle_event(t: int, a: int, b: int, c: float, d: float) -> void:
	var day := sim.day
	var line := ""
	match t:
		Defs.Ev.DAY:
			line = "Day %d. The valley wakes." % a
			if not suppress_autosave and sim.day > 1:
				_save_run(true)
		Defs.Ev.NIGHT:
			line = "Night falls."
			_sfx_play("res://assets/audio/howl.wav")
		Defs.Ev.OMEN:
			line = "%s hears: %s" % [_name(a), Defs.phrase(b)]
			if world_view != null:
				world_view.villager_view.show_bubble(a, Defs.phrase(b), 3.0)
			if tutorial_step == 1:
				_tutorial_begin(2, "WAIT FOR THE OMEN TO RESOLVE", 9999.0)
			if world_view != null and a >= 0 and a < sim.villagers.size():
				world_view.fx.play_omen(sim.villagers[a].pos * 8.0, sim.cfg.omen_duration)
		Defs.Ev.OMEN_TRUE:
			line = "%s. It comes true." % Defs.phrase(b).capitalize()
			if tutorial_step == 2:
				_tutorial_begin(3, "PRESS W TO SEE WHY", 9999.0)
		Defs.Ev.OMEN_FALSE:
			line = "%s. Nothing happens." % Defs.phrase(b).capitalize()
			if tutorial_step == 2:
				_tutorial_begin(3, "PRESS W TO SEE WHY", 9999.0)
		Defs.Ev.DREAM:
			line = "%s is sent a dream." % _name(a)
		Defs.Ev.MIRACLE_SMALL:
			line = "Small miracle: %s." % Defs.SMALL_TEXT[clampi(b, 0, 2)]
			_sfx_play("res://assets/audio/bell.wav")
			_burst(b, false)
		Defs.Ev.MIRACLE_GREAT:
			line = "Great miracle: %s." % Defs.GREAT_TEXT[clampi(b, 0, 2)]
			_sfx_play("res://assets/audio/bell.wav")
			_burst(b, true)
		Defs.Ev.PUNISH:
			line = "Punishment: %s." % Defs.PUNISH_TEXT[clampi(a, 0, 2)]
			_sfx_play("res://assets/audio/death.wav")
			if world_view != null:
				world_view.fx.play_burst(sim.world.centre(sim.world.altar_cell) * 8.0, 2)
		Defs.Ev.SILENCE:
			line = "You said nothing."
		Defs.Ev.ACT_FAIL:
			line = "Not enough presence (%d short)." % a
		Defs.Ev.OMEN_BUSY:
			line = "An omen is already pending."
		Defs.Ev.DEATH:
			var cause: String = ["", "a wolf", "a wolf", "hunger and cold"][clampi(b, 0, 3)]
			line = "%s died to %s." % [_name(a), cause]
			_sfx_play("res://assets/audio/death.wav")
		Defs.Ev.WOLF_BITE:
			line = "A wolf bites %s." % _name(a)
		Defs.Ev.WOLF_DIED:
			line = "The wolf dies."
		Defs.Ev.LEARN:
			if absf(c) < 0.004:
				return
			line = "%s %s" % [_learn_text(a, b), "Faith %+.2f" % c]
			panel.push_villager_event(a, day, b, c)
			panel.show_learning(d - c, d)
			if world_view != null and a >= 0 and a < sim.villagers.size():
				world_view.fx.float_text(sim.villagers[a].pos * 8.0, "%+.2f" % c, c > 0.0)
				world_view.fx.play_spark(sim.villagers[a].pos * 8.0, c > 0.0)
		Defs.Ev.GATHER:
			return
		Defs.Ev.EAT:
			return
		Defs.Ev.DRINK:
			return
		Defs.Ev.BUILD:
			line = "The shelter reaches stage %d." % b
		Defs.Ev.MINE:
			line = "%s mines stone." % _name(a)
		Defs.Ev.BIRTH:
			line = "%s and %s have a child, %s." % [_name(b), _name(c), _name(a)]
		Defs.Ev.HOME:
			if b >= 3:
				line = "%s finishes a home." % _name(a)
			else:
				line = "%s raises a home (%d/3)." % [_name(a), b]
		Defs.Ev.OFFER:
			line = "%s leaves an offering." % _name(a)
		Defs.Ev.RAIN:
			line = "Rain." if a == 1 else "The rain passes."
		Defs.Ev.DOUBT:
			if a < 0:
				line = "The valley doubts an absent god (%d days unheard)." % b
			else:
				line = "%s begins to doubt (%d days unheard)." % [_name(a), b]
		Defs.Ev.SEASON:
			line = "The valley turns to %s." % Defs.SEASON_NAMES[clampi(a, 0, 3)].to_lower()
		Defs.Ev.RUMOUR:
			line = "%s spreads doubt to %s." % [_name(a), _name(b)]
			if world_view != null:
				world_view.villager_view.show_bubble(a, "no god.", 2.2)
		Defs.Ev.DOUBTER:
			line = "%s, a traveller, arrives and doubts everything." % _name(a)
			if world_view != null:
				world_view.villager_view.show_bubble(a, "I saw no god.", 3.0)
			_sfx_play("res://assets/audio/howl.wav")
		Defs.Ev.PROMISE:
			line = "A promise: a %s before it fades." % ("small miracle" if a == Defs.Act.SMALL else "great miracle")
			if world_view != null and b >= 0:
				world_view.villager_view.show_bubble(b, "promise me.", 2.6)
		Defs.Ev.PROMISE_KEPT:
			line = "The promise is kept. The valley remembers."
		Defs.Ev.PROMISE_BROKEN:
			line = "The promise is broken. The valley remembers that too."
		Defs.Ev.OBELISK:
			line = "The obelisk hums. %d bushes swell." % a if a > 0 else "The obelisk hums. The nets fill."
			_sfx_play("res://assets/audio/bell.wav")
			if world_view != null:
				world_view.fx.play_burst(sim.world.centre(sim.world.obelisk_cell) * 8.0, 0)
		Defs.Ev.FEVER:
			line = "%s has a fever." % _name(a)
		Defs.Ev.CURE:
			line = "%s's fever breaks." % _name(a)
		Defs.Ev.END:
			return
	if line.is_empty():
		return
	_push_log("Day %d - %s" % [day, line])


func _burst(kind: int, great: bool) -> void:
	if world_view == null:
		return
	var at := sim.world.centre(sim.world.altar_cell) * 8.0
	if kind == Defs.SmallKind.RELIGHT:
		at = sim.world.centre(sim.world.fire_cell) * 8.0
	world_view.fx.play_burst(at, 1 if great else 0)
	if great and not reduce_flashing:
		world_view.shake(0.28, 2.0)


func _learn_text(id: int, source: int) -> String:
	var v := _name(id)
	match source:
		Defs.LearnSource.OMEN_TRUE: return v + " believed the omen."
		Defs.LearnSource.OMEN_FALSE: return v + " doubted the omen."
		Defs.LearnSource.DREAM: return v + " woke certain."
		Defs.LearnSource.SMALL: return v + " saw a small miracle."
		Defs.LearnSource.GREAT: return v + " saw a great miracle."
		Defs.LearnSource.PUNISH: return v + " saw the punishment."
		Defs.LearnSource.DEATH: return v + " lost faith at a death."
		Defs.LearnSource.WOLF: return v + " survived a wolf."
		Defs.LearnSource.MOURN: return v + " mourned with the others."
		Defs.LearnSource.RUMOUR: return v + " listened to a rumour."
		Defs.LearnSource.PROMISE: return v + " weighed a promise."
	return v + " changed."


func _push_log(line: String) -> void:
	log_lines.append(line)
	while log_lines.size() > 60:
		log_lines.pop_front()
	if panel != null:
		panel.log_lines = log_lines


# ------------------------------------------------------------------- input ---
func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		_ensure_audio()
		match event.keycode:
			KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6:
				if not paused:
					_select_act(int(event.keycode - KEY_0))
			KEY_TAB:
				if not paused:
					_cycle_villager(1)
			KEY_SPACE:
				_toggle_pause()
			KEY_ESCAPE:
				if rename_layer != null and rename_layer.visible:
					rename_layer.visible = false
					pause_layer.visible = true
					return
				if targeting != 0:
					_cancel_targeting()
				elif paused:
					_toggle_pause()
				else:
					_toggle_pause()
			KEY_P:
				show_perf = not show_perf
				panel.show_perf = show_perf
			KEY_W:
				if not paused:
					panel.toggle_why()
			KEY_C:
				if not paused:
					panel.toggle_compare()
			KEY_MINUS:
				_set_speed(maxi(1, int(sim_speed / 2)))
			KEY_EQUAL:
				_set_speed(mini(4, sim_speed * 2))
			KEY_O:
				_toggle_observer()
			KEY_M:
				_toggle_mute()
			KEY_F:
				_toggle_flashing()
	elif event is InputEventMouseButton and event.pressed:
		_ensure_audio()


func _gui_input(event: InputEvent) -> void:
	if sim == null or paused:
		return
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if event.position.y < MAP_H:
			_on_map_click(event.position, false)
	elif event is InputEventScreenTouch and event.pressed:
		if event.position.y < MAP_H:
			_on_map_click(event.position, true)


func _on_map_click(pos: Vector2, touch: bool) -> void:
	_ensure_audio()
	var vid: int = world_view.villager_at(pos)
	if targeting != 0:
		if vid < 0:
			_cancel_targeting()
			return
		if touch:
			if _touch_target == vid and (_touch_time < 0.0 or Time.get_ticks_msec() / 1000.0 - _touch_time < 2.5):
				_cast(targeting, vid)
				_touch_target = -1
			else:
				_touch_target = vid
				_touch_time = Time.get_ticks_msec() / 1000.0
				_set_status("TAP AGAIN TO CONFIRM", 2.0)
		else:
			_cast(targeting, vid)
		return
	if vid >= 0:
		selected = vid
		panel.selected = vid
		_touch_target = -1


func _on_act_clicked(act: int) -> void:
	_ensure_audio()
	_select_act(act)


func _select_act(act: int) -> void:
	if sim == null:
		return
	if observer:
		targeting = 0
		_villager_targets()
		_set_status("OBSERVER MODE - ACTIONS ARE OFF (O TO RESUME)", 2.5)
		return
	bar.set_selected(act)
	var cost := sim.god.cost_of(act, sim.cfg)
	if sim.god.presence < cost:
		targeting = 0
		_set_status("%s: NEED %d MORE PRESENCE" % [Defs.ACT_NAMES[act].to_upper(), int(cost - sim.god.presence)], 2.5)
		return
	match act:
		Defs.Act.SILENCE:
			_cast(act, -1)
		Defs.Act.SMALL, Defs.Act.GREAT:
			_cast(act, -1)
		_:
			targeting = act
			_set_status("%s - PICK A VILLAGER (ESC CANCELS)" % Defs.ACT_NAMES[act].to_upper(), 3.0)
	_villager_targets()


func _cast(act: int, target: int) -> void:
	targeting = 0
	_touch_target = -1
	_villager_targets()
	var cost := sim.god.cost_of(act, sim.cfg)
	if sim.god.presence < cost:
		_set_status("%s: NEED %d MORE PRESENCE" % [Defs.ACT_NAMES[act].to_upper(), int(cost - sim.god.presence)], 2.5)
		return
	sim.enqueue(act, target)
	_sfx_play("res://assets/audio/ui_click.wav")
	match act:
		Defs.Act.SILENCE:
			_set_status("SILENCE", 2.0)
		Defs.Act.OMEN:
			_set_status("OMEN GIVEN", 2.0)
		Defs.Act.DREAM:
			_set_status("DREAM SENT", 2.0)
		Defs.Act.SMALL:
			_set_status("SMALL MIRACLE", 2.0)
		Defs.Act.GREAT:
			_set_status("GREAT MIRACLE", 2.0)
		Defs.Act.PUNISH:
			_set_status("PUNISHMENT", 2.0)


func _cancel_targeting() -> void:
	targeting = 0
	bar.set_selected(0)
	_set_status("CANCELLED", 1.5)
	_villager_targets()


func _cycle_villager(dir: int) -> void:
	for k in 8:
		selected = (selected + dir + sim.villagers.size()) % sim.villagers.size()
		if not sim.villagers[selected].unborn:
			break
	panel.selected = selected
	_touch_target = -1


func _on_villager_picked(id: int) -> void:
	selected = id
	panel.selected = id
	_touch_target = -1


func _on_log_toggled() -> void:
	panel.expanded = not panel.expanded
	panel.queue_redraw()


func _set_status(text: String, seconds: float) -> void:
	if panel != null:
		panel.flash_status(text, seconds)


# ----------------------------------------------------------------- tutorial ---
func _tutorial_begin(step: int, text: String, seconds: float) -> void:
	tutorial_step = step
	_tutorial_msg = text
	_tutorial_t = seconds
	_set_status(text, seconds)


func _tutorial_tick(delta: float) -> void:
	if tutorial_step <= 0:
		return
	# step 3 waits for the player to open WHY, then teaches that omens lie
	if tutorial_step == 3 and panel.why_mode:
		_tutorial_begin(4, "OMENS LIE 1 IN 5", 8.0)
		return
	# a log or act message can cover the prompt; put it back while we wait
	if tutorial_step <= 3 and panel.status_t <= 0.0:
		_set_status(_tutorial_msg, 9999.0)
	if _tutorial_t <= 0.0:
		return
	_tutorial_t = maxf(0.0, _tutorial_t - delta)
	if _tutorial_t > 0.0:
		return
	match tutorial_step:
		4:
			_tutorial_begin(5, "SILENCE COSTS FAITH", 8.0)
		5:
			_tutorial_finish()


func _tutorial_finish() -> void:
	tutorial_step = 0
	_tutorial_t = 0.0
	tutorial_done = true
	_save_settings()
	_set_status("TUTORIAL COMPLETE", 2.0)


func _skip_tutorial() -> void:
	if tutorial_step <= 0:
		_set_status("TUTORIAL OFF", 1.5)
		return
	tutorial_step = 0
	_tutorial_t = 0.0
	tutorial_done = true
	_save_settings()
	_set_status("TUTORIAL OFF", 2.0)


# ------------------------------------------------------------------- pause ---
func _build_pause() -> void:
	pause_layer = Control.new()
	pause_layer.size = Vector2(480, 270)
	pause_layer.visible = false
	pause_layer.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(pause_layer)

	var dim := ColorRect.new()
	dim.color = Color(0.051, 0.043, 0.078, 0.86)
	dim.size = Vector2(480, 270)
	pause_layer.add_child(dim)

	var box := VBoxContainer.new()
	box.position = Vector2(80, 48)
	box.size = Vector2(150, 160)
	box.add_theme_constant_override("separation", 3)
	pause_layer.add_child(box)

	var box2 := VBoxContainer.new()
	box2.position = Vector2(250, 48)
	box2.size = Vector2(150, 160)
	box2.add_theme_constant_override("separation", 3)
	pause_layer.add_child(box2)

	var title := Label.new()
	title.text = "PAUSED"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.position = Vector2(170, 28)
	title.size = Vector2(140, 12)
	pause_layer.add_child(title)

	var cfg: Config = load("res://data/config.tres")
	var rules := Label.new()
	rules.text = "WIN %d BELIEVERS BY DAY %d - LOSE UNDER %d ALIVE OR MEAN %.2f" % [
		cfg.win_count, cfg.days_to_survive, cfg.lose_alive, cfg.lose_mean_faith]
	rules.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	rules.position = Vector2(10, 203)
	rules.size = Vector2(460, 10)
	rules.modulate = Pal.STONE_L
	pause_layer.add_child(rules)

	pause_btn = _make_button("RESUME", _toggle_pause)
	box.add_child(pause_btn)
	speed_btn = _make_button("SPEED: 1x", _toggle_speed)
	box.add_child(speed_btn)
	observer_btn = _make_button("OBSERVER: OFF", _toggle_observer)
	box.add_child(observer_btn)
	box.add_child(_make_button("SAVE RUN", _save_run))
	box.add_child(_make_button("RENAME FOLK", _open_rename))
	box.add_child(_make_button("QUIT TO TITLE", func(): emit_signal("quit_requested")))

	mute_btn = _make_button("SOUND: ON", _toggle_mute)
	box2.add_child(mute_btn)
	flash_btn = _make_button("FLASHING: ON", _toggle_flashing)
	box2.add_child(flash_btn)
	box2.add_child(_make_button("RESTART RUN", func(): emit_signal("restart_requested")))
	box2.add_child(_make_button("SKIP TUTORIAL", _skip_tutorial))
	var vol_label := Label.new()
	vol_label.text = "VOLUME"
	vol_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box2.add_child(vol_label)
	volume_slider = HSlider.new()
	volume_slider.min_value = 0.0
	volume_slider.max_value = 1.0
	volume_slider.step = 0.05
	volume_slider.value = volume
	volume_slider.custom_minimum_size = Vector2(140, 14)
	volume_slider.value_changed.connect(_on_volume)
	box2.add_child(volume_slider)

	seed_label = Label.new()
	seed_label.text = "SEED " + seed_text
	seed_label.position = Vector2(170, 220)
	seed_label.size = Vector2(140, 12)
	seed_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	pause_layer.add_child(seed_label)


func _build_rename() -> void:
	rename_layer = Control.new()
	rename_layer.size = Vector2(480, 270)
	rename_layer.visible = false
	rename_layer.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(rename_layer)

	var dim := ColorRect.new()
	dim.color = Color(0.051, 0.043, 0.078, 0.94)
	dim.size = Vector2(480, 270)
	rename_layer.add_child(dim)

	var title := Label.new()
	title.text = "NAME YOUR FOLK"
	title.position = Vector2(170, 18)
	title.size = Vector2(140, 12)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	rename_layer.add_child(title)

	for i in 8:
		var row := HBoxContainer.new()
		row.position = Vector2(150, 38 + i * 22)
		row.size = Vector2(180, 18)
		row.add_theme_constant_override("separation", 6)
		rename_layer.add_child(row)
		var num := Label.new()
		num.text = str(i + 1)
		num.size = Vector2(10, 18)
		row.add_child(num)
		var edit := LineEdit.new()
		edit.max_length = 8
		edit.placeholder_text = "UNBORN"
		edit.size = Vector2(160, 18)
		edit.custom_minimum_size = Vector2(160, 18)
		row.add_child(edit)
		name_edits.append(edit)
		name_rows.append(row)

	var done := Button.new()
	done.text = "DONE"
	done.position = Vector2(190, 232)
	done.size = Vector2(100, 22)
	done.pressed.connect(_apply_names)
	rename_layer.add_child(done)


func _open_rename() -> void:
	if rename_layer == null:
		return
	var visible_ids: Array[int] = []
	for v in sim.villagers:
		if not v.unborn:
			visible_ids.append(v.id)
	for i in name_edits.size():
		var edit := name_edits[i]
		if i < visible_ids.size():
			var v: Villager = sim.villagers[visible_ids[i]]
			edit.text = v.vname
			edit.visible = true
			name_rows[i].visible = true
		else:
			edit.text = ""
			edit.visible = false
			name_rows[i].visible = false
	pause_layer.visible = false
	rename_layer.visible = true
	if name_edits.size() > 0:
		name_edits[0].grab_focus()


func _apply_names() -> void:
	var visible_ids: Array[int] = []
	for v in sim.villagers:
		if not v.unborn:
			visible_ids.append(v.id)
	for i in name_edits.size():
		if i >= visible_ids.size():
			continue
		var v: Villager = sim.villagers[visible_ids[i]]
		var typed := name_edits[i].text.strip_edges()
		if typed.length() > 0:
			v.vname = typed
	rename_layer.visible = false
	pause_layer.visible = true
	seed_label.text = "SEED " + seed_text


func _make_button(text: String, cb: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(140, 22)
	b.focus_mode = Control.FOCUS_ALL
	b.pressed.connect(cb)
	return b


func _build_loading() -> void:
	loading_layer = Control.new()
	loading_layer.size = Vector2(480, 270)
	loading_layer.visible = false
	loading_layer.mouse_filter = Control.MOUSE_FILTER_STOP
	loading_layer.z_index = 20
	add_child(loading_layer)
	var dim := ColorRect.new()
	dim.color = Color(0.051, 0.043, 0.078, 0.94)
	dim.size = Vector2(480, 270)
	loading_layer.add_child(dim)
	loading_title = Label.new()
	loading_title.position = Vector2(70, 110)
	loading_title.size = Vector2(340, 14)
	loading_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	loading_title.text = "REPLAYING SAVE"
	loading_layer.add_child(loading_title)
	var bar_bg := ColorRect.new()
	bar_bg.position = Vector2(90, 134)
	bar_bg.size = Vector2(300, 8)
	bar_bg.color = Pal.OUTLINE
	loading_layer.add_child(bar_bg)
	loading_fill = ColorRect.new()
	loading_fill.position = Vector2(92, 136)
	loading_fill.size = Vector2(2, 4)
	loading_fill.color = Pal.DIVINE
	loading_layer.add_child(loading_fill)


func show_loading(progress: float, text: String) -> void:
	if loading_layer == null:
		return
	loading_layer.visible = true
	loading_title.text = text
	loading_fill.size.x = maxf(2.0, 296.0 * clampf(progress, 0.0, 1.0))


func hide_loading() -> void:
	if loading_layer != null:
		loading_layer.visible = false


func _toggle_pause() -> void:
	if rename_layer != null and rename_layer.visible:
		rename_layer.visible = false
		pause_layer.visible = true
		return
	paused = not paused
	pause_layer.visible = paused
	pause_btn.text = "RESUME" if paused else "PAUSE"
	if paused:
		AudioServer.set_bus_mute(0, true)
	else:
		AudioServer.set_bus_mute(0, mute)


func _toggle_mute() -> void:
	mute = not mute
	AudioServer.set_bus_mute(0, mute)
	mute_btn.text = "SOUND: ON" if not mute else "SOUND: OFF"
	_save_settings()


func _on_volume(value: float) -> void:
	volume = clampf(value, 0.0, 1.0)
	AudioServer.set_bus_volume_db(0, linear_to_db(maxf(0.001, volume)))
	_save_settings()


func _toggle_flashing() -> void:
	reduce_flashing = not reduce_flashing
	panel.reduce_flashing = reduce_flashing
	flash_btn.text = "FLASHING: ON" if not reduce_flashing else "FLASHING: OFF"
	_save_settings()


func _toggle_speed() -> void:
	_set_speed(1 if sim_speed >= 4 else sim_speed * 2)


func _set_speed(value: int) -> void:
	sim_speed = clampi(value, 1, 4)
	if speed_btn != null:
		speed_btn.text = "SPEED: %dx" % sim_speed
	_set_status("SPEED %dx" % sim_speed, 1.5)


func _toggle_observer() -> void:
	observer = not observer
	if observer:
		targeting = 0
		bar.set_selected(0)
		_villager_targets()
	if observer_btn != null:
		observer_btn.text = "OBSERVER: ON" if observer else "OBSERVER: OFF"
	_set_status("OBSERVER MODE" if observer else "ACTIONS ON", 2.0)


func _save_run(silent: bool = false) -> void:
	if sim == null:
		return
	var data := sim.save_state()
	data["seed_text"] = seed_text
	var f := FileAccess.open("user://save.json", FileAccess.WRITE)
	if f == null:
		if not silent:
			_set_status("COULD NOT SAVE", 2.0)
		return
	f.store_string(JSON.stringify(data))
	f.close()
	if not silent:
		_set_status("RUN SAVED - CONTINUE FROM THE TITLE", 2.5)


# ------------------------------------------------------------------- perf ---
func _update_perf() -> void:
	var draw_calls := int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
	var nodes := int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var mem := int(Performance.get_monitor(Performance.MEMORY_STATIC)) / 1048576
	var fps := int(Performance.get_monitor(Performance.TIME_FPS))
	_perf = "FPS %d  SIM %.2fms  DRAW %d  NODES %d  MEM %dMB" % [fps, sim_ms, draw_calls, nodes, mem]
	panel.perf_text = _perf
	panel.queue_redraw()


# ---------------------------------------------------------------- epitaph ---
func _epitaph() -> String:
	var story := ""
	if sim.first_believer_day > 0:
		story += "First to believe: %s, day %d.\n" % [sim.first_believer_name, sim.first_believer_day]
	else:
		story += "No one ever believed.\n"
	if not sim.biggest_skeptic_name.is_empty():
		story += "Last skeptic: %s (%.2f).\n" % [sim.biggest_skeptic_name, sim.biggest_skeptic_faith]
	story += "%d miracles in %d days.  SEED %s" % [sim.miracle_days.size(), sim.day, seed_text]
	if sim.won:
		story += "\n%d STILL BELIEVE." % sim.faithful_count()
	elif sim.alive_count < sim.cfg.lose_alive:
		story += "\nTHE VALLEY RAN OUT OF PEOPLE."
	else:
		story += "\nFAITH COLLAPSED."
	return story


# ---------------------------------------------------------------- settings ---
func _load_settings() -> void:
	var err := _settings.load("user://settings.cfg")
	if err == OK:
		mute = bool(_settings.get_value("ui", "mute", false))
		reduce_flashing = bool(_settings.get_value("ui", "reduce_flashing", false))
		tutorial_done = bool(_settings.get_value("ui", "tutorial_done", false))
		volume = clampf(float(_settings.get_value("ui", "volume", 1.0)), 0.0, 1.0)
	AudioServer.set_bus_mute(0, mute)
	AudioServer.set_bus_volume_db(0, linear_to_db(maxf(0.001, volume)))
	panel.reduce_flashing = reduce_flashing
	if mute_btn != null:
		mute_btn.text = "SOUND: ON" if not mute else "SOUND: OFF"
	if flash_btn != null:
		flash_btn.text = "FLASHING: ON" if not reduce_flashing else "FLASHING: OFF"
	if volume_slider != null:
		volume_slider.value = volume


func _save_settings() -> void:
	_settings.set_value("ui", "mute", mute)
	_settings.set_value("ui", "reduce_flashing", reduce_flashing)
	_settings.set_value("ui", "tutorial_done", tutorial_done)
	_settings.set_value("ui", "volume", volume)
	_settings.save("user://settings.cfg")

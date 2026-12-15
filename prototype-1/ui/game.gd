extends Node
## Runs one valley: steps the sim at a fixed 60 Hz and lets the HUD draw it.

var cfg: Config
var sim: Sim
var hud: HUD
var _sim_time_us: int = 0
var _steps: int = 0
var _restoring: bool = false
var _restore_error: String = ""


func _ready() -> void:
	cfg = load("res://data/config.tres")
	ScreenFit.apply(get_window())
	var text := Menus.pending_seed
	var resumed := Menus.continue_save
	if resumed:
		Menus.continue_save = false
		text = _consume_save()
	if text.strip_edges().is_empty():
		text = str(randi() % 1000000)
		Menus.pending_seed = text
	var seed_value := _seed_from_text(text)
	if not (resumed and sim != null):
		sim = Sim.new(cfg, seed_value)
	var world := WorldView.new()
	add_child(world)
	world.build(sim)
	hud = preload("res://ui/hud.tscn").instantiate() as HUD
	var ui_layer := CanvasLayer.new()
	ui_layer.layer = 1
	add_child(ui_layer)
	ui_layer.add_child(hud)
	hud.start(sim, text, world)
	hud.suppress_autosave = _restoring
	if _restoring:
		hud.show_loading(0.0, "REPLAYING SAVE")
	elif not _restore_error.is_empty():
		hud._set_status(_restore_error, 4.0)
	hud.run_finished.connect(_on_run_finished)
	hud.restart_requested.connect(_on_restart)
	hud.quit_requested.connect(_on_quit)


func _consume_save() -> String:
	var f := FileAccess.open("user://save.json", FileAccess.READ)
	if f == null:
		return ""
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	f.close()
	if not (parsed is Dictionary):
		_restore_error = "SAVE IS UNREADABLE - NEW RUN"
		return ""
	sim = Sim.new(cfg, int(parsed.get("seed", 1)))
	if not sim.begin_restore(parsed):
		sim = null
		_restoring = false
		DirAccess.remove_absolute(ProjectSettings.globalize_path("user://save.json"))
		_restore_error = "SAVE IS FROM AN OLDER BUILD - NEW RUN"
		return ""
	_restoring = true
	return str(parsed.get("seed_text", parsed.get("seed", "")))


func _process(_delta: float) -> void:
	if not _restoring or sim == null or hud == null:
		return
	var done := sim.restore_tick(180)
	hud.show_loading(sim.restore_progress(), "REPLAYING SAVE  %d%%" % int(sim.restore_progress() * 100.0))
	if done:
		_restoring = false
		hud.suppress_autosave = false
		hud.hide_loading()
		hud.last_seq = sim.events.total


func _seed_from_text(text: String) -> int:
	var t := text.strip_edges()
	if t.is_valid_int():
		return absi(int(t)) & 0x7FFFFFFF
	return absi(t.hash()) & 0x7FFFFFFF


func _physics_process(_delta: float) -> void:
	if _restoring:
		return
	if sim == null or hud == null or hud.paused:
		return
	var t0 := Time.get_ticks_usec()
	var steps: int = maxi(1, hud.sim_speed)
	for i in steps:
		sim.step()
	_sim_time_us += Time.get_ticks_usec() - t0
	_steps += steps
	if _steps >= 30:
		hud.sim_ms = float(_sim_time_us) / 1000.0 / float(_steps)
		_sim_time_us = 0
		_steps = 0


func _on_run_finished(won: bool, epitaph: String) -> void:
	DirAccess.remove_absolute(ProjectSettings.globalize_path("user://save.json"))
	Menus.show_end = true
	Menus.end_won = won
	Menus.end_epitaph = epitaph
	Menus.end_seed = hud.seed_text
	Menus.end_faith = sim.faith_history.duplicate()
	Menus.end_miracles = sim.miracle_days.duplicate()
	Menus.end_days = sim.day
	get_tree().change_scene_to_file("res://ui/menus.tscn")


func _on_restart() -> void:
	Menus.pending_seed = hud.seed_text
	get_tree().reload_current_scene()


func _on_quit() -> void:
	Menus.show_end = false
	get_tree().change_scene_to_file("res://ui/menus.tscn")

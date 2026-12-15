extends SceneTree
## End-to-end UI flow check: act selection -> command queue -> sim state,
## villager picking, pause. Runs headless.

var failures := 0
var game: Node


func _initialize() -> void:
	var ps: PackedScene = load("res://ui/game.tscn")
	game = ps.instantiate()
	root.add_child(game)
	print("flow: game instantiated")


func _process(_delta: float) -> bool:
	if game == null:
		quit(1)
		return true
	var hud = game.get("hud")
	if hud == null:
		quit(1)
		return true
	if hud.sim == null:
		quit(1)
		return true
	# pick the omen act
	hud._on_act_clicked(Defs.Act.OMEN)
	_check(hud.targeting == Defs.Act.OMEN, "selecting omen enters targeting")
	# cast it on villager 0
	hud._cast(Defs.Act.OMEN, 0)
	_check(hud.sim.commands.size() > 0 or hud.sim.god.omen_active, "omen enters the command queue")
	# let it resolve into the sim
	for i in 4:
		hud.sim.step()
	_check(hud.sim.god.omen_active, "omen is active in the sim")
	# clicking a villager selects them
	var v: Villager = hud.sim.villagers[2]
	var pos: Vector2 = (v.pos * 8.0) + hud.world_view.position
	hud._on_map_click(pos, false)
	_check(hud.selected == 2, "clicking a villager selects it")
	# pause toggle
	hud._toggle_pause()
	_check(hud.paused, "pause toggles")
	hud._toggle_pause()
	_check(not hud.paused, "pause toggles back")
	# speed and observer
	hud._set_speed(4)
	_check(hud.sim_speed == 4, "speed reaches 4x")
	hud._toggle_observer()
	_check(hud.observer, "observer mode turns on")
	hud._set_status("", 0.1)
	hud._toggle_observer()
	_check(not hud.observer, "observer mode turns off")
	# save writes a replayable file
	hud._save_run()
	var save_path := ProjectSettings.globalize_path("user://save.json")
	_check(FileAccess.file_exists(save_path), "save writes user://save.json")
	if FileAccess.file_exists(save_path):
		DirAccess.remove_absolute(save_path)
	print("flow failures: ", failures)
	game.free()
	quit(0 if failures == 0 else 1)
	return true


func _check(cond: bool, label: String) -> void:
	print(("PASS " if cond else "FAIL ") + label)
	if not cond:
		failures += 1

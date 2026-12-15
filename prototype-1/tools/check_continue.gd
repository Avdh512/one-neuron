extends SceneTree
## Writes a real save, starts a real game with Continue, and checks that the
## replay is chunked behind the loading overlay instead of blocking one frame.
##   godot --headless --path . -s tools/check_continue.gd

var game: Node
var frames := 0
var saw_loading := false
var target := 3000
var failed := false


func _initialize() -> void:
	var cfg: Config = load("res://data/config.tres")
	var sim := Sim.new(cfg, 424242)
	for i in target:
		sim.step()
	var data := sim.save_state()
	data["seed_text"] = "424242"
	var f := FileAccess.open("user://save.json", FileAccess.WRITE)
	f.store_string(JSON.stringify(data))
	f.close()
	Menus.continue_save = true
	var ps: PackedScene = load("res://ui/game.tscn")
	game = ps.instantiate()
	root.add_child(game)


func _process(_delta: float) -> bool:
	frames += 1
	if game == null or game.get("hud") == null:
		return false
	if frames == 6:
		var layer = game.hud.get("loading_layer")
		saw_loading = layer != null and layer.visible
	if frames == 10:
		var restoring = bool(game.get("_restoring"))
		if not restoring and game.sim.tick < target:
			print("FAIL: restore did not start")
			failed = true
	if frames > 20:
		var restoring = bool(game.get("_restoring"))
		var layer = game.hud.get("loading_layer")
		if not restoring:
			var ok_tick: bool = int(game.sim.tick) >= target
			var ok_hidden: bool = layer == null or not layer.visible
			print("continue: loading=%s tick=%d target=%d hidden=%s" % [
				str(saw_loading), game.sim.tick, target, str(ok_hidden)])
			if not saw_loading or not ok_tick or not ok_hidden:
				failed = true
			DirAccess.remove_absolute(ProjectSettings.globalize_path("user://save.json"))
			quit(0 if not failed else 1)
			return true
	if frames > 600:
		print("FAIL: restore did not finish")
		quit(1)
		return true
	return false

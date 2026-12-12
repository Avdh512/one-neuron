extends SceneTree
## Captures a screenshot of a scene so the layout can be inspected.
##   SHOT_SCENE=res://ui/game.tscn SHOT_OUT=build/game.png godot --path . -s tools/shots.gd

var frames := 0
var scene_path := "res://ui/menus.tscn"
var out_path := "res://build/shot.png"
var wait_frames := 90
var _pause_mode := false
var _game_node: Node = null


func _initialize() -> void:
	var env_scene := OS.get_environment("SHOT_SCENE")
	if not env_scene.is_empty():
		scene_path = env_scene
	var env_out := OS.get_environment("SHOT_OUT")
	if not env_out.is_empty():
		out_path = env_out
	var env_wait := OS.get_environment("SHOT_WAIT")
	if env_wait.is_valid_int():
		wait_frames = int(env_wait)
	DirAccess.make_dir_recursive_absolute("res://build")
	var mode := OS.get_environment("SHOT_MODE")
	if mode == "end":
		Menus.show_end = true
		Menus.end_won = false
		Menus.end_epitaph = "Day 14 - V1 died to a wolf.\nDay 18 - V4 doubted the omen.\n\nTHE VALLEY FORGETS YOUR NAME.\nSEED 482913"
		Menus.end_seed = "482913"
	var ps: PackedScene = load(scene_path)
	if ps != null:
		var inst: Node = ps.instantiate()
		root.add_child(inst)
		_pause_mode = mode == "pause"
		_game_node = inst
	root.size = Vector2i(960, 540)
	print("scene ", scene_path, " -> ", out_path)


func _process(_delta: float) -> bool:
	frames += 1
	if frames == 20 and _game_node != null and OS.get_environment("SHOT_FAST").is_valid_int():
		var gs0 = _game_node.get("sim")
		if gs0 != null:
			for i in int(OS.get_environment("SHOT_FAST")):
				gs0.step()
	if frames == 20 and _game_node != null and OS.get_environment("SHOT_NIGHT") == "1":
		var gs = _game_node.get("sim")
		if gs != null:
			gs.day_tick = int(gs.ticks_per_day * 0.86)
	if frames == 20 and _game_node != null and OS.get_environment("SHOT_MODE") == "rename":
		var hr = _game_node.get("hud")
		if hr != null:
			hr.paused = true
			hr._open_rename()
	if frames == 20 and _pause_mode and _game_node != null:
		var h = _game_node.get("hud")
		if h != null:
			h.paused = true
			h.pause_layer.visible = true
	if frames >= wait_frames:
		var img := root.get_texture().get_image()
		img.save_png(out_path)
		var big := Image.new()
		big.copy_from(img)
		big.resize(img.get_width() * 2, img.get_height() * 2, Image.INTERPOLATE_NEAREST)
		big.save_png(out_path.replace(".png", "_2x.png"))
		print("saved ", out_path, " size ", img.get_size())
		quit(0)
	return false

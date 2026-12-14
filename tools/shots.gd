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
		Menus.end_epitaph = OS.get_environment("SHOT_EPITAPH") if not OS.get_environment("SHOT_EPITAPH").is_empty() else "First to believe: Mara, day 6.\nLast skeptic: Corin (0.18).\n4 miracles in 20 days.  SEED 482913"
		Menus.end_seed = OS.get_environment("SHOT_SEED") if not OS.get_environment("SHOT_SEED").is_empty() else "482913"
		if Menus.end_faith.is_empty():
			for i in 21:
				Menus.end_faith.append(0.28 + 0.02 * i + 0.04 * sin(i * 1.7))
			Menus.end_miracles = [3, 7, 12, 17]
			Menus.end_days = 20
	var seed_text := OS.get_environment("SHOT_SEED")
	if not seed_text.is_empty():
		Menus.pending_seed = seed_text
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
	if frames == 20 and _game_node != null:
		var panel_mode := OS.get_environment("SHOT_PANEL")
		if not panel_mode.is_empty():
			var hud2 = _game_node.get("hud")
			if hud2 != null:
				var p = hud2.get("panel")
				if panel_mode == "why":
					p.why_mode = true
				elif panel_mode == "cmp":
					p.toggle_compare()
				elif panel_mode == "story":
					p.expanded = true
	if frames == 20 and _game_node != null and OS.get_environment("SHOT_SELECT").is_valid_int():
		var hs = _game_node.get("hud")
		if hs != null:
			hs.selected = clampi(int(OS.get_environment("SHOT_SELECT")), 0, hs.sim.villagers.size() - 1)
			hs.panel.selected = hs.selected
	if frames == 20 and _game_node != null and OS.get_environment("SHOT_CLEAN") == "1":
		var hc = _game_node.get("hud")
		if hc != null:
			hc.tutorial_step = 0
			hc.tutorial_done = true
			hc.panel.status_t = 0.0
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

extends SceneTree
## Captures a short 30 fps gameplay clip for docs/demo.gif.
##   godot --path . -s tools/capture_demo.gd
## Writes build/demo_frames/*.png at the native 480x270 viewport.

const OUT_DIR := "res://build/demo_frames"
const FIRST := 10
const LAST := 190
const FPS := 30

var game: Node
var hud: HUD
var frame := 0


func _initialize() -> void:
	Engine.max_fps = FPS
	Menus.pending_seed = "482913"
	Menus.continue_save = false
	Menus.show_end = false
	DirAccess.make_dir_recursive_absolute(OUT_DIR)
	var dir := DirAccess.open(OUT_DIR)
	if dir != null:
		for f in dir.get_files():
			if f.ends_with(".png"):
				dir.remove(f)
	var ps: PackedScene = load("res://ui/game.tscn")
	game = ps.instantiate()
	root.add_child(game)
	root.size = Vector2i(960, 540)


func _process(_delta: float) -> bool:
	if hud == null:
		hud = game.get("hud") as HUD
		if hud == null:
			return false
		return false
	if frame == 5:
		_setup()
	if frame == 30:
		hud.sim.enqueue(Defs.Act.SMALL)
	elif frame == 70:
		hud.sim.enqueue(Defs.Act.OMEN, 2)
	elif frame == 110:
		hud.sim.enqueue(Defs.Act.GREAT)
	if frame >= FIRST and frame < LAST:
		var img := root.get_texture().get_image()
		img.save_png("%s/%04d.png" % [OUT_DIR, frame - FIRST])
	frame += 1
	if frame >= LAST:
		print("captured %d frames at %d fps" % [LAST - FIRST, FPS])
		quit(0)
	return false


func _setup() -> void:
	hud.tutorial_done = true
	hud.tutorial_step = 0
	hud.suppress_autosave = true
	hud.panel.status_t = 0.0
	hud.selected = 2
	hud.panel.selected = 2
	hud.sim.god.presence = hud.sim.cfg.presence_max
	hud.sim.day_tick = int(hud.sim.ticks_per_day * 0.60)
	hud.world_view.focus_on_cell(hud.sim.world.altar_cell)
	hud._focus_id = 2
	hud._villager_targets()

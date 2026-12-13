extends SceneTree
## Run against the exported package, not the source tree:
##   godot --headless --main-pack build/web/index.pck -s "$PWD/tools/check_export.gd"
## Fails if the map did not make it into the pack or has no trees/bushes.

func _init() -> void:
	var cfg: Config = load("res://data/config.tres")
	if cfg == null:
		push_error("export check: config.tres missing from pack")
		quit(1)
		return
	var world := World.new(cfg)
	if not world.load_map("res://data/map.txt"):
		push_error("export check: data/map.txt missing from pack")
		quit(1)
		return
	print("export check: trees %d bushes %d" % [world.trees.size(), world.bushes.size()])
	if world.trees.is_empty() or world.bushes.is_empty():
		push_error("export check: map loaded but trees/bushes are empty")
		quit(1)
		return
	quit(0)

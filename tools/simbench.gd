extends SceneTree
## Pure sim timing, headless, no window: 20 000 ticks of a full valley.
##   godot --headless -s tools/simbench.gd

func _init() -> void:
	var cfg: Config = load("res://data/config.tres")
	var sim := Sim.new(cfg, 363064)
	# run four days first so homes exist and the valley is populated
	for i in 4 * 2700:
		sim.step()
	var t0 := Time.get_ticks_usec()
	var n := 20000
	for i in n:
		sim.step()
	var us := Time.get_ticks_usec() - t0
	print("sim: %d ticks, %.3f ms/tick, day %d, alive %d, homes %d" % [
		n, float(us) / 1000.0 / float(n), sim.day, sim.alive_count, sim.world.home_cells.size()])
	quit(0)

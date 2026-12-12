extends SceneTree
## Measures the shipped game: sim ms, frame time p95, draw calls, nodes, memory.
##   godot --path . -s tools/measure.gd

var frames := 0
var game: Node
var samples: Array[float] = []
var last_us := 0
var mem_start := 0
var ticks := 0


func _initialize() -> void:
	var ps: PackedScene = load("res://ui/game.tscn")
	game = ps.instantiate()
	root.add_child(game)
	root.size = Vector2i(960, 540)
	last_us = Time.get_ticks_usec()
	print("frame,budget_ms,sim_ms,draw_calls,nodes,mem_mb")


func _process(_delta: float) -> bool:
	frames += 1
	var now := Time.get_ticks_usec()
	var dt := float(now - last_us) / 1000.0
	last_us = now
	if frames > 120:
		samples.append(dt)
	if frames == 121:
		mem_start = int(Performance.get_monitor(Performance.MEMORY_STATIC))
	if frames == 120 or frames == 1500 or frames == 3000:
		var sim_ms := 0.0
		if game != null and game.get("hud") != null:
			sim_ms = game.hud.sim_ms
		var draws := int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
		var nodes := int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
		var mem := int(Performance.get_monitor(Performance.MEMORY_STATIC)) / 1048576
		print("%d,%.1f,%.2f,%d,%d,%d" % [frames, 16.7 if frames < 1000 else 33.0, sim_ms, draws, nodes, mem])
	if frames >= 3000:
		samples.sort()
		var n := samples.size()
		var avg := 0.0
		for s in samples:
			avg += s
		avg /= maxf(1.0, float(n))
		var p95 := samples[int(float(n) * 0.95)] if n > 0 else 0.0
		print("frames %d avg %.2f ms p95 %.2f ms" % [n, avg, p95])
		print("sim ticks %d" % game.sim.tick)
		var mem_end := int(Performance.get_monitor(Performance.MEMORY_STATIC)) / 1048576
		print("memory start %d MB end %d MB" % [mem_start / 1048576, mem_end])
		quit(0)
	return false

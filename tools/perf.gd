extends SceneTree
## Perf measurement: sim cost over a long run + scene stats at steady state.

func _init() -> void:
	var sim: Sim = Sim.new(12345)
	var times: Array[int] = []
	var guard: int = 0
	while sim.state == Sim.STATE_RUNNING and guard < 60000:
		guard += 1
		var t0: int = Time.get_ticks_usec()
		sim.step()
		times.append(Time.get_ticks_usec() - t0)
	times.sort()
	var sum: int = 0
	for t in times:
		sum += t
	var avg: float = float(sum) / float(maxi(times.size(), 1)) / 1000.0
	var p95: float = float(times[int(times.size() * 0.95)]) / 1000.0 if times.size() > 0 else 0.0
	print("SIM avg_ms=%.3f p95_ms=%.3f ticks=%d villagers_at_end=%d births=%d homes_roofed=%d" % [
		avg, p95, times.size(), sim.villagers.size(), sim.births_total, _roofed(sim)])
	quit(0)

func _roofed(sim: Sim) -> int:
	var n: int = 0
	for v in sim.villagers:
		if v.alive and v.home_stage >= 3:
			n += 1
	return n

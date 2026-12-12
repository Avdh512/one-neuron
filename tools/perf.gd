extends SceneTree
## Measure sim cost: average and p95 step time over a full 20-day silent run.

func _init() -> void:
	var sim: Sim = Sim.new(12345)
	var times: Array[int] = []
	var guard: int = 0
	var t0: int = Time.get_ticks_usec()
	while sim.state == Sim.STATE_RUNNING and guard < 60000:
		guard += 1
		var s: int = Time.get_ticks_usec()
		sim.step()
		times.append(Time.get_ticks_usec() - s)
	var total: int = Time.get_ticks_usec() - t0
	times.sort()
	var sum: int = 0
	for t in times:
		sum += t
	var avg_ms: float = float(sum) / float(maxi(times.size(), 1)) / 1000.0
	var p95_idx: int = mini(int(0.95 * float(times.size() - 1)), times.size() - 1) if times.size() > 0 else 0
	var p95_ms: float = float(times[p95_idx]) / 1000.0 if times.size() > 0 else 0.0
	print("PERF ticks=", times.size(), " days=", sim.day, " state=", sim.state)
	print("PERF sim_avg_ms=", "%.4f" % avg_ms, " sim_p95_ms=", "%.4f" % p95_ms,
		" total_ms=", total / 1000, " ticks_per_sec=", int(float(times.size()) / (float(total) / 1000000.0)))
	quit(0)

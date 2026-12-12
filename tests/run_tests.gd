extends SceneTree
## Headless tests: godot --headless -s tests/run_tests.gd [-- --battery]

var failures: int = 0

func check(name: String, ok: bool, detail: String = "") -> void:
	if ok:
		print("PASS ", name, " ", detail)
	else:
		failures += 1
		print("FAIL ", name, " ", detail)

func _init() -> void:
	var args: PackedStringArray = OS.get_cmdline_user_args()
	if args.has("--battery"):
		_run_battery()
		quit(0 if failures == 0 else 1)
		return
	_test_rng()
	_test_neuron_clamp()
	_test_omen_lowers_y()
	_test_miracle_raises_y()
	_test_same_seed_hash()
	_test_starving_believer_prays()
	print("TESTS DONE failures=", failures)
	quit(0 if failures == 0 else 1)

func _test_rng() -> void:
	var a: Rng = Rng.new(42)
	var b: Rng = Rng.new(42)
	var ok: bool = true
	for i in range(100):
		if a.next_u32() != b.next_u32():
			ok = false
	check("rng deterministic", ok)

func _test_neuron_clamp() -> void:
	var n: Neuron = Neuron.new()
	n.w = PackedFloat32Array([3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0])
	n.b = 0.0
	var x: PackedFloat32Array = PackedFloat32Array([1, 1, 1, 1, 1, 1, 1, 1])
	for i in range(300):
		n.learn(0.0, 0.06, x, 3.0)
	var ok: bool = true
	for i in range(8):
		ok = ok and n.w[i] >= -3.0 and n.w[i] <= 3.0
	check("weight clamp [-3,3]", ok, str(n.w))

func _test_omen_lowers_y() -> void:
	var n: Neuron = Neuron.new()
	n.w = PackedFloat32Array([1.0, 1.0, 0, 0, 0, 0, 0, 0])
	n.b = 1.0
	var x: PackedFloat32Array = PackedFloat32Array([1, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5])
	var y0: float = n.forward(x)
	for i in range(60):
		n.learn(0.0, 0.06, x, 3.0)
	check("failed omen lowers y (identical x)", n.forward(x) < y0, "%.3f -> %.3f" % [y0, n.forward(x)])

func _test_miracle_raises_y() -> void:
	var n: Neuron = Neuron.new()
	n.w = PackedFloat32Array([-1.0, -1.0, 0, 0, 0, 0, 0, 0])
	n.b = -1.0
	var x: PackedFloat32Array = PackedFloat32Array([1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.5])
	var y0: float = n.forward(x)
	for i in range(60):
		n.learn(1.0, 0.12, x, 3.0)
	check("miracle raises y", n.forward(x) > y0, "%.3f -> %.3f" % [y0, n.forward(x)])

func _scripted_run(seed_value: int, ticks: int) -> int:
	var sim: Sim = Sim.new(seed_value)
	for t in range(ticks):
		if sim.tick == 60:
			sim.cast_act(Sim.GOD_SMALL, 0)
		elif sim.tick == 300:
			sim.cast_act(Sim.GOD_OMEN, 1)
		elif sim.tick == 900:
			sim.cast_act(Sim.GOD_GREAT, 2)
		elif sim.tick == 1200:
			sim.cast_act(Sim.GOD_PUNISH, 3)
		sim.step()
	return sim.state_hash()

func _test_same_seed_hash() -> void:
	var h1: int = _scripted_run(42, 1800)
	var h2: int = _scripted_run(42, 1800)
	var h3: int = _scripted_run(43, 1800)
	check("same seed + commands = same hash", h1 == h2, "%d vs %d" % [h1, h2])
	check("different seed = different hash", h1 != h3, "%d vs %d" % [h1, h3])

func _test_starving_believer_prays() -> void:
	var sim: Sim = Sim.new(7)
	var v: Villager = sim.villagers[0]
	v.satiety = 5.0
	v.fear = 100.0
	v.energy = 80.0
	v.warmth = 90.0
	sim.food_store = 5
	sim.fire_lit = true
	for i in range(8):
		v.neuron.w[i] = 0.0
	v.neuron.b = 3.0
	Systems.compute_features(v, sim.villagers, sim.tick, sim.grid_head, sim.grid_next, 8)
	v.faith = v.neuron.forward(v.features)
	var act: int = sim.choose_action(v)
	check("starving believer chooses prayer over food", act == Villager.ACT_PRAY,
		"action=%s faith=%.2f" % [Villager.ACTION_NAMES[act], v.faith])

# ---------------------------------------------------------------- battery
func _run_battery() -> void:
	var strategies: Array[String] = ["silent", "spam", "mixed"]
	var seeds: int = 50
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--seeds="):
			seeds = int(a.substr(8))
	for strat in strategies:
		var wins: int = 0
		var losses: int = 0
		var reasons: Dictionary = {}
		var t0: int = Time.get_ticks_msec()
		for s in range(1, seeds + 1):
			var result: String = _bot_run(strat, s * 7919 + 13)
			if result == "win":
				wins += 1
			else:
				losses += 1
				reasons[result] = int(reasons.get(result, 0)) + 1
		var ms: int = Time.get_ticks_msec() - t0
		print("BATTERY ", strat, " wins=", wins, "/", seeds, " (", ms, " ms) reasons=", reasons)
		if strat == "mixed":
			check("mixed wins 40-60%", float(wins) >= 0.4 * float(seeds) and float(wins) <= 0.6 * float(seeds), "%d/%d" % [wins, seeds])

func _bot_run(strategy: String, seed_value: int) -> String:
	var sim: Sim = Sim.new(seed_value)
	var max_ticks: int = 20 * 45 * 60 + 120
	var guard: int = 0
	while sim.state == Sim.STATE_RUNNING and guard < max_ticks:
		guard += 1
		if strategy != "silent" and sim.tick % 120 == 0 and sim.tick > 0:
			_bot_act(sim, strategy)
		sim.step()
	return "win" if sim.state == Sim.STATE_WON else sim.end_reason

func _bot_act(sim: Sim, strategy: String) -> void:
	if strategy == "spam":
		if sim.god.presence >= sim.cfg.cost_great_miracle:
			sim.cast_act(Sim.GOD_GREAT, _best(sim, true))
		elif sim.god.presence >= sim.cfg.cost_small_miracle:
			sim.cast_act(Sim.GOD_SMALL, _best(sim, true))
		elif sim.god.presence >= sim.cfg.cost_omen:
			sim.cast_act(Sim.GOD_OMEN, _best(sim, true))
		elif sim.god.presence >= sim.cfg.cost_dream:
			sim.cast_act(Sim.GOD_DREAM, _best(sim, false))
		return
	# mixed heuristic: relight, kill the wolf, moderate faith, farm omens early.
	# After t=15 of each day it saves Presence for the nightly great miracle.
	if not sim.fire_lit and sim.god.presence >= sim.cfg.cost_small_miracle:
		sim.cast_act(Sim.GOD_SMALL, -1)
	elif sim.god.is_raining(sim.tick) and sim.god.presence >= sim.cfg.cost_small_miracle:
		sim.cast_act(Sim.GOD_SMALL, -1)
	elif sim.god.presence >= sim.cfg.cost_punish and _critical_starving(sim) >= 0:
		sim.cast_act(Sim.GOD_PUNISH, _critical_starving(sim))
	elif not sim.wolves.is_empty() and sim.god.presence >= sim.cfg.cost_great_miracle:
		sim.cast_act(Sim.GOD_GREAT, -1)
	elif sim.day >= 12 and _believers(sim) < 4 and sim.god.presence >= sim.cfg.cost_great_miracle:
		sim.cast_act(Sim.GOD_GREAT, _best(sim, false))
	elif sim.day >= 12 and _believers(sim) < 4 and sim.god.presence >= sim.cfg.cost_omen + 5.0 and sim.wolves.is_empty():
		sim.cast_act(Sim.GOD_OMEN, _best(sim, false))
	elif sim.day >= 12 and _believers(sim) < 4 and sim.god.presence >= sim.cfg.cost_small_miracle:
		sim.cast_act(Sim.GOD_SMALL, _best(sim, false))
	elif sim.god.presence >= sim.cfg.cost_punish and _starving_believer(sim) >= 0 and (sim.day_time < 15.0 or sim.god.presence >= sim.cfg.cost_great_miracle + 4.0):
		sim.cast_act(Sim.GOD_PUNISH, _starving_believer(sim))
	elif sim.day_time < 15.0 and sim.mean_faith > 0.62 and sim.god.presence >= sim.cfg.cost_punish + 4.0 and sim.fire_lit:
		sim.cast_act(Sim.GOD_PUNISH, _best(sim, true))
	elif sim.god.presence >= sim.cfg.cost_omen + 5.0 and sim.wolves.is_empty() and sim.day_time < 15.0 and sim.mean_faith < 0.62:
		sim.cast_act(Sim.GOD_OMEN, _best(sim, false))
	elif sim.mean_faith < 0.35 and sim.god.presence >= sim.cfg.cost_great_miracle + 5.0:
		sim.cast_act(Sim.GOD_GREAT, _best(sim, false))
	elif sim.mean_faith < 0.4 and sim.god.presence >= sim.cfg.cost_small_miracle + 5.0 and sim.day_time < 15.0:
		sim.cast_act(Sim.GOD_SMALL, _best(sim, false))

func _best(sim: Sim, highest: bool) -> int:
	var best: int = -1
	var best_val: float = -1e9 if highest else 1e9
	for v in sim.villagers:
		if v.alive:
			if highest and v.faith > best_val:
				best_val = v.faith; best = v.id
			elif not highest and v.faith < best_val:
				best_val = v.faith; best = v.id
	return best

func _most_afraid(sim: Sim) -> int:
	var best: int = -1
	var best_val: float = -1.0
	for v in sim.villagers:
		if v.alive and v.fear > best_val:
			best_val = v.fear; best = v.id
	return best

func _believers(sim: Sim) -> int:
	var n: int = 0
	for v in sim.villagers:
		if v.alive and v.faith > 0.5:
			n += 1
	return n

func _critical_starving(sim: Sim) -> int:
	for v in sim.villagers:
		if v.alive and v.faith > 0.65 and v.satiety < 8.0:
			return v.id
	return -1

func _starving_believer(sim: Sim) -> int:
	for v in sim.villagers:
		if v.alive and v.faith > 0.7 and v.satiety < 25.0:
			return v.id
	return -1

func _most_central(sim: Sim) -> int:
	var altar: Vector2 = Vector2(sim.world.altar_tile) + Vector2(0.5, 0.5)
	var best: int = -1
	var best_d: float = 1e9
	for v in sim.villagers:
		if v.alive:
			var d: float = v.pos.distance_to(altar)
			if d < best_d:
				best_d = d; best = v.id
	return best

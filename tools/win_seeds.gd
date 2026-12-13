extends SceneTree
## Print which seeds the mixed bot wins (for demo captures).

func _init() -> void:
	var wins: Array[int] = []
	for s in range(1, 26):
		var seed_value: int = s * 7919 + 13
		var sim: Sim = Sim.new(seed_value)
		var guard: int = 0
		while sim.state == Sim.STATE_RUNNING and guard < 60000:
			guard += 1
			if sim.tick % 120 == 0 and sim.tick > 0:
				_bot(sim)
			sim.step()
		if sim.state == Sim.STATE_WON:
			wins.append(seed_value)
		print("seed ", seed_value, " -> ", "WIN" if sim.state == Sim.STATE_WON else "loss",
			" day ", sim.day, " alive ", sim.villagers.size(),
			" homes ", _roofed(sim))
	quit(0)

func _roofed(sim: Sim) -> int:
	var n: int = 0
	for v in sim.villagers:
		if v.alive and v.home_stage >= 3:
			n += 1
	return n

func _bot(sim: Sim) -> void:
	if not sim.fire_lit and sim.god.presence >= sim.cfg.cost_small_miracle:
		sim.cast_act(Sim.GOD_SMALL, -1)
	elif sim.god.is_raining(sim.tick) and sim.god.presence >= sim.cfg.cost_small_miracle:
		sim.cast_act(Sim.GOD_SMALL, -1)
	elif not sim.wolves.is_empty() and sim.god.presence >= sim.cfg.cost_great_miracle:
		sim.cast_act(Sim.GOD_GREAT, -1)
	elif sim.god.presence >= sim.cfg.cost_punish and _starving(sim) >= 0:
		sim.cast_act(Sim.GOD_PUNISH, _starving(sim))
	elif sim.day_time < 15.0 and sim.mean_faith > 0.55 and sim.god.presence >= sim.cfg.cost_punish + 4.0 and sim.fire_lit:
		sim.cast_act(Sim.GOD_PUNISH, _best(sim))
	elif sim.god.presence >= sim.cfg.cost_omen + 5.0 and sim.wolves.is_empty() and sim.day_time < 15.0 and sim.mean_faith < 0.5:
		sim.cast_act(Sim.GOD_OMEN, _best(sim))
	elif sim.mean_faith < 0.35 and sim.god.presence >= sim.cfg.cost_great_miracle + 5.0:
		sim.cast_act(Sim.GOD_GREAT, _best(sim))
	elif sim.mean_faith < 0.4 and sim.god.presence >= sim.cfg.cost_small_miracle + 5.0 and sim.day_time < 15.0:
		sim.cast_act(Sim.GOD_SMALL, _best(sim))

func _starving(sim: Sim) -> int:
	for v in sim.villagers:
		if v.alive and v.faith > 0.7 and v.satiety < 25.0:
			return v.id
	return -1

func _best(sim: Sim) -> int:
	var best: int = -1
	var best_val: float = -1.0
	for v in sim.villagers:
		if v.alive and v.faith > best_val:
			best_val = v.faith
			best = v.id
	return best

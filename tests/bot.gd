extends SceneTree
## Balance bot. Plays 20 days on N seeds per strategy (default 50).
##   godot --headless -s tests/bot.gd
## Optional: set BOT_SEEDS=20 for a quicker pass.

var cfg: Config
var seeds := 50
var seed_start := 0
var only := ""


func _init() -> void:
	cfg = load("res://data/config.tres")
	var env := OS.get_environment("BOT_SEEDS")
	if env.is_valid_int():
		seeds = int(env)
	env = OS.get_environment("BOT_START")
	if env.is_valid_int():
		seed_start = int(env)
	only = OS.get_environment("BOT_ONLY")
	# optional balance levers, so variants can be measured without editing data
	var birth := OS.get_environment("BOT_BIRTH")
	if birth == "1":
		cfg.birth_believer_only = true
	elif birth == "0":
		cfg.birth_believer_only = false
	var doubt := OS.get_environment("BOT_DOUBT")
	if doubt == "1":
		cfg.doubt_enabled = true
	elif doubt == "0":
		cfg.doubt_enabled = false
	var rain := OS.get_environment("BOT_RAIN")
	if rain == "1":
		cfg.rain_wolf_extra = true
	elif rain == "0":
		cfg.rain_wolf_extra = false
	var rate := OS.get_environment("BOT_DOUBT_RATE")
	if rate.is_valid_float():
		cfg.doubt_rate = float(rate)
	var days_env := OS.get_environment("BOT_DOUBT_DAYS")
	if days_env.is_valid_int():
		cfg.doubt_days = int(days_env)
	var home := OS.get_environment("BOT_HOME_RADIUS")
	if home.is_valid_float():
		cfg.home_protect_radius = float(home)
	var omen_cost := OS.get_environment("BOT_OMEN_COST")
	if omen_cost.is_valid_float():
		cfg.omen_cost = float(omen_cost)
	var omen_fail := OS.get_environment("BOT_OMEN_FAIL")
	if omen_fail.is_valid_float():
		cfg.omen_fail_chance = float(omen_fail)
	print("one neuron bot: seeds %d..%d x strategies [%s]" % [seed_start, seed_start + seeds - 1, only if not only.is_empty() else "silent spam mixed"])
	var t0 := Time.get_ticks_msec()
	for strategy in ["silent", "spam", "mixed"]:
		if not only.is_empty() and strategy != only:
			continue
		_run(strategy)
	print("total %d ms" % (Time.get_ticks_msec() - t0))
	quit(0)


func _run(strategy: String) -> void:
	var wins := 0
	var faith_sum := 0.0
	var alive_sum := 0
	var day_sum := 0
	var deaths := 0
	for s in range(seed_start, seed_start + seeds):
		var sim := Sim.new(cfg, 2000 + s * 7)
		var guard := 0
		var limit := int(cfg.days_to_survive * cfg.day_seconds * 60.0) + 2000
		while not sim.over and guard < limit:
			guard += 1
			if sim.tick % 180 == 0:
				_act(sim, strategy)
			sim.step()
		if sim.won:
			wins += 1
		faith_sum += sim.mean_faith
		alive_sum += sim.alive_count
		day_sum += sim.day
		for v in sim.villagers:
			if not v.alive:
				deaths += 1
	print("%-7s wins %2d/%2d (%3.0f%%)  mean faith %.2f  alive %.1f  day %.1f  deaths %d" % [
		strategy, wins, seeds, 100.0 * float(wins) / float(seeds),
		faith_sum / float(seeds), float(alive_sum) / float(seeds),
		float(day_sum) / float(seeds), deaths])


func _act(sim: Sim, strategy: String) -> void:
	match strategy:
		"silent":
			pass
		"spam":
			_spam(sim)
		"mixed":
			_mixed(sim)


func _spam(sim: Sim) -> void:
	var order := [Defs.Act.GREAT, Defs.Act.SMALL, Defs.Act.PUNISH, Defs.Act.OMEN, Defs.Act.DREAM]
	for act in order:
		if sim.god.presence >= sim.god.cost_of(act, sim.cfg):
			var target := _random_alive(sim)
			sim.enqueue(act, target)
			return


func _mixed(sim: Sim) -> void:
	var lowest := _lowest_faith(sim)
	var scared := _most_afraid(sim)
	var wolves := 0
	for w in sim.wolves:
		if w.alive:
			wolves += 1
	# 0. a promise is a contract: keep it before anything else affordable
	if sim.god.promise_pending and sim.god.presence >= sim.god.cost_of(sim.god.promise_act, sim.cfg):
		sim.enqueue(sim.god.promise_act, -1)
		return
	# 1. clear a wolf before it costs a life when the village is small
	if wolves >= 1 and sim.alive_count <= 6 and sim.god.presence >= sim.cfg.great_cost:
		sim.enqueue(Defs.Act.GREAT, -1)
		return
	# 2. keep the store from emptying, but do not let food outrank belief
	if sim.world.store_berries < 6 and sim.god.presence >= sim.cfg.small_cost:
		sim.enqueue(Defs.Act.SMALL, -1)
		return
	# 3. lift the weakest mind while there is room under the win line
	if lowest >= 0 and sim.god.presence >= sim.cfg.omen_cost and sim.villagers[lowest].faith < 0.6:
		sim.enqueue(Defs.Act.OMEN, lowest)
		return
	# 4. a dream for a mind that is nearly gone
	if lowest >= 0 and sim.god.presence >= sim.cfg.dream_cost and sim.villagers[lowest].faith < 0.3:
		sim.enqueue(Defs.Act.DREAM, lowest)
		return
	# 5. top the store up only now
	if sim.world.store_berries < 10 and sim.god.presence >= sim.cfg.small_cost:
		sim.enqueue(Defs.Act.SMALL, -1)
		return
	if scared >= 0 and sim.god.presence >= sim.cfg.omen_cost and sim.mean_faith < 0.55:
		sim.enqueue(Defs.Act.OMEN, scared)


func _random_alive(sim: Sim) -> int:
	var ids: Array[int] = []
	for v in sim.villagers:
		if v.alive:
			ids.append(v.id)
	if ids.is_empty():
		return -1
	return ids[sim.rng.range_i(0, ids.size() - 1)]


func _lowest_faith(sim: Sim) -> int:
	var best := -1
	var best_y := 2.0
	for v in sim.villagers:
		if v.alive and v.faith < best_y:
			best_y = v.faith
			best = v.id
	return best


func _most_afraid(sim: Sim) -> int:
	var best := -1
	var best_fear := -1.0
	for v in sim.villagers:
		if v.alive and v.fear > best_fear:
			best_fear = v.fear
			best = v.id
	return best

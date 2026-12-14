extends SceneTree
## Headless checks. Run with:
##   godot --headless -s tests/run_tests.gd

var failures := 0
var checks := 0


func _init() -> void:
	var cfg: Config = load("res://data/config.tres")
	print("one neuron tests")
	_test_same_seed_hash(cfg)
	_test_same_seed_with_commands(cfg)
	_test_weight_clamp(cfg)
	_test_failed_omen_lowers_faith()
	_test_miracle_raises_faith()
	_test_starving_believer_prays()
	_test_world_invariants(cfg)
	_test_map(cfg)
	_test_obelisk(cfg)
	_test_stone(cfg)
	_test_day_rollover(cfg)
	_test_homes(cfg)
	_test_miracle_snapshot(cfg)
	_test_omen_snapshot(cfg)
	_test_inheritance(cfg)
	_test_hd_villagers()
	_test_long_run(cfg)
	_test_save_replay(cfg)
	_test_seasons(cfg)
	_test_rumour(cfg)
	_test_doubter(cfg)
	_test_promise(cfg)
	print("checks: %d, failures: %d" % [checks, failures])
	quit(0 if failures == 0 else 1)


func ok(cond: bool, label: String) -> void:
	checks += 1
	if cond:
		print("  PASS  ", label)
	else:
		failures += 1
		print("  FAIL  ", label)


func _test_same_seed_hash(cfg: Config) -> void:
	var a := Sim.new(cfg, 4242)
	var b := Sim.new(cfg, 4242)
	for i in 900:
		a.step()
		b.step()
	ok(a.state_hash() == b.state_hash(), "same seed, same 900-tick hash")


func _test_same_seed_with_commands(cfg: Config) -> void:
	var a := Sim.new(cfg, 99)
	var b := Sim.new(cfg, 99)
	for i in 1200:
		if i == 60:
			a.enqueue(Defs.Act.SMALL)
			b.enqueue(Defs.Act.SMALL)
		if i == 300:
			a.enqueue(Defs.Act.OMEN, 3)
			b.enqueue(Defs.Act.OMEN, 3)
		if i == 700:
			a.enqueue(Defs.Act.DREAM, 0)
			b.enqueue(Defs.Act.DREAM, 0)
		if i == 900:
			a.enqueue(Defs.Act.PUNISH, 2)
			b.enqueue(Defs.Act.PUNISH, 2)
		a.step()
		b.step()
	ok(a.state_hash() == b.state_hash(), "same seed + same commands = same hash")


func _test_weight_clamp(cfg: Config) -> void:
	var n := Neuron.new(Rng.new(7), 8, cfg.bias_offset)
	var x := PackedFloat32Array([1, 1, 1, 1, 1, 1, 1, 1])
	for i in 200:
		n.learn(x, 1.0, 1.5, cfg.weight_clamp)
	var clamped := true
	for i in n.n:
		if absf(n.w[i]) > cfg.weight_clamp + 0.0001:
			clamped = false
	ok(clamped, "weights stay inside [-3, 3]")
	ok(absf(n.b) <= cfg.weight_clamp + 0.0001, "bias stays inside [-3, 3]")


func _test_failed_omen_lowers_faith() -> void:
	var n := Neuron.new(Rng.new(11), 8, -0.8)
	var x := PackedFloat32Array([0.5, 0.6, 0.0, 0.5, 0.4, 0.5, 0.3, 0.2])
	var before := n.activate(x)
	n.learn(x, 0.0, 0.06, 3.0)
	var after := n.activate(x)
	ok(after < before, "a failed omen lowers y for identical x (%.4f -> %.4f)" % [before, after])


func _test_miracle_raises_faith() -> void:
	var n := Neuron.new(Rng.new(12), 8, -0.8)
	var x := PackedFloat32Array([0.2, 0.3, 1.0, 0.5, 0.5, 0.6, 0.2, 0.4])
	var before := n.activate(x)
	n.learn(x, 1.0, 0.06, 3.0)
	var after := n.activate(x)
	ok(after > before, "a witnessed miracle raises y (%.4f -> %.4f)" % [before, after])


func _test_starving_believer_prays() -> void:
	var cfg: Config = load("res://data/config.tres")
	var world := World.new(cfg)
	world.generate_chars()
	var v := Villager.new()
	v.setup(0, 0, Vector2i(20, 16), Rng.new(3), cfg)
	v.pos = Vector2(20.5, 16.5)
	v.satiety = 30.0
	v.warmth = 40.0
	v.energy = 60.0
	v.faith = 0.92
	v.neighbours = 2
	v.loneliness = 0.3
	var rng := Rng.new(5)
	var picks := 0
	for i in 40:
		v.action_cd = 0.0
		var a := Systems.best_action(cfg, v, world, false, false, 0, rng)
		if a == Defs.Action.PRAY or a == Defs.Action.OFFER:
			picks += 1
	ok(picks >= 30, "starving, terrified believer chooses prayer over food (%d/40)" % picks)


func _test_world_invariants(cfg: Config) -> void:
	var sim := Sim.new(cfg, 321)
	for i in 3000:
		sim.step()
		if sim.world.store_berries < 0 or sim.world.store_wood < 0:
			break
	ok(sim.world.store_berries >= 0, "berries never go negative")
	ok(sim.world.store_wood >= 0, "wood never goes negative")
	ok(sim.world.shelter_stage <= cfg.shelter_stages, "shelter never exceeds three stages")
	var finite := true
	for v in sim.villagers:
		if is_nan(v.faith) or is_nan(v.pos.x) or is_inf(v.faith):
			finite = false
	ok(finite, "no NaN or infinity after 50 seconds")


func _test_homes(cfg: Config) -> void:
	var sim := Sim.new(cfg, 8)
	var ticks := int(cfg.day_seconds * 60.0) * 3
	for i in ticks:
		sim.step()
	ok(sim.world.home_cells.size() > 0, "villagers claim their own homes (%d claimed)" % sim.world.home_cells.size())
	var named := true
	for v in sim.villagers:
		if v.alive and v.vname.length() < 2:
			named = false
	ok(named, "every villager has a name")


func _test_map(cfg: Config) -> void:
	var world := World.new(cfg)
	var loaded := world.load_map("res://data/map.txt")
	ok(loaded, "data/map.txt loads")
	ok(loaded and world.trees.size() > 0, "the map has trees (%d)" % world.trees.size())
	ok(loaded and world.bushes.size() > 0, "the map has bushes (%d)" % world.bushes.size())


func _test_obelisk(cfg: Config) -> void:
	var sim := Sim.new(cfg, 22)
	ok(sim.world.obelisk_cell.x >= 0, "the map has a central obelisk")
	sim.obelisk_next = 0
	sim._update_obelisk()
	ok(sim.obelisk_last_tick == sim.tick, "the obelisk emits a growth pulse")
	ok(sim.obelisk_next > sim.tick, "the next obelisk pulse is scheduled")


func _test_stone(cfg: Config) -> void:
	var sim := Sim.new(cfg, 23)
	ok(sim.world.store_stone == cfg.start_stone, "stone starts at the configured value")
	ok(sim.world.rocks.size() > 0, "the map has minable rocks (%d)" % sim.world.rocks.size())
	ok(sim.world.home_cells.size() >= 5, "homes are pre-claimed at reset (%d)" % sim.world.home_cells.size())
	var spaced := true
	for i in sim.world.home_cells.size():
		for j in range(i + 1, sim.world.home_cells.size()):
			if sim.world.centre(sim.world.home_cells[i]).distance_to(sim.world.centre(sim.world.home_cells[j])) < cfg.home_min_distance - 0.01:
				spaced = false
	ok(spaced, "house plots keep their minimum spacing")
	var v: Villager = sim.villagers[0]
	v.action = Defs.Action.MINE
	v.work_time = cfg.gather_seconds
	sim._do_action(v)
	ok(sim.world.store_stone > cfg.start_stone, "mining adds stone")


func _test_day_rollover(cfg: Config) -> void:
	var sim := Sim.new(cfg, 8)
	var ticks := int(cfg.day_seconds * 60.0)
	for i in ticks + 120:
		sim.step()
	ok(sim.day == 2, "day advances to 2 after one full day (day=%d)" % sim.day)
	ok(sim.god.presence <= cfg.presence_max, "presence stays capped")


func _test_miracle_snapshot(cfg: Config) -> void:
	var sim := Sim.new(cfg, 321)
	for v in sim.villagers:
		v.learn_cd = 10000.0
	sim.enqueue(Defs.Act.SMALL)
	sim.step()
	var witnesses := 0
	var wrong := 0
	for v in sim.villagers:
		if not v.alive or v.pending_target < 0.0:
			continue
		witnesses += 1
		if absf(v.pending_x[2] - 1.0) > 0.0001:
			wrong += 1
	ok(witnesses > 0, "a small miracle reaches witnesses (%d)" % witnesses)
	ok(wrong == 0, "miracle witnesses snapshot x[2] = 1")


func _test_omen_snapshot(cfg: Config) -> void:
	for truth in [true, false]:
		var c: Config = cfg.duplicate()
		c.omen_fail_chance = 0.0 if truth else 1.0
		var sim := Sim.new(c, 77)
		for v in sim.villagers:
			v.learn_cd = 100000.0
		sim.enqueue(Defs.Act.OMEN, 0)
		sim.step()
		var guard := 0
		while sim.god.omen_active and guard < 2000:
			guard += 1
			sim.step()
		var value := 1.0 if truth else 0.0
		var checked := 0
		var wrong := 0
		for v in sim.villagers:
			if not v.alive or v.pending_target < 0.0:
				continue
			if v.pending_source != Defs.LearnSource.OMEN_TRUE and v.pending_source != Defs.LearnSource.OMEN_FALSE:
				continue
			checked += 1
			if absf(v.pending_x[3] - value) > 0.0001:
				wrong += 1
		ok(checked > 0 and wrong == 0,
			"a %s omen trains x[3] = %.0f (%d checked)" % ["true" if truth else "false", value, checked])


func _test_inheritance(cfg: Config) -> void:
	var sim := Sim.new(cfg, 606)
	var a: Villager = sim.villagers[0]
	var b: Villager = sim.villagers[1]
	a.faith = 0.9
	b.faith = 0.9
	var cell := sim.world.fire_cell + Vector2i(2, 2)
	sim.world.add_home(cell, a.id)
	sim._birth(a, b, cell, 0)
	var child: Villager = sim.villagers[6]
	var in_range := true
	for i in child.neuron.n:
		if absf(child.neuron.w[i]) > cfg.weight_clamp + 0.0001:
			in_range = false
	ok(in_range and absf(child.neuron.b) <= cfg.weight_clamp + 0.0001,
		"a child inherits weights inside the clamp")
	ok(child.child_until_day == sim.day + cfg.child_days, "a newborn watches before working")


func _test_hd_villagers() -> void:
	var tex: Texture2D = load("res://assets/villagers_hd.png")
	ok(tex != null, "HD villager atlas loads")
	if tex == null:
		return
	ok(tex.get_width() == 384 and tex.get_height() == 192,
		"HD atlas is 16x6 cells of 24x32")
	var img := tex.get_image()
	var cols := {}
	for y in img.get_height():
		for x in img.get_width():
			var c := img.get_pixel(x, y)
			if c.a > 0.5:
				cols[c.to_html(false).to_lower()] = true
	ok(cols.size() <= 16, "HD atlas uses at most 16 colours")
	ok(not cols.has("39d0d8"), "divine cyan does not leak into villagers")


func _test_long_run(cfg: Config) -> void:
	var c: Config = cfg.duplicate()
	c.day_seconds = 1.0
	c.days_to_survive = 100
	c.lose_alive = 0
	c.lose_mean_faith = 0.0
	var sim := Sim.new(c, 5)
	var limit := int(101.0 * 60.0) + 600
	while not sim.over and sim.tick < limit:
		sim.step()
	var finite := true
	for v in sim.villagers:
		if is_nan(v.faith) or is_inf(v.faith) or is_nan(v.pos.x) or is_nan(v.pos.y):
			finite = false
	ok(sim.day >= 100, "a 100-day run reaches day %d" % sim.day)
	ok(finite, "a 100-day run has no NaN or infinity")


func _test_save_replay(cfg: Config) -> void:
	var a := Sim.new(cfg, 909)
	for i in 2400:
		if i == 60:
			a.enqueue(Defs.Act.SMALL)
		if i == 400:
			a.enqueue(Defs.Act.OMEN, 0)
		if i == 900:
			a.enqueue(Defs.Act.DREAM, 1)
		a.step()
	var data := a.save_state()
	var parsed: Variant = JSON.parse_string(JSON.stringify(data))
	var b := Sim.new(cfg, 1)
	var restored := b.restore_state(parsed)
	ok(restored, "a save replays to the saved tick")
	ok(restored and a.state_hash() == b.state_hash(),
		"a loaded save ends with the same hash (%d vs %d)" % [a.state_hash(), b.state_hash()])
	var c := Sim.new(cfg, 1)
	ok(c.begin_restore(parsed), "a save begins a chunked restore")
	var guard := 0
	while c.restore_pending and guard < 1000:
		guard += 1
		c.restore_tick(250)
	ok(not c.restore_pending and c.state_hash() == a.state_hash(), "a chunked restore reaches the same hash")
	ok(c.restore_progress() >= 1.0, "restore progress reaches 100 percent")
	var old_version: Dictionary = (parsed as Dictionary).duplicate()
	old_version["version"] = 0
	ok(not Sim.new(cfg, 1).begin_restore(old_version), "an old save version is rejected")
	var old_rules: Dictionary = (parsed as Dictionary).duplicate()
	old_rules["rules"] = int(old_rules.get("rules", 0)) + 1
	ok(not Sim.new(cfg, 1).begin_restore(old_rules), "a save from other rules is rejected")


func _test_seasons(cfg: Config) -> void:
	var sim := Sim.new(cfg, 12)
	sim.day = 1
	ok(sim.season() == Defs.Season.SPRING, "day 1 is spring")
	sim.day = 6
	ok(sim.season() == Defs.Season.SUMMER, "day 6 is summer")
	sim.day = 11
	ok(sim.season() == Defs.Season.AUTUMN, "day 11 is autumn")
	sim.day = 16
	ok(sim.season() == Defs.Season.WINTER, "day 16 is winter")
	ok(sim.regrow_scale() < 1.0, "winter slows bush regrowth")


func _test_rumour(cfg: Config) -> void:
	var sim := Sim.new(cfg, 13)
	var speaker: Villager = sim.villagers[0]
	var listener: Villager = sim.villagers[1]
	listener.charisma = 0.0
	speaker.charisma = 0.8
	listener.pos = speaker.pos + Vector2(1, 0)
	listener.cell = speaker.cell
	listener.trust = 0.5
	speaker.last_omen_day = sim.day
	speaker.last_omen_true = false
	sim.rumour_day = -1
	sim._chat()
	ok(listener.trust < 0.5 and sim.rumour_day == sim.day,
		"a false omen becomes a rumour that lowers trust")


func _test_doubter(cfg: Config) -> void:
	var sim := Sim.new(cfg, 14)
	sim.day = cfg.doubter_day
	sim._spawn_doubter()
	var d: Villager = null
	for v in sim.villagers:
		if v.is_doubter:
			d = v
			break
	ok(d != null, "the doubter arrives")
	if d != null:
		var negative := true
		for i in d.neuron.n:
			if d.neuron.w[i] >= 0.0:
				negative = false
		ok(negative, "the doubter starts with negative weights")
		ok(d.charisma >= 0.9, "the doubter is charismatic")


func _test_promise(cfg: Config) -> void:
	var c: Config = cfg.duplicate()
	c.promise_chance = 1.0
	c.omen_fail_chance = 0.0
	c.omen_duration = 2.0
	c.promise_seconds = 6.0
	var sim := Sim.new(c, 15)
	sim.god.presence = 50.0
	sim.enqueue(Defs.Act.OMEN, 0)
	sim.step()
	ok(sim.god.promise_pending, "an omen can carry a promise")
	var act := sim.god.promise_act
	sim.enqueue(act, -1)
	var guard := 0
	while sim.god.promise_pending and guard < 1000:
		guard += 1
		sim.step()
	ok(not sim.god.promise_pending and sim.god.promise_kept,
		"casting the promised act keeps the promise")

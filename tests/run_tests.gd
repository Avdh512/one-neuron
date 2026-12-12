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
	_test_day_rollover(cfg)
	_test_homes(cfg)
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


func _test_day_rollover(cfg: Config) -> void:
	var sim := Sim.new(cfg, 8)
	var ticks := int(cfg.day_seconds * 60.0)
	for i in ticks + 120:
		sim.step()
	ok(sim.day == 2, "day advances to 2 after one full day (day=%d)" % sim.day)
	ok(sim.god.presence <= cfg.presence_max, "presence stays capped")

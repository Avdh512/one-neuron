class_name Sim
extends RefCounted
## The whole simulation. Plain RefCounted classes, no Node, no input, no
## rendering: runs headless and is deterministic for a seed + command list.

const DT := 1.0 / 60.0
const HASH_MUL := 16777619
const MAX_VILLAGERS := 8
const SAVE_VERSION := 3
const NAMES := [
	"Mara", "Joss", "Tovin", "Ilsa", "Bram", "Sena",
	"Oren", "Pell", "Rill", "Hask", "Neve", "Dorn",
	"Alya", "Cael", "Fen", "Mira", "Wren", "Tamsin", "Osric", "Lark",
	"Bryn", "Etta", "Rook", "Sibley", "Vale", "Nell", "Corin", "Ash",
]


var cfg: Config
var world: World
var god: God
var rng: Rng
var events: SimEvents
var villagers: Array[Villager] = []
var wolves: Array[Wolf] = []

var tick: int = 0
var day: int = 1
var day_tick: int = 0
var ticks_per_day: int = 2700
var is_night: bool = false
var night_active: bool = false
var over: bool = false
var won: bool = false
var alive_count: int = 6
var mean_faith: float = 0.5
var seed_value: int = 0

var commands: Array[Vector3i] = []
var history: Array[Vector3i] = []
var _used_names: Dictionary = {}
var chat_cd: float = 6.0
var last_wolf_day: int = -1
var traveller_spawned: bool = false
var rumour_day: int = -1
var last_season: int = -1
var last_act_day: int = 1
var obelisk_next: int = 0
var obelisk_last_tick: int = -10000

var faith_history: Array[float] = []
var miracle_days: Array[int] = []
var first_believer_day: int = -1
var first_believer_name: String = ""
var biggest_skeptic_name: String = ""
var biggest_skeptic_faith: float = 1.0
var restore_target: int = -1
var restore_pending: bool = false


func _init(config: Config, seed: int = 1) -> void:
	cfg = config
	reset(seed)


func reset(seed: int) -> void:
	seed_value = seed
	rng = Rng.new(seed)
	world = World.new(cfg)
	if not world.load_map("res://data/map.txt"):
		world.generate_chars()
	god = God.new()
	god.setup(cfg)
	events = SimEvents.new()
	villagers.clear()
	wolves.clear()
	tick = 0
	day = 1
	day_tick = 0
	ticks_per_day = int(round(cfg.day_seconds * 60.0))
	is_night = false
	night_active = false
	over = false
	won = false
	commands.clear()
	chat_cd = cfg.chat_interval
	last_wolf_day = -1
	last_season = 0
	last_act_day = 1
	obelisk_next = int(cfg.obelisk_period * 60.0)
	obelisk_last_tick = -10000
	traveller_spawned = false
	rumour_day = -1
	history.clear()
	faith_history.clear()
	miracle_days.clear()
	first_believer_day = -1
	first_believer_name = ""
	biggest_skeptic_name = ""
	biggest_skeptic_faith = 1.0
	restore_target = -1
	restore_pending = false

	var offsets := [
		Vector2i(-1, -1), Vector2i(1, -1), Vector2i(-1, 1),
		Vector2i(1, 1), Vector2i(0, -2), Vector2i(0, 2),
		Vector2i(-2, 0), Vector2i(2, 0),
	]
	var pool: Array[int] = []
	for i in NAMES.size():
		pool.append(i)
	_used_names.clear()
	for i in MAX_VILLAGERS:
		var v := Villager.new()
		var cell: Vector2i = world.nearest_open(world.fire_cell + offsets[i % offsets.size()])
		var chosen := ""
		if i < 6:
			var pick := rng.range_i(0, pool.size() - 1)
			chosen = NAMES[pool[pick]]
			pool.remove_at(pick)
			_used_names[chosen] = true
		v.setup(i, i % 6, cell, rng, cfg, chosen)
		v.last_sign_day = 1
		if i >= 6:
			v.alive = false
			v.unborn = true
			v.health = 0.0
			v.gen = 0
		villagers.append(v)
	for i in 3:
		wolves.append(Wolf.new())
	for v in villagers:
		if v.alive:
			_home_site(v)
	for v in villagers:
		_update_features(v)
	_update_stats()
	events.push(Defs.Ev.DAY, day)


func day_progress() -> float:
	return clampf(float(day_tick) / float(ticks_per_day), 0.0, 1.0)


func season() -> int:
	var span := maxi(1, cfg.season_days)
	return ((day - 1) / span) % 4


func season_name() -> String:
	return Defs.SEASON_NAMES[season()]


func regrow_scale() -> float:
	match season():
		Defs.Season.SPRING:
			return cfg.spring_regrow_scale
		Defs.Season.WINTER:
			return cfg.winter_regrow_scale
	return 1.0


func is_winter() -> bool:
	return season() == Defs.Season.WINTER


func _satiety_rate() -> float:
	var rate := cfg.satiety_rate
	if season() == Defs.Season.SUMMER:
		rate *= cfg.summer_hunger_scale
	return rate


func step() -> void:
	if over:
		return
	tick += 1
	_apply_commands()
	day_tick += 1
	_update_clock()
	for v in villagers:
		if not v.alive:
			continue
		if v.witness_boost > 0.0:
			v.witness_boost = maxf(0.0, v.witness_boost - DT)
		if v.learn_cd > 0.0:
			v.learn_cd = maxf(0.0, v.learn_cd - DT)
		_update_needs(v)
		_update_behaviour(v)
		_update_learning(v)
		_update_features(v)
	_update_wolves()
	_update_omen()
	_update_promise()
	_update_presence()
	world.update_bushes(DT * regrow_scale())
	_update_obelisk()
	if tick % 120 == 0:
		world.prune_corpses(tick)
	chat_cd -= DT
	if chat_cd <= 0.0:
		chat_cd = cfg.chat_interval
		_chat()
	_update_stats()
	_check_end()


# --------------------------------------------------------------- commands ---
func enqueue(act: int, target_id: int = -1) -> void:
	var c := Vector3i(tick + 1, act, target_id)
	commands.append(c)
	history.append(c)


func _apply_commands() -> void:
	while commands.size() > 0:
		var c: Vector3i = commands[0]
		if c.x > tick:
			break
		commands.remove_at(0)
		_apply_act(c.y, c.z)


func _apply_act(act: int, target_id: int) -> void:
	if act < Defs.Act.OMEN or act > Defs.Act.SILENCE:
		return
	if act != Defs.Act.SILENCE and not god.can_afford(act, cfg):
		events.push(Defs.Ev.ACT_FAIL, act, int(god.cost_of(act, cfg) - god.presence))
		return
	if god.promise_pending and act == god.promise_act and not god.promise_kept:
		god.promise_kept = true
		events.push(Defs.Ev.PROMISE_KEPT, act)
	var target: Villager = null
	if target_id >= 0 and target_id < villagers.size() and villagers[target_id].alive:
		target = villagers[target_id]
	var centre: Vector2 = world.centre(world.altar_cell)
	match act:
		Defs.Act.OMEN:
			if target == null:
				events.push(Defs.Ev.ACT_FAIL, act, 0)
				return
			if god.omen_active:
				events.push(Defs.Ev.OMEN_BUSY, target.id)
				return
			god.spend(act, cfg)
			god.omen_active = true
			god.omen_target = target.id
			god.omen_phrase = rng.range_i(0, Defs.PHRASES.size() - 1)
			god.omen_resolve_tick = tick + int(cfg.omen_duration * 60.0)
			god.omen_true = not rng.chance(cfg.omen_fail_chance)
			# sometimes the omen is a contract: keep it and the valley learns harder
			if not god.promise_pending:
				god.promise_pending = rng.chance(cfg.promise_chance)
				god.promise_kept = false
				if god.promise_pending:
					god.promise_act = Defs.Act.SMALL if rng.chance(0.75) else Defs.Act.GREAT
					god.promise_deadline = tick + int(cfg.promise_seconds * 60.0)
					events.push(Defs.Ev.PROMISE, god.promise_act, target.id)
			for v in villagers:
				if not v.alive:
					continue
				if v == target or world.can_see(v.pos, target.pos, cfg.witness_radius):
					v.last_omen = 0.5
					v.omen_pending = true
			events.push(Defs.Ev.OMEN, target.id, god.omen_phrase)
			_update_features(target)
		Defs.Act.DREAM:
			if target == null:
				events.push(Defs.Ev.ACT_FAIL, act, 0)
				return
			god.spend(act, cfg)
			target.dream_pending = true
			god.dream_target = target.id
			events.push(Defs.Ev.DREAM, target.id)
		Defs.Act.SMALL:
			god.spend(act, cfg)
			var kind: int = Defs.SmallKind.FOOD
			if not world.fire_lit:
				world.fire_lit = true
				kind = Defs.SmallKind.RELIGHT
				centre = world.centre(world.fire_cell)
			elif world.rain:
				world.rain = false
				kind = Defs.SmallKind.STOP_RAIN
			else:
				world.add_berry(cfg.small_food)
			events.push(Defs.Ev.MIRACLE_SMALL, kind)
			miracle_days.append(day)
			_witness_learn(centre, 1.0, 1.0, Defs.LearnSource.SMALL, true)
		Defs.Act.GREAT:
			god.spend(act, cfg)
			var kind: int = Defs.GreatKind.FOOD
			var killed := false
			for w in wolves:
				if w.alive:
					w.alive = false
					killed = true
					events.push(Defs.Ev.WOLF_DIED, 0)
					break
			if killed:
				kind = Defs.GreatKind.WOLF
			else:
				var fever_id := -1
				for v in villagers:
					if v.alive and v.fever:
						fever_id = v.id
						break
				if fever_id >= 0:
					villagers[fever_id].fever = false
					kind = Defs.GreatKind.FEVER
					events.push(Defs.Ev.CURE, fever_id)
				else:
					world.add_berry(cfg.great_food)
			events.push(Defs.Ev.MIRACLE_GREAT, kind)
			miracle_days.append(day)
			_witness_learn(centre, 1.0, cfg.great_lr_scale, Defs.LearnSource.GREAT, true)
		Defs.Act.PUNISH:
			god.spend(act, cfg)
			var kind: int = Defs.PunishKind.BLIGHT
			if target != null and rng.chance(0.45):
				kind = Defs.PunishKind.WOUND
				target.health -= cfg.wound_damage
				target.fear = minf(100.0, target.fear + 20.0)
			elif world.store_berries > 0:
				kind = Defs.PunishKind.BLIGHT
				world.store_berries = maxi(0, world.store_berries - cfg.punish_food)
			elif not world.well_dry:
				kind = Defs.PunishKind.DRY_WELL
				world.well_dry = true
			elif target != null:
				kind = Defs.PunishKind.WOUND
				target.health -= cfg.wound_damage
			events.push(Defs.Ev.PUNISH, kind, target_id)
			_witness_learn(centre, 0.0, 1.0, Defs.LearnSource.PUNISH, false)
		Defs.Act.SILENCE:
			events.push(Defs.Ev.SILENCE)
	if act >= Defs.Act.OMEN and act <= Defs.Act.PUNISH:
		last_act_day = day


func _witness_learn(at: Vector2, target: float, lr_scale: float, source: int, boost: bool) -> void:
	for v in villagers:
		if not v.alive:
			continue
		if world.can_see(v.pos, at, cfg.witness_radius):
			if boost:
				v.witness_boost = cfg.miracle_boost_seconds
				# x[2] must be 1 when the lesson is snapshotted, not next tick
				_update_features(v)
			v.queue_learn(target, lr_scale, source, v.x, day)


# ------------------------------------------------------------------ clock ---
func _update_clock() -> void:
	var progress := day_progress()
	is_night = progress >= cfg.night_start
	if is_night and not night_active:
		night_active = true
		_nightfall()
	elif not is_night:
		night_active = false
	if day_tick >= ticks_per_day:
		_rollover()


func _nightfall() -> void:
	last_wolf_day = day
	events.push(Defs.Ev.NIGHT, day)
	if world.rain:
		world.fire_lit = false
	_spawn_wolves()


func _rollover() -> void:
	# dawn of the next day
	day += 1
	day_tick = 0
	world.prune_corpses(tick)
	var this_season := season()
	if this_season != last_season:
		last_season = this_season
		events.push(Defs.Ev.SEASON, this_season)
	if day == cfg.doubter_day:
		_spawn_doubter()
	for w in wolves:
		w.alive = false
	for v in villagers:
		if not v.alive:
			continue
		if v.dream_active and day - v.dream_day >= 1:
			v.dream_active = false
			v.charisma = v.base_charisma
		if v.dream_pending:
			v.dream_pending = false
			v.dream_active = true
			v.dream_day = day
			v.charisma = cfg.dream_charisma
			v.queue_learn(1.0, cfg.dream_lr_scale, Defs.LearnSource.DREAM, v.x, day)
		if v.fever and rng.chance(0.4):
			v.fever = false
			events.push(Defs.Ev.CURE, v.id)
	if cfg.doubt_enabled and day - last_act_day >= cfg.doubt_days:
		# silence has a cost: an absent god is slowly disbelieved by everyone
		for v in villagers:
			if not v.alive:
				continue
			v.neuron.b = maxf(-cfg.weight_clamp, v.neuron.b - cfg.doubt_rate)
			_update_features(v)
		events.push(Defs.Ev.DOUBT, -1, day - last_act_day)
	world.rain = rng.chance(cfg.rain_chance)
	if world.rain:
		world.fire_lit = false
		events.push(Defs.Ev.RAIN, 1)
	else:
		world.fire_lit = true
		events.push(Defs.Ev.RAIN, 0)
	if rng.chance(cfg.fever_chance):
		var candidates: Array[int] = []
		for v in villagers:
			if v.alive and not v.fever:
				candidates.append(v.id)
		if candidates.size() > 0:
			var pick: int = candidates[rng.range_i(0, candidates.size() - 1)]
			villagers[pick].fever = true
			events.push(Defs.Ev.FEVER, pick)
	_try_births()
	_update_stats()
	faith_history.append(mean_faith)
	for v in villagers:
		if v.alive:
			v.history.append(v.faith)
	events.push(Defs.Ev.DAY, day)
	if day > cfg.days_to_survive:
		_finish(_win_now())


# ------------------------------------------------------------------ needs ---
func _update_needs(v: Villager) -> void:
	var fire_pos := world.centre(world.fire_cell)
	var near_fire: bool = world.fire_lit and v.pos.distance_to(fire_pos) <= 2.2
	var sheltered: bool = false
	if v.has_home and v.home_cell.x >= 0:
		sheltered = v.pos.distance_to(world.centre(v.home_cell)) <= cfg.home_protect_radius
	if not sheltered and world.shelter_stage >= cfg.shelter_stages:
		sheltered = v.pos.distance_to(world.centre(world.shelter_cell)) <= cfg.shelter_protect_radius

	v.satiety = maxf(0.0, v.satiety - _satiety_rate() * DT)
	v.energy = maxf(0.0, v.energy - cfg.energy_rate * DT)
	if is_night and not near_fire and not sheltered:
		var cold_rate := cfg.warmth_rate
		if is_winter():
			cold_rate *= cfg.winter_cold_scale
		if world.rain:
			cold_rate += cfg.rain_warmth_extra
		v.warmth = maxf(0.0, v.warmth - cold_rate * DT)
	elif not is_night:
		v.warmth = minf(100.0, v.warmth + cfg.warmth_day_recover * DT)
	elif near_fire or sheltered:
		v.warmth = minf(100.0, v.warmth + 1.5 * DT)

	var comfort := false
	for o in villagers:
		if o != v and o.alive and o.action == Defs.Action.COMFORT and o.arrived:
			if o.pos.distance_to(v.pos) <= 2.0:
				comfort = true
				break
	var corpse_near := world.corpse_within(v.pos, cfg.corpse_radius)
	if corpse_near:
		v.fear = minf(100.0, v.fear + cfg.corpse_fear_rate * DT)
	elif not _wolf_within(v.pos, 8.0):
		var rate := cfg.fear_recover
		if comfort:
			rate *= cfg.comfort_fear_scale
		v.fear = maxf(0.0, v.fear - rate * DT)

	var dmg := 0.0
	if v.satiety <= 0.0:
		dmg += cfg.starve_damage
	if v.warmth <= 0.0:
		dmg += cfg.starve_damage
	if v.fever:
		dmg += cfg.sick_damage
	if dmg > 0.0:
		v.health -= dmg * DT
		if v.health <= 0.0:
			_die(v, 3)
	elif v.satiety > 40.0 and v.warmth > 40.0 and not v.fever:
		v.health = minf(100.0, v.health + cfg.health_regen * DT)


# -------------------------------------------------------------- behaviour ---
func _update_behaviour(v: Villager) -> void:
	v.action_cd -= DT
	if v.action_cd <= 0.0:
		_choose_action(v)
		return
	var goal: Vector2i = world.cell_of(v.action_target)
	if v.pos.distance_to(v.action_target) > cfg.reach_radius:
		v.arrived = false
		v.praying = false
		v.sleeping = false
		_walk(v, goal)
	else:
		v.arrived = true
		_do_action(v)


func _choose_action(v: Villager) -> void:
	_update_features(v)
	var wolf_near := _wolf_within(v.pos, cfg.flee_wolf_radius)
	var best := Systems.best_action(cfg, v, world, is_night, wolf_near,
		world.shelter_stage, rng)
	if v.is_child(day):
		# children watch before they work
		match best:
			Defs.Action.GATHER, Defs.Action.BUILD, Defs.Action.HOME, Defs.Action.OFFER, Defs.Action.PRAY, Defs.Action.MOURN:
				best = Defs.Action.FOLLOW if v.neighbours > 0 else Defs.Action.IDLE
	var target_cell: Vector2i = v.cell
	var gather_cell := Vector2i(-1, -1)
	var gather_kind := 0
	match best:
		Defs.Action.EAT:
			target_cell = v.cell
		Defs.Action.DRINK:
			if world.well_dry:
				target_cell = world.nearest_water(v.pos)
			else:
				target_cell = world.adjacent_open(world.well_cell, v.pos)
		Defs.Action.SLEEP:
			if is_night and v.has_home and v.home_cell.x >= 0:
				target_cell = world.adjacent_open(v.home_cell, v.pos)
			elif world.shelter_stage >= cfg.shelter_stages:
				target_cell = world.adjacent_open(world.shelter_cell, v.pos)
			else:
				target_cell = world.adjacent_open(world.fire_cell, v.pos)
		Defs.Action.WARM:
			target_cell = world.adjacent_open(world.fire_cell, v.pos)
		Defs.Action.GATHER:
			var bush := _free_bush(v)
			var tree := world.nearest_tree(v.pos)
			var want_berry := world.store_berries < cfg.gather_min_berries
			if bush.x >= 0 and (tree.x < 0 or want_berry):
				gather_cell = bush
				gather_kind = 0
				target_cell = world.adjacent_open(bush, v.pos)
			elif tree.x >= 0:
				gather_cell = tree
				gather_kind = 1
				target_cell = world.adjacent_open(tree, v.pos)
			elif bush.x >= 0:
				gather_cell = bush
				target_cell = world.adjacent_open(bush, v.pos)
		Defs.Action.BUILD:
			target_cell = world.adjacent_open(world.shelter_cell, v.pos)
		Defs.Action.HOME:
			target_cell = _home_site(v)
		Defs.Action.PRAY, Defs.Action.OFFER:
			target_cell = world.adjacent_open(world.altar_cell, v.pos)
		Defs.Action.FOLLOW:
			var other := _highest_faith_other(v)
			if other != null:
				target_cell = other.cell
		Defs.Action.COMFORT:
			var scared := _most_scared_other(v)
			if scared != null:
				target_cell = scared.cell
		Defs.Action.MOURN:
			var corpse := world.nearest_corpse(v.pos, cfg.mourn_radius)
			if corpse != Vector3.ZERO:
				target_cell = world.nearest_open(Vector2i(floori(corpse.x), floori(corpse.y)))
		Defs.Action.MINE:
			var rock := world.nearest_rock(v.pos)
			if rock.x >= 0:
				target_cell = world.adjacent_open(rock, v.pos)
		Defs.Action.FLEE:
			var fire_d := v.pos.distance_to(world.centre(world.fire_cell))
			var shel_d := v.pos.distance_to(world.centre(world.shelter_cell))
			if world.shelter_stage >= cfg.shelter_stages and shel_d < fire_d:
				target_cell = world.adjacent_open(world.shelter_cell, v.pos)
			else:
				target_cell = world.adjacent_open(world.fire_cell, v.pos)
	var new_target := world.centre(target_cell)
	var same := v.action == best and v.action_target.distance_to(new_target) < 0.01
	v.action = best
	v.gather_cell = gather_cell
	v.gather_kind = gather_kind
	v.action_target = new_target
	v.action_cd = cfg.action_interval + rng.next_f() * 0.3
	if same:
		return
	v.arrived = false
	v.work_time = 0.0
	v.praying = false
	v.sleeping = false
	v.clear_path()


func _home_site(v: Villager) -> Vector2i:
	if v.home_cell.x >= 0:
		return v.home_cell
	# claim the nearest free ring cell around the plaza, deterministically
	for r in range(4, 14):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				if maxi(absi(dx), absi(dy)) != r:
					continue
				var c := world.fire_cell + Vector2i(dx, dy)
				if not world.is_walkable(c):
					continue
				if c == world.altar_cell or c == world.well_cell or c == world.shelter_cell or c == world.obelisk_cell:
					continue
				if world.home_index(c) >= 0:
					continue
				var too_close := false
				for hc in world.home_cells:
					if world.centre(hc).distance_to(world.centre(c)) < cfg.home_min_distance:
						too_close = true
						break
				if too_close:
					continue
				world.add_home(c, v.id)
				v.home_cell = c
				return c
	return v.cell


func _free_bush(v: Villager) -> Vector2i:
	var best := Vector2i(-1, -1)
	var best_d := 1e9
	var fallback := Vector2i(-1, -1)
	var fallback_d := 1e9
	for i in world.bushes.size():
		if world.bush_ready[i] == 0:
			continue
		var c: Vector2i = world.bushes[i]
		var d := world.centre(c).distance_squared_to(v.pos)
		if d < fallback_d:
			fallback_d = d
			fallback = c
		var claimed := false
		for o in villagers:
			if o != v and o.alive and o.action == Defs.Action.GATHER and o.gather_cell == c:
				claimed = true
				break
		if not claimed and d < best_d:
			best_d = d
			best = c
	if best.x >= 0:
		return best
	return fallback


func _walk(v: Villager, goal: Vector2i) -> void:
	v.path_cd -= DT
	if v.path.size() == 0 or v.path_goal != goal:
		if v.path_cd > 0.0:
			return
		v.path = Systems.bfs(world, v.cell, goal, cfg.path_max_nodes)
		v.path_i = 0
		v.path_goal = goal
		v.path_cd = cfg.path_interval
		if v.path.size() == 0:
			return
	Systems.advance(v, world, _walk_speed_for(v), DT)


func _do_action(v: Villager) -> void:
	match v.action:
		Defs.Action.EAT:
			if world.take_berry():
				v.satiety = minf(100.0, v.satiety + cfg.eat_amount)
				events.push(Defs.Ev.EAT, v.id, world.store_berries)
			v.action = Defs.Action.IDLE
			v.action_cd = 0.8
		Defs.Action.DRINK:
			v.satiety = minf(100.0, v.satiety + cfg.drink_amount)
			events.push(Defs.Ev.DRINK, v.id, 0)
			v.action = Defs.Action.IDLE
			v.action_cd = cfg.drink_cooldown
		Defs.Action.SLEEP:
			v.sleeping = true
			v.energy = minf(100.0, v.energy + cfg.sleep_energy * DT)
			if v.energy >= 100.0 or not is_night:
				v.sleeping = false
				v.action = Defs.Action.IDLE
		Defs.Action.WARM:
			if world.fire_lit:
				v.warmth = minf(100.0, v.warmth + cfg.warm_amount * DT)
		Defs.Action.GATHER:
			v.work_time += DT
			if v.work_time >= cfg.gather_seconds:
				v.work_time = 0.0
				if v.gather_kind == 0 and v.gather_cell.x >= 0 and world.harvest_bush(v.gather_cell):
					world.add_berry(1 + (cfg.autumn_harvest_extra if season() == Defs.Season.AUTUMN else 0))
					events.push(Defs.Ev.GATHER, v.id, 0)
				elif v.gather_kind == 1 and v.gather_cell.x >= 0:
					world.add_wood(1)
					events.push(Defs.Ev.GATHER, v.id, 1)
				v.action = Defs.Action.IDLE
				v.action_cd = 1.0
		Defs.Action.BUILD:
			if v.work_time == 0.0:
				var stone_ok := not (world.shelter_stage == cfg.shelter_stages - 1 and world.store_stone < cfg.shelter_stone_cost)
				if world.shelter_stage < cfg.shelter_stages and world.store_wood >= cfg.build_wood_cost and stone_ok:
					world.store_wood -= cfg.build_wood_cost
					if world.shelter_stage == cfg.shelter_stages - 1:
						world.store_stone -= cfg.shelter_stone_cost
					world.shelter_stage += 1
					events.push(Defs.Ev.BUILD, v.id, world.shelter_stage)
				v.work_time = 1.0
				v.action = Defs.Action.IDLE
				v.action_cd = 1.2
		Defs.Action.HOME:
			if v.work_time == 0.0:
				if v.home_stage < cfg.home_stages and world.store_wood >= cfg.home_wood_cost:
					world.store_wood -= cfg.home_wood_cost
					v.home_stage += 1
					world.set_home_stage(v.home_cell, v.home_stage)
					v.has_home = v.home_stage >= cfg.home_stages
					events.push(Defs.Ev.HOME, v.id, v.home_stage)
				v.work_time = 1.0
				v.action = Defs.Action.IDLE
				v.action_cd = 1.2
		Defs.Action.MINE:
			v.work_time += DT
			if v.work_time >= cfg.gather_seconds:
				v.work_time = 0.0
				world.add_stone(1)
				events.push(Defs.Ev.MINE, v.id, 0)
				v.action = Defs.Action.IDLE
				v.action_cd = 1.0
		Defs.Action.PRAY:
			v.praying = true
			if v.faith > 0.5:
				god.presence = minf(cfg.presence_max, god.presence + cfg.pray_presence_rate * DT)
		Defs.Action.OFFER:
			if v.work_time == 0.0:
				if world.take_berry():
					god.presence = minf(cfg.presence_max, god.presence + cfg.offer_presence)
					events.push(Defs.Ev.OFFER, v.id, int(god.presence))
				v.work_time = 1.0
				v.action = Defs.Action.IDLE
				v.action_cd = 2.0
		Defs.Action.MOURN:
			v.work_time += DT
			if v.work_time >= 2.0:
				v.work_time = 0.0
				for o in villagers:
					if o.alive and o.pos.distance_to(v.pos) <= 4.0:
						o.queue_learn(1.0, 0.5, Defs.LearnSource.MOURN, o.x, day)
		Defs.Action.COMFORT:
			var scared := _most_scared_other(v)
			if scared != null and v.pos.distance_to(scared.pos) <= 2.0:
				scared.fear = maxf(0.0, scared.fear - cfg.fear_recover * DT)
				v.trust = minf(1.0, v.trust + 0.01 * DT)


func _walk_speed_for(v: Villager) -> float:
	var speed := cfg.villager_speed
	if v.fever:
		speed *= 0.8
	if v.energy < 20.0:
		speed *= 0.85
	return speed


# ---------------------------------------------------------------- learning ---
func _update_learning(v: Villager) -> void:
	if v.pending_target < 0.0 or v.learn_cd > 0.0:
		return
	# report what the lesson did to the snapshot, not the drift of the needs
	var before := v.neuron.activate(v.pending_x)
	var source := v.pending_source
	v.neuron.learn(v.pending_x, v.pending_target, cfg.lr * v.pending_lr, cfg.weight_clamp)
	var after := v.neuron.activate(v.pending_x)
	v.pending_target = -1.0
	v.pending_strength = -1.0
	v.learn_cd = cfg.learn_cooldown
	_update_features(v)
	v.last_delta = after - before
	events.push(Defs.Ev.LEARN, v.id, source, v.last_delta, after)


func _update_features(v: Villager) -> void:
	var near15 := 0
	var peer_count := 0
	var peer_sum := 0.0
	var best_faith := -1.0
	for o in villagers:
		if o == v or not o.alive:
			continue
		var d := v.pos.distance_to(o.pos)
		if d <= 15.0:
			near15 += 1
		if d <= 12.0:
			peer_sum += o.faith
			peer_count += 1
		if o.faith > best_faith:
			best_faith = o.faith
	v.neighbours = near15
	v.peer_faith = peer_sum / float(peer_count) if peer_count > 0 else 0.0
	v.loneliness = clampf(1.0 - float(near15) / 3.0, 0.0, 1.0)
	v.x[0] = clampf(v.fear / 100.0, 0.0, 1.0)
	v.x[1] = v.hunger01()
	v.x[2] = 1.0 if v.witness_boost > 0.0 else 0.0
	v.x[3] = v.last_omen
	v.x[4] = v.peer_faith
	v.x[5] = clampf(v.trust, 0.0, 1.0)
	v.x[6] = v.loneliness
	v.x[7] = clampf(v.last_speaker_charisma, 0.0, 1.0)
	v.faith = v.neuron.activate(v.x)


func _chat() -> void:
	for v in villagers:
		if not v.alive:
			continue
		for o in villagers:
			if o == v or not o.alive:
				continue
			if v.pos.distance_to(o.pos) <= 3.0:
				var speaker: Villager = o if o.charisma >= v.charisma else v
				var listener: Villager = v if speaker == o else o
				listener.last_speaker_charisma = speaker.charisma
				if rumour_day != day:
					if speaker.is_doubter:
						# the traveller is charming and certain; one listener a day
						listener.trust = maxf(0.0, listener.trust - cfg.rumour_trust)
						_update_features(listener)
						listener.queue_learn(0.0, 0.6, Defs.LearnSource.RUMOUR, listener.x, day)
						rumour_day = day
						events.push(Defs.Ev.RUMOUR, speaker.id, listener.id)
					elif day - speaker.last_omen_day <= 1 and not speaker.last_omen_true:
						listener.trust = maxf(0.0, listener.trust - cfg.rumour_trust)
						rumour_day = day
						events.push(Defs.Ev.RUMOUR, speaker.id, listener.id)
				break


# ------------------------------------------------------------------- omens ---
func _update_omen() -> void:
	if not god.omen_active or tick < god.omen_resolve_tick:
		return
	god.omen_active = false
	var value := 1.0 if god.omen_true else 0.0
	var ev := Defs.Ev.OMEN_TRUE if god.omen_true else Defs.Ev.OMEN_FALSE
	events.push(ev, god.omen_target, god.omen_phrase)
	for v in villagers:
		if not v.alive or not v.omen_pending:
			continue
		v.omen_pending = false
		v.last_omen = value
		v.last_omen_day = day
		v.last_omen_true = god.omen_true
		if _highest_faith_other(v) != null:
			if god.omen_true:
				v.trust = minf(1.0, v.trust + 0.15)
			else:
				v.trust = maxf(0.0, v.trust - 0.2)
		# the label is only known now, so snapshot now: x[3] must be the result
		_update_features(v)
		v.queue_learn(value, 1.0, Defs.LearnSource.OMEN_TRUE if god.omen_true else Defs.LearnSource.OMEN_FALSE, v.x, day)


func _update_promise() -> void:
	if not god.promise_pending or tick < god.promise_deadline:
		return
	god.promise_pending = false
	var kept := god.promise_kept
	if not kept:
		events.push(Defs.Ev.PROMISE_BROKEN, god.promise_act)
	for v in villagers:
		if not v.alive:
			continue
		v.queue_learn(1.0 if kept else 0.0, cfg.promise_lr_scale, Defs.LearnSource.PROMISE, v.x, day)


# ------------------------------------------------------------------ wolves ---
func _spawn_wolves() -> void:
	var n := cfg.wolves_base + rng.range_i(0, 1)
	if day > cfg.wolves_more_after_day:
		n = 2 + rng.range_i(0, 1)
	if cfg.rain_wolf_extra and world.rain:
		n += 1
	if is_winter():
		n += 1
	var points := [Vector2i(6, 1), Vector2i(24, 1), Vector2i(41, 1)]
	for i in wolves.size():
		wolves[i].alive = false
	var count := mini(n, wolves.size())
	for i in count:
		var p: Vector2i = points[rng.range_i(0, points.size() - 1)]
		wolves[i].spawn(world.centre(world.nearest_open(p)))


func _update_wolves() -> void:
	if not is_night:
		return
	var fire_pos := world.centre(world.fire_cell)
	for wolf in wolves:
		if not wolf.alive:
			continue
		wolf.anim += DT
		wolf.bite_cd -= DT
		wolf.path_cd -= DT
		if world.fire_lit and wolf.pos.distance_to(fire_pos) < 3.0:
			var away := (wolf.pos - fire_pos)
			if away.length() < 0.01:
				away = Vector2(0, 1)
			wolf.pos = wolf.pos + away.normalized() * cfg.wolf_speed * DT
			wolf.cell = world.cell_of(wolf.pos)
			wolf.clear_path()
			continue
		if wolf.target_id < 0 or not villagers[wolf.target_id].alive or _is_protected(villagers[wolf.target_id]):
			wolf.target_id = _nearest_exposed(wolf.pos)
		if wolf.target_id < 0:
			continue
		var target: Villager = villagers[wolf.target_id]
		var d := wolf.pos.distance_to(target.pos)
		if d <= 1.0:
			if wolf.bite_cd <= 0.0:
				_bite(wolf, target)
			continue
		var goal := target.cell
		if wolf.path_cd <= 0.0 or wolf.goal != goal or wolf.path_i >= wolf.path.size():
			wolf.path = Systems.bfs(world, wolf.cell, goal, cfg.path_max_nodes)
			wolf.path_i = 0
			wolf.goal = goal
			wolf.path_cd = 0.4
			if wolf.path.size() == 0:
				continue
		var tc := world.cell_from_index(wolf.path[wolf.path_i])
		var tp := world.centre(tc)
		var step := cfg.wolf_speed * DT
		if wolf.pos.distance_to(tp) <= step:
			wolf.pos = tp
			wolf.path_i += 1
		else:
			wolf.pos = wolf.pos.move_toward(tp, step)
		wolf.cell = world.cell_of(wolf.pos)


func _bite(wolf: Wolf, target: Villager) -> void:
	wolf.bite_cd = cfg.wolf_bite_cooldown
	target.health -= cfg.wolf_damage
	target.fear = minf(100.0, target.fear + cfg.fear_wolf)
	events.push(Defs.Ev.WOLF_BITE, target.id, int(wolf.pos.x), int(wolf.pos.y))
	if target.health <= 0.0:
		_die(target, 2)
	elif target.praying:
		target.queue_learn(1.0, 1.0, Defs.LearnSource.WOLF, target.x, day)
		# the faithful watch the spared believer and learn a little too
		for o in villagers:
			if o != target and o.alive and world.can_see(o.pos, target.pos, cfg.witness_radius):
				o.queue_learn(1.0, 0.3, Defs.LearnSource.WOLF, o.x, day)


func _wolf_within(pos: Vector2, radius: float) -> bool:
	if not is_night:
		return false
	for w in wolves:
		if w.alive and w.pos.distance_to(pos) <= radius:
			return true
	return false


func _is_protected(v: Villager) -> bool:
	if v.has_home and v.home_cell.x >= 0:
		if v.pos.distance_to(world.centre(v.home_cell)) <= cfg.home_protect_radius:
			return true
	if world.shelter_stage < cfg.shelter_stages:
		return false
	return v.pos.distance_to(world.centre(world.shelter_cell)) <= cfg.shelter_protect_radius


func _nearest_exposed(from: Vector2) -> int:
	var best := -1
	var best_d := 1e9
	for v in villagers:
		if not v.alive or _is_protected(v):
			continue
		var d := from.distance_squared_to(v.pos)
		if d < best_d:
			best_d = d
			best = v.id
	return best


# ------------------------------------------------------------------- death ---
func _die(v: Villager, cause: int) -> void:
	if not v.alive:
		return
	v.alive = false
	v.death_tick = tick
	v.death_cause = cause
	v.praying = false
	v.sleeping = false
	world.add_corpse(v.pos, tick)
	events.push(Defs.Ev.DEATH, v.id, cause, v.pos.x, v.pos.y)
	for o in villagers:
		if o == v or not o.alive:
			continue
		if o.pos.distance_to(v.pos) <= cfg.witness_radius:
			o.fear = minf(100.0, o.fear + cfg.fear_death)
			if o.praying:
				o.queue_learn(0.0, 1.0, Defs.LearnSource.DEATH, o.x, day)


# ---------------------------------------------------------------- presence ---
func _update_presence() -> void:
	god.regen += DT
	while god.regen >= cfg.presence_regen_period:
		god.regen -= cfg.presence_regen_period
		god.presence = minf(cfg.presence_max, god.presence + 1.0)
	god.presence = clampf(god.presence, 0.0, cfg.presence_max)


func _update_obelisk() -> void:
	if world.obelisk_cell.x < 0 or tick < obelisk_next:
		return
	var centre := world.centre(world.obelisk_cell)
	var grown := 0
	for i in world.bushes.size():
		if grown >= cfg.obelisk_growth:
			break
		if world.bush_ready[i] == 1:
			continue
		if world.centre(world.bushes[i]).distance_to(centre) <= cfg.obelisk_radius:
			world.bush_ready[i] = 1
			world.bush_timer[i] = 0.0
			grown += 1
	if cfg.obelisk_berries > 0:
		world.add_berry(cfg.obelisk_berries)
	if grown == 0:
		world.add_berry(1)
	obelisk_last_tick = tick
	events.push(Defs.Ev.OBELISK, grown, 0)
	obelisk_next = tick + int(cfg.obelisk_period * 60.0) + rng.range_i(-240, 240)


# ------------------------------------------------------------------- births ---
func _next_name() -> String:
	var start := rng.range_i(0, NAMES.size() - 1)
	for k in NAMES.size():
		var candidate: String = NAMES[(start + k) % NAMES.size()]
		if not _used_names.has(candidate):
			_used_names[candidate] = true
			return candidate
	var n := 2
	while true:
		var candidate := "Child %d" % n
		if not _used_names.has(candidate):
			_used_names[candidate] = true
			return candidate
		n += 1
	return "Child"


func _free_villager_slot() -> Villager:
	for v in villagers:
		if v.unborn:
			return v
	for v in villagers:
		if not v.alive:
			return v
	return null


func _spawn_doubter() -> void:
	if traveller_spawned:
		return
	_update_stats()
	if alive_count >= MAX_VILLAGERS:
		return
	var d := _free_villager_slot()
	if d == null:
		return
	var edge := world.nearest_open(Vector2i(1, rng.range_i(3, world.h - 4)))
	var slot := d.id
	d.setup(slot, rng.range_i(0, 5), edge, rng, cfg, _next_name())
	d.alive = true
	d.unborn = false
	d.is_doubter = true
	d.gen = 0
	d.pos = world.centre(edge)
	d.cell = edge
	d.satiety = 85.0
	d.warmth = 85.0
	d.energy = 90.0
	d.fear = 5.0
	d.health = 100.0
	d.charisma = cfg.doubter_charisma
	d.base_charisma = cfg.doubter_charisma
	for i in d.neuron.n:
		d.neuron.w[i] = clampf(rng.range_f(-2.7, -1.3), -cfg.weight_clamp, cfg.weight_clamp)
	d.neuron.b = -2.0
	d.home_cell = Vector2i(-1, -1)
	d.home_stage = 0
	d.has_home = false
	d.child_until_day = 0
	d.last_sign_day = day
	d.last_omen_day = -10
	d.last_omen_true = true
	d.history.clear()
	d.pending_target = -1.0
	d.pending_strength = -1.0
	d.learn_cd = 0.0
	d.fever = false
	d.praying = false
	d.sleeping = false
	d.dream_pending = false
	d.dream_active = false
	_update_features(d)
	traveller_spawned = true
	events.push(Defs.Ev.DOUBTER, d.id)


func _try_births() -> void:
	if alive_count >= MAX_VILLAGERS:
		return
	for i in world.home_cells.size():
		if world.home_stages[i] < cfg.home_stages:
			continue
		if day - world.home_last_birth[i] < 2:
			continue
		var owner: Villager = villagers[world.home_owner[i]]
		if not owner.alive or owner.satiety < 55.0 or owner.fear > 35.0:
			continue
		var partner: Villager = null
		for o in villagers:
			if o == owner or not o.alive:
				continue
			if o.satiety < 55.0 or o.fear > 35.0:
				continue
			if o.pos.distance_to(owner.pos) <= 2.5:
				partner = o
				break
		if partner == null:
			continue
		if cfg.birth_believer_only and owner.faith <= cfg.win_faith and partner.faith <= cfg.win_faith:
			continue
		if world.store_berries < 2:
			continue
		if not rng.chance(0.35):
			continue
		_birth(owner, partner, world.home_cells[i], i)
		break


func _birth(a: Villager, b: Villager, cell: Vector2i, home_i: int) -> void:
	var child := _free_villager_slot()
	if child == null:
		return
	var slot := child.id
	var variant_roll := rng.range_i(0, 5)
	child.setup(slot, (a.variant + b.variant + variant_roll) % 6, cell, rng, cfg, _next_name())
	child.alive = true
	child.unborn = false
	child.gen = maxi(a.gen, b.gen) + 1
	child.pos = world.centre(cell) + Vector2(rng.range_f(-0.2, 0.2), rng.range_f(-0.2, 0.2))
	child.cell = world.cell_of(child.pos)
	child.satiety = 60.0
	child.warmth = 75.0
	child.energy = 80.0
	child.fear = 20.0
	child.health = 100.0
	child.action_cd = 0.5
	child.trust = 0.0
	child.last_omen = 0.5
	child.omen_pending = false
	child.witness_boost = 0.0
	child.pending_target = -1.0
	child.pending_strength = -1.0
	child.learn_cd = 0.0
	child.last_sign_day = day
	child.first_believed_day = -1
	child.history.clear()
	child.child_until_day = day + cfg.child_days
	for i in 8:
		child.neuron.w[i] = clampf((a.neuron.w[i] + b.neuron.w[i]) * 0.5 + rng.range_f(-0.15, 0.15),
			-cfg.weight_clamp, cfg.weight_clamp)
	child.neuron.b = (a.neuron.b + b.neuron.b) * 0.5 + rng.range_f(-0.1, 0.1)
	child.charisma = clampf((a.base_charisma + b.base_charisma) * 0.5, 0.0, 1.0)
	child.base_charisma = child.charisma
	child.home_cell = cell
	child.home_stage = cfg.home_stages
	child.has_home = true
	world.store_berries -= 2
	world.home_last_birth[home_i] = day
	_update_features(child)
	events.push(Defs.Ev.BIRTH, child.id, a.id, b.id)


# ------------------------------------------------------------------- stats ---
func _update_stats() -> void:
	var alive := 0
	var sum := 0.0
	for v in villagers:
		if v.alive:
			alive += 1
			sum += v.faith
			if v.faith > cfg.win_faith and v.first_believed_day < 0:
				v.first_believed_day = day
				if first_believer_day < 0:
					first_believer_day = day
					first_believer_name = v.vname
	alive_count = alive
	mean_faith = sum / float(alive) if alive > 0 else 0.0


func faithful_count() -> int:
	var n := 0
	for v in villagers:
		if v.alive and v.faith > cfg.win_faith:
			n += 1
	return n


func _win_now() -> bool:
	_update_stats()
	return alive_count >= cfg.win_count and faithful_count() >= cfg.win_count


func _check_end() -> void:
	if over:
		return
	if alive_count < cfg.lose_alive:
		_finish(false)
	elif day > 1 and mean_faith < cfg.lose_mean_faith:
		_finish(false)


func _finish(win: bool) -> void:
	over = true
	won = win
	biggest_skeptic_name = ""
	biggest_skeptic_faith = 1.0
	for v in villagers:
		if v.alive and v.faith < biggest_skeptic_faith:
			biggest_skeptic_faith = v.faith
			biggest_skeptic_name = v.vname
	events.push(Defs.Ev.END, 1 if win else 0, day, mean_faith)


# -------------------------------------------------------------------- hash ---
func _mix(h: int, v: int) -> int:
	return ((h ^ (v & 0xFFFFFFFF)) * HASH_MUL) & 0xFFFFFFFF


func state_hash() -> int:
	var h := 2166136261
	h = _mix(h, tick)
	h = _mix(h, day)
	h = _mix(h, day_tick)
	h = _mix(h, int(god.presence * 100.0))
	h = _mix(h, int(world.store_berries))
	h = _mix(h, int(world.store_wood))
	h = _mix(h, int(world.store_stone))
	h = _mix(h, world.shelter_stage)
	h = _mix(h, 1 if world.fire_lit else 0)
	h = _mix(h, 1 if world.rain else 0)
	h = _mix(h, 1 if god.promise_pending else 0)
	h = _mix(h, god.promise_act)
	h = _mix(h, god.promise_deadline)
	h = _mix(h, 1 if god.promise_kept else 0)
	h = _mix(h, 1 if traveller_spawned else 0)
	h = _mix(h, rumour_day)
	h = _mix(h, last_season)
	h = _mix(h, last_act_day)
	h = _mix(h, obelisk_next)
	h = _mix(h, obelisk_last_tick)
	h = _mix(h, rng.s)
	for v in villagers:
		h = _mix(h, v.id)
		h = _mix(h, 1 if v.alive else 0)
		h = _mix(h, int(v.pos.x * 1000.0))
		h = _mix(h, int(v.pos.y * 1000.0))
		h = _mix(h, int(v.satiety * 100.0))
		h = _mix(h, int(v.warmth * 100.0))
		h = _mix(h, int(v.energy * 100.0))
		h = _mix(h, int(v.fear * 100.0))
		h = _mix(h, int(v.health * 100.0))
		h = _mix(h, int(v.faith * 10000.0))
		h = _mix(h, int(v.neuron.b * 10000.0))
		for i in v.neuron.n:
			h = _mix(h, int(v.neuron.w[i] * 10000.0))
		h = _mix(h, v.action)
		h = _mix(h, v.home_stage)
		h = _mix(h, 1 if v.has_home else 0)
		h = _mix(h, int(v.pending_target * 100.0))
		h = _mix(h, int(v.trust * 1000.0))
		h = _mix(h, int(v.last_omen * 100.0))
		h = _mix(h, v.last_sign_day)
		h = _mix(h, v.child_until_day)
		h = _mix(h, v.last_omen_day)
		h = _mix(h, 1 if v.last_omen_true else 0)
		h = _mix(h, 1 if v.is_doubter else 0)
	for w in wolves:
		h = _mix(h, 1 if w.alive else 0)
		h = _mix(h, int(w.pos.x * 100.0))
		h = _mix(h, int(w.pos.y * 100.0))
	return h & 0xFFFFFFFF


# --------------------------------------------------------------- utilities ---
func rules_hash() -> int:
	# A rules/map fingerprint. Old saves must not replay into a different valley.
	var h := 2166136261
	var nums := [
		cfg.lr, cfg.bias_offset, cfg.weight_clamp, cfg.learn_cooldown,
		cfg.dream_lr_scale, cfg.great_lr_scale, cfg.omen_fail_chance,
		cfg.miracle_boost_seconds, cfg.omen_cost, cfg.omen_duration,
		cfg.doubt_rate, float(cfg.doubt_days), cfg.season_days,
		cfg.summer_hunger_scale, cfg.winter_cold_scale, cfg.spring_regrow_scale,
		cfg.winter_regrow_scale, cfg.autumn_harvest_extra, cfg.rumour_trust,
		cfg.doubter_day, cfg.doubter_charisma, cfg.promise_chance,
		cfg.promise_seconds, cfg.promise_lr_scale, cfg.win_faith,
		cfg.win_count, cfg.lose_alive, cfg.lose_mean_faith, cfg.day_seconds,
		cfg.days_to_survive, cfg.home_protect_radius, cfg.witness_radius,
		cfg.bush_regrow, cfg.rain_chance, cfg.fever_chance, cfg.wolf_damage,
		cfg.wound_damage, cfg.satiety_rate, cfg.warmth_rate, cfg.wolf_speed,
		cfg.villager_speed, cfg.obelisk_period, cfg.obelisk_radius,
		cfg.obelisk_growth, cfg.obelisk_berries, cfg.home_stone_cost,
		cfg.gather_min_stone, cfg.stone_cap, cfg.home_min_distance,
		cfg.shelter_stone_cost,
	]
	for n in nums:
		h = _mix(h, int(float(n) * 10000.0))
	var flags := [
		cfg.birth_believer_only, cfg.doubt_enabled, cfg.rain_wolf_extra,
	]
	for b in flags:
		h = _mix(h, 1 if b else 0)
	h = _mix(h, cfg.inputs)
	var map_bytes := FileAccess.get_file_as_bytes("res://data/map.txt")
	for b in map_bytes:
		h = _mix(h, b)
	return h & 0xFFFFFFFF


func save_state() -> Dictionary:
	var cmds: Array = []
	for c in history:
		cmds.append([c.x, c.y, c.z])
	return {
		"version": SAVE_VERSION,
		"rules": rules_hash(),
		"seed": seed_value,
		"tick": tick,
		"day": day,
		"history": cmds,
	}


func begin_restore(data: Dictionary) -> bool:
	if int(data.get("version", -1)) != SAVE_VERSION:
		return false
	if int(data.get("rules", -1)) != rules_hash():
		return false
	reset(int(data.get("seed", 1)))
	var entries: Array = data.get("history", [])
	for e in entries:
		if not (e is Array) or e.size() < 3:
			continue
		var c := Vector3i(int(e[0]), int(e[1]), int(e[2]))
		commands.append(c)
		history.append(c)
	restore_target = int(data.get("tick", 0))
	restore_pending = tick < restore_target
	return true


func restore_tick(max_steps: int = 2000) -> bool:
	if not restore_pending:
		return true
	var n := 0
	while tick < restore_target and not over and n < max_steps:
		step()
		n += 1
	if tick >= restore_target or over:
		restore_pending = false
		return true
	return false


func restore_progress() -> float:
	if not restore_pending:
		return 1.0
	return clampf(float(tick) / float(maxi(1, restore_target)), 0.0, 1.0)


func restore_state(data: Dictionary) -> bool:
	# Synchronous helper for tests and tools. The game uses begin_restore +
	# restore_tick so a Continue never blocks a frame.
	if not begin_restore(data):
		return false
	while restore_pending:
		restore_tick(4000)
	return tick >= restore_target


func _highest_faith_other(v: Villager) -> Villager:
	var best: Villager = null
	var best_faith := -1.0
	for o in villagers:
		if o == v or not o.alive:
			continue
		if o.faith > best_faith:
			best_faith = o.faith
			best = o
	return best


func _most_scared_other(v: Villager) -> Villager:
	var best: Villager = null
	var best_fear := 30.0
	for o in villagers:
		if o == v or not o.alive:
			continue
		if o.pos.distance_to(v.pos) <= 6.0 and o.fear > best_fear:
			best_fear = o.fear
			best = o
	return best


func alive_villagers() -> Array[Villager]:
	var out: Array[Villager] = []
	for v in villagers:
		if v.alive:
			out.append(v)
	return out

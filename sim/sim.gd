class_name Sim
extends RefCounted
## Deterministic simulation core. No Node/input/render dependency; runs headless.
## All randomness via Rng. Player acts arrive as tick-stamped commands.

const STATE_RUNNING: int = 0
const STATE_WON: int = 1
const STATE_LOST: int = 2

const GOD_OMEN: int = 0
const GOD_DREAM: int = 1
const GOD_SMALL: int = 2
const GOD_GREAT: int = 3
const GOD_PUNISH: int = 4
const GOD_SILENCE: int = 5

const EV_LOG: int = 0
const EV_MIRACLE: int = 1
const EV_PUNISH: int = 2
const EV_OMEN: int = 3
const EV_DEATH: int = 4
const EV_BITE: int = 5
const EV_LEARN: int = 6

const OMEN_PHRASES: Array[String] = ["the water remembers", "not yet", "one of you is lying",
	"feed it", "i am patient", "look north", "the fire is mine", "ask her",
	"you were warned", "it costs", "two will go", "good"]

const START_TILES: Array[Vector2i] = [Vector2i(18, 16), Vector2i(19, 17), Vector2i(21, 16),
	Vector2i(22, 17), Vector2i(18, 13), Vector2i(22, 13)]

class Wolf:
	extends RefCounted
	var pos: Vector2 = Vector2.ZERO
	var alive: bool = true
	var path: Array = []
	var path_idx: int = 0
	var bite_ready_tick: int = 0
	var next_path_tick: int = 0
	var anim_time: float = 0.0
	func tile() -> Vector2i:
		return World.tile_of(pos)

class Command:
	extends RefCounted
	var tick: int = 0
	var act: int = 0
	var target: int = -1
	var tile: Vector2i = Vector2i(-1, -1)

var cfg: Config
var rng: Rng
var world: World
var god: GodState
var villagers: Array[Villager] = []
var wolves: Array[Wolf] = []
var commands: Array[Command] = []

var seed_value: int = 1
var tick: int = 0
var day: int = 1
var day_time: float = 0.0
var state: int = STATE_RUNNING
var end_reason: String = ""
var last_cast_error: String = ""
var food_store: int = 3
var wood_store: int = 2
var shelter_stage: int = 0
var fire_lit: bool = true
var mean_faith: float = 0.0
var alive_count: int = 6
var night_spawned_day: int = -1
var hurt_totals: Array[float] = [0.0, 0.0, 0.0, 0.0, 0.0]  # wolf, starved, froze, fever, wounded
var home_built_total: int = 0

## Named villagers (deterministic order) and their home plots in the clearing.
const NAMES: Array[String] = ["Mira", "Tomas", "Ilsa", "Bram", "Sena", "Corin"]
const HOME_PLOTS: Array[Vector2i] = [Vector2i(16, 13), Vector2i(18, 12), Vector2i(22, 12),
	Vector2i(24, 13), Vector2i(16, 18), Vector2i(24, 18)]
## Children draw from a wider pool; the flag keeps names unique.
const CHILD_NAMES: Array[String] = ["Ada", "Pell", "Rune", "Wren", "Odo", "Maeve", "Silas",
	"Nell", "Orin", "Tess", "Hale", "Ivo", "Juno", "Kell", "Lark", "Moss", "Nia", "Pike",
	"Rook", "Sage", "Thorn", "Vale", "Wick", "Yara", "Zeph", "Bree", "Cael", "Dara", "Enid", "Finn"]
const MAX_VILLAGERS: int = 12
var births_total: int = 0
var child_name_idx: int = 0
var altar_active_until_tick: int = -1

# Spatial grid over villagers: 8x6 cells of 5 tiles, rebuilt each tick (6 agents).
var grid_head: PackedInt32Array = PackedInt32Array()
var grid_next: PackedInt32Array = PackedInt32Array()

# Event ring buffer for the view (preallocated, reused; no per-tick allocation).
const EV_CAP: int = 256
var ev_kind: PackedInt32Array = PackedInt32Array()
var ev_a: PackedInt32Array = PackedInt32Array()
var ev_b: PackedInt32Array = PackedInt32Array()
var ev_x: PackedFloat32Array = PackedFloat32Array()
var ev_y: PackedFloat32Array = PackedFloat32Array()
var ev_text: Array[String] = []
var ev_head: int = 0
var ev_count: int = 0

func _init(seed_in: int = 1, cfg_in: Config = null) -> void:
	seed_value = seed_in
	cfg = cfg_in if cfg_in != null else Config.new()
	rng = Rng.new(seed_in)
	world = World.new()
	world.load_map()
	god = GodState.new()
	god.presence = cfg.presence_start
	grid_head.resize(48)
	grid_next.resize(6)
	for i in range(48):
		grid_head[i] = -1
	grid_next.resize(6)
	ev_kind.resize(EV_CAP); ev_a.resize(EV_CAP); ev_b.resize(EV_CAP)
	ev_x.resize(EV_CAP); ev_y.resize(EV_CAP); ev_text.resize(EV_CAP)
	for i in range(EV_CAP):
		ev_text[i] = ""
	for i in range(6):
		var v: Villager = Villager.new()
		v.id = i
		v.name = NAMES[i % NAMES.size()]
		v.home_tile = world.adjacent_passable(HOME_PLOTS[i % HOME_PLOTS.size()])
		v.neuron.init_random(rng, cfg)
		v.charisma = rng.randf_range(0.2, 0.7)
		v.last_speaker_charisma = v.charisma
		var st: Vector2i = START_TILES[i]
		# Nudge off impassable landmarks if the map moved.
		st = world.adjacent_passable(st)
		v.pos = Vector2(st) + Vector2(0.5, 0.5)
		v.home_tile = st
		v.target_tile = st
		v.next_decide_tick = i * 15
		villagers.append(v)
		Systems.compute_features(v, villagers, 0, grid_head, grid_next, 8)
		v.faith = v.neuron.forward(v.features)

func phase() -> int:
	return Systems.phase_of(day_time, cfg)

func is_night() -> bool:
	return Systems.is_night(day_time, cfg)

# ---------------------------------------------------------------- commands
func cast_act(act: int, target: int = -1, tile: Vector2i = Vector2i(-1, -1)) -> bool:
	var c: Command = Command.new()
	c.tick = tick; c.act = act; c.target = target; c.tile = tile
	commands.append(c)
	# Applied immediately at the current tick boundary so bots/tests that call
	# between steps stay deterministic (same tick stamp as the queued command).
	return _apply_command(c)

func _process_commands() -> void:
	if commands.is_empty():
		return
	var pending: Array = commands.duplicate()
	commands.clear()
	for c in pending:
		var cmd: Command = c
		if cmd.tick != tick:  # same-tick commands were applied by cast_act
			_apply_command(cmd)

func god_cost(act: int) -> float:
	match act:
		GOD_OMEN: return cfg.cost_omen
		GOD_DREAM: return cfg.cost_dream
		GOD_SMALL: return cfg.cost_small_miracle
		GOD_GREAT: return cfg.cost_great_miracle
		GOD_PUNISH: return cfg.cost_punish
	return 0.0

func _fail_cost(need: float) -> bool:
	last_cast_error = "need %d more Presence" % int(ceil(need - god.presence))
	_push_event(EV_LOG, -1, -1, 0.0, 0.0, last_cast_error)
	return false

func _valid_villager(target: int) -> bool:
	return target >= 0 and target < villagers.size() and villagers[target].alive

func _apply_command(c: Command) -> bool:
	last_cast_error = ""
	if state != STATE_RUNNING:
		return false
	var cost: float = god_cost(c.act)
	if god.presence < cost:
		return _fail_cost(cost)
	match c.act:
		GOD_SILENCE:
			_push_event(EV_LOG, -1, -1, 0, 0, "Day %d - You said nothing." % day)
			return true
		GOD_OMEN:
			if not _valid_villager(c.target):
				last_cast_error = "pick a living villager"
				return false
			god.presence -= cost
			_cast_omen(c.target)
			return true
		GOD_DREAM:
			if not _valid_villager(c.target):
				last_cast_error = "pick a living villager"
				return false
			if god.dream_villager >= 0:
				last_cast_error = "a dream is already pending"
				return false
			god.presence -= cost
			var ticks_to_dawn: int = int((cfg.day_seconds - day_time) * 60.0)
			god.dream_villager = c.target
			god.dream_resolve_tick = tick + maxi(ticks_to_dawn, 60)
			_push_event(EV_OMEN, c.target, -1, villagers[c.target].pos.x, villagers[c.target].pos.y,
				"Day %d - %s dreams of you." % [day, villagers[c.target].name])
			return true
		GOD_SMALL:
			god.presence -= cost
			_small_miracle(c)
			return true
		GOD_GREAT:
			god.presence -= cost
			_great_miracle(c)
			return true
		GOD_PUNISH:
			god.presence -= cost
			_punish(c)
			return true
	return false

func _centre_for(c: Command) -> Vector2:
	if c.tile.x >= 0:
		return Vector2(c.tile) + Vector2(0.5, 0.5)
	if _valid_villager(c.target):
		return villagers[c.target].pos
	return Vector2(world.altar_tile) + Vector2(0.5, 0.5)

func _witnesses(centre: Vector2) -> Array:
	var out: Array = []
	var ct: Vector2i = World.tile_of(centre)
	for v in villagers:
		if v.alive and v.pos.distance_to(centre) <= cfg.witness_radius and world.has_line_of_sight(v.tile(), ct):
			out.append(v)
	return out

func _cast_omen(target_id: int) -> void:
	var target: Villager = villagers[target_id]
	var phrase: String = OMEN_PHRASES[rng.pick_index(OMEN_PHRASES.size())]
	var will_fail: bool = rng.chance(cfg.omen_fail_chance)
	var resolve_tick: int = tick + int(cfg.omen_seconds * 60.0)
	_omen_outcome_by_tick[resolve_tick] = will_fail
	for v in _witnesses(target.pos):
		v.omen_pending = true
		v.omen_resolve_tick = resolve_tick
		v.omen_last_value = 0.5
		v.copy_features_into(v.omen_snapshot)
	target.add_event("heard: \"%s\"" % phrase)
	_push_event(EV_OMEN, target_id, 1 if will_fail else 0, target.pos.x, target.pos.y,
		"Day %d - %s heard an omen: \"%s\"" % [day, target.name, phrase])

func _small_miracle(c: Command) -> void:
	var centre: Vector2 = _centre_for(c)
	var what: String = ""
	if god.is_raining(tick):
		god.rain_until_tick = tick
		what = "the rain stops"
	elif not fire_lit:
		fire_lit = true
		what = "the fire relights"
	else:
		food_store += 3
		what = "fish fill the nets"
	for v in _witnesses(centre):
		v.miracle_until_tick = tick + int(cfg.miracle_witness_seconds * 60.0)
		_queue_learn(v, 1.0, 1.0, "a small miracle")
	_push_event(EV_MIRACLE, -1, 0, centre.x, centre.y, "Day %d - %s. Faith stirs." % [day, what])

func _great_miracle(c: Command) -> void:
	var centre: Vector2 = _centre_for(c)
	altar_active_until_tick = tick + 600
	var what: String = ""
	if god.fever_active(tick) and _valid_villager(god.fever_villager):
		var fv: Villager = villagers[god.fever_villager]
		fv.feverish = false
		god.fever_villager = -1; god.fever_until_tick = -1
		what = "%s's fever breaks" % fv.name
	elif not wolves.is_empty():
		var w: Wolf = wolves[0]
		wolves.remove_at(0)
		w.alive = false
		what = "a wolf dies at the treeline"
	else:
		food_store += 5
		what = "food appears at the altar"
	for v in _witnesses(centre):
		v.miracle_until_tick = tick + int(cfg.miracle_witness_seconds * 60.0)
		_queue_learn(v, 1.0, 2.0, "a great miracle")
	_push_event(EV_MIRACLE, -1, 1, centre.x, centre.y, "Day %d - %s." % [day, what])

func _punish(c: Command) -> void:
	var centre: Vector2 = _centre_for(c)
	var what: String = ""
	if not god.blighted(tick):
		god.blight_until_tick = tick + int(cfg.punish_seconds * 60.0)
		for bt in world.berry_tiles:
			world.berry_full[World.idx_of(bt.x, bt.y)] = 0
			world.berry_regrow_tick[World.idx_of(bt.x, bt.y)] = tick + int(cfg.berry_regrow_seconds * 60.0)
		what = "blight takes the berries"
	elif not god.well_dry(tick):
		god.well_dry_until_tick = tick + int(cfg.punish_seconds * 60.0)
		what = "the well runs dry"
	elif _valid_villager(c.target):
		var tv: Villager = villagers[c.target]
		tv.health -= 15.0
		hurt_totals[4] += 15.0
		tv.last_hurt_code = 4
		tv.fear = clampf(tv.fear + 25.0, 0.0, 100.0)
		what = "%s is wounded" % tv.name
	else:
		food_store = maxi(0, food_store - 2)
		what = "stored food spoils"
	for v in _witnesses(centre):
		_queue_learn(v, 0.0, 1.0, "a punishment")
	_push_event(EV_PUNISH, -1, -1, centre.x, centre.y, "Day %d - %s." % [day, what])

func _queue_learn(v: Villager, target: float, strength: float, label: String) -> void:
	if v.has_pending_learn and v.pending_strength >= strength:
		return
	v.has_pending_learn = true
	v.pending_target = target
	v.pending_strength = strength
	v.pending_label = label
	v.copy_features_into(v.pending_x)

# ---------------------------------------------------------------- events
func _push_event(kind: int, a: int, b: int, x: float, y: float, text: String) -> void:
	var i: int = ev_head
	ev_kind[i] = kind; ev_a[i] = a; ev_b[i] = b; ev_x[i] = x; ev_y[i] = y; ev_text[i] = text
	ev_head = (ev_head + 1) % EV_CAP
	ev_count = mini(ev_count + 1, EV_CAP)

func event_at_back(steps_back: int) -> int:
	if ev_count == 0:
		return -1
	return (ev_head - 1 - steps_back + EV_CAP * 2) % EV_CAP

func recent_log_lines(count: int) -> Array[String]:
	var out: Array[String] = []
	var n: int = mini(count, ev_count)
	for s in range(n):
		var i: int = event_at_back(s)
		if i >= 0 and ev_text[i].length() > 0:
			out.append(ev_text[i])
	out.reverse()
	return out

# ---------------------------------------------------------------- main step
func step() -> void:
	if state != STATE_RUNNING:
		return
	_resolve_pending_omen_flags()
	_process_commands()
	tick += 1
	day_time += 1.0 / 60.0
	god.presence = minf(cfg.presence_max, god.presence + cfg.presence_per_second / 60.0)
	if day_time >= cfg.day_seconds:
		day_time -= cfg.day_seconds
		day += 1
		if day > cfg.total_days:
			_finish_run()
			return
		_on_new_day()
	_build_grid()
	_maybe_spawn_wolves()
	for v in villagers:
		if v.alive:
			_update_villager(v)
	_update_wolves()
	_regrow_berries()
	_resolve_dream()
	_update_mean_faith()
	_check_end_conditions()

func _resolve_pending_omen_flags() -> void:
	# Omen outcome is decided at cast time; store it on each witness by reusing
	# omen_last_value sentinel: pending witnesses resolve here at their tick.
	for v in villagers:
		if v.omen_pending and tick >= v.omen_resolve_tick:
			var failed: bool = _omen_will_fail(v)
			v.omen_pending = false
			v.omen_last_value = 0.0 if failed else 1.0
			_queue_learn_with_snapshot(v, 0.0 if failed else 1.0, 1.0,
				"an omen failed" if failed else "an omen came true", v.omen_snapshot)
			_push_event(EV_OMEN, v.id, 0 if failed else 1, v.pos.x, v.pos.y,
				"Day %d - %s's omen %s." % [day, v.name, "failed" if failed else "came true"])

var _omen_outcome_by_tick: Dictionary = {}

func _omen_will_fail(_v: Villager) -> bool:
	# Outcome recorded at cast time keyed by resolve tick (all hearers share it).
	if _omen_outcome_by_tick.has(_v.omen_resolve_tick):
		return bool(_omen_outcome_by_tick[_v.omen_resolve_tick])
	return false

func _queue_learn_with_snapshot(v: Villager, target: float, strength: float, label: String, snapshot: PackedFloat32Array) -> void:
	if v.has_pending_learn and v.pending_strength >= strength:
		return
	v.has_pending_learn = true
	v.pending_target = target; v.pending_strength = strength; v.pending_label = label
	for i in range(8):
		v.pending_x[i] = snapshot[i]

## Once a day, two nearby healthy adults may have a child. Deterministic:
## the roll comes from the sim Rng and the name from the seeded pool order.
func _maybe_birth() -> void:
	if villagers.size() >= MAX_VILLAGERS:
		return
	var adults: Array[Villager] = []
	for v in villagers:
		if v.alive and not v.is_child() and v.health > 55.0 and v.satiety > 40.0:
			adults.append(v)
	if adults.size() < 2:
		return
	for i in range(adults.size()):
		for j in range(i + 1, adults.size()):
			var a: Villager = adults[i]
			var b: Villager = adults[j]
			if a.pos.distance_to(b.pos) > 3.0:
				continue
			if not rng.chance(0.19):
				continue
			_spawn_child(a, b)
			return

func _spawn_child(a: Villager, b: Villager) -> void:
	var c: Villager = Villager.new()
	c.id = villagers.size()
	c.name = CHILD_NAMES[child_name_idx % CHILD_NAMES.size()]
	child_name_idx += 1
	c.generation = maxi(a.generation, b.generation) + 1
	c.child_of = a.id
	c.age_days = 0.0
	c.neuron.init_random(rng, cfg)
	c.charisma = rng.randf_range(0.2, 0.6)
	c.last_speaker_charisma = c.charisma
	c.satiety = 80.0
	c.warmth = 75.0
	c.energy = 90.0
	c.fear = clampf((a.fear + b.fear) * 0.25, 0.0, 40.0)
	var spot: Vector2i = world.adjacent_passable(Vector2(a.pos + b.pos) * 0.5)
	c.pos = Vector2(spot) + Vector2(0.5, 0.5)
	c.home_tile = world.adjacent_passable(HOME_PLOTS[(c.id) % HOME_PLOTS.size()])
	c.next_decide_tick = tick + 30
	Systems.compute_features(c, villagers, tick, grid_head, grid_next, 8)
	c.faith = c.neuron.forward(c.features)
	villagers.append(c)
	grid_next.resize(villagers.size())
	alive_count += 1
	births_total += 1
	_push_event(EV_LOG, c.id, -1, c.pos.x, c.pos.y,
		"Day %d - %s and %s have a child: %s." % [day, a.name, b.name, c.name])

func _on_new_day() -> void:
	wolves.clear()
	night_spawned_day = -1
	for v in villagers:
		v.age_days += 1.0
	_maybe_birth()
	# Seeded dawn rolls: rain, then fever.
	if rng.chance(cfg.rain_chance_per_day):
		god.rain_until_tick = tick + int(cfg.rain_seconds * 60.0)
		fire_lit = false
		_push_event(EV_LOG, -1, -1, world.fire_tile.x, world.fire_tile.y, "Day %d - Rain. The fire drowns." % day)
	if rng.chance(cfg.fever_chance_per_day):
		var alive_list: Array[Villager] = []
		for v in villagers:
			if v.alive:
				alive_list.append(v)
		if not alive_list.is_empty():
			var fv: Villager = alive_list[rng.pick_index(alive_list.size())]
			fv.feverish = true
			god.fever_villager = fv.id
			god.fever_until_tick = tick + int(cfg.fever_seconds * 60.0)
			_push_event(EV_LOG, fv.id, -1, fv.pos.x, fv.pos.y, "Day %d - %s burns with fever." % [day, fv.name])

func _resolve_dream() -> void:
	if god.dream_villager >= 0 and tick >= god.dream_resolve_tick:
		var v: Villager = villagers[god.dream_villager]
		god.dream_villager = -1
		if v.alive:
			v.charisma = 1.0
			v.last_speaker_charisma = 1.0
			_queue_learn(v, 1.0, 0.5, "a dream")
			v.add_event("dreamed of you")

func _build_grid() -> void:
	for i in range(48):
		grid_head[i] = -1
	if grid_next.size() != villagers.size():
		grid_next.resize(villagers.size())
	for v in villagers:
		var cx: int = clampi(int(v.pos.x) / 5, 0, 7)
		var cy: int = clampi(int(v.pos.y) / 5, 0, 5)
		var cell: int = cy * 8 + cx
		grid_next[v.id] = grid_head[cell]
		grid_head[cell] = v.id

func _maybe_spawn_wolves() -> void:
	if not is_night() or night_spawned_day == day:
		return
	night_spawned_day = day
	var count: int = 1
	if day >= 5 and rng.chance(0.25):
		count += 1
	if day > 10 and rng.chance(0.3):
		count += 1
	count = mini(count, 3)
	for i in range(count):
		var w: Wolf = Wolf.new()
		var sp: Vector2i = world.wolf_spawns[rng.pick_index(world.wolf_spawns.size())] if not world.wolf_spawns.is_empty() else Vector2i(20, 1)
		w.pos = Vector2(sp) + Vector2(0.5, 0.5)
		wolves.append(w)
	_push_event(EV_LOG, -1, -1, 20, 1, "Day %d - %s howl in the north." % [day, count])
	# howl event kind reuse EV_LOG; view plays sound on EV_BITE/LOG text match is avoided.

func _regrow_berries() -> void:
	if tick % 30 != 0:
		return
	for bt in world.berry_tiles:
		var i: int = World.idx_of(bt.x, bt.y)
		if world.berry_full[i] == 0 and world.berry_regrow_tick[i] >= 0 and tick >= world.berry_regrow_tick[i]:
			world.berry_full[i] = 1
			world.berry_regrow_tick[i] = -1

func _update_mean_faith() -> void:
	var sum: float = 0.0
	for v in villagers:
		if v.alive:
			sum += v.faith
	mean_faith = sum / float(maxi(alive_count, 1))

func _check_end_conditions() -> void:
	alive_count = 0
	for v in villagers:
		if v.alive:
			alive_count += 1
	if alive_count < 2:
		state = STATE_LOST
		end_reason = "Fewer than two villagers remain."
		return
	if day > 1 and alive_count > 0 and mean_faith < 0.05:
		state = STATE_LOST
		end_reason = "Mean faith fell below 0.05 after day 1."

func _finish_run() -> void:
	var believers: int = 0
	for v in villagers:
		if v.alive and v.faith > 0.5:
			believers += 1
	if alive_count >= 4 and believers >= 4:
		state = STATE_WON
		end_reason = "On day 20, %d villagers still believed." % believers
	else:
		state = STATE_LOST
		end_reason = "Day 20 ended with %d believers (need 4 of at least 4 alive)." % believers

# ---------------------------------------------------------------- villagers
func _nearest_wolf_dist(v: Villager) -> float:
	var best: float = 1e9
	for w in wolves:
		best = minf(best, v.pos.distance_to(w.pos))
	return best

func _corpse_near(v: Villager, radius: float) -> Villager:
	for o in villagers:
		if not o.alive and o.pos.distance_to(v.pos) <= radius:
			return o
	return null

func _is_protected(v: Villager) -> bool:
	# A roofed house of one's own is shelter.
	if v.home_stage >= 3 and v.pos.distance_to(Vector2(v.home_tile) + Vector2(0.5, 0.5)) <= 1.6:
		return true
	if shelter_stage >= 3 and v.pos.distance_to(Vector2(world.shelter_tile) + Vector2(0.5, 0.5)) <= 1.5:
		return true
	if fire_lit and v.pos.distance_to(Vector2(world.fire_tile) + Vector2(0.5, 0.5)) <= 3.0:
		return true
	return false

func _update_villager(v: Villager) -> void:
	var dt: float = 1.0 / 60.0
	var night: bool = is_night()
	# --- needs
	var sleeping: bool = v.action == Villager.ACT_SLEEP
	v.satiety = clampf(v.satiety - cfg.satiety_decay * dt, 0.0, 100.0)
	if not sleeping:
		v.energy = clampf(v.energy - cfg.energy_decay_awake * dt, 0.0, 100.0)
	if night and not _is_protected(v) and v.action != Villager.ACT_WARM:
		v.warmth = clampf(v.warmth - cfg.warmth_decay_night * dt, 0.0, 100.0)
	if god.is_raining(tick) and v.action != Villager.ACT_SLEEP:
		v.warmth = clampf(v.warmth - 0.5 * dt, 0.0, 100.0)
	var wolf_d: float = _nearest_wolf_dist(v)
	var corpse: Villager = _corpse_near(v, 6.0)
	if wolf_d <= 3.0:
		v.fear = clampf(v.fear + 16.0 * dt, 0.0, 100.0)
	elif wolf_d <= 6.0:
		v.fear = clampf(v.fear + 8.0 * dt, 0.0, 100.0)
	elif corpse != null and tick - corpse.death_tick < 600:
		# A fresh corpse terrifies (+2/s for 10 s).
		v.fear = clampf(v.fear + 2.0 * dt, 0.0, 100.0)
	elif corpse != null and v.fear < 35.0:
		# An old corpse is a sad landmark: unease settles at 35, it does not pin
		# fear at 100 forever (that made prayer unbeatable and starved the altar).
		v.fear = clampf(v.fear + 0.3 * dt, 0.0, 100.0)
	else:
		var comforted: bool = _is_being_comforted(v)
		v.fear = clampf(v.fear - cfg.fear_decay_safe * (2.0 if comforted else 1.0) * dt, 0.0, 100.0)
	if v.satiety <= 0.0:
		v.health -= cfg.starve_health_per_second * dt
		hurt_totals[1] += cfg.starve_health_per_second * dt
		v.last_hurt_code = 1
	if v.warmth <= 0.0:
		v.health -= cfg.starve_health_per_second * dt
		hurt_totals[2] += cfg.starve_health_per_second * dt
		v.last_hurt_code = 2
	v.feverish = god.fever_active(tick) and god.fever_villager == v.id
	if v.feverish:
		v.health -= 0.3 * dt
		hurt_totals[3] += 0.3 * dt
		v.last_hurt_code = 3
		v.energy = clampf(v.energy - 0.8 * dt, 0.0, 100.0)
	if v.health <= 0.0:
		_kill_villager(v)
		return
	# --- decide / act
	if wolf_d <= 6.0 and v.action != Villager.ACT_FLEE:
		choose_action(v)
	elif tick >= v.next_decide_tick:
		choose_action(v)
	_execute_action(v, dt, wolf_d, corpse)
	# --- features + faith + learning
	Systems.compute_features(v, villagers, tick, grid_head, grid_next, 8)
	v.faith = v.neuron.forward(v.features)
	if v.has_pending_learn and tick >= v.next_learn_tick:
		v.neuron.learn(v.pending_target, cfg.learning_rate * v.pending_strength, v.pending_x, cfg.weight_clamp)
		v.last_learn_tick = tick
		v.last_learn_delta = v.neuron.last_delta
		v.next_learn_tick = tick + int(cfg.learn_cooldown_seconds * 60.0)
		v.add_event("%s (faith %.2f)" % [v.pending_label, v.neuron.y])
		_push_event(EV_LEARN, v.id, -1, v.pos.x, v.pos.y,
			"Day %d - %s learned from %s. Faith %+.2f" % [day, v.name, v.pending_label, v.neuron.last_delta])
		v.has_pending_learn = false
		v.pending_strength = 0.0
		v.faith = v.neuron.forward(v.features)

func _is_being_comforted(v: Villager) -> bool:
	for o in villagers:
		if o.alive and o.id != v.id and o.action == Villager.ACT_COMFORT and o.target_villager == v.id:
			return true
	return false

func _kill_villager(v: Villager) -> void:
	v.alive = false
	v.death_tick = tick
	v.health = 0.0
	v.action = Villager.ACT_IDLE
	v.path.clear()
	for o in villagers:
		if o.alive and o.pos.distance_to(v.pos) <= 10.0:
			o.fear = clampf(o.fear + 20.0, 0.0, 100.0)
			o.add_event("saw %s die" % v.name)
			if o.action == Villager.ACT_PRAY:
				_queue_learn(o, 0.0, 1.0, "a death after praying")
	_push_event(EV_DEATH, v.id, -1, v.pos.x, v.pos.y, "Day %d - %s has died." % [day, v.name])
	alive_count = maxi(0, alive_count - 1)

func choose_action(v: Villager) -> int:
	v.next_decide_tick = tick + int(cfg.decision_seconds * 60.0)
	var hunger: float = clampf((100.0 - v.satiety) / 100.0, 0.0, 1.0)
	var cold: float = clampf((100.0 - v.warmth) / 100.0, 0.0, 1.0)
	var tired: float = clampf((100.0 - v.energy) / 100.0, 0.0, 1.0)
	var fear_n: float = clampf(v.fear / 100.0, 0.0, 1.0)
	var y: float = v.faith
	Systems.compute_features(v, villagers, tick, grid_head, grid_next, 8)
	var loneliness: float = v.features[6]
	var night: bool = is_night()
	var scores: Dictionary = {}
	var target_tiles: Dictionary = {}
	var target_vs: Dictionary = {}
	scores[Villager.ACT_EAT] = hunger * hunger if food_store > 0 else -1.0
	# The spec gives eat no location (unlike drink/warm/pray): a stored berry
	# can be eaten anywhere. (Sending starving villagers trekking to the fire
	# first made them bleed health at satiety 0 on every trip.)
	target_tiles[Villager.ACT_EAT] = v.tile()
	var drink_target: Vector2i = world.adjacent_passable(world.well_tile) if not god.well_dry(tick) else _nearest_river_bank(v)
	scores[Villager.ACT_DRINK] = 0.4 * hunger + 0.2 * cold
	target_tiles[Villager.ACT_DRINK] = drink_target
	scores[Villager.ACT_SLEEP] = tired * (1.2 if night else 0.3)
	# Sleep at home once it has a roof; otherwise beside the fire.
	target_tiles[Villager.ACT_SLEEP] = v.home_tile if v.home_stage >= 2 else world.adjacent_passable(world.fire_tile)
	scores[Villager.ACT_WARM] = cold if fire_lit else -1.0
	target_tiles[Villager.ACT_WARM] = world.adjacent_passable(world.fire_tile)
	var gather_tile: Vector2i = _nearest_gather_tile(v, hunger)
	scores[Villager.ACT_GATHER] = (0.8 * hunger + 0.2) if gather_tile.x >= 0 else -1.0
	target_tiles[Villager.ACT_GATHER] = gather_tile
	# Each villager raises their OWN home, in three stages, from stored wood.
	# Children stay with their parents instead of building.
	scores[Villager.ACT_BUILD] = (0.6 * fear_n + 0.4 * cold + 0.38) * (1.0 - y) \
		if (not v.is_child() and v.home_stage < 3 and wood_store >= cfg.shelter_wood_per_stage) else -1.0
	target_tiles[Villager.ACT_BUILD] = v.home_tile
	scores[Villager.ACT_PRAY] = 1.6 * y * y + 0.5 * y * fear_n
	target_tiles[Villager.ACT_PRAY] = world.adjacent_passable(world.altar_tile)
	scores[Villager.ACT_OFFER] = y * y * (1.0 - 0.5 * hunger) if food_store > 0 else -1.0
	target_tiles[Villager.ACT_OFFER] = world.adjacent_passable(world.altar_tile)
	var hi: Villager = _highest_faith_other(v)
	scores[Villager.ACT_FOLLOW] = 0.8 * y * loneliness if hi != null else -1.0
	if hi != null:
		target_vs[Villager.ACT_FOLLOW] = hi.id
		target_tiles[Villager.ACT_FOLLOW] = hi.tile()
	var near_other: Villager = _nearest_other(v, 4.0)
	scores[Villager.ACT_COMFORT] = 0.5 * loneliness if near_other != null else -1.0
	if near_other != null:
		target_vs[Villager.ACT_COMFORT] = near_other.id
		target_tiles[Villager.ACT_COMFORT] = near_other.tile()
	var corpse: Villager = _corpse_near(v, 8.0)
	scores[Villager.ACT_MOURN] = 0.7 * fear_n if corpse != null else -1.0
	if corpse != null:
		target_tiles[Villager.ACT_MOURN] = corpse.tile()
	var wolf_d: float = _nearest_wolf_dist(v)
	scores[Villager.ACT_FLEE] = (2.0 * fear_n * (1.0 - 0.6 * y) + 0.3) if wolf_d <= 6.0 else 0.0
	target_tiles[Villager.ACT_FLEE] = world.adjacent_passable(world.shelter_tile) if shelter_stage > 0 else world.adjacent_passable(world.fire_tile)
	var best_action: int = Villager.ACT_IDLE
	var best_score: float = 0.0
	for a in range(12):
		var s: float = float(scores.get(a, -1.0)) + rng.randf() * 0.05
		if s > best_score:
			best_score = s
			best_action = a
	var continuing: bool = best_action == v.action
	v.action = best_action
	if best_action == Villager.ACT_EAT:
		v.path.clear()
		v.path_idx = 0
	v.target_villager = int(target_vs.get(best_action, -1))
	v.target_tile = target_tiles.get(best_action, v.tile())
	if not continuing:
		# A re-decision that keeps the same action must not reset timed work
		# (gather takes 1.5 s = one decision cycle and would never finish).
		v.gather_accum = 0.0
		v.build_accum = 0.0
		v.pray_accum = 0.0
	_request_path(v, v.target_tile)
	return best_action

func _highest_faith_other(v: Villager) -> Villager:
	var best: Villager = null
	var best_y: float = -1.0
	for o in villagers:
		if o.alive and o.id != v.id and o.faith > best_y:
			best_y = o.faith; best = o
	return best

func _nearest_other(v: Villager, radius: float) -> Villager:
	var best: Villager = null
	var best_d: float = radius
	for o in villagers:
		if o.alive and o.id != v.id:
			var d: float = v.pos.distance_to(o.pos)
			if d <= best_d:
				best_d = d; best = o
	return best

func _nearest_river_bank(v: Villager) -> Vector2i:
	var best: Vector2i = Vector2i(-1, -1)
	var best_d: float = 1e9
	for t in world.river_bank_tiles:
		var d: float = v.pos.distance_to(Vector2(t) + Vector2(0.5, 0.5))
		if d < best_d:
			best_d = d; best = t
	return best if best.x >= 0 else v.tile()

func _nearest_gather_tile(v: Villager, hunger: float) -> Vector2i:
	# Hungry villagers work the berry bushes; fed ones may cut wood for building.
	# (Target choice within the gather action; the action score is unchanged.)
	var best_berry: Vector2i = Vector2i(-1, -1)
	var best_berry_d: float = 1e9
	if not god.blighted(tick):
		for bt in world.berry_tiles:
			if world.berry_full[World.idx_of(bt.x, bt.y)] == 1:
				var d: float = v.pos.distance_to(Vector2(bt) + Vector2(0.5, 0.5))
				if d < best_berry_d:
					best_berry_d = d; best_berry = bt
	if hunger > 0.4 and best_berry.x >= 0:
		return best_berry
	var best: Vector2i = best_berry
	var best_d: float = best_berry_d
	for tt in world.tree_tiles:
		var adj: Vector2i = world.adjacent_passable(tt)
		var d2: float = v.pos.distance_to(Vector2(adj) + Vector2(0.5, 0.5))
		if d2 < best_d:
			best_d = d2; best = adj
	return best

func _request_path(v: Villager, goal: Vector2i) -> bool:
	if tick < v.next_path_tick:
		return false
	v.next_path_tick = tick + int(cfg.path_cooldown_seconds * 60.0)
	var ok: bool = world.find_path(v.tile(), goal, v.path, false, cfg.bfs_max_nodes)
	v.path_idx = 0
	return ok

func _at_tile(v: Villager, t: Vector2i, tol: float = 1.2) -> bool:
	return v.pos.distance_to(Vector2(t) + Vector2(0.5, 0.5)) <= tol

func _move_along(v: Villager, dt: float, speed: float) -> void:
	v.moving = false
	if v.path_idx >= v.path.size():
		return
	var goal: Vector2i = v.path[v.path_idx]
	var gp: Vector2 = Vector2(goal) + Vector2(0.5, 0.5)
	var delta: Vector2 = gp - v.pos
	if delta.length() < 0.18:
		v.path_idx += 1
		return
	var dir: Vector2 = delta.normalized()
	v.pos += dir * speed * dt
	v.moving = true
	v.facing_right = dir.x >= 0.0
	v.anim_time += dt

func _execute_action(v: Villager, dt: float, _wolf_d: float, corpse: Villager) -> void:
	var speed: float = cfg.flee_speed if v.action == Villager.ACT_FLEE else cfg.walk_speed
	if v.is_child():
		speed *= 0.55
	# Dynamic follow/comfort targets track their villager.
	if v.action == Villager.ACT_FOLLOW and _valid_villager(v.target_villager):
		var tv: Villager = villagers[v.target_villager]
		if tv.tile() != v.target_tile:
			v.target_tile = tv.tile()
			_request_path(v, v.target_tile)
	if v.action == Villager.ACT_COMFORT and _valid_villager(v.target_villager):
		v.target_tile = villagers[v.target_villager].tile()
	_move_along(v, dt, speed)
	var at: bool = _at_tile(v, v.target_tile)
	match v.action:
		Villager.ACT_EAT:
			if at and tick >= v.act_ready_tick and food_store > 0:
				food_store -= 1
				v.satiety = clampf(v.satiety + cfg.eat_satiety, 0.0, 100.0)
				v.act_ready_tick = tick + 90
				v.next_decide_tick = tick
		Villager.ACT_DRINK:
			if at and tick >= v.act_ready_tick:
				v.satiety = clampf(v.satiety + cfg.drink_satiety, 0.0, 100.0)
				v.act_ready_tick = tick + 90
				v.next_decide_tick = tick
		Villager.ACT_SLEEP:
			if at:
				v.energy = clampf(v.energy + cfg.sleep_energy_per_second * dt, 0.0, 100.0)
				if v.energy >= 100.0:
					v.next_decide_tick = tick
		Villager.ACT_WARM:
			if fire_lit and v.pos.distance_to(Vector2(world.fire_tile) + Vector2(0.5, 0.5)) <= 2.0:
				v.warmth = clampf(v.warmth + cfg.warm_per_second * dt, 0.0, 100.0)
		Villager.ACT_GATHER:
			if at:
				v.gather_accum += dt
				if v.gather_accum >= 1.5:
					v.gather_accum = 0.0
					_gather_yield(v)
					v.next_decide_tick = tick
		Villager.ACT_BUILD:
			if at and v.home_stage < 3 and wood_store >= cfg.shelter_wood_per_stage:
				v.build_accum += dt
				if v.build_accum >= 2.0:
					v.build_accum = 0.0
					wood_store -= cfg.shelter_wood_per_stage
					v.home_stage += 1
					home_built_total += 1
					var what: String = ["", "frame", "walls", "roof"][v.home_stage]
					_push_event(EV_LOG, v.id, v.home_stage, float(v.home_tile.x), float(v.home_tile.y),
						"Day %d - %s raises the %s of their house." % [day, v.name, what])
					v.add_event("raised the %s" % what)
					v.next_decide_tick = tick
		Villager.ACT_PRAY:
			if _at_tile(v, world.adjacent_passable(world.altar_tile), 1.6):
				v.pray_accum += dt
				_broadcast_speaker(v)
				if v.pray_accum >= cfg.pray_presence_seconds:
					v.pray_accum = 0.0
					if v.faith > 0.5:
						god.presence = minf(cfg.presence_max, god.presence + 1.0)
		Villager.ACT_OFFER:
			if at and tick >= v.act_ready_tick and food_store > 0:
				food_store -= 1
				god.presence = minf(cfg.presence_max, god.presence + 1.0)
				v.act_ready_tick = tick + 90
				v.next_decide_tick = tick
		Villager.ACT_COMFORT:
			if _valid_villager(v.target_villager):
				villagers[v.target_villager].last_speaker_charisma = v.charisma
		Villager.ACT_MOURN:
			if corpse != null and tick >= v.mourn_learn_tick:
				v.mourn_learn_tick = tick + 600
				for o in villagers:
					if o.alive and o.id != v.id and o.pos.distance_to(v.pos) <= 6.0:
						_queue_learn(o, 1.0, 0.5, "shared mourning")
		Villager.ACT_FLEE:
			pass
		_:
			pass

func _broadcast_speaker(v: Villager) -> void:
	for o in villagers:
		if o.alive and o.id != v.id and o.pos.distance_to(v.pos) <= 6.0:
			o.last_speaker_charisma = v.charisma

func _gather_yield(v: Villager) -> void:
	var t: Vector2i = v.tile()
	var i: int = World.idx_of(t.x, t.y)
	if world.berry_tiles.has(t) and world.berry_full[i] == 1 and not god.blighted(tick):
		world.berry_full[i] = 0
		world.berry_regrow_tick[i] = tick + int(cfg.berry_regrow_seconds * 60.0)
		food_store += 1
	elif world.berry_tiles.has(t):
		pass  # emptied bush: the next decision will pick a new target
	else:
		# Gather targets beside trees resolve to wood (trees are not depleted).
		wood_store += 1

# ---------------------------------------------------------------- wolves
func _update_wolves() -> void:
	if not is_night():
		return
	var fire_pos: Vector2 = Vector2(world.fire_tile) + Vector2(0.5, 0.5)
	for w in wolves:
		if not w.alive:
			continue
		w.anim_time += 1.0 / 60.0
		var target: Villager = _wolf_target(w)
		if fire_lit and w.pos.distance_to(fire_pos) <= 3.0:
			var away: Vector2 = (w.pos - fire_pos)
			if away.length() > 0.01:
				w.pos += away.normalized() * cfg.wolf_speed * (1.0 / 60.0)
			continue
		if target == null:
			continue
		if tick >= w.next_path_tick:
			w.next_path_tick = tick + 30 + (wolves.find(w) * 7)
			world.find_path(w.tile(), target.tile(), w.path, true, cfg.bfs_max_nodes)
			w.path_idx = 0
		if w.path_idx < w.path.size():
			var gp: Vector2 = Vector2(w.path[w.path_idx]) + Vector2(0.5, 0.5)
			var delta: Vector2 = gp - w.pos
			if delta.length() < 0.18:
				w.path_idx += 1
			else:
				w.pos += delta.normalized() * cfg.wolf_speed * (1.0 / 60.0)
		if w.pos.distance_to(target.pos) <= 0.9 and tick >= w.bite_ready_tick:
			w.bite_ready_tick = tick + int(cfg.wolf_bite_cooldown_seconds * 60.0)
			target.health -= cfg.wolf_damage
			hurt_totals[0] += cfg.wolf_damage
			target.last_hurt_code = 0
			target.fear = clampf(target.fear + 30.0, 0.0, 100.0)
			if target.action == Villager.ACT_PRAY:
				_queue_learn(target, 1.0, 1.0, "surviving an attack while praying")
			_push_event(EV_BITE, target.id, -1, target.pos.x, target.pos.y,
				"Day %d - A wolf bites %s!" % [day, target.name])
			if target.health <= 0.0 and target.alive:
				_kill_villager(target)

func _wolf_target(w: Wolf) -> Villager:
	var best: Villager = null
	var best_d: float = 1e9
	for v in villagers:
		if not v.alive or _is_protected(v):
			continue
		var d: float = w.pos.distance_to(v.pos)
		if d < best_d:
			best_d = d; best = v
	return best

# ---------------------------------------------------------------- hash
func state_hash() -> int:
	var h: int = 2166136261
	var vals: Array[int] = [tick, day, int(god.presence * 100.0), food_store, wood_store, shelter_stage]
	for val in vals:
		h = ((h ^ (val & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
	for v in villagers:
		var mix: Array[int] = [int(v.pos.x * 100.0), int(v.pos.y * 100.0), int(v.satiety * 10.0),
			int(v.warmth * 10.0), int(v.energy * 10.0), int(v.fear * 10.0), int(v.health * 10.0),
			int(v.neuron.b * 10000.0)]
		for val in mix:
			h = ((h ^ (val & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
		for i in range(8):
			var wq: int = int(v.neuron.w[i] * 10000.0) & 0xFFFFFFFF
			h = ((h ^ wq) * 16777619) & 0xFFFFFFFF
	return h

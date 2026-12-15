class_name Systems
extends RefCounted
## Pure helpers: action scoring, BFS, path following. No node, input or render
## dependency, so they run headless.

static var _visited := PackedByteArray()
static var _prev := PackedInt32Array()
static var _queue := PackedInt32Array()


static func _ensure_buffers(world: World, max_nodes: int) -> void:
	var size: int = world.w * world.h
	if _visited.size() != size:
		_visited.resize(size)
		_prev.resize(size)
	if _queue.size() < max_nodes:
		_queue.resize(max_nodes)


static func bfs(world: World, from: Vector2i, to: Vector2i, max_nodes: int) -> PackedInt32Array:
	var empty := PackedInt32Array()
	if from == to or not world.is_walkable(to) or not world.is_walkable(from):
		return empty
	_ensure_buffers(world, max_nodes)
	_visited.fill(0)
	_prev.fill(-1)
	var w: int = world.w
	var start: int = world.index(from)
	var goal: int = world.index(to)
	var head: int = 0
	var tail: int = 0
	_queue[tail] = start
	tail += 1
	_visited[start] = 1
	var expanded: int = 0
	var found := false
	while head < tail:
		var cur: int = _queue[head]
		head += 1
		expanded += 1
		if cur == goal:
			found = true
			break
		if expanded > max_nodes:
			break
		var cx: int = cur % w
		var cy: int = cur / w
		for d in 4:
			var nx: int = cx
			var ny: int = cy
			match d:
				0: nx += 1
				1: nx -= 1
				2: ny += 1
				3: ny -= 1
			if nx < 0 or ny < 0 or nx >= world.w or ny >= world.h:
				continue
			var ni: int = nx + ny * w
			if _visited[ni] == 1 or world.blocked[ni] == 1:
				continue
			_visited[ni] = 1
			_prev[ni] = cur
			if tail >= _queue.size():
				break
			_queue[tail] = ni
			tail += 1
	if not found:
		return empty
	var rev := PackedInt32Array()
	var c: int = goal
	while c != start and c >= 0:
		rev.append(c)
		c = _prev[c]
	var out := PackedInt32Array()
	out.resize(rev.size())
	for i in rev.size():
		out[i] = rev[rev.size() - 1 - i]
	return out


static func score(cfg: Config, v: Villager, world: World, is_night: bool, wolf_near: bool,
		shelter_stage: int) -> float:
	var hunger := v.hunger01()
	var cold := v.cold01()
	var tired := v.tired01()
	var fear := v.fear01()
	var y := v.faith
	match v.action_candidate:
		Defs.Action.EAT:
			if world.store_berries <= 0:
				return 0.0
			# the body insists below a threshold; above it, faith can outvote food
			var sc := hunger * hunger
			if v.satiety < cfg.eat_urgency_below:
				sc += cfg.eat_urgency_bonus
			return sc
		Defs.Action.DRINK:
			return 0.4 * hunger + 0.2 * cold
		Defs.Action.SLEEP:
			return tired * (1.2 if is_night else 0.3)
		Defs.Action.WARM:
			return cold if world.fire_lit else 0.0
		Defs.Action.GATHER:
			if world.ready_bush().x < 0 and world.trees.is_empty():
				return 0.0
			var want_berries := world.store_berries < cfg.gather_min_berries
			var want_wood := world.store_wood < cfg.gather_min_wood and shelter_stage < cfg.shelter_stages
			if not want_berries and not want_wood:
				return 0.0
			return 0.8 * hunger + 0.2
		Defs.Action.BUILD:
			if shelter_stage >= cfg.shelter_stages or world.store_wood < cfg.build_wood_cost:
				return 0.0
			if shelter_stage == cfg.shelter_stages - 1 and world.store_stone < cfg.shelter_stone_cost:
				return 0.0
			return (0.6 * fear + 0.4 * cold) * (1.0 - y)
		Defs.Action.PRAY:
			return 1.6 * y * y + 0.5 * y * fear
		Defs.Action.OFFER:
			if world.store_berries <= 0:
				return 0.0
			return y * y * (1.0 - 0.5 * hunger)
		Defs.Action.FOLLOW:
			if v.neighbours <= 0 or v.loneliness <= 0.05:
				return 0.0
			return 0.8 * y * v.loneliness
		Defs.Action.COMFORT:
			if v.neighbours <= 0:
				return 0.0
			return 0.5 * v.loneliness
		Defs.Action.MOURN:
			if not world.corpse_within(v.pos, cfg.mourn_radius):
				return 0.0
			return 0.7 * fear
		Defs.Action.FLEE:
			if not wolf_near:
				return 0.0
			return 2.0 * fear * (1.0 - 0.6 * y) + 0.3
		Defs.Action.HOME:
			if v.home_stage >= cfg.home_stages or world.store_wood < cfg.home_wood_cost:
				return 0.0
			if v.satiety < 30.0:
				return 0.0
			return (0.55 * fear + 0.45 * cold + 0.45) * (1.1 if is_night else 1.0) * (1.0 - 0.4 * y)
		Defs.Action.MINE:
			if world.rocks.is_empty() or world.store_stone >= cfg.shelter_stone_cost:
				return 0.0
			if shelter_stage < cfg.shelter_stages - 1:
				return 0.0
			if v.satiety < 30.0 or v.fear > 60.0:
				return 0.0
			return 0.75
		Defs.Action.IDLE:
			return 0.05
	return 0.0


static func best_action(cfg: Config, v: Villager, world: World, is_night: bool,
		wolf_near: bool, shelter_stage: int, rng: Rng) -> int:
	var best := Defs.Action.IDLE
	var best_score := 0.05
	for a in range(1, 16):
		v.action_candidate = a
		var sc := score(cfg, v, world, is_night, wolf_near, shelter_stage)
		if sc > 0.0:
			sc += rng.next_f() * cfg.action_jitter
		if sc > best_score:
			best_score = sc
			best = a
	v.action_candidate = 0
	return best


static func advance(v: Villager, world: World, speed: float, dt: float) -> void:
	if v.path_i >= v.path.size():
		return
	var target_cell: Vector2i = world.cell_from_index(v.path[v.path_i])
	var tp: Vector2 = world.centre(target_cell)
	var step: float = speed * dt
	if v.pos.distance_to(tp) <= step:
		v.pos = tp
		v.path_i += 1
		v.cell = target_cell
	else:
		v.pos = v.pos.move_toward(tp, step)
		v.cell = world.cell_of(v.pos)

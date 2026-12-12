class_name Systems
extends RefCounted
## Stateless helpers shared by Sim: day phases and the eight neuron features.

const PHASE_DAWN: int = 0
const PHASE_DAY: int = 1
const PHASE_DUSK: int = 2
const PHASE_NIGHT: int = 3

static func phase_of(day_time: float, cfg: Config) -> int:
	if day_time < 5.0:
		return PHASE_DAWN
	if day_time < cfg.dusk_start:
		return PHASE_DAY
	if day_time < cfg.night_start:
		return PHASE_DUSK
	return PHASE_NIGHT

static func is_night(day_time: float, cfg: Config) -> bool:
	return day_time >= cfg.night_start

static func clamp01(v: float) -> float:
	return clampf(v, 0.0, 1.0)

## Fill v.features (0..1). Neighbour queries go through the caller's spatial
## grid when given (grid_head/grid_next over villagers), else brute force
## (identical results for six villagers; grid keeps it O(neighbours)).
static func compute_features(v: Villager, villagers: Array, tick: int, grid_head: PackedInt32Array,
		grid_next: PackedInt32Array, grid_w: int) -> void:
	var fear_n: float = clamp01(v.fear / 100.0)
	var hunger: float = clamp01((100.0 - v.satiety) / 100.0)
	var recent_miracle: float = 1.0 if tick < v.miracle_until_tick else 0.0
	var omen: float = 0.5 if v.omen_pending else v.omen_last_value
	# Highest-faith other (trust source) and peer aggregates within radii.
	var best_other_y: float = 0.0
	var has_other: bool = false
	var peer_sum: float = 0.0
	var peer_count: int = 0
	var near15: int = 0
	# Trust source is global (highest-faith other); peer/loneliness neighbourhoods
	# come from the spatial grid (5-tile cells, 8x6 over the 40x30 world).
	for other in villagers:
		var o: Villager = other
		if o.id == v.id or not o.alive:
			continue
		has_other = true
		if o.faith > best_other_y:
			best_other_y = o.faith
	if grid_head.size() == 48 and villagers.size() == grid_next.size():
		var cell_x: int = clampi(int(v.pos.x) / 5, 0, 7)
		var cell_y: int = clampi(int(v.pos.y) / 5, 0, 5)
		for gy in range(maxi(0, cell_y - 3), mini(6, cell_y + 4)):
			for gx in range(maxi(0, cell_x - 3), mini(8, cell_x + 4)):
				var vi: int = grid_head[gy * grid_w + gx]
				while vi >= 0:
					var o2: Villager = villagers[vi]
					if o2.id != v.id and o2.alive:
						var d2: float = v.pos.distance_to(o2.pos)
						if d2 <= 12.0:
							peer_sum += o2.faith
							peer_count += 1
						if d2 <= 15.0:
							near15 += 1
					vi = grid_next[vi]
	else:
		for other in villagers:
			var o3: Villager = other
			if o3.id == v.id or not o3.alive:
				continue
			var d3: float = v.pos.distance_to(o3.pos)
			if d3 <= 12.0:
				peer_sum += o3.faith
				peer_count += 1
			if d3 <= 15.0:
				near15 += 1
	var peer_faith: float = peer_sum / float(peer_count) if peer_count > 0 else 0.0
	var trust: float = best_other_y if has_other else 0.0
	var loneliness: float = clamp01(1.0 - float(near15) / 3.0)
	v.features[0] = fear_n
	v.features[1] = hunger
	v.features[2] = recent_miracle
	v.features[3] = clamp01(omen)
	v.features[4] = clamp01(peer_faith)
	v.features[5] = clamp01(trust)
	v.features[6] = loneliness
	v.features[7] = clamp01(v.last_speaker_charisma)

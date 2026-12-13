class_name World
extends RefCounted
## The valley: a fixed 40x30 tile map, landmarks, store and weather.

var w: int = 40
var h: int = 30
var tiles: PackedByteArray = PackedByteArray()
var blocked: PackedByteArray = PackedByteArray()

var fire_cell := Vector2i(20, 15)
var well_cell := Vector2i(16, 15)
var altar_cell := Vector2i(24, 15)
var shelter_cell := Vector2i(20, 18)
var obelisk_cell := Vector2i(-1, -1)

var bushes: Array[Vector2i] = []
var bush_ready: PackedByteArray = PackedByteArray()
var bush_timer: PackedFloat32Array = PackedFloat32Array()
var trees: Array[Vector2i] = []
var rocks: Array[Vector2i] = []

var fire_lit: bool = true
var well_dry: bool = false
var shelter_stage: int = 0
var store_berries: int = 6
var store_wood: int = 3
var store_stone: int = 0
var rain: bool = false
var corpses: Array[Vector3] = []   # x, y, tick
var graves: Array[Vector2] = []
var home_cells: Array[Vector2i] = []
var home_stages: PackedByteArray = PackedByteArray()
var home_owner: PackedInt32Array = PackedInt32Array()
var home_last_birth: PackedInt32Array = PackedInt32Array()

var cfg: Config


func _init(config: Config) -> void:
	cfg = config
	w = cfg.map_width
	h = cfg.map_height
	tiles.resize(w * h)
	tiles.fill(Defs.Tile.GRASS)
	blocked.resize(w * h)
	blocked.fill(0)


func generate_chars() -> void:
	# a plain valley for tests, without touching the map file
	for y in h:
		for x in w:
			set_tile(Vector2i(x, y), Defs.Tile.GRASS)
	for x in w:
		set_tile(Vector2i(x, 0), Defs.Tile.TREE)
		set_tile(Vector2i(x, h - 1), Defs.Tile.FOG)
	fire_cell = Vector2i(20, 15)
	well_cell = Vector2i(16, 15)
	altar_cell = Vector2i(24, 15)
	shelter_cell = Vector2i(20, 18)
	set_tile(fire_cell, Defs.Tile.FIRE)
	set_tile(well_cell, Defs.Tile.WELL)
	set_tile(altar_cell, Defs.Tile.ALTAR)
	set_tile(shelter_cell, Defs.Tile.SHELTER)
	store_berries = cfg.start_berries
	store_wood = cfg.start_wood
	store_stone = cfg.start_stone
	rocks.clear()
	for c in [Vector2i(6, 12), Vector2i(7, 12), Vector2i(6, 13)]:
		set_tile(c, Defs.Tile.ROCK)
		rocks.append(c)


func load_map(path: String) -> bool:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("One Neuron: could not open map '%s'; falling back to a generated test valley. Check export include_filter." % path)
		return false
	var rows: PackedStringArray = []
	while not f.eof_reached():
		var line := f.get_line()
		if line.length() > 0:
			rows.append(line.strip_edges())
	f.close()
	if rows.size() < h:
		push_error("One Neuron: map '%s' has %d rows, expected %d; falling back to a generated test valley." % [path, rows.size(), h])
		return false
	bushes.clear()
	trees.clear()
	rocks.clear()
	for y in h:
		var line: String = rows[y] if y < rows.size() else ""
		for x in w:
			var ch := "." if x >= line.length() else line[x]
			var t: int = Defs.Tile.GRASS
			match ch:
				",": t = Defs.Tile.DIRT
				"~": t = Defs.Tile.WATER
				"#": t = Defs.Tile.ROCK
				"T": t = Defs.Tile.TREE
				"b": t = Defs.Tile.BUSH
				"f": t = Defs.Tile.FOG
				"W": t = Defs.Tile.WELL
				"A": t = Defs.Tile.ALTAR
				"F": t = Defs.Tile.FIRE
				"S": t = Defs.Tile.SHELTER
				"O": t = Defs.Tile.OBELISK
			set_tile(Vector2i(x, y), t)
			match t:
				Defs.Tile.BUSH:
					bushes.append(Vector2i(x, y))
				Defs.Tile.TREE:
					trees.append(Vector2i(x, y))
				Defs.Tile.ROCK:
					rocks.append(Vector2i(x, y))
				Defs.Tile.WELL:
					well_cell = Vector2i(x, y)
				Defs.Tile.ALTAR:
					altar_cell = Vector2i(x, y)
				Defs.Tile.FIRE:
					fire_cell = Vector2i(x, y)
				Defs.Tile.SHELTER:
					shelter_cell = Vector2i(x, y)
				Defs.Tile.OBELISK:
					obelisk_cell = Vector2i(x, y)
	bush_ready.resize(bushes.size())
	bush_ready.fill(1)
	bush_timer.resize(bushes.size())
	bush_timer.fill(0.0)
	store_berries = cfg.start_berries
	store_wood = cfg.start_wood
	store_stone = cfg.start_stone
	fire_lit = true
	well_dry = false
	rain = false
	shelter_stage = 0
	return true


func set_tile(cell: Vector2i, t: int) -> void:
	if not in_bounds(cell):
		return
	var i := index(cell)
	tiles[i] = t
	var solid := (t == Defs.Tile.TREE or t == Defs.Tile.ROCK or t == Defs.Tile.WATER
		or t == Defs.Tile.FOG or t == Defs.Tile.BUSH or t == Defs.Tile.OBELISK)
	blocked[i] = 1 if solid else 0


func index(cell: Vector2i) -> int:
	return cell.x + cell.y * w


func cell_from_index(i: int) -> Vector2i:
	return Vector2i(i % w, i / w)


func in_bounds(cell: Vector2i) -> bool:
	return cell.x >= 0 and cell.y >= 0 and cell.x < w and cell.y < h


func tile_at(cell: Vector2i) -> int:
	if not in_bounds(cell):
		return Defs.Tile.FOG
	return tiles[index(cell)]


func is_blocked(cell: Vector2i) -> bool:
	if not in_bounds(cell):
		return true
	return blocked[index(cell)] == 1


func is_walkable(cell: Vector2i) -> bool:
	return not is_blocked(cell)


func cell_of(pos: Vector2) -> Vector2i:
	return Vector2i(floori(pos.x), floori(pos.y))


func centre(cell: Vector2i) -> Vector2:
	return Vector2(cell) + Vector2(0.5, 0.5)


func adjacent_open(cell: Vector2i, from: Vector2 = Vector2(-1, -1)) -> Vector2i:
	var best := Vector2i(-1, -1)
	var best_d := 1e9
	for dy in [-1, 0, 1]:
		for dx in [-1, 0, 1]:
			if dx == 0 and dy == 0:
				continue
			var c := cell + Vector2i(dx, dy)
			if not is_walkable(c):
				continue
			var d := 0.0
			if from.x >= 0.0:
				d = centre(c).distance_squared_to(from)
			if d < best_d:
				best_d = d
				best = c
	if best.x < 0:
		return nearest_open(cell)
	return best


func nearest_open(cell: Vector2i) -> Vector2i:
	if is_walkable(cell):
		return cell
	for r in range(1, 8):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				var c := cell + Vector2i(dx, dy)
				if is_walkable(c):
					return c
	return cell


func has_los(a: Vector2, b: Vector2) -> bool:
	var x0 := floori(a.x)
	var y0 := floori(a.y)
	var x1 := floori(b.x)
	var y1 := floori(b.y)
	var dx := absi(x1 - x0)
	var dy := -absi(y1 - y0)
	var sx := 1 if x0 < x1 else -1
	var sy := 1 if y0 < y1 else -1
	var err := dx + dy
	var guard := 0
	while guard < 200:
		guard += 1
		if x0 == x1 and y0 == y1:
			return true
		if (x0 != floori(a.x) or y0 != floori(a.y)):
			var t := tile_at(Vector2i(x0, y0))
			if t == Defs.Tile.TREE or t == Defs.Tile.ROCK or t == Defs.Tile.WATER or t == Defs.Tile.FOG:
				return false
		var e2 := 2 * err
		if e2 >= dy:
			err += dy
			x0 += sx
		if e2 <= dx:
			err += dx
			y0 += sy
	return true


func can_see(a: Vector2, b: Vector2, radius: float) -> bool:
	if a.distance_to(b) > radius:
		return false
	return has_los(a, b)


func bush_index(cell: Vector2i) -> int:
	for i in bushes.size():
		if bushes[i] == cell:
			return i
	return -1


func ready_bush() -> Vector2i:
	for i in bushes.size():
		if bush_ready[i] == 1:
			return bushes[i]
	return Vector2i(-1, -1)


func nearest_ready_bush(from: Vector2) -> Vector2i:
	var best := Vector2i(-1, -1)
	var best_d := 1e9
	for i in bushes.size():
		if bush_ready[i] == 0:
			continue
		var d := centre(bushes[i]).distance_squared_to(from)
		if d < best_d:
			best_d = d
			best = bushes[i]
	return best


func nearest_tree(from: Vector2) -> Vector2i:
	var best := Vector2i(-1, -1)
	var best_d := 1e9
	for t in trees:
		var d := centre(t).distance_squared_to(from)
		if d < best_d:
			best_d = d
			best = t
	return best


func nearest_water(from: Vector2) -> Vector2i:
	var best := Vector2i(-1, -1)
	var best_d := 1e9
	for y in h:
		for x in w:
			var c := Vector2i(x, y)
			if tile_at(c) != Defs.Tile.WATER:
				continue
			for dy in [-1, 0, 1]:
				for dx in [-1, 0, 1]:
					var n := c + Vector2i(dx, dy)
					if is_walkable(n):
						var d := centre(n).distance_squared_to(from)
						if d < best_d:
							best_d = d
							best = n
	return best


func take_berry() -> bool:
	if store_berries <= 0:
		return false
	store_berries -= 1
	return true


func add_berry(n: int) -> void:
	store_berries = mini(store_berries + n, cfg.berry_cap)


func add_wood(n: int) -> void:
	store_wood = mini(store_wood + n, cfg.wood_cap)


func add_stone(n: int) -> void:
	store_stone = mini(store_stone + n, cfg.stone_cap)


func nearest_rock(from: Vector2) -> Vector2i:
	var best := Vector2i(-1, -1)
	var best_d := 1e9
	for r in rocks:
		var d := centre(r).distance_squared_to(from)
		if d < best_d:
			best_d = d
			best = r
	return best


func nearest_corpse(from: Vector2, radius: float) -> Vector3:
	var best := Vector3.ZERO
	var best_d := radius * radius
	for c in corpses:
		var d := (Vector2(c.x, c.y) - from).length_squared()
		if d < best_d:
			best_d = d
			best = c
	return best


func corpse_within(from: Vector2, radius: float) -> bool:
	for c in corpses:
		if (Vector2(c.x, c.y) - from).length_squared() <= radius * radius:
			return true
	return false


func update_bushes(dt: float) -> void:
	for i in bushes.size():
		if bush_ready[i] == 0:
			bush_timer[i] -= dt
			if bush_timer[i] <= 0.0:
				bush_ready[i] = 1


func harvest_bush(cell: Vector2i) -> bool:
	var i := bush_index(cell)
	if i < 0 or bush_ready[i] == 0:
		return false
	bush_ready[i] = 0
	bush_timer[i] = cfg.bush_regrow
	return true


func add_home(cell: Vector2i, owner: int) -> void:
	home_cells.append(cell)
	home_stages.append(0)
	home_owner.append(owner)
	home_last_birth.append(-10)


func home_index(cell: Vector2i) -> int:
	for i in home_cells.size():
		if home_cells[i] == cell:
			return i
	return -1


func set_home_stage(cell: Vector2i, stage: int) -> void:
	var i := home_index(cell)
	if i >= 0:
		home_stages[i] = clampi(stage, 0, 3)


func add_corpse(pos: Vector2, tick: int) -> void:
	corpses.append(Vector3(pos.x, pos.y, float(tick)))


func prune_corpses(tick: int) -> void:
	var keep: Array[Vector3] = []
	for c in corpses:
		var age_days: float = (float(tick) - c.z) / (cfg.day_seconds * 60.0)
		if age_days < float(cfg.corpse_fade_days):
			keep.append(c)
		else:
			graves.append(Vector2(c.x, c.y))
	corpses = keep

class_name World
extends RefCounted
## 40x30 tile world parsed from data/map.txt. Plain data + path search; no Node dependency.

const W: int = 40
const H: int = 30
const CELL_COUNT: int = W * H

# Tile atlas indices in assets/tiles.png (8 wide x 3 tall grid of 8x8).
const TILE_GRASS_A: int = 0
const TILE_GRASS_B: int = 1
const TILE_GRASS_C: int = 2
const TILE_DIRT_A: int = 3
const TILE_DIRT_B: int = 4
const TILE_WATER_A: int = 5
const TILE_WATER_B: int = 6
const TILE_ROCK_A: int = 7
const TILE_ROCK_B: int = 8
const TILE_TREE_A: int = 9
const TILE_TREE_B: int = 10
const TILE_BERRY_FULL: int = 11
const TILE_BERRY_EMPTY: int = 12
const TILE_WELL: int = 13
const TILE_ALTAR_IDLE: int = 14
const TILE_ALTAR_ACTIVE: int = 15
const TILE_FOG_A: int = 16
const TILE_FOG_B: int = 17
const TILE_SHELTER_1: int = 18
const TILE_SHELTER_2: int = 19
const TILE_SHELTER_3: int = 20
const TILE_CORPSE: int = 21

var ground: PackedInt32Array = PackedInt32Array()      # static atlas index per cell
var passable: PackedByteArray = PackedByteArray()     # villagers
var passable_wolf: PackedByteArray = PackedByteArray()
var berry_full: PackedByteArray = PackedByteArray()
var berry_regrow_tick: PackedInt32Array = PackedInt32Array()

var berry_tiles: Array[Vector2i] = []
var tree_tiles: Array[Vector2i] = []
var wolf_spawns: Array[Vector2i] = []
var river_bank_tiles: Array[Vector2i] = []

var fire_tile: Vector2i = Vector2i(20, 15)
var well_tile: Vector2i = Vector2i(17, 14)
var altar_tile: Vector2i = Vector2i(23, 14)
var shelter_tile: Vector2i = Vector2i(14, 16)

# Path-search scratch (preallocated, reused).
var _prev: PackedInt32Array = PackedInt32Array()
var _g: PackedInt32Array = PackedInt32Array()
var _closed: PackedByteArray = PackedByteArray()
var _heap: PackedInt32Array = PackedInt32Array()

func _init() -> void:
	ground.resize(CELL_COUNT)
	passable.resize(CELL_COUNT)
	passable_wolf.resize(CELL_COUNT)
	berry_full.resize(CELL_COUNT)
	berry_regrow_tick.resize(CELL_COUNT)
	_prev.resize(CELL_COUNT)
	_g.resize(CELL_COUNT)
	_closed.resize(CELL_COUNT)
	_heap.resize(CELL_COUNT)
	for i in range(CELL_COUNT):
		berry_regrow_tick[i] = -1

static func idx_of(x: int, y: int) -> int:
	return y * W + x

static func tile_of(pos: Vector2) -> Vector2i:
	return Vector2i(int(floor(pos.x)), int(floor(pos.y)))

static func in_bounds(t: Vector2i) -> bool:
	return t.x >= 0 and t.y >= 0 and t.x < W and t.y < H

func load_map(path: String = "res://data/map.txt") -> bool:
	var text: String = ""
	var f: FileAccess = FileAccess.open(path, FileAccess.READ)
	if f != null:
		text = f.get_as_text()
	if text.length() < CELL_COUNT:
		_build_fallback()
		return false
	var lines: PackedStringArray = text.split("\n")
	for y in range(H):
		var line: String = lines[y].strip_edges() if y < lines.size() else ""
		for x in range(W):
			var ch: String = line.substr(x, 1) if x < line.length() else "."
			_place(x, y, ch)
	_finish_landmarks()
	return true

func _build_fallback() -> void:
	for y in range(H):
		for x in range(W):
			_place(x, y, ".")
	_finish_landmarks()

func _place(x: int, y: int, ch: String) -> void:
	var i: int = idx_of(x, y)
	var variant: int = (x * 7 + y * 13) % 3
	match ch:
		",": ground[i] = TILE_GRASS_B
		"d": ground[i] = TILE_DIRT_A if variant != 1 else TILE_DIRT_B
		"w", "~":
			ground[i] = TILE_WATER_A if (y % 2 == 0) else TILE_WATER_B
		"r", "#": ground[i] = TILE_ROCK_A if variant != 2 else TILE_ROCK_B
		"T":
			ground[i] = TILE_TREE_A if variant != 1 else TILE_TREE_B
			tree_tiles.append(Vector2i(x, y))
		"b":
			ground[i] = TILE_BERRY_FULL
			berry_full[i] = 1
			berry_tiles.append(Vector2i(x, y))
		"F":
			fire_tile = Vector2i(x, y); ground[i] = TILE_DIRT_A
		"W":
			well_tile = Vector2i(x, y); ground[i] = TILE_WELL
		"A":
			altar_tile = Vector2i(x, y); ground[i] = TILE_ALTAR_IDLE
		"S":
			shelter_tile = Vector2i(x, y); ground[i] = TILE_DIRT_B
		"f": ground[i] = TILE_FOG_A if variant != 0 else TILE_FOG_B
		"N":
			ground[i] = TILE_GRASS_A
			wolf_spawns.append(Vector2i(x, y))
		_: ground[i] = [TILE_GRASS_A, TILE_GRASS_B, TILE_GRASS_C][variant]
	passable[i] = 0 if ch in ["w", "~", "r", "#", "T", "f", "F", "W", "A"] else 1
	passable_wolf[i] = 0 if ch in ["w", "~", "r", "#", "f"] else 1
	if ch in ["w", "~"]:
		for d in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			var n: Vector2i = Vector2i(x, y) + d
			if in_bounds(n) and passable[idx_of(n.x, n.y)] == 1 and not river_bank_tiles.has(n):
				river_bank_tiles.append(n)

func _finish_landmarks() -> void:
	# Landmark tiles themselves stay impassable; villagers stand beside them.
	passable[idx_of(fire_tile.x, fire_tile.y)] = 0
	passable[idx_of(well_tile.x, well_tile.y)] = 0
	passable[idx_of(altar_tile.x, altar_tile.y)] = 0

func is_passable(t: Vector2i, for_wolf: bool = false) -> bool:
	if not in_bounds(t):
		return false
	return (passable_wolf[idx_of(t.x, t.y)] == 1) if for_wolf else (passable[idx_of(t.x, t.y)] == 1)

func adjacent_passable(t: Vector2i, for_wolf: bool = false) -> Vector2i:
	if is_passable(t, for_wolf):
		return t
	var dirs: Array[Vector2i] = [Vector2i(0, 1), Vector2i(1, 0), Vector2i(0, -1), Vector2i(-1, 0),
		Vector2i(1, 1), Vector2i(-1, 1), Vector2i(1, -1), Vector2i(-1, -1)]
	for d in dirs:
		var n: Vector2i = t + d
		if is_passable(n, for_wolf):
			return n
	return t

## A* over the 4-neighbour grid, at most max_nodes expansions. Fills `out` with
## tiles after start, through goal. A* (not plain BFS) because on an open 40x30
## map a cross-map BFS expands >1000 nodes before reaching the goal, which made
## long trips (berry bushes -> fire to eat) silently fail under a 400 cap; A*
## finds the same optimal-length path within the cap.
func find_path(start: Vector2i, goal: Vector2i, out: Array, for_wolf: bool, max_nodes: int) -> bool:
	out.clear()
	if not in_bounds(start) or not in_bounds(goal):
		return false
	if start == goal:
		return true
	var goal_i: int = idx_of(goal.x, goal.y)
	var start_i: int = idx_of(start.x, start.y)
	for i in range(CELL_COUNT):
		_prev[i] = -2
		_g[i] = 100000
		_closed[i] = 0
	_g[start_i] = 0
	_prev[start_i] = -1
	var heap_n: int = 0
	_heap[0] = start_i
	heap_n = 1
	var expanded: int = 0
	var dirs: Array[Vector2i] = [Vector2i(0, 1), Vector2i(1, 0), Vector2i(0, -1), Vector2i(-1, 0)]
	while heap_n > 0:
		var cur: int = _heap[0]
		heap_n -= 1
		if heap_n > 0:
			_heap[0] = _heap[heap_n]
			_heap_sift_down(heap_n, goal.x, goal.y)
		if _closed[cur] == 1:
			continue
		_closed[cur] = 1
		expanded += 1
		if expanded > max_nodes:
			return false
		if cur == goal_i:
			var chain: Array = []
			var c: int = cur
			while c != start_i and c != -1:
				chain.append(Vector2i(c % W, c / W))
				c = _prev[c]
			chain.reverse()
			for t in chain:
				out.append(t)
			return true
		var cx: int = cur % W
		var cy: int = cur / W
		for d in dirs:
			var nx: int = cx + d.x
			var ny: int = cy + d.y
			if nx < 0 or ny < 0 or nx >= W or ny >= H:
				continue
			var ni: int = idx_of(nx, ny)
			if _closed[ni] == 1:
				continue
			if ni != goal_i and not is_passable(Vector2i(nx, ny), for_wolf):
				continue
			var ng: int = _g[cur] + 1
			if ng >= _g[ni]:
				continue
			_g[ni] = ng
			_prev[ni] = cur
			_heap[heap_n] = ni
			heap_n += 1
			_heap_sift_up(heap_n - 1, goal.x, goal.y)
	return false

func _f_of(i: int, gx: int, gy: int) -> int:
	return _g[i] + absi(i % W - gx) + absi(i / W - gy)

func _heap_less(a: int, b: int, gx: int, gy: int) -> bool:
	var fa: int = _f_of(a, gx, gy)
	var fb: int = _f_of(b, gx, gy)
	if fa != fb:
		return fa < fb
	return a < b

func _heap_sift_up(pos: int, gx: int, gy: int) -> void:
	var node: int = _heap[pos]
	while pos > 0:
		var parent: int = (pos - 1) / 2
		if not _heap_less(node, _heap[parent], gx, gy):
			break
		_heap[pos] = _heap[parent]
		pos = parent
	_heap[pos] = node

func _heap_sift_down(heap_n: int, gx: int, gy: int) -> void:
	var pos: int = 0
	while true:
		var left: int = pos * 2 + 1
		var right: int = left + 1
		var smallest: int = pos
		if left < heap_n and _heap_less(_heap[left], _heap[smallest], gx, gy):
			smallest = left
		if right < heap_n and _heap_less(_heap[right], _heap[smallest], gx, gy):
			smallest = right
		if smallest == pos:
			break
		var tmp: int = _heap[pos]
		_heap[pos] = _heap[smallest]
		_heap[smallest] = tmp
		pos = smallest

func has_line_of_sight(a: Vector2i, b: Vector2i) -> bool:
	var steps: int = maxi(absi(b.x - a.x), absi(b.y - a.y)) * 2
	if steps <= 0:
		return true
	for s in range(1, steps):
		var t: float = float(s) / float(steps)
		var x: int = int(round(lerpf(float(a.x), float(b.x), t)))
		var y: int = int(round(lerpf(float(a.y), float(b.y), t)))
		if not in_bounds(Vector2i(x, y)):
			return false
		var gi: int = ground[idx_of(x, y)]
		if gi in [TILE_ROCK_A, TILE_ROCK_B, TILE_TREE_A, TILE_TREE_B, TILE_FOG_A, TILE_FOG_B]:
			return false
	return true

class_name WorldView
extends Node2D
## Ground is one static TileMapLayer built once (never rebuilt per frame).
## A second dynamic layer holds only cells that change (berries, water frame,
## altar, shelter stage); refresh compares against a cache and sets changed cells.

var static_layer: TileMapLayer
var dynamic_layer: TileMapLayer
var sim: Sim
var _cache: Dictionary = {}
var _dynamic_cells: Array[Vector2i] = []
var _water_cells: Array[Vector2i] = []

func build(sim_ref: Sim) -> void:
	sim = sim_ref
	var tex: Texture2D = load("res://assets/tiles.png")
	var ts: TileSet = TileSet.new()
	ts.tile_size = Vector2i(8, 8)
	var src: TileSetAtlasSource = TileSetAtlasSource.new()
	src.texture = tex
	src.texture_region_size = Vector2i(8, 8)
	for gy in range(3):
		for gx in range(8):
			src.create_tile(Vector2i(gx, gy))
	ts.add_source(src, 0)
	static_layer = TileMapLayer.new()
	static_layer.name = "GroundStatic"
	static_layer.tile_set = ts
	dynamic_layer = TileMapLayer.new()
	dynamic_layer.name = "GroundDynamic"
	dynamic_layer.tile_set = ts
	add_child(static_layer)
	add_child(dynamic_layer)
	var w: World = sim.world
	for y in range(World.H):
		for x in range(World.W):
			var i: int = World.idx_of(x, y)
			var g: int = w.ground[i]
			var cell: Vector2i = Vector2i(x, y)
			if g in [World.TILE_TREE_A, World.TILE_TREE_B, World.TILE_ROCK_A, World.TILE_ROCK_B, World.TILE_BERRY_FULL]:
				# Object tiles are transparent-heavy sprites meant to overlay ground:
				# static layer draws the grass base, dynamic layer draws the object.
				static_layer.set_cell(cell, 0, _coord(World.TILE_GRASS_A))
				_dynamic_cells.append(cell)
			elif g == World.TILE_WELL:
				static_layer.set_cell(cell, 0, _coord(World.TILE_DIRT_A))
				_dynamic_cells.append(cell)
			elif g == World.TILE_ALTAR_IDLE:
				static_layer.set_cell(cell, 0, _coord(World.TILE_DIRT_A))
				_dynamic_cells.append(cell)
			elif cell == w.shelter_tile:
				static_layer.set_cell(cell, 0, _coord(World.TILE_DIRT_B))
				_dynamic_cells.append(cell)
			elif g in [World.TILE_WATER_A, World.TILE_WATER_B]:
				static_layer.set_cell(cell, 0, _coord(World.TILE_WATER_A))
				_water_cells.append(cell)
			else:
				static_layer.set_cell(cell, 0, _coord(g))
	_dynamic_cells.append(w.altar_tile)
	_dynamic_cells.append(w.shelter_tile)
	if not _dynamic_cells.has(w.shelter_tile):
		_dynamic_cells.append(w.shelter_tile)
	refresh_dynamic(true)

static func _coord(idx: int) -> Vector2i:
	return Vector2i(idx % 8, idx / 8)

func _desired(cell: Vector2i) -> int:
	var w: World = sim.world
	if cell == w.altar_tile:
		return World.TILE_ALTAR_ACTIVE if sim.tick < sim.altar_active_until_tick else World.TILE_ALTAR_IDLE
	if cell == w.shelter_tile:
		if sim.shelter_stage <= 0:
			return -1
		return World.TILE_SHELTER_1 + sim.shelter_stage - 1
	var i: int = World.idx_of(cell.x, cell.y)
	if w.berry_tiles.has(cell):
		return World.TILE_BERRY_FULL if w.berry_full[i] == 1 else World.TILE_BERRY_EMPTY
	if w.ground[i] in [World.TILE_TREE_A, World.TILE_TREE_B, World.TILE_ROCK_A, World.TILE_ROCK_B, World.TILE_WELL]:
		return w.ground[i]
	return -1

func refresh_dynamic(force: bool = false) -> void:
	if sim == null or dynamic_layer == null:
		return
	for cell in _dynamic_cells:
		var want: int = _desired(cell)
		var key: int = World.idx_of(cell.x, cell.y)
		var have: int = int(_cache.get(key, -2))
		if force or want != have:
			if want < 0:
				dynamic_layer.erase_cell(cell)
			else:
				dynamic_layer.set_cell(cell, 0, _coord(want))
			_cache[key] = want
	# Water frame toggles twice a second on the dynamic layer.
	var frame: int = World.TILE_WATER_A if (sim.tick / 30) % 2 == 0 else World.TILE_WATER_B
	for cell in _water_cells:
		var key2: int = 10000 + World.idx_of(cell.x, cell.y)
		if force or int(_cache.get(key2, -2)) != frame:
			if frame == World.TILE_WATER_A:
				dynamic_layer.erase_cell(cell)
			else:
				dynamic_layer.set_cell(cell, 0, _coord(frame))
			_cache[key2] = frame

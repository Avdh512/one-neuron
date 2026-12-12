class_name DepthView
extends Node2D
## 2.5D depth layer: every standing thing (villagers, wolves, fire, trees,
## rocks, well, altar, shelter, bushes) is a pooled Sprite2D direct child of
## this Y-sorted node, anchored at its feet. South things draw over north
## things, so characters pass behind trees and in front of the well/altar by
## depth. Ground contact shadows are drawn on this node's own canvas (behind
## all children, above the TileMap ground).

var sim: Sim
var selected_id: int = 0
var targeting_act: int = -1
var pending_tile: Vector2i = Vector2i(-99, -99)

var villager_sprites: Array[Sprite2D] = []
var wolf_sprites: Array[Sprite2D] = []
var fire_sprite: Sprite2D
var object_sprites: Array[Sprite2D] = []
var object_cells: Array[Vector2i] = []
var object_kinds: Array[int] = []  # 0 tree, 1 rock, 2 berry, 3 well, 4 altar, 5 shelter

var villager_frames: Array = []  # [row][col]
var wolf_frames: Array = []      # [row][col]
var fire_frames: Array = []      # [row][col]
var tile_frames: Array = []      # [tile index] -> AtlasTexture (8x8)
var _wolf_prev: Array[Vector2] = []

func _ready() -> void:
	y_sort_enabled = true
	_make_frames("res://assets/villagers.png", 8, 12, 13, 6, villager_frames)
	_make_frames("res://assets/wolf.png", 12, 8, 7, 1, wolf_frames)
	_make_frames("res://assets/fire.png", 8, 12, 5, 1, fire_frames)
	var tex: Texture2D = load("res://assets/tiles.png")
	for idx in range(24):
		var at: AtlasTexture = AtlasTexture.new()
		at.atlas = tex
		at.region = Rect2((idx % 8) * 8, (idx / 8) * 8, 8, 8)
		tile_frames.append(at)
	for i in range(6):
		var s: Sprite2D = _make_sprite()
		s.offset = Vector2(0, -6)
		villager_sprites.append(s)
	for i in range(4):
		var ws: Sprite2D = _make_sprite()
		ws.offset = Vector2(0, -4)
		wolf_sprites.append(ws)
		_wolf_prev.append(Vector2.ZERO)
	fire_sprite = _make_sprite()
	fire_sprite.offset = Vector2(0, -6)

func _make_sprite() -> Sprite2D:
	var s: Sprite2D = Sprite2D.new()
	s.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	add_child(s)
	return s

func _make_frames(path: String, fw: int, fh: int, cols: int, rows: int, out: Array) -> void:
	var tex: Texture2D = load(path)
	for r in range(rows):
		var row_frames: Array = []
		for c in range(cols):
			var at: AtlasTexture = AtlasTexture.new()
			at.atlas = tex
			at.region = Rect2(c * fw, r * fh, fw, fh)
			row_frames.append(at)
		out.append(row_frames)

func set_sim(sim_ref: Sim) -> void:
	sim = sim_ref
	_build_objects()

func _build_objects() -> void:
	for s in object_sprites:
		s.queue_free()
	object_sprites.clear()
	object_cells.clear()
	object_kinds.clear()
	if sim == null:
		return
	var w: World = sim.world
	for y in range(World.H):
		for x in range(World.W):
			var i: int = World.idx_of(x, y)
			var g: int = w.ground[i]
			var kind: int = -1
			if g in [World.TILE_TREE_A, World.TILE_TREE_B]:
				kind = 0
			elif g in [World.TILE_ROCK_A, World.TILE_ROCK_B]:
				kind = 1
			elif g == World.TILE_BERRY_FULL:
				kind = 2
			elif g == World.TILE_WELL:
				kind = 3
			if kind >= 0:
				_add_object(Vector2i(x, y), kind, g)
	_add_object(w.altar_tile, 4, World.TILE_ALTAR_IDLE)
	_add_object(w.shelter_tile, 5, -1)

func _add_object(cell: Vector2i, kind: int, tile_idx: int) -> void:
	var s: Sprite2D = _make_sprite()
	s.offset = Vector2(0, -4)
	s.position = Vector2((float(cell.x) + 0.5) * 8.0, float(cell.y + 1) * 8.0)
	if tile_idx >= 0:
		s.texture = tile_frames[tile_idx]
	s.visible = kind != 5
	object_sprites.append(s)
	object_cells.append(cell)
	object_kinds.append(kind)

func frame_for(v: Villager) -> int:
	if not v.alive:
		return 12
	if v.action == Villager.ACT_SLEEP:
		return 8
	if v.action == Villager.ACT_PRAY:
		return 6 if int(v.anim_time * 2.0) % 2 == 0 else 7
	if v.action == Villager.ACT_EAT:
		return 9
	if v.action == Villager.ACT_FLEE:
		return 10 if int(v.anim_time * 8.0) % 2 == 0 else 11
	if v.moving:
		return int(v.anim_time * 6.0) % 4
	return 4 if int(v.anim_time * 0.5) % 2 == 0 else 5

func _process(_dt: float) -> void:
	if sim == null:
		return
	for i in range(6):
		var v: Villager = sim.villagers[i]
		var s: Sprite2D = villager_sprites[i]
		s.position = Vector2(v.pos.x * 8.0, v.pos.y * 8.0 + 5.0)
		s.texture = villager_frames[i][frame_for(v)]
		s.flip_h = not v.facing_right
		s.modulate = Color(1, 1, 1, 1) if v.alive else Color(0.75, 0.7, 0.7, 1)
	for j in range(wolf_sprites.size()):
		var ws: Sprite2D = wolf_sprites[j]
		if j < sim.wolves.size():
			var w: Sim.Wolf = sim.wolves[j]
			ws.visible = true
			ws.position = Vector2(w.pos.x * 8.0, w.pos.y * 8.0 + 3.0)
			ws.texture = wolf_frames[0][int(w.anim_time * 6.0) % 4]
			if w.pos.x < _wolf_prev[j].x:
				ws.flip_h = true
			elif w.pos.x > _wolf_prev[j].x:
				ws.flip_h = false
			_wolf_prev[j] = w.pos
		else:
			ws.visible = false
	fire_sprite.position = Vector2((float(sim.world.fire_tile.x) + 0.5) * 8.0, float(sim.world.fire_tile.y + 1) * 8.0)
	fire_sprite.texture = fire_frames[0][int(sim.tick / 8) % 4] if sim.fire_lit else fire_frames[0][4]
	_update_objects()
	queue_redraw()

func _update_objects() -> void:
	var w: World = sim.world
	for i in range(object_sprites.size()):
		var kind: int = object_kinds[i]
		var cell: Vector2i = object_cells[i]
		var idx: int = World.idx_of(cell.x, cell.y)
		match kind:
			2:
				object_sprites[i].texture = tile_frames[World.TILE_BERRY_FULL if w.berry_full[idx] == 1 else World.TILE_BERRY_EMPTY]
			4:
				object_sprites[i].texture = tile_frames[World.TILE_ALTAR_ACTIVE if sim.tick < sim.altar_active_until_tick else World.TILE_ALTAR_IDLE]
			5:
				object_sprites[i].visible = sim.shelter_stage > 0
				if sim.shelter_stage > 0:
					object_sprites[i].texture = tile_frames[World.TILE_SHELTER_1 + sim.shelter_stage - 1]

func _draw_shadow(at: Vector2, rx: float) -> void:
	draw_set_transform(at, 0.0, Vector2(1.0, 0.4))
	draw_circle(Vector2.ZERO, rx, Color(0.05, 0.04, 0.08, 0.35))
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func _draw() -> void:
	if sim == null:
		return
	# Ground-contact shadows for standing things (behind all depth sprites).
	for i in range(object_sprites.size()):
		if object_sprites[i].visible:
			_draw_shadow(object_sprites[i].position, 4.0)
	for i in range(6):
		var v: Villager = sim.villagers[i]
		_draw_shadow(Vector2(v.pos.x * 8.0, v.pos.y * 8.0 + 5.0), 5.0)
	for w in sim.wolves:
		_draw_shadow(Vector2(w.pos.x * 8.0, w.pos.y * 8.0 + 3.0), 5.0)
	_draw_shadow(fire_sprite.position, 4.0)
	# Selection ring at the selected villager's feet (shape + color).
	if selected_id >= 0 and selected_id < sim.villagers.size():
		var sv: Villager = sim.villagers[selected_id]
		var c: Vector2 = Vector2(sv.pos.x * 8.0, sv.pos.y * 8.0 + 5.0)
		draw_rect(Rect2(c + Vector2(-6, -1), Vector2(12, 3)), Color(0.85, 0.83, 0.78), false, 1.0)
	# Valid-target highlights while a god act is being aimed.
	if targeting_act == Sim.GOD_OMEN or targeting_act == Sim.GOD_DREAM or targeting_act == Sim.GOD_PUNISH:
		for v in sim.villagers:
			if v.alive:
				var p: Vector2 = v.pos * 8.0 + Vector2(-2, -16)
				draw_rect(Rect2(p, Vector2(4, 4)), Color(0.22, 0.82, 0.85), true)
	if pending_tile.x >= 0:
		var pc: Vector2 = (Vector2(pending_tile) + Vector2(0.5, 0.5)) * 8.0
		draw_rect(Rect2(pc + Vector2(-6, -8), Vector2(12, 16)), Color(0.85, 0.83, 0.78), false, 1.0)

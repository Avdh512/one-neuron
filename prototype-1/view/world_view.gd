class_name WorldView
extends Node2D
## The valley in 2.5D: a flat TileMapLayer for the ground, plus one y-sorted
## layer of upright props (trees, rocks, huts, fire) and the people walking
## between them. Everything is preallocated; nothing is created per frame.

const TILE := 8
const TILES_PER_ROW := 8
const PROP_CELL := Vector2i(24, 28)
const VIEW_W := 320.0
const VIEW_H := 240.0
const DIR4 := [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]

var sim: Sim
var ground: TileMapLayer
var tileset: TileSet
var props: Node2D
var shadows: Node2D
var props_tex: Texture2D
var decor_node: Node2D
var vignette: Sprite2D
var fire_glow: Sprite2D
var shadow_tex: Texture2D
var snow: Sprite2D

var villager_view: VillagerView
var fx: FxPool
var night: NightMask
var rain: RainLayer
var ambient: AmbientLayer
var tint: CanvasModulate
var graves: GraveLayer

var fire_prop: Sprite2D
var altar_prop: Sprite2D
var shelter_prop: Sprite2D
var obelisk_prop: Sprite2D
var obelisk_glow: Sprite2D
var bush_props: Array[Sprite2D] = []
var wolf_sprites: Array[Sprite2D] = []
var wolf_shadows: Array[Sprite2D] = []
var corpse_props: Array[Sprite2D] = []
var home_props: Array[Sprite2D] = []
var smoke_props: Array[Sprite2D] = []
var tree_props: Array[Sprite2D] = []

var _bush_ready_cache := PackedByteArray()
var water_cells: Array[Vector2i] = []
var _water_phase := 0
var _altar_active := false
var _shelter_stage := -1
var _fire_lit := true
var _fire_t := 0.0
var _toggle := 0.0
var _sway_t := 0.0
var _shake_t := 0.0
var _shake_amp := 0.0
var _camera_x := 0.0
var _camera_target := 0.0
var _camera_y := 0.0
var _camera_target_y := 0.0


func build(sim_ref: Sim) -> void:
	sim = sim_ref
	props_tex = load("res://assets/props.png")
	shadow_tex = load("res://assets/shadow.png")

	tileset = _make_tileset()
	ground = TileMapLayer.new()
	ground.tile_set = tileset
	ground.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	ground.y_sort_enabled = false
	add_child(ground)

	decor_node = Node2D.new()
	decor_node.z_index = 0
	add_child(decor_node)

	shadows = Node2D.new()
	shadows.z_index = 0
	add_child(shadows)

	props = Node2D.new()
	props.y_sort_enabled = true
	props.z_index = 1
	add_child(props)

	_build_ground()
	_build_props()
	_build_decor()
	graves = GraveLayer.new()
	add_child(graves)
	graves.bind(sim)
	_build_snow()
	_build_atmosphere()

	villager_view = VillagerView.new()
	add_child(villager_view)
	villager_view.bind(sim, props, shadows)

	for i in 3:
		var w := Sprite2D.new()
		w.texture = load("res://assets/wolf.png")
		w.hframes = 7
		w.centered = true
		w.offset = Vector2(0, -4)
		w.visible = false
		props.add_child(w)
		wolf_sprites.append(w)
		var ws := Sprite2D.new()
		ws.texture = shadow_tex
		ws.centered = true
		ws.offset = Vector2(0, -3)
		ws.visible = false
		shadows.add_child(ws)
		wolf_shadows.append(ws)

	var smoke_tex: Texture2D = load("res://assets/smoke.png")
	for i in 8:
		var sm := Sprite2D.new()
		sm.texture = smoke_tex
		sm.hframes = 3
		sm.centered = true
		sm.offset = Vector2(0, -4)
		sm.visible = false
		sm.z_index = 1
		props.add_child(sm)
		smoke_props.append(sm)

	for i in 8:
		var hs := Sprite2D.new()
		hs.texture = props_tex
		hs.hframes = 8
		hs.vframes = 4
		hs.frame_coords = _prop_frame(23)
		hs.centered = true
		hs.offset = Vector2(0, -14)
		hs.visible = false
		props.add_child(hs)
		home_props.append(hs)

	for i in 6:
		var c := Sprite2D.new()
		c.texture = props_tex
		c.hframes = 8
		c.vframes = 4
		c.frame_coords = Vector2i(4, 1)
		c.centered = true
		c.offset = Vector2(0, -14)
		c.visible = false
		props.add_child(c)
		corpse_props.append(c)

	fx = FxPool.new()
	add_child(fx)

	night = NightMask.new()
	night.position = Vector2.ZERO
	night.size = Vector2(sim.world.w * TILE, sim.world.h * TILE)
	night.set_anchors_preset(Control.PRESET_TOP_LEFT)
	night.z_index = 5
	add_child(night)
	night.set_world_size(Vector2(sim.world.w * TILE, sim.world.h * TILE))

	rain = RainLayer.new()
	rain.z_index = 6
	add_child(rain)
	rain.build(sim.world.w * TILE, sim.world.h * TILE, 72)

	tint = CanvasModulate.new()
	tint.color = Color(1, 1, 1)
	add_child(tint)

	ambient = AmbientLayer.new()
	add_child(ambient)
	ambient.build(sim, sim.world.w * TILE, sim.world.h * TILE)

	_camera_x = clampf((sim.world.w * TILE - VIEW_W) * 0.5, 0.0, maxf(0.0, sim.world.w * TILE - VIEW_W))
	_camera_target = _camera_x
	_camera_y = clampf((sim.world.h * TILE - VIEW_H) * 0.5, 0.0, maxf(0.0, sim.world.h * TILE - VIEW_H))
	_camera_target_y = _camera_y
	position = Vector2(-_camera_x, -_camera_y)

	_bush_ready_cache.resize(sim.world.bushes.size())
	_bush_ready_cache.fill(2)
	_altar_active = sim.god.omen_active
	_shelter_stage = sim.world.shelter_stage


func _make_tileset() -> TileSet:
	var ts := TileSet.new()
	ts.tile_size = Vector2i(TILE, TILE)
	var src := TileSetAtlasSource.new()
	src.texture = load("res://assets/tiles.png")
	src.texture_region_size = Vector2i(TILE, TILE)
	for i in 72:
		src.create_tile(Vector2i(i % TILES_PER_ROW, i / TILES_PER_ROW))
	ts.add_source(src, 0)
	return ts


func _build_ground() -> void:
	for y in sim.world.h:
		for x in sim.world.w:
			var cell := Vector2i(x, y)
			ground.set_cell(cell, 0, _ground_atlas(cell))
			if sim.world.tile_at(cell) == Defs.Tile.WATER:
				water_cells.append(cell)


func _ground_atlas(cell: Vector2i, water_phase: int = 0) -> Vector2i:
	var t := sim.world.tile_at(cell)
	var idx := 0
	match t:
		Defs.Tile.WATER:
			var mask := 0
			for side in 4:
				var n: Vector2i = cell + DIR4[side]
				if sim.world.tile_at(n) != Defs.Tile.WATER:
					mask |= 1 << side
			idx = 40 + water_phase * 16 + mask
		Defs.Tile.FOG:
			idx = 16 + (cell.y % 2)
		Defs.Tile.WELL, Defs.Tile.ALTAR, Defs.Tile.SHELTER, Defs.Tile.FIRE, Defs.Tile.DIRT, Defs.Tile.OBELISK:
			var mask := 0
			for side in 4:
				var n: Vector2i = cell + DIR4[side]
				var nt := sim.world.tile_at(n)
				if nt == Defs.Tile.GRASS or nt == Defs.Tile.TREE or nt == Defs.Tile.BUSH or nt == Defs.Tile.ROCK:
					mask |= 1 << side
			idx = 24 + mask
		_:
			idx = (cell.x + cell.y * 2) % 3
	return Vector2i(idx % TILES_PER_ROW, idx / TILES_PER_ROW)


func _build_decor() -> void:
	# decor and canopy shadows are flat, static and never move: bake them into
	# one full-map texture instead of ~200 Sprite2D nodes.
	var w := sim.world
	var img := Image.create(w.w * TILE, w.h * TILE, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	var decor_img: Image = (load("res://assets/decor.png") as Texture2D).get_image()
	var shadow_img: Image = (load("res://assets/canopy_shadow.png") as Texture2D).get_image()
	for y in range(1, w.h - 1):
		for x in range(w.w):
			var h := (x * 73856093) ^ (y * 19349663)
			if w.tile_at(Vector2i(x, y)) == Defs.Tile.WATER:
				if h % 100 < 5:
					img.blend_rect(decor_img, Rect2i((h % 4) * 16, 2 * 16, 16, 16),
						Vector2i(x * TILE + 4 + (h % 3) - 1 - 8, y * TILE + 6 - 14))
				continue
			if w.tile_at(Vector2i(x, y)) != Defs.Tile.GRASS:
				continue
			if h % 100 >= 4:
				continue
			var near_water := false
			for dir in DIR4:
				if w.tile_at(Vector2i(x, y) + dir) == Defs.Tile.WATER:
					near_water = true
			var frame := absi(h / 7) % 8
			if near_water and frame > 2:
				frame = 8
			img.blend_rect(decor_img, Rect2i((frame % 4) * 16, (frame / 4) * 16, 16, 16),
				Vector2i(x * TILE + 4 + (h % 3) - 1 - 8, y * TILE + 7 + (h % 2) - 14))
	for t in w.trees:
		img.blend_rect(shadow_img, Rect2i(0, 0, 32, 16),
			Vector2i(t.x * TILE - 12, t.y * TILE - 6))
	var tex := ImageTexture.create_from_image(img)
	var ground_detail := Sprite2D.new()
	ground_detail.texture = tex
	ground_detail.centered = false
	ground_detail.position = Vector2.ZERO
	ground_detail.z_index = 0
	add_child(ground_detail)


func _build_snow() -> void:
	var w := sim.world
	var img := Image.create(w.w * TILE, w.h * TILE, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	var snow_col := Color(0.85, 0.89, 0.95, 0.72)
	for y in w.h:
		for x in w.w:
			if w.tile_at(Vector2i(x, y)) != Defs.Tile.GRASS:
				continue
			var h := (x * 92837111) ^ (y * 689287499)
			for k in 3:
				if (h >> (k * 5)) % 100 < 38:
					var px := x * TILE + (h + k * 3) % TILE
					var py := y * TILE + (h + k * 5) % TILE
					img.set_pixel(px, py, snow_col)
	snow = Sprite2D.new()
	snow.texture = ImageTexture.create_from_image(img)
	snow.centered = false
	snow.position = Vector2.ZERO
	snow.z_index = 0
	snow.visible = false
	add_child(snow)


func _build_atmosphere() -> void:
	fire_glow = Sprite2D.new()
	fire_glow.texture = load("res://assets/light.png")
	fire_glow.centered = true
	fire_glow.scale = Vector2(1.6, 1.4)
	fire_glow.modulate = Color(1.0, 0.62, 0.32, 0.55)
	var mat := CanvasItemMaterial.new()
	mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	fire_glow.material = mat
	fire_glow.z_index = 0
	fire_glow.position = sim.world.centre(sim.world.fire_cell) * TILE + Vector2(0, 3)
	add_child(fire_glow)

	vignette = Sprite2D.new()
	vignette.texture = load("res://assets/vignette.png")
	vignette.centered = true
	vignette.position = Vector2(160, 120)
	vignette.z_index = 3
	add_child(vignette)


func _prop_frame(index: int) -> Vector2i:
	return Vector2i(index % TILES_PER_ROW, index / TILES_PER_ROW)


func _new_prop(index: int, cell: Vector2i) -> Sprite2D:
	var s := Sprite2D.new()
	s.texture = props_tex
	s.hframes = 8
	s.vframes = 4
	s.frame_coords = _prop_frame(index)
	s.centered = true
	s.offset = Vector2(0, -14)
	s.position = Vector2(cell.x * TILE + 4, cell.y * TILE + 7)
	props.add_child(s)
	return s


func _build_props() -> void:
	var w := sim.world
	for y in w.h:
		for x in w.w:
			var cell := Vector2i(x, y)
			match w.tile_at(cell):
				Defs.Tile.TREE:
					var t := _new_prop(0 if (cell.x * 5 + cell.y) % 2 == 0 else 1, cell)
					tree_props.append(t)
				Defs.Tile.ROCK:
					_new_prop(2 if (cell.x + cell.y) % 2 == 0 else 3, cell)
				Defs.Tile.BUSH:
					var b := _new_prop(4, cell)
					bush_props.append(b)
				Defs.Tile.WELL:
					_new_prop(6, cell)
				Defs.Tile.ALTAR:
					altar_prop = _new_prop(7, cell)
				Defs.Tile.SHELTER:
					shelter_prop = _new_prop(9, cell)
				Defs.Tile.OBELISK:
					obelisk_prop = _new_prop(27, cell)
					obelisk_glow = Sprite2D.new()
					obelisk_glow.texture = load("res://assets/light.png")
					obelisk_glow.centered = true
					obelisk_glow.scale = Vector2(1.4, 1.4)
					obelisk_glow.modulate = Color(0.223529, 0.815686, 0.847059, 0.0)
					var glow_mat := CanvasItemMaterial.new()
					glow_mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
					obelisk_glow.material = glow_mat
					obelisk_glow.position = Vector2(cell.x * TILE + 4, cell.y * TILE + 4)
					props.add_child(obelisk_glow)
				Defs.Tile.FIRE:
					fire_prop = _new_prop(16, cell)
	if fire_prop == null:
		fire_prop = _new_prop(16, w.fire_cell)
	# original village furniture, inspired by the reference layout but drawn here
	var furniture := [
		[Vector2i(18, 10), 28], [Vector2i(30, 10), 28],
		[Vector2i(18, 20), 28], [Vector2i(30, 20), 28],
		[Vector2i(17, 12), 29], [Vector2i(31, 12), 29],
		[Vector2i(22, 9), 30], [Vector2i(26, 9), 30],
		[Vector2i(22, 21), 30], [Vector2i(26, 21), 30],
		[Vector2i(18, 18), 31], [Vector2i(30, 18), 31],
	]
	for item in furniture:
		var cell: Vector2i = item[0]
		_new_prop(int(item[1]), cell)


func refresh(dt: float) -> void:
	if sim == null:
		return
	_camera_x = lerpf(_camera_x, _camera_target, clampf(dt * 7.0, 0.0, 1.0))
	_camera_y = lerpf(_camera_y, _camera_target_y, clampf(dt * 7.0, 0.0, 1.0))
	villager_view.refresh(dt)
	_refresh_bushes()
	_refresh_water()
	_refresh_altar()
	_refresh_obelisk()
	_refresh_shelter()
	_refresh_fire(dt)
	_refresh_wolves()
	_refresh_corpses()
	_refresh_homes()
	_refresh_trees(dt)
	graves.tick()
	rain.tick(dt, sim.world.rain)
	ambient.tick(dt)
	_refresh_season()
	_refresh_night()
	_refresh_shake(dt)
	fx.tick(dt)


func _refresh_bushes() -> void:
	var w := sim.world
	var col := _foliage_colour()
	for i in mini(w.bushes.size(), bush_props.size()):
		var ready: int = w.bush_ready[i]
		if _bush_ready_cache.size() > i and _bush_ready_cache[i] != ready:
			_bush_ready_cache[i] = ready
			bush_props[i].frame_coords = _prop_frame(4 if ready == 1 else 5)
		bush_props[i].modulate = col


func _foliage_colour() -> Color:
	match sim.season():
		Defs.Season.AUTUMN:
			return Color(1.12, 0.82, 0.56)
		Defs.Season.WINTER:
			return Color(0.82, 0.90, 1.0)
	return Color(1, 1, 1)


func _refresh_water() -> void:
	var phase := int(sim.tick / 36) % 2
	if phase == _water_phase:
		return
	_water_phase = phase
	for c in water_cells:
		ground.set_cell(c, 0, _ground_atlas(c, phase))


func _refresh_altar() -> void:
	if altar_prop == null:
		return
	var active := sim.god.omen_active
	if active != _altar_active:
		_altar_active = active
		altar_prop.frame_coords = _prop_frame(8 if active else 7)


func _refresh_obelisk() -> void:
	if obelisk_prop == null or obelisk_glow == null:
		return
	var age := sim.tick - sim.obelisk_last_tick
	var a := 0.0
	if age >= 0 and age < 180:
		a = 1.0 - float(age) / 180.0
	obelisk_glow.modulate.a = 0.28 + a * 0.62


func _refresh_shelter() -> void:
	if shelter_prop == null:
		return
	if sim.world.shelter_stage != _shelter_stage:
		_shelter_stage = sim.world.shelter_stage
		shelter_prop.frame_coords = _prop_frame(9 + clampi(_shelter_stage, 0, 2))


func _refresh_fire(dt: float) -> void:
	if fire_prop == null:
		return
	_fire_lit = sim.world.fire_lit
	if _fire_lit:
		_fire_t += dt
		var f := int(_fire_t * 8.0) % 4
		fire_prop.frame_coords = _prop_frame(16 + f)
		if fire_glow != null:
			fire_glow.modulate.a = 0.45 + 0.12 * sin(_fire_t * 9.0)
	else:
		fire_prop.frame_coords = _prop_frame(20)


func _refresh_wolves() -> void:
	for i in wolf_sprites.size():
		var s := wolf_sprites[i]
		var shd := wolf_shadows[i]
		if i >= sim.wolves.size() or not sim.wolves[i].alive:
			s.visible = false
			shd.visible = false
			continue
		var wolf: Wolf = sim.wolves[i]
		var base := Vector2(wolf.pos.x * 8.0, wolf.pos.y * 8.0 + 4.0).round()
		s.visible = true
		s.position = base
		shd.visible = true
		shd.position = base + Vector2(0, -1)
		var f := int(sim.tick / 8) % 4
		if wolf.bite_cd > sim.cfg.wolf_bite_cooldown - 0.35:
			f = 4 + int(sim.tick / 6) % 2
		s.frame_coords = Vector2i(f, 0)
		s.flip_h = wolf.target_id >= 0 and sim.villagers[wolf.target_id].pos.x < wolf.pos.x


func _refresh_corpses() -> void:
	for i in corpse_props.size():
		var s := corpse_props[i]
		if i >= sim.world.corpses.size():
			s.visible = false
			continue
		var c := sim.world.corpses[i]
		s.visible = true
		s.position = Vector2(c.x * 8.0 + 4.0, c.y * 8.0 + 7.0)


func _refresh_homes() -> void:
	var homes := sim.world.home_cells
	for i in home_props.size():
		var s := home_props[i]
		if i >= homes.size():
			s.visible = false
			if i < smoke_props.size():
				smoke_props[i].visible = false
			continue
		var c: Vector2i = homes[i]
		var stage: int = sim.world.home_stages[i]
		s.visible = true
		s.position = Vector2(c.x * 8 + 4, c.y * 8 + 7)
		s.frame_coords = _prop_frame(23 + clampi(stage, 0, 2))
		s.modulate = Color(0.84, 0.90, 1.0) if sim.is_winter() else Color(1, 1, 1)
		var sm := smoke_props[i]
		if stage >= 3:
			sm.visible = true
			sm.position = Vector2(c.x * 8 + 6 + round(sin(_sway_t * 0.9 + i) * 1.5), c.y * 8 + 7 - 22)
			sm.frame = (int(sim.tick / 12) + i) % 3
		else:
			sm.visible = false


func _refresh_night() -> void:
	var progress := sim.day_progress()
	var dark := 0.0
	if progress >= sim.cfg.night_start:
		dark = 0.62
	elif progress >= sim.cfg.dusk_start:
		var t := (progress - sim.cfg.dusk_start) / maxf(0.001, sim.cfg.night_start - sim.cfg.dusk_start)
		dark = 0.62 * t
	night.set_light(0, sim.world.centre(sim.world.fire_cell) * TILE, 1.0 if sim.world.fire_lit else 0.35)
	night.set_light(1, sim.world.centre(sim.world.altar_cell) * TILE, 0.7 if sim.god.omen_active else 0.0)
	# the two free slots are the first two finished homes: warm windows at night
	var lit := 0
	for i in mini(sim.world.home_cells.size(), 2):
		if sim.world.home_stages[i] < sim.cfg.home_stages:
			continue
		night.set_light(2 + lit, sim.world.centre(sim.world.home_cells[i]) * TILE, 0.45 if dark > 0.05 else 0.0)
		lit += 1
	for i in range(lit, 2):
		night.set_light(2 + i, Vector2.ZERO, 0.0)
	night.set_darkness(dark)


func _refresh_trees(dt: float) -> void:
	_sway_t += dt
	var base_col := _foliage_colour()
	for i in tree_props.size():
		var s := tree_props[i]
		s.offset.x = 1.0 if sin(_sway_t * 1.1 + float(i) * 0.7) > 0.94 else 0.0
		# fade a canopy when a villager is walking behind it
		var alpha := 1.0
		for v in sim.villagers:
			if not v.alive:
				continue
			var vx := v.pos.x * 8.0
			var vy := v.pos.y * 8.0
			if absf(vx - s.position.x) <= 10.0 and vy < s.position.y and s.position.y - vy < 18.0:
				alpha = 0.45
				break
		var col := base_col
		col.a = alpha
		s.modulate = col


func _refresh_season() -> void:
	if tint == null:
		return
	var col := Color(1.0, 1.0, 1.0)
	match sim.season():
		Defs.Season.SPRING:
			col = Color(1.0, 1.0, 1.0)
		Defs.Season.SUMMER:
			col = Color(1.04, 1.0, 0.94)
		Defs.Season.AUTUMN:
			col = Color(1.03, 0.96, 0.86)
		Defs.Season.WINTER:
			col = Color(0.88, 0.94, 1.02)
	var p := sim.day_progress()
	var warm := 0.0
	if p < sim.cfg.dawn_end:
		warm = 1.0 - p / maxf(0.001, sim.cfg.dawn_end)
	elif p > sim.cfg.dusk_start and p < sim.cfg.night_start:
		warm = (p - sim.cfg.dusk_start) / maxf(0.001, sim.cfg.night_start - sim.cfg.dusk_start)
	if warm > 0.0:
		col = col.lerp(Color(1.10, 0.94, 0.82), warm * 0.55)
	if sim.world.rain:
		col = Color(col.r * 0.84, col.g * 0.88, col.b * 0.94)
	tint.color = col
	if snow != null:
		snow.visible = sim.is_winter()


func focus_on_cell(cell: Vector2i) -> void:
	var max_x := maxf(0.0, sim.world.w * TILE - VIEW_W)
	var max_y := maxf(0.0, sim.world.h * TILE - VIEW_H)
	_camera_target = clampf(cell.x * TILE + TILE * 0.5 - VIEW_W * 0.5, 0.0, max_x)
	_camera_target_y = clampf(cell.y * TILE + TILE * 0.5 - VIEW_H * 0.5, 0.0, max_y)


func shake(seconds: float, amplitude: float) -> void:
	_shake_t = maxf(_shake_t, seconds)
	_shake_amp = maxf(_shake_amp, amplitude)


func _refresh_shake(dt: float) -> void:
	var shake := Vector2.ZERO
	if _shake_t > 0.0:
		_shake_t -= dt
		var a := _shake_amp * clampf(_shake_t * 4.0, 0.0, 1.0)
		shake = Vector2(sin(sim.tick * 2.3), cos(sim.tick * 3.1)).round() * a
		if _shake_t <= 0.0:
			_shake_amp = 0.0
	position = Vector2(-_camera_x, -_camera_y) + shake


func world_to_cell(local: Vector2) -> Vector2i:
	return Vector2i(floori((local - position).x / TILE), floori((local - position).y / TILE))


func villager_at(local: Vector2) -> int:
	var p := local - position
	var best := -1
	var best_d := 0.9
	for v in sim.villagers:
		if not v.alive:
			continue
		var d := v.pos.distance_to(p / TILE)
		if d < best_d:
			best_d = d
			best = v.id
	return best

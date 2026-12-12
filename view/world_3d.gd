class_name World3DView
extends Node3D
## 3D presentation of the same simulation: one textured ground mesh (one
## draw call), billboarded quad sprites for every standing thing, a tilted
## orthographic camera, directional sun with shadows, and point lights at
## the fire/altar. The sim is plain data; this view only reads it.

var sim: Sim
var selected_id: int = 0
var targeting_act: int = -1
var pending_tile: Vector2i = Vector2i(-99, -99)

var camera: Camera3D
var sun: DirectionalLight3D
var world_env: WorldEnvironment
var environment: Environment
var fire_light: OmniLight3D
var altar_light: OmniLight3D

var villager_nodes: Array[MeshInstance3D] = []
var wolf_nodes: Array[MeshInstance3D] = []
var fire_node: MeshInstance3D
var object_nodes: Array[MeshInstance3D] = []
var object_cells: Array[Vector2i] = []
var object_kinds: Array[int] = []  # 0 tree, 1 rock, 2 berry, 3 well, 4 altar, 5 shelter
var selection_ring: MeshInstance3D
var highlight_nodes: Array[MeshInstance3D] = []

var villager_mats: Array = []  # [row][frame] -> Material
var wolf_mats: Array = []
var fire_mats: Array = []
var tile_mats: Array = []      # [tile index] -> Material
var burst_mats_miracle: Array = []
var burst_mats_punish: Array = []
var omen_mats: Array = []

var _bursts: Array[MeshInstance3D] = []
var _burst_life: Array[float] = []
var _burst_kind: Array[int] = []
var _omens: Array[MeshInstance3D] = []
var _labels: Array[Label3D] = []
var _label_life: Array[float] = []
var _wolf_prev: Array[Vector2] = []
var _time: float = 0.0

func _ready() -> void:
	_build_lighting()
	_build_materials()
	for i in range(6):
		villager_nodes.append(_make_quad(Vector2(0.85, 1.25)))
	for i in range(4):
		wolf_nodes.append(_make_quad(Vector2(1.1, 0.75)))
		_wolf_prev.append(Vector2.ZERO)
	fire_node = _make_quad(Vector2(0.8, 1.2))
	for i in range(6):
		highlight_nodes.append(_make_quad(Vector2(0.35, 0.35)))
		highlight_nodes[i].visible = false
	selection_ring = _make_selection_ring()
	_build_fx_pools()

func _build_lighting() -> void:
	camera = Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = 30.0
	camera.position = Vector3(29, 27, 34)
	add_child(camera)
	camera.look_at(Vector3(29, 0, 15), Vector3.UP)
	camera.current = true
	print("CAMERA pos=", camera.global_position, " fwd=", -camera.global_transform.basis.z, " size=", camera.size)
	sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, -38, 0)
	sun.light_color = Color(1.0, 0.96, 0.88)
	sun.light_energy = 1.15
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 120.0
	add_child(sun)
	world_env = WorldEnvironment.new()
	environment = Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color(0.051, 0.043, 0.078)
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color(0.85, 0.88, 1.0)
	environment.ambient_light_energy = 0.85
	environment.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	world_env.environment = environment
	add_child(world_env)
	fire_light = OmniLight3D.new()
	fire_light.light_color = Color(0.91, 0.57, 0.23)
	fire_light.light_energy = 1.6
	fire_light.omni_range = 7.0
	fire_light.position = Vector3(20.5, 1.2, 15.5)
	add_child(fire_light)
	altar_light = OmniLight3D.new()
	altar_light.light_color = Color(0.4, 0.85, 0.9)
	altar_light.light_energy = 0.0
	altar_light.omni_range = 5.0
	altar_light.position = Vector3(25.5, 1.2, 15.5)
	add_child(altar_light)

func _mat(tex: Texture2D) -> StandardMaterial3D:
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_texture = tex
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
	m.alpha_scissor_threshold = 0.5
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.shading_mode = BaseMaterial3D.SHADING_MODE_PER_PIXEL
	return m

func _atlas(tex: Texture2D, x: int, y: int, w: int, h: int) -> AtlasTexture:
	var at: AtlasTexture = AtlasTexture.new()
	at.atlas = tex
	at.region = Rect2(x, y, w, h)
	return at

func _build_materials() -> void:
	var vtex: Texture2D = load("res://assets/villagers.png")
	for r in range(6):
		var row: Array = []
		for c in range(13):
			row.append(_mat(_atlas(vtex, c * 8, r * 12, 8, 12)))
		villager_mats.append(row)
	var wtex: Texture2D = load("res://assets/wolf.png")
	var wrow: Array = []
	for c in range(7):
		wrow.append(_mat(_atlas(wtex, c * 12, 0, 12, 8)))
	wolf_mats.append(wrow)
	var ftex: Texture2D = load("res://assets/fire.png")
	var frow: Array = []
	for c in range(5):
		frow.append(_mat(_atlas(ftex, c * 8, 0, 8, 12)))
	fire_mats.append(frow)
	var ttex: Texture2D = load("res://assets/tiles.png")
	for idx in range(24):
		var m: StandardMaterial3D = _mat(_atlas(ttex, (idx % 8) * 8, (idx / 8) * 8, 8, 8))
		if idx == World.TILE_ALTAR_ACTIVE:
			m.albedo_color = Color(0.55, 1.05, 1.1)  # divine cyan tint on the active altar
		tile_mats.append(m)
	var mtex: Texture2D = load("res://assets/miracle.png")
	for c in range(8):
		burst_mats_miracle.append(_mat(_atlas(mtex, c * 16, 0, 16, 16)))
	var ptex: Texture2D = load("res://assets/punish.png")
	for c in range(6):
		burst_mats_punish.append(_mat(_atlas(ptex, c * 16, 0, 16, 16)))
	var otex: Texture2D = load("res://assets/omen.png")
	for c in range(6):
		omen_mats.append(_mat(_atlas(otex, c * 8, 0, 8, 8)))

func _make_quad(size: Vector2) -> MeshInstance3D:
	var q: QuadMesh = QuadMesh.new()
	q.size = size
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.mesh = q
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	add_child(mi)
	return mi

func _make_selection_ring() -> MeshInstance3D:
	var torus: TorusMesh = TorusMesh.new()
	torus.inner_radius = 0.30
	torus.outer_radius = 0.42
	torus.rings = 24
	torus.ring_segments = 8
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.mesh = torus
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_color = Color(0.85, 0.83, 0.78)
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	mi.position = Vector3(0, 0.03, 0)
	add_child(mi)
	return mi

func _build_fx_pools() -> void:
	for i in range(10):
		var mi: MeshInstance3D = _make_quad(Vector2(2.2, 2.2))
		mi.visible = false
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_bursts.append(mi)
		_burst_life.append(0.0)
		_burst_kind.append(0)
	for i in range(6):
		var o: MeshInstance3D = _make_quad(Vector2(0.8, 0.8))
		o.visible = false
		o.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_omens.append(o)
	for i in range(10):
		var l: Label3D = Label3D.new()
		l.font_size = 48
		l.pixel_size = 0.006
		l.modulate = Color(0.85, 0.83, 0.78)
		l.outline_size = 8
		l.outline_modulate = Color(0.05, 0.04, 0.08)
		l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		l.visible = false
		add_child(l)
		_labels.append(l)
		_label_life.append(0.0)
	# Selection target markers use a plain cyan material.
	var cm: StandardMaterial3D = StandardMaterial3D.new()
	cm.albedo_color = Color(0.22, 0.82, 0.85)
	cm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	cm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	for h in highlight_nodes:
		h.material_override = cm

func set_sim(sim_ref: Sim) -> void:
	sim = sim_ref
	if sim == null:
		return
	_build_ground()
	_build_objects()
	fire_light.position = Vector3(sim.world.fire_tile.x + 0.5, 1.2, sim.world.fire_tile.y + 0.5)
	altar_light.position = Vector3(sim.world.altar_tile.x + 0.5, 1.2, sim.world.altar_tile.y + 0.5)

func _build_ground() -> void:
	var w: World = sim.world
	var verts: PackedVector3Array = []
	var norms: PackedVector3Array = []
	var uvs: PackedVector2Array = []
	var idxs: PackedInt32Array = []
	var vi: int = 0
	for y in range(World.H):
		for x in range(World.W):
			var g: int = w.ground[World.idx_of(x, y)]
			var base: int = g
			if g in [World.TILE_TREE_A, World.TILE_TREE_B, World.TILE_ROCK_A, World.TILE_ROCK_B, World.TILE_BERRY_FULL]:
				base = World.TILE_GRASS_A
			elif g in [World.TILE_WELL, World.TILE_ALTAR_IDLE, World.TILE_ALTAR_ACTIVE]:
				base = World.TILE_DIRT_A
			elif Vector2i(x, y) == w.shelter_tile:
				base = World.TILE_DIRT_B
			var u0: float = float((base % 8) * 8) / 64.0
			var v0: float = float((base / 8) * 8) / 24.0
			var u1: float = u0 + 8.0 / 64.0
			var v1: float = v0 + 8.0 / 24.0
			var corners: Array[Vector3] = [Vector3(x, 0, y), Vector3(x + 1, 0, y), Vector3(x + 1, 0, y + 1), Vector3(x, 0, y + 1)]
			var uvr: Array[Vector2] = [Vector2(u0, v0), Vector2(u1, v0), Vector2(u1, v1), Vector2(u0, v1)]
			for k in range(4):
				verts.append(corners[k])
				norms.append(Vector3.UP)
				uvs.append(uvr[k])
			idxs.append_array([vi, vi + 1, vi + 2, vi, vi + 2, vi + 3])
			vi += 4
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = norms
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_INDEX] = idxs
	var mesh: ArrayMesh = ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_texture = load("res://assets/tiles.png")
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	m.shading_mode = BaseMaterial3D.SHADING_MODE_PER_PIXEL
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)

func _build_objects() -> void:
	for s in object_nodes:
		s.queue_free()
	object_nodes.clear()
	object_cells.clear()
	object_kinds.clear()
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
	var sizes: Array[Vector2] = [Vector2(1.1, 1.1), Vector2(1.05, 1.05), Vector2(1.05, 1.05), Vector2(1.15, 1.15), Vector2(1.15, 1.15), Vector2(1.25, 1.25)]
	var sz: Vector2 = sizes[kind]
	var mi: MeshInstance3D = _make_quad(sz)
	mi.position = Vector3(cell.x + 0.5, sz.y * 0.5, cell.y + 0.5)
	if tile_idx >= 0:
		mi.material_override = tile_mats[tile_idx]
	mi.visible = kind != 5
	object_nodes.append(mi)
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

func _process(delta: float) -> void:
	_time += delta
	if sim == null:
		return
	for i in range(6):
		var v: Villager = sim.villagers[i]
		var mi: MeshInstance3D = villager_nodes[i]
		var bob: float = absf(sin(v.anim_time * 9.0)) * 0.06 if v.moving else 0.0
		mi.position = Vector3(v.pos.x, 0.62 + bob, v.pos.y)
		mi.material_override = villager_mats[i][frame_for(v)]
		mi.scale.x = 1.0 if v.facing_right else -1.0
		mi.visible = true
	for j in range(wolf_nodes.size()):
		var mi2: MeshInstance3D = wolf_nodes[j]
		if j < sim.wolves.size():
			var w: Sim.Wolf = sim.wolves[j]
			mi2.visible = true
			mi2.position = Vector3(w.pos.x, 0.38, w.pos.y)
			mi2.material_override = wolf_mats[0][int(w.anim_time * 6.0) % 4]
			if w.pos.x < _wolf_prev[j].x:
				mi2.scale.x = -1.0
			elif w.pos.x > _wolf_prev[j].x:
				mi2.scale.x = 1.0
			_wolf_prev[j] = w.pos
		else:
			mi2.visible = false
	var ft: Vector2i = sim.world.fire_tile
	fire_node.position = Vector3(ft.x + 0.5, 0.6, ft.y + 0.5)
	fire_node.material_override = fire_mats[0][int(sim.tick / 8) % 4] if sim.fire_lit else fire_mats[0][4]
	_update_objects()
	_update_fx(delta)
	_update_lighting_and_markers()
	# Selection ring + pending target marker follow their tiles.
	if selected_id >= 0 and selected_id < sim.villagers.size() and sim.villagers[selected_id].alive:
		var sv: Villager = sim.villagers[selected_id]
		selection_ring.visible = true
		selection_ring.position = Vector3(sv.pos.x, 0.03, sv.pos.y)
	else:
		selection_ring.visible = false

func _update_objects() -> void:
	var w: World = sim.world
	for i in range(object_nodes.size()):
		var kind: int = object_kinds[i]
		var cell: Vector2i = object_cells[i]
		var idx: int = World.idx_of(cell.x, cell.y)
		match kind:
			2:
				object_nodes[i].material_override = tile_mats[World.TILE_BERRY_FULL if w.berry_full[idx] == 1 else World.TILE_BERRY_EMPTY]
			4:
				object_nodes[i].material_override = tile_mats[World.TILE_ALTAR_ACTIVE if sim.tick < sim.altar_active_until_tick else World.TILE_ALTAR_IDLE]
			5:
				object_nodes[i].visible = sim.shelter_stage > 0
				if sim.shelter_stage > 0:
					object_nodes[i].material_override = tile_mats[World.TILE_SHELTER_1 + sim.shelter_stage - 1]

func _update_lighting_and_markers() -> void:
	var phase: int = sim.phase()
	var day_energy: float = 0.55
	match phase:
		Systems.PHASE_DAWN:
			day_energy = 0.42
		Systems.PHASE_DUSK:
			day_energy = 0.36
		Systems.PHASE_NIGHT:
			day_energy = 0.16
	environment.ambient_light_energy = day_energy
	sun.light_energy = 0.3 + day_energy * 0.7
	fire_light.light_energy = 1.6 if sim.fire_lit else 0.0
	altar_light.light_energy = 1.2 if sim.tick < sim.altar_active_until_tick else 0.0
	# Valid-target markers above villagers while aiming.
	var show: bool = targeting_act in [Sim.GOD_OMEN, Sim.GOD_DREAM, Sim.GOD_PUNISH]
	for i in range(6):
		var hn: MeshInstance3D = highlight_nodes[i]
		if show and sim.villagers[i].alive:
			hn.visible = true
			var v: Villager = sim.villagers[i]
			hn.position = Vector3(v.pos.x, 1.45 + 0.06 * sin(_time * 4.0 + float(i)), v.pos.y)
		else:
			hn.visible = false

func _update_fx(delta: float) -> void:
	for i in range(_bursts.size()):
		if _burst_life[i] > 0.0:
			_burst_life[i] -= delta
			var t: float = 1.0 - clampf(_burst_life[i] / 0.9, 0.0, 1.0)
			if _burst_kind[i] == 0:
				_bursts[i].material_override = burst_mats_miracle[mini(int(t * 8.0), 7)]
			else:
				_bursts[i].material_override = burst_mats_punish[mini(int(t * 6.0), 5)]
			if _burst_life[i] <= 0.0:
				_bursts[i].visible = false
	for i in range(_labels.size()):
		if _label_life[i] > 0.0:
			_label_life[i] -= delta
			_labels[i].position.y += 0.5 * delta
			_labels[i].modulate.a = clampf(_label_life[i] / 0.5, 0.0, 1.0)
			if _label_life[i] <= 0.0:
				_labels[i].visible = false
	for i in range(6):
		var v: Villager = sim.villagers[i]
		_omens[i].visible = v.omen_pending and v.alive
		if _omens[i].visible:
			_omens[i].position = Vector3(v.pos.x, 1.5 + 0.05 * sin(_time * 3.0), v.pos.y)
			_omens[i].material_override = omen_mats[int(sim.tick / 10) % 6]

func spawn_burst(kind: int, tile_pos: Vector2) -> void:
	for i in range(_bursts.size()):
		if _burst_life[i] <= 0.0:
			_burst_life[i] = 0.9
			_burst_kind[i] = kind
			_bursts[i].position = Vector3(tile_pos.x, 0.8, tile_pos.y)
			_bursts[i].visible = true
			return

func spawn_floating(text: String, tile_pos: Vector2) -> void:
	for i in range(_labels.size()):
		if _label_life[i] <= 0.0:
			_label_life[i] = 1.6
			_labels[i].text = text
			_labels[i].position = Vector3(tile_pos.x, 1.5, tile_pos.y)
			_labels[i].modulate.a = 1.0
			_labels[i].visible = true
			return

## Screen (viewport) coordinates -> tile-space position on the ground plane.
func screen_to_world(screen_pos: Vector2) -> Vector2:
	var origin: Vector3 = camera.project_ray_origin(screen_pos)
	var dir: Vector3 = camera.project_ray_normal(screen_pos)
	if absf(dir.y) < 0.0001:
		return Vector2.ZERO
	var t: float = -origin.y / dir.y
	var hit: Vector3 = origin + dir * t
	return Vector2(hit.x, hit.z)

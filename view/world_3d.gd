class_name World3DView
extends Node3D
## Phase 2: 3D presentation. Reads sim state only.
##
## Characters: KayKit Adventurers GLB (CC0) with real skeletons/animation clips,
## mapped to game states. Scenery: Kenney Nature/Survival/Fantasy Town models
## (CC0) batched into MultiMeshes. One directional sun/moon that shifts by day
## phase, ambient light, distance fog, a warm fire light without shadows.
## Cyan (#39d0d8) is reserved for divine effects.

const CLIP_IDLE: String = "Idle"
const CLIP_WALK: String = "Walking_A"
const CLIP_RUN: String = "Running_A"
const CLIP_PRAY: String = "Spellcasting"
const CLIP_SIT: String = "Sit_Floor_Idle"
const CLIP_LIE: String = "Lie_Down"
const CLIP_INTERACT: String = "Interact"
const CLIP_HIT: String = "Hit_A"
const CLIP_DEATH: String = "Death_A"

const C_CYAN: Color = Color(0.224, 0.816, 0.847)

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

var homes: Array[Node3D] = []
var home_stage_nodes: Array[Array] = []
var vault_shelter_parts: Array[Node3D] = []
var villagers: Array[Node3D] = []
var villager_anim: Array[AnimationPlayer] = []
var villager_current: Array[String] = []
var villager_prev_pos: Array[Vector3] = []
var wolf_root: Node3D
var wolf_legs: Array[Node3D] = []
var fire_root: Node3D
var well_root: Node3D
var altar_root: Node3D
var altar_glow: MeshInstance3D
var shelter_root: Node3D
var shelter_parts: Array[Node3D] = []

var tree_mm: MultiMeshInstance3D
var rock_mm: MultiMeshInstance3D
var bush_mm: MultiMeshInstance3D
var grass_mm: MultiMeshInstance3D
var bush_cells: Array[Vector2i] = []
var ground_mesh: MeshInstance3D
var water_mesh: MeshInstance3D

var selection_ring: MeshInstance3D
var highlight_nodes: Array[MeshInstance3D] = []
var halos: Array[MeshInstance3D] = []
var halo_labels: Array[Label3D] = []
var action_icons: Array[Sprite3D] = []

var _bursts: Array[MeshInstance3D] = []
var _burst_life: Array[float] = []
var _burst_kind: Array[int] = []
var _omens: Array[MeshInstance3D] = []
var _labels: Array[Label3D] = []
var _label_life: Array[float] = []
var _time: float = 0.0
var _fire_phase: float = 0.0
var low_quality: bool = false
var _icon_tex: Texture2D

func _ready() -> void:
	_icon_tex = load("res://assets/icons.png")
	_build_environment()
	_build_camera()
	_build_characters()
	wolf_root = _build_wolf_placeholder()
	add_child(wolf_root)
	fire_root = _instance_scene("res://assets/models/campfire.glb", 0.55)
	add_child(fire_root)
	well_root = _instance_scene("res://assets/models/well.glb", 0.42)
	add_child(well_root)
	altar_root = Node3D.new()
	add_child(altar_root)
	var plinth: Node3D = _instance_scene("res://assets/models/altar.glb", 0.5)
	altar_root.add_child(plinth)
	var bust: Node3D = _instance_scene("res://assets/models/altar_top.glb", 0.45)
	bust.position = Vector3(0, 1.05, 0)
	altar_root.add_child(bust)
	altar_glow = _make_glow_sphere(0.20, C_CYAN)
	altar_glow.position = Vector3(0, 1.55, 0)
	altar_glow.visible = false
	altar_root.add_child(altar_glow)
	shelter_root = Node3D.new()
	add_child(shelter_root)
	var posts: Node3D = Node3D.new()
	for p in [Vector3(-0.5, 0, -0.5), Vector3(0.5, 0, -0.5), Vector3(-0.5, 0, 0.5), Vector3(0.5, 0, 0.5)]:
		var f: Node3D = _instance_scene("res://assets/models/fence.glb", 0.44)
		f.position = p
		posts.add_child(f)
	shelter_root.add_child(posts)
	var tent: Node3D = _instance_scene("res://assets/models/tent.glb", 0.5)
	shelter_root.add_child(tent)
	shelter_parts = [posts, tent]
	selection_ring = _build_ring()
	add_child(selection_ring)
	_build_fx_pools()
	_build_markers()
	_build_homes()

## Each villager raises their own house in three stages: frame, walls, roof.
func _build_homes() -> void:
	var wood: Color = Color(0.36, 0.25, 0.18)
	var plaster: Color = Color(0.72, 0.67, 0.58)
	var roof_col: Color = Color(0.42, 0.24, 0.20)
	for i in range(MAX_VILLAGERS):
		var root: Node3D = Node3D.new()
		root.name = "Home%d" % i
		add_child(root)
		var stage1: Node3D = Node3D.new()
		for p in [Vector3(-0.55, 0, -0.55), Vector3(0.55, 0, -0.55), Vector3(-0.55, 0, 0.55), Vector3(0.55, 0, 0.55)]:
			var post: MeshInstance3D = _make_box(Vector3(0.10, 1.0, 0.10), wood)
			post.position = p + Vector3(0, 0.5, 0)
			stage1.add_child(post)
		var beam: MeshInstance3D = _make_box(Vector3(1.25, 0.10, 0.10), wood)
		beam.position = Vector3(0, 1.0, -0.55)
		stage1.add_child(beam)
		root.add_child(stage1)
		var stage2: Node3D = Node3D.new()
		var wall_a: MeshInstance3D = _make_box(Vector3(1.2, 0.85, 0.10), plaster)
		wall_a.position = Vector3(0, 0.43, -0.55)
		stage2.add_child(wall_a)
		var wall_b: MeshInstance3D = _make_box(Vector3(1.2, 0.85, 0.10), plaster)
		wall_b.position = Vector3(0, 0.43, 0.55)
		stage2.add_child(wall_b)
		var wall_c: MeshInstance3D = _make_box(Vector3(0.10, 0.85, 1.0), plaster)
		wall_c.position = Vector3(-0.55, 0.43, 0)
		stage2.add_child(wall_c)
		var wall_d: MeshInstance3D = _make_box(Vector3(0.10, 0.85, 1.0), plaster)
		wall_d.position = Vector3(0.55, 0.43, 0)
		stage2.add_child(wall_d)
		root.add_child(stage2)
		var stage3: Node3D = Node3D.new()
		var roof: MeshInstance3D = MeshInstance3D.new()
		var prism: PrismMesh = PrismMesh.new()
		prism.size = Vector3(1.5, 0.72, 1.5)
		roof.mesh = prism
		var rm: StandardMaterial3D = StandardMaterial3D.new()
		rm.albedo_color = roof_col
		roof.material_override = rm
		roof.position = Vector3(0, 1.2, 0)
		stage3.add_child(roof)
		var chimney: MeshInstance3D = _make_box(Vector3(0.18, 0.4, 0.18), Color(0.45, 0.43, 0.45))
		chimney.position = Vector3(0.35, 1.4, -0.3)
		stage3.add_child(chimney)
		root.add_child(stage3)
		homes.append(root)
		home_stage_nodes.append([stage1, stage2, stage3])

func _update_homes() -> void:
	for i in range(MAX_VILLAGERS):
		var root: Node3D = homes[i]
		var stages: Array = home_stage_nodes[i]
		if i >= sim.villagers.size():
			root.visible = false
			continue
		var v: Villager = sim.villagers[i]
		root.visible = true
		root.position = Vector3(v.home_tile.x + 0.5, 0.0, v.home_tile.y + 0.5)
		for s in range(3):
			(stages[s] as Node3D).visible = v.home_stage > s

# --------------------------------------------------------------- environment
func _build_environment() -> void:
	world_env = WorldEnvironment.new()
	environment = Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color(0.055, 0.05, 0.085)
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color(0.62, 0.68, 0.86)
	environment.ambient_light_energy = 0.72
	environment.fog_enabled = true
	environment.fog_light_color = Color(0.20, 0.22, 0.30)
	environment.fog_density = 0.004
	environment.fog_sun_scatter = 0.2
	environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	environment.tonemap_exposure = 1.05
	world_env.environment = environment
	add_child(world_env)
	sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48, -32, 0)
	sun.light_color = Color(1.0, 0.94, 0.84)
	sun.light_energy = 1.2
	sun.shadow_enabled = not low_quality
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 42.0
	sun.shadow_bias = 0.03
	sun.shadow_normal_bias = 1.4
	add_child(sun)
	fire_light = OmniLight3D.new()
	fire_light.light_color = Color(0.95, 0.60, 0.24)
	fire_light.light_energy = 2.2
	fire_light.omni_range = 10.0
	fire_light.shadow_enabled = false
	add_child(fire_light)
	altar_light = OmniLight3D.new()
	altar_light.light_color = C_CYAN
	altar_light.light_energy = 0.0
	altar_light.omni_range = 7.0
	altar_light.shadow_enabled = false
	add_child(altar_light)

func _build_camera() -> void:
	camera = Camera3D.new()
	camera.projection = Camera3D.PROJECTION_PERSPECTIVE
	camera.fov = 44.0
	camera.position = Vector3(20, 31, 46)
	add_child(camera)
	camera.look_at(Vector3(20, 0, 15), Vector3.UP)
	camera.current = true

# ------------------------------------------------------------------ helpers
func _instance_scene(path: String, scale: float) -> Node3D:
	var root: Node3D = Node3D.new()
	var ps: PackedScene = load(path) as PackedScene
	if ps == null:
		var ph: MeshInstance3D = _make_box(Vector3(0.6, 0.6, 0.6), Color(1, 0, 1))
		root.add_child(ph)
		return root
	var inst: Node3D = ps.instantiate() as Node3D
	inst.scale = Vector3.ONE * scale
	root.add_child(inst)
	return root

func _make_box(size: Vector3, color: Color) -> MeshInstance3D:
	var bm: BoxMesh = BoxMesh.new()
	bm.size = size
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.mesh = bm
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_color = color
	mi.material_override = m
	return mi

func _make_glow_sphere(radius: float, color: Color) -> MeshInstance3D:
	var sm: SphereMesh = SphereMesh.new()
	sm.radius = radius
	sm.height = radius * 2.0
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.mesh = sm
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_color = color
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = 3.0
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	return mi

func _build_ring() -> MeshInstance3D:
	var torus: TorusMesh = TorusMesh.new()
	torus.inner_radius = 0.34
	torus.outer_radius = 0.42
	torus.rings = 24
	torus.ring_segments = 6
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.mesh = torus
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_color = Color(0.85, 0.83, 0.78)
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi

# --------------------------------------------------------------- characters
const CHARACTER_SCENES: Array[String] = [
	"res://assets/models/characters/Barbarian.glb",
	"res://assets/models/characters/Knight.glb",
	"res://assets/models/characters/Mage.glb",
	"res://assets/models/characters/Rogue.glb",
	"res://assets/models/characters/Rogue_Hooded.glb",
	"res://assets/models/characters/Mage.glb",  # 6th mind reuses the mage silhouette, tinted
]

const MAX_VILLAGERS: int = 12

func _build_characters() -> void:
	for i in range(MAX_VILLAGERS):
		var ps: PackedScene = load(CHARACTER_SCENES[i % CHARACTER_SCENES.size()]) as PackedScene
		var root: Node3D = Node3D.new()
		root.name = "V%d" % i
		var body: Node3D = ps.instantiate() as Node3D
		body.name = "Body"
		body.scale = Vector3.ONE * 0.62
		root.add_child(body)
		root.position = Vector3(0, 0, -50)
		root.visible = false
		add_child(root)
		var ap: AnimationPlayer = _find_animation_player(root)
		villagers.append(root)
		villager_anim.append(ap)
		villager_current.append("")
		villager_prev_pos.append(Vector3.ZERO)
		if ap != null:
			var idle: Animation = ap.get_animation(CLIP_IDLE)
			if idle != null:
				idle.loop_mode = Animation.LOOP_LINEAR
			ap.play(CLIP_IDLE)
			villager_current[i] = CLIP_IDLE
		# Muted tints so repeated models still read as different people.
		if i % 5 == 4:
			_tint_skin(root, Color(0.82, 0.78, 0.70))
		elif i >= 5:
			_tint_skin(root, Color(0.74, 0.80, 0.78))

func _find_animation_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for c in node.get_children():
		var r: AnimationPlayer = _find_animation_player(c)
		if r != null:
			return r
	return null

func _tint_skin(node: Node, tint: Color) -> void:
	if node is MeshInstance3D:
		var mi: MeshInstance3D = node
		var mat: Material = mi.get_active_material(0)
		if mat is StandardMaterial3D:
			# Duplicate so only this villager is tinted.
			var dup: StandardMaterial3D = (mat as StandardMaterial3D).duplicate() as StandardMaterial3D
			dup.albedo_color = dup.albedo_color.lerp(tint, 0.35)
			mi.material_override = dup
	for c2 in node.get_children():
		_tint_skin(c2, tint)

func _set_clip(i: int, clip: String) -> void:
	var ap: AnimationPlayer = villager_anim[i]
	if ap == null or villager_current[i] == clip:
		return
	if not ap.has_animation(clip):
		return
	var anim: Animation = ap.get_animation(clip)
	if anim != null:
		anim.loop_mode = Animation.LOOP_LINEAR if clip in [CLIP_IDLE, CLIP_WALK, CLIP_RUN, CLIP_PRAY, CLIP_SIT, CLIP_LIE] else Animation.LOOP_NONE
	ap.play(clip, 0.18)
	villager_current[i] = clip

func _clip_for(v: Villager) -> String:
	if not v.alive:
		return CLIP_DEATH
	if v.action == Villager.ACT_SLEEP:
		return CLIP_LIE
	if v.action == Villager.ACT_PRAY:
		return CLIP_PRAY
	if v.action == Villager.ACT_EAT or v.action == Villager.ACT_OFFER:
		return CLIP_INTERACT
	if v.action == Villager.ACT_FLEE:
		return CLIP_RUN
	if v.moving:
		return CLIP_WALK
	return CLIP_IDLE

# ------------------------------------------------------------------- wolves
func _build_wolf_placeholder() -> Node3D:
	# Quaternius animals need a manual browser download (see CREDITS); until
	# then the wolves are a low-poly primitive placeholder.
	var root: Node3D = Node3D.new()
	root.name = "Wolves"
	var body: MeshInstance3D = _make_box(Vector3(0.80, 0.32, 0.38), Color(0.30, 0.29, 0.34))
	body.position = Vector3(0, 0.36, 0)
	root.add_child(body)
	var head: MeshInstance3D = _make_box(Vector3(0.28, 0.26, 0.28), Color(0.36, 0.35, 0.40))
	head.position = Vector3(0.42, 0.45, 0)
	root.add_child(head)
	for lx in [-0.26, 0.26]:
		for lz in [-0.13, 0.13]:
			var leg: MeshInstance3D = _make_box(Vector3(0.09, 0.30, 0.09), Color(0.24, 0.23, 0.28))
			leg.position = Vector3(lx, 0.15, lz)
			root.add_child(leg)
	return root

# -------------------------------------------------------------------- props
static func _mesh_material(scene_root: Node) -> Array:
	# Returns [Mesh, Material] from the first MeshInstance3D found in a scene.
	if scene_root is MeshInstance3D:
		var mi: MeshInstance3D = scene_root
		var mat: Material = null
		if mi.mesh != null and mi.mesh.get_surface_count() > 0:
			mat = mi.get_active_material(0)
		if mat == null:
			mat = mi.material_override
		return [mi.mesh, mat]
	for c in scene_root.get_children():
		var r: Array = _mesh_material(c)
		if r[0] != null:
			return r
	return [null, null]

func _make_multimesh(scene_path: String, cells: Array[Vector2i], base_scale: float,
		scale_spread: float, colors: Array[Color] = []) -> MultiMeshInstance3D:
	var ps: PackedScene = load(scene_path) as PackedScene
	if ps == null or cells.is_empty():
		return null
	var probe: Node3D = ps.instantiate() as Node3D
	var mmesh: Array = _mesh_material(probe)
	var mesh: Mesh = mmesh[0] as Mesh
	var mat: Material = mmesh[1] as Material
	probe.free()
	if mesh == null:
		return null
	var mm: MultiMesh = MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = cells.size()
	var mmi: MultiMeshInstance3D = MultiMeshInstance3D.new()
	# Explicit AABB: transforms are written after the node exists, and a stale
	# AABB gets the whole forest frustum-culled on some drivers (seen in WebGL).
	mmi.custom_aabb = AABB(Vector3(-60, -10, -60), Vector3(160, 60, 160))
	mmi.multimesh = mm
	# No material override: the mesh's own per-surface materials (foliage vs
	# trunk) must survive, otherwise every surface takes the first one.
	for i in range(cells.size()):
		var c: Vector2i = cells[i]
		var h: float = float((c.x * 37 + c.y * 19) % 100) / 100.0
		var s: float = base_scale + h * scale_spread
		var basis: Basis = Basis().scaled(Vector3(s, s, s)).rotated(Vector3.UP, h * TAU)
		mm.set_instance_transform(i, Transform3D(basis, Vector3(c.x + 0.5, 0.0, c.y + 0.5)))
	return mmi

func set_sim(sim_ref: Sim) -> void:
	sim = sim_ref
	if sim == null:
		return
	_build_ground()
	for mmi in [tree_mm, rock_mm, bush_mm, grass_mm, ground_mesh, water_mesh]:
		if mmi != null:
			mmi.queue_free()
	tree_mm = null; rock_mm = null; bush_mm = null; grass_mm = null
	ground_mesh = null; water_mesh = null
	bush_cells.clear()
	_build_ground()
	_build_props()
	var w: World = sim.world
	fire_root.position = Vector3(w.fire_tile.x + 0.5, 0.0, w.fire_tile.y + 0.5)
	fire_light.position = Vector3(w.fire_tile.x + 0.5, 1.6, w.fire_tile.y + 0.5)
	well_root.position = Vector3(w.well_tile.x + 0.5, 0.0, w.well_tile.y + 0.5)
	altar_root.position = Vector3(w.altar_tile.x + 0.5, 0.0, w.altar_tile.y + 0.5)
	altar_light.position = Vector3(w.altar_tile.x + 0.5, 2.2, w.altar_tile.y + 0.5)
	shelter_root.position = Vector3(w.shelter_tile.x + 0.5, 0.0, w.shelter_tile.y + 0.5)
	for i in range(6):
		villager_prev_pos[i] = Vector3(sim.villagers[i].pos.x, 0, sim.villagers[i].pos.y)

func _build_props() -> void:
	var w: World = sim.world
	var trees: Array[Vector2i] = []
	var rocks: Array[Vector2i] = []
	var bushes: Array[Vector2i] = []
	var grass: Array[Vector2i] = []
	for y in range(World.H):
		for x in range(World.W):
			var g: int = w.ground[World.idx_of(x, y)]
			var c: Vector2i = Vector2i(x, y)
			if g == World.TILE_TREE_A or g == World.TILE_TREE_B:
				trees.append(c)
			elif g == World.TILE_ROCK_A or g == World.TILE_ROCK_B:
				rocks.append(c)
			elif g == World.TILE_BERRY_FULL:
				bushes.append(c)
				bush_cells.append(c)
			elif g == World.TILE_GRASS_A and (x * 7 + y * 3) % 17 == 0:
				grass.append(c)
	tree_mm = _procedural_trees(trees)
	rock_mm = _procedural_rocks(rocks)
	bush_mm = _procedural_bushes(bushes)
	for mmi in [tree_mm, rock_mm, bush_mm]:
		if mmi != null and mmi.get_parent() == null:
			add_child(mmi)
	if tree_mm != null:
			" instances=", tree_mm.multimesh.instance_count,
			" aabb=", tree_mm.get_aabb())

# Clean low-poly scenery, batched into MultiMeshes (2 draw calls for the whole
# forest). Built procedurally so the palette is exact and nothing depends on
# external model materials.

func _multimesh_of(mesh: Mesh, material: Material, count: int) -> MultiMeshInstance3D:
	var mm: MultiMesh = MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = maxi(count, 0)
	var mmi: MultiMeshInstance3D = MultiMeshInstance3D.new()
	# Explicit AABB: transforms are written after the node exists, and a stale
	# AABB gets the whole forest frustum-culled on some drivers (seen in WebGL).
	mmi.custom_aabb = AABB(Vector3(-60, -10, -60), Vector3(160, 60, 160))
	mmi.multimesh = mm
	mmi.material_override = material
	return mmi

func _procedural_trees(cells: Array[Vector2i]) -> MultiMeshInstance3D:
	var trunk: CylinderMesh = CylinderMesh.new()
	trunk.bottom_radius = 0.09
	trunk.top_radius = 0.07
	trunk.height = 1.0
	trunk.radial_segments = 5
	trunk.rings = 1
	var tm: StandardMaterial3D = StandardMaterial3D.new()
	tm.albedo_color = Color(0.24, 0.17, 0.12)
	tm.roughness = 0.95
	var trunk_mm: MultiMeshInstance3D = _multimesh_of(trunk, tm, cells.size())
	add_child(trunk_mm)
	var canopy: CylinderMesh = CylinderMesh.new()
	canopy.bottom_radius = 0.62
	canopy.top_radius = 0.0
	canopy.height = 1.7
	canopy.radial_segments = 7
	canopy.rings = 1
	var cm: StandardMaterial3D = StandardMaterial3D.new()
	cm.albedo_color = Color(0.16, 0.33, 0.20)
	cm.roughness = 0.9
	var canopy_mm: MultiMeshInstance3D = _multimesh_of(canopy, cm, cells.size())
	for i in range(cells.size()):
		var c: Vector2i = cells[i]
		var h: float = float((c.x * 37 + c.y * 19) % 100) / 100.0
		var s: float = 0.85 + h * 0.35
		var pos: Vector3 = Vector3(c.x + 0.5, 0.0, c.y + 0.5)
		trunk_mm.multimesh.set_instance_transform(i, Transform3D(Basis().scaled(Vector3(1, s * 1.2, 1)), pos))
		canopy_mm.multimesh.set_instance_transform(i, Transform3D(Basis().scaled(Vector3(s, s, s)), pos + Vector3(0, 1.0 * s + 0.55, 0)))
	# Keep both layers in one array entry for cleanup.
	canopy_mm.set_meta("trunk_peer", trunk_mm)
	return canopy_mm

func _procedural_rocks(cells: Array[Vector2i]) -> MultiMeshInstance3D:
	var rock: SphereMesh = SphereMesh.new()
	rock.radius = 0.34
	rock.height = 0.5
	rock.radial_segments = 5
	rock.rings = 3
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_color = Color(0.34, 0.33, 0.30)
	m.roughness = 0.95
	var mmi: MultiMeshInstance3D = _multimesh_of(rock, m, cells.size())
	for i in range(cells.size()):
		var c: Vector2i = cells[i]
		var h: float = float((c.x * 53 + c.y * 29) % 100) / 100.0
		var s: float = 0.7 + h * 0.7
		var basis: Basis = Basis().scaled(Vector3(s, s * 0.8, s)).rotated(Vector3.UP, h * TAU)
		mmi.multimesh.set_instance_transform(i, Transform3D(basis, Vector3(c.x + 0.5, 0.16, c.y + 0.5)))
	return mmi

func _procedural_bushes(cells: Array[Vector2i]) -> MultiMeshInstance3D:
	var bush: SphereMesh = SphereMesh.new()
	bush.radius = 0.3
	bush.height = 0.5
	bush.radial_segments = 6
	bush.rings = 3
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_color = Color(0.20, 0.36, 0.22)
	m.roughness = 0.9
	var mmi: MultiMeshInstance3D = _multimesh_of(bush, m, cells.size())
	for i in range(cells.size()):
		var c: Vector2i = cells[i]
		var h: float = float((c.x * 11 + c.y * 7) % 100) / 100.0
		var s: float = 0.8 + h * 0.3
		mmi.multimesh.set_instance_transform(i, Transform3D(Basis().scaled(Vector3(s, s, s)), Vector3(c.x + 0.5, 0.22, c.y + 0.5)))
	return mmi

func _build_ground() -> void:
	# Land plate under and around the valley so the map reads as terrain,
	# not as a floating stage.
	var plate_mesh: PlaneMesh = PlaneMesh.new()
	plate_mesh.size = Vector2(90, 80)
	var plate_mat: StandardMaterial3D = StandardMaterial3D.new()
	plate_mat.albedo_color = Color(0.20, 0.26, 0.19)
	plate_mat.roughness = 0.95
	var plate: MeshInstance3D = MeshInstance3D.new()
	plate.mesh = plate_mesh
	plate.material_override = plate_mat
	plate.position = Vector3(20, -0.06, 15)
	plate.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(plate)
	var w: World = sim.world
	var verts: PackedVector3Array = []
	var norms: PackedVector3Array = []
	var colors: PackedColorArray = []
	var idxs: PackedInt32Array = []
	var vi: int = 0
	for y in range(World.H):
		for x in range(World.W):
			var g: int = w.ground[World.idx_of(x, y)]
			var col: Color = Color(0.29, 0.41, 0.23)
			var h: float = 0.0
			match g:
				World.TILE_DIRT_A, World.TILE_DIRT_B:
					col = Color(0.50, 0.35, 0.23) if (x + y) % 2 == 0 else Color(0.44, 0.30, 0.20)
				World.TILE_WATER_A, World.TILE_WATER_B:
					col = Color(0.13, 0.27, 0.38)
					h = -0.16
				World.TILE_FOG_A, World.TILE_FOG_B:
					col = Color(0.07, 0.06, 0.10)
					h = 0.3
				World.TILE_WELL, World.TILE_ALTAR_IDLE, World.TILE_ALTAR_ACTIVE:
					col = Color(0.50, 0.35, 0.23)
				_:
					col = Color(0.295, 0.415, 0.235) if (x + y) % 3 != 0 else Color(0.300, 0.418, 0.237)
			if Vector2i(x, y) == w.shelter_tile:
				col = Color(0.44, 0.30, 0.20)
			col = col.lightened(float((x * 31 + y * 17) % 7) * 0.012).srgb_to_linear()
			var corners: Array[Vector3] = [
				Vector3(x, h, y), Vector3(x + 1, h, y),
				Vector3(x + 1, h, y + 1), Vector3(x, h, y + 1),
			]
			for k in range(4):
				verts.append(corners[k])
				norms.append(Vector3.UP)
				colors.append(col)
			idxs.append_array([vi, vi + 1, vi + 2, vi, vi + 2, vi + 3])
			vi += 4
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = norms
	arrays[Mesh.ARRAY_COLOR] = colors
	arrays[Mesh.ARRAY_INDEX] = idxs
	var mesh: ArrayMesh = ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.roughness = 0.95
	ground_mesh = MeshInstance3D.new()
	ground_mesh.mesh = mesh
	ground_mesh.material_override = m
	ground_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(ground_mesh)

# --------------------------------------------------------------------- UI 3D
func _build_fx_pools() -> void:
	for i in range(12):
		var mi: MeshInstance3D = _make_glow_sphere(0.35, C_CYAN)
		mi.visible = false
		add_child(mi)
		_bursts.append(mi)
		_burst_life.append(0.0)
		_burst_kind.append(0)
	for i in range(MAX_VILLAGERS):
		var o: MeshInstance3D = _make_glow_sphere(0.12, C_CYAN)
		o.visible = false
		add_child(o)
		_omens.append(o)
	for i in range(12):
		var l: Label3D = Label3D.new()
		l.font_size = 48
		l.pixel_size = 0.005
		l.modulate = Color(0.85, 0.83, 0.78)
		l.outline_size = 10
		l.outline_modulate = Color(0.05, 0.04, 0.08)
		l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		l.visible = false
		add_child(l)
		_labels.append(l)
		_label_life.append(0.0)

func _build_markers() -> void:
	for i in range(MAX_VILLAGERS):
		var h: MeshInstance3D = _make_glow_sphere(0.09, C_CYAN)
		h.visible = false
		add_child(h)
		highlight_nodes.append(h)
		# Faith halo: a thin cyan ring above the head, scaled by faith.
		var torus: TorusMesh = TorusMesh.new()
		torus.inner_radius = 0.10
		torus.outer_radius = 0.14
		torus.rings = 14
		torus.ring_segments = 4
		var halo: MeshInstance3D = MeshInstance3D.new()
		halo.mesh = torus
		var hm: StandardMaterial3D = StandardMaterial3D.new()
		hm.albedo_color = C_CYAN
		hm.emission_enabled = true
		hm.emission = C_CYAN
		hm.emission_energy_multiplier = 1.6
		hm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		halo.material_override = hm
		halo.rotation_degrees = Vector3(90, 0, 0)
		add_child(halo)
		halos.append(halo)
		var lab: Label3D = Label3D.new()
		lab.font_size = 36
		lab.pixel_size = 0.0045
		lab.modulate = Color(0.85, 0.83, 0.78)
		lab.outline_size = 8
		lab.outline_modulate = Color(0.05, 0.04, 0.08)
		lab.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lab.no_depth_test = true
		add_child(lab)
		halo_labels.append(lab)
		# Action icon above the head (icons.png atlas: 6 frames of 16x16... )
		var spr: Sprite3D = Sprite3D.new()
		spr.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		spr.pixel_size = 0.006
		spr.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
		spr.no_depth_test = true
		spr.visible = false
		add_child(spr)
		action_icons.append(spr)

func _action_icon(v: Villager) -> int:
	match v.action:
		Villager.ACT_EAT, Villager.ACT_OFFER: return 2
		Villager.ACT_PRAY: return 0
		Villager.ACT_GATHER, Villager.ACT_BUILD: return 3
		Villager.ACT_FLEE: return 4
		Villager.ACT_SLEEP, Villager.ACT_WARM: return 1
		Villager.ACT_MOURN: return 4
		_: return -1

func _update_markers() -> void:
	for i in range(MAX_VILLAGERS):
		var alive: bool = i < sim.villagers.size() and sim.villagers[i].alive
		if i >= sim.villagers.size():
			halos[i].visible = false
			halo_labels[i].visible = false
			action_icons[i].visible = false
			continue
		var v: Villager = sim.villagers[i]
		var p: Vector3 = villagers[i].position
		halos[i].visible = v.alive
		if v.alive:
			var s: float = 0.6 + v.faith * 1.6
			halos[i].scale = Vector3(s, s, s)
			halos[i].position = p + Vector3(0, 1.95, 0)
			halos[i].rotation.y = _time * 0.8
		var show_name: bool = v.alive and i == selected_id
		halo_labels[i].visible = show_name
		if show_name:
			halo_labels[i].text = "%s %.2f" % [v.name, v.faith]
			halo_labels[i].position = p + Vector3(0, 2.25, 0)
		var icon: int = _action_icon(v)
		action_icons[i].visible = v.alive and icon >= 0
		if action_icons[i].visible:
			action_icons[i].position = p + Vector3(0, 1.65, 0)
			var at: AtlasTexture = action_icons[i].texture as AtlasTexture
			if at == null:
				at = AtlasTexture.new()
				at.atlas = _icon_tex
				action_icons[i].texture = at
			at.region = Rect2(icon * 16, 0, 16, 16)
		highlight_nodes[i].visible = false
	if targeting_act == Sim.GOD_OMEN or targeting_act == Sim.GOD_DREAM or targeting_act == Sim.GOD_PUNISH:
		for i in range(mini(MAX_VILLAGERS, sim.villagers.size())):
			if sim.villagers[i].alive:
				highlight_nodes[i].visible = true
				highlight_nodes[i].position = villagers[i].position + Vector3(0, 1.3 + 0.1 * sin(_time * 4.0 + i), 0)
	if selected_id >= 0 and selected_id < sim.villagers.size() and sim.villagers[selected_id].alive:
		selection_ring.visible = true
		selection_ring.position = villagers[selected_id].position + Vector3(0, 0.03, 0)
	else:
		selection_ring.visible = false

# ------------------------------------------------------------------- update
func _process(delta: float) -> void:
	_time += delta
	_fire_phase += delta
	if sim == null:
		return
	_update_villagers(delta)
	_update_homes()
	_update_wolves()
	_update_props()
	_update_fx(delta)
	_update_lighting()
	_update_markers()

func _update_villagers(delta: float) -> void:
	for i in range(MAX_VILLAGERS):
		var root: Node3D = villagers[i]
		if i >= sim.villagers.size():
			root.visible = false
			continue
		var v: Villager = sim.villagers[i]
		root.visible = true
		var body: Node3D = root.get_node("Body") as Node3D
		var target_scale: float = 0.42 if v.is_child() else 0.60
		body.scale = Vector3.ONE * lerpf(body.scale.x, target_scale, clampf(delta * 4.0, 0.0, 1.0))
		var target: Vector3 = Vector3(v.pos.x, 0, v.pos.y)
		# Render interpolation between sim ticks.
		var cur: Vector3 = root.position
		if cur.distance_to(target) > 3.0:
			cur = target
		root.position = cur.lerp(target, clampf(delta * 18.0, 0.0, 1.0))
		var facing: float = 0.0 if v.facing_right else PI
		root.rotation.y = lerp_angle(root.rotation.y, facing, clampf(delta * 10.0, 0.0, 1.0))
		_set_clip(i, _clip_for(v))
		if not v.alive:
			root.rotation.z = lerpf(root.rotation.z, PI * 0.42, clampf(delta * 3.0, 0.0, 1.0))
		else:
			root.rotation.z = lerpf(root.rotation.z, 0.0, clampf(delta * 6.0, 0.0, 1.0))

func _update_wolves() -> void:
	# Single placeholder wolf node; reposition to the first live wolf.
	var live: Sim.Wolf = null
	for w in sim.wolves:
		if w.alive:
			live = w
			break
	wolf_root.visible = live != null
	if live != null:
		wolf_root.position = Vector3(live.pos.x, 0.0, live.pos.y)
		wolf_root.rotation.y = 0.0 if live.path_idx < live.path.size() else 0.0

func _update_props() -> void:
	shelter_parts[0].visible = sim.shelter_stage >= 1
	shelter_parts[1].visible = sim.shelter_stage >= 2
	var altar_on: bool = sim.tick < sim.altar_active_until_tick
	altar_glow.visible = altar_on
	altar_light.light_energy = 2.2 if altar_on else 0.0
	if fire_lit_visible():
		fire_root.visible = true
		fire_root.scale = Vector3.ONE * (0.55 + 0.03 * sin(_fire_phase * 11.0))
		fire_light.light_energy = 2.0 + 0.5 * sin(_fire_phase * 13.0) + 0.15 * sin(_fire_phase * 29.0)
	else:
		fire_root.visible = false
		fire_light.light_energy = 0.0
	_update_bushes()

func fire_lit_visible() -> bool:
	return sim != null and sim.fire_lit

func _update_bushes() -> void:
	if bush_mm == null or bush_mm.multimesh == null:
		return
	var w: World = sim.world
	for i in range(bush_cells.size()):
		var c: Vector2i = bush_cells[i]
		var full: bool = w.berry_full[World.idx_of(c.x, c.y)] == 1
		var s: float = 0.5 if full else 0.28
		var h: float = float((c.x * 37 + c.y * 19) % 100) / 100.0
		var basis: Basis = Basis().scaled(Vector3(s, s, s)).rotated(Vector3.UP, h * TAU)
		bush_mm.multimesh.set_instance_transform(i, Transform3D(basis, Vector3(c.x + 0.5, 0.0, c.y + 0.5)))

func _update_lighting() -> void:
	var phase: int = sim.phase()
	var amb: float = 0.72
	var energy: float = 1.35
	var tilt: float = -48.0
	match phase:
		Systems.PHASE_DAWN:
			amb = 0.5
			energy = 0.95
			tilt = -22.0
			sun.light_color = Color(1.0, 0.80, 0.62)
		Systems.PHASE_DUSK:
			amb = 0.28
			energy = 0.55
			tilt = -34.0
			sun.light_color = Color(0.95, 0.62, 0.45)
		Systems.PHASE_NIGHT:
			amb = 0.26
			energy = 0.34
			tilt = -62.0
			sun.light_color = Color(0.55, 0.62, 0.90)
		_:
			amb = 0.72
			energy = 1.35
			tilt = -48.0
			sun.light_color = Color(1.0, 0.94, 0.84)
	environment.ambient_light_energy = amb
	sun.light_energy = energy
	sun.rotation_degrees = Vector3(tilt, -32.0, 0.0)

func _update_fx(delta: float) -> void:
	for i in range(_bursts.size()):
		if _burst_life[i] > 0.0:
			_burst_life[i] -= delta
			var t: float = 1.0 - clampf(_burst_life[i] / 0.9, 0.0, 1.0)
			var mat: StandardMaterial3D = _bursts[i].material_override as StandardMaterial3D
			mat.albedo_color = C_CYAN if _burst_kind[i] == 0 else Color(0.66, 0.23, 0.20)
			mat.emission = mat.albedo_color
			mat.emission_energy_multiplier = 3.0 * (1.0 - t)
			var s: float = 0.3 + t * 1.8
			_bursts[i].scale = Vector3(s, s, s)
			if _burst_life[i] <= 0.0:
				_bursts[i].visible = false
	for i in range(_labels.size()):
		if _label_life[i] > 0.0:
			_label_life[i] -= delta
			_labels[i].position.y += 0.5 * delta
			_labels[i].modulate.a = clampf(_label_life[i] / 0.5, 0.0, 1.0)
			if _label_life[i] <= 0.0:
				_labels[i].visible = false
	for i in range(MAX_VILLAGERS):
		if i >= sim.villagers.size():
			_omens[i].visible = false
			continue
		var v: Villager = sim.villagers[i]
		_omens[i].visible = v.omen_pending and v.alive
		if _omens[i].visible:
			_omens[i].position = villagers[i].position + Vector3(0, 2.45 + 0.06 * sin(_time * 3.0), 0)
			_omens[i].scale = Vector3.ONE * (1.0 + 0.15 * sin(_time * 5.0))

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
			_labels[i].position = Vector3(tile_pos.x, 1.7, tile_pos.y)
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

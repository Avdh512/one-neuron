class_name VillagerView
extends Node2D
## Pooled sprites for villagers, wolves and the fire. Created once in _ready;
## nothing is allocated per frame during play.

var sim: Sim
var selected_id: int = 0
var targeting_act: int = -1
var pending_tile: Vector2i = Vector2i(-99, -99)

var villager_sprites: Array[Sprite2D] = []
var wolf_sprites: Array[Sprite2D] = []
var fire_sprite: Sprite2D
var villager_frames: Array = []  # [row][col] -> AtlasTexture
var wolf_frames: Array = []
var fire_frames: Array = []
var _wolf_prev: Array[Vector2] = []
var _glow_tex: Texture2D

func _ready() -> void:
	_make_frames("res://assets/villagers.png", 8, 12, 13, 6, villager_frames)
	_make_frames("res://assets/wolf.png", 12, 8, 7, 1, wolf_frames)
	_make_frames("res://assets/fire.png", 8, 12, 5, 1, fire_frames)
	for i in range(6):
		var s: Sprite2D = _make_sprite()
		s.offset = Vector2(0, -2)
		villager_sprites.append(s)
	for i in range(4):
		var ws: Sprite2D = _make_sprite()
		ws.offset = Vector2(0, -1)
		wolf_sprites.append(ws)
		_wolf_prev.append(Vector2.ZERO)
	fire_sprite = _make_sprite()
	fire_sprite.offset = Vector2(0, -2)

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
		s.position = v.pos * 8.0
		s.texture = villager_frames[i][frame_for(v)]
		s.flip_h = not v.facing_right
		s.modulate = Color(1, 1, 1, 1) if v.alive else Color(0.75, 0.7, 0.7, 1)
	for j in range(wolf_sprites.size()):
		var ws: Sprite2D = wolf_sprites[j]
		if j < sim.wolves.size():
			var w: Sim.Wolf = sim.wolves[j]
			ws.visible = true
			ws.position = w.pos * 8.0
			var frame: int = int(w.anim_time * 6.0) % 4
			ws.texture = wolf_frames[0][frame]
			if w.pos.x < _wolf_prev[j].x:
				ws.flip_h = true
			elif w.pos.x > _wolf_prev[j].x:
				ws.flip_h = false
			_wolf_prev[j] = w.pos
		else:
			ws.visible = false
	var fire_pos: Vector2 = (Vector2(sim.world.fire_tile) + Vector2(0.5, 1.0)) * 8.0
	fire_sprite.position = fire_pos
	fire_sprite.texture = fire_frames[0][int(sim.tick / 8) % 4] if sim.fire_lit else fire_frames[0][4]
	queue_redraw()

func _draw() -> void:
	if sim == null:
		return
	# Selection ring under the selected villager (shape + color, not color-only).
	if selected_id >= 0 and selected_id < sim.villagers.size():
		var sv: Villager = sim.villagers[selected_id]
		var c: Vector2 = sv.pos * 8.0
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

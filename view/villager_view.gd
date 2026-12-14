class_name VillagerView
extends Node2D
## Six sprites and their ground shadows, added to the y-sorted prop layer so
## villagers are occluded by trees and huts. This node itself only draws the
## selection brackets, above everything.

const COLS := 16
const ROWS := 6

var sim: Sim
var sprites: Array[Sprite2D] = []
var outlines: Array[Sprite2D] = []
var shadows: Array[Sprite2D] = []
var selected_id: int = -1
var targeting: bool = false
var bubble_id: int = -1
var bubble_text: String = ""
var bubble_t: float = 0.0
var font: Font


func _ready() -> void:
	z_index = 4
	font = load("res://assets/font/Silkscreen-Regular.ttf")


func bind(sim_ref: Sim, prop_parent: Node2D, shadow_parent: Node2D) -> void:
	sim = sim_ref
	var tex: Texture2D = load("res://assets/villagers_hd.png")
	var sh: Texture2D = load("res://assets/shadow.png")
	for i in 16:
		# a slightly larger pale copy behind the sprite reads as a 1 px light rim
		var halo := Sprite2D.new()
		halo.texture = tex
		halo.hframes = COLS
		halo.vframes = ROWS
		halo.centered = true
		halo.offset = Vector2(0, -16)
		halo.modulate = Color(0.850980, 0.831373, 0.780392, 0.68)
		halo.visible = false
		prop_parent.add_child(halo)
		outlines.append(halo)
		var s := Sprite2D.new()
		s.texture = tex
		s.hframes = COLS
		s.vframes = ROWS
		s.centered = true
		s.offset = Vector2(0, -16)
		s.visible = false
		prop_parent.add_child(s)
		sprites.append(s)
		var shd := Sprite2D.new()
		shd.texture = sh
		shd.centered = true
		shd.offset = Vector2(0, -3)
		shd.visible = false
		shadow_parent.add_child(shd)
		shadows.append(shd)


func refresh(dt: float = 0.0) -> void:
	if sim == null:
		return
	if bubble_t > 0.0:
		bubble_t = maxf(0.0, bubble_t - dt)
	for i in sprites.size():
		var s: Sprite2D = sprites[i]
		var halo: Sprite2D = outlines[i]
		var shd: Sprite2D = shadows[i]
		if i >= sim.villagers.size():
			s.visible = false
			halo.visible = false
			shd.visible = false
			continue
		var v: Villager = sim.villagers[i]
		s.visible = v.alive
		halo.visible = v.alive
		shd.visible = v.alive
		if not v.alive:
			continue
		var child := v.is_child(sim.day)
		var base := Vector2(v.pos.x * 8.0, v.pos.y * 8.0 + 4.0).round()
		if child:
			base.y += 2.0
		var walking := v.path_i < v.path.size()
		var bob := -1.0 if walking and int(sim.tick / 8 + v.id) % 2 == 1 else 0.0
		s.position = base + Vector2(0, bob)
		halo.position = base + Vector2(0, bob)
		s.frame_coords = Vector2i(_frame_for(v), v.variant)
		halo.frame_coords = s.frame_coords
		s.flip_h = _facing_left(v)
		halo.flip_h = s.flip_h
		s.scale = Vector2(0.45, 0.45) if child else Vector2(0.70, 0.70)
		halo.scale = Vector2(0.53, 0.53) if child else Vector2(0.79, 0.79)
		shd.position = base + Vector2(0, -1)
		shd.scale = Vector2(1.00, 1.00) if child else Vector2(1.40, 1.40)
	queue_redraw()


func _frame_for(v: Villager) -> int:
	var tick := sim.tick
	if v.sleeping:
		return 8
	if v.praying:
		return 6 + int(tick / 24) % 2
	if v.action == Defs.Action.FLEE:
		return 10 + int(tick / 8) % 2
	if v.path_i < v.path.size():
		return (int(tick / 8) + v.id) % 4
	match v.action:
		Defs.Action.GATHER:
			return 13
		Defs.Action.BUILD, Defs.Action.HOME:
			return 14
		Defs.Action.COMFORT:
			return 15
		Defs.Action.EAT:
			return 9
	return 4 + (int(tick / 45) + v.id) % 2


func _facing_left(v: Villager) -> bool:
	if v.path_i < v.path.size():
		var c := sim.world.cell_from_index(v.path[v.path_i])
		return c.x < v.cell.x
	if v.action_target.x < v.pos.x - 0.1:
		return true
	return false


func show_bubble(id: int, text: String, seconds: float = 2.4) -> void:
	if sim == null or id < 0 or id >= sim.villagers.size() or not sim.villagers[id].alive:
		return
	bubble_id = id
	bubble_text = text
	bubble_t = seconds
	queue_redraw()


func _draw() -> void:
	if sim == null:
		return
	if targeting:
		for v in sim.villagers:
			if not v.alive:
				continue
			var p := (v.pos * 8.0).round()
			draw_rect(Rect2(p + Vector2(-8, -24), Vector2(16, 28)), Color(0.850980, 0.831373, 0.780392, 0.9), false, 1.0)
	elif selected_id >= 0 and selected_id < sim.villagers.size():
		var v := sim.villagers[selected_id]
		if v.alive:
			var p := (v.pos * 8.0).round()
			var col := Color(0.223529, 0.815686, 0.847059, 1.0)
			draw_line(p + Vector2(-5, 1), p + Vector2(-2, 1), col, 1.0)
			draw_line(p + Vector2(-5, 1), p + Vector2(-5, 3), col, 1.0)
			draw_line(p + Vector2(5, 1), p + Vector2(2, 1), col, 1.0)
			draw_line(p + Vector2(5, 1), p + Vector2(5, 3), col, 1.0)
	# one readable status glyph over each head: sick, praying, scared, hungry
	for v in sim.villagers:
		if not v.alive:
			continue
		var p := (v.pos * 8.0).round() + Vector2(0, -18 if v.is_child(sim.day) else -26)
		if v.fever:
			draw_rect(Rect2(p + Vector2(-2, -1), Vector2(5, 2)), Pal.GRASS_L)
			draw_rect(Rect2(p + Vector2(0, -3), Vector2(2, 6)), Pal.GRASS_L)
		elif v.praying:
			draw_rect(Rect2(p + Vector2(0, -2), Vector2(2, 5)), Pal.DIVINE)
			draw_rect(Rect2(p + Vector2(-2, 0), Vector2(6, 2)), Pal.DIVINE)
		elif v.fear > 55.0:
			draw_rect(Rect2(p + Vector2(0, -3), Vector2(2, 4)), Pal.BLOOD)
			draw_rect(Rect2(p + Vector2(0, 2), Vector2(2, 2)), Pal.BLOOD)
		elif v.satiety < 25.0:
			draw_rect(Rect2(p + Vector2(-1, 0), Vector2(4, 2)), Pal.BLOOD)
			draw_rect(Rect2(p + Vector2(0, 2), Vector2(2, 1)), Pal.BLOOD)
	if bubble_t > 0.0 and bubble_id >= 0 and bubble_id < sim.villagers.size():
		var bv: Villager = sim.villagers[bubble_id]
		if bv.alive:
			var text := bubble_text.substr(0, 24)
			var w := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 7).x + 6.0
			var bp := (bv.pos * 8.0).round() + Vector2(-w * 0.5, -24 if bv.is_child(sim.day) else -37)
			var rect := Rect2(bp, Vector2(w, 11))
			draw_rect(rect, Pal.SHADOW)
			draw_rect(rect, Pal.STONE_L, false, 1.0)
			draw_line(Vector2(bv.pos.x * 8.0, rect.end.y), Vector2(bv.pos.x * 8.0, rect.end.y + 3), Pal.STONE_L, 1.0)
			draw_string(font, Vector2(rect.position.x + 3, rect.position.y + 8), text,
				HORIZONTAL_ALIGNMENT_LEFT, -1, 7, Pal.BONE)
	elif selected_id >= 0 and selected_id < sim.villagers.size():
		var sv: Villager = sim.villagers[selected_id]
		if sv.alive:
			var label := sv.vname.to_upper()
			var lw := font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 7).x + 6.0
			var lp := (sv.pos * 8.0).round() + Vector2(-lw * 0.5, -25 if sv.is_child(sim.day) else -31)
			draw_rect(Rect2(lp, Vector2(lw, 9)), Pal.SHADOW)
			draw_string(font, Vector2(lp.x + 3, lp.y + 7), label, HORIZONTAL_ALIGNMENT_LEFT, -1, 7, Pal.DIVINE)

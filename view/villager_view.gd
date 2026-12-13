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


func _ready() -> void:
	z_index = 4


func bind(sim_ref: Sim, prop_parent: Node2D, shadow_parent: Node2D) -> void:
	sim = sim_ref
	var tex: Texture2D = load("res://assets/villagers.png")
	var sh: Texture2D = load("res://assets/shadow.png")
	for i in 8:
		# a slightly larger pale copy behind the sprite reads as a 1 px light rim
		var halo := Sprite2D.new()
		halo.texture = tex
		halo.hframes = COLS
		halo.vframes = ROWS
		halo.centered = true
		halo.offset = Vector2(0, -6)
		halo.modulate = Color(0.850980, 0.831373, 0.780392, 0.55)
		halo.visible = false
		prop_parent.add_child(halo)
		outlines.append(halo)
		var s := Sprite2D.new()
		s.texture = tex
		s.hframes = COLS
		s.vframes = ROWS
		s.centered = true
		s.offset = Vector2(0, -6)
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


func refresh() -> void:
	if sim == null:
		return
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
		s.position = base
		halo.position = base
		s.frame_coords = Vector2i(_frame_for(v), v.variant)
		halo.frame_coords = s.frame_coords
		s.flip_h = _facing_left(v)
		halo.flip_h = s.flip_h
		s.scale = Vector2(0.75, 0.75) if child else Vector2.ONE
		halo.scale = Vector2(0.86, 0.86) if child else Vector2(1.14, 1.14)
		shd.position = base + Vector2(0, -1)
		shd.scale = Vector2(0.75, 0.75) if child else Vector2.ONE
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


func _draw() -> void:
	if sim == null:
		return
	if targeting:
		for v in sim.villagers:
			if not v.alive:
				continue
			var p := (v.pos * 8.0).round()
			draw_rect(Rect2(p + Vector2(-6, -12), Vector2(12, 16)), Color(0.850980, 0.831373, 0.780392, 0.9), false, 1.0)
	elif selected_id >= 0 and selected_id < sim.villagers.size():
		var v := sim.villagers[selected_id]
		if v.alive:
			var p := (v.pos * 8.0).round()
			draw_rect(Rect2(p + Vector2(-5, 1), Vector2(11, 3)), Color(0.223529, 0.815686, 0.847059, 1.0), false, 1.0)
	# one readable status glyph over each head: sick, praying, scared, hungry
	for v in sim.villagers:
		if not v.alive:
			continue
		var p := (v.pos * 8.0).round() + Vector2(0, -18)
		if v.is_child(sim.day):
			p.y += 2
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

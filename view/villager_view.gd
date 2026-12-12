class_name VillagerView
extends Node2D
## Six sprites and their ground shadows, added to the y-sorted prop layer so
## villagers are occluded by trees and huts. This node itself only draws the
## selection brackets, above everything.

const COLS := 13
const ROWS := 6

var sim: Sim
var sprites: Array[Sprite2D] = []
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
		var shd: Sprite2D = shadows[i]
		if i >= sim.villagers.size():
			s.visible = false
			shd.visible = false
			continue
		var v: Villager = sim.villagers[i]
		s.visible = v.alive
		shd.visible = v.alive
		if not v.alive:
			continue
		var base := Vector2(v.pos.x * 8.0, v.pos.y * 8.0 + 4.0).round()
		s.position = base
		s.frame_coords = Vector2i(_frame_for(v), v.variant)
		s.flip_h = _facing_left(v)
		shd.position = base + Vector2(0, -1)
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
		return int(tick / 8) % 4
	if v.action == Defs.Action.EAT:
		return 9
	return 4 + int(tick / 45) % 2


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

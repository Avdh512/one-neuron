class_name GraveLayer
extends Node2D
## Simple stone markers where a corpse finished fading. Visual only; the
## simulation keeps `world.graves` so a replay grows the same markers.

var sim: Sim
var _count := -1


func bind(sim_ref: Sim) -> void:
	sim = sim_ref
	z_index = 0


func tick() -> void:
	if sim == null:
		return
	if sim.world.graves.size() != _count:
		_count = sim.world.graves.size()
		queue_redraw()


func _draw() -> void:
	if sim == null:
		return
	for g in sim.world.graves:
		var p := Vector2(g.x * 8.0 + 4.0, g.y * 8.0 + 7.0).round()
		draw_rect(Rect2(p + Vector2(-2, -5), Vector2(4, 5)), Pal.STONE_D)
		draw_rect(Rect2(p + Vector2(-2, -5), Vector2(4, 1)), Pal.STONE_L)
		draw_line(p + Vector2(0, -4), p + Vector2(0, -2), Pal.STONE_L, 1.0)

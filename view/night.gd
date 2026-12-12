class_name Night
extends Node2D
## One light-texture pass for the whole map (not a light per fire): a single
## dark rect whose alpha follows the day phase, with dithered light pools
## drawn from assets/light.png at lit sources.

var sim: Sim
var _light: Texture2D

func _ready() -> void:
	_light = load("res://assets/light.png")

func set_sim(sim_ref: Sim) -> void:
	sim = sim_ref

func _process(_dt: float) -> void:
	queue_redraw()

func _alpha() -> float:
	if sim == null:
		return 0.0
	match sim.phase():
		Systems.PHASE_DAY:
			return 0.0
		Systems.PHASE_DAWN:
			return 0.18
		Systems.PHASE_DUSK:
			return 0.38
		_:
			return 0.62

func _draw() -> void:
	if sim == null:
		return
	var a: float = _alpha()
	if a <= 0.01:
		return
	draw_rect(Rect2(0, 0, 320, 240), Color(0.05, 0.04, 0.08, a), true)
	var sources: Array[Vector2] = []
	if sim.fire_lit:
		sources.append(Vector2(sim.world.fire_tile))
	if sim.shelter_stage > 0:
		sources.append(Vector2(sim.world.shelter_tile))
	if sim.tick < sim.altar_active_until_tick:
		sources.append(Vector2(sim.world.altar_tile))
	for t in sources:
		var centre: Vector2 = (t + Vector2(0.5, 0.5)) * 8.0
		var rect: Rect2 = Rect2(centre - Vector2(32, 32), Vector2(64, 64))
		draw_texture_rect(_light, rect, false, Color(1.0, 0.95, 0.8, 0.85))
	# Warm ring at the fire so it reads as a light source, not a pale disc.
	if sim.fire_lit:
		var fc: Vector2 = (Vector2(sim.world.fire_tile) + Vector2(0.5, 0.5)) * 8.0
		draw_circle(fc, 3.0, Color(0.91, 0.57, 0.23, 0.9))

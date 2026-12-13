class_name AmbientLayer
extends Node2D
## Small, fixed pools of fireflies, falling leaves, snow and birds. One node,
## no allocation while playing.

var sim: Sim
var _w: float = 320.0
var _h: float = 240.0
var _t: float = 0.0
var _redraw := 0.0
var _flies := PackedVector2Array()
var _fly_phase := PackedFloat32Array()
var _leaves := PackedVector3Array()
var _snow := PackedVector3Array()


func build(sim_ref: Sim, width: float, height: float) -> void:
	sim = sim_ref
	_w = width
	_h = height
	z_index = 7
	for i in 12:
		_flies.append(Vector2(float((i * 97 + 31) % int(width)), float((i * 53 + 17) % int(height))))
		_fly_phase.append(float(i) * 0.9)
	for i in 18:
		_leaves.append(Vector3(float((i * 71 + 13) % int(width)), float((i * 43 + 7) % int(height)), 9.0 + float(i % 4) * 3.0))
	for i in 24:
		_snow.append(Vector3(float((i * 61 + 23) % int(width)), float((i * 37 + 11) % int(height)), 10.0 + float(i % 3) * 4.0))


func tick(dt: float) -> void:
	if sim == null:
		return
	_t += dt
	var autumn := sim.season() == Defs.Season.AUTUMN
	var winter := sim.is_winter()
	if autumn:
		for i in _leaves.size():
			var p := _leaves[i]
			p.y += p.z * dt
			p.x += sin(_t * 1.3 + float(i)) * 8.0 * dt
			if p.y > _h:
				p.y = -4.0
				p.x = float((i * 71 + 13) % int(_w))
			_leaves[i] = p
	if winter:
		for i in _snow.size():
			var p := _snow[i]
			p.y += p.z * dt
			p.x += sin(_t * 0.6 + float(i) * 0.7) * 4.0 * dt
			if p.y > _h:
				p.y = -3.0
				p.x = float((i * 61 + 23) % int(_w))
			_snow[i] = p
	_redraw += dt
	if _redraw >= 0.05:
		_redraw = 0.0
		queue_redraw()


func _draw() -> void:
	if sim == null:
		return
	var season := sim.season()
	var night := sim.is_night
	if season == Defs.Season.AUTUMN:
		for i in _leaves.size():
			var p := _leaves[i]
			var col := Pal.FIRE if i % 3 == 0 else (Pal.DIRT if i % 3 == 1 else Pal.WOOD)
			draw_rect(Rect2(Vector2(p.x, p.y).round(), Vector2(1, 1)), col)
	if season == Defs.Season.WINTER:
		for i in _snow.size():
			var p := _snow[i]
			draw_rect(Rect2(Vector2(p.x, p.y).round(), Vector2(1, 1)), Color(0.85, 0.89, 0.95, 0.9))
	elif night and not sim.world.rain:
		for i in _flies.size():
			var base := _flies[i]
			var a := 0.35 + 0.55 * (0.5 + 0.5 * sin(_t * 1.8 + _fly_phase[i]))
			var p := base + Vector2(sin(_t * 0.7 + _fly_phase[i]) * 4.0, cos(_t * 0.9 + _fly_phase[i]) * 3.0)
			var col := Pal.GRASS_L
			col.a = a
			draw_rect(Rect2(p.round(), Vector2(1, 1)), col)
	# a few birds on clear spring/summer days
	if not night and not sim.world.rain and (season == Defs.Season.SPRING or season == Defs.Season.SUMMER):
		for i in 3:
			var x := fmod(_t * (11.0 + float(i) * 3.0) + float(i) * 97.0, _w + 30.0) - 15.0
			var y := 24.0 + float(i) * 9.0 + sin(_t * 1.4 + float(i)) * 2.0
			var p := Vector2(x, y).round()
			draw_line(p, p + Vector2(-2, -1), Pal.SHADOW, 1.0)
			draw_line(p, p + Vector2(2, -1), Pal.SHADOW, 1.0)

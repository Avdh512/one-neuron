class_name RainLayer
extends Node2D
## A fixed pool of rain streaks. No allocation while it rains, and the whole
## layer is hidden when the weather clears.

var streaks: PackedVector3Array = PackedVector3Array()  # x, y, speed
var lengths: PackedFloat32Array = PackedFloat32Array()
var active: bool = false
var _w: float = 320.0
var _h: float = 240.0


func build(width: float, height: float, count: int = 64) -> void:
	_w = width
	_h = height
	streaks.resize(count)
	lengths.resize(count)
	for i in count:
		var x := float((i * 73 + 19) % int(width))
		var y := float((i * 137 + 41) % int(height))
		var speed := 150.0 + float((i * 29) % 90)
		streaks[i] = Vector3(x, y, speed)
		lengths[i] = 2.0 + float(i % 3)
	visible = false


func tick(dt: float, on: bool) -> void:
	if on != active:
		active = on
		visible = on
	if not active:
		return
	for i in streaks.size():
		var s := streaks[i]
		s.y += s.z * dt
		s.x -= s.z * 0.18 * dt
		if s.y > _h:
			s.y -= _h + 8.0
		if s.x < 0.0:
			s.x += _w
		streaks[i] = s
	queue_redraw()


func _draw() -> void:
	var col := Color(0.247, 0.435, 0.561, 0.55)
	for i in streaks.size():
		var s := streaks[i]
		draw_line(Vector2(s.x, s.y), Vector2(s.x - 1.0, s.y + lengths[i]), col, 1.0)

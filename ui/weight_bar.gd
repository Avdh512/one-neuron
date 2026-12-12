class_name WeightBar
extends Control
## Signed bar for one neuron weight, range -3..3 around a centre line.
## Direction encodes sign (never color-only); flashes briefly on change
## unless reduce-flashing is on.

var value: float = 0.0:
	set(v):
		if absf(v - value) > 0.001:
			flash_until_msec = Time.get_ticks_msec() + 350
		value = v
		queue_redraw()
var flash_until_msec: int = 0
var reduce_flashing: bool = false

func _init() -> void:
	custom_minimum_size = Vector2(96, 16)
	mouse_filter = MOUSE_FILTER_IGNORE

func _process(_dt: float) -> void:
	if Time.get_ticks_msec() < flash_until_msec:
		queue_redraw()

func _draw() -> void:
	var rect: Rect2 = Rect2(Vector2.ZERO, size)
	draw_rect(rect, Color(0.16, 0.14, 0.22), true)
	var cx: float = size.x * 0.5
	draw_line(Vector2(cx, 0), Vector2(cx, size.y), Color(0.49, 0.48, 0.53), 1.0)
	var frac: float = clampf(value / 3.0, -1.0, 1.0)
	var wpx: float = absf(frac) * cx
	var col: Color = Color(0.85, 0.83, 0.78) if value >= 0.0 else Color(0.66, 0.23, 0.20)
	if not reduce_flashing and Time.get_ticks_msec() < flash_until_msec:
		col = Color(0.22, 0.82, 0.85)
	if frac >= 0.0:
		draw_rect(Rect2(cx, 2, wpx, size.y - 4), col, true)
	else:
		draw_rect(Rect2(cx - wpx, 2, wpx, size.y - 4), col, true)
	draw_rect(rect, Color(0.05, 0.04, 0.08), false, 1.0)

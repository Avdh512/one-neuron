class_name EndChart
extends Control
## The run's story in one panel: mean faith per dawn, the 0.5 win line, and a
## tick for every small or great miracle the god actually cast.

var faith: Array[float] = []
var miracle_days: Array[int] = []
var total_days: int = 20
var font: Font


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	font = load("res://assets/font/Silkscreen-Regular.ttf")


func _draw() -> void:
	var r := Rect2(0, 0, size.x, size.y)
	draw_rect(r, Pal.SHADOW)
	draw_rect(r, Pal.STONE_D, false, 1.0)
	var inner := r.grow(-4.0)
	# 0 and 1 guides, plus the win line at 0.5
	for level in [0.0, 0.5, 1.0]:
		var y: float = inner.position.y + inner.size.y * (1.0 - float(level))
		var col: Color = Pal.STONE_D if float(level) != 0.5 else Pal.GRASS_L
		draw_line(Vector2(inner.position.x, y), Vector2(inner.end.x, y), col, 1.0)
	if faith.size() >= 2:
		var pts := PackedVector2Array()
		var n := faith.size()
		for i in n:
			var x := inner.position.x + inner.size.x * float(i) / float(maxi(1, n - 1))
			var y := inner.position.y + inner.size.y * (1.0 - clampf(faith[i], 0.0, 1.0))
			pts.append(Vector2(x, y))
		draw_polyline(pts, Pal.DIVINE, 1.0)
	if font != null and total_days > 0:
		var span := maxi(1, total_days)
		for day in miracle_days:
			var x := inner.position.x + inner.size.x * clampf(float(day - 1) / float(span), 0.0, 1.0)
			draw_line(Vector2(x, inner.position.y), Vector2(x, inner.position.y + 4), Pal.FIRE, 1.0)
		draw_string(font, Vector2(inner.position.x + 1, inner.position.y + 7), "1.0", HORIZONTAL_ALIGNMENT_LEFT, -1, 7, Pal.STONE_L)
		draw_string(font, Vector2(inner.position.x + 1, inner.position.y + inner.size.y * 0.5 - 1), "WIN", HORIZONTAL_ALIGNMENT_LEFT, -1, 7, Pal.GRASS_L)
		var last := "D%d" % total_days
		var w := font.get_string_size(last, HORIZONTAL_ALIGNMENT_LEFT, -1, 7).x
		draw_string(font, Vector2(inner.end.x - w, inner.position.y + 7), last, HORIZONTAL_ALIGNMENT_LEFT, -1, 7, Pal.STONE_L)
		draw_string(font, Vector2(inner.end.x - 30, inner.end.y - 2), "MIRACLES", HORIZONTAL_ALIGNMENT_LEFT, -1, 7, Pal.FIRE)

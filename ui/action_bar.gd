class_name ActionBar
extends Control
## Six acts, drawn by hand so each has icon + key + cost. Click or tap.

signal act_clicked(act: int)

const BTN_W := 53.0
const BTN_H := 30.0

var sim: Sim
var selected: int = 0
var hover: int = -1
var pressed: int = -1
var font: Font
var icons: Texture2D


func _ready() -> void:
	custom_minimum_size = Vector2(320, 30)
	size = Vector2(320, 30)
	mouse_filter = Control.MOUSE_FILTER_STOP
	font = load("res://assets/font/Silkscreen-Regular.ttf")
	icons = load("res://assets/icons.png")


func bind(sim_ref: Sim) -> void:
	sim = sim_ref


func set_selected(act: int) -> void:
	selected = act
	queue_redraw()


func _draw() -> void:
	if sim == null:
		return
	for i in 6:
		var act := i + 1
		var r := Rect2(i * BTN_W, 0, BTN_W, BTN_H)
		var enabled := sim.god.presence >= sim.god.cost_of(act, sim.cfg)
		var bg := Pal.STONE_D
		var border := Pal.OUTLINE
		var text_col := Pal.BONE
		if selected == act:
			bg = Pal.STONE_L
			border = Pal.DIVINE
		if i == hover and enabled:
			bg = Pal.STONE_L
		if i == pressed:
			bg = Pal.SHADOW
		if not enabled:
			bg = Pal.SHADOW
			text_col = Pal.STONE_D
		draw_rect(r, bg)
		draw_rect(r.grow(-0.5), border, false, 1.0)
		if not enabled:
			# hatch, so disabled never relies on colour alone
			for k in range(2, 50, 4):
				draw_line(Vector2(r.position.x + k, r.position.y + 2),
					Vector2(r.position.x + k + 10, r.position.y + BTN_H - 2), Pal.OUTLINE, 1.0)
		var region := Rect2(i * 16, 0 if enabled else 16, 16, 16)
		draw_texture_rect_region(icons, Rect2(r.position + Vector2(3, 3), Vector2(16, 16)), region)
		var key := str(act)
		draw_string(font, r.position + Vector2(4, 27), key, HORIZONTAL_ALIGNMENT_LEFT, -1, 8, text_col)
		draw_string(font, r.position + Vector2(20, 13), _short_name(act), HORIZONTAL_ALIGNMENT_LEFT, -1, 8, text_col)
		var cost := int(sim.god.cost_of(act, sim.cfg))
		var cost_col := Pal.DIVINE if enabled else Pal.BLOOD
		var ctext := str(cost)
		var cw := font.get_string_size(ctext, HORIZONTAL_ALIGNMENT_LEFT, -1, 8).x
		draw_string(font, r.position + Vector2(BTN_W - 4 - cw, 27), ctext, HORIZONTAL_ALIGNMENT_LEFT, -1, 8, cost_col)


func _short_name(act: int) -> String:
	match act:
		Defs.Act.OMEN: return "OMEN"
		Defs.Act.DREAM: return "DREAM"
		Defs.Act.SMALL: return "SMALL"
		Defs.Act.GREAT: return "GREAT"
		Defs.Act.PUNISH: return "PUNISH"
		Defs.Act.SILENCE: return "SILENT"
	return ""


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		var idx := int(event.position.x / BTN_W)
		if idx != hover:
			hover = clampi(idx, 0, 5)
			queue_redraw()
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		var idx := int(event.position.x / BTN_W)
		if idx < 0 or idx > 5:
			return
		if event.pressed:
			pressed = idx
			queue_redraw()
		else:
			pressed = -1
			emit_signal("act_clicked", idx + 1)
			accept_event()
	elif event is InputEventScreenTouch and event.pressed:
		var idx := int(event.position.x / BTN_W)
		if idx >= 0 and idx <= 5:
			emit_signal("act_clicked", idx + 1)


func _notification(what: int) -> void:
	if what == NOTIFICATION_MOUSE_EXIT:
		hover = -1
		queue_redraw()

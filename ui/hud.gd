class_name Hud
extends Control
## In-game HUD shell: side panel (panel.tscn), action bar (action_bar.tscn),
## a feedback message line and the perf label. Layout follows the 480x270 spec;
## the action bar grows on small windows (see apply_small_screen).

signal act_selected(act: int)
signal mute_toggled(muted: bool)
signal flashing_toggled(reduced: bool)
signal pause_pressed

var panel: SidePanel
var action_bar: ActionBar
var message_label: Label
var perf_label: Label
var _perf_on: bool = false

func _ready() -> void:
	mouse_filter = MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)
	if has_theme_font_override("font_size"):
		pass
	panel = load("res://ui/panel.tscn").instantiate()
	panel.position = Vector2(320, 0)
	panel.size = Vector2(160, 270)
	panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	panel.custom_minimum_size = Vector2(160, 270)
	add_child(panel)
	panel.mute_toggled.connect(func(m: bool) -> void: mute_toggled.emit(m))
	panel.flashing_toggled.connect(func(r: bool) -> void: flashing_toggled.emit(r))
	panel.pause_pressed.connect(func() -> void: pause_pressed.emit())
	action_bar = load("res://ui/action_bar.tscn").instantiate()
	action_bar.position = Vector2(0, 240)
	action_bar.size = Vector2(320, 30)
	add_child(action_bar)
	action_bar.act_selected.connect(func(a: int) -> void: act_selected.emit(a))
	message_label = Label.new()
	message_label.position = Vector2(2, 224)
	message_label.size = Vector2(316, 14)
	message_label.add_theme_font_size_override("font_size", 8)
	message_label.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(message_label)
	perf_label = Label.new()
	perf_label.position = Vector2(2, 2)
	perf_label.size = Vector2(180, 40)
	perf_label.add_theme_font_size_override("font_size", 8)
	perf_label.visible = false
	perf_label.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(perf_label)

func apply_small_screen(small: bool) -> void:
	if small:
		action_bar.position = Vector2(0, 226)
		action_bar.size = Vector2(320, 44)
		for b in action_bar.buttons:
			b.custom_minimum_size = Vector2(52, 44)
	else:
		action_bar.position = Vector2(0, 240)
		action_bar.size = Vector2(320, 30)

func set_message(text: String) -> void:
	message_label.text = text

func set_perf_visible(on: bool) -> void:
	_perf_on = on
	perf_label.visible = on

func refresh(sim: Sim, selected: int, presence: float, costs: Array) -> void:
	panel.refresh(sim, selected)
	action_bar.refresh(presence, costs)

func set_perf_text(text: String) -> void:
	if _perf_on:
		perf_label.text = text

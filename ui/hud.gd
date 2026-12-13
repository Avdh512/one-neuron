class_name Hud
extends Control
## 1280x720 HUD: top status bar, right neuron panel, bottom act bar, event log.

signal act_selected(act: int)
signal mute_toggled(muted: bool)
signal flashing_toggled(reduced: bool)
signal pause_pressed

var panel: SidePanel
var action_bar: ActionBar
var message_label: Label
var perf_label: Label
var top_day: Label
var top_presence: Label
var top_faith: Label
var top_alive: Label
var top_presence_bar: ProgressBar
var log_box: PanelContainer
var log_label: Label
var _perf_on: bool = false

func _ready() -> void:
	mouse_filter = MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)
	# --- top status bar
	var top: PanelContainer = PanelContainer.new()
	top.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top.custom_minimum_size = Vector2(0, 52)
	add_child(top)
	var row: HBoxContainer = HBoxContainer.new()
	row.add_theme_constant_override("separation", 22)
	top.add_child(row)
	top_day = _mk_label(row, "Day 1/20", 20)
	top_presence = _mk_label(row, "Presence 10", 18)
	top_presence_bar = ProgressBar.new()
	top_presence_bar.max_value = 30.0
	top_presence_bar.show_percentage = false
	top_presence_bar.custom_minimum_size = Vector2(220, 16)
	top_presence_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(top_presence_bar)
	top_faith = _mk_label(row, "mean faith 0.00", 18)
	top_alive = _mk_label(row, "alive 6", 18)
	var spacer: Control = Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(spacer)
	perf_label = _mk_label(row, "", 14)
	perf_label.visible = false
	# --- right panel
	panel = load("res://ui/panel.tscn").instantiate()
	panel.set_anchors_preset(Control.PRESET_RIGHT_WIDE)
	panel.offset_left = -372
	panel.offset_right = -8
	panel.offset_top = 60
	panel.offset_bottom = -80
	add_child(panel)
	panel.mute_toggled.connect(func(m: bool) -> void: mute_toggled.emit(m))
	panel.flashing_toggled.connect(func(r: bool) -> void: flashing_toggled.emit(r))
	panel.pause_pressed.connect(func() -> void: pause_pressed.emit())
	# --- bottom act bar
	action_bar = load("res://ui/action_bar.tscn").instantiate()
	action_bar.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	action_bar.offset_left = 8
	action_bar.offset_right = -380
	action_bar.offset_top = -76
	action_bar.offset_bottom = -8
	add_child(action_bar)
	action_bar.act_selected.connect(func(a: int) -> void: act_selected.emit(a))
	# --- message
	message_label = Label.new()
	message_label.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	message_label.offset_left = 12
	message_label.offset_right = -380
	message_label.offset_top = -104
	message_label.offset_bottom = -80
	message_label.add_theme_font_size_override("font_size", 16)
	message_label.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(message_label)
	# --- event log (bottom left, above the act bar)
	log_box = PanelContainer.new()
	log_box.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	log_box.offset_left = 8
	log_box.offset_top = -230
	log_box.offset_right = 520
	log_box.offset_bottom = -110
	add_child(log_box)
	log_label = Label.new()
	log_label.add_theme_font_size_override("font_size", 14)
	log_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	log_box.add_child(log_label)

func _mk_label(parent: Container, text: String, size: int) -> Label:
	var l: Label = Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	parent.add_child(l)
	return l

func apply_small_screen(small: bool) -> void:
	# Touch targets: the act bar is already 68 px tall; on small screens make it taller.
	if small:
		action_bar.offset_top = -92
		for b in action_bar.buttons:
			b.custom_minimum_size = Vector2(120, 76)
	else:
		action_bar.offset_top = -76
		for b in action_bar.buttons:
			b.custom_minimum_size = Vector2(150, 64)

func set_message(text: String) -> void:
	message_label.text = text

func set_perf_visible(on: bool) -> void:
	_perf_on = on
	perf_label.visible = on

func refresh(sim: Sim, selected: int, presence: float, costs: Array) -> void:
	panel.refresh(sim, selected)
	action_bar.refresh(presence, costs)
	top_day.text = "Day %d/20 · %s" % [sim.day, ["dawn", "day", "dusk", "night"][sim.phase()]]
	top_presence.text = "Presence %d/%d" % [int(sim.god.presence), int(sim.cfg.presence_max)]
	top_presence_bar.value = sim.god.presence
	top_faith.text = "mean faith %.2f" % sim.mean_faith
	top_alive.text = "alive %d · food %d · wood %d" % [sim.alive_count, sim.food_store, sim.wood_store]
	var lines: Array[String] = sim.recent_log_lines(6)
	log_label.text = "\n".join(lines)
	log_box.visible = not lines.is_empty()

func set_perf_text(text: String) -> void:
	if _perf_on:
		perf_label.text = text

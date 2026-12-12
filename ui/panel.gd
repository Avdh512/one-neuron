class_name SidePanel
extends PanelContainer
## Right panel: the neuron panel for the selected villager (the heart of the
## game) plus a compact faith list for all six. Refreshed at most 10 Hz.

signal mute_toggled(muted: bool)
signal flashing_toggled(reduced: bool)
signal log_expand_toggled(expanded: bool)
signal pause_pressed

const FEATURE_NAMES: Array[String] = ["fear", "hunger", "miracle", "omen", "peer", "trust", "alone", "voice"]

var day_label: Label
var presence_bar: ProgressBar
var presence_label: Label
var mean_label: Label
var mini_bars: Array[ProgressBar] = []
var mini_labels: Array[Label] = []
var selected_name: Label
var need_label: Label
var feature_bars: Array[ProgressBar] = []
var weight_bars: Array[WeightBar] = []
var weight_labels: Array[Label] = []
var faith_label: Label
var events_label: Label
var log_label: Label
var log_expanded: bool = false
var mute_box: CheckBox
var flash_box: CheckBox
var reduce_flashing: bool = false
var cost_label: Label
var lineage_label: Label

func _ready() -> void:
	custom_minimum_size = Vector2(360, 0)
	var bg: StyleBoxFlat = StyleBoxFlat.new()
	bg.bg_color = Color(0.086, 0.078, 0.125, 0.96)
	bg.border_color = Color(0.20, 0.19, 0.26, 1.0)
	bg.set_border_width_all(2)
	bg.set_corner_radius_all(4)
	bg.content_margin_left = 14
	bg.content_margin_right = 14
	bg.content_margin_top = 12
	bg.content_margin_bottom = 12
	add_theme_stylebox_override("panel", bg)
	var vbox: VBoxContainer = VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 6)
	add_child(vbox)
	# --- run summary (duplicated at the top bar; kept here for the panel's own header)
	day_label = _label(vbox, "Day 1/20", 16)
	presence_label = _label(vbox, "Presence 10/30", 14)
	presence_bar = _bar(vbox, 30.0)
	presence_bar.custom_minimum_size = Vector2(0, 10)
	mean_label = _label(vbox, "mean faith 0.00 · alive 6", 14)
	for pair in range(3):
		var row: HBoxContainer = _hbox(vbox)
		for k in range(2):
			var idx: int = pair * 2 + k
			var lab: Label = _label(row, "V%d" % idx, 14)
			lab.custom_minimum_size = Vector2(26, 0)
			mini_labels.append(lab)
			mini_bars.append(_bar(row, 1.0))
	var sep: HSeparator = HSeparator.new()
	vbox.add_child(sep)
	# --- neuron panel
	selected_name = _label(vbox, "V0", 18)
	need_label = _label(vbox, "", 14)
	need_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	for i in range(8):
		var r: HBoxContainer = _hbox(vbox)
		var name_lab: Label = _label(r, FEATURE_NAMES[i], 14)
		name_lab.custom_minimum_size = Vector2(78, 0)
		var fb: ProgressBar = _bar(r, 1.0)
		fb.custom_minimum_size = Vector2(74, 14)
		feature_bars.append(fb)
		var wb: WeightBar = WeightBar.new()
		wb.custom_minimum_size = Vector2(96, 16)
		r.add_child(wb)
		weight_bars.append(wb)
		var wl: Label = _label(r, "+0.0", 14)
		wl.custom_minimum_size = Vector2(48, 0)
		weight_labels.append(wl)
	faith_label = _label(vbox, "faith 0.00", 18)
	lineage_label = _label(vbox, "", 14)
	events_label = _label(vbox, "", 13)
	events_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var sep2: HSeparator = HSeparator.new()
	vbox.add_child(sep2)
	var head: HBoxContainer = _hbox(vbox)
	_label(head, "log", 14)
	var spacer: Control = Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(spacer)
	mute_box = CheckBox.new()
	mute_box.text = "mute"
	mute_box.add_theme_font_size_override("font_size", 14)
	mute_box.toggled.connect(func(on: bool) -> void: mute_toggled.emit(on))
	head.add_child(mute_box)
	flash_box = CheckBox.new()
	flash_box.text = "reduce flashing"
	flash_box.add_theme_font_size_override("font_size", 14)
	flash_box.toggled.connect(func(on: bool) -> void:
		reduce_flashing = on
		flashing_toggled.emit(on))
	head.add_child(flash_box)
	var pause_btn: Button = Button.new()
	pause_btn.text = "pause"
	pause_btn.add_theme_font_size_override("font_size", 14)
	pause_btn.pressed.connect(func() -> void: pause_pressed.emit())
	head.add_child(pause_btn)
	# The event log lives bottom-left in the HUD; the panel keeps the buttons.
	log_label = Label.new()

func _label(parent: Container, text: String, size: int = 14) -> Label:
	var l: Label = Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	parent.add_child(l)
	return l

func _hbox(parent: Container) -> HBoxContainer:
	var h: HBoxContainer = HBoxContainer.new()
	h.add_theme_constant_override("separation", 4)
	parent.add_child(h)
	return h

func _bar(parent: Container, max_value: float) -> ProgressBar:
	var p: ProgressBar = ProgressBar.new()
	p.min_value = 0.0
	p.max_value = max_value
	p.step = 0.01
	p.show_percentage = false
	p.custom_minimum_size = Vector2(0, 12)
	p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	parent.add_child(p)
	return p

func refresh(sim: Sim, selected: int) -> void:
	if sim == null:
		return
	day_label.text = "Day %d/20 · %s" % [sim.day, ["dawn", "day", "dusk", "night"][sim.phase()]]
	presence_bar.value = sim.god.presence
	presence_label.text = "Presence %d/%d · food %d · wood %d" % [
		int(sim.god.presence), int(sim.cfg.presence_max), sim.food_store, sim.wood_store]
	mean_label.text = "mean faith %.2f · alive %d · fire %s" % [
		sim.mean_faith, sim.alive_count, "lit" if sim.fire_lit else "OUT"]
	for i in range(6):
		var v: Villager = sim.villagers[i]
		mini_bars[i].value = v.faith
		mini_labels[i].text = "V%d %.2f" % [v.id, v.faith]
		mini_bars[i].modulate = Color(1, 1, 1) if v.alive else Color(0.45, 0.45, 0.45)
		mini_labels[i].modulate = Color(1, 1, 1) if v.alive else Color(0.45, 0.45, 0.45)
	var sv: Villager = sim.villagers[clampi(selected, 0, 5)]
	selected_name.text = "%s · V%d · %s" % [sv.name, sv.id, "alive" if sv.alive else "dead"]
	need_label.text = "sat %d · warm %d · nrg %d · fear %d · hp %d · %s" % [
		int(sv.satiety), int(sv.warmth), int(sv.energy), int(sv.fear), int(sv.health),
		Villager.ACTION_NAMES[sv.action]]
	for i in range(8):
		feature_bars[i].value = sv.features[i]
		weight_bars[i].value = sv.neuron.w[i]
		weight_bars[i].reduce_flashing = reduce_flashing
		weight_labels[i].text = "%+.1f" % sv.neuron.w[i]
	faith_label.text = "faith %.2f · bias %+.2f (%s)" % [
		sv.faith, sv.neuron.b, "believer" if sv.faith > 0.5 else "skeptic"]
	var ev: String = ""
	for line in sv.last_events:
		ev += line + "\n"
	events_label.text = ev.strip_edges()
	if log_label != null:
		log_label.text = ""

func set_muted(muted: bool) -> void:
	mute_box.button_pressed = muted

func set_reduce_flashing(on: bool) -> void:
	reduce_flashing = on
	flash_box.button_pressed = on

func _max_generation(sim: Sim) -> int:
	var g: int = 0
	for v in sim.villagers:
		g = maxi(g, v.generation)
	return g

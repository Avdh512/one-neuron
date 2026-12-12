class_name SidePanel
extends PanelContainer
## Side panel (x 320-480): compact layout that fits all eight neuron rows in
## the 270px viewport. Refreshed at most 10 Hz by the owner.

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
var selected_name: Label
var feature_bars: Array[ProgressBar] = []
var weight_bars: Array[WeightBar] = []
var weight_labels: Array[Label] = []
var faith_label: Label
var needs_label: Label
var events_label: Label
var log_label: Label
var log_expanded: bool = false
var mute_box: CheckBox
var flash_box: CheckBox
var reduce_flashing: bool = false

func _ready() -> void:
	var vbox: VBoxContainer = VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 0)
	add_child(vbox)
	var day_row: HBoxContainer = _hbox(vbox)
	day_label = _label(day_row, "Day 1/20")
	var day_spacer: Control = Control.new()
	day_spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	day_row.add_child(day_spacer)
	var pause_btn: Button = Button.new()
	pause_btn.text = "pause"
	pause_btn.pressed.connect(func() -> void: pause_pressed.emit())
	day_row.add_child(pause_btn)
	presence_label = Label.new()  # folded into the day line (height budget)
	presence_bar = _bar(vbox, 30.0)
	presence_bar.custom_minimum_size = Vector2(0, 6)
	mean_label = _label(vbox, "mean faith 0.00 · alive 6")
	for pair in range(3):
		var row: HBoxContainer = _hbox(vbox)
		for k in range(2):
			var idx: int = pair * 2 + k
			var lab: Label = _label(row, "V%d" % idx)
			lab.custom_minimum_size = Vector2(14, 0)
			var mb: ProgressBar = _bar(row, 1.0)
			mb.custom_minimum_size = Vector2(0, 6)
			mini_bars.append(mb)
	var sep: HSeparator = HSeparator.new()
	vbox.add_child(sep)
	selected_name = _label(vbox, "V0")
	needs_label = Label.new()  # not added to the tree; folded into the faith line (height budget)
	for i in range(8):
		var r: HBoxContainer = _hbox(vbox)
		var name_lab: Label = _label(r, FEATURE_NAMES[i])
		name_lab.custom_minimum_size = Vector2(32, 0)
		var fb: ProgressBar = _bar(r, 1.0)
		fb.custom_minimum_size = Vector2(34, 7)
		feature_bars.append(fb)
		var wb: WeightBar = WeightBar.new()
		wb.custom_minimum_size = Vector2(42, 8)
		r.add_child(wb)
		weight_bars.append(wb)
		var wl: Label = _label(r, "+0.0")
		wl.custom_minimum_size = Vector2(22, 0)
		weight_labels.append(wl)
	faith_label = _label(vbox, "faith 0.00")
	events_label = _label(vbox, "")
	events_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var sep2: HSeparator = HSeparator.new()
	vbox.add_child(sep2)
	var log_head: HBoxContainer = _hbox(vbox)
	_label(log_head, "log")
	var expand_btn: Button = Button.new()
	expand_btn.text = "+"
	expand_btn.tooltip_text = "expand log"
	expand_btn.pressed.connect(func() -> void:
		log_expanded = not log_expanded
		log_expand_toggled.emit(log_expanded))
	log_head.add_child(expand_btn)
	mute_box = CheckBox.new()
	mute_box.text = "mute"
	mute_box.add_theme_font_size_override("font_size", 8)
	mute_box.toggled.connect(func(on: bool) -> void: mute_toggled.emit(on))
	log_head.add_child(mute_box)
	flash_box = CheckBox.new()
	flash_box.text = "flash"
	flash_box.tooltip_text = "reduce flashing"
	flash_box.add_theme_font_size_override("font_size", 8)
	flash_box.toggled.connect(func(on: bool) -> void:
		reduce_flashing = on
		flashing_toggled.emit(on))
	log_head.add_child(flash_box)
	log_label = _label(vbox, "")
	log_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART

func _label(parent: Container, text: String) -> Label:
	var l: Label = Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", 8)
	parent.add_child(l)
	return l

func _hbox(parent: Container) -> HBoxContainer:
	var h: HBoxContainer = HBoxContainer.new()
	h.add_theme_constant_override("separation", 2)
	parent.add_child(h)
	return h

func _bar(parent: Container, max_value: float) -> ProgressBar:
	var p: ProgressBar = ProgressBar.new()
	p.min_value = 0.0
	p.max_value = max_value
	p.step = 0.01
	p.show_percentage = false
	p.custom_minimum_size = Vector2(0, 8)
	p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	parent.add_child(p)
	return p

func refresh(sim: Sim, selected: int) -> void:
	if sim == null:
		return
	day_label.text = "Day %d/20 %s · Presence %d/%d" % [sim.day, ["dawn", "day", "dusk", "night"][sim.phase()], int(sim.god.presence), int(sim.cfg.presence_max)]
	presence_bar.value = sim.god.presence
	presence_label.text = "Presence %d/%d  food %d wood %d" % [
		int(sim.god.presence), int(sim.cfg.presence_max), sim.food_store, sim.wood_store]
	mean_label.text = "mean faith %.2f · alive %d · fire %s" % [
		sim.mean_faith, sim.alive_count, "lit" if sim.fire_lit else "OUT"]
	for i in range(6):
		var v: Villager = sim.villagers[i]
		mini_bars[i].value = v.faith
		mini_bars[i].modulate = Color(1, 1, 1) if v.alive else Color(0.4, 0.4, 0.4)
	var sv: Villager = sim.villagers[clampi(selected, 0, 5)]
	selected_name.text = "V%d — %s" % [sv.id, "alive" if sv.alive else "DEAD"]
	needs_label.text = "sat %d warm %d nrg %d fear %d hp %d" % [
		int(sv.satiety), int(sv.warmth), int(sv.energy), int(sv.fear), int(sv.health)]
	for i in range(8):
		feature_bars[i].value = sv.features[i]
		weight_bars[i].value = sv.neuron.w[i]
		weight_bars[i].reduce_flashing = reduce_flashing
		weight_labels[i].text = "%+.1f" % sv.neuron.w[i]
	faith_label.text = "faith %.2f b %+.2f · %s" % [sv.faith, sv.neuron.b, needs_label.text]
	var ev_text: String = ""
	for line in sv.last_events:
		ev_text += line + "\n"
	events_label.text = ev_text.strip_edges()
	log_label.text = "\n".join(sim.recent_log_lines(8 if log_expanded else 5))

func set_muted(muted: bool) -> void:
	mute_box.button_pressed = muted

func set_reduce_flashing(on: bool) -> void:
	reduce_flashing = on
	flash_box.button_pressed = on

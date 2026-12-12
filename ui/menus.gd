class_name Menus
extends CanvasLayer
## Title, pause and end screens, plus the portrait "rotate" notice.
## Built once in _ready; shown/hidden by the owner. process_mode ALWAYS so
## buttons work while the game is paused by flag.

signal play_seed(seed_text: String)
signal resume_pressed
signal restart_pressed
signal copy_seed_pressed
signal title_pressed

var title_box: Control
var pause_box: Control
var end_box: Control
var rotate_label: Label
var seed_edit: LineEdit
var end_title: Label
var end_reason: Label
var end_epitaph: Label
var end_seed: Label

func _ready() -> void:
	layer = 10
	process_mode = Node.PROCESS_MODE_ALWAYS
	title_box = _screen()
	_build_title(title_box)
	pause_box = _screen()
	_build_pause(pause_box)
	end_box = _screen()
	_build_end(end_box)
	rotate_label = Label.new()
	rotate_label.text = "Rotate your device"
	rotate_label.add_theme_font_size_override("font_size", 16)
	rotate_label.set_anchors_preset(Control.PRESET_CENTER)
	rotate_label.visible = false
	add_child(rotate_label)
	title_box.visible = true
	pause_box.visible = false
	end_box.visible = false

func _screen() -> Control:
	var root: Control = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	var dim: ColorRect = ColorRect.new()
	dim.color = Color(0.05, 0.04, 0.08, 0.88)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_child(dim)
	add_child(root)
	return root

func _centered_vbox(parent: Control) -> VBoxContainer:
	var center: CenterContainer = CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	parent.add_child(center)
	var vbox: VBoxContainer = VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 6)
	vbox.alignment = BoxContainer.ALIGNMENT_CENTER
	center.add_child(vbox)
	return vbox

func _label(parent: Container, text: String, size: int = 8) -> Label:
	var l: Label = Label.new()
	l.text = text
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", size)
	parent.add_child(l)
	return l

func _button(parent: Container, text: String, cb: Callable) -> Button:
	var b: Button = Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(180, 24)
	b.pressed.connect(cb)
	parent.add_child(b)
	return b

func _build_title(root: Control) -> void:
	var vbox: VBoxContainer = _centered_vbox(root)
	var logo: TextureRect = TextureRect.new()
	logo.texture = load("res://assets/logo.png")
	logo.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	logo.custom_minimum_size = Vector2(320, 64)
	logo.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	vbox.add_child(logo)
	_label(vbox, "A fake god. Six villagers. One neuron each — faith is its output.", 8)
	_label(vbox, "Spend Presence on omens and miracles. Silence is free.", 8)
	_label(vbox, "Keep at least 4 believers alive for 20 days.", 8)
	var row: HBoxContainer = HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 4)
	vbox.add_child(row)
	_label(row, "seed", 8)
	seed_edit = LineEdit.new()
	seed_edit.text = "12345"
	seed_edit.custom_minimum_size = Vector2(110, 20)
	row.add_child(seed_edit)
	var play_btn: Button = _button(vbox, "PLAY", func() -> void: play_seed.emit(seed_edit.text))
	play_btn.custom_minimum_size = Vector2(180, 32)
	_label(vbox, "keys 1-6 acts · tab villager · space pause · P perf", 8)

func _build_pause(root: Control) -> void:
	var vbox: VBoxContainer = _centered_vbox(root)
	_label(vbox, "PAUSED", 16)
	_button(vbox, "resume", func() -> void: resume_pressed.emit())
	_button(vbox, "restart (same seed)", func() -> void: restart_pressed.emit())
	_button(vbox, "title", func() -> void: title_pressed.emit())

func _build_end(root: Control) -> void:
	var vbox: VBoxContainer = _centered_vbox(root)
	end_title = _label(vbox, "THE VALLEY BELIEVES", 16)
	end_reason = _label(vbox, "", 8)
	end_epitaph = _label(vbox, "", 8)
	end_epitaph.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	end_epitaph.custom_minimum_size = Vector2(320, 40)
	end_seed = _label(vbox, "seed 12345", 8)
	_button(vbox, "restart (same seed)", func() -> void: restart_pressed.emit())
	_button(vbox, "copy seed", func() -> void: copy_seed_pressed.emit())
	_button(vbox, "title", func() -> void: title_pressed.emit())

func show_title() -> void:
	title_box.visible = true
	pause_box.visible = false
	end_box.visible = false

func show_pause(on: bool) -> void:
	pause_box.visible = on

func show_end(won: bool, reason: String, epitaph: String, seed_text: String) -> void:
	title_box.visible = false
	pause_box.visible = false
	end_box.visible = true
	end_title.text = "THE VALLEY BELIEVES" if won else "THE VALLEY FORGETS YOU"
	end_reason.text = reason
	end_epitaph.text = epitaph
	end_seed.text = "seed " + seed_text

func hide_all() -> void:
	title_box.visible = false
	pause_box.visible = false
	end_box.visible = false

func set_rotate_visible(on: bool) -> void:
	rotate_label.visible = on

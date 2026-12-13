class_name Menus
extends Control
## Title screen and end screen. The only place that starts a run.

static var pending_seed: String = ""
static var show_end: bool = false
static var end_won: bool = false
static var end_epitaph: String = ""
static var end_seed: String = ""
static var end_faith: Array[float] = []
static var end_miracles: Array[int] = []
static var end_days: int = 20
static var continue_save: bool = false

var seed_input: LineEdit
var _end_mode := false


func _ready() -> void:
	seed_input = null
	_end_mode = show_end
	ScreenFit.apply(get_window())
	if show_end:
		_build_end()
	else:
		_build_title()


func _clear() -> void:
	for c in get_children():
		c.queue_free()


func _build_title() -> void:
	_clear()
	var bg := TextureRect.new()
	bg.texture = load("res://assets/title_bg.png")
	bg.position = Vector2.ZERO
	bg.size = Vector2(480, 270)
	bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.stretch_mode = TextureRect.STRETCH_SCALE
	bg.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	add_child(bg)

	var logo := TextureRect.new()
	logo.texture = load("res://assets/logo.png")
	logo.position = Vector2(80, 26)
	logo.size = Vector2(320, 64)
	logo.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	logo.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT
	logo.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	add_child(logo)

	var sub := Label.new()
	sub.text = "A FAKE GOD WITH A MIRACLE BUDGET"
	sub.position = Vector2(60, 100)
	sub.size = Vector2(360, 10)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(sub)

	var premise := Label.new()
	premise.text = "SIX VILLAGERS. EACH MIND IS ONE NEURON.\nITS OUTPUT IS THEIR FAITH IN YOU.\nSURVIVE TWENTY DAYS."
	premise.position = Vector2(60, 118)
	premise.size = Vector2(360, 40)
	premise.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(premise)

	seed_input = LineEdit.new()
	seed_input.position = Vector2(140, 172)
	seed_input.size = Vector2(200, 18)
	seed_input.placeholder_text = "SEED (EMPTY = RANDOM)"
	seed_input.max_length = 16
	seed_input.text = ""
	seed_input.alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(seed_input)

	var play := Button.new()
	play.text = "PLAY"
	play.position = Vector2(130, 200) if FileAccess.file_exists("user://save.json") else Vector2(190, 200)
	play.size = Vector2(100, 24)
	play.custom_minimum_size = Vector2(100, 24)
	play.pressed.connect(_on_play)
	add_child(play)

	if FileAccess.file_exists("user://save.json"):
		var cont := Button.new()
		cont.text = "CONTINUE"
		cont.position = Vector2(240, 200)
		cont.size = Vector2(110, 24)
		cont.custom_minimum_size = Vector2(110, 24)
		cont.pressed.connect(_on_continue)
		add_child(cont)

	var hint := Label.new()
	hint.text = "MOUSE, KEYBOARD OR TOUCH   ·   20 DAYS ~ 15 MIN"
	hint.position = Vector2(40, 236)
	hint.size = Vector2(400, 10)
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint.modulate = Color(1, 1, 1, 0.7)
	add_child(hint)


func _build_end() -> void:
	_clear()
	var bg := ColorRect.new()
	bg.color = Pal.OUTLINE
	bg.size = Vector2(480, 270)
	add_child(bg)

	var crest := TextureRect.new()
	crest.texture = load("res://assets/omen.png")
	crest.position = Vector2(232, 18)
	crest.size = Vector2(16, 16)
	crest.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	if not end_won:
		crest.modulate = Color(0.659, 0.227, 0.196, 1)
	add_child(crest)

	var title := Label.new()
	title.text = "YOU WERE BELIEVED" if end_won else "YOU WERE FORGOTTEN"
	title.position = Vector2(40, 42)
	title.size = Vector2(400, 12)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(title)

	var chart := EndChart.new()
	chart.position = Vector2(60, 60)
	chart.size = Vector2(360, 66)
	chart.faith = end_faith
	chart.miracle_days = end_miracles
	chart.total_days = end_days
	add_child(chart)

	var body := Label.new()
	body.text = end_epitaph
	body.position = Vector2(60, 132)
	body.size = Vector2(360, 52)
	body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(body)

	var again := Button.new()
	again.text = "PLAY AGAIN"
	again.position = Vector2(100, 190)
	again.size = Vector2(130, 24)
	again.pressed.connect(_on_play_again)
	add_child(again)

	var copy := Button.new()
	copy.text = "COPY SEED"
	copy.position = Vector2(250, 190)
	copy.size = Vector2(130, 24)
	copy.pressed.connect(_on_copy_seed)
	add_child(copy)

	var title_btn := Button.new()
	title_btn.text = "TITLE"
	title_btn.position = Vector2(190, 224)
	title_btn.size = Vector2(100, 22)
	title_btn.pressed.connect(_on_title)
	add_child(title_btn)


func _on_play() -> void:
	var text := ""
	if seed_input != null:
		text = seed_input.text
	pending_seed = text
	continue_save = false
	show_end = false
	get_tree().change_scene_to_file("res://ui/game.tscn")


func _on_continue() -> void:
	continue_save = true
	show_end = false
	get_tree().change_scene_to_file("res://ui/game.tscn")


func _on_play_again() -> void:
	pending_seed = end_seed
	show_end = false
	get_tree().change_scene_to_file("res://ui/game.tscn")


func _on_copy_seed() -> void:
	DisplayServer.clipboard_set(end_seed)


func _on_title() -> void:
	show_end = false
	get_tree().change_scene_to_file("res://ui/menus.tscn")


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if not _end_mode and (event.keycode == KEY_ENTER or event.keycode == KEY_KP_ENTER):
			_on_play()
		elif _end_mode and event.keycode == KEY_ENTER:
			_on_play_again()

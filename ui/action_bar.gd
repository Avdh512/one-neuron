class_name ActionBar
extends HBoxContainer
## Six god-act buttons with icon, key, cost. Disabled buttons say why.

signal act_selected(act: int)

const ACT_NAMES: Array[String] = ["OMEN", "DREAM", "SMALL", "GREAT", "PUNISH", "SILENCE"]
const KEYS: Array[String] = ["1", "2", "3", "4", "5", "6"]

var buttons: Array[Button] = []
var selected_act: int = -1

func _init() -> void:
	alignment = BoxContainer.ALIGNMENT_BEGIN
	add_theme_constant_override("separation", 1)

func _ready() -> void:
	var tex: Texture2D = load("res://assets/icons.png")
	for i in range(6):
		var b: Button = Button.new()
		b.custom_minimum_size = Vector2(52, 28)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.size_flags_vertical = Control.SIZE_EXPAND_FILL
		b.tooltip_text = ACT_NAMES[i]
		var at: AtlasTexture = AtlasTexture.new()
		at.atlas = tex
		at.region = Rect2(i * 16, 0, 16, 16)
		b.icon = at
		b.vertical_icon_alignment = VERTICAL_ALIGNMENT_CENTER
		b.icon_alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.alignment = HORIZONTAL_ALIGNMENT_CENTER
		b.add_theme_font_size_override("font_size", 8)
		var act: int = i
		b.pressed.connect(func() -> void: act_selected.emit(act))
		add_child(b)
		buttons.append(b)
	set_selected_act(-1)

func set_selected_act(act: int) -> void:
	selected_act = act
	for i in range(buttons.size()):
		buttons[i].modulate = Color(1.35, 1.35, 1.35) if i == act else Color.WHITE

func refresh(presence: float, costs: Array) -> void:
	for i in range(buttons.size()):
		var cost: float = float(costs[i])
		var b: Button = buttons[i]
		if presence < cost:
			b.disabled = true
			b.text = "%s %s\nneed%d" % [KEYS[i], ACT_NAMES[i], int(ceil(cost - presence))]
		else:
			b.disabled = false
			b.text = "%s %s\n%d" % [KEYS[i], ACT_NAMES[i], int(cost)]

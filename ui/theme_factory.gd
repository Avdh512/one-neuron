class_name ThemeFactory
extends RefCounted
## Builds the single game Theme from the 16-color palette + Silkscreen font.
## (data/theme.tres is generated from this by tools/make_theme.gd.)

const C_OUTLINE: Color = Color(0.051, 0.043, 0.078)
const C_SHADOW: Color = Color(0.165, 0.141, 0.220)
const C_STONE_D: Color = Color(0.290, 0.267, 0.345)
const C_STONE_L: Color = Color(0.490, 0.478, 0.525)
const C_BONE: Color = Color(0.851, 0.831, 0.780)
const C_RED: Color = Color(0.659, 0.227, 0.196)
const C_CYAN: Color = Color(0.224, 0.816, 0.847)

static func _flat(bg: Color, border: Color = C_OUTLINE) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(1)
	sb.content_margin_left = 4
	sb.content_margin_right = 4
	sb.content_margin_top = 2
	sb.content_margin_bottom = 2
	return sb

static func make_theme(font: Font) -> Theme:
	var th: Theme = Theme.new()
	th.default_font = font
	th.default_font_size = 16
	th.set_color("font_color", "Label", C_BONE)
	th.set_color("font_shadow_color", "Label", C_OUTLINE)
	th.set_constant("shadow_offset_x", "Label", 1)
	th.set_constant("shadow_offset_y", "Label", 1)
	# Panel / containers
	th.set_stylebox("panel", "PanelContainer", _flat(C_SHADOW))
	th.set_stylebox("panel", "Panel", _flat(C_SHADOW))
	# Buttons: every state styled; focus is a bone outline, never color-only removal.
	th.set_stylebox("normal", "Button", _flat(C_SHADOW))
	th.set_stylebox("hover", "Button", _flat(C_STONE_D))
	th.set_stylebox("pressed", "Button", _flat(C_OUTLINE, C_BONE))
	th.set_stylebox("disabled", "Button", _flat(C_SHADOW, C_STONE_D))
	th.set_stylebox("focus", "Button", _flat(Color(0, 0, 0, 0), C_BONE))
	th.set_color("font_color", "Button", C_BONE)
	th.set_color("font_hover_color", "Button", C_BONE)
	th.set_color("font_pressed_color", "Button", C_BONE)
	th.set_color("font_disabled_color", "Button", C_STONE_L)
	th.set_color("font_focus_color", "Button", C_BONE)
	# Progress bars (feature + faith bars)
	th.set_stylebox("background", "ProgressBar", _flat(C_OUTLINE))
	th.set_stylebox("fill", "ProgressBar", _flat(C_BONE, C_BONE))
	# Check boxes / line edits share the button palette.
	th.set_stylebox("normal", "LineEdit", _flat(C_OUTLINE))
	th.set_stylebox("read_only", "LineEdit", _flat(C_OUTLINE))
	th.set_stylebox("focus", "LineEdit", _flat(C_OUTLINE, C_BONE))
	th.set_color("font_color", "LineEdit", C_BONE)
	th.set_color("font_placeholder_color", "LineEdit", C_STONE_L)
	th.set_color("font_color", "CheckBox", C_BONE)
	th.set_color("font_hover_color", "CheckBox", C_BONE)
	th.set_color("font_disabled_color", "CheckBox", C_STONE_L)
	th.set_color("font_pressed_color", "CheckBox", C_BONE)
	th.set_color("font_focus_color", "CheckBox", C_BONE)
	return th

class_name NightMask
extends ColorRect
## The whole night is one shader pass: a hard dithered light texture under a
## dusk tint. Two light sources at most (fire, altar).

var _mat: ShaderMaterial
var _light_tex: Texture2D
var _world_size := Vector2(320, 240)
var _pos := PackedVector2Array([Vector2.ZERO, Vector2.ZERO, Vector2.ZERO, Vector2.ZERO])
var _strength := PackedFloat32Array([0.0, 0.0, 0.0, 0.0])


func _ready() -> void:
	var shader: Shader = load("res://view/night.gdshader")
	_mat = ShaderMaterial.new()
	_mat.shader = shader
	_light_tex = load("res://assets/light.png")
	_mat.set_shader_parameter("light_tex", _light_tex)
	_mat.set_shader_parameter("world_size", _world_size)
	material = _mat
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	color = Color(1, 1, 1, 1)


func set_world_size(size: Vector2) -> void:
	_world_size = size
	if _mat != null:
		_mat.set_shader_parameter("world_size", _world_size)


func set_light(index: int, at: Vector2, strength: float) -> void:
	if index < 0 or index > 3:
		return
	_pos[index] = at
	_strength[index] = clampf(strength, 0.0, 1.0)


func set_darkness(value: float) -> void:
	if _mat == null:
		return
	_mat.set_shader_parameter("darkness", clampf(value, 0.0, 0.95))
	_mat.set_shader_parameter("light_pos", _pos)
	_mat.set_shader_parameter("light_strength", _strength)

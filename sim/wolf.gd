class_name Wolf
extends RefCounted
## Night predator. Paths to the nearest exposed villager, avoids lit fire.

var pos: Vector2 = Vector2.ZERO
var cell: Vector2i = Vector2i.ZERO
var alive: bool = true
var bite_cd: float = 0.0
var target_id: int = -1
var path: PackedInt32Array = PackedInt32Array()
var path_i: int = 0
var path_cd: float = 0.0
var goal: Vector2i = Vector2i(-1, -1)
var anim: float = 0.0
var angry: bool = false


func spawn(at: Vector2) -> void:
	pos = at
	cell = Vector2i(floori(at.x), floori(at.y))
	alive = true
	bite_cd = 0.0
	target_id = -1
	anim = 0.0
	clear_path()


func clear_path() -> void:
	path_i = 0
	path.resize(0)
	goal = Vector2i(-1, -1)

class_name Rng
extends RefCounted
## mulberry32, masked to 32 bits. The only randomness the simulation is allowed
## to use; never randf/randi/shuffle. Cosmetic effects get their own Rng.

var s: int = 0


func _init(seed_value: int = 1) -> void:
	set_seed(seed_value)


func set_seed(seed_value: int) -> void:
	s = seed_value & 0xFFFFFFFF
	if s == 0:
		s = 0x9E3779B9


func next_u32() -> int:
	s = (s + 0x6D2B79F5) & 0xFFFFFFFF
	var t: int = s
	t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
	t = (t ^ (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF))) & 0xFFFFFFFF
	return (t ^ (t >> 14)) & 0xFFFFFFFF


func next_f() -> float:
	return float(next_u32()) / 4294967296.0


func range_f(a: float, b: float) -> float:
	return a + (b - a) * next_f()


func range_i(a: int, b: int) -> int:
	return a + (next_u32() % (b - a + 1))


func chance(p: float) -> bool:
	return next_f() < p

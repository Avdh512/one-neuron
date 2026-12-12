class_name Rng
extends RefCounted
## mulberry32, masked to 32 bits. The ONLY random source in simulation.

const MASK: int = 0xFFFFFFFF
var state: int = 1

func _init(seed_value: int = 1) -> void:
	reset(seed_value)

func reset(seed_value: int) -> void:
	state = seed_value & MASK
	if state == 0:
		state = 0x9E3779B9

func next_u32() -> int:
	state = (state + 0x6D2B79F5) & MASK
	var t: int = state
	t = ((t ^ (t >> 15)) * (t | 1)) & MASK
	t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & MASK)) & MASK
	return (t ^ (t >> 14)) & MASK

func randf() -> float:
	# NOTE: explicit self. — unqualified randf() here resolves to the global
	# @GlobalScope.randf() (engine RNG), silently breaking determinism.
	return float(self.next_u32()) / 4294967296.0

func randf_range(a: float, b: float) -> float:
	return a + self.randf() * (b - a)

func randi_range(a: int, b: int) -> int:
	if b <= a:
		return a
	return a + self.next_u32() % (b - a + 1)

func chance(p: float) -> bool:
	return self.randf() < p

func pick_index(count: int) -> int:
	if count <= 1:
		return 0
	return self.next_u32() % count

class_name SimEvents
extends RefCounted
## Preallocated ring buffer: the sim writes, the view reads. No allocation
## during play, and the view can never change simulation state.

const CAP := 512

var type: PackedInt32Array = PackedInt32Array()
var a: PackedInt32Array = PackedInt32Array()
var b: PackedInt32Array = PackedInt32Array()
var c: PackedFloat32Array = PackedFloat32Array()
var d: PackedFloat32Array = PackedFloat32Array()
var head: int = 0
var total: int = 0


func _init() -> void:
	type.resize(CAP)
	a.resize(CAP)
	b.resize(CAP)
	c.resize(CAP)
	d.resize(CAP)
	clear()


func clear() -> void:
	head = 0
	total = 0
	type.fill(0)
	a.fill(0)
	b.fill(0)
	c.fill(0.0)
	d.fill(0.0)


func push(t: int, av: int = 0, bv: int = 0, cv: float = 0.0, dv: float = 0.0) -> void:
	var i := head
	type[i] = t
	a[i] = av
	b[i] = bv
	c[i] = cv
	d[i] = dv
	head = (head + 1) % CAP
	total += 1


func slot(seq: int) -> int:
	# seq is an absolute sequence number in (total - CAP, total]
	return ((head - (total - seq)) % CAP + CAP) % CAP

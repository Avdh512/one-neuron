class_name Neuron
extends RefCounted
## One artificial neuron. Its output is the villager's faith in you.
##
##   z = b + sum(w[i] * x[i])
##   y = 1 / (1 + exp(-z))
##   error = target - y ; w[i] += lr * error * x[i] ; b += lr * error

var w: PackedFloat32Array = PackedFloat32Array()
var b: float = 0.0
var n: int = 8


func _init(rng: Rng = null, input_count: int = 8, bias_offset: float = -0.8) -> void:
	n = input_count
	w.resize(n)
	if rng != null:
		for i in n:
			w[i] = rng.range_f(-0.5, 0.5)
		b = rng.range_f(-0.5, 0.5) + bias_offset
	else:
		w.fill(0.0)
		b = bias_offset


func activate(x: PackedFloat32Array) -> float:
	var z: float = b
	for i in n:
		z += w[i] * x[i]
	return 1.0 / (1.0 + exp(-z))


func learn(x: PackedFloat32Array, target: float, lr: float, clamp_value: float) -> void:
	var y: float = activate(x)
	var err: float = target - y
	for i in n:
		w[i] = clampf(w[i] + lr * err * x[i], -clamp_value, clamp_value)
	b = clampf(b + lr * err, -clamp_value, clamp_value)

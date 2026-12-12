class_name Neuron
extends RefCounted
## One artificial neuron per villager. z = b + sum(w[i]*x[i]); y = sigmoid(z) (faith).

var w: PackedFloat32Array = PackedFloat32Array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
var x: PackedFloat32Array = PackedFloat32Array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
var b: float = 0.0
var y: float = 0.0
var last_delta: float = 0.0

func init_random(rng: Rng, cfg: Config) -> void:
	for i in range(8):
		w[i] = rng.randf_range(cfg.weight_init_min, cfg.weight_init_max)
	b = rng.randf_range(cfg.weight_init_min, cfg.weight_init_max) + cfg.bias_offset
	forward(x)

static func sigmoid(z: float) -> float:
	if z > 30.0:
		return 1.0
	if z < -30.0:
		return 0.0
	return 1.0 / (1.0 + exp(-z))

func forward(features: PackedFloat32Array) -> float:
	var z: float = b
	for i in range(8):
		x[i] = features[i]
		z += w[i] * features[i]
	y = sigmoid(z)
	return y

## Learn with the snapshot taken at the moment of the act. Returns y before update.
func learn(target: float, lr: float, snapshot: PackedFloat32Array, clamp_abs: float) -> float:
	var before: float = forward(snapshot)
	var error: float = target - before
	for i in range(8):
		w[i] = clampf(w[i] + lr * error * snapshot[i], -clamp_abs, clamp_abs)
	b += lr * error
	last_delta = forward(snapshot) - before
	return before

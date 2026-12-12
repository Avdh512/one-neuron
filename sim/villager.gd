class_name Villager
extends RefCounted
## A villager and their mind. Plain data plus one neuron.

var id: int = 0
var vname: String = ""
var variant: int = 0
var pos: Vector2 = Vector2.ZERO          # tile coordinates, cell centres
var cell: Vector2i = Vector2i.ZERO
var alive: bool = true
var death_tick: int = -1
var death_cause: int = 0
var health: float = 100.0

# needs, 0..100
var satiety: float = 70.0
var warmth: float = 70.0
var energy: float = 80.0
var fear: float = 10.0

# mind
var neuron: Neuron
var faith: float = 0.5
var x: PackedFloat32Array = PackedFloat32Array()
var charisma: float = 0.5
var base_charisma: float = 0.5
var trust: float = 0.0
var last_omen: float = 0.5
var omen_pending: bool = false
var witness_boost: float = 0.0
var peer_faith: float = 0.0
var neighbours: int = 0
var loneliness: float = 0.0
var last_speaker_charisma: float = 0.0

# learning queue (one event at a time, strongest wins)
var pending_target: float = -1.0
var pending_lr: float = 1.0
var pending_strength: float = -1.0
var pending_source: int = 0
var pending_x: PackedFloat32Array = PackedFloat32Array()
var learn_cd: float = 0.0
var last_delta: float = 0.0

# behaviour
var action: int = Defs.Action.IDLE
var action_candidate: int = 0
var action_target: Vector2 = Vector2.ZERO
var arrived: bool = false
var work_time: float = 0.0
var action_cd: float = 0.0
var path: PackedInt32Array = PackedInt32Array()
var path_i: int = 0
var path_cd: float = 0.0
var path_goal: Vector2i = Vector2i(-1, -1)
var gather_cell: Vector2i = Vector2i(-1, -1)
var gather_kind: int = 0

# status
var praying: bool = false
var sleeping: bool = false
var fever: bool = false
var dream_pending: bool = false
var dream_active: bool = false
var dream_day: int = -1
var home_cell: Vector2i = Vector2i(-1, -1)
var home_stage: int = 0
var has_home: bool = false
var gen: int = 1
var unborn: bool = false
var comforted: bool = false
var speak_cd: float = 0.0


func setup(index: int, variant_index: int, start_cell: Vector2i, rng: Rng, cfg: Config, display_name: String = "") -> void:
	id = index
	vname = display_name
	variant = variant_index
	cell = start_cell
	pos = Vector2(start_cell) + Vector2(0.5, 0.5)
	neuron = Neuron.new(rng, cfg.inputs, cfg.bias_offset)
	satiety = cfg.start_satiety
	warmth = cfg.start_warmth
	energy = cfg.start_energy
	fear = cfg.start_fear
	health = cfg.start_health
	base_charisma = rng.range_f(0.0, 0.45)
	charisma = base_charisma
	x.resize(cfg.inputs)
	x.fill(0.0)
	pending_x.resize(cfg.inputs)
	pending_x.fill(0.0)
	faith = neuron.activate(x)
	action_cd = rng.range_f(0.0, cfg.action_interval)
	speak_cd = rng.range_f(1.0, cfg.chat_interval)


func hunger01() -> float:
	return clampf((100.0 - satiety) / 100.0, 0.0, 1.0)


func cold01() -> float:
	return clampf((100.0 - warmth) / 100.0, 0.0, 1.0)


func tired01() -> float:
	return clampf((100.0 - energy) / 100.0, 0.0, 1.0)


func fear01() -> float:
	return clampf(fear / 100.0, 0.0, 1.0)


func queue_learn(target: float, lr_scale: float, source: int, now_features: PackedFloat32Array) -> void:
	# strongest pending event wins; x is snapshotted at the moment of the act
	var strength: float = absf(target - faith)
	if strength <= pending_strength:
		return
	pending_target = target
	pending_lr = lr_scale
	pending_strength = strength
	pending_source = source
	for i in pending_x.size():
		pending_x[i] = now_features[i]


func clear_path() -> void:
	path_i = 0
	path.resize(0)
	path_goal = Vector2i(-1, -1)

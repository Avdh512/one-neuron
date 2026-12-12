class_name Villager
extends RefCounted
## Mutable per-villager simulation state (plain data, no Node dependency).

const ACT_EAT: int = 0
const ACT_DRINK: int = 1
const ACT_SLEEP: int = 2
const ACT_WARM: int = 3
const ACT_GATHER: int = 4
const ACT_BUILD: int = 5
const ACT_PRAY: int = 6
const ACT_OFFER: int = 7
const ACT_FOLLOW: int = 8
const ACT_COMFORT: int = 9
const ACT_MOURN: int = 10
const ACT_FLEE: int = 11
const ACT_IDLE: int = 12

const ACTION_NAMES: Array[String] = ["eat", "drink", "sleep", "warm", "gather", "build",
	"pray", "offer", "follow", "comfort", "mourn", "flee", "idle"]

var id: int = 0
var name: String = ""
var alive: bool = true
var pos: Vector2 = Vector2.ZERO  # tile-space float position
var home_tile: Vector2i = Vector2i.ZERO
var home_stage: int = 0          # their own house: 0 none, 1 posts, 2 walls, 3 roofed
var home_progress: float = 0.0
var generation: int = 0          # 0 = founders, 1 = their children, ...
var age_days: float = 18.0       # adults start grown; children start at 0
var child_of: int = -1           # parent id (-1 for founders)

var satiety: float = 70.0
var warmth: float = 70.0
var energy: float = 80.0
var fear: float = 10.0
var health: float = 100.0
var charisma: float = 0.4
var last_speaker_charisma: float = 0.4
var feverish: bool = false

var neuron: Neuron = Neuron.new()
var features: PackedFloat32Array = PackedFloat32Array([0, 0, 0, 0, 0, 0, 0, 0])
var faith: float = 0.0

var action: int = ACT_IDLE
var target_tile: Vector2i = Vector2i.ZERO
var target_villager: int = -1
var path: Array = []
var path_idx: int = 0
var moving: bool = false
var anim_time: float = 0.0
var facing_right: bool = true

var next_decide_tick: int = 0
var next_path_tick: int = 0
var act_ready_tick: int = 0
var gather_accum: float = 0.0
var build_accum: float = 0.0
var pray_accum: float = 0.0
var mourn_learn_tick: int = 0

var miracle_until_tick: int = -1
var omen_pending: bool = false
var omen_resolve_tick: int = 0
var omen_last_value: float = 0.5
var omen_snapshot: PackedFloat32Array = PackedFloat32Array([0, 0, 0, 0, 0, 0, 0, 0])

var has_pending_learn: bool = false
var pending_target: float = 0.0
var pending_strength: float = 0.0
var pending_label: String = ""
var pending_x: PackedFloat32Array = PackedFloat32Array([0, 0, 0, 0, 0, 0, 0, 0])
var next_learn_tick: int = 0
var last_learn_tick: int = -10000
var last_learn_delta: float = 0.0

var death_tick: int = -1
var last_hurt_code: int = -1  # 0 wolf, 1 starved, 2 froze, 3 fever, 4 wounded
var last_events: Array[String] = []

func tile() -> Vector2i:
	return World.tile_of(pos)

func is_child() -> bool:
	return age_days < 4.0

func add_event(line: String) -> void:
	last_events.append(line)
	while last_events.size() > 3:
		last_events.remove_at(0)

func copy_features_into(dst: PackedFloat32Array) -> void:
	for i in range(8):
		dst[i] = features[i]

class_name God
extends RefCounted
## Presence, the six acts and the pending omen.

var presence: float = 10.0
var regen: float = 0.0

var omen_active: bool = false
var omen_target: int = -1
var omen_phrase: int = 0
var omen_resolve_tick: int = 0
var omen_true: bool = false

var dream_target: int = -1
var last_act: int = 0
var last_target: int = -1

var promise_pending: bool = false
var promise_act: int = 0
var promise_deadline: int = 0
var promise_kept: bool = false


func setup(cfg: Config) -> void:
	presence = cfg.presence_start
	regen = 0.0
	omen_active = false
	omen_target = -1
	dream_target = -1
	promise_pending = false
	promise_act = 0
	promise_deadline = 0
	promise_kept = false


func cost_of(act: int, cfg: Config) -> float:
	match act:
		Defs.Act.OMEN: return cfg.omen_cost
		Defs.Act.DREAM: return cfg.dream_cost
		Defs.Act.SMALL: return cfg.small_cost
		Defs.Act.GREAT: return cfg.great_cost
		Defs.Act.PUNISH: return cfg.punish_cost
		Defs.Act.SILENCE: return cfg.silence_cost
	return 0.0


func can_afford(act: int, cfg: Config) -> bool:
	return presence >= cost_of(act, cfg)


func spend(act: int, cfg: Config) -> void:
	presence = maxf(0.0, presence - cost_of(act, cfg))

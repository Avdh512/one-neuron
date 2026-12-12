class_name GodState
extends RefCounted
## God-side state: Presence budget, pending dream, weather/fever/punish timers (ticks).

var presence: float = 10.0
var dream_villager: int = -1
var dream_resolve_tick: int = 0
var rain_until_tick: int = -1
var fever_villager: int = -1
var fever_until_tick: int = -1
var blight_until_tick: int = -1
var well_dry_until_tick: int = -1

func is_raining(tick: int) -> bool:
	return tick < rain_until_tick

func fever_active(tick: int) -> bool:
	return fever_villager >= 0 and tick < fever_until_tick

func blighted(tick: int) -> bool:
	return tick < blight_until_tick

func well_dry(tick: int) -> bool:
	return tick < well_dry_until_tick

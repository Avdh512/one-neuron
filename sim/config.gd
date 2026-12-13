class_name Config
extends Resource
## Every tunable number for One Neuron. Defaults are the shipped balance
## (tuned via the headless battery; see PERF.md / README difficulty values).

@export var day_seconds: float = 45.0
@export var total_days: int = 20
@export var night_start: float = 25.0  # seconds into a day; night runs to day end
@export var dusk_start: float = 20.0

@export var learning_rate: float = 0.06
@export var bias_offset: float = -0.8
@export var weight_init_min: float = -0.5
@export var weight_init_max: float = 0.5
@export var weight_clamp: float = 3.0
@export var learn_cooldown_seconds: float = 2.0

@export var presence_start: float = 10.0
@export var presence_max: float = 30.0
@export var presence_per_second: float = 0.25  # +1 per 4 s
@export var cost_omen: float = 2.0
@export var cost_dream: float = 3.0
@export var cost_small_miracle: float = 5.0
@export var cost_great_miracle: float = 12.0
@export var cost_punish: float = 8.0
@export var omen_seconds: float = 15.0
@export var omen_fail_chance: float = 0.2
@export var miracle_witness_seconds: float = 20.0
@export var witness_radius: float = 10.0

@export var satiety_decay: float = 0.48
@export var energy_decay_awake: float = 0.75
@export var warmth_decay_night: float = 0.9
@export var fear_decay_safe: float = 1.2
@export var starve_health_per_second: float = 2.0
@export var eat_satiety: float = 35.0
@export var drink_satiety: float = 8.0
@export var sleep_energy_per_second: float = 8.0
@export var warm_per_second: float = 10.0
@export var shelter_wood_per_stage: int = 2
@export var berry_regrow_seconds: float = 20.0
@export var rain_chance_per_day: float = 0.25
@export var rain_seconds: float = 15.0
@export var fever_chance_per_day: float = 0.15
@export var fever_seconds: float = 20.0
@export var punish_seconds: float = 30.0

@export var walk_speed: float = 2.4  # tiles / second
@export var flee_speed: float = 3.8
@export var wolf_speed: float = 1.8
@export var wolf_damage: float = 10.5
@export var wolf_bite_cooldown_seconds: float = 1.5
@export var pray_presence_seconds: float = 2.5  # praying believer (y>0.5) grants +1 Presence this often
@export var decision_seconds: float = 1.5
@export var path_cooldown_seconds: float = 0.5
@export var bfs_max_nodes: int = 400

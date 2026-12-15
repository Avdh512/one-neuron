class_name Config
extends Resource
## Every tunable number in One Neuron lives here. Gameplay code reads this
## resource and never hard-codes a balance value.

@export_group("Time")
@export var day_seconds: float = 45.0
@export var days_to_survive: int = 20
@export var dawn_end: float = 0.15
@export var dusk_start: float = 0.60
@export var night_start: float = 0.80

@export_group("Win and lose")
@export var win_faith: float = 0.5
@export var win_count: int = 4
@export var lose_alive: int = 2
@export var lose_mean_faith: float = 0.05

@export_group("Neuron")
@export var inputs: int = 8
@export var lr: float = 0.06
@export var weight_clamp: float = 3.0
@export var bias_offset: float = -1.0
@export var learn_cooldown: float = 2.0
@export var dream_lr_scale: float = 0.5
@export var great_lr_scale: float = 2.0
@export var omen_fail_chance: float = 0.2
@export var miracle_boost_seconds: float = 20.0

@export_group("Balance")
@export var birth_believer_only: bool = true
@export var doubt_enabled: bool = true
@export var doubt_days: int = 2
@export var doubt_rate: float = 0.15
@export var rain_wolf_extra: bool = true
@export var child_days: int = 2
@export var season_days: int = 5
@export var summer_hunger_scale: float = 1.25
@export var winter_cold_scale: float = 1.3
@export var spring_regrow_scale: float = 1.4
@export var winter_regrow_scale: float = 0.7
@export var autumn_harvest_extra: int = 1
@export var rumour_trust: float = 0.08
@export var doubter_day: int = 8
@export var doubter_charisma: float = 1.0
@export var promise_chance: float = 0.25
@export var promise_seconds: float = 20.0
@export var promise_lr_scale: float = 1.5
@export var obelisk_period: float = 45.0
@export var obelisk_radius: float = 6.0
@export var obelisk_growth: int = 2
@export var obelisk_berries: int = 0

@export_group("Villager needs")
@export var start_satiety: float = 70.0
@export var start_warmth: float = 70.0
@export var start_energy: float = 80.0
@export var start_fear: float = 10.0
@export var start_health: float = 100.0
@export var satiety_rate: float = 0.7
@export var energy_rate: float = 0.5
@export var warmth_rate: float = 1.2
@export var warmth_day_recover: float = 0.8
@export var health_regen: float = 0.6
@export var fear_recover: float = 0.8
@export var corpse_fear_rate: float = 1.5
@export var starve_damage: float = 2.0
@export var sick_damage: float = 1.5
@export var fear_death: float = 40.0
@export var fear_corpse: float = 18.0
@export var fear_wolf: float = 30.0

@export_group("Actions")
@export var action_interval: float = 1.5
@export var action_jitter: float = 0.05
@export var eat_amount: float = 45.0
@export var eat_urgency_below: float = 22.0
@export var eat_urgency_bonus: float = 1.4
@export var drink_amount: float = 8.0
@export var drink_cooldown: float = 4.0
@export var sleep_energy: float = 9.0
@export var warm_amount: float = 10.0
@export var gather_seconds: float = 1.2
@export var build_wood_cost: int = 3
@export var shelter_stages: int = 3
@export var home_stages: int = 3
@export var home_wood_cost: int = 2
@export var home_stone_cost: int = 0
@export var home_min_distance: float = 4.0
@export var home_protect_radius: float = 1.3
@export var shelter_stone_cost: int = 2
@export var comfort_fear_scale: float = 2.0
@export var follow_radius: float = 3.0
@export var mourn_radius: float = 8.0
@export var flee_wolf_radius: float = 6.0
@export var chat_interval: float = 6.0

@export_group("Movement")
@export var villager_speed: float = 2.4
@export var wolf_speed: float = 1.7
@export var reach_radius: float = 0.75
@export var path_interval: float = 0.5
@export var path_max_nodes: int = 400

@export_group("World")
@export var map_width: int = 60
@export var map_height: int = 40
@export var tile_px: int = 8
@export var shelter_protect_radius: float = 1.6
@export var corpse_radius: float = 6.0
@export var corpse_fade_days: int = 6
@export var bush_regrow: float = 55.0
@export var gather_min_berries: int = 10
@export var gather_min_wood: int = 9
@export var rain_warmth_extra: float = 0.5
@export var rain_chance: float = 0.22
@export var fever_chance: float = 0.18

@export_group("Wolves")
@export var wolves_base: int = 1
@export var wolves_extra: int = 2
@export var wolves_more_after_day: int = 10
@export var wolf_damage: float = 14.0
@export var wolf_bite_cooldown: float = 1.5

@export_group("God")
@export var presence_start: float = 10.0
@export var presence_max: float = 30.0
@export var presence_regen_period: float = 4.0
@export var omen_cost: float = 4.0
@export var dream_cost: float = 3.0
@export var small_cost: float = 5.0
@export var great_cost: float = 12.0
@export var punish_cost: float = 8.0
@export var silence_cost: float = 0.0
@export var omen_duration: float = 15.0
@export var witness_radius: float = 10.0
@export var offer_presence: float = 1.0
@export var pray_presence_rate: float = 0.03
@export var small_food: int = 5
@export var great_food: int = 6
@export var punish_food: int = 4
@export var wound_damage: float = 30.0
@export var dream_charisma: float = 1.0

@export_group("Store")
@export var start_berries: int = 10
@export var start_wood: int = 6
@export var start_stone: int = 0
@export var berry_cap: int = 20
@export var wood_cap: int = 20
@export var stone_cap: int = 20
@export var gather_min_stone: int = 2

@export_group("View")
@export var ui_hz: float = 10.0
@export var log_lines: int = 5
@export var log_lines_expanded: int = 8

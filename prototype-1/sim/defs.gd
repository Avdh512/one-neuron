class_name Defs
extends RefCounted
## Shared constants. No behaviour lives here.

enum Tile { GRASS, DIRT, WATER, ROCK, TREE, BUSH, FOG, WELL, ALTAR, FIRE, SHELTER, OBELISK }

enum Action {
	NONE, EAT, DRINK, SLEEP, WARM, GATHER, BUILD, PRAY, OFFER,
	FOLLOW, COMFORT, MOURN, FLEE, IDLE, HOME, MINE,
}

const ACTION_NAMES := [
	"", "eat", "drink", "sleep", "warm", "gather", "build", "pray",
	"offer", "follow", "comfort", "mourn", "flee", "idle", "home", "mine",
]

enum Act { NONE, OMEN, DREAM, SMALL, GREAT, PUNISH, SILENCE }

const ACT_NAMES := ["", "omen", "dream", "small miracle", "great miracle", "punish", "silence"]

enum Ev {
	NONE, DAY, NIGHT, DAWN, OMEN, OMEN_TRUE, OMEN_FALSE, DREAM,
	MIRACLE_SMALL, MIRACLE_GREAT, PUNISH, SILENCE, ACT_FAIL,
	DEATH, WOLF_BITE, WOLF_DIED, LEARN, GATHER, BUILD, OFFER,
	RAIN, FEVER, CURE, END, SLEEP, EAT, DRINK, HOME, BIRTH, DOUBT,
	RUMOUR, DOUBTER, PROMISE, PROMISE_KEPT, PROMISE_BROKEN, SEASON, OMEN_BUSY, OBELISK, MINE,
}

const PHRASES := [
	"the water remembers",
	"not yet",
	"one of you is lying",
	"feed it",
	"i am patient",
	"look north",
	"the fire is mine",
	"ask her",
	"you were warned",
	"it costs",
	"two will go",
	"good",
]

enum SmallKind { RELIGHT, STOP_RAIN, FOOD }
const SMALL_TEXT := ["the fire takes", "the rain stops", "the nets are full"]
enum GreatKind { WOLF, FEVER, FOOD }
const GREAT_TEXT := ["the wolf dies", "the fever breaks", "the altar is full"]
enum PunishKind { BLIGHT, WOUND, DRY_WELL }
const PUNISH_TEXT := ["the stores rot", "a wound opens", "the well runs dry"]

enum LearnSource { OMEN_TRUE, OMEN_FALSE, DREAM, SMALL, GREAT, PUNISH, DEATH, WOLF, MOURN, RUMOUR, PROMISE }

const FEATURES := ["fear", "hunger", "miracle", "omen", "peers", "trust", "lonely", "charisma"]

const SEASON_NAMES := ["SPRING", "SUMMER", "AUTUMN", "WINTER"]
enum Season { SPRING, SUMMER, AUTUMN, WINTER }


static func action_name(a: int) -> String:
	if a >= 0 and a < ACTION_NAMES.size():
		return ACTION_NAMES[a]
	return ""


static func phrase(i: int) -> String:
	if i >= 0 and i < PHRASES.size():
		return PHRASES[i]
	return ""

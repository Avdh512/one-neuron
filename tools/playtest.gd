extends SceneTree
## A 15 minute play session with telemetry. Opens the real game window, plays
## with a simple mixed policy, records the run and writes JSON + screenshots.
##
##   SHOT_OUT=build/play godot --path . -s tools/playtest.gd

const SESSION_SECONDS := 900.0

var game: Node
var hud: Node
var sim: Sim
var elapsed := 0.0
var last_act := 0.0
var last_day := 0
var frames := 0
var fps_sum := 0.0
var frame_p95: Array[float] = []
var timeline: Array[Dictionary] = []
var casts := {"omen": 0, "dream": 0, "small": 0, "great": 0, "punish": 0, "silence": 0}
var deaths_by_cause := {"wolf": 0, "needs": 0, "other": 0}
var deaths_total := 0
var births_total := 0
var out_dir := "res://build/play"
var finished := false


func _initialize() -> void:
	var env := OS.get_environment("SHOT_OUT")
	if not env.is_empty():
		out_dir = env
	DirAccess.make_dir_recursive_absolute(out_dir)
	var ps: PackedScene = load("res://ui/game.tscn")
	game = ps.instantiate()
	root.add_child(game)
	root.size = Vector2i(960, 540)
	print("playtest: started")


func _process(delta: float) -> bool:
	if game == null:
		quit(1)
		return true
	if hud == null:
		hud = game.get("hud")
		if hud == null:
			return false
		sim = game.get("sim")
		if sim == null:
			return false
		last_day = sim.day
		print("playtest: seed ", hud.seed_text)
	frames += 1
	fps_sum += Engine.get_frames_per_second()
	if delta > 0.0:
		frame_p95.append(delta * 1000.0)
		if frame_p95.size() > 3600:
			frame_p95.pop_front()
	elapsed += delta
	if elapsed - last_act >= 3.0:
		last_act = elapsed
		_play()
	if sim.day != last_day:
		last_day = sim.day
		_record_day()
	if not finished and (sim.over or elapsed >= SESSION_SECONDS):
		finished = true
		_finish()
	if finished:
		return true
	return false


func _play() -> void:
	if sim.over:
		return
	var lowest := -1
	var lowest_faith := 2.0
	var wolves := 0
	for w in sim.wolves:
		if w.alive:
			wolves += 1
	for v in sim.villagers:
		if v.alive and v.faith < lowest_faith:
			lowest_faith = v.faith
			lowest = v.id
	var presence := sim.god.presence
	if sim.god.promise_pending and presence >= sim.god.cost_of(sim.god.promise_act, sim.cfg):
		sim.enqueue(sim.god.promise_act, -1)
		casts["small" if sim.god.promise_act == Defs.Act.SMALL else "great"] += 1
	elif wolves >= 1 and presence >= sim.cfg.great_cost and sim.alive_count <= 6:
		sim.enqueue(Defs.Act.GREAT, -1)
		casts["great"] += 1
	elif sim.world.store_berries < 6 and presence >= sim.cfg.small_cost:
		sim.enqueue(Defs.Act.SMALL, -1)
		casts["small"] += 1
	elif not sim.god.omen_active and lowest >= 0 and lowest_faith < 0.6 and presence >= sim.cfg.omen_cost:
		sim.enqueue(Defs.Act.OMEN, lowest)
		casts["omen"] += 1
	elif lowest >= 0 and lowest_faith < 0.3 and presence >= sim.cfg.dream_cost:
		sim.enqueue(Defs.Act.DREAM, lowest)
		casts["dream"] += 1
	elif sim.world.store_berries < 10 and presence >= sim.cfg.small_cost:
		sim.enqueue(Defs.Act.SMALL, -1)
		casts["small"] += 1
	else:
		casts["silence"] += 1


func _record_day() -> void:
	var row := {
		"day": sim.day,
		"alive": sim.alive_count,
		"mean_faith": snappedf(sim.mean_faith, 0.001),
		"presence": snappedf(sim.god.presence, 0.1),
		"berries": sim.world.store_berries,
		"wood": sim.world.store_wood,
		"homes": sim.world.home_cells.size(),
		"homes_done": _homes_done(),
		"shelter": sim.world.shelter_stage,
		"rain": sim.world.rain,
		"deaths": _dead_now(),
		"births": _births_now(),
		"progress": snappedf(sim.day_progress(), 0.001),
	}
	timeline.append(row)
	print("day %d alive %d faith %.2f presence %.1f berries %d homes %d" % [
		row.day, row.alive, row.mean_faith, row.presence, row.berries, row.homes])
	var img := root.get_texture().get_image()
	img.save_png("%s/day_%02d.png" % [out_dir, mini(sim.day, 20)])


func _homes_done() -> int:
	var n := 0
	for s in sim.world.home_stages:
		if s >= 3:
			n += 1
	return n


func _dead_now() -> int:
	var n := 0
	for v in sim.villagers:
		if not v.alive and not v.unborn:
			n += 1
	return n


func _births_now() -> int:
	var n := 0
	for v in sim.villagers:
		if not v.unborn and v.gen > 1:
			n += 1
	return n


func _finish() -> void:
	frame_p95.sort()
	var p95 := frame_p95[int(frame_p95.size() * 0.95)] if frame_p95.size() > 0 else 0.0
	var log_lines: Array = hud.log_lines
	var data := {
		"seed": hud.seed_text,
		"won": sim.won,
		"over": sim.over,
		"seconds": snappedf(elapsed, 0.1),
		"days": sim.day,
		"alive": sim.alive_count,
		"mean_faith": snappedf(sim.mean_faith, 0.001),
		"faithful": sim.faithful_count(),
		"deaths": _dead_now(),
		"births": _births_now(),
		"homes": sim.world.home_cells.size(),
		"homes_done": _homes_done(),
		"casts": casts,
		"fps_avg": snappedf(fps_sum / maxf(1.0, float(frames)), 0.1),
		"frame_p95_ms": snappedf(p95, 0.01),
		"sim_ms": snappedf(hud.sim_ms, 0.01),
		"timeline": timeline,
		"log": log_lines.slice(maxi(0, log_lines.size() - 40), log_lines.size()),
	}
	var f := FileAccess.open("%s/run.json" % out_dir, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(data, "  "))
		f.close()
	print("playtest: saved %s/run.json (won=%s days=%d alive=%d)" % [out_dir, str(sim.won), sim.day, sim.alive_count])
	quit(0)

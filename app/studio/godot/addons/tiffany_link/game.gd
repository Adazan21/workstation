extends Node
## Runs inside the game while it plays from the editor, so Tiffany can follow it as text instead of guessing from pictures:
## the live node tree and variables (state), what is on screen (look), values recorded over time while inputs play (watch),
## pause / single-step / slow motion (time), a picture (shot), holding an input (press), and the game's errors and prints.
## Does nothing in an exported game or without the editor's debugger.

const AIView = preload("res://addons/tiffany_link/ai_view.gd")

var _log = null
var _flush := 0.0
var _frames := 0
var _started := 0

func _ready() -> void:
	## Workstation Engine follows the game itself (built in): then this autoload stays out of the way.
	if Engine.has_singleton("WorkstationGame"):
		set_process(false)
		return
	if Engine.is_editor_hint() or not EngineDebugger.is_active():
		set_process(false)
		return
	process_mode = Node.PROCESS_MODE_ALWAYS
	_started = Time.get_ticks_msec()
	EngineDebugger.register_message_capture("tiffany", _on_message)
	var win = Engine.get_singleton("WorkstationWindow") if Engine.has_singleton("WorkstationWindow") else null
	if win != null and win.is_invisible():
		AudioServer.set_bus_mute(0, true) # a game nobody can see makes no sound
	if ClassDB.class_exists("Logger"):
		var L = load("res://addons/tiffany_link/game_logger.gd")
		if L != null and L.can_instantiate():
			_log = L.new()
			OS.add_logger(_log)

func _exit_tree() -> void:
	if _log != null:
		_log.send() # the last errors before the game closes
		OS.remove_logger(_log)
		_log = null

func _process(delta: float) -> void:
	_frames += 1
	_flush += delta / Engine.time_scale if Engine.time_scale > 0.0 else 1.0 / maxf(Engine.get_frames_per_second(), 1.0)
	# four sends a second, however much the game prints (game_logger.gd caps and counts the rest)
	if _log != null and _flush >= 0.25:
		_flush = 0.0
		_log.send()

func _done(id: String, err: int, payload = null) -> void:
	EngineDebugger.send_message("tiffany:done", [id, err] if payload == null else [id, err, JSON.stringify(payload)])

func _on_message(message: String, data: Array) -> bool:
	var m := message.trim_prefix("tiffany:")
	var id := str(data[0]) if data.size() > 0 else ""
	match m:
		"shot":
			_shot(data)
		"press":
			_press(data)
		"state":
			_done(id, OK, _state(_args(data)))
		"look":
			_done(id, OK, AIView.look(_root(), AIView.make_view(_root(), true, get_viewport())))
		"watch":
			_watch(id, _args(data))
		"time":
			_time(id, _args(data))
		"window":
			_window(id, _args(data))
		_:
			return false
	return true

func _args(data: Array) -> Dictionary:
	if data.size() > 1 and typeof(data[1]) == TYPE_STRING:
		var d = JSON.parse_string(data[1])
		if typeof(d) == TYPE_DICTIONARY:
			return d
	return {}

func _root() -> Node:
	var s := get_tree().current_scene
	return s if s != null else get_tree().root

func _clock() -> Dictionary:
	return {"fps": Engine.get_frames_per_second(), "seconds": AIView.r3((Time.get_ticks_msec() - _started) / 1000.0), "frame": Engine.get_process_frames(), "physics_frame": Engine.get_physics_frames(), "paused": get_tree().paused, "time_scale": Engine.time_scale}

# ---- the live tree

## get: only those values (AIView.read says how paths work), unless node or tree:true asks for the tree too. The tree starts at node
## (default the scene root): depth levels down, at most max nodes, and at most children per node; the rest of a big family is one line
## counting it by type, so 300 bullets cost one line, not 300. brief: no properties, only live facts. Paths are from the scene root.
func _state(q: Dictionary) -> Dictionary:
	var root := _root()
	var out := {"scene": root.scene_file_path, "clock": _clock()}
	var paths = q.get("get", [])
	if typeof(paths) != TYPE_ARRAY:
		paths = [paths]
	if paths.size() > 0:
		var got := {}
		for p in paths:
			got[str(p)] = AIView.read(root, str(p))
		out["values"] = got
	if not bool(q.get("tree", paths.is_empty() or str(q.get("node", "")) != "")):
		return out
	var at := str(q.get("node", ""))
	var from := AIView.node_at(root, at)
	if from == null:
		out["error"] = AIView.no_node(root, at)
		return out
	var opt := {"live": true, "view": AIView.make_view(root, true, get_viewport()), "props": not bool(q.get("brief", false)), "shown": 0,
		"depth": clampi(int(q.get("depth", 64)), 0, 64), "max": clampi(int(q.get("max", 200)), 1, 1000), "children": clampi(int(q.get("children", 20)), 1, 1000)}
	var nodes := []
	_tree(from, root, 0, opt, nodes)
	out["nodes"] = nodes
	var total := _count(from)
	if total > int(opt.shown):
		out["not_shown"] = total - int(opt.shown)
	if from == root:
		var auto := {}
		for c in get_tree().root.get_children():
			if c != root and c != self and ProjectSettings.has_setting("autoload/" + str(c.name)):
				auto[str(c.name)] = AIView.changed(c)
		if auto.size() > 0:
			out["autoloads"] = auto
	return out

func _tree(n: Node, root: Node, depth: int, opt: Dictionary, out: Array) -> void:
	if int(opt["shown"]) >= int(opt["max"]):
		return
	opt["shown"] = int(opt["shown"]) + 1
	var e := _slim(AIView.node_info(n, root, opt), n)
	out.append(e)
	var kids := n.get_children()
	if kids.is_empty():
		return
	if depth >= int(opt["depth"]):
		e["children"] = kids.size()
		return
	var cap: int = opt["children"]
	for i in mini(kids.size(), cap):
		_tree(kids[i], root, depth + 1, opt, out)
	if kids.size() > cap:
		var types := {}
		for k in kids.slice(cap):
			types[k.get_class()] = int(types.get(k.get_class(), 0)) + 1
		out.append({"path": ("" if e.path == "." else e.path + "/") + "…", "more": kids.size() - cap, "types": types})

## One node's entry with nothing said twice: global_position goes where world / world_at already place the node, position where it
## equals world_at, a property a live fact repeats (velocity, sleeping), screen where it equals world (no camera moves the view),
## the engine's own signal connections (Area2D::_body_enter_tree and the like), an empty list or dictionary that is not a script
## variable (blend_times: []), and anything left empty.
func _slim(e: Dictionary, n: Node) -> Dictionary:
	var props: Dictionary = e.get("props", {})
	var live: Dictionary = e.get("live", {})
	for k in live:
		if props.has(k) and props[k] == live[k]:
			props.erase(k)
	if e.has("world") or e.has("world_at") or e.has("world_box"):
		live.erase("global_position")
	if e.has("world_at") and props.get("position") == e["world_at"]:
		props.erase("position")
	if e.has("screen") and e.get("world") == e["screen"]:
		e.erase("screen")
	if e.has("screen_at") and e.get("world_at") == e["screen_at"]:
		e.erase("screen_at")
	var svars := {}
	if n.get_script() is Script:
		for p in n.get_script().get_script_property_list():
			svars[p.name] = true
	for k in props.keys():
		var v = props[k]
		if str(k).ends_with("/") or ((typeof(v) == TYPE_ARRAY or typeof(v) == TYPE_DICTIONARY) and v.is_empty() and not svars.has(k)):
			props.erase(k)
	if e.has("signals"):
		var sig: Array = e["signals"].filter(func(s): return not str(s).contains("::"))
		if sig.is_empty():
			e.erase("signals")
		else:
			e["signals"] = sig
	if props.is_empty():
		e.erase("props")
	if live.is_empty():
		e.erase("live")
	return e

func _count(n: Node) -> int:
	var c := 1
	for k in n.get_children():
		c += _count(k)
	return c

# ---- values over time, while inputs play

# It runs in step with physics, in game time. Each turn of the loop is the start of a physics step: a row at t is the game after
# exactly t seconds of steps. An input due at t is pressed between steps, so the step starting at t is the first to see it, through
# both is_action_pressed and is_action_just_pressed, the way a real key works. Slow motion just takes longer in real time, up to a limit.
func _watch(id: String, q: Dictionary) -> void:
	const ROWS := 400
	if has_meta("tiffany_watch"):
		_done(id, ERR_BUSY, {"error": "Another watch is still running; wait for it to finish."})
		return
	var tree := get_tree()
	var notes := []
	var paths := []
	for p in (q.get("get") if typeof(q.get("get")) == TYPE_ARRAY else []):
		paths.append(str(p))
	var asked := float(q.get("seconds", 2.0))
	var secs := clampf(asked, 0.05, 30.0)
	if asked > 30.0:
		notes.append("seconds capped at 30")
	var every := clampf(float(q.get("every", 0.1)), 1.0 / 240.0, 5.0)
	if secs / every > ROWS:
		every = secs / ROWS
		notes.append("every raised to %s s to stay within %d rows" % [AIView.r3(every), ROWS])
	# check every input before anything runs, so a typo costs no time
	var plays := []
	var last_at := -1.0
	for inp in (q.get("inputs") if typeof(q.get("inputs")) == TYPE_ARRAY else []):
		var d: Dictionary = inp if typeof(inp) == TYPE_DICTIONARY else {"action": str(inp)}
		var act := str(d.get("action", ""))
		if not InputMap.has_action(act):
			var acts := []
			for a in InputMap.get_actions():
				if not str(a).begins_with("ui_"):
					acts.append(str(a))
			_done(id, ERR_DOES_NOT_EXIST, {"error": "No input action \"%s\". The project's actions: %s (plus the built-in ui_* ones)." % [act, ", ".join(acts.slice(0, 40)) if acts.size() > 0 else "none"]})
			return
		var at := maxf(0.0, float(d.get("at", 0.0)))
		plays.append({"act": act, "at": at, "off": at + maxf(0.0, float(d.get("hold", 0.1))), "state": 0, "t": 0.0})
		last_at = maxf(last_at, at)
	# until "Player:position:y >= 300": a path, an op and a JSON value (or a bare word, taken as text)
	var until := {}
	var until_text := str(q.get("until", "")).strip_edges()
	if until_text != "":
		var m := RegEx.create_from_string("^(\\S+?)\\s*(==|!=|>=|<=|>|<)\\s*(.+)$").search(until_text)
		if m == null:
			_done(id, ERR_INVALID_PARAMETER, {"error": "until must look like \"Player:position:y >= 300\" (ops == != < <= > >=)."})
			return
		var raw := m.get_string(3).strip_edges()
		var j := JSON.new()
		var want = raw.trim_prefix("\"").trim_suffix("\"")
		if j.parse(raw) == OK:
			want = j.data
		until = {"path": m.get_string(1), "op": m.get_string(2), "value": want}
	set_meta("tiffany_watch", true)
	# a frozen game (paused, or time_scale 0) runs for the watch and is frozen again after
	var unpause := bool(q.get("unpause", true))
	var was_paused := tree.paused
	var was_scale := Engine.time_scale
	if unpause and was_paused:
		tree.paused = false
		notes.append("the game was paused: it ran for the watch and is paused again")
	if unpause and was_scale < 0.001:
		Engine.time_scale = 1.0
		notes.append("time_scale was 0: it ran at 1 for the watch and is 0 again")
	var scale := Engine.time_scale
	# real seconds; plugin.gd waits a little longer than this, so slow motion never leaves the editor hanging
	var limit := minf(secs * 20.0 + 5.0, 120.0)
	var began := Time.get_ticks_msec()
	var events := []
	var rows := []
	var last = null
	var errors := {}
	var unchanged := 0
	var stopped := ""
	var root := _root()
	var t := 0.0
	var next := 0.0
	var steps := 0
	# messages arrive between steps, so what is due at the start is pressed straight away
	_watch_inputs(plays, 0.0, events, false)
	await tree.physics_frame
	while true:
		if not is_instance_valid(root):
			root = _root()
		var end := t >= secs - 0.0001
		if not end and until.size() > 0 and t > last_at + 0.0001 and _watch_met(AIView.read(root, until.path), until.op, until.value):
			stopped = "until %s: met at t=%s" % [until_text, AIView.r3(t)]
			end = true
		if not end and (Time.get_ticks_msec() - began) / 1000.0 > limit:
			stopped = "real-time limit of %d s reached at t=%s (time_scale %s); watch fewer seconds or speed the game up" % [int(limit), AIView.r3(t), Engine.time_scale]
			end = true
		if end or t >= next - 0.0001:
			while next <= t + 0.0001:
				next += every
			var vals := []
			for p in paths:
				var v = AIView.read(root, p)
				if typeof(v) == TYPE_DICTIONARY and v.size() == 1 and v.has("error"):
					if not errors.has(p):
						errors[p] = str(v.error) + ("" if steps == 0 else " (from t=%s)" % AIView.r3(t))
					v = null
				vals.append(v)
			# a row the same as the one before says nothing new; the last row is always kept, to show the end
			if not end and last != null and vals == last:
				unchanged += 1
			elif end or rows.size() < ROWS:
				rows.append([AIView.r3(t)] + vals)
				last = vals
		if end:
			break
		var dt := get_physics_process_delta_time()
		_watch_inputs(plays, t + dt, events, true)
		await tree.physics_frame
		t += dt
		steps += 1
	for pl in plays:
		if pl.state == 1:
			Input.action_release(pl.act)
			events.append({"t": AIView.r3(t), "release": pl.act, "at_end": true})
		elif pl.state == 0:
			events.append({"t": AIView.r3(t), "not_pressed": pl.act})
	if unpause and was_paused:
		tree.paused = true
	if unpause and was_scale < 0.001:
		Engine.time_scale = was_scale
	remove_meta("tiffany_watch")
	var out := {"cols": ["t"] + paths, "rows": rows, "events": events, "ran": AIView.r3(t), "steps": steps, "real": AIView.r3((Time.get_ticks_msec() - began) / 1000.0)}
	if absf(scale - 1.0) > 0.0001:
		out["time_scale"] = scale
	if unchanged > 0:
		out["unchanged"] = unchanged
	if errors.size() > 0:
		out["errors"] = errors
	if stopped != "":
		out["stopped"] = stopped
	if notes.size() > 0:
		out["notes"] = notes
	_done(id, OK, out)

## Presses and releases what is due by time `at`. Deferred calls run after every node's _physics_process in this step,
## so the step that starts at `at` is the first to see them.
func _watch_inputs(plays: Array, at: float, events: Array, deferred: bool) -> void:
	for pl in plays:
		if pl.state == 0 and pl.at <= at + 0.0001:
			pl.state = 1
			pl.t = at
			if deferred:
				Input.call_deferred("action_press", pl.act)
			else:
				Input.action_press(pl.act)
			events.append({"t": AIView.r3(at), "press": pl.act})
		elif pl.state == 1 and pl.off <= at + 0.0001 and at > pl.t + 0.0001:
			pl.state = 2
			if deferred:
				Input.call_deferred("action_release", pl.act)
			else:
				Input.action_release(pl.act)
			events.append({"t": AIView.r3(at), "release": pl.act})

## Whether an until condition holds. A value that cannot be read, or that does not fit the op, never does.
func _watch_met(a, op: String, b) -> bool:
	if typeof(a) == TYPE_DICTIONARY and a.has("error"):
		return false
	var num: bool = typeof(a) in [TYPE_INT, TYPE_FLOAT] and typeof(b) in [TYPE_INT, TYPE_FLOAT]
	if op == "==" or op == "!=":
		var eq := false
		if num:
			eq = absf(float(a) - float(b)) < 0.001
		elif typeof(a) == typeof(b):
			eq = a == b
		return eq if op == "==" else not eq
	if not num:
		return false
	match op:
		"<":
			return float(a) < float(b)
		"<=":
			return float(a) <= float(b)
		">":
			return float(a) > float(b)
	return float(a) >= float(b)

# ---- pause, single-step, slow motion
# Physics ticks keep coming while the tree is paused (Engine's physics frame count goes on rising), so a step counts the ticks it lets through.
# physics_frame fires at the start of a tick, before any node's _physics_process, and process_frame before any _process: a step unpauses at
# the start of each of its ticks and pauses again at whichever comes first after the last one, so exactly N ticks of the paused nodes run.

const STEP_MAX := 600
signal _stepped
var _step_on := false
var _step_left := 0
var _step_ran := 0
var _step_frames := 0
var _step_game := 0.0
var _step_until := 0

func _time(id: String, q: Dictionary) -> void:
	var tree := get_tree()
	if _step_on:
		_done(id, ERR_BUSY, {"error": "Still stepping from the last godot_time call; wait for its answer."})
		return
	var notes := []
	if q.has("scale"):
		var s := float(q["scale"])
		Engine.time_scale = clampf(s, 0.0, 10.0)
		if s > 10.0:
			notes.append("scale is at most 10")
	if q.has("pause"):
		tree.paused = bool(q["pause"])
	var out := {}
	var want := int(q.get("step", 0))
	if want > 0:
		var n := mini(want, STEP_MAX)
		if want > n:
			notes.append("step is at most %d at a time" % STEP_MAX)
		tree.paused = true
		_step_left = n
		_step_ran = 0
		_step_frames = 0
		_step_game = 0.0
		# A real-time budget, so a slow game answers with what it managed instead of keeping the editor waiting.
		_step_until = Time.get_ticks_msec() + int(clampf(n * 3000.0 / Engine.physics_ticks_per_second + 2000.0, 2000.0, 25000.0))
		_step_on = true
		tree.physics_frame.connect(_step_tick)
		tree.process_frame.connect(_step_frame)
		await _stepped
		out["stepped"] = _step_ran
		out["process_frames"] = _step_frames
		out["game_seconds"] = AIView.r3(_step_game)
		if _step_ran < n:
			notes.append("stopped after %d of %d steps: the game is running too slowly" % [_step_ran, n])
	out["paused"] = tree.paused
	out["time_scale"] = Engine.time_scale
	out["seconds"] = AIView.r3((Time.get_ticks_msec() - _started) / 1000.0)
	out["fps"] = Engine.get_frames_per_second()
	if Engine.time_scale == 0.0:
		notes.append("time scale 0: frames still run but delta is 0, so movement, timers and tweens stand still; pause is the usual way to stop")
	if tree.paused:
		var live := _runs_while_paused()
		if live.size() > 0:
			out["runs_while_paused"] = live
	if q.has("get"):
		var got := {}
		var want_get = q["get"]
		for p in (want_get if typeof(want_get) == TYPE_ARRAY else [want_get]):
			got[str(p)] = AIView.read(_root(), str(p))
		out["values"] = got
	if notes.size() > 0:
		out["note"] = "; ".join(notes)
	_done(id, OK, out)

func _step_tick() -> void:
	if _step_left > 0 and Time.get_ticks_msec() < _step_until:
		get_tree().paused = false
		_step_left -= 1
		_step_ran += 1
		_step_game += get_physics_process_delta_time()
	else:
		_step_end()

func _step_frame() -> void:
	if _step_left > 0 and Time.get_ticks_msec() < _step_until:
		if _step_ran > 0:
			_step_frames += 1
	else:
		_step_end()

func _step_end() -> void:
	var tree := get_tree()
	tree.physics_frame.disconnect(_step_tick)
	tree.process_frame.disconnect(_step_frame)
	tree.paused = true
	_step_on = false
	_stepped.emit()

## Nodes that keep running while the tree is paused (process mode Always, or When Paused); their children inherit it, so only the top one is named.
func _runs_while_paused() -> Array:
	var out := []
	var scene := _root()
	var todo: Array = [get_tree().root]
	while todo.size() > 0 and out.size() < 10:
		var n: Node = todo.pop_front()
		if n == self:
			continue
		if n.process_mode == PROCESS_MODE_ALWAYS or n.process_mode == PROCESS_MODE_WHEN_PAUSED:
			var p := str(scene.get_path_to(n)) if n == scene or scene.is_ancestor_of(n) else str(n.get_path())
			out.append(p + (" (only while paused)" if n.process_mode == PROCESS_MODE_WHEN_PAUSED else ""))
			continue
		todo.append_array(n.get_children())
	return out

# ---- invisible mode: shown or hidden along with the editor

func _window(id: String, q: Dictionary) -> void:
	var hide := bool(q.get("invisible", false))
	if Engine.has_singleton("WorkstationWindow"):
		Engine.get_singleton("WorkstationWindow").set_invisible(hide)
	AudioServer.set_bus_mute(0, hide)
	_done(id, OK)

# ---- picture and input (as before)

func _shot(data: Array) -> void:
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	var err := img.save_png(str(data[1]))
	EngineDebugger.send_message("tiffany:done", [str(data[0]), err])

func _press(data: Array) -> void:
	var action := str(data[1])
	if not InputMap.has_action(action):
		EngineDebugger.send_message("tiffany:done", [str(data[0]), ERR_DOES_NOT_EXIST])
		return
	Input.action_press(action)
	await get_tree().create_timer(clampf(float(data[2]), 0.05, 10.0)).timeout
	Input.action_release(action)
	EngineDebugger.send_message("tiffany:done", [str(data[0]), OK])

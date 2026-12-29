@tool
extends EditorDebuggerPlugin
## The editor's half of talking to the running game: messages go out through the debugger session, replies come back here,
## and so do the game's own errors and printed lines (game_logger.gd), kept for godot_errors.

const Shape = preload("res://addons/tiffany_link/logger.gd")

var replies := {}
var game_log: Array = [] # this run's errors and prints, each with a seq number so godot_errors can show only newer ones
var game_seq := 0
var game_mark := 0 # the last seq godot_errors showed
var dropped := {"prints": 0, "errors": 0} # this run's totals
var dropped_mark := {"prints": 0, "errors": 0} # the totals when godot_errors last showed them

func _has_capture(prefix: String) -> bool:
	return prefix == "tiffany"

func _setup_session(session_id: int) -> void:
	var s := get_session(session_id)
	if s != null and not s.started.is_connected(_new_run):
		s.started.connect(_new_run)

## A new run starts with an empty log, so errors from an earlier run (perhaps already fixed) do not show as current.
func _new_run() -> void:
	game_log.clear()
	game_seq = 0
	game_mark = 0
	dropped = {"prints": 0, "errors": 0}
	dropped_mark = dropped.duplicate()

func _capture(message: String, data: Array, session_id: int) -> bool:
	if message.ends_with("done") and data.size() > 0:
		replies[str(data[0])] = data
		return true
	if message.ends_with(":log") and data.size() > 0:
		var got = JSON.parse_string(str(data[0]))
		if typeof(got) == TYPE_DICTIONARY:
			for e in got.get("items", []):
				if typeof(e) == TYPE_DICTIONARY:
					_keep(e)
			dropped.prints += int(got.get("dropped_prints", 0))
			dropped.errors += int(got.get("dropped_errors", 0))
			if game_log.size() > 300:
				game_log = game_log.slice(game_log.size() - 300)
		return true
	return false

## Keeps one entry from the game. JSON made its whole numbers floats, so they are put back; an error the game already
## reported recently is counted (n) and moved to the end instead of listed twice.
func _keep(e: Dictionary) -> void:
	for f in ["line", "n"]:
		if e.has(f):
			e[f] = int(e[f])
	if e.has("type"):
		var k := Shape.key_of(e)
		for i in range(game_log.size() - 1, maxi(-1, game_log.size() - 30), -1):
			if game_log[i].has("type") and Shape.key_of(game_log[i]) == k:
				e["n"] = int(game_log[i].get("n", 1)) + int(e.get("n", 1))
				game_log.remove_at(i)
				break
	game_seq += 1
	e["seq"] = game_seq
	game_log.append(e)

## The game's entries newer than mark (0: all of this run), without the bookkeeping field.
func log_after(mark: int, prints: bool) -> Array:
	var out := []
	for e in game_log:
		if int(e.seq) > mark and (prints or e.has("type")):
			var c: Dictionary = e.duplicate()
			c.erase("seq")
			out.append(c)
	return out

## True while the debugger holds the game stopped (a script error, or a breakpoint).
func paused() -> bool:
	for s in get_sessions():
		if s != null and s.is_active() and s.is_breaked():
			return true
	return false

## Lets a game stopped by the debugger go on, as the editor's Continue button does.
func resume() -> bool:
	for s in get_sessions():
		if s != null and s.is_active() and s.is_breaked():
			s.send_message("continue", [])
			return true
	return false

func send(message: String, data: Array) -> bool:
	for s in get_sessions():
		if s != null and s.is_active():
			s.send_message(message, data)
			return true
	return false

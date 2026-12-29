extends Logger
## Inside the running game: keeps its errors (with file, line and the script stack) and its printed lines until game.gd sends
## them to the editor, so Tiffany can read what went wrong as text (Godot 4.5 and later). Called from any thread.
## A flood of prints or of one repeated error must not slow the game, so each send carries at most MAX_PRINTS prints (the
## rest are only counted), and an error repeated before the next send is counted (n) instead of listed again.

const Shape = preload("res://addons/tiffany_link/logger.gd")
const MAX_ITEMS := 100
const MAX_PRINTS := 50

var queue: Array = []
var index := {} # error key -> its place in queue, to merge repeats without searching
var prints := 0
var dropped_prints := 0
var dropped_errors := 0
var started := Time.get_ticks_msec()
var mutex := Mutex.new()

func _t() -> float:
	return snappedf((Time.get_ticks_msec() - started) / 1000.0, 0.01)

## What has piled up since the last call, ready to send; empty when there is nothing.
func take() -> Dictionary:
	mutex.lock()
	var out := {}
	if queue.size() > 0:
		out["items"] = queue
	if dropped_prints > 0:
		out["dropped_prints"] = dropped_prints
	if dropped_errors > 0:
		out["dropped_errors"] = dropped_errors
	queue = []
	index = {}
	prints = 0
	dropped_prints = 0
	dropped_errors = 0
	mutex.unlock()
	return out

## Sends what piled up to the editor (debugger.gd keeps it for godot_errors).
func send() -> void:
	var got := take()
	if not got.is_empty() and EngineDebugger.is_active():
		EngineDebugger.send_message("tiffany:log", [JSON.stringify(got)])

func _log_message(message: String, error: bool) -> void:
	mutex.lock()
	if prints >= MAX_PRINTS or queue.size() >= MAX_ITEMS:
		dropped_prints += 1
		mutex.unlock()
		return
	prints += 1
	mutex.unlock()
	var m := message.strip_edges()
	if m == "":
		mutex.lock()
		prints -= 1
		mutex.unlock()
		return
	var e := {("printerr" if error else "print"): m.left(300), "t": _t()}
	mutex.lock()
	queue.append(e)
	mutex.unlock()

func _log_error(function: String, file: String, line: int, code: String, rationale: String, editor_notify: bool, error_type: int, script_backtraces: Array[ScriptBacktrace]) -> void:
	var e := Shape.shape(function, file, line, code, rationale, error_type, script_backtraces)
	if e.is_empty():
		return
	e["t"] = _t()
	var k := Shape.key_of(e)
	mutex.lock()
	if index.has(k):
		var old: Dictionary = queue[index[k]]
		old["n"] = int(old.get("n", 1)) + 1
	elif queue.size() < MAX_ITEMS:
		index[k] = queue.size()
		queue.append(e)
	else:
		dropped_errors += 1
	mutex.unlock()
	# A script error makes the debugger stop the game right after this, before game.gd's next send, so send it now.
	if error_type == 2 and OS.get_thread_caller_id() == OS.get_main_thread_id():
		send()

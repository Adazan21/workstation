@tool
extends Logger
## Keeps the editor's last messages and errors, so Tiffany can read what a script change or snippet caused (Godot 4.5 and later).
## It must be a tool script: the editor only runs tool scripts, and without @tool Godot never calls this logger at all.
## Called from any thread, so everything goes through the mutex.

const MAX_KEPT := 200

var lines: Array = []
var total := 0 # lines ever added, so since() stays right after old lines are dropped
var errors: Array = []
var seq := 0
var catching = null # an Array while godot_check test-compiles: its errors land here, not in the real list
var mutex := Mutex.new()

## One error as Tiffany reads it, with no empty fields. Where: a script's own file and line (a parse error names the
## broken file itself; a runtime error, the top script frame) rather than the engine's C++ file, then the calling frames
## (stack). Frames inside Tiffany's link are left out: they are how she asked, not where the mistake is. A godot_eval
## snippet has no file, so it shows as "snippet". Empty when it says nothing new. Shared with game_logger.gd.
static func shape(function: String, file: String, line: int, code: String, rationale: String, error_type: int, backtraces: Array) -> Dictionary:
	var msg := (rationale if rationale != "" else code).strip_edges()
	var kind: String = ["error", "warning", "script error", "shader error"][clampi(error_type, 0, 3)]
	for p in ["Parse Error: ", "Compile Error: "]:
		if msg.begins_with(p):
			kind = p.trim_suffix(": ").to_lower()
			msg = msg.substr(p.length())
	# the parse error itself, logged just before, already names the file and line
	if msg.begins_with("Failed to load script \"") and msg.ends_with("with error \"Parse error\"."):
		return {}
	var e := {"type": kind, "message": msg.left(400)}
	var frames := []
	for bt in backtraces:
		if bt == null:
			continue
		for i in bt.get_frame_count():
			var f: String = bt.get_frame_file(i)
			if not f.begins_with("res://addons/tiffany_link/"):
				frames.append(["snippet" if f == "" or f.begins_with("gdscript://") else f, bt.get_frame_line(i), bt.get_frame_function(i)])
	if file.begins_with("res://") or file.begins_with("user://"):
		e["file"] = file
		e["line"] = line
		if frames.size() > 0 and frames[0][0] == file and frames[0][1] == line:
			function = frames.pop_front()[2]
		if function != "" and not "::" in function: # a C++ name like GDScript::reload is not hers
			e["function"] = function
	elif frames.size() > 0:
		var top: Array = frames.pop_front()
		e["file"] = top[0]
		e["line"] = top[1]
		if top[2] != "":
			e["function"] = top[2]
	elif file != "":
		# only the engine's own place is known (no script of hers was running)
		e["file"] = file
		e["line"] = line
		if function != "":
			e["function"] = function
	if frames.size() > 0:
		e["stack"] = frames.slice(0, 7).map(func(x): return "%s:%d %s()" % x)
	return e

static func key_of(e: Dictionary) -> String:
	return "%s|%s|%s|%s" % [e.get("type"), e.get("message"), e.get("file", ""), e.get("line", 0)]

func _add(s: String) -> void:
	mutex.lock()
	# the same line again (a script reloaded three times) says nothing new
	if lines.is_empty() or lines[-1] != s:
		lines.append(s)
		total += 1
		if lines.size() > MAX_KEPT:
			lines = lines.slice(lines.size() - MAX_KEPT)
	mutex.unlock()

## The structured errors and warnings for godot_errors. A repeat of a recent one is counted (n) and moved to the end, so
## it shows as new without being listed twice.
func _error(e: Dictionary) -> void:
	mutex.lock()
	if catching is Array:
		catching.append(e)
		mutex.unlock()
		return
	var k := key_of(e)
	for i in range(errors.size() - 1, maxi(-1, errors.size() - 30), -1):
		if key_of(errors[i]) == k:
			e["n"] = int(errors[i].get("n", 1)) + 1
			errors.remove_at(i)
			break
	seq += 1
	e["seq"] = seq
	errors.append(e)
	if errors.size() > MAX_KEPT:
		errors = errors.slice(errors.size() - MAX_KEPT)
	mutex.unlock()

## Errors newer than mark (a seq number; 0 means all kept), without the bookkeeping field.
func errors_after(mark: int) -> Array:
	mutex.lock()
	var out := []
	for e in errors:
		if int(e.seq) > mark:
			var c: Dictionary = e.duplicate()
			c.erase("seq")
			out.append(c)
	mutex.unlock()
	return out

func last_seq() -> int:
	mutex.lock()
	var n := seq
	mutex.unlock()
	return n

## Starts or stops catching errors for a test compile; stopping returns what was caught.
func catch(on: bool) -> Array:
	mutex.lock()
	var got: Array = catching if catching is Array else []
	catching = [] if on else null
	mutex.unlock()
	return got

func since(n: int) -> Array:
	mutex.lock()
	var start := clampi(n - (total - lines.size()), 0, lines.size())
	var out := lines.slice(start)
	mutex.unlock()
	return out

func count() -> int:
	mutex.lock()
	var n := total
	mutex.unlock()
	return n

func _log_message(message: String, error: bool) -> void:
	var m := message.strip_edges()
	if m != "":
		_add(("ERROR: " if error else "") + m)

func _log_error(function: String, file: String, line: int, code: String, rationale: String, editor_notify: bool, error_type: int, script_backtraces: Array[ScriptBacktrace]) -> void:
	var e := shape(function, file, line, code, rationale, error_type, script_backtraces)
	if e.is_empty():
		return
	if not (catching is Array):
		_add("%s: %s%s" % [e.type.to_upper(), e.message, (" (%s:%d)" % [e.file, e.line]) if e.has("file") else ""])
	_error(e)

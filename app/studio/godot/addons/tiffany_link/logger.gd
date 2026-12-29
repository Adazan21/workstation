extends Logger
## Keeps the editor's last messages and errors, so Tiffany can read what a script change or snippet caused (Godot 4.5 and later).

var lines: Array = []
var mutex := Mutex.new()

func _add(s: String) -> void:
	mutex.lock()
	lines.append(s)
	if lines.size() > 200:
		lines = lines.slice(lines.size() - 200)
	mutex.unlock()

func since(n: int) -> Array:
	mutex.lock()
	var out := lines.slice(maxi(0, mini(n, lines.size())))
	mutex.unlock()
	return out

func count() -> int:
	mutex.lock()
	var n := lines.size()
	mutex.unlock()
	return n

func _log_message(message: String, error: bool) -> void:
	_add(("ERROR: " if error else "") + message.strip_edges())

func _log_error(function: String, file: String, line: int, code: String, rationale: String, editor_notify: bool, error_type: int, script_backtraces: Array[ScriptBacktrace]) -> void:
	var kind: String = ["ERROR", "WARNING", "SCRIPT ERROR", "SHADER ERROR"][clampi(error_type, 0, 3)]
	_add("%s: %s (%s:%d)" % [kind, rationale if rationale != "" else code, file, line])

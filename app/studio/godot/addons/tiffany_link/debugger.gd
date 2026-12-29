@tool
extends EditorDebuggerPlugin
## The editor's half of talking to the running game: messages go out through the debugger session, replies come back here.

var replies := {}

func _has_capture(prefix: String) -> bool:
	return prefix == "tiffany"

func _capture(message: String, data: Array, session_id: int) -> bool:
	if message.ends_with("done") and data.size() > 0:
		replies[str(data[0])] = data
		return true
	return false

func send(message: String, data: Array) -> bool:
	for s in get_sessions():
		if s != null and s.is_active():
			s.send_message(message, data)
			return true
	return false

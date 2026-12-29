extends Node
## Runs inside the game while it plays from the editor: takes a picture of the game, or holds an input action, when Tiffany asks.
## Does nothing in an exported game or without the editor's debugger.

func _ready() -> void:
	if Engine.is_editor_hint() or not EngineDebugger.is_active():
		return
	process_mode = Node.PROCESS_MODE_ALWAYS
	EngineDebugger.register_message_capture("tiffany", _on_message)

func _on_message(message: String, data: Array) -> bool:
	var m := message.trim_prefix("tiffany:")
	if m == "shot":
		_shot(data)
		return true
	if m == "press":
		_press(data)
		return true
	return false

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

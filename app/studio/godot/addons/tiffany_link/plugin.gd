@tool
extends EditorPlugin
## Tiffany Link: a small command server inside the Godot editor, so the Workstation desktop's AI can build and change the game live.
## It listens on 127.0.0.1 only, on a random port, and answers only requests that carry the one-time token it writes to the link file.
## One JSON request per line, one JSON answer per line. Checked every frame from _process; nothing runs on other threads.

const MAX_SHOT := 1280
const THEME_MARK := "tiffany/theme/applied"
const NO_DESKTOP := "Open the desktop's chat to talk to Tiffany."

var _server := TCPServer.new()
var _token := ""
var _link := ""
var _conns: Array = []
var _debug: EditorDebuggerPlugin
var _log = null
var _asks := 0
var _dock = null
var _dock_box = null
var _inbox: Array = []
var _polled := 0

func _enter_tree() -> void:
	_token = Crypto.new().generate_random_bytes(24).hex_encode()
	var port := 0
	for i in 50:
		var p := randi_range(20000, 60999)
		if _server.listen(p, "127.0.0.1") == OK:
			port = p
			break
	if port == 0:
		push_error("Tiffany Link: no free port on 127.0.0.1")
		return
	var L = load("res://addons/tiffany_link/logger.gd") if ClassDB.class_exists("Logger") else null
	if L != null and L.can_instantiate():
		_log = L.new()
		OS.add_logger(_log)
	_debug = preload("res://addons/tiffany_link/debugger.gd").new()
	add_debugger_plugin(_debug)
	EditorInterface.get_editor_settings().set_setting("text_editor/behavior/files/auto_reload_scripts_on_external_change", true)
	if not ProjectSettings.has_setting("autoload/TiffanyGame"):
		add_autoload_singleton("TiffanyGame", "res://addons/tiffany_link/game.gd")
	_link = OS.get_environment("TIFFANY_LINK")
	if _link == "":
		_link = ProjectSettings.globalize_path("res://.godot/tiffany_link.json")
	var f := FileAccess.open(_link, FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify({"port": port, "token": _token, "pid": OS.get_process_id(), "version": Engine.get_version_info().string, "project": ProjectSettings.globalize_path("res://")}))
		f.close()
	_theme_once()
	_add_dock()
	print("Tiffany Link is listening. Tiffany can build in this project now.")

func _exit_tree() -> void:
	for c in _conns:
		c.peer.disconnect_from_host()
	_conns.clear()
	_server.stop()
	if _dock_box != null:
		if _dock_box == _dock:
			remove_control_from_docks(_dock)
		else:
			call("remove_dock", _dock_box)
		_dock_box.queue_free()
		_dock_box = null
		_dock = null
	if _debug:
		remove_debugger_plugin(_debug)
	if _log != null:
		OS.remove_logger(_log)
	if _link != "" and FileAccess.file_exists(_link):
		DirAccess.remove_absolute(_link)

## The Tiffany look, once, for the portable (self-contained) Godot only. A marker in its editor settings says it was done,
## so whatever the person changes later in Editor Settings stays theirs.
func _theme_once() -> void:
	var es := EditorInterface.get_editor_settings()
	if es.has_setting(THEME_MARK) or not EditorInterface.get_editor_paths().is_self_contained():
		return
	var look := {
		"interface/theme/follow_system_theme": false,
		"interface/theme/style": "Modern",
		"interface/theme/color_preset": "Custom",
		"interface/theme/base_color": Color("#12151d"),
		"interface/theme/accent_color": Color("#5b9bff"),
		"interface/theme/use_system_accent_color": false,
		"interface/theme/contrast": 0.55,
		"interface/theme/icon_and_font_color": 0,
		"interface/theme/draw_extra_borders": false,
		"interface/theme/corner_radius": 6,
		"editors/2d/grid_color": Color(0.357, 0.608, 1.0, 0.07),
		"editors/2d/viewport_border_color": Color(0.357, 0.608, 1.0, 0.45),
		"editors/3d/primary_grid_color": Color(0.42, 0.52, 0.72, 0.34),
		"editors/3d/secondary_grid_color": Color(0.28, 0.33, 0.45, 0.2),
	}
	var fonts := OS.get_environment("WINDIR").replace("\\", "/").path_join("Fonts")
	if OS.get_name() == "Windows" and FileAccess.file_exists(fonts.path_join("SegUIVar.ttf")):
		look["interface/editor/fonts/main_font"] = fonts.path_join("SegUIVar.ttf")
		look["interface/editor/fonts/main_font_bold"] = fonts.path_join("seguisb.ttf") if FileAccess.file_exists(fonts.path_join("seguisb.ttf")) else fonts.path_join("SegUIVar.ttf")
		look["interface/editor/fonts/main_font_size"] = 15
	for k in look:
		if es.has_setting(k):
			es.set_setting(k, look[k])
	es.set_setting(THEME_MARK, 1)

## Tiffany's own conversation, docked on the right. Prompts wait in _inbox until the desktop collects them ({cmd:"inbox"}).
func _add_dock() -> void:
	_dock = preload("res://addons/tiffany_link/dock.gd").new()
	_dock.asked.connect(func(t: String): _inbox.append({"text": t, "_at": Time.get_ticks_msec()}))
	_dock.open_desktop.connect(_open_desktop)
	if ClassDB.class_exists("EditorDock") and has_method("add_dock"):
		_dock_box = ClassDB.instantiate("EditorDock")
		_dock_box.set("title", "Tiffany")
		_dock_box.set("layout_key", "tiffany")
		_dock_box.set("title_color", Color("#8fb9ff"))
		_dock_box.set("default_slot", ClassDB.class_get_integer_constant("EditorDock", "DOCK_SLOT_RIGHT_UL"))
		_dock_box.add_child(_dock)
		call("add_dock", _dock_box)
	else:
		_dock_box = _dock
		add_control_to_dock(DOCK_SLOT_RIGHT_UL, _dock)
	if not bool(EditorInterface.get_editor_settings().get_project_metadata("tiffany", "dock_shown", false)):
		EditorInterface.get_editor_settings().set_project_metadata("tiffany", "dock_shown", true)
		_show_dock.call_deferred()

func _show_dock() -> void:
	if _dock_box != null and _dock_box != _dock and _dock_box.has_method("make_visible"):
		_dock_box.make_visible()

func _open_desktop() -> void:
	if not _linked():
		_dock.note("The desktop is not linked yet. Open Tiffany on the desktop.")
		return
	_inbox.append({"open": true, "_at": Time.get_ticks_msec()})
	_dock.note("Opening it in the desktop…")

func _linked() -> bool:
	return _polled > 0 and Time.get_ticks_msec() - _polled < 2500

func _inbox_take() -> Array:
	_polled = Time.get_ticks_msec()
	var out := []
	for m in _inbox:
		out.append({"open": true} if m.get("open", false) else {"text": str(m.get("text", ""))})
	_inbox.clear()
	if _dock != null:
		_dock.set_linked(true)
	return out

func _process(_delta: float) -> void:
	if _dock != null:
		_dock.set_linked(_linked())
		if not _inbox.is_empty() and Time.get_ticks_msec() - int(_inbox[0].get("_at", 0)) > 4000:
			var asked := _inbox.any(func(m): return m.has("text"))
			_inbox.clear()
			if asked:
				_dock.show_reply(NO_DESKTOP, [], true)
	if not _server.is_listening():
		return
	while _server.is_connection_available():
		_conns.append({"peer": _server.take_connection(), "buf": PackedByteArray()})
	for c in _conns.duplicate():
		var peer: StreamPeerTCP = c.peer
		peer.poll()
		var st := peer.get_status()
		if st == StreamPeerTCP.STATUS_NONE or st == StreamPeerTCP.STATUS_ERROR:
			_conns.erase(c)
			continue
		if st != StreamPeerTCP.STATUS_CONNECTED:
			continue
		var n := peer.get_available_bytes()
		if n <= 0:
			continue
		var got := peer.get_data(n)
		if got[0] != OK:
			continue
		var buf: PackedByteArray = c.buf
		buf.append_array(got[1])
		while true:
			var i := buf.find(10)
			if i < 0:
				break
			var line := buf.slice(0, i).get_string_from_utf8()
			buf = buf.slice(i + 1)
			_take(c, line)
		c.buf = buf
		if buf.size() > 16000000:
			peer.disconnect_from_host()
			_conns.erase(c)

func _take(c: Dictionary, line: String) -> void:
	var q = JSON.parse_string(line)
	if typeof(q) != TYPE_DICTIONARY or str(q.get("token", "")) != _token:
		c.peer.disconnect_from_host()
		return
	var mark: int = _log.count() if _log != null else 0
	var r: Dictionary = await _do(q)
	r["id"] = q.get("id")
	if _log != null and not r.has("log") and not str(q.get("cmd", "")) in ["inbox", "reply"]:
		var said: Array = _log.since(mark)
		if said.size() > 0:
			r["log"] = said.slice(maxi(0, said.size() - 40))
	var peer: StreamPeerTCP = c.peer
	if peer.get_status() == StreamPeerTCP.STATUS_CONNECTED:
		peer.put_data((JSON.stringify(r) + "\n").to_utf8_buffer())

func _do(q: Dictionary) -> Dictionary:
	var cmd := str(q.get("cmd", ""))
	if cmd == "hello":
		return {"ok": true, "version": Engine.get_version_info().string, "project": ProjectSettings.globalize_path("res://"), "pid": OS.get_process_id()}
	if cmd == "scene":
		return _scene()
	if cmd == "edit":
		return _edit_ops(q)
	if cmd == "script":
		return _script(q)
	if cmd == "save":
		return _save(q)
	if cmd == "run":
		return await _run(q)
	if cmd == "stop":
		EditorInterface.stop_playing_scene()
		return {"ok": true, "playing": false}
	if cmd == "shot":
		return await _shot(q)
	if cmd == "press":
		return await _press(q)
	if cmd == "eval":
		return await _eval(q)
	if cmd == "log":
		return {"ok": true, "log": _log.since(maxi(0, _log.count() - int(q.get("n", 60)))) if _log != null else []}
	if cmd == "inbox":
		return {"ok": true, "items": _inbox_take()}
	if cmd == "reply":
		if _dock != null:
			_dock.show_reply(str(q.get("text", "")), q.get("steps", []) if typeof(q.get("steps")) == TYPE_ARRAY else [], bool(q.get("done", false)))
		return {"ok": true}
	if cmd == "quit":
		_quit_soon.call_deferred()
		return {"ok": true}
	return {"ok": false, "error": "Unknown command: " + cmd}

func _quit_soon() -> void:
	await get_tree().create_timer(0.3).timeout
	get_tree().quit()

# ---- the scene being edited
func _root() -> Node:
	var r := EditorInterface.get_edited_scene_root()
	if r == null:
		var main := str(ProjectSettings.get_setting("application/run/main_scene", ""))
		if main.begins_with("uid://"):
			main = ResourceUID.get_id_path(ResourceUID.text_to_id(main))
		if main != "" and ResourceLoader.exists(main):
			EditorInterface.open_scene_from_path(main)
			r = EditorInterface.get_edited_scene_root()
	return r

func _val(v):
	match typeof(v):
		TYPE_NIL, TYPE_BOOL, TYPE_INT, TYPE_FLOAT, TYPE_STRING:
			return v
		TYPE_STRING_NAME, TYPE_NODE_PATH:
			return str(v)
		TYPE_OBJECT:
			if v == null:
				return null
			if v is Resource:
				return v.resource_path if v.resource_path != "" else v.get_class()
			return v.get_class()
	return var_to_str(v)

const SHOW := ["position", "rotation_degrees", "scale", "size", "visible", "color", "text", "texture", "modulate", "z_index"]

func _walk(n: Node, root: Node, depth: int, out: Array) -> void:
	if out.size() >= 400:
		return
	var e := {"path": str(root.get_path_to(n)), "type": n.get_class(), "depth": depth}
	var s = n.get_script()
	if s != null:
		e["script"] = s.resource_path
	if n != root and n.scene_file_path != "":
		e["instance"] = n.scene_file_path
	var props := {}
	for k in SHOW:
		if k in n:
			props[k] = _val(n.get(k))
	e["props"] = props
	out.append(e)
	if n != root and n.scene_file_path != "":
		return
	for ch in n.get_children():
		if ch.owner == root or ch.owner == null and n == root:
			_walk(ch, root, depth + 1, out)

func _scene() -> Dictionary:
	var r := _root()
	var open := Array(EditorInterface.get_open_scenes())
	if r == null:
		return {"ok": true, "scene": null, "open": open, "note": "No scene is open. Make one with godot_edit [{op:'new_scene', type:'Node2D', path:'res://main.tscn'}]."}
	var out := []
	_walk(r, r, 0, out)
	return {"ok": true, "scene": r.scene_file_path, "open": open, "main": str(ProjectSettings.get_setting("application/run/main_scene", "")), "playing": EditorInterface.is_playing_scene(), "nodes": out}

func _type_of(o: Object, prop: String) -> int:
	for p in o.get_property_list():
		if p.name == prop:
			return p.type
	return TYPE_NIL

func _coerce(o: Object, prop: String, v):
	var t := _type_of(o, prop)
	if typeof(v) == TYPE_DICTIONARY:
		if v.has("res"):
			return load(str(v.res))
		if v.has("new") and ClassDB.class_exists(str(v.new)) and ClassDB.can_instantiate(str(v.new)):
			var made = ClassDB.instantiate(str(v.new))
			for k in v:
				if k != "new":
					made.set(k, _coerce(made, k, v[k]))
			return made
		return v
	if typeof(v) == TYPE_STRING:
		var s: String = v
		if t == TYPE_OBJECT and s.begins_with("res://"):
			return load(s)
		if t == TYPE_COLOR and not s.contains("("):
			return Color.from_string(s, Color.MAGENTA)
		if t == TYPE_NODE_PATH:
			return NodePath(s)
		if t != TYPE_STRING and t != TYPE_STRING_NAME and s.contains("("):
			var x = str_to_var(s)
			if x != null:
				return x
		return s
	if typeof(v) == TYPE_ARRAY:
		var a: Array = v
		if t == TYPE_VECTOR2 and a.size() >= 2:
			return Vector2(a[0], a[1])
		if t == TYPE_VECTOR2I and a.size() >= 2:
			return Vector2i(int(a[0]), int(a[1]))
		if t == TYPE_VECTOR3 and a.size() >= 3:
			return Vector3(a[0], a[1], a[2])
		if t == TYPE_COLOR and a.size() >= 3:
			return Color(a[0], a[1], a[2], a[3] if a.size() > 3 else 1.0)
	if typeof(v) == TYPE_FLOAT and t == TYPE_INT:
		return int(v)
	return v

func _own(n: Node, root: Node, deep: bool) -> void:
	n.owner = root
	if deep and n.scene_file_path == "":
		for ch in n.get_children():
			_own(ch, root, true)

func _edit_ops(q: Dictionary) -> Dictionary:
	var ur := get_undo_redo()
	var done := []
	var ok := true
	for op in q.get("ops", []):
		if typeof(op) != TYPE_DICTIONARY:
			continue
		var r: Dictionary = _op(op, ur)
		done.append(r)
		if r.has("error"):
			ok = false
			break
	var root := EditorInterface.get_edited_scene_root()
	if root != null:
		EditorInterface.set_main_screen_editor("3D" if root is Node3D else "2D")
	return {"ok": ok, "done": done}

func _op(op: Dictionary, ur: EditorUndoRedoManager) -> Dictionary:
	var kind := str(op.get("op", ""))
	if kind == "new_scene":
		var type := str(op.get("type", "Node2D"))
		if not ClassDB.is_parent_class(type, "Node") or not ClassDB.can_instantiate(type):
			return {"op": kind, "error": type + " is not a node type"}
		var path := _res(str(op.get("path", "res://main.tscn")))
		var top: Node = ClassDB.instantiate(type)
		top.name = str(op.get("name", path.get_file().get_basename().capitalize().replace(" ", "")))
		var ps := PackedScene.new()
		ps.pack(top)
		top.free()
		DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(path.get_base_dir()))
		var e := ResourceSaver.save(ps, path)
		if e != OK:
			return {"op": kind, "error": "could not save %s (error %d)" % [path, e]}
		EditorInterface.get_resource_filesystem().update_file(path)
		EditorInterface.open_scene_from_path(path)
		if op.get("main", str(ProjectSettings.get_setting("application/run/main_scene", "")) == ""):
			ProjectSettings.set_setting("application/run/main_scene", path)
			ProjectSettings.save()
		return {"op": kind, "scene": path}
	if kind == "open_scene":
		var path := _res(str(op.get("path", "")))
		if not ResourceLoader.exists(path):
			return {"op": kind, "error": "no scene at " + path}
		EditorInterface.open_scene_from_path(path)
		return {"op": kind, "scene": path}
	if kind == "main_scene":
		ProjectSettings.set_setting("application/run/main_scene", _res(str(op.get("path", ""))))
		ProjectSettings.save()
		return {"op": kind}
	var root := _root()
	if root == null:
		return {"op": kind, "error": "No scene is open. Start with {op:'new_scene'}."}
	if kind == "add":
		var parent := root.get_node_or_null(NodePath(str(op.get("parent", "."))))
		if parent == null:
			return {"op": kind, "error": "no node at " + str(op.get("parent"))}
		var n: Node
		var deep := true
		if op.has("scene"):
			var ps = load(_res(str(op.scene)))
			if not ps is PackedScene:
				return {"op": kind, "error": "not a scene: " + str(op.scene)}
			n = ps.instantiate(PackedScene.GEN_EDIT_STATE_INSTANCE)
			deep = false
		else:
			var type := str(op.get("type", "Node"))
			if not ClassDB.class_exists(type) or not ClassDB.is_parent_class(type, "Node") or not ClassDB.can_instantiate(type):
				return {"op": kind, "error": type + " is not a node type"}
			n = ClassDB.instantiate(type)
		if op.has("name"):
			n.name = str(op.name)
		var props: Dictionary = op.get("props", {})
		for k in props:
			n.set(k, _coerce(n, k, props[k]))
		if op.has("script"):
			n.set_script(load(_res(str(op.script))))
		ur.create_action("Tiffany: add " + n.name, UndoRedo.MERGE_DISABLE, root)
		ur.add_do_method(parent, "add_child", n, true)
		ur.add_do_method(self, "_own", n, root, deep)
		ur.add_do_reference(n)
		ur.add_undo_method(parent, "remove_child", n)
		ur.commit_action()
		EditorInterface.edit_node(n)
		return {"op": kind, "path": str(root.get_path_to(n))}
	var node := root.get_node_or_null(NodePath(str(op.get("node", "."))))
	if node == null:
		return {"op": kind, "error": "no node at " + str(op.get("node"))}
	if kind == "set":
		var props: Dictionary = op.get("props", {})
		ur.create_action("Tiffany: change " + node.name, UndoRedo.MERGE_DISABLE, root)
		for k in props:
			ur.add_do_property(node, k, _coerce(node, k, props[k]))
			ur.add_undo_property(node, k, node.get(k))
		ur.commit_action()
		return {"op": kind, "path": str(root.get_path_to(node))}
	if kind == "attach":
		var s = load(_res(str(op.get("script", ""))))
		if not s is Script:
			return {"op": kind, "error": "no script at " + str(op.get("script"))}
		ur.create_action("Tiffany: script on " + node.name, UndoRedo.MERGE_DISABLE, root)
		ur.add_do_property(node, "script", s)
		ur.add_undo_property(node, "script", node.get_script())
		ur.commit_action()
		return {"op": kind, "path": str(root.get_path_to(node))}
	if kind == "rename":
		var old := str(node.name)
		ur.create_action("Tiffany: rename " + old, UndoRedo.MERGE_DISABLE, root)
		ur.add_do_property(node, "name", str(op.get("name", old)))
		ur.add_undo_property(node, "name", old)
		ur.commit_action()
		return {"op": kind, "path": str(root.get_path_to(node))}
	if kind == "remove":
		if node == root:
			return {"op": kind, "error": "the scene's root cannot be removed"}
		var parent := node.get_parent()
		ur.create_action("Tiffany: remove " + node.name, UndoRedo.MERGE_DISABLE, root)
		ur.add_do_method(parent, "remove_child", node)
		ur.add_undo_method(parent, "add_child", node, true)
		ur.add_undo_method(parent, "move_child", node, node.get_index())
		ur.add_undo_method(self, "_own", node, root, node.scene_file_path == "")
		ur.add_undo_reference(node)
		ur.commit_action()
		return {"op": kind}
	return {"op": kind, "error": "unknown op " + kind + " (use new_scene, open_scene, main_scene, add, set, attach, rename, remove)"}

func _res(p: String) -> String:
	p = p.replace("\\", "/")
	if p.begins_with("res://") or p.begins_with("uid://"):
		return p
	var here := ProjectSettings.globalize_path("res://")
	if p.begins_with(here):
		return "res://" + p.substr(here.length())
	return "res://" + p.trim_prefix("/")

# ---- scripts: written to disk, reloaded, and shown in the script editor as they change
func _script(q: Dictionary) -> Dictionary:
	var path := _res(str(q.get("path", "")))
	var code := str(q.get("code", ""))
	if path == "res://" or code == "":
		return {"ok": false, "error": "path and code are needed"}
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(path.get_base_dir()))
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return {"ok": false, "error": "could not write " + path}
	f.store_string(code)
	f.close()
	var efs := EditorInterface.get_resource_filesystem()
	efs.update_file(path)
	var s = ResourceLoader.load(path, "", ResourceLoader.CACHE_MODE_REPLACE)
	var err := OK
	if s is Script:
		if s.source_code != code:
			s.source_code = code
		err = s.reload(true)
	var se := EditorInterface.get_script_editor()
	var scripts := se.get_open_scripts()
	var eds := se.get_open_script_editors()
	for i in mini(scripts.size(), eds.size()):
		if scripts[i] != null and scripts[i].resource_path == path:
			var ce = eds[i].get_base_editor()
			if ce is TextEdit and ce.text != code:
				ce.text = code
				ce.tag_saved_version()
	if s is Script and q.get("show", true):
		EditorInterface.edit_script(s)
	var r := {"ok": err == OK, "path": path}
	if err != OK:
		r["error"] = "Written, but Godot could not compile it (error %d). See log." % err
	if q.has("attach") and s is Script and err == OK:
		var a := _op({"op": "attach", "node": str(q.attach), "script": path}, get_undo_redo())
		r["attach"] = a
		if a.has("error"):
			r["ok"] = false
	return r

func _save(q: Dictionary) -> Dictionary:
	var r := _root()
	if r == null:
		return {"ok": false, "error": "No scene is open."}
	if r.scene_file_path == "":
		var path := _res(str(q.get("path", "res://main.tscn")))
		EditorInterface.save_scene_as(path)
		return {"ok": true, "scene": path}
	var e := EditorInterface.save_scene()
	return {"ok": e == OK, "scene": r.scene_file_path, "error": null if e == OK else "save failed (error %d)" % e}

func _wait(sec: float) -> void:
	await get_tree().create_timer(sec).timeout

func _run(q: Dictionary) -> Dictionary:
	if EditorInterface.is_playing_scene():
		EditorInterface.stop_playing_scene()
		await _wait(0.5)
	if q.has("scene"):
		EditorInterface.play_custom_scene(_res(str(q.scene)))
	elif str(ProjectSettings.get_setting("application/run/main_scene", "")) != "":
		EditorInterface.play_main_scene()
	else:
		EditorInterface.play_current_scene()
	for i in 40:
		if EditorInterface.is_playing_scene():
			break
		await _wait(0.25)
	return {"ok": EditorInterface.is_playing_scene(), "playing": EditorInterface.is_playing_scene()}

func _ask_game(msg: String, data: Array, secs: float) -> Array:
	_asks += 1
	var key := str(_asks)
	_debug.replies.erase(key)
	var started := false
	for i in 20:
		if _debug.send(msg, [key] + data):
			started = true
			break
		await _wait(0.25)
	if not started:
		return []
	var t := 0.0
	while t < secs:
		if _debug.replies.has(key):
			var got: Array = _debug.replies[key]
			return got
		await _wait(0.1)
		t += 0.1
	return []

func _shot(q: Dictionary) -> Dictionary:
	var what := str(q.get("what", "auto"))
	if what == "auto":
		what = "game" if EditorInterface.is_playing_scene() else "editor"
	var img: Image
	if what == "game":
		var file := ProjectSettings.globalize_path("res://.godot/tiffany_game_shot.png")
		if FileAccess.file_exists(file):
			DirAccess.remove_absolute(file)
		var r: Array = await _ask_game("tiffany:shot", [file], 6.0)
		if r.size() < 2 or int(r[1]) != OK:
			return {"ok": false, "error": "The game is not running, or did not answer."}
		img = Image.load_from_file(file)
	elif what == "2d":
		img = EditorInterface.get_editor_viewport_2d().get_texture().get_image()
	elif what == "3d":
		img = EditorInterface.get_editor_viewport_3d(0).get_texture().get_image()
	else:
		await RenderingServer.frame_post_draw
		img = get_viewport().get_texture().get_image()
	if img == null or img.is_empty():
		return {"ok": false, "error": "No picture came back."}
	var w := img.get_width()
	var h := img.get_height()
	var most := int(q.get("max", MAX_SHOT))
	if w > most:
		img.resize(most, int(round(h * float(most) / w)), Image.INTERPOLATE_LANCZOS)
	return {"ok": true, "what": what, "w": img.get_width(), "h": img.get_height(), "png": Marshalls.raw_to_base64(img.save_png_to_buffer())}

func _press(q: Dictionary) -> Dictionary:
	var r: Array = await _ask_game("tiffany:press", [str(q.get("action", "ui_right")), float(q.get("seconds", 0.5))], float(q.get("seconds", 0.5)) + 5.0)
	if r.size() < 2:
		return {"ok": false, "error": "The game is not running, or did not answer."}
	return {"ok": int(r[1]) == OK, "error": null if int(r[1]) == OK else "No input action named " + str(q.get("action"))}

# ---- anything else: a short GDScript snippet run in the editor, with `plugin`, `root` (the edited scene) and `editor` (EditorInterface)
func _eval(q: Dictionary) -> Dictionary:
	var code := str(q.get("code", ""))
	var ind := "\t"
	for l in code.split("\n"):
		if l.begins_with(" "):
			ind = "    "
			break
		if l.begins_with("\t"):
			break
	var src := "@tool\nextends RefCounted\nvar plugin\nvar root\nvar editor = EditorInterface\nfunc run():\n"
	for l in code.split("\n"):
		src += ind + l + "\n"
	src += ind + "return null\n"
	var gd := GDScript.new()
	gd.source_code = src
	var e := gd.reload()
	if e != OK:
		return {"ok": false, "error": "The snippet has a mistake (error %d). See log." % e}
	var o = gd.new()
	o.plugin = self
	o.root = _root()
	var r = await o.run()
	return {"ok": true, "result": _val(r)}

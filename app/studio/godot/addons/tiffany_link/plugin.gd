@tool
extends EditorPlugin
## Tiffany Link: a small command server inside the Godot editor, so the Workstation desktop's AI can build and change the game live.
## It listens on 127.0.0.1 only, on a random port, and answers only requests that carry the one-time token it writes to the link file.
## One JSON request per line, one JSON answer per line. Checked every frame from _process; nothing runs on other threads.

const MAX_SHOT := 1280
const THEME_MARK := "tiffany/theme/applied"
const NO_DESKTOP := "Open the desktop's chat to talk to Tiffany."
const AIView = preload("res://addons/tiffany_link/ai_view.gd")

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
var _err_mark := 0

func _enter_tree() -> void:
	## Workstation Engine has this link built in: then this addon (left in a project made before) stays dormant.
	if Engine.has_singleton("WorkstationLink"):
		set_process(false)
		return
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
	set_force_draw_over_forwarding_enabled()
	print("Tiffany Link is listening. Tiffany can build in this project now.")

func _exit_tree() -> void:
	_hand_on = false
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
	if str(Engine.get_version_info().get("build", "")) == "workstation":
		return ## Workstation Engine has this look built in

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

## Tiffany's own conversation, docked on the right under the Inspector (sharing its tabs, she pushed it out of sight). Prompts wait in _inbox until the desktop collects them ({cmd:"inbox"}).
func _add_dock() -> void:
	_dock = preload("res://addons/tiffany_link/dock.gd").new()
	_dock.asked.connect(func(t: String): _inbox.append({"text": t, "_at": Time.get_ticks_msec()}))
	_dock.open_desktop.connect(_open_desktop)
	if ClassDB.class_exists("EditorDock") and has_method("add_dock"):
		_dock_box = ClassDB.instantiate("EditorDock")
		_dock_box.set("title", "Tiffany")
		_dock_box.set("layout_key", "tiffany")
		_dock_box.set("title_color", Color("#8fb9ff"))
		_dock_box.set("default_slot", ClassDB.class_get_integer_constant("EditorDock", "DOCK_SLOT_RIGHT_BL"))
		_dock_box.add_child(_dock)
		call("add_dock", _dock_box)
	else:
		_dock_box = _dock
		add_control_to_dock(DOCK_SLOT_RIGHT_BL, _dock)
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
	_hand_tick()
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
		return {"ok": true, "version": Engine.get_version_info().string, "project": ProjectSettings.globalize_path("res://"), "pid": OS.get_process_id(), "invisible": _invisible()}
	## Workstation Engine lights Tiffany's ring in its top bar while she works (the plain Godot editor just ignores this).
	if not cmd in ["inbox", "log", "stop", "quit"] and (cmd != "reply" or not bool(q.get("done", false))):
		Engine.set_meta("tiffany_busy_until", Time.get_ticks_msec() + (2500 if cmd == "reply" else 1800))
	elif cmd == "reply":
		Engine.set_meta("tiffany_busy_until", 0)
	if cmd == "scene":
		return _scene()
	if cmd != "edit" and q.has("hand"):
		_hand_cmd(q.hand)
	if cmd == "edit":
		return await _edit_ops(q)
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
	if cmd == "window":
		return _window(q)
	if cmd == "inspect":
		return _inspect(q)
	if cmd == "look":
		return await _look(q)
	if cmd == "game_state":
		return await _ask_game_json("tiffany:state", q.get("args", {}), 15.0)
	if cmd == "watch":
		var a: Dictionary = q.get("args", {})
		# game.gd gives up after this many real seconds (slow motion); wait a little longer so its answer always gets here
		return await _ask_game_json("tiffany:watch", a, minf(clampf(float(a.get("seconds", 2.0)), 0.05, 30.0) * 20.0 + 5.0, 120.0) + 10.0)
	if cmd == "time":
		var a: Dictionary = q.get("args", {})
		# A step gives up by itself after at most 25 s of real time and answers, so waiting longer only means the game is stuck in one long frame.
		var r: Dictionary = await _ask_game_json("tiffany:time", a, 32.0 if int(a.get("step", 0)) > 0 else 8.0)
		if not r.get("ok", false) and str(r.get("error", "")).begins_with("The game did not answer"):
			r["error"] += " Its frames may be stalled by a long loop in a script; godot_errors may show why."
		return r
	if cmd == "errors":
		return _errors(q)
	if cmd == "check":
		return _check(q)
	if cmd == "project":
		return _project(q)
	if cmd == "api":
		return await _api(q)
	if cmd == "quit":
		_quit_soon.call_deferred()
		return {"ok": true}
	return {"ok": false, "error": "Unknown command: " + cmd}

func _quit_soon() -> void:
	await get_tree().create_timer(0.3).timeout
	get_tree().quit()

# ---- Tiffany's hand in the editor
# Her ring of cubes, small and glowing, drawn over the 2D or 3D view at the node she is working on, with a short caption beside it. Before a step
# it selects that node, glides there (0.4 s) and presses with a ripple; the view is framed on the node only if the person has not used the main
# view for a few seconds. Overlays are redrawn only while it glides or presses; a few seconds after her last step it is gone and draws nothing.
# Commands carry it as "hand": {"node": "Player", "say": "Adding Player", "press": true, "calm": false}, or for edit {"steps": [{node, say}, ...]}.
const HAND_GLIDE := 0.4
const HAND_LINGER := 4.0
const HAND_QUIET := 3000
var _hand_on := false
var _hand_node = null
var _hand_say := ""
var _hand_from = null
var _hand_last = null
var _hand_t0 := 0.0
var _hand_dur := 0.0
var _hand_press := -1.0
var _hand_until := 0.0
var _hand_calm := false
var _hand_hidden := false
var _hand_user := -100000
var _hand_mouse := Vector2.ZERO
var _hand_framed := 0

func _hand_now() -> float:
	return Time.get_ticks_msec() / 1000.0

func _hand_get() -> Node:
	var n = _hand_node.get_ref() if _hand_node != null else null
	return n if n != null and is_instance_valid(n) and n.is_inside_tree() else null

func _hand_find(p) -> Node:
	var root := EditorInterface.get_edited_scene_root()
	if p == null or root == null:
		return null
	return root.get_node_or_null(NodePath(str(p)))

## the person: has the mouse been over the main view, or pressed there, lately?
func _hand_watch() -> void:
	var base := EditorInterface.get_base_control()
	var ms := EditorInterface.get_editor_main_screen()
	if base == null or ms == null:
		return
	var mp := base.get_global_mouse_position()
	if ms.get_global_rect().has_point(mp) and (mp != _hand_mouse or Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) or Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT) or Input.is_mouse_button_pressed(MOUSE_BUTTON_MIDDLE)):
		_hand_user = Time.get_ticks_msec()
	_hand_mouse = mp

func _hand_tick() -> void:
	_hand_watch()
	if not _hand_on:
		return
	var now := _hand_now()
	if now > _hand_until:
		_hand_on = false
		_hand_node = null
		_hand_last = null
		update_overlays()
	elif now < maxf(_hand_t0 + _hand_dur, _hand_press + 0.45) + 0.03:
		update_overlays()

## shows the hand on n (or where it was, or the middle of the view); returns how many ms it needs to get there
func _hand_to(n: Node, say: String, press := true) -> int:
	var now := _hand_now()
	var first := not _hand_on
	var moved := n != null and n != _hand_get()
	_hand_on = true
	_hand_say = say.substr(0, 64)
	if moved or first:
		_hand_from = _hand_last
		_hand_t0 = now
		_hand_dur = 0.0 if _hand_calm or _hand_from == null else HAND_GLIDE
	if n != null:
		_hand_node = weakref(n)
		var sel := EditorInterface.get_selection()
		if moved:
			sel.clear()
			sel.add_node(n)
			EditorInterface.edit_node(n)
			if not _hand_calm and Time.get_ticks_msec() - _hand_user > HAND_QUIET:
				_hand_frame.call_deferred(n)
	if press:
		_hand_press = _hand_t0 + _hand_dur if moved else now
	_hand_until = now + HAND_LINGER
	update_overlays()
	return int(_hand_dur * 1000.0) if moved else 0

func _hand_cmd(h) -> void:
	if typeof(h) != TYPE_DICTIONARY:
		return
	_hand_calm = bool(h.get("calm", false))
	_hand_to(_hand_find(h.get("node")), str(h.get("say", "")), bool(h.get("press", true)))

## frames the node: the 2D editor's Center Selection, or the 3D view's Focus Selection (which eases there), as if picked from its View menu.
## The editor is found from its own viewport upwards, the way it is built (Godot 4.8: SubViewport, containers, then CanvasItemEditor or Node3DEditorViewport)
func _hand_frame(n: Node) -> void:
	if not is_instance_valid(n) or not n.is_inside_tree():
		return
	var three := n is Node3D
	var want := "Node3DEditorViewport" if three else "CanvasItemEditor"
	var e = EditorInterface.get_editor_viewport_3d(0) if three else EditorInterface.get_editor_viewport_2d()
	while e != null and e.get_class() != want:
		e = e.get_parent()
	if e != null and e.is_visible_in_tree() and _hand_menu(e, ["Focus Selection"] if three else ["Center Selection"]):
		_hand_framed += 1

func _hand_menu(n, names: Array) -> bool:
	if n is PopupMenu:
		for i in n.item_count:
			if n.get_item_text(i) in names:
				n.id_pressed.emit(n.get_item_id(i))
				return true
	for i in n.get_child_count(true):
		if _hand_menu(n.get_child(i, true), names):
			return true
	return false

func _forward_canvas_force_draw_over_viewport(overlay: Control) -> void:
	_hand_paint(overlay, false)

func _forward_3d_force_draw_over_viewport(overlay: Control) -> void:
	_hand_paint(overlay, true)

## where the node is in this view's overlay, or null
func _hand_spot(o: Control, is3d: bool):
	var n = _hand_get()
	if n == null:
		return null
	if is3d:
		if not n is Node3D:
			return null
		var vp := EditorInterface.get_editor_viewport_3d(0)
		var cam := vp.get_camera_3d() if vp != null else null
		var at: Vector3 = n.global_transform * n.get_aabb().get_center() if n is VisualInstance3D else n.global_position
		if cam == null or cam.is_position_behind(at) or vp.size.x <= 0 or vp.size.y <= 0:
			return null
		return cam.unproject_position(at) * (o.size / Vector2(vp.size))
	var xf := EditorInterface.get_editor_viewport_2d().global_canvas_transform
	if n is Control:
		return xf * n.get_global_rect().get_center()
	if n is Node2D:
		return xf * n.global_position
	return null

func _hand_paint(o: Control, is3d: bool) -> void:
	if not _hand_on or _hand_hidden:
		return
	var sc := EditorInterface.get_editor_scale()
	var to = _hand_spot(o, is3d)
	if to == null:
		to = _hand_last if _hand_last != null else o.size / 2.0
	var now := _hand_now()
	var k := 1.0 if _hand_calm or _hand_dur <= 0.0 else clampf((now - _hand_t0) / _hand_dur, 0.0, 1.0)
	var p: Vector2 = to
	if k < 1.0 and _hand_from != null:
		var f: Vector2 = _hand_from
		var e := 4.0 * k * k * k if k < 0.5 else 1.0 - pow(-2.0 * k + 2.0, 3.0) / 2.0
		var d: Vector2 = p - f
		var nrm := Vector2(-d.y, d.x)
		if nrm.y > 0.0:
			nrm = -nrm
		var c: Vector2 = (f + p) / 2.0 + (nrm.normalized() * minf(90.0, d.length() * 0.22) if d.length() > 1.0 else Vector2.ZERO)
		p = f * (1.0 - e) * (1.0 - e) + c * 2.0 * (1.0 - e) * e + p * e * e
	_hand_last = p
	var col := Color(0.357, 0.608, 1.0)
	o.draw_circle(p, 9.0 * sc, Color(col, 0.1))
	var spin := (k if k < 1.0 else 0.0) * 4.0 * TAU / 14.0
	for i in 14:
		var a := i / 14.0 * TAU + spin
		var ev := Vector2(cos(a) * 12.5, sin(a) * 7.3).rotated(deg_to_rad(-10.0)) * sc
		var dep := (1.0 + sin(a)) / 2.0
		var s := (3.2 + 1.9 * dep) * sc
		o.draw_set_transform(p + ev, a + PI / 4.0, Vector2.ONE)
		o.draw_rect(Rect2(Vector2(-s * 1.3, -s * 1.3), Vector2(s * 2.6, s * 2.6)), Color(col, 0.1 + 0.12 * dep))
		o.draw_rect(Rect2(Vector2(-s / 2.0, -s / 2.0), Vector2(s, s)), Color(0.75 + 0.25 * dep, 0.85 + 0.15 * dep, 1.0, 0.35 + 0.65 * dep))
	o.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	if _hand_press >= 0.0 and now >= _hand_press and now - _hand_press < 0.45:
		var t := (now - _hand_press) / 0.45
		o.draw_arc(p, (7.0 + 20.0 * (1.0 - pow(1.0 - t, 3.0))) * sc, 0.0, TAU, 40, Color(0.55, 0.73, 1.0, 0.9 * (1.0 - t)), 1.6 * sc, true)
	if _hand_say != "":
		var font := o.get_theme_default_font()
		var fs := int(13.0 * sc)
		var w := font.get_string_size(_hand_say, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		var pad := 8.0 * sc
		var hgt := 22.0 * sc
		var x := p.x + 24.0 * sc
		if x + w + pad * 2.0 > o.size.x - 6.0:
			x = p.x - 24.0 * sc - w - pad * 2.0
		var r := Rect2(x, p.y - hgt / 2.0, w + pad * 2.0, hgt)
		o.draw_rect(r.grow(1.0), Color(0.36, 0.61, 1.0, 0.45))
		o.draw_rect(r, Color(0.03, 0.035, 0.05, 0.88))
		o.draw_string(font, Vector2(x + pad, p.y + (font.get_ascent(fs) - font.get_descent(fs)) / 2.0), _hand_say, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(0.93, 0.95, 0.97))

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
	var hand = q.get("hand", null)
	var steps: Array = hand.get("steps", []) if typeof(hand) == TYPE_DICTIONARY and typeof(hand.get("steps")) == TYPE_ARRAY else []
	if typeof(hand) == TYPE_DICTIONARY:
		_hand_calm = bool(hand.get("calm", false))
	var i := -1
	for op in q.get("ops", []):
		i += 1
		if typeof(op) != TYPE_DICTIONARY:
			continue
		var aim = steps[i] if i < steps.size() and typeof(steps[i]) == TYPE_DICTIONARY else null
		var adding := str(op.get("op", "")) == "add"
		if aim != null:
			var lead := _hand_to(_hand_find(aim.get("node")), str(aim.get("say", "")), not adding)
			if lead > 0:
				await _wait(lead / 1000.0)
		var r: Dictionary = _op(op, ur)
		done.append(r)
		if aim != null and adding and r.has("path"):
			_hand_to(_hand_find(r.path), str(aim.get("say", "")), true)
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
	# checked as godot_check does, so her mistakes (and warnings) come back with this answer
	if path.get_extension().to_lower() == "gd":
		var chk := _check({"code": code, "path": path})
		for k in ["errors", "warnings"]:
			if chk.has(k):
				r[k] = chk[k]
		if err != OK and chk.has("errors"):
			r["error"] = "Written, but it does not compile (see errors)."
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
		if not EditorInterface.is_playing_scene():
			return [] # the game was closed: nobody is left to answer, so do not wait out a long watch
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
		_hand_hidden = true
		update_overlays()
		await RenderingServer.frame_post_draw
		await RenderingServer.frame_post_draw
		img = get_viewport().get_texture().get_image()
		_hand_hidden = false
		update_overlays()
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

# ---- Tiffany's text view of the engine (ai_view.gd does the reading; these pick the scene, the game or the project)

func _ai() -> Object:
	return Engine.get_singleton("WorkstationAI") if Engine.has_singleton("WorkstationAI") else null

func _ask_game_json(msg: String, args: Dictionary, secs: float) -> Dictionary:
	if not EditorInterface.is_playing_scene():
		return {"ok": false, "error": "The game is not running. Start it with godot_run first."}
	var r: Array = await _ask_game(msg, [JSON.stringify(args)], secs)
	if r.size() < 3 and not EditorInterface.is_playing_scene():
		return {"ok": false, "error": "The game stopped before it answered."}
	if r.size() < 3:
		return {"ok": false, "error": "The game did not answer. It may be stuck, or it was started without the editor's debugger."}
	var d = JSON.parse_string(str(r[2]))
	if typeof(d) != TYPE_DICTIONARY:
		return {"ok": false, "error": "The game's answer could not be read."}
	d["ok"] = int(r[1]) == OK
	return d

## The scene being edited, fully: every property that differs from Godot's defaults, signals, groups, world bounds, and where
## each node would land on the game's screen (worked out from the scene's own camera).
func _inspect(q: Dictionary) -> Dictionary:
	var root := _root()
	if root == null:
		return {"ok": false, "error": "No scene is open."}
	var path := str(q.get("node", "")).trim_prefix("./")
	var from: Node = AIView.node_at(root, path)
	# only the edited scene: an absolute path could otherwise reach into the editor's own nodes
	if from == null or not (from == root or root.is_ancestor_of(from)):
		return {"ok": false, "error": AIView.no_node(root, path) if from == null else "%s is not in the open scene; paths start at its root (\".\")." % path}
	var view := AIView.make_view(root, false)
	var opt := {"view": view, "all": bool(q.get("all", false)), "max": clampi(int(q.get("max", AIView.MAX_NODES)), 10, 3000)}
	var nodes := AIView.walk(root, opt, from, clampi(int(q.get("depth", 64)), 0, 64))
	var shown := nodes.filter(func(x): return not x.has("more")).size()
	return {"ok": true, "scene": root.scene_file_path, "main": str(ProjectSettings.get_setting("application/run/main_scene", "")), "playing": EditorInterface.is_playing_scene(), "screen": {"w": int(view.size.x), "h": int(view.size.y), "camera": view.camera}, "nodes": nodes, "total": opt.total, "shown": shown, "capped": opt.cut}

func _look(q: Dictionary) -> Dictionary:
	var where := str(q.get("where", "auto"))
	if where == "auto":
		where = "game" if EditorInterface.is_playing_scene() else "editor"
	if where == "game":
		var g := await _ask_game_json("tiffany:look", {}, 10.0)
		g["where"] = "game"
		return g
	var root := _root()
	if root == null:
		return {"ok": false, "error": "No scene is open."}
	var l := AIView.look(root, AIView.make_view(root, false))
	l["ok"] = true
	l["where"] = "editor"
	return l

## New errors since the last time she asked (since "all": every one kept): the editor's (scripts, imports, her edits) and
## this run's of the game, each with file, line and the calling frames; a repeat is counted (n), not listed again. The
## game's prints come too when asked. clear false leaves them all to show again next time. _err_mark is the editor
## logger's last seq shown.
func _errors(q: Dictionary) -> Dictionary:
	var all := str(q.get("since", "last")) == "all"
	var want_prints := bool(q.get("prints", false))
	var out := {"ok": true, "playing": EditorInterface.is_playing_scene()}
	var ed: Array = _log.errors_after(0 if all else _err_mark) if _log != null and _log.has_method("errors_after") else []
	if ed.size() > 40:
		out["editor_older"] = ed.size() - 40
		ed = ed.slice(ed.size() - 40)
	if ed.size() > 0:
		out["editor"] = ed
	# the newest 60 errors and 40 prints, still in the order they happened
	var game: Array = _debug.log_after(0 if all else _debug.game_mark, true)
	var keep := []
	var errs := 0
	var prints := 0
	for i in range(game.size() - 1, -1, -1):
		var is_err: bool = game[i].has("type")
		if is_err:
			errs += 1
		else:
			prints += 1
		if (is_err and errs <= 60) or (not is_err and want_prints and prints <= 40):
			keep.push_front(game[i])
	if keep.size() > 0:
		out["game"] = keep
	if errs > 60:
		out["game_older"] = errs - 60
	if prints > 0 and not want_prints:
		out["prints"] = prints # how many there are, so she knows to ask with prints:true
	var dp: int = _debug.dropped.prints - (0 if all else _debug.dropped_mark.prints) + (maxi(0, prints - 40) if want_prints else 0)
	var de: int = _debug.dropped.errors - (0 if all else _debug.dropped_mark.errors)
	if dp > 0:
		out["prints_dropped"] = dp
	if de > 0:
		out["errors_dropped"] = de
	if _debug.paused():
		if bool(q.get("resume", false)) and _debug.resume():
			out["resumed"] = true
		else:
			out["stopped"] = "The debugger is holding the game stopped (at a script error, or a breakpoint), so it answers nothing else. Fix the script and godot_run again, or pass resume:true to let it go on."
	if bool(q.get("clear", true)):
		_err_mark = _log.last_seq() if _log != null and _log.has_method("last_seq") else 0
		_debug.game_mark = _debug.game_seq
		_debug.dropped_mark = _debug.dropped.duplicate()
	return out

## Does this script compile? Workstation Engine answers with the code editor's own checker (every error with line and
## column, and warnings); plain Godot falls back to compiling a copy and catching its errors (no warnings then), without
## them showing in godot_errors. Code given without a path is checked as the file that already has its class_name, so
## the name does not clash with itself.
func _check(q: Dictionary) -> Dictionary:
	var code := str(q.get("code", ""))
	var path := _res(str(q.path)) if str(q.get("path", "")) != "" else ""
	if code == "" and path != "":
		if not FileAccess.file_exists(path):
			return {"ok": false, "error": "No file " + path}
		code = FileAccess.get_file_as_string(path)
	if code == "":
		return {"ok": false, "error": "Give code or a path."}
	var named := RegEx.create_from_string("(?m)^class_name\\s+(\\w+)").search(code)
	if path == "":
		path = "res://__tiffany_check__.gd"
		if named != null:
			for c in ProjectSettings.get_global_class_list():
				if str(c.get("class", "")) == named.get_string(1):
					path = str(c.get("path", path))
	if path.get_extension().to_lower() != "gd":
		return {"ok": false, "error": "Only GDScript (.gd) files can be checked."}
	var ai := _ai()
	if ai != null and ai.has_method("check_script"):
		var r: Dictionary = ai.check_script(code, path)
		r.erase("functions")
		for f in ["errors", "warnings"]:
			if r.has(f) and r[f].is_empty():
				r.erase(f)
		return r
	# Plain Godot: compile a copy. Its class_name is dropped (keeping the line count), or it would clash with the real file.
	var src := code
	if named != null:
		src = RegEx.create_from_string("(?m)^class_name\\s+\\w+[ \\t]*").sub(code, "", true)
	var gd := GDScript.new()
	gd.source_code = src
	if _log != null:
		_log.catch(true)
	var e := gd.reload()
	var got: Array = _log.catch(false) if _log != null else []
	var errs := []
	for x in got:
		if str(x.get("type", "")) != "warning":
			var d := {"line": int(x.get("line", 0)), "message": str(x.get("message", ""))}
			if not errs.has(d):
				errs.append(d)
	if e != OK and errs.is_empty():
		errs.append({"message": "Godot could not compile it (error %d)." % e})
	var r := {"ok": e == OK, "checker": "plain Godot (errors only, no warnings)"}
	if errs.size() > 0:
		r["errors"] = errs
	return r

## The whole project at a glance, as compact text grouped by folder: every scene with its root node, every script with its
## class_name and extends, the other files (a folder of many as counts by extension), input actions, autoloads and the settings
## the project changed. Tiffany's own addon, .godot/ and .import/.uid side files are left out; other addons are a line each.
func _project(q: Dictionary) -> Dictionary:
	const WALK_MAX := 5000 # a huge project: stop walking and say so; the counts so far still help
	const LINES_MAX := 250 # scenes, scripts and resources described, one line each
	const FOLDER_LINES := 40 # described per folder, so one generated folder cannot use them all
	const NAMES_MAX := 150 # other file names listed in all; past that, folders are counted
	const FOLDER_NAMES := 12 # a folder with more other files than this is counted, not listed
	var all := bool(q.get("all", false))
	var folders := {}
	var walk := {"files": 0, "full": false}
	_list_files("res://", "res://", folders, walk, WALK_MAX)
	var rx := {
		"tool": RegEx.create_from_string("(?m)^@tool\\b"),
		"class": RegEx.create_from_string("(?m)^(?:@\\w+(?:\\([^)\\n]*\\))?\\s+)*class_name\\s+([A-Za-z_]\\w*)"),
		"extends": RegEx.create_from_string("(?m)^(?:@\\w+(?:\\([^)\\n]*\\))?\\s+)*(?:class_name\\s+\\w+\\s*(?:,\\s*\"[^\"]*\"\\s*)?)?extends\\s+(\"[^\"]*\"|'[^']*'|[A-Za-z_][\\w.]*)"),
		"attr": RegEx.create_from_string("(\\w+)=(\"(?:[^\"\\\\]|\\\\.)*\"|\\[[^\\]]*\\]|[^\\s\\]]+)"),
		"ext": RegEx.create_from_string("ExtResource\\(\\s*\"?([^\")\\s]+)\"?\\s*\\)"),
	}
	# Read every scene and resource header for its uid first, so uid:// paths (the main scene, ext_resources) resolve even before
	# the editor's first scan has registered them. Then describe them, small folders first: a huge one is likely generated.
	var info := {}
	var uids := {}
	var scenes := 0
	var scripts := 0
	var todo := []
	for key in folders:
		var k: String = key
		if typeof(folders[k]) != TYPE_ARRAY:
			continue
		var addon := k.begins_with("res://addons/") and k != "res://addons/"
		var here := []
		for nm in folders[k]:
			var e: String = str(nm).get_extension().to_lower()
			if e in ["tscn", "scn"]:
				scenes += 1
			elif e == "gd":
				scripts += 1
			if not addon and e in ["tscn", "scn", "gd", "tres"]:
				here.append(k + nm)
				var hf: FileAccess = FileAccess.open(k + nm, FileAccess.READ) if e in ["tscn", "tres"] else null
				if hf != null:
					var h := _project_attrs(hf.get_line(), rx)
					if h.has("uid"):
						uids[h["uid"]] = k + nm
		if not here.is_empty():
			todo.append(here)
	todo.sort_custom(func(a, b): return a.size() < b.size())
	var described := 0
	var undescribed := 0
	for here in todo:
		for i in here.size():
			var p: String = here[i]
			var e := p.get_extension().to_lower()
			if described >= LINES_MAX or i >= FOLDER_LINES:
				undescribed += 1
				continue
			described += 1
			if e == "gd":
				info[p] = _project_script(p, rx, uids)
			elif e == "scn":
				info[p] = "binary scene"
			else:
				info[p] = _project_text_res(p, rx, uids)
	var main := _project_path(str(ProjectSettings.get_setting("application/run/main_scene", "")), uids)
	# Shown in the first line already, or always written by Godot: not worth a line in the changed settings.
	var skip := ["application/config/name", "application/config/features", "application/run/main_scene", "display/window/size/viewport_width", "display/window/size/viewport_height", "rendering/renderer/rendering_method"]
	var acts := PackedStringArray()
	var ui_hidden := 0
	var autos := PackedStringArray()
	var auto_of := {}
	var changed := PackedStringArray()
	var more := 0
	for pr in ProjectSettings.get_property_list():
		var n: String = pr.name
		if n.begins_with("input/"):
			var act := n.substr(6)
			var s = ProjectSettings.get_setting(n)
			if typeof(s) != TYPE_DICTIONARY:
				continue
			var evs := _project_events(s)
			var note := ""
			if act.begins_with("ui_"):
				# Event objects differ by identity, so compare the built-in action with its default as text.
				var edited := ProjectSettings.property_can_revert(n) and _project_events(ProjectSettings.property_get_revert(n)) != evs
				if not edited and not all:
					ui_hidden += 1
					continue
				if edited:
					note = " (changed)"
			acts.append("  " + act + note + ": " + evs)
		elif n.begins_with("autoload/"):
			var al := n.substr(9)
			if al == "TiffanyGame":
				continue
			var raw := str(ProjectSettings.get_setting(n))
			var ap := _project_path(raw.trim_prefix("*"), uids)
			auto_of[ap] = al
			autos.append(al + " = " + ap + ("" if raw.begins_with("*") else " (no global name)"))
		elif n not in skip and n.contains("/") and not n.begins_with("_") and not n.begins_with("editor_plugins/") and not n.begins_with("editor/") and not n.begins_with("dotnet/") and (pr.usage & PROPERTY_USAGE_STORAGE) != 0:
			var v = ProjectSettings.get_setting(n)
			if ProjectSettings.property_can_revert(n) and not AIView.same(v, ProjectSettings.property_get_revert(n)):
				if changed.size() >= 60:
					more += 1
					continue
				var vv = AIView.val(v)
				changed.append("  " + n + " = " + (str(vv) if typeof(vv) == TYPE_STRING else JSON.stringify(vv)))
	var out := PackedStringArray()
	var head := "\"" + str(ProjectSettings.get_setting("application/config/name", "")) + "\": "
	if main == "":
		head += "no main scene"
	elif not main.begins_with("res://"):
		head += "main " + main + " (no such uid)"
	elif not FileAccess.file_exists(main):
		head += "main " + main + " (missing)"
	else:
		head += "main " + main
	head += ", %dx%d, %s. %d files: %d scenes, %d scripts." % [int(ProjectSettings.get_setting("display/window/size/viewport_width", 1152)), int(ProjectSettings.get_setting("display/window/size/viewport_height", 648)), str(ProjectSettings.get_setting("rendering/renderer/rendering_method", "")), walk.files, scenes, scripts]
	out.append(head)
	var enabled: PackedStringArray = ProjectSettings.get_setting("editor_plugins/enabled", PackedStringArray())
	var names_left := NAMES_MAX
	var counted := 0
	for key in folders:
		var k: String = key
		if typeof(folders[k]) != TYPE_ARRAY:
			out.append(k + ": ignored by Godot (.gdignore)")
			continue
		if k.begins_with("res://addons/") and k != "res://addons/":
			out.append(k + ": " + _project_addon(k, folders[k], enabled))
			continue
		var lines := PackedStringArray()
		var rest := []
		var ents := []
		var alike := {} # description -> names, so a generated run of the same thing is one line
		for nm in folders[k]:
			var p: String = k + nm
			if not info.has(p):
				rest.append(nm)
				continue
			var mark := ""
			if p == main:
				mark += " [main]"
			if auto_of.has(p):
				mark += " [autoload " + auto_of[p] + "]"
			ents.append([nm, info[p], mark])
			if mark == "":
				if not alike.has(info[p]):
					alike[info[p]] = []
				alike[info[p]].append(nm)
		for en in ents:
			var same: Array = alike.get(en[1], []) if en[2] == "" else []
			if same.size() < 4:
				lines.append("  " + en[0] + ": " + en[1] + en[2])
			elif same[0] == en[0]:
				lines.append("  %s … %s (%d files): %s" % [same[0], same[-1], same.size(), en[1]])
		var others := ""
		if not rest.is_empty():
			if rest.size() <= FOLDER_NAMES and rest.size() <= names_left:
				names_left -= rest.size()
				others = ", ".join(rest)
			else:
				counted += rest.size()
				others = _project_counts(rest)
		if lines.is_empty():
			out.append(k + ": " + others)
		elif lines.size() == 1 and others == "":
			out.append(k + lines[0].strip_edges())
		else:
			out.append(k)
			out.append_array(lines)
			if others != "":
				out.append("  other: " + others)
	if counted > 0:
		out.append("(capped: %d file names not listed; folders with over %d other files, or past %d names in all, are counted by extension)" % [counted, FOLDER_NAMES, NAMES_MAX])
	if undescribed > 0:
		out.append("(capped: %d scenes, scripts and resources not described, past %d in a folder or %d in all; they are with the other files)" % [undescribed, FOLDER_LINES, LINES_MAX])
	if walk.full:
		out.append("(capped: stopped after %d files; the project has more)" % WALK_MAX)
	out.append("Input actions" + (" (%d built-in ui_* unchanged; all:true lists them)" % ui_hidden if ui_hidden > 0 else "") + (":" if not acts.is_empty() else ": none of its own"))
	out.append_array(acts)
	out.append("Autoloads: " + ("; ".join(autos) if not autos.is_empty() else "none"))
	out.append("Settings changed" + (":" if not changed.is_empty() else ": none besides the above"))
	out.append_array(changed)
	if more > 0:
		out.append("  … %d more" % more)
	return {"ok": true, "text": "\n".join(out), "main_scene": main, "files": walk.files, "capped": counted > 0 or undescribed > 0 or bool(walk.full)}

## Walks the project for _project: file names by folder, in walk order. Each res://addons/<name>/ gathers its whole addon under
## one key (it is shown as one line). Leaves out hidden folders (.godot/), Tiffany's addon, .import/.uid side files and
## project.godot; a folder with .gdignore is noted, not walked, as Godot does.
func _list_files(dir: String, key: String, folders: Dictionary, walk: Dictionary, limit: int) -> void:
	var d := DirAccess.open(dir)
	if d == null:
		return
	var slash := dir if dir.ends_with("/") else dir + "/"
	if dir != "res://" and d.file_exists(".gdignore"):
		folders[slash] = "ignored"
		return
	d.include_hidden = false
	var files := Array(d.get_files())
	files.sort_custom(func(a, b): return a.naturalnocasecmp_to(b) < 0)
	for f in files:
		if f.begins_with(".") or f.get_extension() in ["import", "uid", "tmp"] or (slash == "res://" and f == "project.godot"):
			continue
		if walk.files >= limit:
			walk.full = true
			return
		if not folders.has(key):
			folders[key] = []
		folders[key].append(slash.trim_prefix(key) + f)
		walk.files += 1
	var subs := Array(d.get_directories())
	subs.sort_custom(func(a, b): return a.naturalnocasecmp_to(b) < 0)
	for sub in subs:
		var p: String = slash + sub
		if sub.begins_with(".") or p == "res://addons/tiffany_link":
			continue
		_list_files(p, key if key.begins_with("res://addons/") and key != "res://addons/" else p + "/", folders, walk, limit)
		if walk.full:
			return

## One line about a script for _project: @tool, class_name, what it extends (a path extends is made a res:// path) and its length.
func _project_script(path: String, rx: Dictionary, uids: Dictionary) -> String:
	var text := FileAccess.get_file_as_string(path)
	var head := text.left(6000)
	var parts := PackedStringArray()
	if rx["tool"].search(head) != null:
		parts.append("@tool")
	var cn: RegExMatch = rx["class"].search(head)
	if cn != null:
		parts.append("class " + cn.get_string(1))
	var ex: RegExMatch = rx["extends"].search(head)
	var base := "RefCounted"
	if ex != null:
		base = ex.get_string(1)
		if base.begins_with("\"") or base.begins_with("'"):
			base = _project_path(base.substr(1, base.length() - 2), uids)
			if not base.begins_with("res://") and not base.begins_with("uid://"):
				base = path.get_base_dir().path_join(base).simplify_path()
	parts.append("extends " + base)
	var n := text.count("\n") + (0 if text == "" or text.ends_with("\n") else 1)
	return " ".join(parts) + ", %d line%s" % [n, "" if n == 1 else "s"]

## One line about a text scene (its root's name and type, or the scene it instances, the root's script and how many nodes) or a
## text resource (its type and script class). Read line by line so a big scene costs little.
func _project_text_res(path: String, rx: Dictionary, uids: Dictionary) -> String:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return "unreadable"
	var ext := {}
	var root := {}
	var root_script := ""
	var nodes := 0
	var in_root := false
	var n := 0
	while not f.eof_reached() and n < 200000:
		var l := f.get_line().strip_edges(false, true)
		n += 1
		if n == 1 and l.begins_with("[gd_"):
			var h := _project_attrs(l, rx)
			if l.begins_with("[gd_resource"):
				return str(h.get("type", "Resource")) + (" (class " + str(h["script_class"]) + ")" if h.has("script_class") else "")
			continue
		if not l.begins_with("["):
			if in_root and l.begins_with("script = "):
				var m: RegExMatch = rx["ext"].search(l)
				root_script = str(ext.get(m.get_string(1), "?")) if m != null else "built-in"
			continue
		in_root = false
		if l.begins_with("[ext_resource "):
			var a := _project_attrs(l, rx)
			# Godot loads by uid when the uid is known, else by path.
			var up := _project_path(str(a.get("uid", "")), uids)
			ext[str(a.get("id", ""))] = up if up.begins_with("res://") else str(a.get("path", "?"))
		elif l.begins_with("[node "):
			nodes += 1
			if nodes == 1:
				root = _project_attrs(l, rx)
				in_root = true
	var s := str(root.get("name", "?"))
	if root.has("type"):
		s += " (" + str(root["type"]) + ")"
	elif root.has("instance"):
		var m: RegExMatch = rx["ext"].search(str(root["instance"]))
		s += " (instance of " + (str(ext.get(m.get_string(1), "?")) if m != null else "?") + ")"
	if root_script != "":
		s += ", script " + root_script
	return s + ", %d node%s%s" % [nodes, "" if nodes == 1 else "s", "+" if not f.eof_reached() else ""]

## The attributes of a scene or resource file's [header] line, quotes removed.
func _project_attrs(line: String, rx: Dictionary) -> Dictionary:
	var a := {}
	for m in rx["attr"].search_all(line):
		var v: String = m.get_string(2)
		if v.begins_with("\"") and v.length() >= 2:
			v = v.substr(1, v.length() - 2).c_unescape()
		a[m.get_string(1)] = v
	return a

## A uid:// path as its res:// file: the editor's uid table first, else uids read from file headers; any other path as it is.
func _project_path(p: String, uids: Dictionary) -> String:
	if not p.begins_with("uid://"):
		return p
	var id := ResourceUID.text_to_id(p)
	if id != ResourceUID.INVALID_ID and ResourceUID.has_id(id):
		return ResourceUID.get_id_path(id)
	return str(uids.get(p, p))

## An input action's events, short: "Space | Ctrl+F | Left Mouse Button | Joypad button 0 (Bottom Action) | Joypad axis 0 - (Left Stick X-Axis)".
func _project_events(s) -> String:
	if typeof(s) != TYPE_DICTIONARY:
		return "?"
	var evs: Array = s.get("events", [])
	if evs.is_empty():
		return "no events"
	var t := " | ".join(evs.map(_project_event))
	var dz := float(s.get("deadzone", 0.2))
	if evs.any(func(ev): return ev is InputEventJoypadMotion) and not is_equal_approx(dz, 0.2) and not is_equal_approx(dz, 0.5):
		t += " (deadzone %s)" % AIView.r3(dz)
	return t

func _project_event(ev) -> String:
	if not (ev is InputEvent):
		return str(ev)
	var t: String = ev.as_text()
	# Godot names every brand's button ("Bottom Action, Sony Cross, Xbox A, Nintendo B"); the first, generic name is enough.
	var first := ""
	var m := RegEx.create_from_string("\\(([^,)]+)").search(t)
	if m != null:
		first = " (" + m.get_string(1) + ")"
	if ev is InputEventKey:
		t = t.replace(" - Physical", "").replace(" (Physical)", "").replace(" - Unicode", "")
	elif ev is InputEventJoypadButton:
		t = "Joypad button %d%s" % [ev.button_index, first]
	elif ev is InputEventJoypadMotion:
		t = "Joypad axis %d %s%s" % [ev.axis, "+" if ev.axis_value >= 0 else "-", first]
	if ev.device >= 0:
		t += " (device %d)" % ev.device
	return t

## "420 files (400 txt, 20 json)": a folder too big to list, by extension, most first.
func _project_counts(names: Array) -> String:
	var by := {}
	for nm in names:
		var e: String = str(nm).get_extension().to_lower()
		by[e if e != "" else "no extension"] = by.get(e if e != "" else "no extension", 0) + 1
	var ks := by.keys()
	ks.sort_custom(func(a, b): return by[a] > by[b])
	var parts := PackedStringArray()
	for e in ks.slice(0, 8):
		parts.append("%d %s" % [by[e], e])
	if ks.size() > 8:
		parts.append("…")
	return "%d file%s (%s)" % [names.size(), "" if names.size() == 1 else "s", ", ".join(parts)]

## One line about an addon other than Tiffany's: its name, whether it is enabled, its files by extension and its global classes.
func _project_addon(key: String, names: Array, enabled: PackedStringArray) -> String:
	var s := "addon"
	if FileAccess.file_exists(key + "plugin.cfg"):
		var cf := ConfigFile.new()
		if cf.load(key + "plugin.cfg") == OK:
			s += " \"" + str(cf.get_value("plugin", "name", key.get_base_dir().get_file())) + "\""
		s += " (enabled)" if (key + "plugin.cfg") in enabled else " (not enabled)"
	s += ", " + _project_counts(names)
	var cls := PackedStringArray()
	for g in ProjectSettings.get_global_class_list():
		if str(g.path).begins_with(key):
			cls.append(str(g["class"]))
	if not cls.is_empty():
		s += ", classes " + ", ".join(cls.slice(0, 12)) + (" …" if cls.size() > 12 else "")
	return s

## A class as the engine describes it: Workstation Engine gives the class reference's own words; plain Godot gives names and
## types from ClassDB. Project scripts (class_name, or a res:// path) are described from the script. A name that is not a class
## (lerp, randf_range, PI, Key) is looked up among GDScript's global functions, constants and enums. Listings stay short, one
## line a member; member gives that member's full text; inherited:true adds what the class inherits, as names only.
func _api(q: Dictionary) -> Dictionary:
	var cls := str(q.get("class", "")).strip_edges().trim_suffix("()")
	var member := str(q.get("member", "")).strip_edges().trim_suffix("()")
	var inherited := bool(q.get("inherited", false))
	if cls == "":
		return {"ok": false, "error": "Give a class name (e.g. CharacterBody2D), a script's class_name or res:// path, or a global function like lerp."}
	## "Node2D.position" asks for a member
	if member == "" and "." in cls and not cls.begins_with("res://"):
		member = cls.get_slice(".", 1)
		cls = cls.get_slice(".", 0)
	var ai := _ai()
	if ai != null and not ai.has_method("class_doc"):
		ai = null
	if ai != null:
		## the class reference is built a few seconds after the editor starts
		var until := Time.get_ticks_msec() + 20000
		while not ai.docs_ready() and Time.get_ticks_msec() < until:
			await get_tree().create_timer(0.25).timeout
		if not ai.docs_ready():
			ai = null
	var r := _api_script(cls, member, inherited, ai)
	if r.is_empty():
		var cn := _api_find(cls, ai)
		r = _api_class(cn, member, inherited, ai) if cn != "" else _api_global(cls, ai)
	if r.is_empty():
		r = {"ok": false, "error": "No class, script class or global function called " + cls + ".", "did_you_mean": _api_near(cls, ai)}
		if ai == null and _api_types().has(cls):
			r["error"] = cls + " is a built-in type; plain Godot cannot describe its members (Workstation Engine's docs can)."
			r.erase("did_you_mean")
		if ai == null:
			r["note"] = "Global functions and constants (lerp, PI) are only described by Workstation Engine's docs."
	return r

## The class's exact name, forgiving its case; "" when there is none.
func _api_find(cls: String, ai: Object) -> String:
	if ClassDB.class_exists(cls) or (ai != null and not ai.class_doc(cls).is_empty()):
		return cls
	var low := cls.to_lower()
	var names := Array(ClassDB.get_class_list()) + _api_types()
	if ai != null:
		names += Array(ai.find_classes(cls, 40))
	for n in names:
		if str(n).to_lower() == low and (ClassDB.class_exists(str(n)) or (ai != null and not ai.class_doc(str(n)).is_empty())):
			return str(n)
	return ""

## Built-in value types (Vector2, Color, Array...): in the docs but not in ClassDB.
func _api_types() -> Array:
	var out := []
	for i in TYPE_MAX:
		out.append(type_string(i))
	return out

func _api_class(cn: String, member: String, inherited: bool, ai: Object) -> Dictionary:
	var d: Dictionary = ai.class_doc(cn) if ai != null else {}
	if d.is_empty():
		return _api_classdb(cn, member, inherited)
	if member != "":
		return _api_member(cn, member, ai, true)
	var out := {"ok": true, "name": cn, "brief": _api_text(str(d.get("brief", "")))}
	var chain := _api_chain(cn, ai)
	if chain != "":
		out["inherits"] = chain
	var about := _api_cut(_api_text(str(d.get("description", ""))), 600)
	if about != "" and about != out["brief"]:
		out["description"] = about
	_api_put(out, "properties", d.get("properties", []).map(func(p): return _api_prop(p)))
	_api_put(out, "methods", d.get("methods", []).map(func(x): return str(x.sig)))
	_api_put(out, "signals", d.get("signals", []).map(func(x): return str(x.sig)))
	_api_consts(out, d.get("constants", []))
	if inherited and str(d.get("inherits", "")) != "":
		out["inherited"] = _api_ancestors(str(d.inherits), ai)
	out["more"] = "member:\"name\" gives one member in full" + ("" if inherited else "; inherited:true adds what it inherits")
	return out

func _api_put(out: Dictionary, key: String, list: Array) -> void:
	if list.size() > 0:
		out[key] = list

func _api_prop(p: Dictionary) -> String:
	return str(p.name) + ": " + str(p.type) + (" = " + str(p.default) if p.has("default") else "")

## "CharacterBody2D < PhysicsBody2D < ... < Object"
func _api_chain(cn: String, ai: Object) -> String:
	var out := [cn]
	var n := _api_parent(cn, ai)
	while n != "" and out.size() < 32:
		out.append(n)
		n = _api_parent(n, ai)
	return " < ".join(out) if out.size() > 1 else ""

func _api_parent(n: String, ai: Object) -> String:
	if ClassDB.class_exists(n):
		return str(ClassDB.get_parent_class(n))
	return str(ai.class_doc(n).get("inherits", "")) if ai != null else ""

## Constants grouped by enum, one line each and capped, so a long enum (Key, Error) does not swamp the answer.
func _api_consts(out: Dictionary, items: Array) -> void:
	var groups := {}
	for k in items:
		var n := str(k.name)
		var e := n.get_slice(".", 0) if "." in n else ""
		if not groups.has(e):
			groups[e] = []
		groups[e].append(n.get_slice(".", 1) if e != "" else n)
		groups[e][-1] += "=" + str(k.value)
	var enums := {}
	for e in groups:
		var line := " ".join(groups[e])
		if line.length() > 600:
			var cut := line.substr(0, 600)
			cut = cut.substr(0, cut.rfind(" "))
			line = cut + " ... +%d more (member:\"%s\")" % [groups[e].size() - cut.split(" ").size(), e if e != "" else "NAME"]
		if e == "":
			out["constants"] = line
		else:
			enums[e] = line
	if enums.size() > 0:
		out["enums"] = enums

## One member, or several when they share the name (or contain it), searched through everything the class inherits.
func _api_member(cn: String, member: String, ai: Object, hints: bool) -> Dictionary:
	var d: Dictionary = ai.class_doc(cn, member, false)
	var m := member.to_lower()
	var exact := []
	var near := []
	for p in d.get("properties", []):
		var it := {"kind": "property", "name": str(p.name), "type": str(p.type), "from": str(p.get("from", cn)), "about": _api_text(str(p.get("about", "")))}
		if p.has("default"):
			it["default"] = str(p.default)
		_api_sort(it, str(p.name), m, exact, near)
	for x in d.get("methods", []):
		_api_sort({"kind": "method", "sig": str(x.sig), "from": str(x.get("from", cn)), "about": _api_text(str(x.get("about", "")))}, str(x.sig).get_slice("(", 0), m, exact, near)
	for x in d.get("signals", []):
		_api_sort({"kind": "signal", "sig": str(x.sig), "about": _api_text(str(x.get("about", "")))}, str(x.sig).get_slice("(", 0), m, exact, near)
	for x in d.get("constants", []):
		var n := str(x.name)
		var it := {"kind": "constant", "name": n, "value": str(x.value), "about": _api_text(str(x.get("about", "")))}
		if "." in n and n.get_slice(".", 0).to_lower() == m:
			exact.append(it)
		else:
			_api_sort(it, n.get_slice(".", n.get_slice_count(".") - 1), m, exact, near)
	for it in exact + near:
		if it.get("from", "") == cn:
			it.erase("from")
		if it["about"] == "":
			it.erase("about")
	if exact.size() > 1 and exact.all(func(it): return it.kind == "constant"):
		## an enum asked for by name comes back as its values
		var long := exact.size() > 20
		return {"ok": true, "class": cn, "enum": exact[0].name.get_slice(".", 0), "values": exact.map(func(it): return it.name.get_slice(".", 1) + "=" + it.value + ("" if long or not it.has("about") else ": " + _api_cut(it.about, 140)))}
	if exact.size() == 1:
		exact[0]["ok"] = true
		exact[0]["class"] = cn
		return exact[0]
	if exact.size() > 1:
		return {"ok": true, "class": cn, "members": exact}
	if near.size() > 0 and near.size() <= 3:
		return {"ok": true, "class": cn, "matches": near, "note": "Nothing is called exactly " + member + "; these contain it."}
	if near.size() > 0:
		var lines := near.slice(0, 30).map(func(it): return str(it.get("sig", it.get("name", ""))) + (" (" + it.from + ")" if it.has("from") else "") + (": " + _api_cut(it.about, 90) if it.has("about") else ""))
		var r := {"ok": true, "class": cn, "matches": lines, "note": "Nothing is called exactly " + member + "; these contain it. Ask for one by its full name for the whole text."}
		if near.size() > 30:
			r["more"] = near.size() - 30
		return r
	var r := {"ok": false, "error": cn + " has no member " + member + " (what it inherits was searched too)."}
	if hints:
		var all: Dictionary = ai.class_doc(cn, "", true)
		var pool: Array = all.get("properties", []).map(func(p): return str(p.name)) + all.get("methods", []).map(func(x): return str(x.sig).get_slice("(", 0)) + all.get("signals", []).map(func(x): return str(x.sig).get_slice("(", 0))
		r["did_you_mean"] = _api_near(member, ai, pool)
		if not cn.begins_with("@"):
			var g := _api_global(member, ai)
			if not g.is_empty():
				r["global"] = member + " is a global function or constant, not a member: " + str(g.get("sig", g.get("name", "")))
	return r

func _api_sort(it: Dictionary, key: String, m: String, exact: Array, near: Array) -> void:
	if key.to_lower() == m:
		exact.append(it)
	elif m in key.to_lower():
		near.append(it)

## lerp, randf_range, PI, Key...: GDScript's globals live in the docs' @GlobalScope and @GDScript pages.
func _api_global(n: String, ai: Object) -> Dictionary:
	if ai == null:
		return {}
	for g in ["@GlobalScope", "@GDScript"]:
		var r := _api_member(g, n, ai, false)
		if r.get("ok", false) and not r.has("matches"):
			r.erase("class")
			r["global"] = g
			return r
	return {}

## Names that look like the one asked for: classes, value types, script classes and global functions.
func _api_near(word: String, ai: Object, pool: Array = []) -> Array:
	var w := word.to_lower()
	if pool.is_empty():
		pool = Array(ClassDB.get_class_list()) + _api_types() + ProjectSettings.get_global_class_list().map(func(g): return str(g["class"]))
		if ai != null:
			pool += Array(ai.find_classes(word, 20))
			for g in ["@GlobalScope", "@GDScript"]:
				pool += ai.class_doc(g).get("methods", []).map(func(x): return str(x.sig).get_slice("(", 0))
	var scored := []
	var seen := {}
	for p in pool:
		var s := str(p)
		if seen.has(s):
			continue
		seen[s] = true
		var score := w.similarity(s.to_lower()) + (0.4 if w.length() >= 3 and w in s.to_lower() else 0.0)
		if score > 0.35:
			scored.append([score, s])
	scored.sort_custom(func(a, b): return a[0] > b[0])
	return scored.slice(0, 8).map(func(x): return x[1])

## What a class inherits, nearest first, as names only within a budget; ancestors past it are only counted.
func _api_ancestors(start: String, ai: Object) -> Array:
	var out := []
	var budget := 8000
	var n := start
	while n != "" and out.size() < 32:
		var props := []
		var methods := []
		var signals := []
		var parent := ""
		var d: Dictionary = ai.class_doc(n) if ai != null else {}
		if not d.is_empty():
			props = d.get("properties", []).map(func(p): return str(p.name))
			methods = d.get("methods", []).map(func(x): return str(x.sig).get_slice("(", 0))
			signals = d.get("signals", []).map(func(x): return str(x.sig).get_slice("(", 0))
			parent = str(d.get("inherits", ""))
		elif ClassDB.class_exists(n):
			var skip := _api_accessors(n, true)
			props = ClassDB.class_get_property_list(n, true).filter(func(p): return _api_real(p)).map(func(p): return str(p.name))
			methods = ClassDB.class_get_method_list(n, true).filter(func(x): return _api_public(x) and not skip.has(str(x.name))).map(func(x): return str(x.name))
			props.sort()
			methods.sort()
			signals = ClassDB.class_get_signal_list(n, true).map(func(x): return str(x.name))
			parent = str(ClassDB.get_parent_class(n))
		else:
			break
		var e := {"class": n}
		if props.size() > 0:
			e["properties"] = ", ".join(props)
		if methods.size() > 0:
			e["methods"] = ", ".join(methods)
		if signals.size() > 0:
			e["signals"] = ", ".join(signals)
		var size := JSON.stringify(e).length()
		if size > budget:
			e = {"class": n, "summary": "%d properties, %d methods, %d signals: ask godot_api on %s" % [props.size(), methods.size(), signals.size(), n]}
			budget = 0
		else:
			budget -= size
		out.append(e)
		n = parent
	return out

## A real property, not an inspector group or category heading.
func _api_real(p: Dictionary) -> bool:
	return (int(p.usage) & (PROPERTY_USAGE_GROUP | PROPERTY_USAGE_SUBGROUP | PROPERTY_USAGE_CATEGORY)) == 0

func _api_accessors(cn: String, own: bool) -> Dictionary:
	var out := {}
	for p in ClassDB.class_get_property_list(cn, own):
		for pre in ["set_", "get_", "is_"]:
			out[pre + str(p.name)] = true
	return out

func _api_public(x: Dictionary) -> bool:
	return not str(x.name).begins_with("_") or (int(x.get("flags", 0)) & METHOD_FLAG_VIRTUAL) != 0

## A property's or argument's type as GDScript writes it.
func _api_type(i: Dictionary) -> String:
	if str(i.get("class_name", "")) != "":
		return str(i.class_name)
	var t := int(i.get("type", TYPE_NIL))
	var hs := str(i.get("hint_string", ""))
	if t == TYPE_NIL:
		return "Variant" if (int(i.get("usage", 0)) & PROPERTY_USAGE_NIL_IS_VARIANT) != 0 else ""
	if t == TYPE_OBJECT:
		return hs if hs != "" else "Object"
	if t == TYPE_ARRAY and int(i.get("hint", 0)) == PROPERTY_HINT_ARRAY_TYPE and hs != "":
		return "Array[" + hs + "]"
	return type_string(t)

func _api_sig(x: Dictionary, ret := true) -> String:
	var args := []
	var defs: Array = x.get("default_args", [])
	var first: int = x.args.size() - defs.size()
	for i in x.args.size():
		var a: Dictionary = x.args[i]
		var t := _api_type(a)
		args.append(str(a.name) + (": " + t if t != "" else "") + (" = " + _api_cut(var_to_str(defs[i - first]), 40) if i >= first else ""))
	var r := ""
	if ret:
		var t := _api_type(x.get("return", {}))
		r = " -> " + (t if t != "" else "void")
	return str(x.name) + "(" + ", ".join(args) + ")" + r

## Plain Godot gives a script no class reference to read: names, types and defaults come from ClassDB.
func _api_classdb(cn: String, member: String, inherited: bool) -> Dictionary:
	var m := member.to_lower()
	var own := member == ""
	var items := []
	## a property's set_/get_ methods are left out of a listing: the property says it already
	var skip := _api_accessors(cn, own) if own else {}
	for p in ClassDB.class_get_property_list(cn, own):
		if _api_real(p):
			var dv = ClassDB.class_get_property_default_value(cn, p.name)
			items.append({"kind": "property", "key": str(p.name), "line": str(p.name) + ": " + _api_type(p) + (" = " + _api_cut(var_to_str(dv), 60) if dv != null else "")})
	for x in ClassDB.class_get_method_list(cn, own):
		if _api_public(x) and not skip.has(str(x.name)):
			items.append({"kind": "method", "key": str(x.name), "line": _api_sig(x)})
	items.sort_custom(func(a, b): return a.key < b.key)
	for x in ClassDB.class_get_signal_list(cn, own):
		items.append({"kind": "signal", "key": str(x.name), "line": _api_sig(x, false)})
	var consts := []
	var c := cn
	while c != "":
		var in_enum := {}
		for e in ClassDB.class_get_enum_list(c, true):
			for k in ClassDB.class_get_enum_constants(c, e, true):
				in_enum[k] = true
				consts.append({"name": e + "." + k, "value": ClassDB.class_get_integer_constant(c, k), "enum": e})
		for k in ClassDB.class_get_integer_constant_list(c, true):
			if not in_enum.has(k):
				consts.append({"name": k, "value": ClassDB.class_get_integer_constant(c, k), "enum": ""})
		c = "" if own else str(ClassDB.get_parent_class(c))
	var note := "Plain Godot: names, types and defaults only (Workstation Engine adds the docs' descriptions)."
	if member == "":
		var out := {"ok": true, "name": cn, "from_docs": false, "note": note}
		var chain := _api_chain(cn, null)
		if chain != "":
			out["inherits"] = chain
		for pair in [["property", "properties"], ["method", "methods"], ["signal", "signals"]]:
			_api_put(out, pair[1], items.filter(func(it): return it.kind == pair[0]).map(func(it): return it.line))
		_api_consts(out, consts)
		if inherited and ClassDB.get_parent_class(cn) != "":
			out["inherited"] = _api_ancestors(str(ClassDB.get_parent_class(cn)), null)
		return out
	var exact := items.filter(func(it): return it.key.to_lower() == m)
	var hits := exact if exact.size() > 0 else items.filter(func(it): return m in it.key.to_lower())
	var cs := consts.filter(func(k): return k.name.get_slice(".", k.name.get_slice_count(".") - 1).to_lower() == m or k.enum.to_lower() == m)
	if hits.is_empty() and cs.is_empty():
		return {"ok": false, "error": cn + " has no member " + member + " (what it inherits was searched too).", "did_you_mean": _api_near(member, null, items.map(func(it): return it.key)), "from_docs": false}
	var out := {"ok": true, "class": cn, "from_docs": false, "note": note}
	_api_put(out, "members", hits.slice(0, 30).map(func(it): return it.line + _api_owner(cn, it.key, it.kind)))
	_api_put(out, "constants", cs.slice(0, 60).map(func(k): return k.name + "=" + str(k.value)))
	return out

## " (from Node2D)" when an ancestor declares the member.
func _api_owner(cls: String, n: String, kind: String) -> String:
	var c := cls
	while true:
		var p := str(ClassDB.get_parent_class(c))
		if p == "" or not _api_has(p, n, kind):
			break
		c = p
	return "" if c == cls else " (from " + c + ")"

func _api_has(c: String, n: String, kind: String) -> bool:
	if kind == "method":
		return ClassDB.class_has_method(c, n)
	if kind == "signal":
		return ClassDB.class_has_signal(c, n)
	return ClassDB.class_get_property_list(c).any(func(p): return str(p.name) == n)

## A project script (class_name, or a res:// path), read from the script itself, with its ## doc comments when the editor has them.
func _api_script(cls: String, member: String, inherited: bool, ai: Object) -> Dictionary:
	var path := cls if cls.begins_with("res://") else ""
	var cn := cls
	if path == "":
		var classes := ProjectSettings.get_global_class_list()
		for g in classes:
			if str(g["class"]) == cls:
				path = str(g.path)
		for g in classes:
			if path == "" and str(g["class"]).to_lower() == cls.to_lower():
				path = str(g.path)
				cn = str(g["class"])
		if path == "":
			## a script written a moment ago joins the class list only when the editor's file scan catches up
			var found := _api_scan("res://", cls.to_lower(), [0])
			if found.size() == 2:
				path = found[0]
				cn = found[1]
	if path == "":
		return {}
	if not ResourceLoader.exists(path):
		return {"ok": false, "error": "No script at " + path + "."}
	var s = load(path)
	if not (s is Script):
		return {"ok": false, "error": path + " is not a script."}
	if cls.begins_with("res://") and str(s.get_global_name()) != "":
		cn = str(s.get_global_name())
	var native := str(s.get_instance_base_type())
	var base: Script = s.get_base_script()
	var ext := native
	if base != null:
		ext = str(base.get_global_name()) if str(base.get_global_name()) != "" else base.resource_path
	## the editor keeps a script's ## doc comments under its class_name, or its quoted path
	var docs: Dictionary = {}
	if ai != null:
		docs = ai.class_doc(cn) if cn != cls or not cls.begins_with("res://") else {}
		if docs.is_empty() or str(docs.get("name", "")) != cn:
			docs = ai.class_doc("\"" + path + "\"")
	var abouts := {}
	for k in ["properties", "methods", "signals", "constants"]:
		for x in docs.get(k, []):
			var n := str(x.get("name", str(x.get("sig", "")).get_slice("(", 0)))
			if str(x.get("about", "")) != "":
				abouts[n] = _api_text(str(x.about))
	## the editor documents a new script a moment after it is saved, so the source's own ## comments fill any gap
	var own := _api_comments(str(s.source_code) if "source_code" in s else "")
	for k in own:
		if k != "" and not abouts.has(k):
			abouts[k] = _api_text(own[k])
	if str(docs.get("brief", "")) == "" and own.has(""):
		docs = {"brief": own[""][0], "description": own[""][1]}
	var items := []
	for p in s.get_script_property_list():
		if (p.usage & PROPERTY_USAGE_SCRIPT_VARIABLE) == 0:
			continue
		var t := _api_type(p)
		var dv = s.get_property_default_value(p.name)
		items.append({"kind": "property", "key": str(p.name), "line": ("@export " if (p.usage & PROPERTY_USAGE_EDITOR) != 0 else "") + str(p.name) + (": " + t if t != "" else "") + (" = " + _api_cut(var_to_str(dv), 60) if dv != null else "")})
	var seen := {}
	for x in s.get_script_method_list():
		if str(x.name).begins_with("@") or seen.has(str(x.name)):
			continue
		seen[str(x.name)] = true
		items.append({"kind": "method", "key": str(x.name), "line": _api_sig(x)})
	for x in s.get_script_signal_list():
		items.append({"kind": "signal", "key": str(x.name), "line": _api_sig(x, false)})
	var consts: Dictionary = s.get_script_constant_map()
	for k in consts:
		var v = consts[k]
		var shown: String = ("script " + v.resource_path) if v is Script else (v.get_class() + " " + v.resource_path) if v is Resource else _api_cut(var_to_str(v).replace("\n", " "), 80)
		if v is Dictionary and v.size() > 0 and v.values().all(func(x): return typeof(x) == TYPE_INT):
			## an enum, in its own order
			var ks: Array = v.keys()
			ks.sort_custom(func(a, b): return v[a] < v[b])
			shown = "enum { " + ", ".join(ks.map(func(e): return str(e) + "=" + str(v[e]))) + " }"
		items.append({"kind": "constant", "key": str(k), "line": str(k) + " = " + shown})
	var m := member.to_lower()
	if member == "":
		var out := {"ok": true, "name": cn, "script": path, "extends": ext}
		if native != ext:
			out["engine_base"] = native
		if str(docs.get("brief", "")) != "":
			out["brief"] = _api_text(str(docs.brief))
		if str(docs.get("description", "")) != "":
			out["description"] = _api_cut(_api_text(str(docs.description)), 600)
		for pair in [["property", "properties"], ["method", "methods"], ["signal", "signals"], ["constant", "constants"]]:
			_api_put(out, pair[1], items.filter(func(it): return it.kind == pair[0]).map(func(it): return it.line))
		if inherited and native != "":
			out["inherited"] = _api_ancestors(native, ai)
		out["more"] = "member:\"name\" gives one member with its doc comment; engine members of " + native + " work too"
		return out
	var exact := items.filter(func(it): return it.key.to_lower() == m)
	var hits := exact if exact.size() > 0 else items.filter(func(it): return m in it.key.to_lower())
	if exact.is_empty() and native != "":
		## not the script's own: maybe the engine class it extends (move_and_slide on a player script)
		var r := _api_class(native, member, false, ai)
		if r.get("ok", false) and not r.has("matches"):
			r["class"] = cn
			r["from"] = r.get("from", native)
			return r
		if hits.is_empty():
			var near := _api_near(member, ai, items.map(func(it): return it.key))
			return {"ok": false, "error": cn + " (" + path + ") has no member " + member + ", nor does " + native + ".", "did_you_mean": near + Array(r.get("did_you_mean", [])).filter(func(x): return not x in near).slice(0, maxi(0, 8 - near.size()))}
	if hits.is_empty():
		return {"ok": false, "error": cn + " (" + path + ") has no member " + member + ".", "did_you_mean": _api_near(member, ai, items.map(func(it): return it.key))}
	var found := hits.slice(0, 30).map(func(it): return {"kind": it.kind, "line": it.line, "about": abouts.get(it.key, "")})
	for f in found:
		if f.about == "":
			f.erase("about")
	if found.size() == 1:
		var one: Dictionary = found[0]
		one["ok"] = true
		one["class"] = cn
		one["script"] = path
		return one
	return {"ok": true, "class": cn, "script": path, "members": found}

## A script's ## doc comments by what they document: "" is the class's [brief, description], else member name -> text.
func _api_comments(src: String) -> Dictionary:
	var out := {}
	var block := []
	var decl := RegEx.create_from_string("^(?:@\\w+(?:\\([^)]*\\))?\\s+)*(?:static\\s+)?(class_name|extends|var|const|signal|func|enum)\\s+(\\w+|\"[^\"]*\")")
	for l in src.split("\n"):
		var t := l.strip_edges()
		if t.begins_with("##"):
			block.append(t.substr(2).strip_edges())
			continue
		## an annotation on its own line (@export, @onready) keeps the comment above it attached
		if t.begins_with("@") and not " " in t:
			continue
		var m := decl.search(t)
		if m != null and block.size() > 0:
			var kind := m.get_string(1)
			if kind == "class_name" or kind == "extends":
				if not out.has(""):
					var lines := block.filter(func(x): return not str(x).begins_with("@"))
					var gap := lines.find("")
					out[""] = [" ".join(lines.slice(0, gap if gap >= 0 else lines.size())).strip_edges(), " ".join(lines.slice(gap + 1) if gap >= 0 else []).strip_edges()]
			else:
				out[m.get_string(2)] = " ".join(block).strip_edges()
		block.clear()
	return out

## [path, class_name] of the project script declaring that class_name (lower case), read from the files themselves.
func _api_scan(dir: String, low: String, seen: Array) -> Array:
	var d := DirAccess.open(dir)
	if d == null:
		return []
	var rx := RegEx.create_from_string("(?m)^class_name\\s+(\\w+)")
	for f in d.get_files():
		seen[0] += 1
		if f.get_extension() != "gd" or seen[0] > 3000:
			continue
		var m := rx.search(FileAccess.get_file_as_string(dir.path_join(f)).left(4000))
		if m != null and m.get_string(1).to_lower() == low:
			return [dir.path_join(f), m.get_string(1)]
	for sub in d.get_directories():
		if not sub.begins_with(".") and dir.path_join(sub) != "res://addons/tiffany_link":
			var r := _api_scan(dir.path_join(sub), low, seen)
			if r.size() == 2:
				return r
	return []

## The docs' BBCode as plain text: [member x] -> x, [method y] -> y(), [code]z[/code] -> `z`, [b] and the like dropped.
func _api_text(t: String) -> String:
	if not "[" in t:
		return t
	## only the GDScript version of a code sample is kept
	t = RegEx.create_from_string("(?s)\\[csharp[^\\]]*\\].*?\\[/csharp\\]").sub(t, "", true)
	t = RegEx.create_from_string("(?s)\\[gdscript[^\\]]*\\](.*?)\\[/gdscript\\]").sub(t, "[codeblock]$1[/codeblock]", true)
	t = t.replace("[codeblocks]", "").replace("[/codeblocks]", "")
	## code is set aside so the tag clean-up below cannot touch it
	var code := []
	var out := ""
	var at := 0
	for m in RegEx.create_from_string("(?s)\\[(code|codeblock)(?:\\s[^\\]]*)?\\](.*?)\\[/\\1\\]").search_all(t):
		out += t.substr(at, m.get_start() - at) + "\u0001%d\u0001" % code.size()
		code.append("`" + m.get_string(2).strip_edges().replace("[lb]", "[").replace("[rb]", "]") + "`")
		at = m.get_end()
	t = out + t.substr(at)
	t = RegEx.create_from_string("(?s)\\[url=[^\\]]*\\](.*?)\\[/url\\]").sub(t, "$1", true)
	t = RegEx.create_from_string("(?s)\\[img[^\\]]*\\].*?\\[/img\\]").sub(t, "", true)
	t = RegEx.create_from_string("\\[method ([^\\]\\s]+)\\]").sub(t, "$1()", true)
	t = RegEx.create_from_string("\\[(?:member|signal|constant|enum|param|theme_item|annotation|constructor|operator) ([^\\]]+)\\]").sub(t, "$1", true)
	t = RegEx.create_from_string("\\[br\\]").sub(t, " ", true)
	t = RegEx.create_from_string("\\[/?(?:b|i|u|s|kbd|center|indent|ul|ol|code|codeblock|url|font|color|lang)(?:[= ][^\\]]*)?\\]").sub(t, "", true)
	t = RegEx.create_from_string("\\[([A-Za-z@_][A-Za-z0-9_.]*)\\]").sub(t, "$1", true)
	t = t.replace("[lb]", "[").replace("[rb]", "]")
	for i in code.size():
		t = t.replace("\u0001%d\u0001" % i, code[i])
	while "  " in t:
		t = t.replace("  ", " ")
	return t.strip_edges()

## Cut at a sentence end where one is near, so a capped text still reads whole.
func _api_cut(t: String, n: int) -> String:
	if t.length() <= n:
		return t
	var dot := t.substr(0, n).rfind(". ")
	return t.substr(0, dot + 1) if dot > n / 3 else t.substr(0, n - 1) + "…"

# ---- invisible mode (Workstation Engine): the editor works on the GPU but is never on the person's screen until shown

func _win() -> Object:
	return Engine.get_singleton("WorkstationWindow") if Engine.has_singleton("WorkstationWindow") else null

func _invisible() -> bool:
	var w := _win()
	return w != null and w.is_invisible()

func _window(q: Dictionary) -> Dictionary:
	var w := _win()
	if w == null:
		return {"ok": false, "invisible": false, "error": "This engine cannot hide its window (it is not Workstation Engine)."}
	var hide := bool(q.get("invisible", false))
	w.set_invisible(hide)
	if EditorInterface.is_playing_scene():
		# the game playing now follows (its window, and its sound)
		_debug.send("tiffany:window", ["0", JSON.stringify({"invisible": hide})])
	return {"ok": true, "invisible": w.is_invisible()}

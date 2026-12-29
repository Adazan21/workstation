@tool
extends RefCounted
## Tiffany's view of a scene, as text: what each node is, what about it differs from Godot's defaults, where it is in the world and
## where it lands on screen, and what the camera sees. Used by the editor plugin (the scene being edited) and by game.gd (the game
## while it plays), so both answer in the same shape. Values come back the way godot_edit takes them: [x, y] vectors, "#rrggbbaa"
## colours, res:// paths, {new: "Class", ...} for a resource made inside the scene.

const MAX_NODES := 300
const MAX_PROPS := 40
const SKIP := ["script", "owner", "scene_file_path", "_import_path", "multiplayer", "editor_description", "process_thread_group", "physics_interpolation_mode", "auto_translate_mode"]

# ---- values

static func r3(f: float) -> float:
	return snappedf(f, 0.001)

## A number as JSON can carry it (Godot writes inf and nan as bare words, which would spoil the whole answer).
static func _f(f: float):
	if is_nan(f) or is_inf(f):
		return str(f)
	return r3(f)

static func val(v, depth := 0):
	match typeof(v):
		TYPE_NIL, TYPE_BOOL, TYPE_INT, TYPE_STRING:
			return v
		TYPE_FLOAT:
			return _f(v)
		TYPE_STRING_NAME, TYPE_NODE_PATH:
			return str(v)
		TYPE_VECTOR2, TYPE_VECTOR2I:
			return [_f(v.x), _f(v.y)]
		TYPE_VECTOR3, TYPE_VECTOR3I:
			return [_f(v.x), _f(v.y), _f(v.z)]
		TYPE_VECTOR4, TYPE_VECTOR4I, TYPE_QUATERNION:
			return [_f(v.x), _f(v.y), _f(v.z), _f(v.w)]
		TYPE_RECT2, TYPE_RECT2I:
			return [_f(v.position.x), _f(v.position.y), _f(v.size.x), _f(v.size.y)]
		TYPE_AABB:
			return aabb_list(v)
		TYPE_COLOR:
			return "#" + v.to_html(true)
		TYPE_TRANSFORM2D, TYPE_TRANSFORM3D, TYPE_BASIS:
			# the Godot literal godot_edit takes back, with the float noise rounded off
			var lit := var_to_str(v)
			var head := lit.get_slice("(", 0)
			var nums := []
			for x in lit.substr(head.length() + 1, lit.length() - head.length() - 2).split(","):
				nums.append(str(_f(x.strip_edges().to_float())))
			return head + "(" + ", ".join(nums) + ")"
		TYPE_OBJECT:
			if v == null:
				return null
			if v is Node:
				return "<" + v.get_class() + " " + str(v.name) + ">"
			if v is Resource:
				if v.resource_path != "" and not v.resource_path.contains("::"):
					return v.resource_path
				# two levels of made-in-the-scene resources (a mesh and its material); deeper ones just say what they are
				if depth >= 2:
					return {"new": v.get_class()}
				var d := {"new": v.get_class()}
				var ch := changed(v, false, depth + 1)
				for k in ch:
					if d.size() > 12:
						d["…"] = "%d more" % (ch.size() - 12)
						break
					d[k] = ch[k]
				return d
			return "<" + v.get_class() + ">"
		TYPE_ARRAY, TYPE_PACKED_STRING_ARRAY, TYPE_PACKED_INT32_ARRAY, TYPE_PACKED_FLOAT32_ARRAY, TYPE_PACKED_VECTOR2_ARRAY, TYPE_PACKED_VECTOR3_ARRAY, TYPE_PACKED_COLOR_ARRAY, TYPE_PACKED_INT64_ARRAY, TYPE_PACKED_FLOAT64_ARRAY, TYPE_PACKED_VECTOR4_ARRAY:
			var out := []
			for i in mini(v.size(), 24):
				out.append(val(v[i], depth + 1))
			if v.size() > 24:
				out.append("… %d more" % (v.size() - 24))
			return out
		TYPE_DICTIONARY:
			var out := {}
			for k in v.keys().slice(0, 24):
				out[str(k)] = val(v[k], depth + 1)
			return out
	var s := var_to_str(v)
	return s if s.length() < 300 else s.substr(0, 297) + "…"

static func same(a, b) -> bool:
	if typeof(a) != typeof(b):
		if typeof(a) in [TYPE_INT, TYPE_FLOAT] and typeof(b) in [TYPE_INT, TYPE_FLOAT]:
			return is_equal_approx(float(a), float(b))
		return false
	if typeof(a) == TYPE_FLOAT:
		return is_equal_approx(a, b)
	if typeof(a) == TYPE_OBJECT:
		return a == b
	return a == b

## What about an object differs from a fresh one of its class (script variables against their declared defaults).
## all: every stored property instead. Script variables that are not exported are included too (that is the game's state).
static func changed(o: Object, all := false, depth := 0) -> Dictionary:
	var out := {}
	var cls := o.get_class()
	var scr = o.get_script()
	# in the editor a script that is not @tool runs as a placeholder, whose exported variables lack the script-variable flag
	var svars := {}
	if scr is Script:
		for p in scr.get_script_property_list():
			svars[p.name] = true
	for p in o.get_property_list():
		if out.size() >= MAX_PROPS:
			out["…"] = "more not shown"
			break
		var name: String = p.name
		var u: int = p.usage
		var is_var := (u & PROPERTY_USAGE_SCRIPT_VARIABLE) != 0 or svars.has(name)
		if name in SKIP or name.begins_with("metadata/") or name.begins_with("_"):
			continue
		if not is_var and (u & PROPERTY_USAGE_STORAGE) == 0:
			continue
		if p.type == TYPE_CALLABLE or p.type == TYPE_SIGNAL:
			continue
		var v = o.get(name)
		# a 3D node stores one transform; position, rotation and scale say the same far more readably
		if name == "transform" and o is Node3D:
			if not all and o.transform == Transform3D.IDENTITY:
				continue
			if all or o.position != Vector3.ZERO:
				out["position"] = val(o.position)
			if all or o.rotation != Vector3.ZERO:
				out["rotation_degrees"] = val(o.rotation_degrees)
			if all or o.scale != Vector3.ONE:
				out["scale"] = val(o.scale)
			continue
		if not all:
			var d = null
			var known := true
			if is_var and scr != null:
				d = scr.get_property_default_value(name)
			elif _class_props(cls).has(name):
				d = ClassDB.class_get_property_default_value(cls, name)
			else:
				known = false
			if known and same(v, d):
				continue
			if not known and (v == null or (typeof(v) == TYPE_BOOL and v == false)):
				continue
		# angles in degrees: easier to read, and godot_edit sets rotation_degrees just the same
		if name == "rotation" and typeof(v) == TYPE_FLOAT and not is_var and "rotation_degrees" in o:
			out["rotation_degrees"] = val(o.rotation_degrees)
			continue
		# a node another node points at (an exported Node), by its path from the scene root, as everywhere else
		if typeof(v) == TYPE_OBJECT and is_instance_valid(v) and v is Node and o is Node:
			var base: Node = o.owner if o.owner != null else o
			out[name] = "<%s %s>" % [v.get_class(), str(base.get_path_to(v)) if base == v or base.is_ancestor_of(v) else str(v.name)]
			continue
		out[name] = val(v, depth)
	if o is Control:
		_control_layout(o, out, all)
	return out

const _PRESETS := ["top_left", "top_right", "bottom_left", "bottom_right", "center_left", "center_top", "center_right", "center_bottom", "center", "left_wide", "top_wide", "right_wide", "bottom_wide", "vcenter_wide", "hcenter_wide", "full_rect"]
const _PRESET_ANCHORS := [[0.0, 0.0, 0.0, 0.0], [1.0, 0.0, 1.0, 0.0], [0.0, 1.0, 0.0, 1.0], [1.0, 1.0, 1.0, 1.0], [0.0, 0.5, 0.0, 0.5], [0.5, 0.0, 0.5, 0.0], [1.0, 0.5, 1.0, 0.5], [0.5, 1.0, 0.5, 1.0], [0.5, 0.5, 0.5, 0.5], [0.0, 0.0, 0.0, 1.0], [0.0, 0.0, 1.0, 0.0], [1.0, 0.0, 1.0, 1.0], [0.0, 1.0, 1.0, 1.0], [0.0, 0.5, 1.0, 0.5], [0.5, 0.0, 0.5, 1.0], [0.0, 0.0, 1.0, 1.0]]

## A Control's layout as position and size (in its parent) instead of the offsets and anchors Godot stores. The anchors are kept
## only when they are not the plain top-left ones (by preset name when they match one), since then they decide how it resizes.
static func _control_layout(c: Control, out: Dictionary, all: bool) -> void:
	if not all:
		for k in out.keys():
			if k.begins_with("offset_") or k.begins_with("anchor_") or k == "anchors_preset" or k == "layout_mode":
				out.erase(k)
	var a := [r3(c.anchor_left), r3(c.anchor_top), r3(c.anchor_right), r3(c.anchor_bottom)]
	if a != [0.0, 0.0, 0.0, 0.0]:
		var i := _PRESET_ANCHORS.find(a)
		out["anchors"] = _PRESETS[i] if i >= 0 else a
	if all or c.position != Vector2.ZERO:
		out["position"] = val(c.position)
	out["size"] = val(c.size)

static var _props_by_class := {}

## Which properties a built-in class has (cached; ClassDB has no single check for that).
static func _class_props(cls: String) -> Dictionary:
	if not _props_by_class.has(cls):
		var d := {}
		if ClassDB.class_exists(cls):
			for p in ClassDB.class_get_property_list(cls):
				d[p.name] = true
		_props_by_class[cls] = d
	return _props_by_class[cls]

# ---- where things are

static func xform_rect(t: Transform2D, r: Rect2) -> Rect2:
	var a := t * r.position
	var out := Rect2(a, Vector2.ZERO)
	for c in [Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y)]:
		out = out.expand(t * c)
	return out

## The node's own rectangle in its local space (null for a node with no size of its own).
static func local_rect(n: Node):
	if n is Control:
		return Rect2(Vector2.ZERO, n.size)
	if n is Sprite2D:
		return n.get_rect()
	if n is AnimatedSprite2D and n.sprite_frames != null:
		var tex: Texture2D = n.sprite_frames.get_frame_texture(n.animation, n.frame)
		if tex != null:
			var sz := tex.get_size()
			return Rect2((-sz / 2 if n.centered else Vector2.ZERO) + n.offset, sz)
	if n is CollisionShape2D and n.shape != null:
		return n.shape.get_rect()
	if n is Polygon2D and n.polygon.size() > 0:
		var r := Rect2(n.polygon[0], Vector2.ZERO)
		for q in n.polygon:
			r = r.expand(q)
		return r
	if n is CollisionPolygon2D and n.polygon.size() > 0:
		var r := Rect2(n.polygon[0], Vector2.ZERO)
		for q in n.polygon:
			r = r.expand(q)
		return r
	if n is Line2D and n.points.size() > 0:
		var r := Rect2(n.points[0], Vector2.ZERO)
		for q in n.points:
			r = r.expand(q)
		return r.grow(n.width / 2)
	if ClassDB.class_exists("TileMapLayer") and n.is_class("TileMapLayer") and n.tile_set != null:
		var used: Rect2i = n.get_used_rect()
		var ts := Vector2(n.tile_set.tile_size)
		return Rect2(Vector2(used.position) * ts, Vector2(used.size) * ts)
	return null

static func aabb_of(n: Node):
	# a sun lights everything; its box is a meaningless unit cube
	if n is DirectionalLight3D:
		return null
	if n is VisualInstance3D:
		return n.global_transform * n.get_aabb()
	if n is CollisionShape3D and n.shape != null:
		var m: Mesh = n.shape.get_debug_mesh()
		if m != null:
			return n.global_transform * m.get_aabb()
	return null

## Camera math done by hand, so it works the same in the editor (where the scene's camera is not the one drawing) and in the game.
static func project(cam: Dictionary, view: Vector2, p: Vector3):
	var c: Vector3 = cam.inv * p
	if c.z > -cam.get("near", 0.05):
		return null
	return _cam_to_screen(cam, view, c)

## A point already in the camera's own space (in front of it) to pixels.
static func _cam_to_screen(cam: Dictionary, view: Vector2, c: Vector3) -> Vector2:
	var aspect := view.x / maxf(view.y, 1.0)
	var x: float
	var y: float
	if cam.ortho:
		var hh: float = cam.size / 2.0
		if cam.keep_width:
			x = c.x / hh
			y = c.y / (hh / aspect)
		else:
			x = c.x / (hh * aspect)
			y = c.y / hh
	else:
		var t := tan(deg_to_rad(cam.fov) / 2.0)
		if cam.keep_width:
			x = c.x / (-c.z * t)
			y = c.y / (-c.z * t / aspect)
		else:
			x = c.x / (-c.z * t * aspect)
			y = c.y / (-c.z * t)
	return Vector2((x + 1.0) / 2.0 * view.x, (1.0 - y) / 2.0 * view.y)

static func cam_info(c: Camera3D) -> Dictionary:
	return {"inv": c.global_transform.affine_inverse(), "ortho": c.projection == Camera3D.PROJECTION_ORTHOGONAL, "size": c.size, "fov": c.fov, "keep_width": c.keep_aspect == Camera3D.KEEP_WIDTH, "near": c.near, "mask": c.cull_mask, "pos": c.global_position, "path": c}

## The box's outline on screen. Edges that cross behind the camera are cut at its near plane, so a floor running under the camera
## still gets the part that is seen (null when all of it is behind).
static func screen_box_3d(cam: Dictionary, view: Vector2, box: AABB):
	var near: float = cam.get("near", 0.05)
	var pts := []
	for i in 8:
		pts.append(cam.inv * box.get_endpoint(i))
	var seen := []
	for i in 8:
		var a: Vector3 = pts[i]
		if a.z <= -near:
			seen.append(_cam_to_screen(cam, view, a))
		for bit in [1, 2, 4]:
			if i & bit:
				continue
			var b: Vector3 = pts[i | bit]
			if (a.z <= -near) != (b.z <= -near):
				seen.append(_cam_to_screen(cam, view, a.lerp(b, (-near - a.z) / (b.z - a.z))))
	if seen.is_empty():
		return null
	var out := Rect2(seen[0], Vector2.ZERO)
	for s in seen:
		out = out.expand(s)
	return out

## How a 2D node maps to the screen: in the game, Godot knows (camera and canvas layers included); in the editor, the scene's camera
## and canvas layers are worked out from their settings (view.canvas), since the editor's own viewport is not the game's.
static func screen_xform(n: CanvasItem, view: Dictionary) -> Transform2D:
	if view.get("live", false):
		return n.get_global_transform_with_canvas()
	var layer = n.get_canvas_layer_node()
	if layer != null:
		var t := Transform2D(layer.rotation, layer.scale, 0.0, layer.offset)
		if layer.follow_viewport_enabled:
			t = view.canvas * Transform2D(0.0, Vector2.ONE * layer.follow_viewport_scale, 0.0, Vector2.ZERO) * t
		return t * n.get_global_transform()
	return view.canvas * n.get_global_transform()

# ---- the view (what the game window shows)

## live: in the running game. Otherwise the edited scene seen as the game would show it (its Camera2D / Camera3D, worked out the way
## Godot does on the first frame: zoom, offset, anchor, limits and rotation; smoothing and drag margins only matter once it moves).
static func make_view(root: Node, live: bool, vp: Viewport = null) -> Dictionary:
	var v := {"live": live}
	if live:
		v.size = vp.get_visible_rect().size
		v.window = Vector2(vp.size) if vp is Window else v.size
		v.canvas = vp.get_canvas_transform()
		var c3 = vp.get_camera_3d()
		v.cam3d = cam_info(c3) if c3 != null else null
		var c2 = vp.get_camera_2d()
		v.cam2d = c2 != null
		v.camera = str(root.get_path_to(c2)) if c2 != null and root.is_ancestor_of(c2) else (str(root.get_path_to(c3)) if c3 != null and root.is_ancestor_of(c3) else null)
		return v
	v.size = Vector2(float(ProjectSettings.get_setting("display/window/size/viewport_width", 1152)), float(ProjectSettings.get_setting("display/window/size/viewport_height", 648)))
	v.canvas = Transform2D()
	v.camera = null
	v.cam3d = null
	v.cam2d = false
	# the first enabled Camera2D to enter the tree becomes the game's (a hidden one still works)
	var c2 = _find(root, func(n): return n is Camera2D and n.enabled)
	if c2 != null:
		v.canvas = _cam2d_canvas(c2, v.size)
		v.camera = str(root.get_path_to(c2))
		v.cam2d = true
	var c3 = _find(root, func(n): return n is Camera3D and n.current)
	if c3 == null:
		c3 = _find(root, func(n): return n is Camera3D)
	if c3 != null:
		v.cam3d = cam_info(c3)
		if v.camera == null:
			v.camera = str(root.get_path_to(c3))
	return v

## Camera2D::get_camera_transform() on its first frame (scene/2d/camera_2d.cpp), as the canvas transform it gives the viewport.
static func _cam2d_canvas(c2: Camera2D, size: Vector2) -> Transform2D:
	var zs := Vector2.ONE / Vector2(maxf(c2.zoom.x, 0.0001), maxf(c2.zoom.y, 0.0001))
	var pos := c2.global_position
	var rot := 0.0 if c2.ignore_rotation else c2.global_rotation
	var half := (size * 0.5 * zs if c2.anchor_mode == Camera2D.ANCHOR_MODE_DRAG_CENTER else Vector2.ZERO).rotated(rot)
	var r := Rect2(pos - half, size * zs)
	if c2.limit_enabled:
		# Godot measures the span as twice corner-to-camera, so with a top-left anchor it is 0; copied as is to match
		var span := 2.0 * (pos - r.position)
		var lo := Vector2(c2.limit_left, c2.limit_top)
		var hi := Vector2(c2.limit_right, c2.limit_bottom)
		for k in 2:
			if lo[k] > hi[k] - span[k]:
				r.position[k] = (lo[k] + hi[k] - span[k]) / 2.0
			elif r.position[k] < lo[k]:
				r.position[k] = lo[k]
			elif r.position[k] + span[k] > hi[k]:
				r.position[k] = hi[k] - span[k]
	r.position += c2.offset
	return Transform2D(rot, zs, 0.0, r.position).affine_inverse()

static func _find(n: Node, f: Callable):
	if f.call(n):
		return n
	for ch in n.get_children():
		var r = _find(ch, f)
		if r != null:
			return r
	return null

static func rect_list(r: Rect2) -> Array:
	return [r3(r.position.x), r3(r.position.y), r3(r.size.x), r3(r.size.y)]

static func aabb_list(b: AABB) -> Array:
	return [r3(b.position.x), r3(b.position.y), r3(b.position.z), r3(b.size.x), r3(b.size.y), r3(b.size.z)]

# ---- one node, and the whole tree

## Live facts that are methods, not properties (on the floor, what an area touches, time left...). Yes/no facts that are usually
## no (on a wall, asleep, focused) appear only when true, to keep a quiet scene short. Other nodes are named by their path in the scene.
## Every call here is one that cannot raise an error (an error would stop a game run from the editor in the debugger).
static func live_extras(n: Node) -> Dictionary:
	var e := {}
	if n is CharacterBody2D or n is CharacterBody3D:
		e["on_floor"] = n.is_on_floor()
		if n.is_on_wall():
			e["on_wall"] = true
		if n.is_on_ceiling():
			e["on_ceiling"] = true
		e["velocity"] = val(n.velocity)
		var hit := []
		for i in mini(n.get_slide_collision_count(), 8):
			var who := _named(n, n.get_slide_collision(i).get_collider())
			if who != "" and not hit.has(who):
				hit.append(who)
		if hit.size() > 0:
			e["hit"] = hit
	elif n is RigidBody2D or n is RigidBody3D:
		e["linear_velocity"] = val(n.linear_velocity)
		if n.sleeping:
			e["sleeping"] = true
		if n.contact_monitor:
			e["touching"] = n.get_colliding_bodies().map(func(b): return _named(n, b))
	if (n is Area2D or n is Area3D) and n.monitoring:
		e["touching"] = n.get_overlapping_bodies().map(func(b): return _named(n, b)) + n.get_overlapping_areas().map(func(a): return _named(n, a))
	if n is RayCast2D or n is RayCast3D:
		if n.enabled and n.is_colliding():
			e["hit"] = _named(n, n.get_collider())
			e["hit_at"] = val(n.get_collision_point())
		else:
			e["hit"] = null
	if n is Timer:
		e["running"] = not n.is_stopped()
		if not n.is_stopped():
			e["time_left"] = r3(n.time_left)
	if n is AnimationPlayer:
		# current_animation_position raises an error when nothing plays, so it is only read while playing
		if n.is_playing():
			e["playing"] = str(n.current_animation)
			e["at"] = r3(n.current_animation_position)
			e["length"] = r3(n.current_animation_length)
		else:
			e["playing"] = false
	if n is AnimatedSprite2D or n is AnimatedSprite3D:
		e["animation"] = str(n.animation)
		e["frame"] = n.frame
		e["playing"] = n.is_playing()
	if (n is AudioStreamPlayer or n is AudioStreamPlayer2D or n is AudioStreamPlayer3D) and n.playing:
		e["playing"] = true
	if n is Camera2D:
		e["current"] = n.is_current()
		e["screen_center"] = val(n.get_screen_center_position())
	if n is Control and n.has_focus():
		e["focus"] = true
	if n.is_queued_for_deletion():
		e["freeing"] = true
	if n is Node2D:
		e["global_position"] = val(n.global_position)
	elif n is Node3D:
		e["global_position"] = val(n.global_position)
	return e

## Another node as Tiffany names it: its path in the running scene (or its name outside it); "" for nothing or a freed object.
static func _named(from: Node, o) -> String:
	if o == null or not is_instance_valid(o) or not (o is Node):
		return ""
	var s = from.get_tree().current_scene if from.is_inside_tree() else null
	if s != null and (s == o or s.is_ancestor_of(o)):
		return str(s.get_path_to(o))
	return str(o.name)

## One node: type (and class_name), script, the scene it is an instance of, groups, signal connections (with their flags, bound
## arguments, and a warning when the target lacks the method), changed properties (only when there are some), and where it is:
## world (2D global box) or world_box (3D), else world_at; screen / screen_at for the game window; facing for cameras and lights.
static func node_info(n: Node, root: Node, opt: Dictionary) -> Dictionary:
	var live: bool = opt.get("live", false)
	var e := {"path": str(root.get_path_to(n)), "type": n.get_class()}
	var s = n.get_script()
	if s is Script:
		if s.get_global_name() != "":
			e["class"] = str(s.get_global_name())
		if s.resource_path != "":
			e["script"] = s.resource_path
	if n != root and n.scene_file_path != "":
		e["instance"] = n.scene_file_path
	var groups := []
	for g in n.get_groups():
		if not str(g).begins_with("_"):
			groups.append(str(g))
	if groups.size() > 0:
		e["groups"] = groups
	var sig := []
	for sd in n.get_signal_list():
		for c in n.get_signal_connection_list(sd.name):
			var flags := int(c.flags)
			# in the editor only the connections saved with the scene; the editor's own ones are not the game's
			if not live and (flags & CONNECT_PERSIST) == 0:
				continue
			var cb: Callable = c.callable
			var target = cb.get_object()
			var who := ""
			if target is Node and (target == root or root.is_ancestor_of(target)):
				who = str(root.get_path_to(target))
			elif live and target is Node and target.is_inside_tree() and target.get_parent() == target.get_tree().root:
				who = "/root/" + str(target.name)
			else:
				continue
			var line := "%s -> %s:%s" % [sd.name, who, cb.get_method()]
			var bits := []
			if flags & CONNECT_DEFERRED:
				bits.append("deferred")
			if flags & CONNECT_ONE_SHOT:
				bits.append("one_shot")
			if cb.get_bound_arguments_count() > 0:
				bits.append("binds " + JSON.stringify(val(cb.get_bound_arguments())))
			if cb.get_unbound_arguments_count() > 0:
				bits.append("unbinds %d" % cb.get_unbound_arguments_count())
			if not cb.is_custom() and not target.has_method(cb.get_method()):
				bits.append("NO SUCH METHOD")
			if bits.size() > 0:
				line += " (" + ", ".join(bits) + ")"
			sig.append(line)
	if sig.size() > 0:
		e["signals"] = sig
	if opt.get("props", true):
		var props := changed(n, opt.get("all", false))
		if props.size() > 0:
			e["props"] = props
	if live:
		var x := live_extras(n)
		if x.size() > 0:
			e["live"] = x
	var view: Dictionary = opt.get("view", {})
	if n is CanvasItem:
		if not n.is_visible_in_tree():
			e["hidden"] = true
		var lr = local_rect(n)
		if lr != null:
			e["world"] = rect_list(xform_rect(n.get_global_transform(), lr))
			if not view.is_empty():
				e["screen"] = rect_list(xform_rect(screen_xform(n, view), lr))
		elif n is Node2D:
			e["world_at"] = val(n.global_position)
			if not view.is_empty():
				e["screen_at"] = val(screen_xform(n, view).origin)
	elif n is Node3D:
		if not n.is_visible_in_tree():
			e["hidden"] = true
		var cam = view.get("cam3d")
		var b = aabb_of(n)
		if b != null:
			e["world_box"] = aabb_list(b)
			if cam != null:
				var sb = screen_box_3d(cam, view.size, b)
				e["screen"] = rect_list(sb) if sb != null else "behind the camera"
		else:
			e["world_at"] = val(n.global_position)
			if cam != null and cam.get("path") != n and not (n is DirectionalLight3D):
				var sp = project(cam, view.size, n.global_position)
				e["screen_at"] = val(sp) if sp != null else "behind the camera"
		if n is Camera3D or n is DirectionalLight3D or n is SpotLight3D:
			e["facing"] = val(-n.global_transform.basis.z.normalized())
	return e

## The tree under root. In the editor, the scene's own nodes: an instanced scene shows as one node (with how many nodes it holds),
## plus anything this scene added under it, or all of it when its children are editable. In the game, everything.
## opt.max caps the nodes listed (MAX_NODES). A bigger tree is squeezed so it stays readable: of a run of alike siblings (same type
## and scene or script, like 500 coins) only the first 20, 10, 5 or 3 are shown (the most that fits), and once the cap is reached the
## rest is only counted. An entry with "more" says how many children of that path were left out and what they are; "below" on a node
## at the depth limit counts the nodes under it. Afterwards opt.total is the node count and opt.cut is true if any were left out.
static func walk(root: Node, opt: Dictionary, from: Node = null, max_depth := 64) -> Array:
	var out := []
	var start: Node = from if from != null else root
	var live: bool = opt.get("live", false)
	var cap := int(opt.get("max", MAX_NODES))
	opt["total"] = _walk_count(start, root, 0, 1 << 20, live)
	opt["cut"] = false
	opt["run"] = 1 << 30
	if _walk_count(start, root, 0, max_depth, live) > cap:
		opt.run = 3
		for k in [20, 10, 5]:
			if _walk_count(start, root, 0, max_depth, live, k) <= cap:
				opt.run = k
				break
	_walk(start, root, 0, max_depth, opt, out)
	return out

static func _walk(n: Node, root: Node, depth: int, max_depth: int, opt: Dictionary, out: Array) -> void:
	var live: bool = opt.get("live", false)
	var e := node_info(n, root, opt)
	e["depth"] = depth
	out.append(e)
	if not live and n != root and n.scene_file_path != "" and not root.is_editable_instance(n):
		var inside := _inside(n, root)
		if inside > 0:
			e["inside"] = inside
	var kids := _walk_kids(n, root, live)
	if kids.is_empty():
		return
	if depth >= max_depth:
		e["below"] = _walk_count(n, root, 0, 1 << 20, live) - 1
		opt.cut = true
		return
	var cap := int(opt.get("max", MAX_NODES))
	var cut := _run_cut(kids, int(opt.run))
	var left := {}
	var left_kids := 0
	var left_nodes := 0
	for ch in kids:
		if out.size() >= cap or cut.has(ch):
			var k := _kind(ch)
			left[k] = left.get(k, 0) + 1
			left_kids += 1
			left_nodes += _walk_count(ch, root, 0, 1 << 20, live)
			continue
		_walk(ch, root, depth + 1, max_depth, opt, out)
	if left_kids > 0:
		opt.cut = true
		out.append({"path": e.path, "depth": depth + 1, "more": left_kids, "nodes": left_nodes, "kinds": left})

## Of a node's children, the ones a run limit leaves out: past the first `run` of each kind (see _kind) that has more than run + 2
## (cutting fewer would save nothing, the "more" line costs as much).
static func _run_cut(kids: Array, run: int) -> Dictionary:
	var cut := {}
	if kids.size() <= run + 2:
		return cut
	var runs := {}
	for ch in kids:
		var k := _kind(ch)
		runs[k] = runs.get(k, 0) + 1
	var seen := {}
	for ch in kids:
		var k := _kind(ch)
		seen[k] = seen.get(k, 0) + 1
		if runs[k] > run + 2 and seen[k] > run:
			cut[ch] = true
	return cut

## The children the walk goes into (see walk).
static func _walk_kids(n: Node, root: Node, live: bool) -> Array:
	if live:
		return n.get_children()
	var out := []
	for ch in n.get_children():
		var o := ch.owner
		if o == root or (o == null and n == root) or (o != null and root.is_ancestor_of(o) and root.is_editable_instance(o)):
			out.append(ch)
	return out

## How many nodes the walk would list from n (to max_depth, with a run limit), without reading them.
static func _walk_count(n: Node, root: Node, depth: int, max_depth: int, live: bool, run := 1 << 30) -> int:
	var c := 1
	if depth < max_depth:
		var kids := _walk_kids(n, root, live)
		var cut := _run_cut(kids, run)
		for ch in kids:
			if not cut.has(ch):
				c += _walk_count(ch, root, depth + 1, max_depth, live, run)
	return c

## How many nodes an instanced scene brings that the walk does not show.
static func _inside(n: Node, root: Node) -> int:
	var c := 0
	for ch in n.get_children():
		if ch.owner != root:
			c += 1 + _inside(ch, root)
	return c

## What makes siblings alike: their type and the scene or script they come from.
static func _kind(n: Node) -> String:
	if n.scene_file_path != "":
		return n.get_class() + " " + n.scene_file_path.get_file()
	var s = n.get_script()
	if s is Script and s.resource_path != "":
		return n.get_class() + " " + s.resource_path.get_file()
	return n.get_class()

# ---- the text look

const LOOK_MAX := 200
const LOOK_NAMES := 20

static func _look_colour(c: Color) -> String:
	return "#" + c.to_html(c.a < 1.0)

## A texture by its file name; one made in the scene by its class; a frame of a sheet (AtlasTexture) by its sheet's file.
static func _look_tex(t) -> String:
	if t == null:
		return "none"
	if t is AtlasTexture and t.atlas != null:
		return _look_tex(t.atlas) + " part " + str(_look_px(t.region))
	if t.resource_path != "" and not t.resource_path.contains("::"):
		return t.resource_path.get_file()
	return t.get_class()

## A few words for how a drawn node looks: its colour, picture, text or mesh, then any tint.
static func _what(n: Node) -> String:
	var bits := []
	if n is ColorRect:
		bits.append("colour " + _look_colour(n.color))
	elif n is Polygon2D:
		bits.append("polygon " + _look_colour(n.color) + ", %d points" % n.polygon.size())
		if n.texture != null:
			bits.append("texture " + _look_tex(n.texture))
	elif n is Line2D:
		bits.append("line " + _look_colour(n.default_color) + ", %d points" % n.points.size())
	elif n is Sprite2D or n is Sprite3D:
		bits.append("sprite " + _look_tex(n.texture))
		if n.hframes * n.vframes > 1:
			bits.append("frame %d of %d" % [n.frame, n.hframes * n.vframes])
		if n.region_enabled:
			bits.append("part " + str(_look_px(n.region_rect)))
	elif n is AnimatedSprite2D or n is AnimatedSprite3D:
		var sf: SpriteFrames = n.sprite_frames
		if sf == null or not sf.has_animation(n.animation):
			bits.append("animated sprite, no frames")
		else:
			bits.append("animated sprite \"%s\" frame %d of %d%s" % [n.animation, n.frame, sf.get_frame_count(n.animation), ", playing" if n.is_playing() else ""])
			bits.append(_look_tex(sf.get_frame_texture(n.animation, n.frame)))
	elif n is BaseButton:
		bits.append(("button \"%s\"" % str(n.text).left(40)) if "text" in n else "button")
		if n.disabled:
			bits.append("disabled")
		if n.toggle_mode and n.button_pressed:
			bits.append("pressed")
	elif n is Label or n is Label3D or n is RichTextLabel or n is LineEdit or n is TextEdit:
		bits.append("text \"" + str(n.text).left(60) + "\"" + ("…" if str(n.text).length() > 60 else ""))
		var col = null
		if n is Label and n.label_settings != null:
			col = n.label_settings.font_color
		elif n is Label3D:
			col = n.modulate
		elif n is Control:
			col = n.get_theme_color("default_color" if n is RichTextLabel else "font_color")
		if col != null and col != Color.WHITE:
			bits.append(_look_colour(col))
	elif n is TextureRect or n is NinePatchRect:
		bits.append("image " + _look_tex(n.texture))
	elif n is Range:
		bits.append("bar %s of %s" % [str(snappedf(n.value, 0.01)).trim_suffix(".0"), str(snappedf(n.max_value, 0.01)).trim_suffix(".0")])
	elif n is Panel or n is PanelContainer:
		var sb = n.get_theme_stylebox("panel")
		bits.append("panel" + (" " + _look_colour(sb.bg_color) if sb is StyleBoxFlat else ""))
	elif n is MeshInstance3D or n is MeshInstance2D:
		bits.append("mesh " + (_look_tex(n.mesh) if n.mesh != null else "none"))
		var mat = null
		if n is MeshInstance3D and n.mesh != null and n.mesh.get_surface_count() > 0:
			mat = n.get_active_material(0)
		if mat is BaseMaterial3D:
			bits.append(_look_colour(mat.albedo_color) + (" texture " + _look_tex(mat.albedo_texture) if mat.albedo_texture != null else "") + (" unshaded" if mat.shading_mode == BaseMaterial3D.SHADING_MODE_UNSHADED else ""))
		elif mat is ShaderMaterial:
			bits.append("shader")
		if n is MeshInstance2D and n.texture != null:
			bits.append("texture " + _look_tex(n.texture))
	elif ClassDB.class_exists("TileMapLayer") and n.is_class("TileMapLayer"):
		var ts = n.tile_set
		bits.append("%d tiles" % n.get_used_cells().size() + (" of %dx%d" % [ts.tile_size.x, ts.tile_size.y] if ts != null else ""))
	elif n is CPUParticles2D or n is GPUParticles2D or n is GPUParticles3D or n is CPUParticles3D:
		bits.append("particles" + (", emitting" if n.emitting else ", not emitting"))
	elif n is SubViewportContainer:
		bits.append("a SubViewport's picture")
	else:
		bits.append(n.get_class())
	if n is CanvasItem:
		if n.modulate != Color.WHITE:
			bits.append("tint " + _look_colour(n.modulate))
		if n.self_modulate != Color.WHITE:
			bits.append("own tint " + _look_colour(n.self_modulate))
	if (n is Sprite2D or n is AnimatedSprite2D or n is Sprite3D or n is AnimatedSprite3D) and (n.flip_h or n.flip_v):
		bits.append("flipped" + (" h" if n.flip_h else "") + (" v" if n.flip_v else ""))
	return ", ".join(bits)

static func _look_px(r: Rect2) -> Array:
	return [roundi(r.position.x), roundi(r.position.y), roundi(r.size.x), roundi(r.size.y)]

static func _look_cap(names: Array) -> Array:
	if names.size() <= LOOK_NAMES:
		return names
	return names.slice(0, LOOK_NAMES) + ["+%d more" % (names.size() - LOOK_NAMES)]

## What the camera sees, drawn back to front: for each thing its path, a few words for how it looks, its box on screen in whole
## pixels [x, y, w, h], z and canvas layer only when not 0, and dist (depth in front of the camera) for 3D. Hidden things and things
## off screen are only named, so the answer stays short. view.sees is the part of the 2D world the Camera2D shows.
static func look(root: Node, view: Dictionary) -> Dictionary:
	var ctx := {"root": root, "view": view, "items": [], "hidden": [], "off": [], "n": 0, "canvases": 0}
	var top := root.get_parent()
	if view.get("live", false) and top != null and not (root is Window):
		# in the game, autoloads (a HUD scene, say) and anything added to the window draw too, in tree order
		for s in top.get_children():
			_look(s, ctx, 0, [0, 0])
	else:
		_look(root, ctx, 0, [0, 0])
	var screen := Rect2(Vector2.ZERO, view.size)
	var on := []
	for it in ctx.items:
		if it.r.intersects(screen, true):
			on.append(it)
		else:
			ctx.off.append(it.path)
	on.sort_custom(func(a, b): return _draw_order(a, b))
	var more := maxi(0, on.size() - LOOK_MAX)
	var out := []
	for it in on.slice(more):
		var e := {"path": it.path, "what": it.what, "box": _look_px(it.r.intersection(screen) if it.has("dist") else it.r)}
		if it.has("dist"):
			e["dist"] = it.dist
		else:
			if it.z != 0:
				e["z"] = it.z
			if it.layer != 0:
				e["layer"] = it.layer
		out.append(e)
	var v := {"w": int(view.size.x), "h": int(view.size.y)}
	if view.get("camera") != null:
		v["camera"] = view.camera
	if view.get("cam2d", false):
		v["sees"] = _look_px(view.canvas.affine_inverse() * screen)
	# with a stretch mode the window (and a game snapshot) has other pixels than these boxes
	if view.has("window") and Vector2(view.window).round() != view.size.round():
		v["window"] = [int(view.window.x), int(view.window.y)]
	var res := {"view": v, "back_to_front": out}
	if more > 0:
		res["more_behind"] = more
	if ctx.hidden.size() > 0:
		res["hidden"] = _look_cap(ctx.hidden)
	if ctx.off.size() > 0:
		res["off_screen"] = _look_cap(ctx.off)
	return res

## Back to front, as Godot draws: the 3D world first (far to near; the depth buffer really decides), then each 2D canvas by layer
## (the scene's own is 0, CanvasLayers in tree order), and inside one canvas by z, then tree order.
static func _draw_order(a: Dictionary, b: Dictionary) -> bool:
	var a3 := a.has("dist")
	var b3 := b.has("dist")
	if a3 != b3:
		return a3
	if a3:
		if a.far != b.far:
			return a.far > b.far
		return a.dist > b.dist if a.dist != b.dist else a.n < b.n
	if a.layer != b.layer:
		return a.layer < b.layer
	if a.c != b.c:
		return a.c < b.c
	if a.z != b.z:
		return a.z < b.z
	return a.n < b.n

## Gathers what n and everything under it draws. z: what its 2D children's z adds to; Godot starts again from 0 under a plain Node,
## a CanvasLayer or a top-level item. cv: [layer, canvas number] of the canvas being drawn into.
## An instanced scene is looked inside too (it is drawn); its parts are named by their path in the scene.
static func _look(n: Node, ctx: Dictionary, z: int, cv: Array) -> void:
	if n is Viewport and n != ctx.root:
		return # a SubViewport draws into a picture (its container is listed); a Window is another window
	var kids := n.get_children()
	if n is CanvasLayer:
		if not n.visible:
			ctx.hidden.append(str(ctx.root.get_path_to(n)))
			return
		ctx.canvases += 1
		for ch in kids:
			_look(ch, ctx, 0, [n.layer, ctx.canvases])
		return
	if n is CanvasItem:
		if not n.visible:
			ctx.hidden.append(str(ctx.root.get_path_to(n)))
			# what is under a plain Node is not hidden with it
			for ch in kids:
				if not (ch is CanvasItem):
					_look(ch, ctx, 0, cv)
			return
		var mz: int = n.z_index if (not n.z_as_relative or n.top_level) else z + n.z_index
		if n.y_sort_enabled:
			kids.sort_custom(func(a, b): return _look_y(a) < _look_y(b) or (_look_y(a) == _look_y(b) and a.get_index() < b.get_index()))
		for ch in kids:
			if ch is CanvasItem and ch.show_behind_parent:
				_look(ch, ctx, mz, cv)
		_look_add2d(n, ctx, mz, cv)
		for ch in kids:
			if not (ch is CanvasItem and ch.show_behind_parent):
				_look(ch, ctx, mz, cv)
		return
	if n is Node3D:
		if not n.visible:
			ctx.hidden.append(str(ctx.root.get_path_to(n)))
			for ch in kids:
				if not (ch is Node3D):
					_look(ch, ctx, 0, cv)
			return
		_look_add3d(n, ctx)
	for ch in kids:
		_look(ch, ctx, 0, cv)

static func _look_y(n: Node) -> float:
	return n.position.y if n is Node2D or n is Control else -INF

## The box a 2D node draws in, in its own space: local_rect's, plus a few kinds it does not know.
static func _look_rect(n: CanvasItem):
	if n is MeshInstance2D and n.mesh != null:
		var b: AABB = n.mesh.get_aabb()
		return Rect2(b.position.x, b.position.y, b.size.x, b.size.y)
	if n is GPUParticles2D:
		return n.visibility_rect
	return local_rect(n)

static func _look_add2d(n: CanvasItem, ctx: Dictionary, z: int, cv: Array) -> void:
	if n is CollisionShape2D or n is CollisionPolygon2D:
		return # only shown with Debug > Visible Collision Shapes
	var draws := false
	var s = n.get_script()
	if s is Script:
		for m in s.get_script_method_list():
			if m.name == "_draw":
				draws = true
				break
	# layout-only Controls draw nothing themselves
	if n is Control and not draws and (n.get_class() == "Control" or (n is Container and not (n is PanelContainer or n is SubViewportContainer))):
		return
	var lr = _look_rect(n)
	var what := _what(n)
	var t := screen_xform(n, ctx.view)
	var r: Rect2
	if lr != null:
		r = xform_rect(t, lr)
		if draws:
			what += ", and its script draws"
	elif draws or n is CPUParticles2D:
		# no size to know: the box is just where it is
		r = Rect2(t.origin, Vector2.ZERO)
		what += (", drawn by its script" if draws else "") + " (size unknown)"
	else:
		return
	ctx.n += 1
	ctx.items.append({"path": str(ctx.root.get_path_to(n)), "what": what, "r": r, "z": z, "layer": cv[0], "c": cv[1], "n": ctx.n})

static func _look_add3d(n: Node3D, ctx: Dictionary) -> void:
	var cam = ctx.view.get("cam3d")
	if cam == null or not (n is GeometryInstance3D):
		return
	if n.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY:
		return
	if n is CSGShape3D and not n.is_root_shape():
		return # a part of a CSG shape; the root one draws the result
	var path := str(ctx.root.get_path_to(n))
	if (n.layers & int(cam.mask)) == 0:
		ctx.hidden.append(path + " (not in the camera's cull mask)")
		return
	var b: AABB = n.global_transform * n.get_aabb()
	var sb = screen_box_3d(cam, ctx.view.size, b)
	if sb == null:
		ctx.off.append(path)
		return
	# listed by its farthest corner, so a floor or a wall comes before what stands on it or in front of it
	var far := 0.0
	for i in 8:
		far = maxf(far, -(cam.inv * b.get_endpoint(i)).z)
	ctx.n += 1
	ctx.items.append({"path": path, "what": _what(n), "r": sb, "dist": snappedf(-(cam.inv * b.get_center()).z, 0.1), "far": far, "n": ctx.n})

## Reads one value: "Player:position", "Player:position:x", "Player:stats:luck" (into a dictionary or array), "Hud/Score:text",
## ":score" (the scene root), "/root/Global:coins" or "Global:coins" (an autoload), "Player:is_on_floor" (a method that takes no
## arguments is called, and the rest digs into its answer, e.g. "Sprite:get_rect:size"), or just "Player" (its changed properties and
## live facts). Anything missing comes back as {"error": ...} saying what is there instead. Nothing here can raise a script error.
static func read(root: Node, p: String):
	var np := NodePath(p)
	var names := []
	for i in np.get_name_count():
		names.append(str(np.get_name(i)))
	var node_path := ("/" if np.is_absolute() else "") + "/".join(names)
	var n := node_at(root, node_path)
	if n == null:
		return {"error": no_node(root, node_path)}
	var subs := []
	for i in np.get_subname_count():
		subs.append(str(np.get_subname(i)))
	if subs.is_empty():
		var d := changed(n)
		var x := live_extras(n)
		if x.get("global_position") == d.get("position"):
			x.erase("global_position")
		d.merge(x, true)
		return d
	var first: String = subs[0]
	var here := node_path if node_path != "" else "."
	if n.has_method(first) and not _has_prop(n, first):
		var need := _required_args(n, first)
		if need > 0:
			return {"error": "%s.%s() needs %d argument%s; only methods that take none can be read" % [here, first, need, "" if need == 1 else "s"]}
		return _dig(n.call(first), subs.slice(1), here + ":" + first)
	if not (first in n):
		var names_here := []
		for q in n.get_property_list():
			if (int(q.usage) & (PROPERTY_USAGE_STORAGE | PROPERTY_USAGE_EDITOR | PROPERTY_USAGE_SCRIPT_VARIABLE)) != 0:
				names_here.append(str(q.name))
		var s = n.get_script()
		if s != null:
			for m in s.get_script_method_list():
				names_here.append(str(m.name))
		var near := _closest(first, names_here)
		return {"error": "%s (%s) has no property or method %s%s" % [here, n.get_class(), first, "; did you mean " + near + "?" if near != "" else ""]}
	return _dig(n.get(first), subs.slice(1), here + ":" + first)

## The node at a path from the scene root: "" or "." is the root, "/root/..." is absolute, and a first name that is an autoload
## (Global:coins) finds the autoload when the scene has no node of that name.
static func node_at(root: Node, path: String) -> Node:
	if path == "" or path == ".":
		return root
	if path.begins_with("/"):
		return root.get_node_or_null(path) if root.is_inside_tree() else null
	var n := root.get_node_or_null(path)
	if n == null and root.is_inside_tree() and not Engine.is_editor_hint() and ProjectSettings.has_setting("autoload/" + path.get_slice("/", 0)):
		n = root.get_tree().root.get_node_or_null(path)
	return n

## Why a path finds no node, said usefully: how far it got, what is there instead and the closest name.
static func no_node(root: Node, path: String) -> String:
	var at: Node = root
	var parts := Array(path.split("/", false))
	if path.begins_with("/") and root.is_inside_tree():
		at = root.get_tree().root
		if parts.size() > 0 and parts[0] == "root":
			parts.pop_front()
	var i := 0
	while i < parts.size():
		var nx := at.get_node_or_null(NodePath(str(parts[i])))
		if nx == null:
			break
		at = nx
		i += 1
	var where := str(root.get_path_to(at))
	if path.begins_with("/") and at.is_inside_tree():
		where = "/root" if at == at.get_tree().root else "/root/" + str(at.get_tree().root.get_path_to(at))
	var kids := at.get_children().map(func(c): return str(c.name))
	var missing: String = str(parts[i]) if i < parts.size() else path
	var msg := "no node %s: %s has no child %s" % [path, where, missing]
	var near := _closest(missing, kids)
	if near != "":
		msg += "; did you mean " + near + "?"
	if kids.is_empty():
		msg += " (it has no children)"
	else:
		msg += " (it has " + ", ".join(kids.slice(0, 12)) + (" and %d more" % (kids.size() - 12) if kids.size() > 12 else "") + ")"
	return msg

static func _closest(word: String, among: Array) -> String:
	var best := ""
	var score := 0.55
	for w in among:
		var s := word.to_lower().similarity(str(w).to_lower())
		if s > score:
			score = s
			best = str(w)
	return best

static func _has_prop(o: Object, name: String) -> bool:
	for q in o.get_property_list():
		if q.name == name:
			return true
	return false

## How many arguments a method needs (those with defaults not counted).
static func _required_args(o: Object, m: String) -> int:
	for d in o.get_method_list():
		if d.name == m:
			return d.args.size() - d.default_args.size()
	return o.get_method_argument_count(m)

## Digs into a value by keys: dictionary keys, array indexes, an object's properties, a vector's x or a rect's size. A bad key is an
## {"error": ...} naming what is there, never a script error.
static func _dig(v, keys: Array, label: String):
	for k in keys:
		var key := str(k)
		var ok := false
		var t := typeof(v)
		if t == TYPE_DICTIONARY:
			if v.has(key):
				v = v[key]
				ok = true
			elif key.is_valid_int() and v.has(int(key)):
				v = v[int(key)]
				ok = true
			else:
				return {"error": "%s has no key %s (it has %s)" % [label, key, ", ".join(v.keys().slice(0, 12).map(func(x): return str(x)))]}
		elif t == TYPE_OBJECT:
			if v != null and is_instance_valid(v) and key in v:
				v = v.get(key)
				ok = true
		elif t >= TYPE_ARRAY and t < TYPE_MAX:
			if key.is_valid_int() and int(key) < v.size() and int(key) >= -v.size():
				v = v[int(key)]
				ok = true
			else:
				return {"error": "%s has no index %s (it has %d items)" % [label, key, v.size()]}
		elif t != TYPE_NIL and key.is_valid_ascii_identifier():
			# a member of a built-in value (x of a Vector2, size of a Rect2, r of a Color): Expression reads it without raising errors
			var ex := Expression.new()
			if ex.parse("v." + key, ["v"]) == OK:
				var r = ex.execute([v], null, false, true)
				if not ex.has_execute_failed():
					v = r
					ok = true
		if not ok:
			var empty := t == TYPE_NIL or (t == TYPE_OBJECT and (v == null or not is_instance_valid(v)))
			return {"error": "%s is null (or freed), so it has no %s" % [label, key] if empty else "%s has no %s" % [label, key]}
		label += ":" + key
	return val(v)

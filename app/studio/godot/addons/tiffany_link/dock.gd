@tool
extends PanelContainer
## Tiffany's own conversation inside Godot. What is typed here goes to the plugin's inbox; the desktop picks it up,
## Tiffany builds, and her reply and live steps come back through show_reply(). Styled like the Workstation desktop.

signal asked(text: String)
signal open_desktop

const BG := Color("#07080b")
const CARD := Color("#10131a")
const WELL := Color("#0b0d12")
const RAISE := Color("#1b202c")
const LINE := Color("#232836")
const EDGE := Color("#3a4358")
const TEXT := Color("#eef1f7")
const SOFT := Color("#b6bdcc")
const DIM := Color("#8790a3")
const BLUE := Color("#5b9bff")
const GREEN := Color("#35d399")
const RED := Color("#ff6464")
const OOPS := Color("#ff9a9a")
const INK := Color("#05101f")
const IDEAS := ["Make the player jump", "Add enemies that chase me", "Add a score label"]
const NO_DESKTOP := "Open the desktop's chat to talk to Tiffany."

var s := 1.0
var _input: LineEdit
var _send: Button
var _scroll: ScrollContainer
var _hello: Control
var _talk: Control
var _you: Label
var _reply: RichTextLabel
var _steps: VBoxContainer
var _ideas: HFlowContainer
var _mark: Control
var _dot: Control
var _status: Label
var _busy := false
var _linked := false
var _spin := 0.0
var _spinners: Array = []
var _bolds: Array = []
var _bold: Font
var _note_until := 0

func _init() -> void:
	s = EditorInterface.get_editor_scale() if Engine.is_editor_hint() else 1.0
	name = "Tiffany"
	size_flags_vertical = SIZE_EXPAND_FILL
	custom_minimum_size = Vector2(250, 320) * s
	theme = _make_theme()
	add_theme_stylebox_override("panel", _box(BG, 0, Color.TRANSPARENT, 0, 14))
	_build()
	set_process(false)

func _notification(what: int) -> void:
	if what == NOTIFICATION_THEME_CHANGED or what == NOTIFICATION_ENTER_TREE:
		var b := get_theme_font("bold", "EditorFonts") if has_theme_font("bold", "EditorFonts") else null
		if b != null and b != _bold:
			_bold = b
			for n in _bolds:
				n.add_theme_font_override("font", b)

func _process(delta: float) -> void:
	_spin = fmod(_spin + delta * 5.5, TAU)
	for g in _spinners:
		if is_instance_valid(g):
			g.queue_redraw()
	_mark.queue_redraw()
	if _note_until > 0 and Time.get_ticks_msec() > _note_until:
		_note_until = 0
		_show_link()

# ---- what the plugin calls
func set_linked(on: bool) -> void:
	if on == _linked:
		return
	_linked = on
	_show_link()

func show_reply(text: String, steps: Array, done: bool) -> void:
	_hello.visible = false
	_talk.visible = true
	if text.strip_edges() != "":
		_reply.text = _bb(text)
	elif not done:
		_reply.text = "[color=#8790a3]" + ("Working on it…" if _linked else "Waiting for the desktop…") + "[/color]"
	for ch in _steps.get_children():
		_steps.remove_child(ch)
		ch.queue_free()
	_spinners.clear()
	for st in steps:
		if typeof(st) != TYPE_DICTIONARY:
			continue
		var state := str(st.get("state", "run"))
		if not state in ["run", "ok", "bad"]:
			state = "run"
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", _px(8))
		var g := _glyph(state, 15)
		g.size_flags_vertical = SIZE_FILL
		row.add_child(g)
		var l := Label.new()
		g.set_meta("line", l)
		l.text = str(st.get("label", ""))
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.size_flags_horizontal = SIZE_EXPAND_FILL
		l.custom_minimum_size.x = 1
		l.add_theme_font_size_override("font_size", _px(13))
		l.add_theme_color_override("font_color", TEXT if state == "run" else (OOPS if state == "bad" else SOFT))
		row.add_child(l)
		_steps.add_child(row)
		if state == "run":
			_spinners.append(g)
	_steps.visible = _steps.get_child_count() > 0
	_set_busy(not done)
	_to_end()

func note(text: String) -> void:
	_status.text = text
	_status.add_theme_color_override("font_color", SOFT)
	_note_until = Time.get_ticks_msec() + 3500
	set_process(true)

# ---- inside
func _ask(t: String) -> void:
	t = t.strip_edges()
	if t == "" or _busy:
		return
	_input.clear()
	_you.text = t
	show_reply("", [], false)
	asked.emit(t)

func _set_busy(on: bool) -> void:
	_busy = on
	_send.disabled = on
	_input.editable = not on
	_input.placeholder_text = "Tiffany is building…" if on else "Ask Tiffany…"
	for b in _ideas.get_children():
		b.disabled = on
	set_process(on or not _spinners.is_empty() or _note_until > 0)
	_mark.queue_redraw()

func _show_link() -> void:
	if _note_until > 0:
		return
	_status.text = "Linked to the desktop" if _linked else "Waiting for the desktop"
	_status.add_theme_color_override("font_color", DIM)
	_dot.queue_redraw()
	if not _busy and _spinners.is_empty():
		set_process(false)

func _to_end() -> void:
	if not is_inside_tree():
		return
	await get_tree().process_frame
	await get_tree().process_frame
	if is_instance_valid(_scroll):
		_scroll.scroll_vertical = int(_scroll.get_v_scroll_bar().max_value)

## A little Markdown into BBCode: **bold**, `code`, "- " lists and "# " headings, everything else as plain text.
func _bb(t: String) -> String:
	t = t.strip_edges().replace("[", "[lb]")
	var out := PackedStringArray()
	for line in t.split("\n"):
		var l := line
		if l.begins_with("- ") or l.begins_with("* "):
			l = "  •  " + l.substr(2)
		elif l.begins_with("#"):
			l = "[b]" + l.lstrip("# ") + "[/b]"
		out.append(l)
	t = "\n".join(out)
	t = RegEx.create_from_string("\\*\\*(.+?)\\*\\*").sub(t, "[b]$1[/b]", true)
	t = RegEx.create_from_string("`([^`\\n]+)`").sub(t, "[color=#a9c8ff][code]$1[/code][/color]", true)
	return t

func _px(v: float) -> int:
	return int(round(v * s))

func _box(bg: Color, r: float, border := Color.TRANSPARENT, bw := 0.0, pad := 0.0, pady := -1.0) -> StyleBoxFlat:
	var b := StyleBoxFlat.new()
	b.bg_color = bg
	b.set_corner_radius_all(_px(r))
	b.corner_detail = 10
	b.anti_aliasing = true
	if bw > 0.0:
		b.border_color = border
		b.set_border_width_all(maxi(1, _px(bw)))
	b.content_margin_left = _px(pad)
	b.content_margin_right = _px(pad)
	b.content_margin_top = _px(pad if pady < 0.0 else pady)
	b.content_margin_bottom = _px(pad if pady < 0.0 else pady)
	return b

func _button_look(t: Theme, type: String, normal: StyleBox, hover: StyleBox, pressed: StyleBox, disabled: StyleBox, fg: Color, fg_hover: Color, fg_off: Color, size: float) -> void:
	t.set_type_variation(type, "Button")
	t.set_stylebox("normal", type, normal)
	t.set_stylebox("hover", type, hover)
	t.set_stylebox("pressed", type, pressed)
	t.set_stylebox("hover_pressed", type, pressed)
	t.set_stylebox("disabled", type, disabled)
	t.set_stylebox("focus", type, _box(Color.TRANSPARENT, 11, Color(BLUE, 0.7), 1.5))
	for k in ["font_color", "font_focus_color"]:
		t.set_color(k, type, fg)
	for k in ["font_hover_color", "font_pressed_color", "font_hover_pressed_color"]:
		t.set_color(k, type, fg_hover)
	t.set_color("font_disabled_color", type, fg_off)
	t.set_font_size("font_size", type, _px(size))

func _make_theme() -> Theme:
	var t := Theme.new()
	t.set_color("font_color", "Label", SOFT)
	t.set_font_size("font_size", "Label", _px(13))
	_button_look(t, "TiffanyMain",
		_box(BLUE, 10, Color.TRANSPARENT, 0, 16, 7), _box(BLUE.lightened(0.14), 10, Color.TRANSPARENT, 0, 16, 7),
		_box(BLUE.darkened(0.12), 10, Color.TRANSPARENT, 0, 16, 7), _box(RAISE, 10, Color.TRANSPARENT, 0, 16, 7),
		INK, INK, DIM, 13.5)
	_button_look(t, "TiffanyChip",
		_box(Color(1, 1, 1, 0.035), 15, LINE, 1, 11, 5), _box(Color(BLUE, 0.1), 15, Color(BLUE, 0.55), 1, 11, 5),
		_box(Color(BLUE, 0.18), 15, BLUE, 1, 11, 5), _box(Color(1, 1, 1, 0.02), 15, Color(LINE, 0.6), 1, 11, 5),
		SOFT, TEXT, Color(DIM, 0.6), 12.5)
	_button_look(t, "TiffanyGhost",
		_box(Color.TRANSPARENT, 9, LINE, 1, 10, 5), _box(Color(1, 1, 1, 0.045), 9, EDGE, 1, 10, 5),
		_box(Color(1, 1, 1, 0.08), 9, EDGE, 1, 10, 5), _box(Color.TRANSPARENT, 9, LINE, 1, 10, 5),
		SOFT, TEXT, DIM, 12.5)
	t.set_stylebox("normal", "LineEdit", _box(WELL, 11, LINE, 1, 12, 8))
	t.set_stylebox("read_only", "LineEdit", _box(WELL, 11, Color(LINE, 0.6), 1, 12, 8))
	t.set_stylebox("focus", "LineEdit", _box(Color.TRANSPARENT, 11, BLUE, 1.5, 12, 8))
	t.set_color("font_color", "LineEdit", TEXT)
	t.set_color("font_uneditable_color", "LineEdit", DIM)
	t.set_color("font_placeholder_color", "LineEdit", DIM)
	t.set_color("caret_color", "LineEdit", BLUE)
	t.set_color("selection_color", "LineEdit", Color(BLUE, 0.35))
	t.set_font_size("font_size", "LineEdit", _px(14))
	t.set_color("default_color", "RichTextLabel", TEXT)
	t.set_color("selection_color", "RichTextLabel", Color(BLUE, 0.35))
	for k in ["normal_font_size", "bold_font_size", "italics_font_size"]:
		t.set_font_size(k, "RichTextLabel", _px(14))
	t.set_font_size("mono_font_size", "RichTextLabel", _px(13))
	t.set_constant("line_separation", "RichTextLabel", _px(3))
	t.set_stylebox("normal", "RichTextLabel", StyleBoxEmpty.new())
	t.set_stylebox("focus", "RichTextLabel", StyleBoxEmpty.new())
	t.set_stylebox("panel", "ScrollContainer", StyleBoxEmpty.new())
	t.set_stylebox("focus", "ScrollContainer", StyleBoxEmpty.new())
	return t

func _label(text: String, color: Color, size: float, wrap := false) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_color_override("font_color", color)
	l.add_theme_font_size_override("font_size", _px(size))
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.custom_minimum_size.x = 1
	return l

func _title_font() -> Font:
	var file := OS.get_environment("WINDIR").path_join("Fonts/bahnschrift.ttf")
	if OS.get_name() != "Windows" or not FileAccess.file_exists(file):
		return null
	var f := FontFile.new()
	if f.load_dynamic_font(file) != OK:
		return null
	var v := FontVariation.new()
	v.base_font = f
	v.variation_opentype = {TextServerManager.get_primary_interface().name_to_tag("wght"): 600}
	return v

func _build() -> void:
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", _px(12))
	add_child(col)

	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", _px(11))
	col.add_child(head)
	_mark = _glyph("mark", 30)
	head.add_child(_mark)
	var names := VBoxContainer.new()
	names.add_theme_constant_override("separation", 0)
	names.size_flags_horizontal = SIZE_EXPAND_FILL
	head.add_child(names)
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", _px(7))
	names.add_child(line)
	var title := _label("Tiffany", TEXT, 19)
	var tf := _title_font()
	if tf != null:
		title.add_theme_font_override("font", tf)
	line.add_child(title)
	_dot = _glyph("dot", 12)
	_dot.tooltip_text = "Whether the desktop is linked to this editor"
	_dot.mouse_filter = MOUSE_FILTER_PASS
	line.add_child(_dot)
	_status = _label("Waiting for the desktop", DIM, 12)
	_status.clip_text = true
	_status.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	names.add_child(_status)

	var rule := ColorRect.new()
	rule.color = LINE
	rule.custom_minimum_size.y = maxf(1.0, round(s))
	rule.mouse_filter = MOUSE_FILTER_IGNORE
	col.add_child(rule)

	_scroll = ScrollContainer.new()
	_scroll.size_flags_vertical = SIZE_EXPAND_FILL
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	col.add_child(_scroll)
	var inner := VBoxContainer.new()
	inner.size_flags_horizontal = SIZE_EXPAND_FILL
	inner.add_theme_constant_override("separation", _px(10))
	_scroll.add_child(inner)

	var hello := PanelContainer.new()
	hello.add_theme_stylebox_override("panel", _box(Color(1, 1, 1, 0.028), 14, Color(1, 1, 1, 0.06), 1, 15, 14))
	var hv := VBoxContainer.new()
	hv.add_theme_constant_override("separation", _px(6))
	hello.add_child(hv)
	var q := _label("What should we build?", TEXT, 15)
	_bolds.append(q)
	hv.add_child(q)
	hv.add_child(_label("Say it in your own words. Tiffany changes the scene and scripts while you watch, and Ctrl+Z undoes any step.", SOFT, 13, true))
	inner.add_child(hello)
	_hello = hello

	var talk := VBoxContainer.new()
	talk.add_theme_constant_override("separation", _px(8))
	talk.visible = false
	inner.add_child(talk)
	_talk = talk
	var you_m := MarginContainer.new()
	you_m.add_theme_constant_override("margin_left", _px(28))
	talk.add_child(you_m)
	var you := PanelContainer.new()
	you.add_theme_stylebox_override("panel", _box(RAISE, 13, Color.TRANSPARENT, 0, 13, 9))
	you_m.add_child(you)
	_you = _label("", TEXT, 13.5, true)
	you.add_child(_you)
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", _box(CARD, 14, LINE, 1, 14, 13))
	talk.add_child(card)
	var cv := VBoxContainer.new()
	cv.add_theme_constant_override("separation", _px(10))
	card.add_child(cv)
	var who := HBoxContainer.new()
	who.add_theme_constant_override("separation", _px(7))
	who.add_child(_glyph("mark", 14))
	var wl := _label("Tiffany", BLUE, 12)
	_bolds.append(wl)
	who.add_child(wl)
	cv.add_child(who)
	_reply = RichTextLabel.new()
	_reply.bbcode_enabled = true
	_reply.fit_content = true
	_reply.scroll_active = false
	_reply.selection_enabled = true
	_reply.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_reply.size_flags_horizontal = SIZE_EXPAND_FILL
	cv.add_child(_reply)
	_steps = VBoxContainer.new()
	_steps.add_theme_constant_override("separation", _px(7))
	_steps.visible = false
	cv.add_child(_steps)

	_ideas = HFlowContainer.new()
	_ideas.add_theme_constant_override("h_separation", _px(6))
	_ideas.add_theme_constant_override("v_separation", _px(6))
	for idea in IDEAS:
		var b := Button.new()
		b.text = idea
		b.theme_type_variation = "TiffanyChip"
		b.tooltip_text = "Ask Tiffany: " + idea
		b.pressed.connect(_ask.bind(idea))
		_ideas.add_child(b)
	col.add_child(_ideas)

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", _px(8))
	col.add_child(row)
	_input = LineEdit.new()
	_input.placeholder_text = "Ask Tiffany…"
	_input.size_flags_horizontal = SIZE_EXPAND_FILL
	_input.custom_minimum_size.y = _px(36)
	_input.text_submitted.connect(_ask)
	row.add_child(_input)
	_send = Button.new()
	_send.text = "Send"
	_send.theme_type_variation = "TiffanyMain"
	_send.tooltip_text = "Send (Enter)"
	_send.pressed.connect(func(): _ask(_input.text))
	_bolds.append(_send)
	row.add_child(_send)

	var open := Button.new()
	open.text = "Open in the desktop  ↗"
	open.theme_type_variation = "TiffanyGhost"
	open.tooltip_text = "Show this conversation in the desktop's chat"
	open.pressed.connect(func(): open_desktop.emit())
	col.add_child(open)

# ---- small drawn marks: Tiffany's orb, the link dot, and step states (running, done, failed)
func _glyph(kind: String, d: float) -> Control:
	var g := Control.new()
	g.custom_minimum_size = Vector2(d, d) * s
	g.size_flags_vertical = SIZE_SHRINK_CENTER
	g.mouse_filter = MOUSE_FILTER_IGNORE
	g.set_meta("kind", kind)
	g.draw.connect(_paint.bind(g))
	return g

func _paint(g: Control) -> void:
	var kind := str(g.get_meta("kind"))
	var c := g.size / 2.0
	var r := minf(g.size.x, g.size.y) / 2.0
	var w := maxf(1.4, 1.6 * s)
	if g.has_meta("line") and is_instance_valid(g.get_meta("line")):
		var l: Label = g.get_meta("line")
		var top := l.get_theme_stylebox("normal").get_margin(SIDE_TOP) if l.has_theme_stylebox("normal") else 0.0
		r = g.size.x / 2.0
		c = Vector2(r, top + l.get_line_height(0) / 2.0)
	if kind == "run":
		g.draw_arc(c, r * 0.7, 0.0, TAU, 40, Color(BLUE, 0.2), w, true)
		g.draw_arc(c, r * 0.7, _spin, _spin + TAU * 0.32, 20, BLUE, w, true)
	elif kind == "ok":
		g.draw_circle(c, r * 0.95, Color(GREEN, 0.15), true, -1.0, true)
		g.draw_polyline(PackedVector2Array([c + Vector2(-0.38, 0.02) * r, c + Vector2(-0.1, 0.3) * r, c + Vector2(0.4, -0.3) * r]), GREEN, w, true)
	elif kind == "bad":
		g.draw_circle(c, r * 0.95, Color(RED, 0.15), true, -1.0, true)
		var k := r * 0.3
		g.draw_line(c + Vector2(-k, -k), c + Vector2(k, k), RED, w, true)
		g.draw_line(c + Vector2(k, -k), c + Vector2(-k, k), RED, w, true)
	elif kind == "dot":
		if _linked:
			g.draw_circle(c, r * 0.95, Color(GREEN, 0.18), true, -1.0, true)
		g.draw_circle(c, r * 0.45, GREEN if _linked else EDGE, true, -1.0, true)
	elif kind == "mark":
		g.draw_circle(c, r, Color(BLUE, 0.1), true, -1.0, true)
		g.draw_circle(c, r * 0.66, Color(BLUE, 0.22), true, -1.0, true)
		g.draw_circle(c, r * 0.38, BLUE.lightened(0.2), true, -1.0, true)
		g.draw_circle(c - Vector2(r, r) * 0.12, r * 0.12, Color(1, 1, 1, 0.75), true, -1.0, true)
		if _busy and g == _mark:
			g.draw_arc(c, r * 0.92, _spin, _spin + TAU * 0.28, 24, BLUE, w, true)

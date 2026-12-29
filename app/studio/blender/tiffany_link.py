# Tiffany link: lets the desktop's AI work in this Blender window, live, in front of the person.
#
# Loaded with --python when the desktop starts Blender, so nothing is installed into anyone's Blender settings.
# It listens on 127.0.0.1 only, on a random port, and answers only requests that carry a random token.
# The port, the token and Blender's process id are written to the file named by TIFFANY_LINK_FILE,
# which only the desktop's engine reads. Every command runs on Blender's main thread through
# bpy.app.timers; the socket thread only reads requests and writes answers.
#
# Wire format: one JSON object per line, both ways.
#   ask:    {"token": "...", "id": 1, "cmd": "run" | "scene" | "snapshot" | "save" | "ping" | "quit" | "hand" | "inbox" | "reply", ...}
# "hand" shows Tiffany's hand (her ring) at what she works on; see "Tiffany's hand in the viewport" below.
#   answer: {"id": 1, "ok": true, ...} or {"id": 1, "ok": false, "error": "..."}
#
# Tiffany also lives inside Blender: a "Tiffany" tab in the 3D View's sidebar (N) and the same panel as a popup (Alt+Space).
# What the person types there waits in an inbox; the engine fetches it with "inbox" about every 700 ms while it is
# connected ({"items": [{"n": 1, "text": "..."} | {"open": true}]}), asks Tiffany, and streams her answer back with
# "reply" ({"n": 1, "text": "...", "steps": [{"label": "...", "state": "run" | "ok" | "bad"}], "done": false}).
# Those two are answered straight from the socket thread, so they never wait behind a long "run".
#
# On its first start in Blender's own (portable) settings it also gives Blender the desktop's look, once:
# the person's own later changes in Preferences stay theirs.

import bpy
import io
import os
import re
import sys
import json
import hmac
import time
import queue
import socket
import secrets
import tempfile
import textwrap
import threading
import traceback
import contextlib

LINE_MAX = 8 * 1024 * 1024       # one request may be at most this long
WAIT = 300.0                     # seconds a request waits for the main thread
TICK = 0.05                      # how often the main thread looks for work
LINKED = 3.0                     # the desktop counts as linked if it fetched the inbox this recently (seconds)
THEME_VERSION = 1                # raise it to give everyone the look again, once

_jobs = queue.Queue()
_names = {"bpy": bpy, "__name__": "__tiffany__"}   # one namespace, so names made in one run are there in the next
_state = {"server": None, "token": "", "port": 0, "file": ""}
_chat_lock = threading.Lock()    # _chat is shared by the socket threads and the main thread
_chat = {"inbox": [], "n": 0, "last": 0, "shown": 0, "prompts": {}, "polled": -1e9, "ask": None,
         "text": "", "steps": [], "done": True, "rev": 0}
_ui = {"key": None, "keys": []}


# ---- the commands (main thread only)

def _run(q):
    code = str(q.get("python", ""))
    out = io.StringIO()
    ok = True
    v = _view3d()  # run as if in the 3D view, so bpy.ops work the way they do for a person
    over = dict(window=v[0], area=v[1], region=v[2]) if v else {}
    try:
        compiled = compile(code, "<tiffany>", "exec")
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out), bpy.context.temp_override(**over):
            exec(compiled, _names)
    except Exception:
        ok = False
        out.write(traceback.format_exc(limit=6))
    # One undo step per command: the person can Ctrl+Z what Tiffany did, and Blender knows there is unsaved work
    first = next((l.strip() for l in code.splitlines() if l.strip() and not l.strip().startswith("#")), "")[:50]
    try:
        with bpy.context.temp_override(**over):
            bpy.ops.ed.undo_push(message="Tiffany: " + first)
    except Exception:
        pass
    _redraw()
    text = out.getvalue()
    if len(text) > 60000:
        text = text[:30000] + "\n... (cut) ...\n" + text[-30000:]
    return {"ok": ok, "out": text}


def _scene(q):
    s = bpy.context.scene
    objs = []
    for o in s.objects:
        d = {"name": o.name, "type": o.type, "location": [round(v, 3) for v in o.location],
             "rotation": [round(v, 3) for v in o.rotation_euler], "scale": [round(v, 3) for v in o.scale],
             "visible": o.visible_get(), "parent": o.parent.name if o.parent else None}
        if o.type == "MESH" and o.data:
            d["mesh"] = {"verts": len(o.data.vertices), "faces": len(o.data.polygons)}
        mats = [sl.material.name for sl in getattr(o, "material_slots", []) if sl.material]
        if mats:
            d["materials"] = mats
        if o.type == "LIGHT" and o.data:
            d["light"] = {"kind": o.data.type, "energy": round(o.data.energy, 2)}
        objs.append(d)
        if len(objs) >= 400:
            break
    mats = []
    for m in bpy.data.materials:
        if m.users == 0:
            continue
        md = {"name": m.name, "users": m.users}
        if m.use_nodes and m.node_tree:
            md["nodes"] = [n.bl_idname for n in m.node_tree.nodes][:20]
        mats.append(md)
    cam = s.camera
    return {"ok": True,
            "file": bpy.data.filepath or None, "dirty": bpy.data.is_dirty, "scene": s.name,
            "engine": s.render.engine, "frames": [s.frame_start, s.frame_end, s.frame_current], "fps": s.render.fps,
            "resolution": [s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage],
            "camera": {"name": cam.name, "location": [round(v, 3) for v in cam.location],
                       "rotation": [round(v, 3) for v in cam.rotation_euler]} if cam else None,
            "objects": objs, "count": len(s.objects), "materials": mats[:200],
            "collections": [c.name for c in bpy.data.collections][:100],
            "blender": bpy.app.version_string}


def _view3d():
    """The biggest 3D view in any open window, with its window and main region."""
    best = None
    wm = bpy.context.window_manager
    for win in (wm.windows if wm else []):
        for area in win.screen.areas:
            if area.type != "VIEW_3D":
                continue
            region = next((r for r in area.regions if r.type == "WINDOW"), None)
            if region and (best is None or area.width * area.height > best[1].width * best[1].height):
                best = (win, area, region)
    return best


def _redraw():
    """Every open window shows the change at once."""
    try:
        for win in bpy.context.window_manager.windows:
            for area in win.screen.areas:
                area.tag_redraw()
    except Exception:
        pass


def _snapshot(q):
    size = max(160, min(1600, int(q.get("size", 800) or 800)))
    path = os.path.join(tempfile.gettempdir(), "tiffany-blender-%d.png" % os.getpid())
    s = bpy.context.scene
    r = s.render
    keep = (r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath, r.image_settings.file_format,
            r.image_settings.color_mode)
    v = _view3d()
    how = "viewport"
    try:
        if v:
            win, area, region = v
            w, h = region.width, region.height
        else:
            win, area, region = (bpy.context.window_manager.windows[0] if bpy.context.window_manager.windows else None), None, None
            w, h = keep[0], keep[1]
            how = "camera"
        k = size / float(max(w, h, 1))
        r.resolution_x, r.resolution_y, r.resolution_percentage = max(16, int(w * k)), max(16, int(h * k)), 100
        r.image_settings.file_format = "PNG"
        r.image_settings.color_mode = "RGB"
        r.filepath = path
        over = {}
        if win:
            over["window"] = win
        if area:
            over.update(area=area, region=region)
        space = area.spaces.active if area else None
        shown = space.overlay.show_overlays if space else None
        if space and not q.get("overlays"):
            space.overlay.show_overlays = False  # a clean picture; put back before the screen next draws
        try:
            with bpy.context.temp_override(**over):
                bpy.ops.render.opengl(write_still=True, view_context=bool(area))
        finally:
            if space:
                space.overlay.show_overlays = shown
    finally:
        (r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath, r.image_settings.file_format,
         r.image_settings.color_mode) = keep
    if not os.path.isfile(path):
        return {"ok": False, "error": "The viewport could not be drawn to a picture."}
    return {"ok": True, "path": path, "how": how, "size": os.path.getsize(path)}


def _save(q):
    p = str(q.get("path", "") or "").strip()
    if p:
        p = os.path.abspath(os.path.expanduser(p))
        if not p.lower().endswith(".blend"):
            p += ".blend"
        os.makedirs(os.path.dirname(p), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=p, check_existing=False)
    elif bpy.data.filepath:
        bpy.ops.wm.save_mainfile()
    else:
        return {"ok": False, "error": "This scene has never been saved, so give a path to save it to."}
    return {"ok": True, "path": bpy.data.filepath}


def _open(q):
    p = os.path.abspath(str(q.get("path", "")))
    if not os.path.isfile(p):
        return {"ok": False, "error": "There is no file at " + p}
    bpy.ops.wm.open_mainfile(filepath=p)
    return {"ok": True, "path": bpy.data.filepath}


def _quit(q):
    """Quits a moment later, so this answer is sent first. In the main window, so unsaved changes are asked about as usual."""
    def later():
        wm = bpy.context.window_manager
        win = wm.windows[0] if wm and wm.windows else None
        with bpy.context.temp_override(**({"window": win} if win else {})):
            bpy.ops.wm.quit_blender("INVOKE_DEFAULT")  # invoked, so unsaved changes are asked about
        return None
    bpy.app.timers.register(later, first_interval=0.2)
    return {"ok": True}


def _ping(q):
    return {"ok": True, "pid": os.getpid(), "blender": bpy.app.version_string, "file": bpy.data.filepath or None,
            "ui": not bpy.app.background}


# ---- Tiffany's hand in the viewport (main thread only)
# Her ring of cubes, small and glowing, drawn over the 3D view at the object or vertex group she is working on, with a short caption beside it.
# Before a step it glides there (0.4 s) and presses with a ripple; the view eases over to frame it, but only if the person has left the view alone
# for a few seconds. Redraws are asked for only while something moves; once she rests the ring stays still, and a few seconds after her last step
# the draw handler is removed, so nothing is drawn or timed at all. "calm" (Less motion) makes it jump and never moves the view.
#   ask: {"cmd": "hand", "target": "Tree" | "Tree:Leaves" | null, "say": "Shaping the trunk", "after": false, "press": true, "calm": false}
#        ({"peek": true} only says whether it is drawing or timing anything; {"off": true} takes it away at once)
#   answer: {"ok": true, "found": true, "lead": 400, "framed": true}

HAND_GLIDE = 0.4     # seconds to glide to a new spot
HAND_LINGER = 4.0    # seconds the ring stays after her last step
HAND_QUIET = 3.0     # the view is moved only if the person has not moved it for this long
HAND_RGB = (0.357, 0.608, 1.0)
_hand = {"handle": None, "where": None, "target": None, "say": "", "from": None, "last": None, "t0": 0.0, "dur": 0.0, "press": -1.0,
         "until": 0.0, "busy_until": 0.0, "calm": False, "ticking": False, "seen": None, "user": -1e9, "watch": 0, "view": None}


def _hand_where(target):
    """The middle and size of target ("Object" or "Object:VertexGroup") in the scene, or None."""
    from mathutils import Vector
    name, _, group = str(target or "").partition(":")
    o = bpy.data.objects.get(name) if name else None
    if o is None:
        return None
    mw = o.matrix_world
    if group and o.type == "MESH" and o.data and group in o.vertex_groups:
        gi = o.vertex_groups[group].index
        pts = [mw @ v.co for v in o.data.vertices[:50000] if any(g.group == gi and g.weight > 0 for g in v.groups)]
        if pts:
            c = sum(pts, Vector()) / len(pts)
            return c, max(0.05, max((p - c).length for p in pts))
    corners = [mw @ Vector(b) for b in o.bound_box]
    c = sum(corners, Vector()) / 8.0
    return c, max(0.05, max((p - c).length for p in corners))


def _hand_redraw():
    try:
        for win in bpy.context.window_manager.windows:
            for area in win.screen.areas:
                if area.type == "VIEW_3D":
                    area.tag_redraw()
    except Exception:
        pass


def _hand_matrix(v):
    try:
        return tuple(round(x, 5) for row in v[2].data.view_matrix for x in row) if v and v[2].data else None
    except Exception:
        return None


def _hand_watch():
    """About four times a second: has the person moved the view? (Only a comparison of numbers: nothing is drawn.)"""
    h = _hand
    h["watch"] = (h["watch"] + 1) % 5
    if h["watch"] or bpy.app.background or time.monotonic() < h["busy_until"]:
        return
    m = _hand_matrix(_view3d())
    if h["seen"] is not None and m != h["seen"]:
        h["user"] = time.monotonic()
    h["seen"] = m


def _hand_ring(x, y, now, k):
    import gpu
    import math
    from gpu_extras.batch import batch_for_shader
    h = _hand
    u = bpy.context.preferences.system.ui_scale
    try:
        sh = gpu.shader.from_builtin("SMOOTH_COLOR")
    except Exception:
        sh = gpu.shader.from_builtin("2D_SMOOTH_COLOR")
    pos, col = [], []

    def quad(cx, cy, s, a, c):
        ca, sa = math.cos(a), math.sin(a)
        pts = [(cx + (dx * ca - dy * sa) * s, cy + (dx * sa + dy * ca) * s, 0.0) for dx, dy in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5))]
        for i in (0, 1, 2, 0, 2, 3):
            pos.append(pts[i])
            col.append(c)

    def ring(cx, cy, r0, r1, c, n=40):
        for i in range(n):
            a0, a1 = i / n * math.tau, (i + 1) / n * math.tau
            p = [(cx + math.cos(a) * r, cy + math.sin(a) * r, 0.0) for a, r in ((a0, r0), (a1, r0), (a1, r1), (a0, r1))]
            for j in (0, 1, 2, 0, 2, 3):
                pos.append(p[j])
                col.append(c)

    r, g, b = HAND_RGB
    ring(x, y, 0.0, 9 * u, (r, g, b, 0.10))
    spin = (k if k < 1 else 0.0) * 4 * math.tau / 14  # turns four cube spacings while gliding, so it ends as it began
    tilt = math.radians(-10)
    for i in range(14):
        a = i / 14.0 * math.tau + spin
        ex, ey = math.cos(a) * 12.5 * u, math.sin(a) * 7.3 * u
        px, py = x + ex * math.cos(tilt) - ey * math.sin(tilt), y + ex * math.sin(tilt) + ey * math.cos(tilt)
        d = (1 - math.sin(a)) / 2  # the lower half is the front: bigger and brighter
        s = (3.2 + 1.9 * d) * u
        quad(px, py, s * 2.6, a + 0.785, (r, g, b, 0.10 + 0.12 * d))
        quad(px, py, s, a + 0.785, (0.75 + 0.25 * d, 0.85 + 0.15 * d, 1.0, 0.35 + 0.65 * d))
    if h["press"] >= 0 and 0 <= now - h["press"] < 0.45:
        t = (now - h["press"]) / 0.45
        rr = (7 + 20 * (1 - (1 - t) ** 3)) * u
        ring(x, y, rr, rr + 1.6 * u, (0.55, 0.73, 1.0, 0.9 * (1 - t)))
    batch_for_shader(sh, "TRIS", {"pos": pos, "color": col}).draw(sh)


def _hand_bubble(x, y, text):
    import gpu
    import blf
    from gpu_extras.batch import batch_for_shader
    u = bpy.context.preferences.system.ui_scale
    blf.size(0, 12 * u)
    w, th = blf.dimensions(0, text)
    pad, hgt = 8 * u, 22 * u
    region = bpy.context.region
    if region and x + w + 2 * pad > region.width - 6:
        x = x - 48 * u - w - 2 * pad  # no room on the right: the bubble goes on the left
    y0 = y - hgt / 2
    try:
        sh = gpu.shader.from_builtin("UNIFORM_COLOR")
    except Exception:
        sh = gpu.shader.from_builtin("2D_UNIFORM_COLOR")

    def rect(x0, y0, x1, y1, c):
        sh.uniform_float("color", c)
        batch_for_shader(sh, "TRIS", {"pos": [(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y0, 0), (x1, y1, 0), (x0, y1, 0)]}).draw(sh)

    x1, y1 = x + w + 2 * pad, y0 + hgt
    rect(x - 1, y0 - 1, x1 + 1, y1 + 1, (0.36, 0.61, 1.0, 0.45))
    rect(x, y0, x1, y1, (0.03, 0.035, 0.05, 0.88))
    blf.color(0, 0.93, 0.95, 0.97, 1.0)
    blf.position(0, x + pad, y0 + (hgt - th) / 2 + 1, 0)
    blf.draw(0, text)


def _hand_draw():
    h = _hand
    try:
        import gpu
        from mathutils import Vector
        from bpy_extras import view3d_utils
        sp, region, rv3d = bpy.context.space_data, bpy.context.region, bpy.context.region_data
        if not region or not rv3d or (sp and not sp.overlay.show_overlays):
            return  # overlays off (and Tiffany's own clean snapshots): no ring
        now = time.monotonic()
        to = view3d_utils.location_3d_to_region_2d(region, rv3d, h["where"][0]) if h["where"] else None
        if to is None:
            to = Vector((h["last"][0], h["last"][1])) if h["last"] else Vector((region.width * 0.5, region.height * 0.5))
        k = 1.0 if h["calm"] or h["dur"] <= 0 else min(1.0, (now - h["t0"]) / h["dur"])
        p = to
        if k < 1 and h["from"] is not None:
            f = Vector(h["from"])
            e = 4 * k * k * k if k < 0.5 else 1 - (-2 * k + 2) ** 3 / 2
            d = to - f
            nrm = Vector((-d.y, d.x))
            if nrm.y < 0:
                nrm = -nrm  # bow upwards
            c = (f + to) / 2 + (nrm.normalized() * min(90.0, d.length * 0.22) if d.length > 1 else Vector((0, 0)))
            p = f * (1 - e) ** 2 + c * 2 * (1 - e) * e + to * e * e
        v = _view3d()
        if v and sp == v[1].spaces.active:
            h["last"] = (p.x, p.y)  # where it is in the biggest view: the next glide starts here
        gpu.state.blend_set("ALPHA")
        _hand_ring(p.x, p.y, now, k)
        if h["say"]:
            _hand_bubble(p.x + 24 * bpy.context.preferences.system.ui_scale, p.y, h["say"])
        gpu.state.blend_set("NONE")
    except Exception:
        traceback.print_exc()
        _hand_stop()


def _hand_tick():
    """Asks for redraws only while the ring glides, presses or the view eases over; then stops by itself."""
    h = _hand
    now = time.monotonic()
    if h["handle"] is not None and now < max(h["t0"] + h["dur"], h["press"] + 0.45, h["busy_until"]) + 0.02:
        _hand_redraw()
        return 1 / 60.0
    h["ticking"] = False
    _hand_redraw()
    return None


def _hand_rest():
    """A few seconds after her last step the ring goes: the draw handler is removed and nothing more is drawn."""
    left = _hand["until"] - time.monotonic()
    if left > 0.05:
        return left
    _hand_stop()
    return None


def _hand_stop():
    h = _hand
    if h["handle"] is not None:
        try:
            bpy.types.SpaceView3D.draw_handler_remove(h["handle"], "WINDOW")
        except Exception:
            pass
        h["handle"] = None
        _hand_redraw()
    h.update(where=None, target=None, say="", last=None, view=None)


def _hand_frame(v, where):
    """Eases the biggest 3D view over (0.4 s) so it is centred on where she works, zooming only if it is far too big or too small."""
    rv3d = v[2].data
    if rv3d is None or rv3d.view_perspective == "CAMERA":
        return False
    c, r = where
    d0, d1 = rv3d.view_distance, rv3d.view_distance
    if r * 2.2 > d0:
        d1 = r * 3.0
    elif r * 25 < d0:
        d1 = r * 8.0
    a = rv3d.view_location.copy()
    if (a - c).length < 1e-4 and abs(d1 - d0) < 1e-4:
        return False
    t0 = time.monotonic()
    _hand["busy_until"] = t0 + HAND_GLIDE + 0.1

    def step():
        k = min(1.0, (time.monotonic() - t0) / HAND_GLIDE)
        e = 1 - (1 - k) ** 3
        try:
            rv3d.view_location = a.lerp(c, e)
            rv3d.view_distance = d0 + (d1 - d0) * e
        except Exception:
            return None
        if k >= 1:
            _hand["seen"] = _hand_matrix(_view3d())  # her own move: not the person's
            return None
        return 1 / 60.0

    bpy.app.timers.register(step, first_interval=0.0)
    return True


def _hand_cmd(q):
    h = _hand
    if bpy.app.background:
        return {"ok": True, "ui": False}
    if q.get("peek"):  # only looks: is anything drawn or timed now?
        return {"ok": True, "drawing": h["handle"] is not None, "ticking": h["ticking"], "target": h["target"], "say": h["say"]}
    if q.get("off"):
        _hand_stop()
        return {"ok": True}
    now = time.monotonic()
    target = q.get("target") or None
    where = _hand_where(target)
    if where is None and q.get("after"):
        o = bpy.context.view_layer.objects.active  # made just now and not named: the object it left chosen
        where = _hand_where(o.name) if o else None
        target = o.name if o else target
    if where is None and q.get("after"):
        where, target = h["where"], h["target"]
    moved = where is not None and (h["where"] is None or (where[0] - h["where"][0]).length > 1e-4)
    h["calm"] = bool(q.get("calm"))
    h["say"] = str(q.get("say") or "")[:64]
    first = h["handle"] is None
    if first:
        h["handle"] = bpy.types.SpaceView3D.draw_handler_add(_hand_draw, (), "WINDOW", "POST_PIXEL")
        bpy.app.timers.register(_hand_rest, first_interval=HAND_LINGER)
    if moved or (first and where is None):
        h["from"] = h["last"]
        h["t0"], h["dur"] = now, (0.0 if h["calm"] or h["from"] is None else HAND_GLIDE)
    if where is not None:
        h["where"], h["target"] = where, target
    press = bool(q.get("press", True)) and (moved or not q.get("after"))
    if press:
        h["press"] = h["t0"] + h["dur"] if moved else now
    h["until"] = now + HAND_LINGER
    v = _view3d()
    framed = bool(moved and not h["calm"] and v and now - h["user"] > HAND_QUIET and _hand_frame(v, where))
    if not h["ticking"]:
        h["ticking"] = True
        bpy.app.timers.register(_hand_tick, first_interval=0.0)
    _hand_redraw()
    return {"ok": True, "found": where is not None, "target": target, "lead": int(h["dur"] * 1000) if moved else 0, "framed": framed,
            "quiet": round(now - h["user"], 1)}


CMDS = {"run": _run, "scene": _scene, "snapshot": _snapshot, "save": _save, "open": _open, "quit": _quit, "ping": _ping, "hand": _hand_cmd}


# ---- Tiffany's own conversation in Blender (socket thread: only _chat, under its lock, never bpy)

def _inbox(q):
    """What the person typed or pressed in the panel since the last look; it also tells the panel the desktop is there."""
    with _chat_lock:
        items, _chat["inbox"] = _chat["inbox"], []
        _chat["polled"] = time.monotonic()
        if "ask" in q:
            _chat["ask"] = bool(q.get("ask"))
    return {"ok": True, "items": items}


def _reply(q):
    """Tiffany's answer so far: the panel redraws from it on the main thread."""
    steps = []
    for s in (q.get("steps") or [])[-12:]:
        if isinstance(s, dict):
            st = s.get("state")
            steps.append({"label": str(s.get("label", ""))[:160], "state": st if st in ("run", "ok", "bad") else "run"})
    n = q.get("n")
    n = n if isinstance(n, int) and not isinstance(n, bool) else None
    with _chat_lock:
        if n is not None and (n < _chat["shown"] or n > _chat["n"]):
            return {"ok": True, "old": True}  # an older question's answer, or one from before Blender restarted
        if n is not None:
            _chat["shown"] = n
        _chat.update(text=str(q.get("text", "") or "")[-8000:], steps=steps, done=bool(q.get("done")), rev=_chat["rev"] + 1)
    return {"ok": True}


QUICK = {"inbox": _inbox, "reply": _reply}


def _tick():
    try:
        _hand_watch()
    except Exception:
        pass
    for _ in range(8):
        try:
            q, box = _jobs.get_nowait()
        except queue.Empty:
            break
        try:
            r = CMDS[q["cmd"]](q)
        except Exception as e:
            r = {"ok": False, "error": "".join(traceback.format_exception_only(type(e), e)).strip()}
        box["r"] = r
        box["done"].set()
    return TICK


# ---- the desktop's look (main thread, once)

def _c(h, a=None):
    h = h.lstrip("#")
    v = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return v + [a] if a is not None else v


# The desktop's palette: OLED black, dark glass greys, soft text, one blue accent, one green
BLACK, VOID, BASE, RAISED = _c("000000"), _c("05060a"), _c("08090d"), _c("0b0d12")
GLASS, GLASS2, WIDGET, LINE, LINE2 = _c("101218"), _c("161a22"), _c("1b1f28"), _c("262b36"), _c("323846")
TEXT, TEXT2, MUTED = _c("eef1f7"), _c("b6bdcc"), _c("8790a3")
ACCENT, DEEP, SOFT, GREEN, WHITE, NONE = _c("5b9bff"), _c("3b78e7"), _c("8cbaff"), _c("35d399"), _c("ffffff"), [0, 0, 0, 0]


def _w(outline=LINE, outline_sel=None, inner=WIDGET, inner_sel=DEEP, item=MUTED, text=TEXT, text_sel=WHITE, roundness=0.5):
    return {"outline": outline, "outline_sel": outline_sel or outline, "inner": inner, "inner_sel": inner_sel, "item": item,
            "text": text, "text_sel": text_sel, "roundness": roundness, "show_shaded": False}


def _theme_spec():
    t = {}
    ui = "user_interface."
    widgets = {
        "wcol_regular": _w(), "wcol_tool": _w(inner=GLASS2, item=TEXT), "wcol_toolbar_item": _w(outline=NONE, inner=GLASS, item=TEXT),
        "wcol_radio": _w(inner=GLASS2, item=TEXT2, text=TEXT2), "wcol_toggle": _w(item=TEXT2),
        "wcol_text": _w(inner=_c("0a0c10"), inner_sel=_c("0e1117"), item=_c("5b9bff", 0.35)),
        "wcol_option": _w(outline=LINE2, item=WHITE), "wcol_num": _w(inner=GLASS2, inner_sel=_c("0e1117")),
        "wcol_numslider": _w(inner=GLASS2, inner_sel=_c("0e1117"), item=_c("3b78e7", 0.8)),
        "wcol_box": _w(outline=_c("ffffff", 0.06), inner=_c("0a0c10", 0.6), inner_sel=WIDGET, item=RAISED, text=TEXT2),
        "wcol_menu": _w(inner=GLASS2, item=TEXT2),
        "wcol_pulldown": _w(outline=NONE, inner=NONE, inner_sel=_c("ffffff", 0.07), item=_c("ffffff", 0.56), text=TEXT2, text_sel=TEXT),
        "wcol_menu_back": _w(outline=_c("ffffff", 0.08), inner=_c("0b0d12", 0.97), item=TEXT2, text=MUTED),
        "wcol_pie_menu": _w(outline=_c("ffffff", 0.08), inner=_c("0b0d12", 0.95), item=LINE2),
        "wcol_tooltip": _w(outline=_c("ffffff", 0.08), inner=_c("0b0d12", 0.98), item=TEXT2),
        "wcol_menu_item": _w(outline=NONE, inner=NONE, inner_sel=_c("3b78e7", 0.9), item=_c("ffffff", 0.56)),
        "wcol_scroll": _w(outline=NONE, inner=NONE, inner_sel=_c("ffffff", 0.3), item=LINE2, roundness=1.0),
        "wcol_progress": _w(inner=GLASS2, item=ACCENT),
        "wcol_list_item": _w(outline=NONE, outline_sel=_c("5b9bff", 0.5), inner=_c("ffffff", 0), inner_sel=_c("3b78e7", 0.35),
                             item=_c("ffffff", 0.2), text=TEXT2),
        "wcol_tab": _w(outline=RAISED, inner=RAISED, inner_sel=GLASS2, item=RAISED, text=MUTED, text_sel=TEXT),
    }
    for name, props in widgets.items():
        for k, v in props.items():
            t[ui + name + "." + k] = v
    t.update({ui + "wcol_state.success": GREEN + [1.0], ui + "wcol_state.info": _c("5b9bff", 0.45),
              ui + "wcol_state.warning": _c("e9a23b"), ui + "wcol_state.error": _c("ff4d6a", 0.65)})
    t.update({ui + k: v for k, v in {
        "menu_shadow_fac": 0.55, "menu_shadow_width": 14, "icon_saturation": 0.55, "widget_emboss": [0, 0, 0, 0.3],
        "link": ACCENT, "editor_border": BLACK, "editor_outline": _c("ffffff", 0.05), "editor_outline_active": _c("5b9bff", 0.55),
        "widget_text_cursor": ACCENT, "panel_roundness": 0.6, "panel_header": _c("14171e"), "panel_back": _c("101218", 0.94),
        "panel_sub_back": [0, 0, 0, 0.25], "panel_outline": _c("ffffff", 0.07), "panel_title": TEXT, "panel_text": TEXT2,
        "panel_active": ACCENT, "transparent_checker_primary": _c("1b1e25"), "transparent_checker_secondary": _c("121419"),
        "icon_modifier": _c("5b9bff", 1.0), "gizmo_primary": _c("f5d76e"), "gizmo_secondary": _c("7fdcff")}.items()})
    t.update({"regions.sidebars.back": _c("0a0c10", 0.0), "regions.sidebars.tab_back": _c("06070a", 0.85),
              "regions.asset_shelf.back": _c("0b0d12", 0.92), "regions.asset_shelf.header_back": RAISED,
              "regions.channels.back": RAISED, "regions.channels.text": TEXT2, "regions.channels.text_selected": ACCENT,
              "regions.scrubbing.back": RAISED, "regions.scrubbing.text": MUTED})
    # Every editor: near-black, the busiest ones the deepest; headers in raised glass
    backs = {"properties": RAISED, "outliner": BASE, "text_editor": _c("07080b"), "node_editor": VOID, "sequence_editor": VOID,
             "info": VOID, "console": VOID, "file_browser": BASE, "image_editor": BASE, "graph_editor": BASE, "nla_editor": BASE,
             "dopesheet_editor": BASE, "clip_editor": BASE, "preferences": RAISED, "spreadsheet": BASE, "topbar": BLACK, "statusbar": BLACK}
    quiet = {"outliner", "graph_editor", "nla_editor", "dopesheet_editor", "clip_editor", "sequence_editor", "info", "spreadsheet"}
    for ed, back in backs.items():
        t[ed + ".space.back"] = back
        t[ed + ".space.header"] = BLACK + [1.0] if ed in ("topbar", "statusbar") else _c("0b0d12", 0.92)
        t[ed + ".space.text"] = MUTED if ed == "statusbar" else TEXT2 if ed in quiet else TEXT
        t[ed + ".space.text_hi"] = WHITE
    # The 3D view: a studio gradient down to true black, a quiet grid, selection in the accent blue
    v = "view_3d."
    t.update({v + "space.gradients.background_type": "LINEAR", v + "space.gradients.high_gradient": _c("121722"),
              v + "space.gradients.gradient": BLACK, v + "space.header": _c("0b0d12", 0.82), v + "space.text": TEXT2,
              v + "space.text_hi": TEXT,
              v + "grid": _c("3a4150", 0.4), v + "grid_major": _c("4a5263", 0.65), v + "grid_axis_brightness": 0.35,
              v + "wire": _c("5a6274"), v + "wire_edit": MUTED, v + "camera": MUTED, v + "empty": MUTED, v + "speaker": MUTED,
              v + "light": _c("8790a3", 0.5), v + "vertex": MUTED, v + "gp_vertex": MUTED, v + "camera_path": MUTED,
              v + "view_overlay": TEXT2, v + "object_selected": DEEP, v + "object_active": SOFT,
              v + "vertex_select": ACCENT, v + "edge_select": ACCENT, v + "edge_mode_select": SOFT,
              v + "face_select": _c("5b9bff", 0.18), v + "face_mode_select": _c("5b9bff", 0.22), v + "editmesh_active": _c("ffffff", 0.25),
              v + "bone_pose": ACCENT, v + "bone_pose_active": SOFT, v + "clipping_border_3d": _c("262b36", 1.0)})
    n = "node_editor."
    t.update({n + "grid": _c("191c24"), n + "node_selected": ACCENT, n + "node_active": WHITE, n + "wire_inner": MUTED,
              n + "wire_select": _c("5b9bff", 0.9), n + "node_backdrop": _c("15181f", 1.0), n + "frame_node": _c("0b0d12", 0.8),
              n + "node_outline": _c("ffffff", 0.1)})
    t.update({"outliner.match": GREEN, "outliner.selected_highlight": _c("16263f"), "outliner.active": _c("1f3a66"),
              "outliner.selected_object": ACCENT, "outliner.active_object": SOFT, "outliner.row_alternate": _c("ffffff", 0.015),
              "properties.match": ACCENT, "preferences.match": ACCENT, "common.anim.playhead": ACCENT + [1.0],
              "graph_editor.grid": _c("14171e"), "dopesheet_editor.grid": _c("0d0f14"), "nla_editor.grid": _c("14171e"),
              "sequence_editor.grid": _c("14171e"), "image_editor.grid": _c("14171e", 1.0), "clip_editor.grid": _c("0d0f14", 1.0)})
    s = "text_editor."
    t.update({s + "line_numbers_background": _c("07080b"), s + "line_numbers": _c("4a5263"), s + "selected_text": _c("1d2e4d"),
              s + "cursor": ACCENT, s + "syntax_builtin": ACCENT, s + "syntax_string": GREEN, s + "syntax_numbers": _c("ffb86b"),
              s + "syntax_comment": _c("6b7385"), s + "syntax_reserved": _c("c792ea"), s + "syntax_special": _c("7fdbca"),
              s + "syntax_symbols": TEXT2, s + "syntax_preprocessor": _c("f78c6c")})
    t.update({"console.line_output": TEXT2, "console.line_input": TEXT, "console.line_info": GREEN, "console.line_error": _c("ff6b81"),
              "console.cursor": ACCENT, "console.select": _c("5b9bff", 0.25)})
    return t


def _set(root, path, value):
    *parts, last = path.split(".")
    o = root
    for p in parts:
        o = getattr(o, p)
    cur = getattr(o, last)
    if isinstance(value, list) and hasattr(cur, "__len__") and not isinstance(cur, str):
        value = (list(value) + [1.0] * len(cur))[:len(cur)]  # RGB or RGBA, whichever this one is
    setattr(o, last, value)


def _apply_theme():
    """The look itself, on Blender's active theme. Returns the names this Blender does not know (none, normally)."""
    th = bpy.context.preferences.themes[0]
    bad = []
    for path, value in _theme_spec().items():
        try:
            _set(th, path, value)
        except Exception:
            bad.append(path)
    try:
        th.name = "Tiffany"
        bpy.types.USERPREF_MT_interface_theme_presets.bl_label = "Tiffany"  # what the theme menus (and the first-run setup) show
    except Exception:
        pass
    font =os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "SegUIVar.ttf")  # the desktop's Segoe UI Variable
    if os.path.isfile(font):
        try:
            bpy.context.preferences.view.font_path_ui = font
        except Exception:
            bad.append("view.font_path_ui")
    return bad


def _private_config(cfg):
    """True if these settings belong to this Blender alone: the portable folder beside it, or one chosen for it on purpose."""
    here = os.path.normcase(os.path.dirname(os.path.abspath(bpy.app.binary_path or "")))
    cfg = os.path.normcase(os.path.abspath(cfg or ""))
    return bool(here) and cfg.startswith(here + os.sep) or bool(os.environ.get("BLENDER_USER_RESOURCES") or os.environ.get("BLENDER_USER_CONFIG"))


def _theme_once():
    """Applies the look the first time only, marked in the portable config, so whatever the person changes later stays."""
    cfg = bpy.utils.user_resource("CONFIG")
    if not _private_config(cfg):
        print("tiffany_link: these Blender settings are shared with another install, so its look is left alone")
        return
    mark = os.path.join(cfg, "tiffany_theme.json")
    try:
        with open(mark, encoding="utf-8") as h:
            if int(json.load(h).get("theme", 0)) >= THEME_VERSION:
                return
    except Exception:
        pass
    bad = _apply_theme()
    if bad:
        print("tiffany_link: this Blender has no theme setting for", ", ".join(bad))

    def keep():
        if bpy.app.factory_startup:
            return None  # factory settings this time: the look is for this session only
        try:
            bpy.ops.wm.interface_theme_preset_add(name="Tiffany")  # also a "Tiffany" theme preset, so it can always be picked again
        except Exception:
            traceback.print_exc()
        try:
            bpy.ops.wm.save_userpref()
            os.makedirs(cfg, exist_ok=True)
            with open(mark, "w", encoding="utf-8") as h:
                json.dump({"theme": THEME_VERSION, "blender": bpy.app.version_string, "at": time.strftime("%Y-%m-%d %H:%M:%S")}, h)
        except Exception:
            traceback.print_exc()
        return None
    bpy.app.timers.register(keep, first_interval=1.0)


# ---- the Tiffany panel (main thread)

SUGGEST = (("Light this scene nicely", "LIGHT_AREA"), ("Add a ground and a camera", "CAMERA_DATA"), ("Make it glow", "SHADING_RENDERED"))
STEP_ICON = {"run": "TIME", "ok": "CHECKMARK", "bad": "CANCEL"}
NO_CHAT = "Open the desktop's chat to talk to Tiffany"


def _ask(text):
    with _chat_lock:
        _chat["n"] += 1
        n = _chat["n"]
        _chat["inbox"].append({"n": n, "text": text[:4000]})
        del _chat["inbox"][:-20]
        _chat["prompts"][n] = text
        for k in [k for k in _chat["prompts"] if k < n - 10]:
            del _chat["prompts"][k]
        _chat["last"] = n
        if _chat["done"]:  # nothing on its way: show this one at once; otherwise it waits its turn below the answer
            _chat.update(shown=n, text="", steps=[], done=False)
        _chat["rev"] += 1


def _open_desktop():
    with _chat_lock:
        _chat["inbox"].append({"open": True})


def _linked():
    return time.monotonic() - _chat["polled"] < LINKED


def _tag_panels():
    try:
        for win in bpy.context.window_manager.windows:
            for area in win.screen.areas:
                if area.type == "VIEW_3D":
                    for r in area.regions:
                        if r.type == "UI":
                            r.tag_redraw()
    except Exception:
        pass


def _ui_tick():
    """Redraws the sidebar when an answer arrives, the link comes or goes, or the thinking dots move. Only the sidebar."""
    with _chat_lock:
        key = (_chat["rev"], _linked(), 0 if _chat["done"] else int(time.monotonic() * 2.5))
    if key != _ui["key"]:
        _ui["key"] = key
        _tag_panels()
    return 0.1


def _show_sidebar(context):
    """The Tiffany tab, open, in this 3D view (or the biggest one), so the answer is seen as it comes."""
    area = context.area if context.area and context.area.type == "VIEW_3D" else None
    if area is None:
        v = _view3d()
        area = v[1] if v else None
    if not area:
        return
    sp = area.spaces.active
    if not sp.show_region_ui:
        sp.show_region_ui = True
    tries = [0]

    def tab():
        """A sidebar that has just been opened only takes a tab once it has drawn, so this tries a few times."""
        tries[0] += 1
        try:
            for r in area.regions:
                if r.type == "UI":
                    if r.active_panel_category != "Tiffany":
                        r.active_panel_category = "Tiffany"
                    r.tag_redraw()
            return None
        except ReferenceError:
            return None  # that 3D view is gone
        except Exception:
            return 0.1 if tries[0] < 15 else None
    if tab() is not None:
        bpy.app.timers.register(tab, first_interval=0.1)


def _plain(t):
    t = re.sub(r"```[\w+-]*\n?", "", t or "")
    t = re.sub(r"\*\*(.+?)\*\*", r"\1", t)
    t = re.sub(r"`([^`\n]*)`", r"\1", t)
    t = re.sub(r"^#{1,6}\s*", "", t, flags=re.M)
    t = re.sub(r"^\s*[-*]\s+", "\u2022 ", t, flags=re.M)
    return re.sub(r"\n{3,}", "\n\n", t).strip()


def _wrap(text, px, scale):
    chars = max(18, int((px - 34 * scale) / (5.9 * scale)))
    lines = []
    for para in text.split("\n"):
        lines.extend(textwrap.wrap(para, chars) if para.strip() else [""])
    return lines, chars


def _clip(s, n):
    s = " ".join(str(s).split())
    return s if len(s) <= n else s[:max(1, n - 1)] + "\u2026"


def _draw(layout, context, popup=False):
    """The panel: never waits for anything, it only reads what the socket thread has put in _chat."""
    wm = context.window_manager
    scale = context.preferences.system.ui_scale
    with _chat_lock:
        c = {k: _chat[k] for k in ("text", "steps", "done", "shown", "last", "ask")}
        asked = _chat["prompts"].get(_chat["shown"], "")
        queued = _chat["prompts"].get(_chat["last"], "") if _chat["last"] > _chat["shown"] else ""
        linked = _linked()
    px = 460 * scale if popup else (context.region.width if context.region else 300)
    col = layout.column()

    if not linked or c["ask"] is False:
        box = col.box()
        r = box.row()
        r.label(text="Tiffany's chat is not open" if linked else "Waiting for the desktop\u2026", icon="INFO" if linked else "UNLINKED")
        r = box.row()
        r.active = False
        r.label(text=NO_CHAT)
        col.separator(factor=0.5)

    row = col.row(align=True)
    row.scale_y = 1.4
    if popup:
        row.activate_init = True  # type at once
    try:
        row.prop(wm, "tiffany_prompt", text="", placeholder="Ask Tiffany to build, light or change\u2026")
    except TypeError:
        row.prop(wm, "tiffany_prompt", text="")
    if not popup:
        row.operator("tiffany.send", text="", icon="PLAY", depress=True)
    col.separator(factor=0.6)

    sub = col.column(align=True)
    sub.scale_y = 1.15
    for t, icon in SUGGEST:
        sub.operator("tiffany.send", text=t, icon=icon).text = t

    if asked or c["text"] or c["steps"] or not c["done"]:
        col.separator(factor=0.8)
        box = col.box()
        b = box.column(align=True)
        lines, chars = _wrap(_plain(c["text"]), px, scale)
        if asked:
            r = b.row()
            r.active = False
            r.label(text=_clip(asked, chars), icon="USER")
            b.separator(factor=0.6)
        lines = lines[-(10 if popup else 14):]
        if not any(l.strip() for l in lines):
            if not c["done"]:
                b.label(text="Thinking" + "." * (1 + int(time.monotonic() * 2.5) % 3), icon="SORTTIME")
        else:
            txt = b.column(align=True)
            txt.scale_y = 0.82
            for l in lines:
                if l:
                    txt.label(text=l)
                else:
                    txt.separator(factor=0.5)
        if c["steps"]:
            b.separator(factor=0.8)
            for s in c["steps"][-6:]:
                r = b.row()
                r.alert = s["state"] == "bad"
                r.label(text=_clip(s["label"], chars), icon=STEP_ICON[s["state"]])
        if queued:
            b.separator(factor=0.6)
            r = b.row()
            r.active = False
            r.label(text="Next: " + _clip(queued, chars - 6), icon="TIME")

    col.separator(factor=0.8)
    r = col.row()
    r.scale_y = 1.15
    r.operator("tiffany.open_desktop", text="Open in the desktop", icon="WINDOW")


class TIFFANY_OT_send(bpy.types.Operator):
    bl_idname = "tiffany.send"
    bl_label = "Send to Tiffany"
    bl_description = "Ask Tiffany to do this in your scene"
    text: bpy.props.StringProperty(options={"SKIP_SAVE", "HIDDEN"})

    def execute(self, context):
        wm = context.window_manager
        t = (self.text or wm.tiffany_prompt).strip()
        if not t:
            self.report({"INFO"}, "Type what Tiffany should do first")
            return {"CANCELLED"}
        if not self.text:
            wm.tiffany_prompt = ""
        _ask(t)
        _show_sidebar(context)
        return {"FINISHED"}


class TIFFANY_OT_open_desktop(bpy.types.Operator):
    bl_idname = "tiffany.open_desktop"
    bl_label = "Open in the desktop"
    bl_description = "Open this conversation with Tiffany in the desktop's chat"

    def execute(self, context):
        _open_desktop()
        self.report({"INFO"}, "Opening Tiffany in the desktop")
        return {"FINISHED"}


class TIFFANY_OT_popup(bpy.types.Operator):
    bl_idname = "tiffany.popup"
    bl_label = "Tiffany"
    bl_description = "Ask Tiffany, right where you are"

    def invoke(self, context, event):
        wm = context.window_manager
        try:
            return wm.invoke_props_dialog(self, width=460, title="Tiffany", confirm_text="Send")
        except TypeError:
            return wm.invoke_props_dialog(self, width=460)

    def draw(self, context):
        _draw(self.layout, context, popup=True)

    def execute(self, context):
        wm = context.window_manager
        t = wm.tiffany_prompt.strip()
        if t:
            wm.tiffany_prompt = ""
            _ask(t)
            _show_sidebar(context)
        return {"FINISHED"}


class VIEW3D_PT_tiffany(bpy.types.Panel):
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Tiffany"
    bl_label = "Tiffany"

    def draw_header_preset(self, context):
        with _chat_lock:
            linked = _linked()
        r = self.layout.row()
        r.active = linked
        r.label(text="Linked" if linked else "Offline", icon="STRIP_COLOR_04" if linked else "RADIOBUT_OFF")

    def draw(self, context):
        _draw(self.layout, context)


_CLASSES = (TIFFANY_OT_send, TIFFANY_OT_open_desktop, TIFFANY_OT_popup, VIEW3D_PT_tiffany)


def _ui_start():
    bpy.types.WindowManager.tiffany_prompt = bpy.props.StringProperty(
        name="Ask Tiffany", description="What Tiffany should build, light or change in this scene", default="")
    for cls in _CLASSES:
        try:
            bpy.utils.register_class(cls)
        except Exception:
            traceback.print_exc()
    kc = bpy.context.window_manager.keyconfigs.addon  # Alt+Space is free in Blender's own keymap (Ctrl+Space and F1 are taken)
    if kc:
        km = kc.keymaps.new(name="Window", space_type="EMPTY")
        _ui["keys"].append((km, km.keymap_items.new(TIFFANY_OT_popup.bl_idname, "SPACE", "PRESS", alt=True)))
    bpy.app.timers.register(_ui_tick, first_interval=0.2, persistent=True)


# ---- the socket side (its own thread: never touches bpy)

def _serve(conn):
    conn.settimeout(WAIT + 30)
    out = threading.Lock()  # answers may come from several threads; one line at a time

    def answer(r, rid):
        data = (json.dumps(dict(r or {}, id=rid)) + "\n").encode("utf-8")
        with out:
            conn.sendall(data)

    def on_main(box, rid):
        """Waits for the main thread in its own thread, so the inbox stays answered meanwhile."""
        r = box["r"] if box["done"].wait(WAIT) else {"ok": False, "error": "Blender was busy for too long."}
        try:
            answer(r, rid)
        except Exception:
            pass

    buf = b""
    try:
        while True:
            n = buf.find(b"\n")
            while n < 0:
                if len(buf) > LINE_MAX:
                    return
                d = conn.recv(65536)
                if not d:
                    return
                buf += d
                n = buf.find(b"\n")
            line, buf = buf[:n], buf[n + 1:]
            try:
                q = json.loads(line.decode("utf-8"))
            except Exception:
                return
            if not isinstance(q, dict) or not hmac.compare_digest(str(q.get("token", "")), _state["token"]):
                return  # no token, no answer
            rid, cmd = q.get("id"), q.get("cmd")
            if cmd in QUICK:
                try:
                    r = QUICK[cmd](q)
                except Exception as e:
                    r = {"ok": False, "error": "".join(traceback.format_exception_only(type(e), e)).strip()}
                answer(r, rid)
            elif cmd in CMDS:
                box = {"done": threading.Event(), "r": None}
                _jobs.put((q, box))  # queued here, in the order they came, so they still run in that order
                threading.Thread(target=on_main, args=(box, rid), daemon=True).start()
            else:
                answer({"ok": False, "error": "Unknown command."}, rid)
    except Exception:
        pass
    finally:
        try:
            conn.close()
        except Exception:
            pass


def _listen(srv):
    while True:
        try:
            c, a = srv.accept()
        except Exception:
            return
        if a[0] != "127.0.0.1":
            c.close()
            continue
        threading.Thread(target=_serve, args=(c,), daemon=True).start()


def _announce():
    """Runs once the main loop is going (the window is up), then tells the engine where to find us."""
    f = _state["file"]
    if f:
        tmp = f + ".tmp"
        with open(tmp, "w", encoding="utf-8") as h:
            json.dump({"port": _state["port"], "token": _state["token"], "pid": os.getpid(),
                       "blender": bpy.app.version_string, "ui": not bpy.app.background}, h)
        os.replace(tmp, f)
    print("tiffany_link: ready on 127.0.0.1:%d" % _state["port"])
    return None


def start():
    if _state["server"]:
        return
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.bind(("127.0.0.1", 0))
    srv.listen(4)
    _state.update(server=srv, token=secrets.token_hex(32), port=srv.getsockname()[1],
                  file=os.environ.get("TIFFANY_LINK_FILE", ""))
    threading.Thread(target=_listen, args=(srv,), daemon=True).start()
    bpy.app.timers.register(_tick, first_interval=TICK, persistent=True)
    bpy.app.timers.register(_announce, first_interval=0.5, persistent=True)
    if not bpy.app.background:
        for step in (_theme_once, _ui_start):  # neither may keep the link from starting
            try:
                step()
            except Exception:
                traceback.print_exc()


start()

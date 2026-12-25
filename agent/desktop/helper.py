"""Opens allowed desktop apps, lists their controls and presses buttons.

Node starts this and sends one JSON request per line. Each gets one JSON reply.
Only apps in APPS can ever be read or pressed, whatever is asked for.
"""
import json
import subprocess
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib  # noqa: E402

# App name in the accessibility service, and the command that opens it.
APPS = {
    "calculator": ("gnome-calculator", ["gnome-calculator"]),
    "clocks": ("org.gnome.clocks", ["gnome-clocks"]),
}
PRESSABLE = {"button", "toggle button", "page tab", "radio button", "check box", "list item", "switch"}
MAX_NODES = 1500
REPEAT_GAP = 0.35
windows = {}  # app -> the window opened for this session


def children(node):
    for i in range(min(node.get_child_count(), 200)):
        child = node.get_child_at_index(i)
        if child:
            yield child


def frames(app):
    # Let the accessibility cache catch up with windows that just changed.
    while GLib.MainContext.default().iteration(False):
        pass
    name = APPS[app][0]
    return [f for a in children(Atspi.get_desktop(0)) if a.get_name() == name for f in children(a)]


def open_app(app):
    before = frames(app)
    subprocess.Popen(APPS[app][1], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                     stderr=subprocess.DEVNULL, start_new_session=True)
    started = time.monotonic()
    deadline = started + 6
    while time.monotonic() < deadline:
        now = frames(app)
        new = [f for f in now if f not in before]
        # A running app may keep its existing window, and GNOME may not bring it forward.
        active = [f for f in now if f.get_state_set().contains(Atspi.StateType.ACTIVE)]
        found = new or active or (now if time.monotonic() - started > 1.5 else [])
        if found and any(True for _ in children(found[-1])):
            windows[app] = found[-1]
            time.sleep(0.4)  # The first layout has no event to wait for.
            return {}
        time.sleep(0.05)
    raise RuntimeError("The app did not open")


def controls(app):
    window = windows.get(app)
    if window is None or window not in frames(app):
        raise RuntimeError("The app window was closed")
    stack, seen = [window], 0
    while stack and seen < MAX_NODES:
        node = stack.pop()
        seen += 1
        states = node.get_state_set()
        if node is not window and not states.contains(Atspi.StateType.SHOWING):
            continue
        yield node, states
        stack.extend(reversed(list(children(node))))


def can_press(node):
    return node.get_role_name() in PRESSABLE and node.get_action_iface() and "click" in [
        Atspi.Action.get_action_name(node, i) for i in range(node.get_n_actions())]


def read(app):
    found = []
    for node, states in controls(app):
        role, text = node.get_role_name(), None
        if node.get_text_iface():
            text = Atspi.Text.get_text(node, 0, 200)
        if can_press(node) or text:
            found.append({
                "role": role, "name": node.get_name() or node.get_description() or "", "text": text,
                "press": bool(can_press(node)), "enabled": states.contains(Atspi.StateType.SENSITIVE),
                "checked": states.contains(Atspi.StateType.CHECKED) or states.contains(Atspi.StateType.SELECTED),
            })
    return {"controls": found}


def press(app, names):
    buttons = {}
    for node, _ in controls(app):
        if can_press(node):
            buttons.setdefault(node.get_name() or node.get_description(), node)
    # Check everything first, so a sequence never stops half way.
    missing = [n for n in names if n not in buttons]
    if missing:
        raise RuntimeError(f"No button called {missing[0]}")
    pressed = {}
    for name in names:
        # GTK ignores a second press while the button still shows the first one.
        time.sleep(max(0.02, pressed.get(name, 0) + REPEAT_GAP - time.monotonic()))
        actions = [Atspi.Action.get_action_name(buttons[name], i) for i in range(buttons[name].get_n_actions())]
        if not buttons[name].do_action(actions.index("click")):
            raise RuntimeError(f"Could not press {name}")
        pressed[name] = time.monotonic()
    time.sleep(0.25)
    return {}


def handle(request):
    app = request.get("app")
    if app not in APPS:
        raise RuntimeError("This app is not allowed")
    if request["command"] == "open":
        return open_app(app)
    if request["command"] == "read":
        return read(app)
    if request["command"] == "press":
        return press(app, request["names"])
    raise RuntimeError("Unknown command")


for line in sys.stdin:
    request = json.loads(line)
    try:
        reply = {"id": request["id"], "ok": True, **handle(request)}
    except Exception as error:  # Every request needs a reply, or Node would wait for nothing.
        reply = {"id": request["id"], "ok": False, "error": str(error)}
    print(json.dumps(reply), flush=True)

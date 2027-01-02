// What apps' notifications are, and the main way to read them: Windows' notification listener (UserNotificationListener).
// Shared by the shell core and Workstation's small notes helper (src/notes/Notes.cs), so this file uses nothing else of the core.
//
// What was found (see Notify.cs for the whole story): on Windows 11 the listener reads every app's notifications from an ordinary
// desktop program with no package at all (access "Allowed"). It looks again once a second, which costs a few milliseconds.
// Its "something changed" event is never used: without a package Windows refuses it (0x80070490, Element not found), and from a
// program with a package (the helper) it crashes Windows' own notification service (WpnUserService: an access violation in
// wpncore.dll, seen every time in Windows Sandbox, Explorer running or not), which then drops the toasts apps send while it restarts.
// Removing a notification goes through the same listener. Windows keeps the notifications itself (in its own database), Explorer or not.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

/// A button on a notification: its words, what it sends back to its app (args) and how (foreground, background, protocol, or system:
/// Windows' own Snooze and Dismiss). input: the text box it goes with, if any.
class NoteButton { public string id, content, args, how, input, image; public bool context; }
class NoteChoice { public string id, content; }
/// A box on a notification: text (a reply) or selection (a list to pick from, such as how long to snooze).
class NoteInput { public string id, type, title, placeholder, value; public List<NoteChoice> choices = new List<NoteChoice>(); }

/// One notification, as the screen gets it. Times are milliseconds since 1970, UTC.
class Note {
    public long id, time; public string aumid, app, icon, title, attribution, image, heroImage, launch, how, scenario, tag, group, source, progress;
    /// avatar: the picture the app put in place of its logo (a person's face, round when round is set). progressValue: 0 to 1, or -1
    /// for "going, how far unknown" (only with progress).
    public string avatar; public bool round; public double progressValue;
    public List<string> lines = new List<string>(); public List<NoteButton> buttons = new List<NoteButton>(); public List<NoteInput> inputs = new List<NoteInput>();
    /// silent: the app asked for no pop-up (it only goes in the list). old: it was already there when we started looking.
    public bool silent, old, unread;
}

/// Where notifications come from: Windows' listener, the helper, Windows' database read directly, or the checks' stand-in.
interface INoteSource {
    string Kind { get; }
    /// added and removed may be called on any thread.
    bool Start(Action<Note> added, Action<long> removed);
    /// Takes it away in Windows too (as its own list would). False if this source can't.
    bool Remove(long id);
    void Stop();
}

static class NoteLog { public static Action<string> To = s => { }; public static void Say(string s) { try { To(s); } catch { } } }

class ListenerSource : INoteSource {
    UserNotificationListener l; Thread t; volatile bool stop; readonly AutoResetEvent kick = new AutoResetEvent(false);
    readonly HashSet<uint> known = new HashSet<uint>(); Action<Note> added; Action<long> removed;
    readonly System.Collections.Concurrent.ConcurrentQueue<long> removing = new System.Collections.Concurrent.ConcurrentQueue<long>();
    public string Kind { get { return "listener"; } }

    /// Whether Windows lets this program read notifications: Allowed, Denied, Unspecified (it would ask), or why it can't tell.
    public static string Access() { try { return UserNotificationListener.Current.GetAccessStatus().ToString(); } catch (Exception x) { return "error: " + x.Message; } }

    /// Everything to do with Windows' listener happens on one thread of its own (a multi-threaded one): Windows' object refuses
    /// calls from another thread than the one it was made on (0x8001010E), and the desktop's thread must never wait on it.
    public bool Start(Action<Note> added, Action<long> removed) {
        this.added = added; this.removed = removed; bool ok = false; var ready = new ManualResetEvent(false);
        t = new Thread(() => {
            try {
                l = UserNotificationListener.Current; ok = l.GetAccessStatus() == UserNotificationListenerAccessStatus.Allowed;
            } catch (Exception x) { NoteLog.Say("notes: listener: " + x.Message); ok = false; }
            ready.Set(); if (!ok) return;
            try { Look(true); } catch (Exception x) { NoteLog.Say("notes: listener: " + x.Message); } /* the ones already there: listed, never popped up */
            while (!stop) {
                kick.WaitOne(1000); if (stop) break; /* never NotificationChanged: see the top of this file */
                long id; while (removing.TryDequeue(out id)) try { l.RemoveNotification((uint)id); } catch (Exception x) { NoteLog.Say("notes: could not remove " + id + ": " + x.Message); }
                try { Look(false); } catch (Exception x) { NoteLog.Say("notes: listener: " + x.Message); Thread.Sleep(3000); }
            }
        }) { IsBackground = true, Name = "notes: listener" };
        t.SetApartmentState(ApartmentState.MTA); t.Start();
        ready.WaitOne(10000); return ok;
    }
    public void Stop() { stop = true; kick.Set(); }

    void Look(bool first) {
        if (stop) return;
        var list = l.GetNotificationsAsync(NotificationKinds.Toast).AsTask().Result; var now = new HashSet<uint>();
        foreach (var n in list) {
            now.Add(n.Id); if (known.Contains(n.Id)) continue;
            Note x; try { x = Make(n); } catch (Exception e) { NoteLog.Say("notes: could not read one: " + e.Message); continue; }
            x.old = first; known.Add(n.Id); added(x);
        }
        foreach (var id in known.Where(i => !now.Contains(i)).ToList()) { known.Remove(id); removed(id); }
    }

    /// Done on the listener's own thread, at once.
    public bool Remove(long id) { if (stop) return false; removing.Enqueue(id); kick.Set(); return true; }

    /// What the listener itself tells: the app (name, picture), when, and the words. Buttons, pictures and what a click sends come
    /// from the notification's own text (NotifyToast.cs), which the listener doesn't give.
    public static Note Make(UserNotification n) {
        var x = new Note { id = n.Id, time = n.CreationTime.ToUnixTimeMilliseconds(), source = "listener" };
        try { x.aumid = n.AppInfo.AppUserModelId; x.app = n.AppInfo.DisplayInfo.DisplayName; } catch { }
        try { var logo = n.AppInfo.DisplayInfo.GetLogo(new Windows.Foundation.Size(64, 64)); if (logo != null) x.icon = Read(logo); } catch { }
        var b = n.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric) ?? n.Notification.Visual.Bindings.FirstOrDefault();
        var texts = b == null ? new List<string>() : b.GetTextElements().Select(e => (e.Text ?? "").Trim()).Where(s => s.Length > 0).ToList();
        if (texts.Count > 0) { x.title = texts[0]; x.lines = texts.Skip(1).ToList(); }
        return x;
    }

    /// A picture Windows hands over as a stream, as a data: address (or null when it is too big for the screen's message).
    static string Read(Windows.Storage.Streams.RandomAccessStreamReference r) {
        using (var s = r.OpenReadAsync().AsTask().Result) using (var io = System.IO.WindowsRuntimeStreamExtensions.AsStreamForRead(s)) using (var m = new MemoryStream()) {
            io.CopyTo(m); if (m.Length == 0 || m.Length > 512 * 1024) return null;
            var type = string.IsNullOrEmpty(s.ContentType) ? "image/png" : s.ContentType;
            return "data:" + type + ";base64," + Convert.ToBase64String(m.ToArray());
        }
    }
}

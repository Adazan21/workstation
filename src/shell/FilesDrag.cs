// Files: dragging files out of Files into another app (a mail, a chat, an editor, a browser's upload box), the way Explorer does it.
//   files.dragout {items}  → {effect: copy | move | link | none, moved}
// The page drags inside its own window; when the pointer leaves the window with the button still held, it asks for this. The shell core
// then starts Windows' own drag (SHDoDragDrop: Explorer's drag picture and drop source) with Windows' own data object for the items
// (the file list every app reads, CF_HDROP, and the shell's own list, Shell IDList Array, with the rest Windows adds), so whatever is under
// the pointer takes it as if it came from Explorer. It runs on Files' own Windows thread and answers when the drop is done. A move means the
// files are gone from the folder (the page shows it again). In test mode no drag starts (it would take the mouse): the answer says what it
// would carry instead.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

static class FilesDrag {
    [DllImport("shell32")] static extern int SHDoDragDrop(IntPtr hwnd, [MarshalAs(UnmanagedType.Interface)] System.Runtime.InteropServices.ComTypes.IDataObject data, IntPtr source, uint ok, out uint effect);
    const uint COPY = 1, MOVE = 2, LINK = 4; const int DROP = 0x40100, CANCEL = 0x40101;

    public static System.Threading.Tasks.Task<object> Out(FXThread t, List<string> items, bool test) {
        if (items.Count == 0) throw new ArgumentException("say items");
        return t.Async(() => {
            var its = items.Select(p => FilesOps.Resolve(p)).ToList(); if (its.Any(i => i == null)) throw new FileNotFoundException("That is no longer there.");
            var data = FX.DataOf(its);
            if (test) return (object)new { would = "drag", formats = FilesPart.Formats(data), files = FilesPart.Dropped(data), test = true };
            System.Windows.Forms.Application.OleRequired(); /* drag and drop needs OLE on this thread */
            uint eff; var hr = SHDoDragDrop(t.Window, data, IntPtr.Zero, COPY | MOVE | LINK, out eff);
            if (hr < 0) throw new COMException("Windows could not start the drag.", hr);
            var how = hr == CANCEL ? "none" : (eff & MOVE) != 0 ? "move" : (eff & COPY) != 0 ? "copy" : (eff & LINK) != 0 ? "link" : "none";
            bool moved = how == "move" || items.Any(p => (p.Contains(":\\") || p.StartsWith(@"\\")) && !File.Exists(p) && !Directory.Exists(p)); /* some apps move by copying and deleting, and say "copy" */
            return new { effect = how, moved };
        }, 10 * 60 * 1000); /* the drag lasts as long as the button is held */
    }
}

// A stand-in for Workstation.exe's side of the shell pipe, for tests/shell-bar-page-test.mjs: it runs the real ShellLink (src/Shell.cs)
// against a test copy of the shell core, so the link is checked without starting Workstation itself (whose running copy must never be
// touched). Every line ShellLink would give the page is printed as "page <json>"; each line read from stdin is a page request
// ({t:'shell.do', id, do, ...}) passed to it. A program's icon is a made-up picture naming the program, so checks can see it was added.
using System;
using System.Collections.Generic;
using System.IO;
using System.Web.Script.Serialization;

static class LinkPoke {
    static readonly object outLock = new object();
    static void Page(string line) { lock (outLock) { Console.WriteLine("page " + line); Console.Out.Flush(); } }
    [STAThread] static void Main() {
        Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        var json = new JavaScriptSerializer();
        var link = new ShellLink(Page, a => a(), exe => "data:image/png;base64,ICON-" + Path.GetFileName(exe));
        Page("{\"t\":\"poke\",\"pipe\":" + json.Serialize(ShellLink.PipeName) + "}");
        string l;
        while ((l = Console.ReadLine()) != null) {
            if (l == "exit") break;
            Dictionary<string, object> q; try { q = json.Deserialize<Dictionary<string, object>>(l); } catch { continue; }
            object id; q.TryGetValue("id", out id); link.Ask(q, id, Page);
        }
        link.Dispose();
    }
}

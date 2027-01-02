// A stand-in for Workstation.exe's side of the edition switch, for tests/shell-editions-test.mjs: it compiles the very same Editions class
// (src/Editions.cs) with Test on, so every change goes to the shell core's test key and signing out is only written down. It runs from a
// test folder holding a copy of the core, so the real Workstation (whose running copy must never be touched) is never started.
// Each line read is one request; each answer is one JSON line:
//   state <whole|alongside>                  how it stands (whole: this sign-in is the whole desktop)
//   switch <whole|alongside> <whole|alongside>   switch the next sign-in to the first; the second is this sign-in
//   signout                                  prints "would sign out"
using System;
using System.Web.Script.Serialization;

static class EditionsPoke {
    [STAThread] static void Main() {
        Editions.Test = true; var json = new JavaScriptSerializer(); string l;
        while ((l = Console.ReadLine()) != null) {
            var w = l.Split(' ');
            if (w[0] == "state" && w.Length == 2) Console.WriteLine(json.Serialize(Editions.State(w[1] == "whole")));
            else if (w[0] == "switch" && w.Length == 3) Console.WriteLine(json.Serialize(Editions.Switch(w[1] == "whole", w[2] == "whole")));
            else if (w[0] == "signout") Editions.SignOut();
            else if (w[0] == "exit") break;
            Console.Out.Flush();
        }
    }
}

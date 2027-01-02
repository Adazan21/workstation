// The host's camera and microphone rule (src/AppWindow.cs AppWindow.Lets), compiled from the very same file and asked every case:
// each app, each kind of permission Windows' browser knows, from our own page and from two that only look like it. Prints one line
// per case: app|kind|address|True or False. Run by tests/shell-apps3-test.mjs; shows nothing and touches nothing.
using System;
using Microsoft.Web.WebView2.Core;

static class LetsPoke {
    static void Main() {
        const string O = "https://workstation.local/";
        foreach (var app in new[] { "camera", "recorder", "files", "stickies", "photos", "" })
            foreach (CoreWebView2PermissionKind k in Enum.GetValues(typeof(CoreWebView2PermissionKind)))
                foreach (var u in new[] { O + "shared/app.html?app=" + app, "https://evil.example/x", "https://workstation.local.evil.example/" })
                    Console.WriteLine(app + "|" + k + "|" + u + "|" + AppWindow.Lets(app, k, u, O));
    }
}

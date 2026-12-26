# bash tests/chatbox-run.sh, with the desktop started as Workstation.exe --dev
cd "$(dirname "$0")/../data" || exit 1
ask() { rm -f dev.out; printf '%s' "$1" > dev.tmp; mv dev.tmp dev.js; for i in $(seq 40); do [ -f dev.out ] && break; sleep .15; done; cat dev.out; echo; }
ask "window.__r=null;$(cat ../tests/chatbox-test.js)" >/dev/null
for i in $(seq 30); do sleep 1; r=$(ask "window.__r"); [ "$r" != null ] && [ -n "$r" ] && break; done; printf '%b\n' "$r"; case "$r" in *FAIL*|null|'') exit 1;; esac

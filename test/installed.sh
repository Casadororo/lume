#!/bin/bash
# test/installed.sh <package>: what a person gets on Ubuntu. Installs, delivers with the installed command, which starts the app by itself, waits for
# the picture the app takes of the page, puts a newer version in place as the app does, and removes it. It changes the machine it runs in, so it runs only on those of the CI.
set -euo pipefail
[ -n "${CI:-}" ] || { echo "this installs and removes Lume for real: only in the CI"; exit 1; }
# a screen and a session of its own, with nothing behind
[ -n "${IN_SESSION:-}" ] || exec env IN_SESSION=1 xvfb-run -a -s "-screen 0 1920x1200x24" dbus-run-session -- "$0" "$@"
# a failure says what was running, what the system refused, and the words of the app when it is started by hand
never() { echo "never: $1"; { pgrep -af lume-app; ls -R "$work/vault/.lume" "$HOME/.config/lume"; sudo aa-status | grep -c lume-app; sudo dmesg | grep -i "apparmor.*lume" | tail -5; pkill -f "^/opt/Lume/lume-app"; sleep 2; ELECTRON_ENABLE_LOGGING=1 timeout 12 /opt/Lume/lume-app --tray 2>&1 | tail -30; } || true; exit 1; }
until_() { local what=$1 i; shift; for ((i = 0; i < 360; i++)); do if "$@" > /dev/null 2>&1; then echo "ok: $what"; return; fi; sleep .25; done; never "$what"; }
gone() { ! pgrep -f "^/opt/Lume/lume-app" > /dev/null; }
repo=$PWD; work=$(mktemp -d); mkdir -p "$work/vault" "$work/page" ~/.config/lume
echo "<!doctype html><title>x</title><body style='background:#d8432a'><h1>Hello</h1>" > "$work/page/index.html"
echo "{\"folder\":\"$work/vault\"}" > ~/.config/lume/pasta.json

sudo apt-get install -y "$(realpath "$1")"
for d in app src; do diff -r "$d" "/opt/Lume/resources/app/$d" || never "the installed app is the one of this repository"; done
[ "$(sysctl -n kernel.apparmor_restrict_unprivileged_userns)" = 1 ] || never "this Ubuntu holds back the sandbox, as the one of a person does"
desktop-file-validate /usr/share/applications/lume.desktop

dbus-monitor "interface='com.canonical.Unity.LauncherEntry'" > "$work/dock" & trap 'kill %1' EXIT
cd "$work"
said=$(lume deliver page --title Hello --project ci); [[ $said == "Delivered: ci/hello, version 1" ]] || never "delivered, but: $said"
said=$(lume deliver page --title Hello --project ci); [[ $said == "Nothing changed: ci/hello is still version 1" ]] || never "the same, but: $said"
lume notify $'one\ntwo $(echo INJECTED) `id`' --project ci
grep -qF '"one\ntwo $(echo INJECTED) `id`"' vault/ci/.avisos.jsonl || never "the words of a notice as they were"
drawn=vault/.lume/capas/ci/hello-1.jpg; until_ "the app drew the page" test -s $drawn; sleep 1
read -r r g b < <(convert $drawn -gravity south -crop 1x1+0+40 -format "%[fx:round(255*u.r)] %[fx:round(255*u.g)] %[fx:round(255*u.b)]\n" info:)
(( (r > 216 ? r - 216 : 216 - r) + (g > 67 ? g - 67 : 67 - g) + (b > 42 ? b - 42 : 42 - b) <= 30 )) || never "the picture is the one of the page, not $r $g $b"
until_ "the dock got its number" grep -A9 "application://lume.desktop" dock; grep -q "int64 2" dock || never "two are new"
# what shows a page is held by the sandbox of Chromium
until_ "a window" pgrep -f "^/opt/Lume/lume-app --type=renderer"
if pgrep -af -- "--no-sandbox"; then never "the sandbox is on"; fi
for p in $(pgrep -f "^/opt/Lume/lume-app --type=renderer"); do grep -qP "^Seccomp:\t2" "/proc/$p/status" && [ "$(readlink "/proc/$p/ns/user")" != "$(readlink /proc/self/ns/user)" ] || never "the sandbox holds $p"; done

# A newer version goes in while the app is open, and it opens again by itself. The box of the password is all that is not real: nobody is here to type one.
dpkg-deb -R "$repo/$1" newer; sed -i "s/^Version: .*/Version: 999.0.0/" newer/DEBIAN/control; dpkg-deb --root-owner-group -Zgzip -z1 -b newer newer.deb > /dev/null; rm -r newer
mkdir bin; printf '#!/bin/sh\nexec sudo "$@"\n' > bin/pkexec; chmod +x bin/pkexec; was=$(pgrep -o -f "^/opt/Lume/lume-app")
(cd "$repo" && PATH="$work/bin:$PATH" node --input-type=module -e 'import { put } from "./app/update.mjs"; put(process.argv[1], true, "/opt/Lume/lume-app")' "$work/newer.deb")
again() { [ "$(dpkg-query -W -f '${Version}' lume)" = 999.0.0 ] && ! kill -0 "$was" && pgrep -f "^/opt/Lume/lume-app --type=renderer"; }; until_ "the newer version went in and opened by itself" again

sudo apt-get remove -y lume; until_ "the app that was open ended" gone
for f in /opt/Lume /usr/bin/lume /usr/bin/lume-app /etc/apparmor.d/lume-app /usr/share/applications/lume.desktop; do [ ! -e "$f" ] || never "$f is gone"; done
[ -f vault/ci/hello/v1/index.html ] || never "the deliveries stay"
echo "installed: ok"

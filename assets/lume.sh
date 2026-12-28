#!/bin/sh
# The `lume` command of the installed app on Linux: /usr/bin/lume. The app itself is /opt/Lume/lume-app.
ELECTRON_RUN_AS_NODE=1 exec /opt/Lume/lume-app /opt/Lume/resources/app/src/cli.mjs "$@"

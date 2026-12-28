#!/bin/sh
# Before the package is replaced or removed: an app that stayed open would go on with files of another version, or with none.
pkill -f '^/opt/Lume/lume-app' || exit 0
for _ in 1 2 3 4 5 6 7 8 9 10; do pgrep -f '^/opt/Lume/lume-app' > /dev/null || exit 0; sleep .5; done
exit 0

#!/bin/sh
set -e
# Apply database migrations on every start (safe to repeat), then start the web server.
node dist-scripts/migrate.cjs
exec node server.js

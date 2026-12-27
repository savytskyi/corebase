#!/bin/sh
set -e

export NODE_ENV=production
node migrate.js --startup
exec node app.js

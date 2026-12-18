#!/usr/bin/env bash
# Additive module: leave the shipped portfolio.js/.wasm pair untouched.
set -euo pipefail
cd "$(dirname "$0")"
emcc src/algorithms/phoenix_sim.c src/algorithms/water_sim.c -Iinclude -O3 --no-entry \
  -sMODULARIZE=1 -sEXPORT_NAME=createPhoenixModule -sENVIRONMENT=web \
  -sINITIAL_MEMORY=1048576 -sSTACK_SIZE=65536 -sMALLOC=none \
  -sEXPORTED_RUNTIME_METHODS='["HEAP32","HEAPF32","HEAPU32"]' \
  -o ../web/phoenix_sim.js

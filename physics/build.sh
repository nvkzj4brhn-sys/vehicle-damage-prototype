#!/usr/bin/env bash
# Compiles the physics to web/src/generated/physics.mjs. Needs Emscripten (https://emscripten.org).
# The output is committed, so only people changing the C++ need this.
set -euo pipefail
cd "$(dirname "$0")/.."
em++ -std=c++20 -O3 -ffast-math -fno-finite-math-only -Wall -Wextra physics/src/*.cpp \
  -sMODULARIZE -sEXPORT_ES6 -sSINGLE_FILE -sALLOW_MEMORY_GROWTH -sENVIRONMENT=web,worker,node \
  -sEXPORTED_RUNTIME_METHODS=HEAPF32,HEAPF64,HEAP32 --no-entry -o web/src/generated/physics.mjs

#!/usr/bin/env bash
# Compiles the physics to web/src/generated/physics.mjs. Needs Emscripten (https://emscripten.org).
# The output is committed, so only people changing the C++ need this.
set -euo pipefail
cd "$(dirname "$0")/.."
# Twice: with the processor's vector instructions, and without for older browsers.
for kind in physics physics-plain; do
  em++ -std=c++20 -O3 -ffast-math -fno-finite-math-only -Wall -Wextra $([ $kind = physics ] && echo -msimd128) physics/src/*.cpp \
    -sMODULARIZE -sEXPORT_ES6 -sSINGLE_FILE -sALLOW_MEMORY_GROWTH -sENVIRONMENT=web,worker,node \
    -sEXPORTED_RUNTIME_METHODS=HEAPF32,HEAPF64,HEAP32,HEAPU8 --no-entry -o web/src/generated/$kind.mjs
done

# The loops of the visible body, for the page itself: small enough to need none of Emscripten's own code.
clang="$(em-config LLVM_ROOT)/clang++" out=$(mktemp -d)
for kind in fast plain; do
  "$clang" --target=wasm32 -std=c++20 -O3 -ffast-math -fno-exceptions -nostdlib -Wall -Wextra $([ $kind = fast ] && echo -msimd128) \
    -Wl,--no-entry,--strip-all,--export=__heap_base,--export=place,--export=tears,--export=normals,--export=stretch web/src/skin.cpp -o "$out/$kind.wasm"
done
{ echo '// Made by physics/build.sh from web/src/skin.cpp.'
  echo "export const FAST = '$(base64 -w0 "$out/fast.wasm")';"
  echo "export const PLAIN = '$(base64 -w0 "$out/plain.wasm")';"; } > web/src/generated/skin.ts

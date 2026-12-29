#!/usr/bin/env bash
# Compiles the physics to web/src/generated/. Needs Emscripten (https://emscripten.org) with LLVM 16 or newer; only its compiler and libraries are used, the programs are started by web/src/cores.ts.
# The output is committed, so only people changing the C++ need this.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d) out=web/src/generated names=-Wl,--export=__stack_pointer,--export=__wasm_init_tls,--export=__tls_size,--export=__wasm_call_ctors
strip="$(em-config LLVM_ROOT)/llvm-strip"
# Three times: for several cores, for one, and without the processor's vector instructions for older browsers.
for kind in cores fast plain; do
  case $kind in cores) with="-msimd128 -pthread" link="-pthread -sMAXIMUM_MEMORY=2147483648 -sEXPORTED_FUNCTIONS=_malloc,_cores_help,_cores_use,_cores_ready $names";; fast) with=-msimd128 link=-sEXPORTED_FUNCTIONS=_malloc;; plain) with= link=-sEXPORTED_FUNCTIONS=_malloc;; esac
  for f in physics/src/*.cpp; do em++ -std=c++20 -O3 -ffast-math -fno-finite-math-only -Wall -Wextra $with -c "$f" -o "$work/$kind-$(basename "$f" .cpp).o" & done; for job in $(jobs -p); do wait "$job"; done
  em++ "$work/$kind"-*.o -O2 --profiling-funcs $link -sALLOW_MEMORY_GROWTH -sINITIAL_MEMORY=67108864 --no-entry -o "$work/$kind.js"  # with names, or what it asks of the page would be called something else each time
  "$strip" --strip-all "$work/$kind.wasm"
  { echo '// Made by physics/build.sh from physics/src.'; echo "export default '$(base64 -w0 "$work/$kind.wasm")';"; } > "$out/physics-$kind.ts"
done

# The loops of the visible body, for the page itself: small enough to need none of Emscripten's own code.
clang="$(em-config LLVM_ROOT)/clang++"
for kind in fast plain; do
  "$clang" --target=wasm32 -std=c++20 -O3 -ffast-math -fno-exceptions -nostdlib -Wall -Wextra $([ $kind = fast ] && echo -msimd128) \
    -Wl,--no-entry,--strip-all,--export=__heap_base,--export=place,--export=tears,--export=normals,--export=stretch web/src/skin.cpp -o "$work/skin-$kind.wasm"
done
{ echo '// Made by physics/build.sh from web/src/skin.cpp.'
  echo "export const FAST = '$(base64 -w0 "$work/skin-fast.wasm")';"
  echo "export const PLAIN = '$(base64 -w0 "$work/skin-plain.wasm")';"; } > "$out/skin.ts"
rm -r "$work"

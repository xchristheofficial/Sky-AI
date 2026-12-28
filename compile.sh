#!/usr/bin/env bash
set -euo pipefail
# Rebuild this optional Linux server runtime from a local llama.cpp b5382 checkout.
# CMake configuration: BUILD_SHARED_LIBS, GGML_NATIVE, GGML_OPENMP, LLAMA_BUILD_COMMON off;
# GGML_AVX2, GGML_FMA, GGML_F16C on. Build the llama target in Release mode.
cd "$(dirname "$0")"
src="${1:?llama.cpp source directory required}"
build="${2:?llama.cpp build directory required}"
runner=$(mktemp)
trap 'rm -f "$runner"' EXIT
g++ -std=c++17 -O3 -s -static -fdata-sections -ffunction-sections -Wl,--gc-sections -I"$src/include" -I"$src/ggml/include" sky.cpp -o "$runner" -Wl,--start-group "$build/src/libllama.a" "$build/ggml/src/libggml.a" "$build/ggml/src/libggml-cpu.a" "$build/ggml/src/libggml-base.a" -Wl,--end-group -lm -pthread -ldl
gzip -n -9 -c "$runner" > sky-linux.gz
cp "$src/LICENSE" llama.LICENSE

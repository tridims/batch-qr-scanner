# Root-level orchestration.
#
# This is the only justfile that reaches across the engine/ <-> web/
# boundary: it builds the Rust/WASM engine and copies the resulting
# artifacts into web/wasm/. web/justfile stays strictly web-only.

set shell := ["bash", "-c"]

engine_dir := "engine"
web_dir := "web"
pkg_dir := engine_dir / "pkg"
glue_dir := web_dir / "wasm"

# Build the engine and sync it into web/ in one shot.
wasm: build-engine sync-wasm

# Build the wasm engine in release mode via wasm-pack.
# Output goes to engine/pkg — wasm-pack's own default output directory,
# instead of a hand-rolled sibling folder.
build-engine:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -f "{{engine_dir}}/Cargo.toml" ]; then
        echo "[build-engine] engine crate not found at: {{engine_dir}}" >&2
        exit 1
    fi
    echo "[build-engine] building wasm (release)..."
    wasm-pack build --target web --release "{{engine_dir}}"

# Copy the wasm-pack output from engine/pkg into web/wasm so the Next.js
# app stays self-contained for dev/build.
sync-wasm:
    #!/usr/bin/env bash
    set -euo pipefail
    pkg="{{pkg_dir}}"
    glue="{{glue_dir}}"

    if [ ! -f "$pkg/batch_qr_scanner_lib_bg.wasm" ]; then
        echo "[sync-wasm] Could not find the wasm build at: $pkg" >&2
        echo "Build it first: just build-engine" >&2
        exit 1
    fi

    mkdir -p "$glue"

    # Glue JS + types live next to the app source so bundler + TS can
    # resolve them. The .wasm binary sits beside the glue so
    # `new URL(..., import.meta.url)` resolves during bundling.
    cp "$pkg/batch_qr_scanner_lib.js" "$glue/"
    cp "$pkg/batch_qr_scanner_lib.d.ts" "$glue/"
    cp "$pkg/batch_qr_scanner_lib_bg.wasm" "$glue/"
    # The worker bootstrap re-imports this directory as a package, so the
    # glue's package.json (its "main" points at the glue file) must travel
    # with it for the bundler to resolve that import.
    cp "$pkg/package.json" "$glue/"

    # wasm-bindgen-rayon emits a worker bootstrap under snippets/. Its
    # directory name embeds a build hash that changes between builds, so
    # clear the stale copy first to avoid piling up old snippets.
    if [ -d "$pkg/snippets" ]; then
        rm -rf "$glue/snippets"
        cp -r "$pkg/snippets" "$glue/snippets"
        echo "[sync-wasm] synced worker snippets into web/wasm/snippets/"
    fi

    echo "[sync-wasm] synced wasm artifacts into web/wasm/"

# Full production build: rebuild the engine, sync it into web/, then run
# the Next.js static export.
build-web: wasm
    #!/usr/bin/env bash
    set -euo pipefail
    cd "{{web_dir}}" && just build

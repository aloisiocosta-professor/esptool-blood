# PORT-004.2 web image host adapter

Spec: issue #19; dependency #32/#37/#40. Base ca1afe604b5210477d65f09e19bdd362df4b98cd. No transport and no hardware. The adapter calls only compiled Blood exports for parsing, decoding, rewriting, and chip-dependent map values. JavaScript marshals inputs, enforces bounded allocations, verifies output metadata, copies outputs, maps documented profile and key indices, and handles typed errors; it never falls back to a parser/decoder.

Methods: loadImageHost(wasmBytes) returns an isolated synchronous API; parseIntelHex(text/bytes) returns ordered regions {address,data:Uint8Array}; parseImage(bytes,family 0/1 or a named profile) returns metadata and copied segment bytes; decodeBase64(text/bytes) returns Uint8Array; rewriteImage(bytes,{chip,address,mode,frequency,size}) returns {status,outcome,bytes} (independent copy even on no-op). Unsupported options are sent as invalid numeric codes for existing Blood preflight precedence. No chip authenticity/hardware compatibility assertion. Input caps 16 MiB HEX and Base64 UTF-8 bytes, 32 MiB binary/rewrite, HEX output 4 MiB + 4096×8 +4; image metadata max 298 bytes, Base64 output <= floor(input bytes × 3/4), rewrite <= input length. Reject shared memory input, invalid arguments, malformed return lengths, descriptors, pointers, and unknown status. On known core errors free buffers and remain usable; runtime traps or ABI contradictions retire instance. Never expose pointers or WASM views.

Oracles: prior pinned actual upstream fixture snapshots (HEX 94, image 78, Base64 84, rewrite 219). Re-record via existing upstream scripts in CI and compare exact snapshots. Browser tests additionally compare Base64 to window.atob, not Node Buffer permissiveness. Reproduce with tools/image-host-ci.sh and tools/browser-test.sh image-host-browser.html. Verify errors, no aliasing, bounds, malformed/trap response retirement; no physical claims. All implementation and test status reported separately.

Local pre-commit execution: RED missing adapter module recorded in red.log; first browser launch exited 127 at missing Chromium executable (not a test result); restored Chromium headless package 156.0.8078.79-1~deb13u1 from signed Debian metadata, executable SHA-256 b1e32173f639e0eee91aae2fef4c370c623e3a26a7c9ba68a20349657ff41933. 579 Node and 579 Chromium checks passed, including 475 baseline cases, 84 actual atob checks, input/ownership/fault tests. Additional Node 30 stub length/hash checks passed; no stub execution or payload copies committed. Exact clean-source candidate 1747dd9461a6f46f78ebf96431fc70aac96285d6, tree e4c7f41d616d5b04a290f84faed00f32b75a8f9f: three manifests under provenance record Node+stub replay, real Chromium replay, and full native 503/503, all exit 0. Browser executable version/hash above; manifest runner captures Blood/LLVM/Node/Python. Verify with python3 tools/verify-image-host-provenance.py. Current CI must reproduce on exact proposed head.

Public API example (standalone, not a flashing API):

```js
import {loadImageHost, ImageHostError} from './web/image.mjs';
const host = await loadImageHost(await (await fetch('./protocol.wasm')).arrayBuffer());
const binary = host.decodeBase64('AQID');
const regions = host.parseIntelHex(':021000001122BB\n:00000001FF\n');
// host.parseImage(binary, 'ESP32') would reject the short non-firmware input.
// host.rewriteImage(validBytes, {chip:'ESP32-S3', address:0, mode:'dio', frequency:'40m', size:'4MB'})
// returns a copied result, with explicit outcome. This does not authorize flashing.
```

Independent review correction (current source): adversarial Uint8Array subclasses could override byteLength/buffer getters, allowing allocation beyond the host cap or hidden SharedArrayBuffer; detached input could leak raw TypeError. RED reproduced the oversized subclass reaching Blood (abiCode -1 instead of host InputLimit). Correction uses intrinsic TypedArray tag/byteLength/buffer and ArrayBuffer brand checks, catches detached snapshot failure as ImageHostError InputType. Four added tests include spoofed byteLength, hidden shared buffer (Node; browser fallback verifies fake tag when SharedArrayBuffer is not exposed), detached input and throwing public getters. Pre-commit Node 583+30 and real Chromium 583 passed. Historical 579-case candidate manifests are preserved, not asserted as current code evidence.

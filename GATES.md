# Gates: OpenAPI documentation for the public JSON events API

OWNS: GATES.md, PLAN.md, openapi.yaml, README.md, llms.txt, scripts/verify-openapi.mjs, package.json

Scope: an accurate OpenAPI 3.1 spec (root `openapi.yaml`, served at `/openapi.yaml`) for GET /api/v1/events plus the static /data snapshots, derived from code and live data, with README/llms.txt discovery guidance, validated against live production responses and the existing tests/build, committed on main.

- [x] G0: this ledger states outcomes that can fail
  CHECK: node /home/tomyo/.agents/skills/unlazy/scripts/gate-lint.mjs GATES.md
  EXPECT: LINT OK
  EVIDENCE: automatic-evidence=v1; definition-sha256=c6e1d8e06cb0d49ee4ada5dc8ce83d3d9c8b314125618a05cd81ccef652d8d26; exit=0; EXPECT=matched; output-sha256=48630b7361dd44ee870917b12c3d19b9d7bdea738aaca16bb04d4cab83b772d2; output-bytes=8; shell=/bin/sh; cwd=/home/tomyo/projects/trasla-eventos; path=c2c431c1e0af/6 entries

- [x] G1: openapi.yaml parses and is structurally valid OpenAPI 3.1 (info, servers, paths, operations, responses, component schemas with all 23 evidenced event keys: 22 named + the `""` artifact)
  CHECK: node scripts/verify-openapi.mjs
  EXPECT: openapi verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=4102a2abdab101032fe7fb619d5fc926220d722900c6ae392b29e6f1d74eb631; exit=0; EXPECT=matched; output-sha256=520d85efb35b610f1adee7114f53a2297ba37fbe6daa8768115e855189ce17fc; output-bytes=28; shell=/bin/sh; cwd=/home/tomyo/projects/trasla-eventos; path=c2c431c1e0af/6 entries

- [x] G2: spec records the code contract — paths limited to /api/v1/events and /data/events.json + /data/events-all.json; includePast/forceFresh documented as presence-only; 500 error shape; cache semantics; HTML routes (/e/{slug}, /eventos-{when}/, /lugar/{locality}/) absent as operations
  CHECK: node scripts/verify-openapi.mjs --contract
  EXPECT: contract verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=d34a4d509544f1aa0b47ef22bf68fe1ce31bfc990096b043db69bdaade836043; exit=0; EXPECT=matched; output-sha256=01bd2ce8b4fc8421d8a3262708ff727450da1ad03b0ac944cc193253fb92ba37; output-bytes=29; shell=/bin/sh; cwd=/home/tomyo/projects/trasla-eventos; path=c2c431c1e0af/6 entries

- [x] G3: spec matches live production — /api/v1/events (default and ?includePast) and both /data snapshots return arrays whose every record satisfies the Event schema (key set, types, ISO dates, slug/linkToEvent/UUID patterns), and observed headers match documented cache/CORS semantics
  CHECK: node scripts/verify-openapi.mjs --live
  EXPECT: live verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=288a14fdbd96f746a7fd28f3feb34b74554506b7427fd20967544724ff01c60e; exit=0; EXPECT=matched; output-sha256=fb0adf7fdafe3f34f2f503afb4f891d879ed822a29f2c0342c2991f304c08422; output-bytes=70; shell=/bin/sh; cwd=/home/tomyo/projects/trasla-eventos; path=c2c431c1e0af/6 entries

- [x] G4: README.md and llms.txt give accurate discovery guidance (endpoint URL, presence-only params, snapshots, spec location, contract notes)
  CHECK: node scripts/verify-openapi.mjs --docs
  EXPECT: docs verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=d2f0969fc03bb79443ea95c95a62411eb4724d95ad4edc66c282d9c70110fc3b; exit=0; EXPECT=matched; output-sha256=a0b8a56b9e9cb377e1fea7fae83d4d29732b8b0c504e680f2cb1a3871fed8f8a; output-bytes=25; shell=/bin/sh; cwd=/home/tomyo/projects/trasla-eventos; path=c2c431c1e0af/6 entries

- [x] G5: existing test suite still passes (no regression from docs-only change)
  CHECK: npm test 2>&1 | grep -E '^ℹ (pass|fail)'
  EXPECT: ℹ pass
  EVIDENCE: automatic-evidence=v1; definition-sha256=e2e1ddde10197919d21732f50dc602c0ac2a1db4265dffffd39e3606e1b4d8ff; exit=0; EXPECT=matched; output-sha256=da7eb35aa92ba1743b09dee851a6f2d0609adba53737a4ab60fa9cf07dc214f3; output-bytes=23; shell=/bin/sh; cwd=/home/tomyo/projects/trasla-eventos; path=c2c431c1e0af/6 entries

- [x] G6: static build copies the spec so it is served at /openapi.yaml on the production static deployment
  CHECK: npm run build && node -e "require('node:fs').accessSync('dist/openapi.yaml'); console.log('build contains openapi.yaml')"
  EXPECT: build contains openapi.yaml
  EVIDENCE: automatic-evidence=v1; definition-sha256=3c544d2d99ef6319449030b38e609523c5fa5563b9d799c1e82849a3d6e045d6; exit=0; EXPECT=matched; output-sha256=01c93c5effeeac73ac8bd1d35cc841e3fd8a8f8b5dbd85d4c82f52bf3ad0e24b; output-bytes=1830; shell=/bin/sh; cwd=/home/tomyo/projects/trasla-eventos; path=c2c431c1e0af/6 entries

- [x] G7: implementation committed on main with a clean tracked working tree
  CHECK: test -z "$(git status --porcelain --untracked-files=no)" && echo working tree clean
  EXPECT: working tree clean
  EVIDENCE: automatic-evidence=v1; definition-sha256=4125026f016833929d0ff44bde1d5b1f35d14ae29f67832ff67e86cbe7343e82; exit=0; EXPECT=matched; output-sha256=192cee086064371b9dd767b08c53f04315d7242de0606e0155239a67745bd129; output-bytes=19; shell=/bin/sh; cwd=/home/tomyo/projects/trasla-eventos; path=c2c431c1e0af/6 entries

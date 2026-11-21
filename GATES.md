# GATES — google-drive-proxy JPEG enforcement (9004 fix)

Mode: solo (single-file patch + verify; ~<30 min). Ledger: 0/6 gates DONE.
Source fix (Browserless→Drive JPEG) already shipped in trasla-operations c9eba6c.
No ABANDON conditions — every gate is locally verifiable; deploy lag only delays T5, never invalidates it.

| id | gate | CHECK | EXPECT | STATUS |
|----|------|-------|--------|--------|
| T1 | Patch: non-JPEG image → refetch upstream final URL with `-rj` appended; buffer body + explicit Content-Length; clearTimeout; explicit HEAD branch (headers-only, same pipeline) | `node --check api/google-drive-proxy.js && rg -n '\-rj|Content-Length|clearTimeout|HEAD' api/google-drive-proxy.js` | syntax OK; all four mechanisms present | PENDING |
| T2 | Unit tests: tests/google-drive-proxy.test.js via `npm test` (node --test, stubbed fetch): jpeg pass-through w/ Content-Length; png → `-rj` refetch → image/jpeg; HEAD no-body; non-image 415; video untouched by -rj | `npm test` | all suites pass incl. new file | PENDING |
| T3 | Commit on main referencing 9004 + tests included | `git log --oneline -1 && git show --stat HEAD` | one commit touching api/google-drive-proxy.js + tests/ | PENDING |
| T4 | Pushed to origin main (Vercel git deploy triggers) | `git status -sb` | `## main...origin/main` up to date | PENDING |
| T5 | Live: proxied legacy PNG ID returns `content-type: image/jpeg` + Content-Length; HEAD works; use cache-buster query to bypass stale edge entry | `curl -sg -D - -o /dev/null --max-time 20 'https://eventos.trasla.com.ar/api/google-drive-proxy?url=<lh3 =w1080>&cb=<ts>'` | `content-type: image/jpeg` + integer content-length | PENDING |
| T6 | Regression: JPEG-upstream URL proxied unchanged (no double re-encode error), proxy still rejects non-image 415 (unit-covered) + live smoke of a `-rj` upstream URL returns image/jpeg | curl same proxy with upstream `=w1080-rj` | `content-type: image/jpeg` | PENDING |

Evidence lines appended under each gate at completion. Report only when ledger is 6/6 or an honest partial with reasons.

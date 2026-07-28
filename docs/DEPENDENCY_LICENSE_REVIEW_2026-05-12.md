# Dependency License Review (2026-05-12)

Command run:

```powershell
npx license-checker --summary --production
npx license-checker --production --json > output/licenses-prod.json
```

## Summary

- MIT: 191
- BSD-2-Clause: 15
- ISC: 9
- Apache-2.0: 6
- BSD-3-Clause: 3
- BSD*: 1
- (MIT OR WTFPL): 1
- (MIT OR GPL-3.0-or-later): 1
- (MIT AND Zlib): 1
- (BSD-2-Clause OR MIT OR Apache-2.0): 1
- UNLICENSED: 1
- 0BSD: 1

## Notes

- The sole `UNLICENSED` entry is the local root package (`research-workbench-v2`), which is expected for a private app package.
- No additional `UNLICENSED` third-party runtime dependencies were found in production dependency output.
- Raw machine-readable results are saved at:
  - `output/licenses-prod.json`

## Follow-up

- If redistribution scope changes (public release), re-run this report and attach legal policy mapping for any non-MIT/BSD/ISC packages.

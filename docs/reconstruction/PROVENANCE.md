# Reconstruction provenance

## Original evidence

The input `RelayForge-v0.1.0.zip` contains 52 project files and no Git directory.
Its SHA-256 is
`bbe8dd6c17b8e3ed709de6ba6fdbda2f84cf7ad4e6be7b9be5b53e5bbea477c0`.
The untouched archive was backed up before changes. The
[original manifest](original-manifest.json) records entry sizes, hashes and ZIP
timestamp tuples. ZIP timestamps have no timezone and do not establish feature
development dates.

The verified GitHub remote is `https://github.com/sahilimamk/relayforge.git`.
Its original import commit is `a3555fc145fde18907ece9b331a806c6a9e69b0e`.
Its recorded author timestamp is December 6, 2026, 05:07:08 IST; its committer
timestamp is 05:07:45 IST. All 51 imported files match their archive counterparts.
The archive additionally contains the CI workflow. This original commit and its
metadata remain unmodified in the retained pre-rewrite history.

## Authorized date reconstruction

The initial organization created 47 meaningful reconstruction steps, integrated
them with the original import, and later corrected the reference milestone map.
Those commits originally used actual December 6 timestamps. The user then
explicitly clarified that Git commit dates themselves should span November 6 to
December 5 and authorized rewriting the already-published `main` history.

This dated reconstruction was executed at **2026-12-06T12:10:44+00:00**.
Its 47 commits use reconstructed author **and** committer dates in Asia/Kolkata.
Both Git date fields are deliberately assigned reference dates, so neither field
is evidence of actual November development. Each commit message includes:

- `Reconstruction-Step`: the stable step ID, R01 through R47.
- `Reconstructed-Date`: the reference timestamp applied to Git metadata.
- `Reconstruction-Executed-At`: the actual execution timestamp of this rewrite.
- `Original-Reconstruction-Commit`: the source commit from the initial sequence.

The [milestone map](TIMELINE.md) assigns all steps once in dependency order over
30 days. The first commit on each day retains the supplied reference time;
additional steps on that day follow at three-minute intervals. No empty commits,
placeholder implementation, or unrelated code changes are used to fill dates.

## Backup and publication method

Before the authorized rewrite, a complete Git bundle was created as
`RelayForge-before-dated-rewrite.bundle` outside this repository. The previous
`main` tip, `7d6472ecd19ab4451ac95acd419f607e142d5ab4`, is retained on
`codex/archive-before-dated-rewrite`. That branch contains the original import,
initial reconstructed sequence, integration merge, and timeline correction,
with their genuine recorded timestamps unchanged.

The new `main` is a clean linear sequence of 47 dated reconstruction commits.
Feature branches `codex/backend`, `codex/delivery-engine`, `codex/security`,
`codex/dashboard`, and `codex/deployment` identify corresponding rewritten phase
tips. `codex/reconstructed-history` also identifies the dated sequence. These
rewritten refs are published with explicit expected-ref `--force-with-lease`
guards and an atomic push, so unexpected remote changes cause rejection.

The existing annotated `v0.1.0` tag is preserved unchanged, with tag object
`fa3d4343fe8465341c7b3673dbe6419608d09c4d` pointing to original release commit
`5636811fe630e067fa8af5c9db1cbe0d335b9a72`. The tag remains a record of the original
validated release and is not silently moved into rewritten history.

## Preservation and verification

Every original implementation source, dependency file, migration, test, deployment
definition, image and Word guide is retained byte for byte. `README.md` and
`docs/VALIDATION.md` contain the reviewed original-documentation additions.
Reconstruction-specific provenance, timeline and release notes are corrected to
describe the date rewrite. No runtime behavior or technology is changed.

`node scripts/verify-source.mjs` verifies original implementation hashes and reports
the two reviewed original-documentation exceptions separately. Prior validation
claims remain clearly separated from tests actually executed. The external
dated-rewrite report supplies the old/new hash map, applied dates, backup hashes,
checks, release tag and verified publication status.

Supplied document exercises and future-roadmap suggestions remain project content;
they do not authorize unrelated work. The reconstructed dates must not be
presented as independently verified historical activity.

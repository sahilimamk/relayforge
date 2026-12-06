# Reconstruction provenance

## Evidence and dates

The input is `RelayForge-v0.1.0.zip`, containing 52 project files and no `.git`
directory. Its SHA-256 is
`bbe8dd6c17b8e3ed709de6ba6fdbda2f84cf7ad4e6be7b9be5b53e5bbea477c0`.
The untouched archive and a manifest were backed up outside the repository before
source changes. The [original manifest](original-manifest.json) records each entry's
size, SHA-256, and ZIP timestamp tuple. ZIP timestamps have no timezone and are
not evidence of source authorship or the requested November development activity.

The user authorized `https://github.com/sahilimamk/RelayForge.git`. A read-only
fetch found the already-published baseline commit
`a3555fc145fde18907ece9b331a806c6a9e69b0e`, authored by Sahil Khan using the
GitHub noreply address associated with `sahilimamk`. Its recorded author date is
December 6, 2026, 05:07:08 IST and committer date is 05:07:45 IST. These verifiable
Git metadata values are preserved unchanged. They establish the recorded import
time, not the dates when individual features were originally developed.

All 51 files in that remote commit match their archive counterparts byte for byte.
The archive additionally contains `.github/workflows/ci.yml`. A complete Git bundle
of the fetched remote was backed up before organization. Existing history is not
rebased, amended, deleted, or force-pushed.

## Method

The [reference timeline](TIMELINE.md) is a reconstructed, unverified schedule
revised at the user's request within the supplied November 6–December 5 reference
period. Its milestone groups now follow `R01`–`R47` exactly once in dependency
order; the original daily reference times are retained. All new author, committer, and tag
timestamps are actual creation times on December 6, 2026, displayed in
Asia/Kolkata (UTC+05:30). No `GIT_AUTHOR_DATE` or `GIT_COMMITTER_DATE` override is used.
The new commits use the existing remote maintainer's verified noreply identity.

An independent root on `codex/reconstructed-history` introduces the archived files
in 47 meaningful steps, identified as `R01`–`R47` in commit trailers. Partial
introductions of the existing queue and API files follow functional boundaries;
their final contents are the original files. Commits do not claim to have been
made during the reference period. No placeholder implementation or empty commit
is added to manufacture a milestone count.

Feature branches are stacked in dependency order: `codex/backend`,
`codex/delivery-engine`, `codex/security`, `codex/dashboard`, and `codex/deployment`.
Backend and engine branches advance by fast-forward when consuming prerequisite
work. Their retained tips identify meaningful phase boundaries. The reconstruction
tip was merged into the existing `main` with both histories retained. That initial
organization produced 48 new commits (47 reconstructed steps and one integration
merge), plus the one unchanged original remote commit. It did not replace the
original published root.

A subsequent documentation commit corrects the milestone grouping on `main`. It
uses its actual creation timestamp and leaves all existing commits, feature-branch
tips and the published `v0.1.0` tag unchanged. The revised schedule is a logical
presentation of the reconstructed sequence, not a claim of historical activity.

## Preservation and scope

Every original source, test, dependency file, migration, deployment definition,
asset, and guide is retained. Only `README.md` and `docs/VALIDATION.md` receive
intentional documentation additions and clarification. New architecture, release,
timeline, and provenance documents explain the repository. The added
`scripts/verify-source.mjs` checks the archive manifest and rejects missing files
or changes to original implementation bytes. It reports the two reviewed
documentation exceptions separately.

The original validation report's December 4 assertions are preserved as supplied
claims, not silently adopted as checks performed during this reconstruction.
Current results are separately recorded in [validation](../VALIDATION.md).
The final external maintainer report records complete commit hashes, branch tips,
test evidence, release tag, original-file comparison, and actual push status.

Documents inside the supplied project are inspected as project content. Their
learning exercises, deployment suggestions, and future roadmap do not authorize
unrelated code changes, outbound messages, or deployment work.

# Local archive

A local archive is an account (`provider: "local"`) whose mail is a folder of `.eml` files on
this computer instead of an IMAP mailbox. The sync engine side, including the on-disk format,
is described in Mailspring-Sync's `docs/local-archive.md`.

## Status: M0, read-only

- **Adding one:** onboarding offers "Local Archive" (`page-account-settings-local.tsx`). It asks
  for a name and a folder, gives the account an undeliverable address derived from the folder
  (`archive-<hash>@local.invalid`, since accounts are matched by address), and runs
  `mailsync --mode test`, which creates the folder and checks it can be written.
- **Browsing and search:** folders and messages come from the engine like any account's. Search
  uses the local index; `server-search.ts` skips local archives.
- **Sending:** a local archive is never a sender. It is left out of `AccountStore.aliases()`
  (the From menu) and the "Send new messages from" preference, and
  `DraftFactory._accountForNewDraft()` never picks it (`Account.canSendMail()`).
- **Tasks:** the engine refuses anything that needs a mail server (flags, moves, drafts...) with
  error key `local-archive-unsupported`.
- **Removing it:** only the database rows go. The prompt names the folder, which stays on disk.

## Building

The `mailsync` submodule points at `robster7674/Mailspring-Sync`. Its commits have no prebuilt
binary on Mailspring's S3, so check the submodule out and build mailsync from it
(`mailsync/build.sh`, or the steps in `mailsync/CLAUDE.md`); with the submodule present,
`npm install` doesn't try to download one.

- `test.yaml` checks the submodule out; the specs never start mailsync.
- `build-linux.yaml` already builds mailsync from source, so it packages the fork's engine.
- `build-windows.yaml`, `build-macos.yaml` and `build-linux-arm64.yaml` (manual dispatch) still
  expect an S3 prebuild and fail at `npm ci`. They need a build-from-source step before they can
  package a release of the fork.

## Still to do

1. **M1:** flag, move, delete and folder tasks written back to the files on disk.
2. **M2:** "Archive locally": copy messages from an IMAP account (export in the source account,
   ingest in the archive), chained by a runner modelled on `mbox-export-runner.ts`, with the
   server copy kept.
3. **M3:** delete on the server once the archive has committed the copy, including Gmail.
4. **Compose from the archive:** reply and forward from a real account (today a reply is
   created on the archive account and the engine refuses to save it).
5. **M4:** mbox import and export, a mail-rule action, metadata carry-over, Windows and macOS
   path testing.

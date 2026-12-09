# GitHub Release Checklist

Use this checklist whenever publishing a stable Nexora release.

## Before publishing

1. Confirm that no real bot tokens, passwords, private keys, certificates, database dumps, or `.env` files are tracked.
2. Review third-party code and confirm the project's licensing and ownership status before adding a license.
3. Run backend tests and the admin production build.
4. Run `bash -n` on shell scripts and ShellCheck when available.
5. Test installation and upgrade in an isolated Ubuntu environment.
6. Confirm that the release notes match the features included in the selected tag.
7. Publish only after the release target and tag have been checked.

## Publish through GitHub Releases

1. Open the repository's **Releases** page and choose **Draft a new release**.
2. Enter a new version tag, for example `v1.2.0`. Do not reuse an existing tag.
3. Select the intended target branch. For a normal stable release, use `main` after all intended changes have been merged.
4. Add a clear release title and user-facing release notes.
5. Leave **Set as a pre-release** unchecked for a stable release.
6. Publish the release and verify that it appears as the latest published release.

### Important: first baseline release

The initial `v1.0.0` release intentionally points to commit `f6afa7bfbbfd72d39dc60a5d01ebada636727ec1` through the `release/v1.0.0` branch. It is the baseline before mandatory Telegram channel membership.

The `v1.1.0` release points to `main` and includes mandatory Telegram channel membership.

## Installer and updater behavior

The installation and update scripts use the GitHub **latest published release** by default:

- Fresh installation bootstrap:
  `https://raw.githubusercontent.com/Zenvoraa/SocializingBot/main/scripts/install.sh`
- Update an existing installation:
  `cd /opt/datingbot && sudo ./scripts/update.sh`
- Interactive server management menu:
  `nexora` (or the legacy alias `datingbot`), then choose **Update**.

The bootstrap script is downloaded from `main`; it then resolves the latest published GitHub Release and downloads that release's source archive. The updater follows the same latest-release behavior. If no published release can be resolved, the scripts fall back to the `main` branch archive.

To install or update a specific version intentionally, set `RELEASE_TAG` to the desired tag when invoking the script, for example `RELEASE_TAG=v1.1.0`.

## Verify after publishing

1. Open the release page and confirm the tag, target, title, notes, and published status.
2. Confirm that the intended release is marked as the latest stable release.
3. On a test server, run the update script and inspect its output to ensure it downloaded the expected tag.
4. Check service health, admin-panel access, bot operation, and existing data after the update.
5. For feature releases, verify the new feature from its intended UI or bot entry point.

GitHub automatically provides source ZIP and TAR.GZ archives for published tags; a separate source archive upload is normally unnecessary.

## Release history

- **v1.0.0** — initial baseline, before required Telegram channel membership.
- **v1.1.0** — required membership in up to three Telegram channels, admin-panel controls, Telegram `/channels` commands, bot administrator-permission checks, and membership re-check buttons.

## Security reminder

Never publish secrets or production data in release notes, repository files, screenshots, workflow logs, or release assets. Do not run destructive uninstall or restore operations as part of release verification on a production server.

# Changelog

All notable project changes are documented here.

## [1.1.0] - Required Telegram Channel Membership

### Added
- Mandatory membership checks for up to three Telegram channels.
- Admin-panel controls to add, verify, enable, disable, and remove required channels.
- Telegram admin commands under /channels to manage the same settings.
- Join buttons and a membership re-check button for users who have not joined all required channels.
- Telegram Bot API validation that confirms the bot is an administrator in each configured channel.
- Private-channel support through a numeric channel ID and an invite link.
- Fail-closed handling when Telegram cannot verify membership or the bot loses channel administrator access.
- Backend tests for channel administrator verification and user membership status.
- A dedicated GitHub Actions build for the admin dashboard.

### Compatibility
- Existing installations keep their current settings. Mandatory membership is disabled by default.
- No database migration is required; the setting is stored in the existing PlatformSetting collection.
- The previous v1.0.0 baseline does not include this feature.

## [1.0.0] - Baseline

- Initial stable project baseline before mandatory Telegram channel membership was introduced.

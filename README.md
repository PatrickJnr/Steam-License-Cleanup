<div align="center">

# Steam License Cleanup

![Version](https://img.shields.io/badge/version-2.2.1-blue?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)
![Userscript](https://img.shields.io/badge/Tampermonkey-compatible-brightgreen?style=flat-square)

A userscript that scans your Steam licenses and safely removes unwanted free items such as demos, betas and trailers.

</div>

The script scans your licenses against your criteria, shows every match for review, and removes only what you approve. It cannot remove paid games or DLC.

## Features

| Feature                | Description                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------- |
| Safe by design         | Uses only Steam's removal function for free licenses. Purchased items cannot be removed.             |
| Date range filtering   | Limit a scan to a start date, an end date, or both. The scan stops once it passes the start date.    |
| Full scanning          | Walks every license page, including pages with no matches, and collects all results.                 |
| License type filter    | Restrict matches to games, DLC, soundtracks or demos.                                                |
| App lookup             | Shows each match's App ID and Steam type where the app can be found by name. Optional.               |
| Interactive review     | Search, review and deselect any match. Nothing is removed without final confirmation.                        |
| Dry run                | Preview what would be removed without removing anything.                                             |
| Exclusion list         | Protect licenses by keyword, even when they match an inclusion keyword.                              |
| Configurable delay     | Set the pause between removals to stay under Steam's rate limits.                                    |
| Rate-limit handling    | Detects rate limiting, pauses, then resumes automatically.                                           |
| Progress and cancel    | Live progress with an estimated time remaining, and a Stop Cleanup button at any point.                    |
| Persistent settings    | Keywords, exclusions and delay are saved in your browser.                                            |
| Summary and export     | View removed licenses after a cleanup and export the list to a text file.                            |

## Installation

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/).
2. [Install the script](https://github.com/PatrickJnr/Steam-License-Cleanup/raw/main/Steam-License-Cleanup.user.js).
3. Confirm the installation in the tab your userscript manager opens.

## Usage

1. Open your [Steam licenses page](https://store.steampowered.com/account/licenses/).
2. Optionally set a start and end date, and a license type.
3. Optionally open **Settings** to edit inclusion keywords, exclusion keywords, the removal delay and app lookup.
4. Click **Scan for Removable Licenses**, or **Dry Run (Preview)** to preview only.
5. Review the results and uncheck anything you want to keep.
6. Click **Remove Selected** and confirm.
7. When finished, use **Export List** to save a record of what was removed.

Leave the keyword lists empty to match every removable license in the selected date range.

## Screenshots

**Controls**

![Controls on the licenses page](docs/controls.png)

**Settings**

![Settings modal](docs/settings.png)

**Review**

![Reviewing matches before removal](docs/review.png)

**Dry run results**

![Dry run results](docs/dry-run.png)

## FAQ

**Can this remove paid games or DLC?**
No. It only uses Steam's removal function for free licenses such as demos, betas and free weekends.

**Is removal permanent?**
Yes. Once Steam removes a free license it is gone from your account. Use the review step and Dry Run to avoid mistakes.

**How are licenses matched?**
A license matches if its name contains an inclusion keyword and no exclusion keyword, and its date falls inside the selected range. With no inclusion keywords, every non-excluded license in range matches.

**What do the type labels mean?**
With app lookup on, the script finds each match in the Steam store by its exact name and uses the type Steam reports. A label ending in `?` is a guess from the name, used when the app is hidden, delisted or ambiguous. The App ID comes from that name match; removal always uses the Package ID.

**Why is a scan slow?**
App lookup asks Steam about every match, and Steam limits how fast it answers. The script waits and resumes, and remembers what it has found. Turn lookup off in Settings for faster scans.

**What is Steam error 29?**
Steam still lists some licenses that are already removed. The script skips them and leaves them out of later scans. To forget them, delete `steamLicenseCleanupGone` from the site's local storage in your browser's developer tools.

**Why is there a delay between removals?**
Steam rate-limits removals. The default delay is 10 minutes and can be changed in Settings. If a limit is still hit, the script waits 30 seconds and continues.

**Is it safe to use on my account?**
The script is open source and runs in your browser. It talks only to Steam, exactly as if you clicked remove yourself, and cannot see your password.

## Troubleshooting and contributing

If the script does not run, confirm you are logged in to `store.steampowered.com` and check the browser console (F12) for errors. Issues and pull requests are welcome.

## Credits

@retvil, @TCNOco, @RavenStryker, @KAURkulaator

## License

MIT

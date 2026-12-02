<div align="center">

# Steam License Cleanup

![Version](https://img.shields.io/badge/version-2.0-blue?style=flat-square)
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
| Interactive review     | Review and deselect any match. Nothing is removed without final confirmation.                        |
| Dry run                | Preview what would be removed without removing anything.                                             |
| Exclusion list         | Protect licenses by keyword, even when they match an inclusion keyword.                              |
| Configurable delay     | Set the pause between removals to stay under Steam's rate limits.                                    |
| Rate-limit handling    | Detects rate limiting, pauses, then resumes automatically.                                           |
| Progress and cancel    | Live progress with an estimated time remaining, and a Cancel button at any point.                    |
| Persistent settings    | Keywords, exclusions and delay are saved in your browser.                                            |
| Summary and export     | View removed licenses after a cleanup and export the list to a text file.                            |

## Installation

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/).
2. [Install the script](https://github.com/PatrickJnr/Steam-License-Cleanup/raw/main/Steam-License-Cleanup.user.js).
3. Confirm the installation in the tab your userscript manager opens.

## Usage

1. Open your [Steam licenses page](https://store.steampowered.com/account/licenses/).
2. Optionally set a start and end date, and a license type.
3. Optionally open **Settings** to edit inclusion keywords, exclusion keywords and the removal delay.
4. Click **Scan for Removable Licenses**, or **Dry Run (Preview)** to preview only.
5. Review the results and uncheck anything you want to keep.
6. Click **Remove Selected** and confirm.
7. When finished, use **Export List** to save a record of what was removed.

Leave the keyword lists empty to match every removable license in the selected date range.

## Screenshots

<details>
<summary>Show screenshots</summary>
<br>

Controls and settings:

<img width="372" alt="Controls on the licenses page" src="https://github.com/user-attachments/assets/5a917edc-2543-4d42-9eb8-e3e4276646f5" />
<img width="862" alt="Settings modal" src="https://github.com/user-attachments/assets/66c70741-7d19-46ac-a909-78df316bc86b" />

Review and confirmation:

<img width="862" alt="Review list" src="https://github.com/user-attachments/assets/24b4bcc9-1fc4-46ae-9dd9-abc1b1e4a18e" />
<img width="862" alt="Confirmation prompt" src="https://github.com/user-attachments/assets/d5ad9cd8-5822-4cf2-9785-5ceb3b4bd131" />

</details>

## FAQ

**Can this remove paid games or DLC?**
No. It only uses Steam's removal function for free licenses such as demos, betas and free weekends.

**Is removal permanent?**
Yes. Once Steam removes a free license it is gone from your account. Use the review step and Dry Run to avoid mistakes.

**How are licenses matched?**
A license matches if its name contains an inclusion keyword and no exclusion keyword, and its date falls inside the selected range. With no inclusion keywords, every non-excluded license in range matches.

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

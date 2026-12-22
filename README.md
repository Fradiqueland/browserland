<div align="center">
  <img src="app/ui/assets/app-icon.png" width="104" alt="Browserland">
  <h1>Browserland</h1>
  <p>Keep work, client and personal accounts in separate browser profiles.</p>
  <p>
    <a href="https://github.com/Fradiqueland/browserland/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Fradiqueland/browserland?color=6753CE&label=Latest"></a>
    <a href="https://github.com/Fradiqueland/browserland/actions/workflows/build-release.yml"><img alt="Installer checks" src="https://github.com/Fradiqueland/browserland/actions/workflows/build-release.yml/badge.svg"></a>
  </p>
  <p><a href="https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Windows-Setup.zip"><strong>Download for Windows</strong></a> &nbsp; · &nbsp; <a href="https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Mac-Universal.zip"><strong>Download for Mac</strong></a> &nbsp; · &nbsp; <a href="https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Tutorial.zip"><strong>PDF tutorial</strong></a></p>
</div>

## Downloads

Choose one ZIP and extract it before opening the installer. Each link follows the latest published release.

| Platform | Recommended download | Other formats |
| :-- | :-- | :-- |
| **Windows x64** | [Setup · EXE](https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Windows-Setup.zip) | [Portable · EXE](https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Windows-Portable.zip) |
| **macOS 13+** · Intel and Apple Silicon | [Universal installer · PKG](https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Mac-Universal.zip) | [Portable app](https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Mac-Portable.zip) · [Disk image · DMG](https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Mac-DMG.zip) |
| **User guide** | [Multilingual tutorial · PDF](https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Tutorial.zip) | [Read online](app/docs/Browserland-Manual-Multilingue-0.22.0.pdf) |

Electron and Chromium come bundled. The Mac packages are unsigned and have not been notarized. [All versions, checksums and verification reports](https://github.com/Fradiqueland/browserland/releases)

![Browserland profile manager showing seven example profiles in three groups](app/docs/browserland-profiles.png)

## Your first profile

1. Choose **Create profile** and give it a name you will recognize.
2. Select the bundled Chromium browser, or use an installed copy of Google Chrome or Microsoft Edge. Use normal browsing to sign in through the browser's own interface.
3. Pick your startup pages, add a group and save. Click **Open** to launch the profile.

Each profile has its own local browsing data. You can group profiles, pin frequently used ones and export settings. Normal and customized modes use separate storage. Websites control their own sign-in requirements.

## Working with profiles

| Feature | How to use it |
| --- | --- |
| Performance | In Settings, choose Economy (5 minutes), Balanced (20 minutes) or Maximum performance (no automatic suspension). The timer applies to eligible hidden tabs in the embedded browser. Full browsers manage their own tabs. |
| Memory | Run diagnostics in Settings for an estimated memory snapshot of open profiles and a check for missing browsers. |
| Organization | Select Manual order and drag a profile avatar or use Alt + Up/Down. Pinned profiles stay together. |
| Recovery | After an interrupted session, choose which profiles to reopen. Daily backups retain up to seven sets of profile configurations. Use Import to restore configurations as separate profiles. |

## Updating safely

**From 0.24.0 onwards**, Browserland checks the latest stable Browserland release on startup and once a day. Choose **Update and restart** in the banner or use **Settings → Check for updates**. The banner lists compatible Electron and Chromium upgrades for your platform. You can cancel a download, or close active profiles and finish transfers before restarting.

The app downloads the matching installer or portable package and checks its size and SHA-256 against the GitHub release. On macOS, follow the system installer prompts for a PKG update. An interactive installation also checks the bundled components and offers a newer verified package when necessary. These checks cover components shipped with Browserland. Installed copies of Chrome and Edge manage their own updates.

**First upgrade from 0.23.0 or earlier** — download the matching package above once. Close all profile windows and the manager first. Back up your data directory before changing installation type.

- **Windows** — run Setup over the previous EXE installation. It reuses the registered directory and preserves the data folder. For an older MSI installation, back up your data and uninstall the MSI through Windows Settings first.
- **Mac installer** — the PKG installs in Applications. Profiles live in `~/Library/Application Support/Browserland`.
- **Portable** — keep the entire extracted folder together. Preserve the existing `data` folder. Before switching to the Mac installer, copy your backed-up portable data to the Application Support location before first launch. Keep both backups if a workspace already exists.

<details>
<summary><strong>Permanent download URLs</strong></summary>

Windows installer

```text
https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Windows-Setup.zip
```

Windows portable

```text
https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Windows-Portable.zip
```

Universal Mac installer

```text
https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Mac-Universal.zip
```

Mac portable

```text
https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Mac-Portable.zip
```

Mac disk image

```text
https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Mac-DMG.zip
```

PDF tutorial

```text
https://github.com/Fradiqueland/browserland/releases/latest/download/Browserland-Tutorial.zip
```

</details>

<details>
<summary><strong>Development and release verification</strong></summary>

Use Node.js 24 or later to run the application tests.

```sh
cd app
npm test
```

[GitHub Actions](.github/workflows/build-release.yml) resolves compatible runtime versions, builds the desktop packages and checks the Windows installer and the universal Mac PKG. Publication verifies the package receipts and the complete draft before making the release public. The [release script](app/scripts/ci-publish-release.py) generates the same ZIP names for every version.

The optional REA submodule is a development tool. Browserland declares `UNLICENSED`. Third-party components retain their respective licenses.

</details>

---

Created by **Antonio Fradique** · [More products](https://antoniofradique.net)

# DeliriumBrowser — visual prototype 0.1.0

A Chromium-powered desktop browser prototype with a custom DeliriumBrowser homepage inspired by the supplied reference.

## Run on Windows
1. Install Node.js LTS (64-bit).
2. Extract this ZIP.
3. Open PowerShell in the `DeliriumBrowser` folder.
4. Run `npm install`.
5. Run `npm start`.

## Build Windows installer
Run `npm run dist`. The installer is written to `dist/DeliriumBrowser-Setup-0.1.0.exe`.

## Implemented
- Electron desktop shell using Chromium
- Browser tabs, address/search, back, forward, reload and home
- Custom homepage with cosmic neon purple/red scene
- Left navigation, clock/date, search, quick links and quick tools
- Sidebar prototype panels for bookmarks, history, downloads, extensions and settings
- Music-player visual controls and version card

## Prototype limitations
The sidebar panels are currently UI placeholders; bookmarks/history/downloads are not yet connected to persistent browser data. Music controls are visual only and no music is bundled. Update checking is a placeholder. The cosmic artwork is generated with CSS gradients and shapes, so the homepage does not depend on a remote wallpaper URL. Before public distribution, implement and test browser permissions, certificate/security indicators, safe browsing, persistent bookmarks/history/downloads, privacy controls, updater, application icon, and a complete security review.

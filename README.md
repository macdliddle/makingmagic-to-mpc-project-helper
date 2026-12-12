# MakingMagic to MPC Project Helper 2.205.0

<p><img src="src/assets/MakingMagic-Otto.svg" width="88" alt="MakingMagic Otto mascot holding a card" /></p>

The MakingMagic to MPC Project Helper 2.205.0 moves card artwork from a supported MakingMagic card editor to a project in [MakePlayingCards (MPC)](https://www.makeplayingcards.com/). The extension runs in your browser and uses your existing MPC browser session. MakingMagic does not receive the artwork as part of this extension transfer.

This is an optional convenience for people using MakingMagic's card editors. You can also use MPC's own site and upload artwork yourself.

MakingMagic.ca is independent and is not affiliated with, endorsed by, or sponsored by MakePlayingCards or Wizards of the Coast.

## What the extension does

1. The card editor renders selected card fronts and backs on your device.
2. You choose to continue and approve the transfer in the extension's project dialog.
3. The extension receives the approved image files in your browser and uses your open MPC session to create a project.
4. MPC handles its project review, manufacturing options, checkout, payment, and shipping.

The extension does not place an order or submit payment. Review your project and complete any purchase yourself on MPC.

### Why use an extension?

The extension performs the artwork transfer from your browser to MPC. This avoids routing those image files through MakingMagic's servers and avoids a MakingMagic-hosted image-transfer allowance. The browser still needs to send the files to MPC, and MPC's own account, product, file, and order restrictions continue to apply. The extension is not a promise of unlimited MPC usage.

The separate MakingMagic-hosted transfer option, when offered by a card editor, can have an allowance of **108 physical cards per paid membership period**. Copies count toward that allowance; it refreshes 24 hours after the membership period rolls over. The editor displays the applicable allowance and usage. That hosted option is distinct from this browser extension.

## Privacy and permissions

- Artwork is sent to the extension only after you choose the project and approve the transfer in the card editor.
- The extension then sends the approved artwork to MPC through your browser. It is not uploaded to MakingMagic as part of this direct-transfer path.
- The extension needs access to supported MPC/PrinterStudio pages to provide its project interface and work with MPC.
- It needs access to a supported MakingMagic editor page to receive a handoff you explicitly initiate there. Firefox may ask you to grant this site access; use the extension's toolbar action on the editor tab if prompted, then return to the editor and retry.
- It may read public MakingMagic banner settings to display current notices in its project interface. Those settings do not include card artwork.
- The Firefox build discloses that it handles and transmits user-selected website content (card artwork) to MPC to create the project. The extension does not send that artwork to MakingMagic. Store privacy declarations will be reviewed against the exact package before publication.

The extension's source is public: [github.com/macdliddle/makingmagic-to-mpc-project-helper](https://github.com/macdliddle/makingmagic-to-mpc-project-helper). You can inspect the code, build instructions, and license in this repository.

## Browser availability

The project contains Firefox and Chromium-family builds. The intended supported browsers are **Firefox** and **Chrome/Edge**. Store availability and review are separate from this source repository; use the relevant official store listing when one is published. Do not install unsigned development packages as if they were store-reviewed releases.

## Install

Install the signed Firefox release from the [Mozilla Add-ons listing](https://addons.mozilla.org/en-US/firefox/addon/mmca-to-mpc-helper/).
New builds appear there after Mozilla approves them. Use the official Chrome
Web Store listing when a Chromium release becomes available.

Repository builds are for development and review. Firefox removes temporary
add-ons when it closes. Standard Firefox requires a signed release for a
permanent installation.

## Troubleshooting

### The card editor says the helper is not connected

1. Confirm the extension is enabled in the browser.
2. Open the extension's permissions/details and allow it to access the MakingMagic editor address you are using.
3. For Local Card Editor, open `http://127.0.0.1:4174/` or `http://localhost:4174/` in Firefox and click the helper's toolbar button. Accept the permission prompt for that hostname. Firefox remembers the grant. The helper reconnects on later visits, after browser restarts, and after an extension update.
4. To revoke the grant, open the helper in `about:addons` and turn off access for that hostname under **Permissions**. If the extension was installed temporarily, reload it after restarting Firefox.
5. Open or sign in to MPC when the helper asks. MPC may sign you out after inactivity.

### The project dialog reports a transfer or upload error

Keep the MPC tab open, confirm you are signed in, and retry from the editor. If it still fails, download the editor's connection log and include it when contacting MakingMagic support. The diagnostic log contains fixed lifecycle events and should not contain card image bytes, cookies, or account passwords.

## Contact

For MakingMagic editor or integration issues, use the [MakingMagic contact page](https://makingmagic.ca/contact). MPC account, checkout, manufacturing, payment, and shipping questions should be directed to MPC.

## Reproducible Firefox store build

The Firefox store package was built on Ubuntu 26.04 x86_64 with Node.js
24.22.1 and npm 11.19.1. Use those versions when reproducing this release.
The submitted source archive includes `package-lock.json`; use `npm ci` so
the exact dependency versions, including the pinned upstream `mpc_api` commit,
are installed. Its post-install script applies the required browser-compatibility
patches before bundling.

From the extracted source archive root:

```sh
npm ci
npm run package:store
```

This runs the Chromium and Firefox production builds and creates the
store-oriented packages under `web-ext-artifacts/store-ready/`. The Firefox
package is the `*-firefox.zip` file in that run's `packages/` directory. The
store packaging step removes local development origins. To run the focused
tests and Firefox linter as additional checks:

```sh
npm test
npm run lint:firefox
```

These packages are unsigned submission candidates; they are not store-approved
or published releases. Keep signing credentials out of the repository.

For local Firefox inspection, open `about:debugging` → **This Firefox** → **Load Temporary Add-on…**, then select `dist-firefox/manifest.json`. This is a temporary development install, not the public store installation flow.

## License and attribution

This project declares the ISC license; see [LICENSE](LICENSE). The original project author is credited in Git history. The `mpc_api` dependency is separately licensed by its upstream author; bundled dependencies retain their own licenses and notices.

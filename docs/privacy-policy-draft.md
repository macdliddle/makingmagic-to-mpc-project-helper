# MakingMagic to MPC Project Helper 2.202.0 Privacy Policy — Draft

**Draft only. Do not treat this as the published policy until the MakingMagic
owner reviews and approves it.**

## Information handled by the extension

When you initiate a project from a supported MakingMagic card editor, the
extension receives the card images and project settings you selected and
approved. This can include card artwork, names, quantities, selected product
options, and a random request identifier.

The extension stores the active request and image data in browser-local storage
(IndexedDB) so the MPC project interface can recover after a page refresh. A
normal unfinished setup expires after 20 minutes. If an artwork upload has
started or MPC's result is uncertain, the extension retains that request so it
can avoid accidentally creating a duplicate project. It removes the request
after the result is resolved and cleanup runs. In the current implementation,
an unresolved request has no fixed maximum retention period. You can remove the
extension to clear its extension-owned browser storage, but doing so may remove
recovery information before an ambiguous MPC result is resolved.

## Where information is sent

After you approve the handoff, the extension sends the selected card images and
project settings to MakePlayingCards through your browser, using your existing
MPC session. MakingMagic does not receive those image files through this
extension route. MakePlayingCards handles its own account, project, checkout,
payment, manufacturing, and shipping processes under its terms and privacy
policy. The extension does not place an order or submit payment.

When the helper interface is open on a supported MPC or PrinterStudio page, the
extension may request public banner settings from
`https://api.makingmagic.ca/api/settings`. This request does not include browser
cookies or authentication. It lets the helper display current MakingMagic
notices and links. The site receiving that request may receive standard
connection metadata such as IP address, time, and user-agent under its own
logging and privacy practices.

## Developer collection and diagnostics

The extension handles and transmits user-selected website content (card
artwork) to MakePlayingCards when you request project creation. The Firefox
build declares this `websiteContent` category. The extension does not use a
browser cookies API, export your MPC cookies, or send your password or card
images to a MakingMagic artwork endpoint. It relies on the MPC session already
managed by MPC in your browser. Production store builds do not send analytics or
diagnostic telemetry. Development builds may write fixed lifecycle labels, tab
identifiers, origins, and sanitized error details to the local developer
console; those diagnostics are not sent to a MakingMagic telemetry service.

## Your choices

You decide which cards to include and approve before the extension receives the
images. You may use MPC directly and upload files yourself instead of using the
extension. To avoid losing recovery state, resolve or check any in-progress
MPC project before removing the extension or clearing browser extension data.

## Contact

For questions about this extension or its MakingMagic integration, contact
MakingMagic through [makingmagic.ca/contact](https://makingmagic.ca/contact).
For MPC account, order, or payment issues, contact MakePlayingCards.

## Owner review required

Before publication, the owner must confirm the storage/retention statements,
third-party transfer description, legal contact, and whether unresolved local
requests should receive a fixed expiry. This policy must be published at a
stable, public URL and the same URL entered in the applicable store dashboards.

# MakingMagic to MPC Project Helper 2.204.0 — Store Listing Preparation

**Draft status:** prepared for publisher review; not submitted
**Extension source version:** 2.204.0
**Firefox add-on ID:** `makingmagic-to-mpc-project-helper@makingmagic.ca` (existing AMO listing)
**Prepared:** 2026-12-12

The source archive excludes the generated `src/types/projects/validate.js`; the
build instructions regenerate it from the readable TypeScript schema source.

This file holds draft listing copy, reviewer notes, privacy disclosures, and
the remaining owner-only inputs for Firefox and Chromium-family stores. All
claims must be checked against the exact release package before submission.

## Proposed listing identity

- **Name:** MakingMagic to MPC Project Helper 2.204.0
- **Publisher:** MakingMagic.ca. Use MakingMagic-controlled publisher accounts
  for both Mozilla Add-ons and Google Play/Chrome Web Store; the owner handles
  sign-in, organization verification, and any store enrollment directly.
- **Publisher account email:** `makingmagic.ca@gmail.com` for both Mozilla and
  Google publisher accounts. This is an internal setup note, not public listing
  or support-contact copy.
- **Website:** https://makingmagic.ca/
- **Support:** https://makingmagic.ca/contact
- **Category:** Art & Design (confirm in each store)
- **Initial stores:** Mozilla Add-ons and Chrome Web Store. Edge can use the
  Chrome Web Store package where Edge permits installing extensions from that
  store. A separate Edge Add-ons listing is optional and needs an owner decision.
- **Affiliation:** MakingMagic.ca is independent and is not affiliated with,
  endorsed by, or sponsored by MakePlayingCards or Wizards of the Coast.

## Listing copy draft

### Short summary

Send card artwork selected in a MakingMagic editor to a MakePlayingCards project using your browser and MPC session.

### Full description

MakingMagic to MPC Project Helper 2.204.0 transfers card images selected in a supported
MakingMagic card editor into a MakePlayingCards project through your browser.

You choose the artwork and approve the handoff. The editor renders the selected
images on your device; the helper keeps a temporary local copy while creating
the project, then sends the approved artwork to MakePlayingCards using your
existing MPC browser session. The extension does not route those image files
through MakingMagic's servers.

The helper does not place an order or submit payment. Review and complete any
manufacturing purchase directly with MakePlayingCards. MPC account, product,
file, order, and shipping terms apply.

This extension is an optional integration for MakingMagic card editors. Users
can also visit MPC and upload files themselves. The separate MakingMagic-hosted
printing route, where offered, has a limit of 108 physical cards per eligible
paid membership period; copies count. The extension route does not consume that
MakingMagic-hosted allowance, but it is not an unlimited MPC service.

MakingMagic.ca is independent and is not affiliated with, endorsed by, or
sponsored by MakePlayingCards or Wizards of the Coast.

### Store-specific summaries and limits

- **AMO summary:** the short summary above is under Mozilla's 250-character
  limit. Mozilla's current submission flow also asks for a full description,
  categories, support contacts, license, privacy-policy status, and reviewer
  notes.
- **Chrome Web Store:** use the short summary in the description's opening
  sentence; choose Art & Design; provide store privacy declarations and
  permission justifications.
- **Edge Add-ons:** if separately listed, reuse the approved copy and privacy
  disclosure after confirming Edge's current Partner Center fields.

## Data and permission disclosure draft

This disclosure is a factual starting point for the store forms and a public
privacy policy. It is not a completed legal policy or a substitute for the
publisher's review.

- The extension receives only card image assets and project settings that the
  user selects and approves in a supported MakingMagic editor.
- It stores an active request and image bytes in browser-local IndexedDB so the
  project UI can survive an MPC page refresh. Normal unfinished setup expires
  after 20 minutes. When an upload has started or its result is uncertain, the
  helper retains the local request rather than risking a duplicate MPC project;
  the request is removed after the result is resolved and cleanup runs. The
  current unresolved retention has no fixed maximum duration and must be
  prominently disclosed or bounded before broad release.
- After approval, the extension transfers the selected images and project
  configuration to MakePlayingCards through the user's browser and existing MPC
  session. MakingMagic does not receive those image bytes on the extension
  route. The extension does not submit checkout or payment.
- On supported MPC/PrinterStudio pages, it may request public banner settings
  from `https://api.makingmagic.ca/api/settings`. That request omits cookies and
  authentication. It is used to render current MakingMagic notices and links.
- The extension does not use a cookies API or send browser session cookies,
  passwords, or card images to a MakingMagic endpoint. It relies on the session
  already managed by MPC in the browser.
- Production store builds disable the temporary diagnostic console logging.
  Development builds can log fixed event names and sanitized tab/origin/error
  details locally; these logs are not sent as telemetry.
- **Likely user-data disclosure:** user-selected card artwork / website content
  is processed locally and transmitted to MakePlayingCards to perform the
  requested project creation. Confirm the exact data categories and checkboxes
  in each store dashboard against its current definitions before submission.
- The Firefox package declares `websiteContent` in
  `browser_specific_settings.gecko.data_collection_permissions.required`, in
  line with Mozilla's manifest definition for data transmitted outside the
  extension. Confirm the wording shown to users after AMO validation.
- **No privacy-policy URL is confirmed yet.** A policy draft is at
  [`privacy-policy-draft.md`](privacy-policy-draft.md). The store submission is
  blocked until the owner approves it and chooses an existing public URL or
  approves publishing this policy from the public source repository.

### Permission justifications

Use these as draft explanations and reconcile them with the generated store
manifest before submission:

| Permission / host access | User-facing purpose |
| --- | --- |
| MPC and PrinterStudio site access | Add the user-approved artwork to a project in the MPC site using the user's existing browser session. |
| Optional `makingmagic.ca` and `www.makingmagic.ca` access | Receive a project handoff only after the user initiates it from a supported editor; the browser can ask before granting access. |
| `api.makingmagic.ca` | Fetch public banner settings used in the helper UI; request omits cookies and credentials. |
| `scripting` / `activeTab` in Firefox | Inject the bridge only after a toolbar action on an allowlisted editor address. |
| `declarativeContent` in Chromium | Show/enable the extension action on supported MPC pages. |
| Firefox optional loopback access | Click the toolbar button on the Local Card Editor and approve access to the displayed loopback hostname. Firefox remembers that grant. The background checks for the saved grant and exact HTTP port 4174 origin before automatic injection. The bridge verifies the editor origin again. |

## Reviewer notes draft

> This helper has one purpose: transfer artwork the user selected in a
> MakingMagic card editor into an MPC project. To exercise the full flow, open a
> supported MakingMagic editor, choose artwork, approve the handoff, and use the
> helper's MPC project dialog. Sign-in is handled by the user's MPC browser
> session. The helper does not submit an order or payment. Do not use real
> customer artwork or purchase data during review. A reviewer may need an MPC
> account to verify project creation; no account credentials are included in
> this package. If the review requires a controlled account, ask the publisher
> through the store's secure reviewer mechanism rather than sending credentials
> in this repository or chat.

## Package and evidence status

- Chromium and Firefox store-oriented packages are created by
  `npm run package:store` under `web-ext-artifacts/store-ready/`.
- Firefox retains optional loopback host permissions in the submission package
  for permission-checked injection. Chromium store packaging strips loopback
  permissions and content script entries.
  The command also produces the readable source archive.
- The current source includes minified/transpiled extension bundles; Firefox's
  submission flow may require the source archive and build instructions.
- Existing extension icons are available at 16, 48, and 128 px. Store screenshots
  have not been captured from an approved, working production workflow.
- Firefox has passed a local `web-ext lint` run with zero errors and two
  `innerHTML` warnings in bundled content code. The helper's own loading overlay
  no longer uses `innerHTML`; review the remaining bundled-code warnings during
  release security review.
- Firefox/Chrome store-installed runtime validation has not been performed.
- The upstream `mpc_api` dependency has a separate license; confirm its terms
  before commercial distribution.

## Owner inputs required before submission

1. Create or access the Mozilla and Google publisher accounts under
   MakingMagic's ownership using `makingmagic.ca@gmail.com`, and complete any
   organization verification in the store dashboards. Keep passwords and
   recovery codes private.
2. Confirm whether to publish a separate Edge Add-ons listing or rely on the
   Chrome Web Store package for Edge users.
3. Confirm the public privacy-policy URL and approve its language. A privacy
   policy draft is at [`privacy-policy-draft.md`](privacy-policy-draft.md), but
   no published URL is confirmed.
4. Confirm the support contact shown in the listing (`https://makingmagic.ca/contact`)
   and the category.
5. Review the data categories and permission explanations against each store's
   dashboard after upload; these forms are owner certifications.
6. Provide or approve product screenshots captured from the real release
   workflow. Do not use mock UI as a store screenshot.
7. Resolve the unbounded duration for an unresolved local MPC upload: approve
   the disclosure as drafted or have us implement and validate a bounded local
   recovery policy before submission.
8. Complete the required real-browser acceptance in Firefox and Chromium using
   store-signed packages before making the listings public.

## Official submission guidance

- [Mozilla: Submitting an add-on](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/)
- [Mozilla: Add-on policies](https://extensionworkshop.com/documentation/publish/add-on-policies/)
- [Chrome: Store listing information](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)
- [Chrome: Privacy practices](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
- [Chrome: Supplying store images](https://developer.chrome.com/docs/webstore/images)
- [Microsoft: Publish an Edge extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)

Mozilla currently asks for a short summary (250 characters max), description,
categories, support contact, license, privacy-policy status, and reviewer notes.
Chrome currently requires an accurate description, icon, screenshots, and
privacy declarations; its image guidance specifies screenshots at 1280×800 or
640×400. Store requirements can change, so verify dashboard prompts at upload.

## Stop line

The owner can submit version 2.204.0 from the existing Firefox add-on's
developer dashboard. Choose **Upload New Version**, upload the Firefox ZIP,
and attach the source ZIP when prompted. Explain the optional loopback grant
using the permission justification above. Review the existing listing's
privacy answers and wait for Mozilla's signing and approval.

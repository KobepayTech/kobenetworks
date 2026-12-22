# KobeWiFi Cinema
This optional service runs on the PC connected by Ethernet to the guest router. The dark, mobile-friendly catalogue, local artwork, playback, seeking and downloads are all served from the attached drive and the local server. Use MP4 with H.264/AAC and fast-start metadata for the pilot. There is no on-demand transcoding. No payment is requested and no files are uploaded. It is not part of the public payment Worker.
 
## Pilot
1. Mount a read-only media folder. Explicitly list only MP4s approved for guest download. Store the private JSON configuration elsewhere.
2. Sample configuration keys: `media: [{ "id": "sample", "title": "Sample clip", "file": "sample.mp4", "genre": "Short films", "description": "A sample clip", "poster": "sample.webp" }]` and `passes: [{ "accountId": "<stable internal WiFi account ID>", "hash": "<sha256 of library code>", "expiresAt": 1797775200000 }]`. Replace the sample date with the verified pass expiry (UTC epoch milliseconds).
3. For the pilot an operator issues a separate random library code only after verifying an existing paid WiFi pass. Generate it on the local server with `node -e "const c=require('node:crypto'), v=c.randomBytes(24).toString('hex'); console.log(v, c.createHash('sha256').update(v).digest('hex'))"`. Hand the code privately to that customer and store only its hash in the configuration. Codes are bearer credentials. Do not post them publicly. Use the same opaque accountId for every active pass belonging to one WiFi account. A second browser is rejected unless the customer explicitly chooses Switch to this device. This immediately invalidates the previous session on the server, and its player clears on the next status check. Downloads already saved cannot be revoked. This is one browser session per account on one local server, not a physical hardware fingerprint or a multi-site global lock; restart clears device sessions. Do not run multiple instances for the same site without shared session storage.
4. Run `node local-library/server.mjs` with `KOBE_MEDIA_ROOT` and `KOBE_LIBRARY_CONFIG` set to absolute paths. The default bind is loopback port 8789; set `KOBE_LIBRARY_TEST_HTTP=1` only for a local browser test. For guest use, leave test mode off and put a trusted HTTPS reverse proxy in front of loopback, with firewall rules restricting it to the guest network. Do not port-forward or publicly proxy this service.
5. Point the MikroTik post-login page at that private HTTPS address and limit local video throughput so internet browsing stays responsive. Check WAN usage at the router separately from local traffic. Disconnect WAN for the final physical acceptance test.
 
Valid passes can download and resume via HTTP ranges until expiry. An expired code cannot start another download. The manual pilot uses explicitly listed files; automatic folder indexing is described below. No PalmPesa, live pricing, or guest firewall settings are changed by this service. Automatic activation and one-device enforcement for internet access at MikroTik are not connected. Validate with two physical devices, mobile data off, WAN unplugged, and capacity measured before offering this to paying customers.


## Automatically read your drives: Movies, Series and KobeMusic

On the server, assign dedicated, read-only folders containing **only** content
approved for your guest library. Don't select the whole drive or a personal
folder. Store the private configuration on the server outside the media folders.
For example, add the following property to the existing pass configuration:

```json
{
  "mediaFolders": [
    { "kind": "movies", "path": "E:/KobeMedia/Movies" },
    { "kind": "series", "path": "E:/KobeMedia/Series" },
    { "kind": "music", "path": "F:/KobeMedia/Music" }
  ],
  "passes": []
}
```

Preserve your existing authorized `passes`; an empty list grants no access.
Use a stable drive letter on Windows or a stable mount point on Linux.
You can omit `KOBE_MEDIA_ROOT` if you only use these folders. Restart after
changing folder locations; adding or removing files is picked up on the next
catalogue refresh after a short cache (about 20 seconds). There is no upload,
copy, reformat, or internet lookup. Missing drives don't stop other sections.

- **Movies**: MP4, e.g. `Movies/Documentary/Sea Story.mp4`. The first folder
  becomes the category.
- **Series**: MP4, e.g. `Series/Show Name/Season 1/S01E01.mp4`.
- **Music**: MP3 or M4A, e.g. `Music/Artist/Album/01 Track.mp3`.
- Titles use filenames. Optional same-name JPG, PNG or WebP works for a title;
  use `poster.jpg` in a film/series folder or `cover.jpg` in an album folder
  for shared art. Keep each picture under 5 MB. Only non-hidden media inside
  approved folders is indexed; symlinks/junctions are not followed.
- The local page has one sign-in with Movies, Series and KobeMusic sections.
  Scanned files are streaming-only in the interface; legacy manually listed
  downloadable files retain their settings. No DRM is added. This pilot limits
  scans to 5,000 titles and 40,000 visited directory entries, with 48 titles
  per page. No pass or media bytes are sent to the hosted previews.

For LAN testing follow the HTTPS instructions above. On a phone, turn off
mobile data, open the hotspot's private media address, then disconnect WAN
while the router and server stay on. Play one movie and one song, seek, and
verify a second device cannot play without transferring the pass.

## Browse before playing (pilot, off by default)

On the private hotspot-facing HTTPS library, the operator can enable
`"browseBeforePass": true` for approved, rights-cleared catalogue folders.
Guests can browse, search, and see titles and categories without logging in.
Opt into guest-readable cover art separately with `"browseArtwork": true`;
this does not grant access to streaming or download URLs. Keep unpublished
media out of the configured roots and do not expose the server publicly.

When a guest taps a title, it opens a short pass dialog. Set
`"checkoutUrl"` only to the operator's real, trusted HTTPS checkout endpoint;
otherwise the dialog states that online checkout is unavailable. The only
intent sent there is the opaque `resume_title` ID. Checkout must retain this
intent on its own order, independently verify paid status and entitlement,
and form the return destination using the known local library origin and a
validated title ID. Treat the intent as neither an entitlement nor a
redirect URL. The existing manual code claim resumes the selected title
with no extra browsing and does not accept a client-supplied paid flag.
With checkoutUrl alone, automatic delivery from the payment portal to
the local library is not part of this pilot. On the same browser tab, the
player restores the previous position for that title when media metadata is
available; cross-device position sync isn't implemented.

For the authenticated library view, only verified, active, unexpired passes
priced strictly above TSh 5,000 may display remaining data; other passes do
not display data balances. `Roaming (internet)` and `Streaming (local)`
are distinct values, shown only when both counters come from trusted,
customer-scoped accounting. The isolated tests use example counters of
3 GB and 100 GB; these are not bundle sizes or production usage. The
RouterOS and media metering ledgers are not connected by this change.


## Short previews and verified mobile checkout

Use Node 24 and install FFmpeg and FFprobe on the media host. In the
existing private config enable browseBeforePass and browseArtwork and add
an absolute previewFolder outside all scanned media folders. Only include
media approved for public previews. Run the following with the same
KOBE_LIBRARY_CONFIG, KOBE_APPROVED_DRIVES and KOBE_MEDIA_ROOT settings as
the server, from local-library.

    node server.mjs --prepare-previews
    node --test *.test.mjs
    node server.mjs

Rerun preparation after changes. It skips files shorter than ten seconds
and makes separate samples of at most 20 percent or 15 seconds, whichever
is shorter. Missing samples leave the title playable with a pass. Keep
the preview folder private and writable only by the service. Remove
obsolete cached files offline. The library root searches all sections.
Use /?view=movies or /?view=music for direct links. Permit the HTTPS
library origin in the hotspot before login. Keep the operator console
private. Preserve the public Host header at the reverse proxy.

Direct mobile checkout is optional. It requires the six-plan PalmPesa
operator worker from codex/palmpesa-single-submit (5f07de6), its D1
ledger and merchant configuration behind Cloudflare Access. Configure
a dedicated service token limited to the three /api/palm paths in Access.
Set KOBE_CHECKOUT_ORIGIN to the HTTPS operator origin, KOBE_ACCESS_ID and
KOBE_ACCESS_SECRET to its service credentials, and KOBE_SITE to 0, 1 or 2.
Never put these in a portal or public folder. Keep the price menu and
plan order identical to planList. Legacy four-plan checkout is rejected.
Without this service, the separate checkoutUrl and code flow remains.
Enable direct requests only after arranging internet provisioning for
paid customers. This server grants media access only. It does not issue
RouterOS sessions. The operator must reconcile uncertain orders before
a retry. Use a single process and protect the SQLite receipt file beside
the private config. Pending orders last up to 24 hours in the same browser.
Clearing cookies loses access. Verified media passes last for the purchased
duration from confirmation. A browser may require a final tap to play.

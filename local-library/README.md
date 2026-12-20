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

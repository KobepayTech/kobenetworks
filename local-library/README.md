# KobeWiFi Local Library
This optional service runs on the PC connected by Ethernet to the guest router. Files are read directly from an attached drive. No payment is requested and no files are uploaded. It is not part of the public payment Worker.
 
## Pilot
1. Mount a read-only media folder. Explicitly list only MP4s approved for guest download. Store the private JSON configuration elsewhere.
2. Sample configuration keys: `media: [{ "id": "sample", "title": "Sample clip", "file": "sample.mp4" }]` and `passes: [{ "hash": "<sha256 of library code>", "expiresAt": 1797775200000 }]`. Replace the sample date with the verified pass expiry (UTC epoch milliseconds).
3. For the pilot an operator issues a separate random library code only after verifying an existing paid WiFi pass. Generate it on the local server with `node -e "const c=require('node:crypto'), v=c.randomBytes(24).toString('hex'); console.log(v, c.createHash('sha256').update(v).digest('hex'))"`. Hand the code privately to that customer and store only its hash in the configuration. Codes are bearer credentials. Do not post them publicly. Multiple devices can reuse a code if it is shared; automatic device binding is not yet implemented.
4. Run `node local-library/server.mjs` with `KOBE_MEDIA_ROOT` and `KOBE_LIBRARY_CONFIG` set to absolute paths. The default bind is loopback port 8789; set `KOBE_LIBRARY_TEST_HTTP=1` only for a local browser test. For guest use, leave test mode off and put a trusted HTTPS reverse proxy in front of loopback, with firewall rules restricting it to the guest network. Do not port-forward or publicly proxy this service.
5. Point the MikroTik post-login page at that private HTTPS address and limit local video throughput so internet browsing stays responsive. Check WAN usage at the router separately from local traffic. Disconnect WAN for the final physical acceptance test.
 
Valid passes can download and resume via HTTP ranges until expiry. An expired code cannot start another download. Actual files are explicitly listed, not discovered or automatically published. No PalmPesa, live pricing, or guest firewall settings are changed by this service.

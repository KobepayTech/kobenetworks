# KobeWiFi MikroTik preflight

This is the non-changing first stage of the installer, not a captive portal, site registration, or payment integration. It checks RouterOS major version, selected physical Ethernet interfaces, role collisions, and reports an existing guest bridge membership or HotSpot. The sample uses ether1 WAN, ether2 guest uplink, ether5 admin and ether3 optional media. Set `mediaPort` to an empty string for a site without a media server. Set each value to the actual interface name shown in WinBox. Do not paste a full router export, credentials, or merchant secrets into a ticket.

1. On a spare or bench router, open WinBox over the wired management connection.
2. Upload `kobewifi-preflight.rsc` (never use the `.auto.rsc` suffix).
3. On RouterOS 7.16 or newer, check syntax with `/import file-name=kobewifi-preflight.rsc verbose=yes dry-run`. Execute the read-only checks with `/import file-name=kobewifi-preflight.rsc`; dry-run alone is not proof that the configuration is suitable.
4. Review the results locally. An existing bridge may join multiple ports; selecting different ports does not itself isolate customers.

## Physical acceptance before enabling customer checkout

- Verify the exact router and PoE switch/AP power specifications, preserve the management path, and back up the router before any changes.
- Verify guest isolation from admin and between customer devices across different APs. Confirm only the required portals are reachable before authentication.
- Activate a single pass after verified PalmPesa payment; retrying the payment notification must never issue a second pass. Confirm access and expiration on a physical phone.
- Verify site health and failure behavior before adding another location. If enabled, test local media with mobile data and WAN off from a device with a valid paid pass.

[MikroTik configuration import reference](https://help.mikrotik.com/docs/spaces/ROS/pages/328155/Configuration%20Management)

## Stage one pilot location

This version covers a single site with a directly routed Ethernet WAN and a spare dedicated guest Ethernet port. It is not a zero-touch installer, an existing-HotSpot migration, or a public customer checkout. Run the preflight first. For the candidate configuration, copy `site.example.json`, set the site values, then run:

    node mikrotik/render-install.mjs site.json > install-site.rsc

Physically disconnect the guest AP while staging. Keep a wired admin session, a protected backup, and a rollback plan. Verify routes, VRFs, DHCP relays, bridges/bonds, interface lists, existing firewall rules, FastTrack exclusions, and the unused guest subnet before reviewing the interlock. Restrict MAC WinBox, MAC Telnet and discovery to management interfaces. The guest port is separate from management; switch/AP client isolation is still needed across the same layer-2 segment. Provide synchronized NTP and a trusted certificate matching the site login DNS name. The generator does not generate or upload credentials or silently remove existing settings. After review set the bench interlock explicitly, use the RouterOS verbose dry-run, then stage over the wired admin connection. The HotSpot and DHCP server are still disabled after staging; enable only those two named Kobe services after validating the bench isolation and rollback plan. If anything interrupts admin access, unplug the guest AP and restore the protected backup from wired management.

The template blocks nonpublic forwarded guest traffic and pre-auth access by default. Approve and configure exact pre-login checkout reachability before opening guest service; do not expose RouterOS REST, broad shared cloud address ranges, or the media server. A private media path, payment callback ingress and hosted customer checkout require separate setup.

## Scheduled verification and activation

1. Deploy the Worker behind owner-only access. Apply both D1 migrations to the isolated pilot database before enabling a cron trigger. Configure a one-minute Cloudflare Cron Trigger for the exported `scheduled` handler. Do not attach it to the demo checkout.
2. Configure live PalmPesa keys and the HTTPS callback destination independently. Provision a secure private network path from the Worker to the router, valid TLS with trusted certificate verification, and appropriately scoped service access. RouterOS REST must not be open to the WAN. Set `MIKROTIK_SITE` to the pilot location index and configure `MIKROTIK_REST_ORIGIN`, `MIKROTIK_REST_USER`, `MIKROTIK_REST_PASSWORD`, and a generated 32-byte `MIKROTIK_PASS_KEY` encoded as 64 hex characters as protected configuration. Coordinate key rotation with active passes: old-key credentials are blocked, not silently regenerated.
3. Cron polls PalmPesa's authenticated order status; browser responses and callbacks cannot grant access. Only a matching verified payment can provision the configured site. Repeat or interrupted activation reconciles the same RouterOS user. Use **View pass** in the private console after successful provisioning. Keep the pass code out of logs, URLs and other customers' view. Do not treat a receipt from the private operator panel as public self-serve checkout. Payment approval capability, customer ownership and direct device handoff are not implemented by this private pilot.
4. Verify on a physical phone: pre-payment blocks internet, one live consented test payment gives one pass, a second device cannot have a simultaneous session, a short bench expiry disconnects after leaving/rejoining and after restart, and loss of clock synchronization fails closed. Then verify clock accuracy and the actual 12-hour offer. The scheduler is intended to enforce wall time separately from the secondary connected-time cap; test its syntax and timing on the actual RouterOS build before customer launch.

Run `node test.mjs` and `node --test mikrotik/*.test.mjs`. These cover provider, D1 and RouterOS REST contract mocks and rendered configuration; none execute RouterOS itself.

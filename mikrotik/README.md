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

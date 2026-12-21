# KobeWiFi first-site preflight. No router configuration writes.
# Edit these interface names to match the labels shown in WinBox.
{
    :local wanPort "ether1";
    :local guestPort "ether2";
    :local adminPort "ether5";
    :local mediaPort "ether3";
    :local ver [/system resource get version];
    :put ("RouterOS version: " . $ver);
    :if ([:pick $ver 0 2] != "7.") do={ :error "KobeWiFi requires RouterOS 7."; }
    :local requireEthernet do={
        :if ([:len [/interface ethernet find where name=$portName]] != 1) do={
            :error ("Missing Ethernet interface: " . $portName);
        }
    }
    $requireEthernet portName=$wanPort;
    $requireEthernet portName=$guestPort;
    $requireEthernet portName=$adminPort;
    :if ([:len $mediaPort] > 0) do={ $requireEthernet portName=$mediaPort; }
    :if (($wanPort = $guestPort) || ($wanPort = $adminPort) || ($guestPort = $adminPort) || ($mediaPort = $wanPort) || ($mediaPort = $guestPort) || ($mediaPort = $adminPort)) do={
        :error "WAN, guest, admin and optional media need distinct interfaces.";
    }
    :put ("WAN: " . $wanPort . "  Guest AP uplink: " . $guestPort . "  Admin: " . $adminPort . "  Optional media: " . $mediaPort);
    :if ([:len [/interface bridge port find where interface=$guestPort]] > 0) do={
        :put "REVIEW: guest port is already a bridge member. Do not move ports until management access and isolation have been verified.";
    }
    :if ([:len [/ip hotspot find]] > 0) do={
        :put "REVIEW: an existing HotSpot was found. Do not install a second one without checking its configuration.";
    }
    :put "Preflight finished. Nothing was changed. A successful check does not prove guest isolation, internet access, or payment activation.";
}

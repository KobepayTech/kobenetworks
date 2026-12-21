# Review RouterOS 7.16+ bench candidate. Does not open guest access.
{
    :local approve "REVIEW_REQUIRED";
    :local wanPort "ether1";
    :local guestPort "ether2";
    :local adminPort "ether5";
    :local webCert "REPLACE_ME";
    :local loginHost "REPLACE_ME";
    :local guestRange 10.73.0.0/24;
    :local gatewayIP 10.73.0.1;
    :local gatewayCIDR 10.73.0.1/24;
    :local dhcpRange "10.73.0.20-10.73.0.250";
    :local managed "KOBEWIFI-FIRST-SITE";
    :if ($approve != "BENCH_BACKUP_AND_WIRED_ADMIN_VERIFIED") do={ :error "Review config and backup before bench install"; }
    :if ([:pick [/system resource get version] 0 2] != "7.") do={ :error "Requires RouterOS 7"; }
    :if (($wanPort=$guestPort) || ($wanPort=$adminPort) || ($guestPort=$adminPort)) do={ :error "Port roles must be distinct"; }
    :if (([:len [/interface ethernet find where name=$wanPort and disabled=no]] != 1) || ([:len [/interface ethernet find where name=$guestPort and disabled=no]] != 1) || ([:len [/interface ethernet find where name=$adminPort and disabled=no]] != 1)) do={ :error "Verify WAN, guest and admin physical port names"; }
    :if (([:len [/interface bridge port find where interface=$guestPort]] > 0) || ([:len [/interface vlan find where interface=$guestPort]] > 0) || ([:len [/interface list member find where interface=$guestPort]] > 0) || ([:len [/ip address find where interface=$guestPort]] > 0) || ([:len [/ipv6 address find where interface=$guestPort and dynamic=no]] > 0) || ([:len [/ip dhcp-client find where interface=$guestPort]] > 0) || ([:len [/ip dhcp-server find where interface=$guestPort]] > 0)) do={ :error "Guest port already configured; use a spare clean dedicated port"; }
    :if (([:len [/ip hotspot find]] > 0) || ([:len [/ip hotspot user find]] > 0) || ([:len [/ip hotspot profile find where name="kobe-tls"]] > 0) || ([:len [/ip hotspot user profile find where name="kobe-paid"]] > 0) || ([:len [/ip pool find where name="kobe-guest"]] > 0) || ([:len [/ip dhcp-server find where name="kobe-guest"]] > 0) || ([:len [/ip dhcp-server network find where address=$guestRange]] > 0) || ([:len [/ip firewall filter find where comment=$managed]] > 0) || ([:len [/ipv6 firewall filter find where comment=$managed]] > 0) || ([:len [/ip firewall nat find where comment=$managed]] > 0) || ([:len [/system script find where name="kobe-pass-expiry"]] > 0) || ([:len [/system scheduler find where name="kobe-pass-expiry"]] > 0)) do={ :error "An existing HotSpot or a prior Kobe install exists; do not overlay it"; }
    :if (([:len [/ip firewall filter find where chain~"^kobe-"]] > 0) || ([:len [/ipv6 firewall filter find where chain~"^kobe-"]] > 0) || ([:len [/ip firewall address-list find where list="kobe-nonpublic"]] > 0)) do={ :error "A planned firewall chain or address list is already in use"; }
    :if ([:len [/ip firewall filter find where action=fasttrack-connection and disabled=no]] > 0) do={ :error "Review FastTrack manually; accounted guest traffic must not use it"; }
    :if (($webCert="REPLACE_ME") || ([:len [/certificate find where name=$webCert and private-key=yes]] != 1) || ($loginHost !~ "^[a-zA-Z0-9.-]+[.][a-zA-Z0-9]+$")) do={ :error "Provision trusted TLS certificate and verified DNS host"; }
    :if ([/system ntp client get status] != "synchronized") do={ :error "Synchronize clock before installing"; }
    :local ipAnchor [:pick [/ip firewall filter find where dynamic=no] 0];
    :local v6Anchor [:pick [/ipv6 firewall filter find where dynamic=no] 0];
    :if (([:len [/ip firewall filter find where dynamic=no]] = 0) || ([:len [/ipv6 firewall filter find where dynamic=no]] = 0)) do={ :error "Review IPv4 and IPv6 firewall baseline before staging"; }
    :foreach addressID in=[/ip address find where disabled=no] do={
        :local currentCIDR [/ip address get $addressID address];
        :local currentText [:tostr $currentCIDR];
        :local oldIP [:toip [:pick $currentText 0 [:find $currentText "/"]]];
        :if (($oldIP in $guestRange) || ($gatewayIP in $currentCIDR)) do={ :error "Guest subnet overlaps a configured IPv4 subnet"; }
    }
    /ip address add interface=$guestPort address=$gatewayCIDR comment=$managed;
    /ip pool add name="kobe-guest" ranges=$dhcpRange comment=$managed;
    /ip dhcp-server network add address=$guestRange gateway=$gatewayIP dns-server=$gatewayIP comment=$managed;
    /ip dhcp-server add name="kobe-guest" interface=$guestPort address-pool="kobe-guest" lease-time=1h disabled=yes comment=$managed;
    /ip hotspot profile add name="kobe-tls" dns-name=$loginHost hotspot-address=$gatewayIP ssl-certificate=$webCert login-by=https https-redirect=no use-radius=no;
    /ip hotspot add name="kobe-hotspot" interface=$guestPort address-pool=none profile="kobe-tls" disabled=yes;
    /ip firewall address-list add list="kobe-nonpublic" address=10.0.0.0/8 comment=$managed;
    /ip firewall address-list add list="kobe-nonpublic" address=172.16.0.0/12 comment=$managed;
    /ip firewall address-list add list="kobe-nonpublic" address=192.168.0.0/16 comment=$managed;
    /ip firewall address-list add list="kobe-nonpublic" address=100.64.0.0/10 comment=$managed;
    /ip firewall address-list add list="kobe-nonpublic" address=169.254.0.0/16 comment=$managed;
    /ip firewall address-list add list="kobe-nonpublic" address=127.0.0.0/8 comment=$managed;
    /ip firewall filter add chain=kobe-input protocol=udp dst-port=67 action=accept comment=$managed;
    /ip firewall filter add chain=kobe-input protocol=udp dst-port=64872 hotspot=from-client action=accept comment=$managed;
    /ip firewall filter add chain=kobe-input protocol=tcp dst-port=64872-64875 hotspot=from-client action=accept comment=$managed;
    /ip firewall filter add chain=kobe-input action=drop comment=$managed;
    /ip firewall filter add chain=kobe-egress dst-address-list="kobe-nonpublic" action=drop comment=$managed;
    /ip firewall filter add chain=kobe-egress out-interface=$wanPort src-address=$guestRange hotspot=from-client,auth connection-state=new,established,related action=accept comment=$managed;
    /ip firewall filter add chain=kobe-egress action=drop comment=$managed;
    /ip firewall filter add chain=kobe-ingress in-interface=$wanPort dst-address=$guestRange hotspot=to-client,auth connection-state=established,related action=accept comment=$managed;
    /ip firewall filter add chain=kobe-ingress action=drop comment=$managed;
    /ip firewall filter add chain=input in-interface=$guestPort action=jump jump-target=kobe-input place-before=$ipAnchor comment=$managed;
    /ip firewall filter add chain=forward in-interface=$guestPort action=jump jump-target=kobe-egress place-before=$ipAnchor comment=$managed;
    /ip firewall filter add chain=forward out-interface=$guestPort action=jump jump-target=kobe-ingress place-before=$ipAnchor comment=$managed;
    /ip firewall nat add chain=srcnat src-address=$guestRange out-interface=$wanPort hotspot=from-client,auth action=masquerade comment=$managed;
    /ipv6 firewall filter add chain=kobe-ipv6-deny action=drop comment=$managed;
    /ipv6 firewall filter add chain=input in-interface=$guestPort action=jump jump-target=kobe-ipv6-deny place-before=$v6Anchor comment=$managed;
    /ipv6 firewall filter add chain=output out-interface=$guestPort action=jump jump-target=kobe-ipv6-deny place-before=$v6Anchor comment=$managed;
    /ipv6 firewall filter add chain=forward in-interface=$guestPort action=jump jump-target=kobe-ipv6-deny place-before=$v6Anchor comment=$managed;
    /ipv6 firewall filter add chain=forward out-interface=$guestPort action=jump jump-target=kobe-ipv6-deny place-before=$v6Anchor comment=$managed;
    /ip hotspot user profile add name="kobe-paid" shared-users=1 add-mac-cookie=no idle-timeout=5m on-login={
        :local sessionUser $user;
        :local row [/ip hotspot user find where server="kobe-hotspot" and profile="kobe-paid" and name=$sessionUser];
        :local allowed false;
        :if (([:len $row] = 1) && ([:len $sessionUser] = 35) && ($sessionUser ~ "^kw-[0-9a-f]+$") && ([/system ntp client get status] = "synchronized")) do={
            :local meta [/ip hotspot user get [:pick $row 0] comment];
            :if (([:len $meta] = 20) && ($meta ~ "^kobe-paid:[0-9]+$")) do={
                :local deadline [:tonum [:pick $meta 10 20]];
                :local nowSec ([:tonsec [:timestamp]] / 1000000000);
                :if (($nowSec >= 1700000000) && ($deadline > $nowSec)) do={ :set allowed true; }
            }
        }
        :if (!$allowed) do={
            :foreach sessionId in=[/ip hotspot active find where server="kobe-hotspot" and user=$sessionUser] do={ /ip hotspot active remove $sessionId; }
        }
    };
    /system script add name="kobe-pass-expiry" policy=read,write,test comment=$managed source={
        :local nowSec ([:tonsec [:timestamp]] / 1000000000);
        :local clockOK (([/system ntp client get status] = "synchronized") && ($nowSec >= 1700000000));
        :foreach passId in=[/ip hotspot user find where server="kobe-hotspot" and profile="kobe-paid"] do={
            :do {
                :local passName [/ip hotspot user get $passId name];
                :local meta [/ip hotspot user get $passId comment];
                :if (([:len $passName] = 35) && ($passName ~ "^kw-[0-9a-f]+$")) do={
                    :local managedExpiry (([:len $meta] = 20) && ($meta ~ "^kobe-paid:[0-9]+$"));
                    :local expired false;
                    :if ($clockOK && $managedExpiry) do={
                        :local deadline [:tonum [:pick $meta 10 20]];
                        :set expired ($deadline <= $nowSec);
                    }
                    :if ($expired) do={ /ip hotspot user set $passId disabled=yes; }
                    :if ((!$clockOK) || (!$managedExpiry) || $expired) do={
                        :foreach sessionId in=[/ip hotspot active find where server="kobe-hotspot" and user=$passName] do={
                            :do { /ip hotspot active remove $sessionId; } on-error={ :log warning "KobeWiFi session removal will retry"; }
                        }
                    }
                    :if ($expired && ([:len [/ip hotspot active find where server="kobe-hotspot" and user=$passName]] = 0)) do={ /ip hotspot user remove $passId; }
                }
            } on-error={ :log warning "KobeWiFi expiry record changed or could not be read"; }
        }
    };
    /system scheduler add name="kobe-pass-expiry" interval=15s on-event="kobe-pass-expiry" policy=read,write,test comment=$managed;
    :put "KobeWiFi staged. Guest DHCP and HotSpot are disabled. Complete the bench checklist before enabling.";
}

#!/bin/bash
# Gives an Ubuntu machine simulated Wi-Fi: one adapter managed by
# NetworkManager and five access points it can join. For CI and throwaway
# virtual machines only, as it installs packages and changes the network setup.
#
# Usage: sudo scripts/simulated-wifi/setup.sh

set -euo pipefail

ACCESS_POINTS=5
DIR=/run/simulated-wifi

export DEBIAN_FRONTEND=noninteractive
apt-get update -q > /dev/null
# German, because the test runs as on a German desktop.
apt-get install -qy network-manager hostapd dnsmasq-base iw wireless-regdb \
  language-pack-de > /dev/null

# Some kernels include the simulator, others have it in a package of its own.
if ! modinfo mac80211_hwsim > /dev/null 2>&1; then
  apt-get install -qy "linux-modules-extra-$(uname -r)" || {
    echo "No mac80211_hwsim for kernel $(uname -r). Available:"
    find "/lib/modules/$(uname -r)" -name '*80211*'
    apt-cache search --names-only "linux-modules.*$(uname -r)"
    exit 1
  }
fi

mkdir -p "$DIR"
# The services that come with the packages must not touch the simulation.
systemctl disable --now hostapd 2>/dev/null || true

modprobe mac80211_hwsim radios=$((ACCESS_POINTS + 1))

# 5 GHz access points are only allowed once the rules of a country apply. The
# kernel can have looked for the rules before the package above brought them.
iw reg reload || true
for _ in $(seq 1 10); do
  iw reg set US
  sleep 1
  iw reg get | grep -q 'country US' && break
done
if ! iw reg get | grep -q 'country US'; then
  echo 'The radio rules for the US could not be applied:'
  iw reg get
  ls -l /lib/firmware/regulatory.db*
  dmesg | grep -i -E 'cfg80211|regulatory' | tail
  exit 1
fi

# The first radio stays here, as the computer's own adapter. The others move to
# a separate network namespace, so traffic really crosses the simulated air.
mapfile -t phys < <(
  for phy in /sys/class/ieee80211/*; do
    if [ -e "$phy/device/driver" ] &&
      [ "$(basename "$(readlink -f "$phy/device/driver")")" = mac80211_hwsim ]; then
      basename "$phy"
    fi
  done | sort -V
)
echo "Simulated radios: ${phys[*]}"
[ "${#phys[@]}" -eq $((ACCESS_POINTS + 1)) ]

ip netns add access-points
ip -n access-points link set lo up

# number, hostapd settings
start_access_point() {
  local number=$1 settings=$2
  local phy=${phys[$number]} iface
  iface=$(ls "/sys/class/ieee80211/$phy/device/net")
  iw phy "$phy" set netns name access-points
  ip -n access-points address add "10.99.$number.1/24" dev "$iface"

  printf 'interface=%s\ndriver=nl80211\nctrl_interface=%s/hostapd\n%s\n' \
    "$iface" "$DIR" "$settings" > "$DIR/$number.conf"
  ip netns exec access-points hostapd -B -f "$DIR/$number.log" "$DIR/$number.conf" ||
    { cat "$DIR/$number.log"; return 1; }
  for _ in $(seq 1 10); do
    grep -q AP-ENABLED "$DIR/$number.log" && break
    sleep 1
  done
  grep -q AP-ENABLED "$DIR/$number.log" ||
    { echo "Access point $number did not start"; iw reg get; cat "$DIR/$number.log"; return 1; }
  ip netns exec access-points dnsmasq --conf-file=/dev/null --port=0 \
    --interface="$iface" --bind-interfaces --except-interface=lo \
    --dhcp-range="10.99.$number.10,10.99.$number.50,5m" \
    --dhcp-leasefile="$DIR/$number.leases" --pid-file="$DIR/$number.pid"
}

PASSWORD='correct horse & "battery"'

start_access_point 1 "ssid2=P\"Sim: Home \\\\ 5\"
hw_mode=g
channel=6
wpa=2
wpa_key_mgmt=WPA-PSK
rsn_pairwise=CCMP
wpa_passphrase=$PASSWORD"

start_access_point 2 "ssid=Sim Café
utf8_ssid=1
hw_mode=g
channel=1"

start_access_point 3 "ssid=Sim WPA3
hw_mode=g
channel=11
wpa=2
wpa_key_mgmt=SAE
rsn_pairwise=CCMP
ieee80211w=2
sae_password=$PASSWORD"

start_access_point 4 "ssid=Sim 5GHz
hw_mode=a
channel=36
wpa=3
wpa_key_mgmt=WPA-PSK
wpa_pairwise=TKIP
rsn_pairwise=CCMP
wpa_passphrase=$PASSWORD"

# A hidden network does not answer general scans, so a scan only finds it when it
# hears a beacon. It listens for about 30 ms per channel, and beacons are 100 ms
# apart by default: send them more often, so that every scan hears one.
start_access_point 5 "ssid=Sim Hidden
ignore_broadcast_ssid=1
beacon_int=20
hw_mode=g
channel=1
wpa=2
wpa_key_mgmt=WPA-PSK
rsn_pairwise=CCMP
wpa_passphrase=$PASSWORD"

systemctl restart NetworkManager
nmcli --wait 10 radio wifi on
for _ in $(seq 1 20); do
  if nmcli --terse --fields TYPE,STATE device | grep -q '^wifi:disconnected'; then
    echo 'Simulated Wi-Fi is ready'
    exit 0
  fi
  sleep 1
done
nmcli device
exit 1

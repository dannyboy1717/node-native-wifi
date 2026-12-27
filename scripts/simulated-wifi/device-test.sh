#!/bin/bash
# Runs the device test against the simulated access points, after run.js:
# sudo scripts/simulated-wifi/device-test.sh
set -u
cd "$(dirname "$0")/../.."

# The same guard as in run.js: this disconnects Wi-Fi and deletes a network.
if [ ! -d /run/simulated-wifi ] || [ ! -d /sys/module/mac80211_hwsim ]; then
  echo 'There is no simulated Wi-Fi here. Run setup.sh first.'
  exit 1
fi

# run.js stops it. It then joins one of the networks that are still saved.
systemctl start NetworkManager
for _ in $(seq 1 30); do
  nmcli --terse --fields TYPE,STATE device | grep -q '^wifi:connected' && break
  sleep 1
done

# Run it, the network's name and password, and forget it first
output=$(printf '%s\n' y 'Sim: Home \ 5' 'correct horse & "battery"' y |
  "${NODE:-node}" scripts/device-test.js --strict 2>&1)
status=$?
echo "$output"

if [ -n "${GITHUB_ACTIONS:-}" ]; then
  level=notice
  [ $status -ne 0 ] && level=error
  escaped=${output//'%'/%25}
  echo "::$level title=Device test on simulated Wi-Fi::${escaped//$'\n'/%0A}"
fi
exit $status

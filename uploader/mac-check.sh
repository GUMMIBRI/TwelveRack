#!/bin/bash
# Read-only. No driver, device handle, transfer, reset, sudo or network.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin LC_ALL=C
count_racks() {
  awk '
    function flush() {
      if (vendor==3514 && product==45073) normal++
      if (vendor==3514 && product==47121) update++
      vendor=product=0
    }
    /\+-o / {flush()}
    /"idVendor" = [0-9]+$/ {vendor=$NF}
    /"idProduct" = [0-9]+$/ {product=$NF}
    END {flush(); print normal+0,update+0}
  '
}
if (( $# > 1 )); then echo 'Usage: bash mac-check.sh [firmware.dfu]' >&2; exit 2; fi
if [[ $# == 1 && $1 == --self-test ]]; then
  rack='+-o Rack
    | "idVendor" = 3514
    | "idProduct" = 45073'
  boot='+-o Rack
    "idProduct" = 47121
    "idVendor" = 3514'
  [[ $(printf '%s\n' "$rack" | count_racks) == '1 0' ]]
  [[ $(printf '%s\n' "$boot" | count_racks) == '0 1' ]]
  [[ $(printf '%s\n' "$rack" "$rack" "$boot" | count_racks) == '2 1' ]]
  [[ $(printf '%s\n' '"idVendor" = 3514' '+-o Other' '"idProduct" = 45073' | count_racks) == '0 0' ]]
  echo 'USB parser self-test passed.'
  exit 0
fi
echo 'Twelve Rack | Read-only check. No firmware will be sent.'
if (( $# == 1 )); then
  [[ -f $1 && -r $1 ]] || { echo 'Choose a readable DFU file.' >&2; exit 2; }
  hash=$(shasum -a 256 < "$1" | awk '{print $1}')
  echo "File SHA-256  $hash"
  case "$hash" in
    6aedddeb98615c3312174559c19d384252c625408461ef1ab4d8ef53f7489473) echo 'File matches stock 2.0.1.' ;;
    383efad898db706416b5ca76a446740b3df181e0078e9837f981a38216ead747) echo 'File matches Twelve Rack T8.' ;;
    12ef50a93d1c728307a47f908c750e590b291e73dac210b787123a77856d19b4) echo 'Public T13.1 verified. Use Windows Flasher 1.2 or later to prepare it.' ;;
    b67bc82d73b2915304a370bce73bc632a5c13a791e96c8ebc24986b7f8eeac32) echo 'Public T14 Shoreline verified. Use Windows Flasher 1.2 or later to prepare it.' ;;
    *) echo 'Unknown download. For a private DFU use Twelve Edit > Firmware Browser.' >&2; exit 2 ;;
  esac
fi
[[ $(uname -s) == Darwin ]] || { echo 'USB listing requires a Mac.' >&2; exit 3; }
counts=$(ioreg -p IOUSB -l -w 0 | count_racks)
case "$counts" in
  '1 0') echo 'One Eleven Rack listed in normal mode. MIDI, installed version and recovery are untested.' ;;
  '0 0') echo 'No matching Eleven Rack listed on USB.' >&2; exit 4 ;;
  '0 1') echo 'One rack listed in update mode. Leave USB and power connected and check the updater.' >&2; exit 5 ;;
  *) echo 'Multiple racks listed. Cannot identify a single target.' >&2; exit 6 ;;
esac

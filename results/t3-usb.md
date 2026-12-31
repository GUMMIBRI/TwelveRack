# T3 USB test on one Eleven Rack

**Result** — the Windows uploader completed the transfer and the device returned in normal USB mode. The tester located and played 800 TS Mod at 01. This confirms an audible model in the replacement slot. It does not verify the extra positions or exact tonal equivalence. No recovery was attempted.

| Check | Result |
| --- | --- |
| Test image | Eleven Native 40 T3.dfu |
| SHA-256 | `3eae8d735d9391281ed7d60cb153e5c50b682cea017bc6f82b8a6e9ad2f82502` |
| Starting state | Avid Windows driver 1.1.12, USB 0DBA:B011, revision 0x2001 |
| Update mode | Same physical port, 0DBA:B811 |
| Transfer | 5,344 of 5,344 blocks acknowledged, 1,032 bytes each |
| Payload | 5,515,008 bytes, excluding the 18-byte file suffix |
| Completion | Final empty block and status checks completed. Normal USB mode returned about 10.5 seconds after the last data acknowledgement. |
| Independent second descriptor read | 0DBA:B011, revision 0x2001, advertised transfer size 1,032 bytes |
| Physical confirmation of T3 contents | Position 01 confirmed by tester. Higher positions and preset recall pending |

The test used a local one-shot harness with the same [transport](../uploader/Transfer.cs) and [image checks](../uploader/Rack.cs) as the GUI. The harness restricted the transfer to this T3 hash and a single local port. The GUI was compiled separately. No serial number, computer path, raw log or device dump is published.

The JSON files record checks performed by the offline builder before installation. Their hardware flags describe that stage only. No firmware was read back from flash. Both stock and T3 identify as 2.0.1.

## Front-panel checks

1. With outputs muted, use **Amp Type** on the rack. Look for **800 TS Mod** first and **Tweed Lux** at position 34.
2. In one rig with cab and effects bypassed, match the controls and compare **RB Red A/B** at 40 with **RB-01b Red** at 23. They use identical model records.
3. Start at low level. Check **5150 II X** at 37 against 23. Listen for silence, ringing, unstable output and response to Drive, EQ and Level. Stop if the output is abnormal.
4. If stable, save to an expendable rig, change away, then recall it and check the actual Amp Type. Verify the panel before relying on an editor's stock names.

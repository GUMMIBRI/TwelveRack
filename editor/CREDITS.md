# Twelve Rack and Twelve Edit credits

Special thanks to the **Eleven Rack Users** Facebook group. Your shared rigs, troubleshooting tips and feedback help other players get more out of their racks.

[Original editors, Avid drivers, archived manual and stock recovery resources](https://github.com/GUMMIBRI/TwelveRack#original-editors-drivers-and-stock-firmware)

- **[Charles Wardick](https://github.com/CharlesWardick/Eleven-Edit)** created Eleven Edit. Twelve Edit is a fork of his editor, including the original interface, rig editing, MIDI transport and Java bridge. The upstream MIT license and acknowledgment request are preserved in LICENSE and NOTICE.
- **[Guillaume Schmid](https://sites.google.com/site/elevenhack/)** developed ElevenHack and documented earlier Eleven Rack SysEx work. Charles credits that work as a conceptual reference for Eleven Edit's independent implementation.
- **[Koen de Boeve / kdbo](https://github.com/kdbo/elevenrack-community)** published independent Eleven Rack community work on user IRs and [restoring stock firmware](https://github.com/kdbo/elevenrack-community/blob/main/docs/restore-2.0.1.md). We used his community 2.0.1 restore image as a reference, compared 2.0.2 b190 and verified an offline eight-slot prototype against his [User IR format and test vector](https://github.com/kdbo/elevenrack-community/blob/main/docs/user-ir-editor-integration.md). Twelve Edit and T13 use a separate 64-slot bank built into the DFU. GUMMIBRI contributed [backup verification for the community Python example](https://github.com/kdbo/elevenrack-community/pull/1).
- **[GUMMIBRI](https://github.com/GUMMIBRI/TwelveRack)** develops Twelve Rack and the Twelve Edit adaptation, including custom amp maps, firmware browsing and the stock startup option. Thanks to the players who test builds and report what happens on their racks.

The upstream project acknowledges Claude Code. GUMMIBRI used OpenAI Codex for engineering and testing assistance. The [original fork history](https://github.com/GUMMIBRI/Twelve-Edit/commits/main/) preserves upstream attribution.

## Software and research tools

Both Windows and Mac editions use Electron, Chromium, Node.js, OpenJDK and Eclipse Temurin. See the Electron and Chromium notices in the download, the runtime's legal directory and the included readme or MACOS.md for Java source links. The source tree also credits Almog Hamdani and audify contributors, Gary P. Scavone and RtAudio contributors, and Steinberg for ASIO in LICENSING.md. The portable MIDI editor excludes the upstream audio helper.

Twelve Rack's offline firmware work uses Texas Instruments C6000 tools, Python, NumPy, Capstone, pyelftools and Unicorn. The [engineering notes](https://github.com/GUMMIBRI/TwelveRack/blob/main/llms.txt) document the research and references.

Eleven Rack and the underlying firmware are Avid products. HeadRush and M-Audio product names identify research sources. This is an independent project. Credit does not imply sponsorship or endorsement.

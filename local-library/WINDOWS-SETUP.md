# Kobe Media Server for Windows

KTV and KobeMusic play media from your Windows PC. No Plex, Jellyfin,
or cloud media storage is required. You need Node.js 22 or newer on the PC.
Keep the PC on, awake, and wired to the hotspot router.

## Try it on the PC first

1. Extract the package to a folder on the **PC**, not the external drive.
2. Plug in a drive. Open **1 Set up media drive.cmd**, enter the drive letter,
   and confirm. Setup creates or uses a **KobeMedia** folder with **Movies**,
   **Series** and **Music** folders. It does not format the drive, move your
   existing files or scan elsewhere.
3. Put a few files you have rights to stream in those folders. Use
   H.264/AAC MP4 for video, and MP3 or AAC M4A for music. A same-name
   JPG/PNG/WebP gives a title cover; album folders can use cover.jpg.
4. Open **2 Test on this PC.cmd**. On the same PC open the printed local link
   and paste the temporary test code shown in the window. The local preview
   cannot be reached from other devices; its code does not work in production.
5. Plug the approved drive back in (even with a different letter). After
   about 20 seconds, reload the catalog. Repeat step 2 once for each new disk.

## Put it on KobeWiFi

Open **3 Start media server.cmd** and leave it running. It listens only
on the PC. Set up the private trusted HTTPS gateway and direct the KobeWiFi
post-login portal to it. Do not expose this port to the public internet.
The PC serves the file directly over the local network; phone browsers do not
need any app. The public preview is not a link to this server.

The production launcher starts with **no** passes. The operator must verify
an active paid plan before issuing a code with a matching expiration. Manual
pass setup is in README.md; PalmPesa and MikroTik activation are not automatic.
The production config defaults to %LOCALAPPDATA%\KobeMediaServer\library.json.
Keep it private and do not copy the test configuration into it. The standard
one-active-device rules still apply across movies and music.

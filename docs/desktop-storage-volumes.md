# Desktop: disks and season moves

The Downloads page and home summary show user devices only. Server disk capacity and legacy server download queues are no longer part of this interface. Existing server files are not deleted by this UI change.

## Storage

Connect a disk by selecting a mounted filesystem volume. The folder picker opens on the selected computer and validates the chosen folder against that volume. Windows registers volumes by GUID. Linux registers folders by filesystem UUID and also rejects a second folder backed by a physical disk that is already in use.

Only one library is registered per volume. Selecting an already registered volume opens that library, without another picker or another capacity bar. Its folder stays fixed while nonempty. An empty library can be disconnected and connected again with a different folder; disconnect does not delete files. The disconnected state survives restart. A registered volume disappearing or being replaced at its old path prevents writes; relocation to a new mount point is not automated in this version.

Paths stay on the desktop; the server receives opaque storage IDs, folder basenames, drive labels, capacity and media usage. All connected disks and their releases are visible for the selected device. A disk menu can rename the storage, set it as the default or delete its managed releases and disconnect it after confirmation. The removal preview uses the last available disk measurement. The operating system's filesystem and unrelated files are preserved.

On Windows, a new unnamed disk gets an animal name starting with its drive letter. On Linux, the default is the folder basename. The random-name control uses an initial not already used by another library on that device. A Linux release displays the storage name.

Prepared copies of new managed downloads live beside their originals, not in the Electron profile. Existing prepared copies are included when moving the season. Imported originals remain outside managed moves.

## Moves

Choose another connected disk from the release actions. All selected files in that release must be downloaded. Active transfers, preparation, active host leases, destination collisions, missing files and insufficient capacity prevent the move. The native process repeats these checks independently of the UI. Legacy season moves still require full episode coverage.

The move copies source files and prepared derivatives, verifies complete hashes (including the library's original identity), persists new paths and timestamps, and only then removes old copies. Stable file IDs and content versions preserve device/room permissions. A local journal recovers interrupted copies or completes a verified commit after restart. A disconnected or changed destination does not permit source deletion. Recovery is available in the interface. No recursive filesystem delete is used by the move engine.

Commands and receipts persist across reconnects. Already completed moves and preparation requests are safe to deliver again. Long-running operations still report progress. Episode preparation is available as a quiet icon; fixed action/size columns keep progress bars aligned. Each episode is a compact vertical row, with 80% download / 20% preparation weighting.

Set `DESKTOP_WATCHED_CLEANUP=1` in the server application environment to opt into automatic deletion three days after an explicit watch mark in the owner's current watch cycle. Release protection excludes the whole release. A file in use is deferred. These actions require a desktop reporting `storage-management-v2`.

Desktop API/queue and host signalling use Electron's Chromium network stack, including existing system proxy/PAC settings, rather than Node's independent HTTP stack. Device requests use bearer authentication with session cookies omitted and redirects rejected. BitTorrent retains its existing direct transport. No system networking settings are changed by this implementation.

## Verification

- Native tests: real torrent/magnet transfers, real FFmpeg, stable volume identity, duplicate/folder-change protection, empty disconnect/reconnect, move/recovery, collision protection, playback protection, receipt replay and reporting while busy.
- Move tests also run between actual Windows C: and D: drives using disposable data.
- Linux native tests and Windows/Linux packaging; actual Arch GUI remains preview.
- Live verification uses a real movie downloaded to desktop storage. No media download is initiated on the server by this verification.

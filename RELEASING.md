# Release

Build jobs use a Linux x86-64 runner with glibc 2.35, build the locked Rust exporter, compile the native library and FUSE helper, run offline tests and package the runtime directory.

Release packages include both the FUSE ABI 3 and ABI 4 mount helpers. CI builds the latter against a pinned libfuse 3.17.1 build; the library itself is not shipped. The editor uses the available system runtime and checks it before publication.

The release tag must match the version in `native/mod.toml`, with a leading `v`. The GitHub Actions workflow publishes the package, SHA-256 checksum and a ready-to-use `catalog.json` as release assets. Release tags are immutable.

Keep the local 1.3.2-pengvin.3 archive and generated catalog private until publication approval. The stable package uses the approved RC5 runtime including the ABI-compatible .2 binaries. It has no downloadable public asset. Verify the clean build, both FUSE runtimes and native editor results before a separate release decision. Include the vendored vinyl_codec.py and project_io.py. Check Pillow availability under the launcher interpreter. The catalog generator accepts an optional approved HTTPS origin via `--gallery-origin` and puts the board URL in notes.

Only after an approved public release, from a clean branch with a backed-up catalog, substitute the actual tag in the following commands.

```bash
gh release download "${APPROVED_TAG:?Set the approved tag first}" --pattern catalog.json --clobber
git add catalog.json
git commit -m "Publish PengVIn mod catalog"
git push
```

Users can then add the repository URL under the launcher Mod Browser's Sources panel. The catalog describes a SHA-256-verified prebuilt package. The editor's first run is separate; the browser installs files, not user services.

For inclusion in the default community catalog, follow the current [PengVIn community contribution and porting guidelines](https://git.gtahub.st/pengvin-community/pengvin-community-mods) and open a pull request containing the tested release's catalog entry. Before submission, coordinate in the relevant community thread and report the actual build, compatibility and in-game test results. Confirm the current submission and disclosure requirements with the maintainers. Do not replace stock files or distribute game archives.

## Validation checklist

- Build the package on a clean machine, verify the release archive and SHA-256, and confirm the ELF glibc requirement is no newer than 2.35.
- Install via a custom browser source on a new profile; verify the mod starts with no liveries.
- Open the editor, publish a first design, launch the matching vehicle, preview, purchase, leave the shop, save and reload.
- Add a second design on a different supported vehicle and confirm both are available.
- Update the package via the browser and verify the existing user library remains intact.
- Test at least one current Fedora or Arch system as well as an Ubuntu/Debian system before claiming distribution compatibility.

Track outstanding clean-build and distribution checks separately from local approval.

> Historical development record. For current setup, supported behavior and limitations, read [README.md](README.md) and [RELEASE_NOTES.md](RELEASE_NOTES.md). Later installed-build validation supersedes pre-installation statements below.

# Benchmark plan

No live-game measurements have been taken. The discovered installation has no executable. The workstation is an i9-13900HX / RTX 4060 Laptop GPU with about 64 GiB system RAM. Do not apply the supplied brief's Ryzen/Radeon tuning assumptions. `Win32_VideoController.AdapterRAM` is not a reliable measurement of dedicated VRAM capacity.

1. Complete installation, launch once, refresh the host manifest and record executable/build version, driver version, power mode, resolution and display refresh rate.
2. Record the current settings as baseline. Current saved values include Vulkan, 3440×1440, DLSS, low shadows/textures and dynamic resolution. These are saved settings, not proof of current runtime behavior.
3. Use the same character, instance, camera, encounter, route, duration and warmup. Separate cold shader compilation from warmed runs. Capture at least three comparable 60–120 second runs per configuration.
4. Compare Vulkan and DX12 first. Then vary only one setting per experiment: upscaling preset/resolution, dynamic resolution target, GI, shadows, texture quality, or built-in particle culling. Restart the game when required by its own settings UI.
5. Import frame-time CSVs into the companion. Supported columns: `MsBetweenPresents`, `FrameTime`, `frame_time_ms`; units are milliseconds. The browser accepts up to 2 MiB; CLI core input is bounded to 8 MiB.
6. Evaluate average/median FPS, 1% low, p95 and p99 frame time, image legibility, and run-to-run variability. Record CPU/GPU utilization, temperatures and VRAM separately using an existing trusted capture tool. Those metrics remain null in Exile Lens until a capture adapter is implemented.

Statistics: average FPS = frames / elapsed seconds. Median FPS = 1000 / median frame time. The 1% low is 1000 / arithmetic mean of the slowest ceil(N × 0.01) frame times. Percentiles use linear interpolation between sorted frame-time samples. This explicit convention avoids confusing reciprocal p99 frame time with a mean-based 1% low.

The example CSV is synthetic test data and is not a benchmark of this computer. There is no claimed performance uplift or renderer winner. For now, adjustments are made through the game UI; the companion exports inspection results only. A later reviewed profile writer must keep byte-exact baseline backups, detect config drift, validate supported values, and refuse writes while the game is running.

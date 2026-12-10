#pragma once

#include <optional>

#include "egress/twitchv3.h"

namespace mediapipe {

// ertmp.ts cpucaps() / systemcaps() / os.freemem() / os.totalmem().
TwitchHostCaps readhostcaps();

// index.ts readgpuinfo (Chrome GPU info): GL renderer on macOS, the first
// DXGI adapter on Windows. nullopt when no GPU can be described.
std::optional<TwitchGpuInfo> readgpuinfo();

// ertmp.ts fetchtwitchingest: v3 GetClientConfiguration POST. On any failure
// url is the classic ingest, enhanced is false and error carries the detail.
TwitchNegotiated fetchtwitchingest(const TwitchNegotiateOpts& opts);

} // namespace mediapipe

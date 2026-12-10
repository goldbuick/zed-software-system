#pragma once

#include <string>

namespace mediapipe {

// ffmpegpath.ts resolvefmpegpath: MP_FFMPEG override, then the bundled
// sidecar when it is ffmpeg 8+, then ffmpeg on PATH.
std::string resolveegressffmpeg(const std::string& resourceroot);

// ffmpegdualprobe.ts: can this ffmpeg mux two AAC streams into one FLV?
// Cached per binary path.
bool probedualaudioflv(const std::string& ffmpeg);

} // namespace mediapipe

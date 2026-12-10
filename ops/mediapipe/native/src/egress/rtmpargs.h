#pragma once

#include <string>
#include <vector>

namespace mediapipe {

struct RtmpArgOpts {
  double width = 0;
  double height = 0;
  double fps = 0;
  double bitratek = 0;
  // ffmpeg TCP listen URL for live PCM (s16le stereo 48k).
  std::string livepcmurl;
  // When set, second AAC track (VOD / synth-only).
  std::string vodpcmurl;
  std::string dest;
};

// Audio TCP listen inputs come before video pipe:0 so ffmpeg binds listen
// ports before blocking on stdin (avoids start_egress deadlock).
std::vector<std::string> buildrtmpegressargs(const RtmpArgOpts& opts);

// rtmpegress.ts joinrtmpurl: classic destination base URL + stream key.
std::string joinrtmpurl(const std::string& base, const std::string& key);

} // namespace mediapipe

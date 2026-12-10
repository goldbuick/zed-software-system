#pragma once

#include <string>

#include <nlohmann/json.hpp>

namespace mediapipe {

struct EgressPlan {
  // Non-empty: start_egress result.error, nothing to start.
  std::string error;
  std::string destid;
  bool twitch = false;
  std::string streamkey;
  // Classic only: joinrtmpurl(rtmpurl, streamkey).
  std::string dest;
  double width = 0;
  double height = 0;
  double fps = 0;
  double bitratek = 0;
  // index.ts wantdual: dualaudio && twitch && encode.enhanced !== false.
  bool wantdual = false;
};

// index.ts startegressinternal up to the ffmpeg probe: pick the single
// enabled destination and clamp the encode settings.
EgressPlan planegress(const nlohmann::json& disk, double width, double height,
                      bool dualaudio);

} // namespace mediapipe

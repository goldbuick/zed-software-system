#pragma once

#include <string>

#include <nlohmann/json.hpp>

namespace mediapipe {

struct TwitchNegotiated {
  std::string url;
  bool enhanced = false;
  std::string error;
};

struct TwitchPick {
  std::string url;
  bool usedual = false;
  std::string error;
};

std::string classicingest(const std::string& streamkey);
std::string maskingesturl(const std::string& url);
std::string encodeuricomponent(const std::string& utf8);

// Parse v3 GetClientConfiguration into a publish URL (minted auth +
// clientConfigId). With vodtrackaudio, require non-empty audio vod configs.
TwitchNegotiated parsetwitchv3config(const nlohmann::json& json,
                                     bool vodtrackaudio);

// Enhanced must be dual on eRTMP; otherwise classic or a fail-loud error.
TwitchPick picktwitchpublishurl(const std::string& streamkey,
                                const TwitchNegotiated& negotiated,
                                bool dualaudio, bool enhanced);

} // namespace mediapipe

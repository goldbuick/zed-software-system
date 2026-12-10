#pragma once

#include <optional>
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

// ertmp.ts MS_GPU_INFO.
struct TwitchGpuInfo {
  std::string name;
  double vendorid = 0;
  double deviceid = 0;
  std::string driverversion;
  double dedicatedvideomemory = 0;
  double sharedsystemmemory = 0;
};

// ertmp.ts cpucaps() / systemcaps() / os.freemem() / os.totalmem().
struct TwitchHostCaps {
  nlohmann::json cpu;
  nlohmann::json system;
  double freememory = 0;
  double totalmemory = 0;
};

struct TwitchNegotiateOpts {
  std::string streamkey;
  double width = 0;
  double height = 0;
  double fps = 0;
  double bitratek = 0;
  bool vodtrackaudio = false;
  std::optional<TwitchGpuInfo> gpu;
};

const char* const TWITCH_V3_CONFIG_URL =
    "https://ingest.twitch.tv/api/v3/GetClientConfiguration";

// ertmp.ts buildtwitchv3configbody; starttime is the ISO-8601 attempt time.
nlohmann::json buildtwitchv3configbody(const TwitchNegotiateOpts& opts,
                                       const TwitchHostCaps& caps,
                                       const std::string& starttime);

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

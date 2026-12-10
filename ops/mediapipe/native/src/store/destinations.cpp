#include "store/destinations.h"

#include <algorithm>
#include <cmath>

#include "paths.h"
#include "store/diskfile.h"
#include "store/jsvalue.h"

namespace mediapipe {

namespace {

const double MS_ENCODE_FPS_DEFAULT = 30;
const double MS_ENCODE_BITRATEK_DEFAULT = 3500;
const double MS_ENCODE_FPS_MIN = 15;
const double MS_ENCODE_FPS_MAX = 60;
const double MS_ENCODE_BITRATEK_MIN = 500;
const double MS_ENCODE_BITRATEK_MAX = 8000;

// Math.round: halves round toward +Infinity.
double jsround(double value) { return std::floor(value + 0.5); }

double clampencode(const nlohmann::json* value, double fallback, double lo,
                   double hi) {
  const double n = jsround(jsnumber(value));
  if (!std::isfinite(n)) {
    return fallback;
  }
  return std::min(hi, std::max(lo, n));
}

nlohmann::json destrow(const char* id, const char* kind, const char* label,
                       const char* rtmpurl) {
  return {{"id", id},           {"kind", kind},    {"label", label},
          {"rtmpurl", rtmpurl}, {"streamkey", ""}, {"enabled", false}};
}

bool isdestkind(const nlohmann::json* value) {
  if (!value || !value->is_string()) {
    return false;
  }
  const std::string kind = value->get<std::string>();
  return kind == "twitch" || kind == "youtube" || kind == "tiktok" ||
         kind == "custom";
}

std::string orstring(const nlohmann::json* value, const std::string& rest) {
  return jstruthy(value) ? jsstring(*value) : rest;
}

nlohmann::json number(double value) {
  if (value == std::trunc(value) && std::fabs(value) < 9e15) {
    return static_cast<int64_t>(value);
  }
  return value;
}

} // namespace

nlohmann::json msdestinationsdefault() {
  return {
      {"destinations",
       nlohmann::json::array({destrow("twitch", "twitch", "Twitch", ""),
                              destrow("youtube", "youtube", "YouTube",
                                      "rtmps://a.rtmp.youtube.com/live2"),
                              destrow("tiktok", "tiktok", "TikTok",
                                      "rtmp://live.tiktok.com/live/")})},
      {"encode",
       {{"enhanced", true},
        {"dualformat", false},
        {"cropoffsetx", 0.5},
        {"fps", number(MS_ENCODE_FPS_DEFAULT)},
        {"bitratek", number(MS_ENCODE_BITRATEK_DEFAULT)}}},
  };
}

nlohmann::json msdestinationsanitize(const nlohmann::json& raw) {
  nlohmann::json fallback = msdestinationsdefault();
  if (!jsisobject(&raw)) {
    return fallback;
  }
  const nlohmann::json* encodeptr = jsget(raw, "encode");
  const nlohmann::json empty = nlohmann::json::object();
  const nlohmann::json& encodein = jsisobject(encodeptr) ? *encodeptr : empty;
  const double crop = jsnumber(jsget(encodein, "cropoffsetx"));
  const nlohmann::json* enhanced = jsget(encodein, "enhanced");
  const nlohmann::json* dualformat = jsget(encodein, "dualformat");
  nlohmann::json encode = {
      {"enhanced",
       !(enhanced && enhanced->is_boolean() && enhanced->get<bool>() == false)},
      {"dualformat",
       dualformat && dualformat->is_boolean() && dualformat->get<bool>()},
      {"cropoffsetx", std::isfinite(crop)
                          ? number(std::min(1.0, std::max(0.0, crop)))
                          : nlohmann::json(0.5)},
      {"fps", number(clampencode(jsget(encodein, "fps"), MS_ENCODE_FPS_DEFAULT,
                                 MS_ENCODE_FPS_MIN, MS_ENCODE_FPS_MAX))},
      {"bitratek", number(clampencode(
                       jsget(encodein, "bitratek"), MS_ENCODE_BITRATEK_DEFAULT,
                       MS_ENCODE_BITRATEK_MIN, MS_ENCODE_BITRATEK_MAX))},
  };
  nlohmann::json destinations = nlohmann::json::array();
  const nlohmann::json* list = jsget(raw, "destinations");
  if (list && list->is_array()) {
    for (const nlohmann::json& item : *list) {
      if (!jsisobject(&item)) {
        continue;
      }
      const nlohmann::json* kind = jsget(item, "kind");
      if (!isdestkind(kind)) {
        continue;
      }
      const std::string id =
          trim(orstring(jsget(item, "id"), orstring(kind, "")));
      if (id.empty()) {
        continue;
      }
      std::string label = trim(orstring(jsget(item, "label"), id));
      if (label.empty()) {
        label = id;
      }
      const nlohmann::json* enabled = jsget(item, "enabled");
      destinations.push_back({
          {"id", id},
          {"kind", *kind},
          {"label", label},
          {"rtmpurl", trim(orstring(jsget(item, "rtmpurl"), ""))},
          {"streamkey", trim(orstring(jsget(item, "streamkey"), ""))},
          {"enabled", enabled && enabled->is_boolean() && enabled->get<bool>()},
      });
    }
  }
  if (destinations.empty()) {
    return {{"destinations", fallback["destinations"]}, {"encode", encode}};
  }
  return {{"destinations", destinations}, {"encode", encode}};
}

nlohmann::json msdestinationspublic(const nlohmann::json& disk) {
  nlohmann::json destinations = nlohmann::json::array();
  for (const nlohmann::json& d : disk.at("destinations")) {
    destinations.push_back({
        {"id", d.at("id")},
        {"kind", d.at("kind")},
        {"label", d.at("label")},
        {"rtmpurl", d.at("rtmpurl")},
        {"enabled", d.at("enabled")},
        {"haskey", !d.at("streamkey").get<std::string>().empty()},
    });
  }
  return {{"encode", disk.at("encode")}, {"destinations", destinations}};
}

nlohmann::json readdestinations(const std::string& filepath) {
  std::string text;
  if (!readtextfile(filepath, text)) {
    return msdestinationsdefault();
  }
  return msdestinationsanitize(nlohmann::json::parse(text));
}

void writedestinations(const std::string& filepath,
                       const nlohmann::json& disk) {
  writetextfile(filepath, msdestinationsanitize(disk).dump(2));
}

} // namespace mediapipe

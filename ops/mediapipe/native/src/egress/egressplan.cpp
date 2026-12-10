#include "egress/egressplan.h"

#include <algorithm>
#include <cmath>
#include <vector>

#include "egress/rtmpargs.h"
#include "store/jsvalue.h"

using json = nlohmann::json;

namespace mediapipe {

namespace {

const double FALLBACK_WIDTH = 1280;
const double FALLBACK_HEIGHT = 720;
const double FALLBACK_FPS = 30;
const double FALLBACK_BITRATEK = 3500;

double jsround(double value) { return std::floor(value + 0.5); }

double evenpositive(double value, double fallback) {
  const double n = jsround(value);
  if (!std::isfinite(n) || n < 2) {
    return fallback;
  }
  return std::fmod(n, 2) == 0 ? n : n - 1;
}

double clampfps(const json* value) {
  const double n = jsround(jsnumber(value));
  if (!std::isfinite(n)) {
    return FALLBACK_FPS;
  }
  return std::min(60.0, std::max(15.0, n));
}

double clampbitratek(const json* value) {
  const double n = jsround(jsnumber(value));
  if (!std::isfinite(n)) {
    return FALLBACK_BITRATEK;
  }
  return std::min(8000.0, std::max(500.0, n));
}

std::string field(const json& obj, const char* key) {
  const json* value = jsget(obj, key);
  return jstruthy(value) ? jsstring(*value) : "";
}

} // namespace

EgressPlan planegress(const json& disk, double width, double height,
                      bool dualaudio) {
  EgressPlan plan;
  std::vector<const json*> enabled;
  if (const json* list = jsget(disk, "destinations");
      list && list->is_array()) {
    for (const json& d : *list) {
      if (jstruthy(jsget(d, "enabled")) && jstruthy(jsget(d, "streamkey"))) {
        enabled.push_back(&d);
      }
    }
  }
  if (enabled.empty()) {
    plan.error = "no enabled destinations with stream keys";
    return plan;
  }
  if (enabled.size() > 1) {
    plan.error = "multiple destinations enabled; set one dest";
    return plan;
  }
  const json& dest = *enabled.front();
  const json* encode = jsget(disk, "encode");
  const json empty = json::object();
  const json& enc = encode && encode->is_object() ? *encode : empty;
  plan.destid = field(dest, "id");
  plan.twitch = field(dest, "kind") == "twitch";
  plan.streamkey = field(dest, "streamkey");
  plan.width = evenpositive(width, FALLBACK_WIDTH);
  plan.height = evenpositive(height, FALLBACK_HEIGHT);
  plan.fps = clampfps(jsget(enc, "fps"));
  plan.bitratek = clampbitratek(jsget(enc, "bitratek"));
  const json* enhanced = jsget(enc, "enhanced");
  const bool enhancedoff =
      enhanced && enhanced->is_boolean() && !enhanced->get<bool>();
  plan.wantdual = dualaudio && plan.twitch && !enhancedoff;
  if (!plan.twitch) {
    const std::string rtmpurl = field(dest, "rtmpurl");
    if (rtmpurl.empty()) {
      plan.error = plan.destid + ": missing rtmp url";
      return plan;
    }
    plan.dest = joinrtmpurl(rtmpurl, plan.streamkey);
  }
  return plan;
}

} // namespace mediapipe

#include "store/queue.h"

#include <algorithm>
#include <cmath>
#include <stdexcept>

#include "store/diskfile.h"
#include "store/jsvalue.h"

namespace mediapipe {

namespace {

const double MQ_DEFAULT_PER_PLAYER_LIMIT = 5;
const double MQ_MIN_PER_PLAYER_LIMIT = 1;
const double MQ_MAX_PER_PLAYER_LIMIT = 200;
const size_t MQ_PLAYED_CAP = 100;

nlohmann::json number(double value) {
  if (value == std::trunc(value) && std::fabs(value) < 9e15) {
    return static_cast<int64_t>(value);
  }
  return value;
}

nlohmann::json asstringarray(const nlohmann::json* value) {
  nlohmann::json out = nlohmann::json::array();
  if (!value || !value->is_array()) {
    return out;
  }
  for (const nlohmann::json& item : *value) {
    out.push_back(jsstring(item));
  }
  return out;
}

nlohmann::json padstrings(nlohmann::json values, size_t length) {
  nlohmann::json out = nlohmann::json::array();
  for (size_t i = 0; i < length; ++i) {
    out.push_back(i < values.size() ? values[i] : nlohmann::json(""));
  }
  return out;
}

nlohmann::json asnumberarray(const nlohmann::json* value, size_t length) {
  nlohmann::json out = nlohmann::json::array();
  const bool isarray = value && value->is_array();
  for (size_t i = 0; i < length; ++i) {
    const nlohmann::json* item =
        isarray && i < value->size() ? &(*value)[i] : nullptr;
    const double n = jsnumber(item);
    out.push_back(number(std::isfinite(n) ? n : 0));
  }
  return out;
}

nlohmann::json asbooleanarray(const nlohmann::json* value, size_t length) {
  nlohmann::json out = nlohmann::json::array();
  const bool isarray = value && value->is_array();
  for (size_t i = 0; i < length; ++i) {
    const bool on = isarray && i < value->size() && (*value)[i].is_boolean() &&
                    (*value)[i].get<bool>();
    out.push_back(on);
  }
  return out;
}

nlohmann::json lastn(const nlohmann::json& values, size_t cap) {
  if (values.size() <= cap) {
    return values;
  }
  return nlohmann::json(values.end() - static_cast<std::ptrdiff_t>(cap),
                        values.end());
}

double clamplimit(double limit) {
  return std::max(MQ_MIN_PER_PLAYER_LIMIT,
                  std::min(MQ_MAX_PER_PLAYER_LIMIT, std::floor(limit)));
}

} // namespace

nlohmann::json mqqueuedefault() {
  const nlohmann::json empty = nlohmann::json::array();
  return {
      {"urls", empty},
      {"names", empty},
      {"players", empty},
      {"titles", empty},
      {"durations", empty},
      {"submittedats", empty},
      {"allowlongs", empty},
      {"audioonlys", empty},
      {"index", 0},
      {"limit", number(MQ_DEFAULT_PER_PLAYER_LIMIT)},
      {"pendingurls", empty},
      {"pendingnames", empty},
      {"pendingplayers", empty},
      {"pendingtitles", empty},
      {"pendingdurations", empty},
      {"pendingsubmittedats", empty},
      {"playedurls", empty},
      {"playednames", empty},
      {"playedtitles", empty},
      {"playedsubmittedats", empty},
  };
}

nlohmann::json mqqueueparsedisk(const nlohmann::json& raw) {
  if (!jsisobject(&raw)) {
    throw std::runtime_error("queue.json must be an object");
  }
  const auto get = [&raw](const char* key) { return jsget(raw, key); };
  const nlohmann::json urls = asstringarray(get("urls"));
  const size_t n = urls.size();
  const nlohmann::json pendingurls = asstringarray(get("pendingurls"));
  const size_t pn = pendingurls.size();
  const nlohmann::json playedurls = asstringarray(get("playedurls"));
  const size_t yn = playedurls.size();

  const double indexraw = jsnumber(get("index"));
  const double index =
      std::isfinite(indexraw) ? std::max(0.0, std::floor(indexraw)) : 0;
  const double limitraw = jsnumber(get("limit"));
  const double limit = std::isfinite(limitraw) ? clamplimit(limitraw)
                                               : MQ_DEFAULT_PER_PLAYER_LIMIT;

  return {
      {"urls", urls},
      {"names", padstrings(asstringarray(get("names")), n)},
      {"players", padstrings(asstringarray(get("players")), n)},
      {"titles", padstrings(asstringarray(get("titles")), n)},
      {"durations", asnumberarray(get("durations"), n)},
      {"submittedats", asnumberarray(get("submittedats"), n)},
      {"allowlongs", asbooleanarray(get("allowlongs"), n)},
      {"audioonlys", asbooleanarray(get("audioonlys"), n)},
      {"index", number(n == 0 ? 0 : std::min(index, double(n - 1)))},
      {"limit", number(limit)},
      {"pendingurls", pendingurls},
      {"pendingnames", padstrings(asstringarray(get("pendingnames")), pn)},
      {"pendingplayers", padstrings(asstringarray(get("pendingplayers")), pn)},
      {"pendingtitles", padstrings(asstringarray(get("pendingtitles")), pn)},
      {"pendingdurations", asnumberarray(get("pendingdurations"), pn)},
      {"pendingsubmittedats", asnumberarray(get("pendingsubmittedats"), pn)},
      {"playedurls", lastn(playedurls, MQ_PLAYED_CAP)},
      {"playednames",
       lastn(padstrings(asstringarray(get("playednames")), yn), MQ_PLAYED_CAP)},
      {"playedtitles", lastn(padstrings(asstringarray(get("playedtitles")), yn),
                             MQ_PLAYED_CAP)},
      {"playedsubmittedats",
       lastn(asnumberarray(get("playedsubmittedats"), yn), MQ_PLAYED_CAP)},
  };
}

nlohmann::json readmediaqueue(const std::string& filepath) {
  std::string text;
  if (!readtextfile(filepath, text)) {
    return mqqueuedefault();
  }
  return mqqueueparsedisk(nlohmann::json::parse(text));
}

void writemediaqueue(const std::string& filepath, const nlohmann::json& raw) {
  writetextfile(filepath, mqqueueparsedisk(raw).dump());
}

} // namespace mediapipe

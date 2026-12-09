#include "egress/twitchv3.h"

#include <cstdio>
#include <regex>

#include "paths.h"
#include "store/jsvalue.h"

namespace mediapipe {

namespace {

std::string orempty(const nlohmann::json* value) {
  return jstruthy(value) ? jsstring(*value) : "";
}

std::string lower(std::string value) {
  for (char& ch : value) {
    if (ch >= 'A' && ch <= 'Z') {
      ch = static_cast<char>(ch - 'A' + 'a');
    }
  }
  return value;
}

std::string upper(std::string value) {
  for (char& ch : value) {
    if (ch >= 'a' && ch <= 'z') {
      ch = static_cast<char>(ch - 'a' + 'A');
    }
  }
  return value;
}

TwitchNegotiated failed(const std::string& error) {
  return TwitchNegotiated{"", false, error};
}

bool endswith(const std::string& value, char ch) {
  return !value.empty() && value.back() == ch;
}

} // namespace

std::string classicingest(const std::string& streamkey) {
  return "rtmp://live.twitch.tv/app/" + trim(streamkey);
}

std::string maskingesturl(const std::string& url) {
  static const std::regex APP_KEY("(/app/)[^?]+");
  return std::regex_replace(url, APP_KEY, "$1***",
                            std::regex_constants::format_first_only);
}

std::string encodeuricomponent(const std::string& utf8) {
  static const char* const HEX = "0123456789ABCDEF";
  std::string out;
  for (unsigned char ch : utf8) {
    const bool keep = (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') ||
                      (ch >= '0' && ch <= '9') || ch == '-' || ch == '_' ||
                      ch == '.' || ch == '!' || ch == '~' || ch == '*' ||
                      ch == '\'' || ch == '(' || ch == ')';
    if (keep) {
      out.push_back(static_cast<char>(ch));
    } else {
      out.push_back('%');
      out.push_back(HEX[ch >> 4]);
      out.push_back(HEX[ch & 0x0F]);
    }
  }
  return out;
}

TwitchNegotiated parsetwitchv3config(const nlohmann::json& json,
                                     bool vodtrackaudio) {
  const nlohmann::json* statusobj = jsget(json, "status");
  const std::string status =
      lower(trim(statusobj ? orempty(jsget(*statusobj, "result")) : ""));
  if (status == "error" || status == "denied" || status == "rejected") {
    const nlohmann::json* html =
        statusobj ? jsget(*statusobj, "html_en_us") : nullptr;
    const std::string detail = trim(jstruthy(html) ? jsstring(*html) : status);
    return failed(detail.empty() ? "Twitch eRTMP negotiation rejected"
                                 : detail);
  }
  const nlohmann::json* meta = jsget(json, "meta");
  const std::string configid =
      trim(meta ? orempty(jsget(*meta, "config_id")) : "");
  if (configid.empty()) {
    return failed("Twitch eRTMP response missing config_id");
  }
  const nlohmann::json* endpoints = jsget(json, "ingest_endpoints");
  const nlohmann::json* chosen = nullptr;
  if (endpoints && endpoints->is_array()) {
    for (const nlohmann::json& ep : *endpoints) {
      if (upper(orempty(jsget(ep, "protocol"))) == "RTMP") {
        chosen = &ep;
        break;
      }
    }
    if (!chosen && !endpoints->empty()) {
      chosen = &(*endpoints)[0];
    }
  }
  const std::string tmpl =
      trim(chosen ? orempty(jsget(*chosen, "url_template")) : "");
  const std::string auth =
      trim(chosen ? orempty(jsget(*chosen, "authentication")) : "");
  if (tmpl.empty() || auth.empty()) {
    return failed("Twitch eRTMP response missing ingest endpoint");
  }
  if (vodtrackaudio) {
    const nlohmann::json* audio = jsget(json, "audio_configurations");
    const nlohmann::json* vod = audio ? jsget(*audio, "vod") : nullptr;
    if (!vod || !vod->is_array() || vod->empty()) {
      return failed("Twitch eRTMP did not grant a VOD audio track. Turn "
                    "enhanced off for classic, or retry later");
    }
  }
  const std::string token = "{stream_key}";
  std::string base;
  const size_t at = tmpl.find(token);
  if (at != std::string::npos) {
    base = tmpl.substr(0, at) + auth + tmpl.substr(at + token.size());
  } else if (endswith(tmpl, '/')) {
    base = tmpl + auth;
  } else {
    base = tmpl + "/" + auth;
  }
  const char* sep = base.find('?') != std::string::npos ? "&" : "?";
  return TwitchNegotiated{
      base + sep + "clientConfigId=" + encodeuricomponent(configid), true, ""};
}

TwitchPick picktwitchpublishurl(const std::string& streamkey,
                                const TwitchNegotiated& negotiated,
                                bool dualaudio, bool enhanced) {
  const std::string classic = classicingest(streamkey);
  if (!enhanced) {
    return TwitchPick{classic, false, ""};
  }
  const bool usedual = dualaudio && negotiated.enhanced;
  if (!usedual) {
    if (!dualaudio) {
      return TwitchPick{
          classic, false,
          "enhanced needs ffmpeg dual-AAC FLV (probe failed). Turn enhanced "
          "off for classic, or install vendor ffmpeg 8 / set MP_FFMPEG"};
    }
    return TwitchPick{classic, false,
                      "enhanced needs Twitch eRTMP ingest; negotiation "
                      "failed. Turn enhanced off for classic, or retry later"};
  }
  return TwitchPick{negotiated.url, true, ""};
}

} // namespace mediapipe

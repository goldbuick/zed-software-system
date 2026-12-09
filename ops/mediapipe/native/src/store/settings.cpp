#include "store/settings.h"

#include <algorithm>
#include <stdexcept>

#include "paths.h"
#include "store/diskfile.h"
#include "store/jsvalue.h"

namespace mediapipe {

namespace {

std::string lower(std::string value) {
  for (char& ch : value) {
    if (ch >= 'A' && ch <= 'Z') {
      ch = static_cast<char>(ch - 'A' + 'a');
    }
  }
  return value;
}

} // namespace

CookiesPlatform cookiesplatformhost() {
#if defined(__APPLE__)
  return CookiesPlatform::MAC;
#elif defined(_WIN32)
  return CookiesPlatform::WIN;
#else
  return CookiesPlatform::OTHER;
#endif
}

std::vector<std::string> cookiesbrowseroptions(CookiesPlatform platform) {
  if (platform == CookiesPlatform::WIN) {
    return {"firefox"};
  }
  if (platform == CookiesPlatform::MAC) {
    return {"chrome", "safari", "firefox"};
  }
  return {"chrome", "firefox"};
}

std::string defaultcookiesbrowser(CookiesPlatform platform) {
  return platform == CookiesPlatform::WIN ? "firefox" : "chrome";
}

bool cookiesbrowserallowed(CookiesPlatform platform,
                           const std::string& browser) {
  const std::string trimmed = lower(trim(browser));
  if (trimmed.empty()) {
    return true;
  }
  const std::vector<std::string> options = cookiesbrowseroptions(platform);
  return std::find(options.begin(), options.end(), trimmed) != options.end();
}

nlohmann::json settingssanitize(CookiesPlatform platform,
                                const nlohmann::json& raw) {
  std::string browser = defaultcookiesbrowser(platform);
  const nlohmann::json* saved = jsget(raw, "cookiesbrowser");
  if (saved && saved->is_string()) {
    const std::string value = lower(trim(saved->get<std::string>()));
    if (cookiesbrowserallowed(platform, value)) {
      browser = value;
    }
  }
  return {{"cookiesbrowser", browser}};
}

nlohmann::json readsettings(CookiesPlatform platform,
                            const std::string& filepath) {
  std::string text;
  if (!readtextfile(filepath, text)) {
    return settingssanitize(platform, nlohmann::json::object());
  }
  return settingssanitize(platform, nlohmann::json::parse(text));
}

nlohmann::json writesettings(CookiesPlatform platform,
                             const std::string& filepath,
                             const nlohmann::json& raw) {
  const nlohmann::json* browser = jsget(raw, "cookiesbrowser");
  if (!browser || !browser->is_string() ||
      !cookiesbrowserallowed(platform, browser->get<std::string>())) {
    throw std::runtime_error("cookiesbrowser not allowed on this platform");
  }
  const nlohmann::json sanitized = settingssanitize(platform, raw);
  writetextfile(filepath, sanitized.dump(2));
  return sanitized;
}

} // namespace mediapipe

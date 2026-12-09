#pragma once

#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace mediapipe {

enum class CookiesPlatform { MAC, WIN, OTHER };

CookiesPlatform cookiesplatformhost();
std::vector<std::string> cookiesbrowseroptions(CookiesPlatform platform);
std::string defaultcookiesbrowser(CookiesPlatform platform);
// Empty string means cookies off and is always allowed.
bool cookiesbrowserallowed(CookiesPlatform platform,
                           const std::string& browser);

// settings.json replaces renderer localStorage `mq-cookies-browser`.
// Missing key -> platform default; "" -> off; disallowed -> default.
nlohmann::json settingssanitize(CookiesPlatform platform,
                                const nlohmann::json& raw);
nlohmann::json readsettings(CookiesPlatform platform,
                            const std::string& filepath);
nlohmann::json writesettings(CookiesPlatform platform,
                             const std::string& filepath,
                             const nlohmann::json& raw);

} // namespace mediapipe

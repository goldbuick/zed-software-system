#pragma once

#include <string>

namespace mediapipe {

const char* const APP_NAME = "Zed Cafe Mediapipe";

// Electron app.getPath('userData') equivalent for APP_NAME.
std::string defaultuserdatadir();

// Electron path.join(app.getPath('cache'), 'mediapipe') equivalent.
std::string defaultcachedir();

// Env override (trimmed) else join(userdata, name).
std::string resolvestorepath(const std::string& userdata,
                             const char* primaryenv, const char* legacyenv,
                             const std::string& name);

std::string joinpath(const std::string& dir, const std::string& name);

std::string trim(const std::string& value);

} // namespace mediapipe

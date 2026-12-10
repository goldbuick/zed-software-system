#pragma once

#include <string>

namespace mediapipe {

const char* const APP_NAME = "Zed Cafe Mediapipe";

// Per-OS app data dir for APP_NAME (Application Support / %APPDATA% /
// XDG_CONFIG_HOME); paths cafe users already have from the Electron helper.
std::string defaultuserdatadir();

// Per-OS cache dir + /mediapipe.
std::string defaultcachedir();

// Env override (trimmed) else join(userdata, name).
std::string resolvestorepath(const std::string& userdata,
                             const char* primaryenv, const char* legacyenv,
                             const std::string& name);

std::string joinpath(const std::string& dir, const std::string& name);

// Directory holding the running executable (packaged resource root: bin/,
// fonts/ and the libav shared libraries sit beside it).
std::string executabledir();

std::string trim(const std::string& value);

} // namespace mediapipe

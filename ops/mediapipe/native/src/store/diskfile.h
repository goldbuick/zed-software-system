#pragma once

#include <string>

namespace mediapipe {

// False only when the file does not exist; other read errors throw.
bool readtextfile(const std::string& filepath, std::string& out);

// Creates parent directories; throws on failure.
void writetextfile(const std::string& filepath, const std::string& text);

} // namespace mediapipe

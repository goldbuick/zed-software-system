#pragma once

#include <string>

#include <nlohmann/json.hpp>

namespace mediapipe {

// Operator surface: one ASCII line per call on stdout. Never pass stream keys.
void statusline(const std::string& text);

// Structured trace on stderr, only when MP_TRACE is set (harness / debugging).
bool traceenabled();
void tracejson(const nlohmann::json& line);

} // namespace mediapipe

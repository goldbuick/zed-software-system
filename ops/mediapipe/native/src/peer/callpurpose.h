#pragma once

#include <string>

#include <nlohmann/json.hpp>

namespace mediapipe {

const char* const CALL_PURPOSE_BOARDTV = "boardtv";
const char* const CALL_PURPOSE_BROADCAST = "broadcast";

// PeerJS media metadata -> boardtv / broadcast. Legacy kind "mediaqueue" is
// board TV. An offer with neither purpose nor that kind is not a call.
std::string callpurpose(const nlohmann::json& metadata);

} // namespace mediapipe

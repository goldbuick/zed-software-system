#pragma once

#include <string>

#include <nlohmann/json.hpp>

namespace mediapipe {

// Ports of shared/queue.ts disk helpers; MQ_QUEUE_DISK JSON shape.
nlohmann::json mqqueuedefault();
// Throws when raw is not an object (matches TS).
nlohmann::json mqqueueparsedisk(const nlohmann::json& raw);

nlohmann::json readmediaqueue(const std::string& filepath);
void writemediaqueue(const std::string& filepath, const nlohmann::json& raw);

} // namespace mediapipe

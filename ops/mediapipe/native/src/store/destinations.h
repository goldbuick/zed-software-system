#pragma once

#include <string>

#include <nlohmann/json.hpp>

namespace mediapipe {

// Ports of shared/destinations.ts; disk JSON shape is identical.
nlohmann::json msdestinationsdefault();
nlohmann::json msdestinationsanitize(const nlohmann::json& raw);
nlohmann::json msdestinationspublic(const nlohmann::json& disk);

// ENOENT -> default; malformed JSON throws.
nlohmann::json readdestinations(const std::string& filepath);
void writedestinations(const std::string& filepath, const nlohmann::json& disk);

} // namespace mediapipe

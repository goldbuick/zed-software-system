#pragma once

#include <fstream>
#include <stdexcept>
#include <string>

#include <nlohmann/json.hpp>

// Generated from the Electron TypeScript sources; regenerate when they change.
template <typename JSON> JSON loadgoldens() {
  const std::string filepath =
      std::string(MEDIAPIPE_FIXTURES_DIR) + "/goldens.json";
  std::ifstream in(filepath);
  if (!in) {
    throw std::runtime_error("missing " + filepath);
  }
  return JSON::parse(in);
}

inline const nlohmann::json& goldens() {
  static const nlohmann::json DATA = loadgoldens<nlohmann::json>();
  return DATA;
}

// Keeps JS key order (BinaryPack byte goldens depend on it).
inline const nlohmann::ordered_json& orderedgoldens() {
  static const nlohmann::ordered_json DATA =
      loadgoldens<nlohmann::ordered_json>();
  return DATA;
}

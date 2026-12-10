#pragma once

#include <fstream>
#include <stdexcept>
#include <string>

#include <nlohmann/json.hpp>

// Frozen parity outputs from the removed TypeScript helper; edit
// fixtures/goldens.json by hand when behavior changes on purpose.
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

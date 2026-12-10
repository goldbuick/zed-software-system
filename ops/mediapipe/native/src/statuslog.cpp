#include "statuslog.h"

#include <cstdlib>
#include <iostream>
#include <mutex>

namespace mediapipe {

namespace {

std::mutex& outmu() {
  static std::mutex mu;
  return mu;
}

} // namespace

void statusline(const std::string& text) {
  std::lock_guard<std::mutex> lock(outmu());
  std::cout << text << std::endl;
}

bool traceenabled() {
  static const bool ENABLED = [] {
    const char* raw = std::getenv("MP_TRACE");
    return raw && *raw && std::string(raw) != "0";
  }();
  return ENABLED;
}

void tracejson(const nlohmann::json& line) {
  if (!traceenabled()) {
    return;
  }
  std::lock_guard<std::mutex> lock(outmu());
  std::cerr << line.dump() << std::endl;
}

} // namespace mediapipe

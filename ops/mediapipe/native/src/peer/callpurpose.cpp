#include "peer/callpurpose.h"

namespace mediapipe {

std::string callpurpose(const nlohmann::json& metadata) {
  const nlohmann::json meta =
      metadata.is_object() ? metadata : nlohmann::json::object();
  const std::string purpose =
      meta.contains("purpose") && meta["purpose"].is_string()
          ? meta["purpose"].get<std::string>()
          : "";
  const std::string kind = meta.contains("kind") && meta["kind"].is_string()
                               ? meta["kind"].get<std::string>()
                               : "";
  if (purpose == CALL_PURPOSE_BROADCAST) {
    return CALL_PURPOSE_BROADCAST;
  }
  if (purpose == CALL_PURPOSE_BOARDTV || kind == "mediaqueue") {
    return CALL_PURPOSE_BOARDTV;
  }
  return "";
}

} // namespace mediapipe

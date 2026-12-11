#include <doctest/doctest.h>

#include <nlohmann/json.hpp>

#include "peer/callpurpose.h"

using nlohmann::json;

TEST_CASE("callpurpose rejects an offer with no purpose") {
  CHECK(mediapipe::callpurpose(json::object()).empty());
  CHECK(mediapipe::callpurpose(json(nullptr)).empty());
  CHECK(mediapipe::callpurpose(json{{"kind", "other"}}).empty());
  CHECK(mediapipe::callpurpose(json{{"purpose", "nope"}}).empty());
}

TEST_CASE("callpurpose keeps boardtv, broadcast, and legacy mediaqueue") {
  CHECK(mediapipe::callpurpose(json{{"purpose", "boardtv"}}) ==
        mediapipe::CALL_PURPOSE_BOARDTV);
  CHECK(mediapipe::callpurpose(
            json{{"purpose", "boardtv"}, {"kind", "mediaqueue"}}) ==
        mediapipe::CALL_PURPOSE_BOARDTV);
  CHECK(mediapipe::callpurpose(json{{"kind", "mediaqueue"}}) ==
        mediapipe::CALL_PURPOSE_BOARDTV);
  CHECK(mediapipe::callpurpose(json{{"purpose", "broadcast"}}) ==
        mediapipe::CALL_PURPOSE_BROADCAST);
  CHECK(mediapipe::callpurpose(
            json{{"purpose", "broadcast"}, {"kind", "mediaqueue"}}) ==
        mediapipe::CALL_PURPOSE_BROADCAST);
}

#include <doctest/doctest.h>

#include <filesystem>
#include <stdexcept>

#include "goldens.h"
#include "store/destinations.h"
#include "store/diskfile.h"
#include "store/queue.h"
#include "store/settings.h"

using nlohmann::json;

TEST_CASE("store defaults match TS goldens") {
  CHECK(mediapipe::msdestinationsdefault() ==
        goldens().at("defaults").at("destinations"));
  CHECK(mediapipe::mqqueuedefault() == goldens().at("defaults").at("queue"));
}

TEST_CASE("msdestinationsanitize matches TS goldens") {
  for (const auto& item : goldens().at("destinations")) {
    CAPTURE(item.at("input").dump());
    const json sanitized = mediapipe::msdestinationsanitize(item.at("input"));
    CHECK(sanitized == item.at("result"));
    CHECK(mediapipe::msdestinationspublic(sanitized) == item.at("public"));
  }
}

TEST_CASE("mqqueueparsedisk matches TS goldens") {
  for (const auto& item : goldens().at("queue")) {
    CAPTURE(item.at("input").dump());
    CHECK(mediapipe::mqqueueparsedisk(item.at("input")) == item.at("result"));
  }
  CHECK_THROWS_AS(mediapipe::mqqueueparsedisk(json(nullptr)),
                  std::runtime_error);
  CHECK_THROWS_AS(mediapipe::mqqueueparsedisk(json("x")), std::runtime_error);
}

TEST_CASE("disk round-trip: ENOENT defaults, malformed throws") {
  const auto dir = std::filesystem::temp_directory_path() / "mpnative-store";
  std::filesystem::remove_all(dir);
  const std::string dests = (dir / "destinations.json").string();
  const std::string queue = (dir / "queue.json").string();

  CHECK(mediapipe::readdestinations(dests) ==
        mediapipe::msdestinationsdefault());
  CHECK(mediapipe::readmediaqueue(queue) == mediapipe::mqqueuedefault());

  mediapipe::writemediaqueue(queue, json{{"urls", {"u"}}, {"limit", 3}});
  CHECK(mediapipe::readmediaqueue(queue).at("limit") == 3);

  mediapipe::writetextfile(dests, "{not json");
  CHECK_THROWS(mediapipe::readdestinations(dests));
  std::filesystem::remove_all(dir);
}

TEST_CASE("settings cookies browser") {
  using mediapipe::CookiesPlatform;
  const auto pick = [](CookiesPlatform p, const json& raw) {
    return mediapipe::settingssanitize(p, raw).at("cookiesbrowser");
  };
  CHECK(pick(CookiesPlatform::WIN, json::object()) == "firefox");
  CHECK(pick(CookiesPlatform::MAC, json::object()) == "chrome");
  CHECK(pick(CookiesPlatform::MAC, {{"cookiesbrowser", ""}}) == "");
  CHECK(pick(CookiesPlatform::MAC, {{"cookiesbrowser", " Safari "}}) ==
        "safari");
  CHECK(pick(CookiesPlatform::WIN, {{"cookiesbrowser", "chrome"}}) ==
        "firefox");

  const auto dir = std::filesystem::temp_directory_path() / "mpnative-settings";
  std::filesystem::remove_all(dir);
  const std::string file = (dir / "settings.json").string();
  CHECK_THROWS(mediapipe::writesettings(CookiesPlatform::WIN, file,
                                        {{"cookiesbrowser", "safari"}}));
  mediapipe::writesettings(CookiesPlatform::OTHER, file,
                           {{"cookiesbrowser", "firefox"}});
  CHECK(mediapipe::readsettings(CookiesPlatform::OTHER, file)
            .at("cookiesbrowser") == "firefox");
  std::filesystem::remove_all(dir);
}

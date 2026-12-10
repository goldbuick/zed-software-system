#include <doctest/doctest.h>

#include <filesystem>

#include "goldens.h"
#include "store/peerid.h"

using mediapipe::createinfohash;

TEST_CASE("createinfohash matches TS goldens") {
  const auto& cases = goldens().at("peerid");
  REQUIRE(cases.size() >= 10);
  for (const auto& item : cases) {
    const std::string seed = item.at("seed").get<std::string>();
    CAPTURE(seed);
    CHECK(createinfohash(seed) == item.at("hash").get<std::string>());
  }
}

TEST_CASE("withmpprefix") {
  CHECK(mediapipe::withmpprefix("  abc ") == "mp_abc");
  CHECK(mediapipe::withmpprefix("MP_abc") == "MP_abc");
  CHECK(mediapipe::withmpprefix("   ").empty());
}

TEST_CASE("resolvemediapipepeerid sticky seed + override") {
  const auto dir = std::filesystem::temp_directory_path() / "mpnative-peerid";
  std::filesystem::remove_all(dir);
  const std::string file = (dir / "nested" / "mp-netid").string();

  const auto first = mediapipe::resolvemediapipepeerid(file, "");
  CHECK(first.seed.size() == 36);
  CHECK(first.peerid == "mp_" + createinfohash(first.seed));
  CHECK(mediapipe::readmpnetid(file) == first.seed);

  const auto again = mediapipe::resolvemediapipepeerid(file, "");
  CHECK(again.peerid == first.peerid);

  const auto forced = mediapipe::resolvemediapipepeerid(file, " host1 ");
  CHECK(forced.seed.empty());
  CHECK(forced.peerid == "mp_host1");
  std::filesystem::remove_all(dir);
}

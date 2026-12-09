#include <doctest/doctest.h>

#include "goldens.h"
#include "store/urlnormalize.h"

TEST_CASE("url predicates + queue normalize match TS goldens") {
  const auto& cases = goldens().at("urlnormalize").at("urlcases");
  REQUIRE(cases.size() >= 20);
  for (const auto& item : cases) {
    const std::string input = item.at("input").get<std::string>();
    CAPTURE(input);
    CHECK(mediapipe::mqismusicyoutubeurl(input) ==
          item.at("music").get<bool>());
    CHECK(mediapipe::mqurlwantscookies(input) ==
          item.at("cookies").get<bool>());
    CHECK(mediapipe::mqurlhasdiscretemediaid(input) ==
          item.at("discrete").get<bool>());
    CHECK(mediapipe::mqurlisplaylistcontainer(input) ==
          item.at("playlist").get<bool>());
    CHECK(mediapipe::mqqueuenormalizeurl(input) ==
          item.at("normalized").get<std::string>());
  }
}

TEST_CASE("mqplaylistentryurl matches TS goldens") {
  for (const auto& item : goldens().at("urlnormalize").at("entrycases")) {
    const auto& args = item.at("args");
    CAPTURE(args.dump());
    CHECK(mediapipe::mqplaylistentryurl(
              args.at(0).get<std::string>(), args.at(1).get<std::string>(),
              args.at(2).get<std::string>(), args.at(3).get<std::string>()) ==
          item.at("result").get<std::string>());
  }
}

TEST_CASE("mqparseplaylistflatstdout matches TS goldens") {
  const auto& flat = goldens().at("urlnormalize").at("flat");
  const auto entries = mediapipe::mqparseplaylistflatstdout(
      flat.at("stdout").get<std::string>(),
      flat.at("playlisturl").get<std::string>());
  const auto& expected = flat.at("result");
  REQUIRE(entries.size() == expected.size());
  for (size_t i = 0; i < entries.size(); ++i) {
    CAPTURE(i);
    CHECK(entries[i].id == expected[i].at("id").get<std::string>());
    CHECK(entries[i].url == expected[i].at("url").get<std::string>());
    CHECK(entries[i].title == expected[i].at("title").get<std::string>());
    CHECK(entries[i].durationsec ==
          expected[i].at("durationsec").get<double>());
  }
}

TEST_CASE("mqparseprobebatchstdout matches TS goldens") {
  const auto& probe = goldens().at("urlnormalize").at("probe");
  const auto lines =
      mediapipe::mqparseprobebatchstdout(probe.at("stdout").get<std::string>());
  const auto& expected = probe.at("result");
  REQUIRE(lines.size() == expected.size());
  for (size_t i = 0; i < lines.size(); ++i) {
    CAPTURE(i);
    CHECK(lines[i].id == expected[i].at("id").get<std::string>());
    CHECK(lines[i].url == expected[i].at("url").get<std::string>());
    CHECK(lines[i].title == expected[i].at("title").get<std::string>());
    CHECK(lines[i].durationsec == expected[i].at("durationsec").get<double>());
    CHECK(lines[i].width == expected[i].at("width").get<double>());
    CHECK(lines[i].height == expected[i].at("height").get<double>());
    CHECK(lines[i].vbrkbps == expected[i].at("vbrkbps").get<double>());
  }
}

TEST_CASE("jstrim covers unicode whitespace") {
  CHECK(mediapipe::jstrim("\xc2\xa0 a b \xe3\x80\x80\xef\xbb\xbf") == "a b");
  CHECK(mediapipe::jstrim("\xe2\x80\xa8\t\r\n").empty());
  CHECK(mediapipe::jstrim("caf\xc3\xa9") == "caf\xc3\xa9");
}

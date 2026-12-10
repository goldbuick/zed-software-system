#include <doctest/doctest.h>

#include <algorithm>
#include <iterator>

#include "fetch/ytdlpargs.h"
#include "goldens.h"

namespace {

mediapipe::YtdlpCtx ctxfromjson(const nlohmann::json& item) {
  mediapipe::YtdlpCtx ctx;
  ctx.ytdlp = item.at("ytdlp").get<std::string>();
  ctx.jspath = item.at("jspath").get<std::string>();
  ctx.ytdlphome = item.at("ytdlphome").get<std::string>();
  ctx.ffdir = item.at("ffdir").get<std::string>();
  ctx.cachedir = item.at("cachedir").get<std::string>();
  ctx.attempt = item.at("attempt").get<int>();
  ctx.cookiesbrowser = item.at("cookiesbrowser").get<std::string>();
  ctx.url = item.at("url").get<std::string>();
  ctx.allowlong = item.at("allowlong").get<bool>();
  return ctx;
}

} // namespace

TEST_CASE("ytdlpformattriesforurl matches TS goldens") {
  for (const auto& item : goldens().at("download").at("tries")) {
    const std::string url = item.at("url").get<std::string>();
    const bool audioonly = item.at("audioonly").get<bool>();
    CAPTURE(url);
    CAPTURE(audioonly);
    std::vector<std::string> labels;
    for (const auto& entry :
         mediapipe::ytdlpformattriesforurl(url, audioonly)) {
      labels.push_back(entry.label);
    }
    CHECK(labels == item.at("labels").get<std::vector<std::string>>());
  }
}

TEST_CASE("yt-dlp arg builders match TS goldens") {
  for (const auto& item : goldens().at("download").at("args")) {
    const auto ctx = ctxfromjson(item.at("ctx"));
    CAPTURE(ctx.url);
    const auto tries = mediapipe::ytdlpformattriesforurl(ctx.url, false);
    const auto& expected = item.at("download");
    REQUIRE(tries.size() == expected.size());
    for (size_t i = 0; i < tries.size(); ++i) {
      CHECK(mediapipe::buildytdlpargs(ctx, tries[i]) ==
            expected[i].get<std::vector<std::string>>());
    }
    CHECK(mediapipe::buildytdlpprobeargs(ctx) ==
          item.at("probe").get<std::vector<std::string>>());
    CHECK(mediapipe::buildytdlpprobebatchargs(
              ctx, item.at("batchcount").get<double>()) ==
          item.at("batch").get<std::vector<std::string>>());
    CHECK(mediapipe::buildytdlpplaylistargs(ctx) ==
          item.at("playlist").get<std::vector<std::string>>());
  }
}

TEST_CASE("cookie file replaces a live browser read") {
  mediapipe::YtdlpCtx ctx;
  ctx.jspath = "deno:/deno";
  ctx.ffdir = "/ff";
  ctx.attempt = 1;
  ctx.cookiesbrowser = "chrome";
  ctx.url = "https://www.youtube.com/watch?v=abcdefghijk";
  auto live = mediapipe::buildytdlpprobeargs(ctx);
  CHECK(std::find(live.begin(), live.end(), "--cookies-from-browser") !=
        live.end());
  ctx.cookiesfile = "/tmp/mq-cookies.txt";
  auto snapshot = mediapipe::buildytdlpprobeargs(ctx);
  CHECK(std::find(snapshot.begin(), snapshot.end(), "--cookies-from-browser") ==
        snapshot.end());
  const auto cookies = std::find(snapshot.begin(), snapshot.end(), "--cookies");
  REQUIRE(cookies != snapshot.end());
  REQUIRE(std::next(cookies) != snapshot.end());
  CHECK(*std::next(cookies) == "/tmp/mq-cookies.txt");

  const auto exported = mediapipe::buildytdlpcookieexportargs(
      ctx.jspath, "chrome", "/tmp/mq-cookies.txt.part");
  CHECK(std::find(exported.begin(), exported.end(), "--cookies-from-browser") !=
        exported.end());
  CHECK(std::find(exported.begin(), exported.end(),
                  "/tmp/mq-cookies.txt.part") != exported.end());
}

TEST_CASE("download pure helpers match TS goldens") {
  const auto& download = goldens().at("download");
  for (const auto& item : download.at("staticframe")) {
    const auto& args = item.at("args");
    CAPTURE(args.dump());
    CHECK(mediapipe::isstaticframevideo(
              args.at(0).get<double>(), args.at(1).get<double>(),
              args.at(2).get<double>()) == item.at("result").get<bool>());
  }
  for (const auto& item : download.at("files")) {
    const std::string name = item.at("name").get<std::string>();
    CAPTURE(name);
    CHECK(mediapipe::ismqmediafile(name) == item.at("media").get<bool>());
    CHECK(mediapipe::ismqartworkfile(name) == item.at("artwork").get<bool>());
  }
  for (const auto& item : download.at("timeouts")) {
    CHECK(mediapipe::probebatchtimeoutms(item.at("count").get<double>()) ==
          item.at("ms").get<double>());
  }
  for (const auto& item : download.at("errors")) {
    const std::string stderrtext = item.at("stderr").get<std::string>();
    const auto& code = item.at("code");
    CAPTURE(stderrtext);
    CHECK(mediapipe::probeerrormessage(stderrtext,
                                       code.is_null() ? -1 : code.get<int>()) ==
          item.at("result").get<std::string>());
  }
}

TEST_CASE("probeerrormessage truncates on UTF-16 units") {
  const std::string snow = "\xe2\x98\x83";
  std::string many;
  for (int i = 0; i < 100; ++i) {
    many += snow;
  }
  std::string expected;
  for (int i = 0; i < 87; ++i) {
    expected += snow;
  }
  CHECK(mediapipe::probeerrormessage("ERROR: " + many, 1) == expected + "...");
}

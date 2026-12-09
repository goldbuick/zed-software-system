#include <doctest/doctest.h>

#include "egress/rtmpargs.h"
#include "egress/twitchv3.h"
#include "goldens.h"

TEST_CASE("buildrtmpegressargs matches TS goldens") {
  for (const auto& item : goldens().at("rtmpargs")) {
    const auto& o = item.at("opts");
    mediapipe::RtmpArgOpts opts;
    opts.width = o.at("width").get<double>();
    opts.height = o.at("height").get<double>();
    opts.fps = o.at("fps").get<double>();
    opts.bitratek = o.at("bitratek").get<double>();
    opts.livepcmurl = o.at("livepcmurl").get<std::string>();
    opts.vodpcmurl = o.value("vodpcmurl", "");
    opts.dest = o.at("dest").get<std::string>();
    CHECK(nlohmann::json(mediapipe::buildrtmpegressargs(opts)) ==
          item.at("args"));
  }
}

TEST_CASE("parsetwitchv3config matches TS goldens") {
  for (const auto& item : goldens().at("twitchv3")) {
    CAPTURE(item.at("name").get<std::string>());
    const auto parsed = mediapipe::parsetwitchv3config(
        item.at("json"), item.at("vodtrackaudio").get<bool>());
    const auto& want = item.at("result");
    CHECK(parsed.url == want.at("url").get<std::string>());
    CHECK(parsed.enhanced == want.at("enhanced").get<bool>());
    CHECK(parsed.error == want.value("error", ""));
  }
}

TEST_CASE("picktwitchpublishurl matches TS goldens") {
  for (const auto& item : goldens().at("pick")) {
    const auto& n = item.at("negotiated");
    mediapipe::TwitchNegotiated negotiated;
    negotiated.url = n.at("url").get<std::string>();
    negotiated.enhanced = n.at("enhanced").get<bool>();
    const auto pick = mediapipe::picktwitchpublishurl(
        item.at("streamkey").get<std::string>(), negotiated,
        item.at("dualaudio").get<bool>(), item.at("enhanced").get<bool>());
    const auto& want = item.at("result");
    CHECK(pick.url == want.at("url").get<std::string>());
    CHECK(pick.usedual == want.at("useDual").get<bool>());
    CHECK(pick.error == want.value("error", ""));
  }
}

TEST_CASE("maskingesturl + encodeuricomponent") {
  CHECK(mediapipe::maskingesturl("rtmp://x/app/v1_k?clientConfigId=c") ==
        "rtmp://x/app/***?clientConfigId=c");
  CHECK(mediapipe::encodeuricomponent("a b/c?\xC3\xA9") ==
        "a%20b%2Fc%3F%C3%A9");
  CHECK(mediapipe::encodeuricomponent("A-_.!~*'()") == "A-_.!~*'()");
}

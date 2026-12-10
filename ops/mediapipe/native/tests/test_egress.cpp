#include <doctest/doctest.h>

#include "egress/egressplan.h"
#include "egress/rtmpargs.h"
#include "egress/twitchv3.h"
#include "goldens.h"
#include "store/jsvalue.h"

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

TEST_CASE("buildtwitchv3configbody matches TS goldens") {
  for (const auto& item : goldens().at("twitchv3body")) {
    const auto& o = item.at("opts");
    const auto& want = item.at("body");
    mediapipe::TwitchNegotiateOpts opts;
    opts.streamkey = o.at("streamkey").get<std::string>();
    opts.width = o.at("width").get<double>();
    opts.height = o.at("height").get<double>();
    opts.fps = o.at("fps").get<double>();
    opts.bitratek = o.at("bitratek").get<double>();
    opts.vodtrackaudio = o.at("vodtrackaudio").get<bool>();
    if (o.contains("gpu")) {
      const auto& g = o.at("gpu");
      mediapipe::TwitchGpuInfo gpu;
      gpu.name = g.value("name", "");
      gpu.vendorid = g.value("vendorid", 0.0);
      gpu.deviceid = g.value("deviceid", 0.0);
      gpu.driverversion = g.value("driverversion", "");
      gpu.dedicatedvideomemory = g.value("dedicatedvideomemory", 0.0);
      gpu.sharedsystemmemory = g.value("sharedsystemmemory", 0.0);
      opts.gpu = gpu;
    }
    // Host caps are platform reads; the golden pins their assembly only.
    const auto& caps = want.at("capabilities");
    mediapipe::TwitchHostCaps host;
    host.cpu = caps.at("cpu");
    host.system = caps.at("system");
    host.freememory = caps.at("memory").at("free").get<double>();
    host.totalmemory = caps.at("memory").at("total").get<double>();
    // Compare serialized text: json == treats 1280.0 and 1280 as equal.
    CHECK(mediapipe::buildtwitchv3configbody(
              opts, host, item.at("starttime").get<std::string>())
              .dump() == want.dump());
  }
}

TEST_CASE("jsjsonnumbers matches JSON.stringify number form") {
  using nlohmann::json;
  const json in = {
      {"a", 1280.0}, {"b", 1.5}, {"c", {-0.0, 2.0, "x"}}, {"d", 1e300}};
  CHECK(mediapipe::jsjsonnumbers(in).dump() ==
        R"({"a":1280,"b":1.5,"c":[0,2,"x"],"d":1e+300})");
}

TEST_CASE("maskingesturl + encodeuricomponent") {
  CHECK(mediapipe::maskingesturl("rtmp://x/app/v1_k?clientConfigId=c") ==
        "rtmp://x/app/***?clientConfigId=c");
  CHECK(mediapipe::encodeuricomponent("a b/c?\xC3\xA9") ==
        "a%20b%2Fc%3F%C3%A9");
  CHECK(mediapipe::encodeuricomponent("A-_.!~*'()") == "A-_.!~*'()");
}

TEST_CASE("joinrtmpurl matches rtmpegress.ts") {
  using mediapipe::joinrtmpurl;
  CHECK(joinrtmpurl("rtmp://a.rtmp.youtube.com/live2/", "key") ==
        "rtmp://a.rtmp.youtube.com/live2/key");
  CHECK(joinrtmpurl("rtmp://host/app//", " key ") == "rtmp://host/app/key");
  CHECK(joinrtmpurl("rtmp://host/app?x=1", "key") == "rtmp://host/app?x=1&key");
  CHECK(joinrtmpurl("rtmp://host/app/", "  ") == "rtmp://host/app");
}

TEST_CASE("planegress picks one destination and clamps encode") {
  using nlohmann::json;
  const json twitch = {{"id", "twitch"},        {"kind", "twitch"},
                       {"label", "Twitch"},     {"rtmpurl", ""},
                       {"streamkey", "live_x"}, {"enabled", true}};
  const json youtube = {
      {"id", "youtube"},    {"kind", "youtube"},
      {"label", "YouTube"}, {"rtmpurl", "rtmp://a.rtmp.youtube.com/live2"},
      {"streamkey", "yt"},  {"enabled", true}};
  json disk = {
      {"destinations", json::array({twitch})},
      {"encode", {{"fps", 99}, {"bitratek", 100}, {"enhanced", true}}}};

  auto plan = mediapipe::planegress(disk, 1280, 720, true);
  CHECK(plan.error.empty());
  CHECK(plan.twitch);
  CHECK(plan.wantdual);
  CHECK(plan.fps == 60);
  CHECK(plan.bitratek == 500);
  CHECK(plan.width == 1280);
  CHECK(plan.height == 720);

  disk["encode"]["enhanced"] = false;
  CHECK_FALSE(mediapipe::planegress(disk, 1281, 721, true).wantdual);
  CHECK(mediapipe::planegress(disk, 1281, 721, true).width == 1280);

  disk["destinations"] = json::array({youtube});
  plan = mediapipe::planegress(disk, 1280, 720, true);
  CHECK(plan.error.empty());
  CHECK_FALSE(plan.wantdual);
  CHECK(plan.dest == "rtmp://a.rtmp.youtube.com/live2/yt");

  disk["destinations"] = json::array({twitch, youtube});
  CHECK(mediapipe::planegress(disk, 1280, 720, true).error ==
        "multiple destinations enabled; set one dest");

  disk["destinations"] = json::array();
  CHECK(mediapipe::planegress(disk, 1280, 720, true).error ==
        "no enabled destinations with stream keys");

  json norurl = youtube;
  norurl["rtmpurl"] = "";
  disk["destinations"] = json::array({norurl});
  CHECK(mediapipe::planegress(disk, 1280, 720, true).error ==
        "youtube: missing rtmp url");
}

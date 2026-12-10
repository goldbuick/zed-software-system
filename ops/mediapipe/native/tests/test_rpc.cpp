#include <doctest/doctest.h>

#include <filesystem>
#include <map>
#include <sstream>

#include "rpc/rpc.h"
#include "store/peerid.h"

using nlohmann::json;

namespace {

mediapipe::RpcContext tempcontext(const std::filesystem::path& dir) {
  mediapipe::RpcContext ctx;
  ctx.mpnetidfile = (dir / "mp-netid").string();
  ctx.destinationsfile = (dir / "destinations.json").string();
  ctx.queuefile = (dir / "queue.json").string();
  ctx.settingsfile = (dir / "settings.json").string();
  ctx.platform = mediapipe::CookiesPlatform::MAC;
  ctx.resourceroot = (dir / "resources").string();
  ctx.cachedir = (dir / "cache").string();
  return ctx;
}

} // namespace

TEST_CASE("rpcserve answers one line per request") {
  const auto dir = std::filesystem::temp_directory_path() / "mpnative-rpc";
  std::filesystem::remove_all(dir);
  const auto ctx = tempcontext(dir);

  std::istringstream in(
      "{\"id\":1,\"method\":\"resolve_mp_peer_id\",\"args\":{}}\n"
      "\n"
      "{\"id\":2,\"method\":\"resolve_mp_peer_id\",\"args\":{"
      "\"overridepeerid\":"
      "\"x\"}}\n"
      "{\"id\":3,\"method\":\"nope\"}\n"
      "not json\n"
      "{\"id\":4,\"method\":\"write_settings\",\"args\":{\"cookiesbrowser\":"
      "\"safari\"}}\n"
      "{\"id\":5,\"method\":\"read_settings\"}\n"
      "{\"id\":6,\"method\":\"build_rtmp_args\",\"args\":{\"width\":1280}}\n"
      "{\"id\":7,\"method\":\"read_download_status\"}\n"
      "{\"id\":8,\"method\":\"probe_media_meta\",\"args\":{\"url\":\" \"}}\n"
      "{\"id\":9,\"method\":\"set_cookies_browser\",\"args\":{\"browser\":"
      "\"Netscape\"}}\n");
  std::ostringstream out;
  mediapipe::rpcserve(ctx, in, out);

  std::istringstream lines(out.str());
  std::string line;
  std::map<int, json> byid;
  std::vector<json> noid;
  while (std::getline(lines, line)) {
    const json response = json::parse(line);
    if (response["id"].is_number()) {
      byid[response["id"].get<int>()] = response;
    } else {
      noid.push_back(response);
    }
  }
  REQUIRE(byid.size() == 9);
  REQUIRE(noid.size() == 1);

  const std::string seed = mediapipe::readmpnetid(ctx.mpnetidfile);
  CHECK(byid[1]["ok"] == true);
  CHECK(byid[1]["result"]["peerid"] == "mp_" + mediapipe::createinfohash(seed));
  CHECK(byid[2]["result"]["peerid"] == "mp_x");
  CHECK(byid[3]["ok"] == false);
  CHECK(byid[3]["error"] == "unknown method nope");
  CHECK(noid[0]["ok"] == false);
  CHECK(byid[4]["result"]["cookiesbrowser"] == "safari");
  CHECK(byid[5]["result"]["cookiesbrowser"] == "safari");
  CHECK(byid[6]["ok"] == false);
  CHECK(byid[7]["result"]["download"]["phase"] == "idle");
  CHECK(byid[7]["result"]["download"]["cacheBytes"] == 0);
  CHECK(byid[7]["result"]["prep"]["phase"] == "idle");
  CHECK(byid[7]["result"]["cookiesBrowser"] == "");
  CHECK(byid[8]["result"]["failed"] == true);
  CHECK(byid[8]["result"]["error"] == "url required");
  CHECK(byid[9]["result"] == "");
  std::filesystem::remove_all(dir);
}

TEST_CASE("rpc env peer id applies when no override") {
  const auto dir = std::filesystem::temp_directory_path() / "mpnative-rpcenv";
  std::filesystem::remove_all(dir);
  auto ctx = tempcontext(dir);
  ctx.envpeerid = "envhost";
  const json res =
      mediapipe::rpchandle(ctx, {{"id", 1}, {"method", "resolve_mp_peer_id"}});
  CHECK(res["result"]["peerid"] == "mp_envhost");
  std::filesystem::remove_all(dir);
}

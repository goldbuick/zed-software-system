#include <atomic>
#include <csignal>
#include <cstdlib>
#include <exception>
#include <filesystem>
#include <iostream>
#include <string>

#include <CLI/CLI.hpp>

#include "paths.h"
#include "rpc/rpc.h"
#include "store/jsvalue.h"
#include "store/userdatalock.h"

#ifdef MEDIAPIPE_MEDIA
#include "app/mediaapp.h"
#include "peer/loop.h"
#include "statuslog.h"
#endif

namespace {

#ifdef MEDIAPIPE_MEDIA
std::atomic<bool> STOP_REQUESTED{false};

void onstopsignal(int) { STOP_REQUESTED = true; }

std::string envfirst(const char* primary, const char* legacy = nullptr) {
  const char* value = std::getenv(primary);
  if ((!value || !*value) && legacy) {
    value = std::getenv(legacy);
  }
  return value ? mediapipe::trim(value) : "";
}

const int STOP_POLL_MS = 200;

void pollstop(mediapipe::Loop& loop, mediapipe::MediaApp& app) {
  loop.after(STOP_POLL_MS, [&loop, &app]() {
    if (STOP_REQUESTED) {
      app.shutdown();
      loop.stop();
      return;
    }
    pollstop(loop, app);
  });
}

int runheadless(const mediapipe::RpcContext& ctx, const std::string& font,
                const std::string& presets) {
  mediapipe::MediaAppConfig config;
  config.ctx = ctx;
  config.fontpath = font;
  config.presetsdir = presets;
  config.peeridfile = envfirst("MP_PEER_ID_FILE", "MQ_PEER_ID_FILE");
  config.statusfile = envfirst("MQ_STATUS_TEXT_FILE");
  config.devplaybackpath = envfirst("MQ_DEV_PLAYBACK_PATH");
  config.envcookies = mediapipe::jsasciilower(envfirst("MQ_COOKIES_BROWSER"));

  std::signal(SIGINT, onstopsignal);
  std::signal(SIGTERM, onstopsignal);
  mediapipe::Loop loop;
  mediapipe::MediaApp app(loop, config);
  int exitcode = 0;
  loop.post([&]() {
    try {
      app.boot();
    } catch (const std::exception& err) {
      mediapipe::statusline(std::string("mediapipe boot failed: ") +
                            err.what());
      exitcode = 1;
      app.shutdown();
      loop.stop();
    }
  });
  pollstop(loop, app);
  loop.run();
  app.shutdown();
  return exitcode ? exitcode : app.exitcode();
}
#endif

} // namespace

int main(int argc, char** argv) {
  CLI::App app{"Zed Cafe Mediapipe native helper"};
  bool rpc = false;
  std::string userdata;
  std::string resources;
  std::string cache;
  std::string font;
  std::string presets;
  app.add_flag("--rpc", rpc, "Serve JSON-lines RPC on stdin/stdout");
  app.add_option("--userdata", userdata,
                 "State dir (default: platform userData for " +
                     std::string(mediapipe::APP_NAME) + ")");
  app.add_option("--resources", resources,
                 "Vendor sidecars + assets dir (default: executable dir)");
  app.add_option("--cache", cache,
                 "Media download cache (default: platform cache/mediapipe)");
  app.add_option(
      "--font", font,
      "Board TV HUD font (default: <resources>/fonts/IBMEGA8x14.ttf; Noto "
      "fallbacks load from the same dir)");
  app.add_option("--presets", presets,
                 "Milkdrop .milk presets dir (default: <resources>/presets)");
  CLI11_PARSE(app, argc, argv);

  try {
    // Sidecars (yt-dlp, ffmpeg) run with cwd set to the cache dir.
    for (std::string* path : {&userdata, &resources, &cache, &font, &presets}) {
      if (!path->empty()) {
        *path = std::filesystem::absolute(*path).lexically_normal().string();
      }
    }
    if (userdata.empty()) {
      userdata = mediapipe::defaultuserdatadir();
    }
    if (cache.empty()) {
      cache = mediapipe::defaultcachedir();
    }
    mediapipe::RpcContext ctx = mediapipe::rpccontextfromenv(userdata);
    ctx.resourceroot = resources;
    ctx.cachedir = cache;
    if (rpc) {
      std::ios::sync_with_stdio(false);
      mediapipe::rpcserve(ctx, std::cin, std::cout);
      return 0;
    }
#ifdef MEDIAPIPE_MEDIA
    if (ctx.resourceroot.empty()) {
      ctx.resourceroot = mediapipe::executabledir();
    }
    if (font.empty()) {
      font = mediapipe::joinpath(mediapipe::joinpath(ctx.resourceroot, "fonts"),
                                 "IBMEGA8x14.ttf");
    }
    if (presets.empty()) {
      presets = mediapipe::joinpath(ctx.resourceroot, "presets");
    }
    const auto lock = mediapipe::UserdataLock::acquire(userdata);
    return runheadless(ctx, font, presets);
#else
    std::cerr << "mediapipe: built without the media feature; only --rpc"
              << std::endl;
    return 2;
#endif
  } catch (const std::exception& err) {
    std::cerr << "mediapipe: " << err.what() << std::endl;
    return 1;
  }
}

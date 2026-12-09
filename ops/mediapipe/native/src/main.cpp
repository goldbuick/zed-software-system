#include <exception>
#include <iostream>
#include <string>

#include <CLI/CLI.hpp>

#include "paths.h"
#include "rpc/rpc.h"

int main(int argc, char** argv) {
  CLI::App app{"Zed Cafe Mediapipe native helper"};
  bool rpc = false;
  std::string userdata;
  std::string resources;
  std::string cache;
  app.add_flag("--rpc", rpc, "Serve JSON-lines RPC on stdin/stdout");
  app.add_option("--userdata", userdata,
                 "State dir (default: platform userData for " +
                     std::string(mediapipe::APP_NAME) + ")");
  app.add_option("--resources", resources, "Vendor sidecars + assets dir");
  app.add_option("--cache", cache,
                 "Media download cache (default: platform cache/mediapipe)");
  CLI11_PARSE(app, argc, argv);

  try {
    if (userdata.empty()) {
      userdata = mediapipe::defaultuserdatadir();
    }
    if (cache.empty()) {
      cache = mediapipe::defaultcachedir();
    }
    if (!rpc) {
      std::cerr << "mediapipe: only --rpc mode is implemented" << std::endl;
      return 2;
    }
    std::ios::sync_with_stdio(false);
    mediapipe::RpcContext ctx = mediapipe::rpccontextfromenv(userdata);
    ctx.resourceroot = resources;
    ctx.cachedir = cache;
    mediapipe::rpcserve(ctx, std::cin, std::cout);
    return 0;
  } catch (const std::exception& err) {
    std::cerr << "mediapipe: " << err.what() << std::endl;
    return 1;
  }
}

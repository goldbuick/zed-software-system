#pragma once

#include <iosfwd>
#include <string>

#include <nlohmann/json.hpp>

#include "store/settings.h"

namespace mediapipe {

struct RpcContext {
  std::string mpnetidfile;
  std::string destinationsfile;
  std::string queuefile;
  std::string settingsfile;
  // MP_PEER_ID / MQ_PEER_ID / MS_PEER_ID, already trimmed.
  std::string envpeerid;
  CookiesPlatform platform = CookiesPlatform::OTHER;
  // Sidecar root (bin/ or vendor/<platform>/) and media download cache.
  std::string resourceroot;
  std::string cachedir;
};

// MQ_* / MP_* env overrides applied over the userdata defaults.
RpcContext rpccontextfromenv(const std::string& userdata);

// Store / egress methods, one request object -> one response object:
//   {"id":1,"method":"read_destinations","args":{}}
//   {"id":1,"ok":true,"result":{...}} | {"id":1,"ok":false,"error":"..."}
nlohmann::json rpchandle(const RpcContext& ctx, const nlohmann::json& request);

// Reads JSON lines until EOF. Adds the download methods on top of rpchandle;
// slow ones answer from worker threads, so responses can arrive out of order.
// DownloadManager pushes unsolicited {"event":"mq-...","payload":{...}} lines.
void rpcserve(const RpcContext& ctx, std::istream& in, std::ostream& out);

} // namespace mediapipe

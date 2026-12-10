#include "rpc/rpc.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdlib>
#include <functional>
#include <istream>
#include <map>
#include <mutex>
#include <ostream>
#include <stdexcept>
#include <thread>
#include <vector>

#include "egress/rtmpargs.h"
#include "fetch/downloadmanager.h"
#include "egress/twitchv3.h"
#include "paths.h"
#include "store/destinations.h"
#include "store/jsvalue.h"
#include "store/peerid.h"
#include "store/queue.h"

namespace mediapipe {

namespace {

using json = nlohmann::json;
using RpcMethod = std::function<json(const RpcContext&, const json&)>;

std::string envtrim(const char* name) {
  const char* value = std::getenv(name);
  return value ? trim(value) : "";
}

std::string argstring(const json& args, const char* key) {
  const json* value = jsget(args, key);
  return jstruthy(value) ? jsstring(*value) : "";
}

bool argtrue(const json& args, const char* key) {
  const json* value = jsget(args, key);
  return value && value->is_boolean() && value->get<bool>();
}

double argnumber(const json& args, const char* key) {
  const json* value = jsget(args, key);
  if (!value || !value->is_number()) {
    throw std::runtime_error(std::string(key) + " must be a number");
  }
  return value->get<double>();
}

const json& argobject(const json& args, const char* key) {
  const json* value = jsget(args, key);
  if (!value || !value->is_object()) {
    throw std::runtime_error(std::string(key) + " must be an object");
  }
  return *value;
}

json resolvempeerid(const RpcContext& ctx, const json& args) {
  std::string forced = trim(argstring(args, "overridepeerid"));
  if (forced.empty()) {
    forced = ctx.envpeerid;
  }
  const PeerId peer = resolvemediapipepeerid(ctx.mpnetidfile, forced);
  return {{"seed", peer.seed}, {"peerid", peer.peerid}};
}

json buildrtmpargs(const RpcContext&, const json& args) {
  RtmpArgOpts opts;
  opts.width = argnumber(args, "width");
  opts.height = argnumber(args, "height");
  opts.fps = argnumber(args, "fps");
  opts.bitratek = argnumber(args, "bitratek");
  opts.livepcmurl = argstring(args, "livepcmurl");
  opts.vodpcmurl = argstring(args, "vodpcmurl");
  opts.dest = argstring(args, "dest");
  if (opts.livepcmurl.empty() || opts.dest.empty()) {
    throw std::runtime_error("livepcmurl and dest required");
  }
  return buildrtmpegressargs(opts);
}

json negotiatedjson(const TwitchNegotiated& n) {
  json out = {{"url", n.url}, {"enhanced", n.enhanced}};
  if (!n.error.empty()) {
    out["error"] = n.error;
  }
  return out;
}

json parsetwitchv3(const RpcContext&, const json& args) {
  return negotiatedjson(parsetwitchv3config(argobject(args, "json"),
                                            argtrue(args, "vodtrackaudio")));
}

json picktwitchurl(const RpcContext&, const json& args) {
  const json& negotiated = argobject(args, "negotiated");
  TwitchNegotiated n;
  n.url = argstring(negotiated, "url");
  n.enhanced = argtrue(negotiated, "enhanced");
  const TwitchPick pick = picktwitchpublishurl(argstring(args, "streamkey"), n,
                                               argtrue(args, "dualaudio"),
                                               argtrue(args, "enhanced"));
  json out = {{"url", pick.url}, {"useDual", pick.usedual}};
  if (!pick.error.empty()) {
    out["error"] = pick.error;
  }
  return out;
}

const std::map<std::string, RpcMethod>& rpcmethods() {
  static const std::map<std::string, RpcMethod> METHODS = {
      {"resolve_mp_peer_id", resolvempeerid},
      {"read_destinations",
       [](const RpcContext& ctx, const json&) {
         return readdestinations(ctx.destinationsfile);
       }},
      {"write_destinations",
       [](const RpcContext& ctx, const json& args) {
         writedestinations(ctx.destinationsfile, argobject(args, "disk"));
         return json{{"ok", true}};
       }},
      {"read_media_queue",
       [](const RpcContext& ctx, const json&) {
         return readmediaqueue(ctx.queuefile);
       }},
      {"write_media_queue",
       [](const RpcContext& ctx, const json& args) {
         writemediaqueue(ctx.queuefile, args);
         return json(true);
       }},
      {"read_settings",
       [](const RpcContext& ctx, const json&) {
         return readsettings(ctx.platform, ctx.settingsfile);
       }},
      {"write_settings",
       [](const RpcContext& ctx, const json& args) {
         return writesettings(ctx.platform, ctx.settingsfile, args);
       }},
      {"build_rtmp_args", buildrtmpargs},
      {"parse_twitch_v3", parsetwitchv3},
      {"pick_twitch_url", picktwitchurl},
  };
  return METHODS;
}

json okresponse(const json& id, const json& result) {
  return {{"id", id}, {"ok", true}, {"result", result}};
}

json errorresponse(const json& id, const std::string& error) {
  return {{"id", id}, {"ok", false}, {"error", error}};
}

// One stdout line per write; responses and events come from many threads.
class RpcWriter {
public:
  explicit RpcWriter(std::ostream& out) : out_(out) {}
  void write(const json& value) {
    const std::string line = value.dump();
    std::lock_guard<std::mutex> lock(mu_);
    out_ << line << '\n';
    out_.flush();
  }

private:
  std::ostream& out_;
  std::mutex mu_;
};

class RpcWorkers {
public:
  void spawn(std::function<void()> work) {
    {
      std::lock_guard<std::mutex> lock(mu_);
      active_ += 1;
    }
    std::thread([this, work = std::move(work)] {
      work();
      std::lock_guard<std::mutex> lock(mu_);
      active_ -= 1;
      cv_.notify_all();
    }).detach();
  }
  // Bounded: DownloadManager::shutdown already stopped every child process.
  void wait() {
    std::unique_lock<std::mutex> lock(mu_);
    cv_.wait_for(lock, std::chrono::seconds(10), [&] { return active_ == 0; });
  }

private:
  std::mutex mu_;
  std::condition_variable cv_;
  int active_ = 0;
};

using DownloadSyncMethod = std::function<json(DownloadManager&, const json&)>;
using DownloadRespond = std::function<void(const json&)>;
using DownloadAsyncMethod =
    std::function<void(DownloadManager&, const json&, const DownloadRespond&)>;

bool argflag(const json& args, const char* key) {
  return jstruthy(jsget(args, key));
}

const std::map<std::string, DownloadSyncMethod>& downloadsyncmethods() {
  static const std::map<std::string, DownloadSyncMethod> METHODS = {
      {"read_download_status",
       [](DownloadManager& dm, const json&) {
         return json{{"download", dm.readstate()},
                     {"prep", dm.readprepstate()},
                     {"cookiesBrowser", dm.readcookiesbrowser()}};
       }},
      {"set_cookies_browser",
       [](DownloadManager& dm, const json& args) {
         dm.setcookiesbrowser(argstring(args, "browser"));
         return json(dm.readcookiesbrowser());
       }},
      {"start_media_prep",
       [](DownloadManager& dm, const json& args) {
         return dm.startprep(argstring(args, "url"), argflag(args, "allowlong"),
                             argflag(args, "audioonly"));
       }},
      {"cancel_media_download",
       [](DownloadManager& dm, const json&) {
         dm.canceldownload();
         return dm.readstate();
       }},
      {"cancel_media_prep",
       [](DownloadManager& dm, const json&) {
         dm.cancelprep();
         return dm.readprepstate();
       }},
      {"read_media_prep_state",
       [](DownloadManager& dm, const json&) { return dm.readprepstate(); }},
      {"read_media_prep_jobs",
       [](DownloadManager& dm, const json&) { return dm.listprepstates(); }},
      {"take_media_prep_ready",
       [](DownloadManager& dm, const json& args) {
         return dm.takeprepready(argstring(args, "url"));
       }},
      {"prune_media_queue_cache",
       [](DownloadManager& dm, const json& args) {
         std::vector<std::string> urls;
         const json* list = jsget(args, "urls");
         if (list && list->is_array()) {
           for (const json& raw : *list) {
             urls.push_back(jstruthy(&raw) ? jsstring(raw) : "");
           }
         }
         return dm.prunequeuecache(urls, argstring(args, "playingUrl"));
       }},
      {"clear_media_downloads",
       [](DownloadManager& dm, const json&) { return dm.cleardownloads(); }},
      {"get_media_download_state",
       [](DownloadManager& dm, const json&) { return dm.readstate(); }},
      {"warm_ejs_cache",
       [](DownloadManager& dm, const json&) {
         dm.warmejscache();
         return json(true);
       }},
  };
  return METHODS;
}

const std::map<std::string, DownloadAsyncMethod>& downloadasyncmethods() {
  static const std::map<std::string, DownloadAsyncMethod> METHODS = {
      {"start_media_download",
       [](DownloadManager& dm, const json& args,
          const DownloadRespond& respond) {
         dm.startdownload(argstring(args, "url"), argflag(args, "allowlong"),
                          argflag(args, "audioonly"), respond);
       }},
      {"probe_media_meta",
       [](DownloadManager& dm, const json& args,
          const DownloadRespond& respond) {
         respond(dm.probeduration(argstring(args, "url")));
       }},
      {"probe_media_batch",
       [](DownloadManager& dm, const json& args,
          const DownloadRespond& respond) {
         const json* raw = jsget(args, "count");
         const double count = jstruthy(raw) ? jsnumber(raw) : 0;
         respond(dm.probebatch(argstring(args, "url"),
                               std::max(std::trunc(count), 0.0)));
       }},
      {"expand_media_playlist",
       [](DownloadManager& dm, const json& args,
          const DownloadRespond& respond) {
         respond(dm.expandplaylist(argstring(args, "url")));
       }},
  };
  return METHODS;
}

} // namespace

RpcContext rpccontextfromenv(const std::string& userdata) {
  RpcContext ctx;
  ctx.mpnetidfile =
      resolvestorepath(userdata, "MP_NETID_FILE", "MQ_NETID_FILE", "mp-netid");
  ctx.destinationsfile =
      resolvestorepath(userdata, "MP_DESTINATIONS_FILE", "MS_DESTINATIONS_FILE",
                       "destinations.json");
  ctx.queuefile =
      resolvestorepath(userdata, "MQ_QUEUE_FILE", nullptr, "queue.json");
  ctx.settingsfile =
      resolvestorepath(userdata, "MP_SETTINGS_FILE", nullptr, "settings.json");
  for (const char* name : {"MP_PEER_ID", "MQ_PEER_ID", "MS_PEER_ID"}) {
    ctx.envpeerid = envtrim(name);
    if (!ctx.envpeerid.empty()) {
      break;
    }
  }
  ctx.platform = cookiesplatformhost();
  return ctx;
}

json rpchandle(const RpcContext& ctx, const json& request) {
  const json* id = jsget(request, "id");
  json response = {{"id", id ? *id : json(nullptr)}};
  try {
    if (!request.is_object()) {
      throw std::runtime_error("request must be an object");
    }
    const json* method = jsget(request, "method");
    if (!method || !method->is_string()) {
      throw std::runtime_error("method required");
    }
    const auto& methods = rpcmethods();
    const auto it = methods.find(method->get<std::string>());
    if (it == methods.end()) {
      throw std::runtime_error("unknown method " + method->get<std::string>());
    }
    const json* args = jsget(request, "args");
    const json empty = json::object();
    response["result"] =
        it->second(ctx, args && !args->is_null() ? *args : empty);
    response["ok"] = true;
  } catch (const std::exception& err) {
    response["ok"] = false;
    response["error"] = err.what();
  }
  return response;
}

void rpcserve(const RpcContext& ctx, std::istream& in, std::ostream& out) {
  RpcWriter writer(out);
  DownloadManager downloads(
      ctx.resourceroot, ctx.cachedir,
      [&writer](const std::string& event, const json& payload) {
        writer.write({{"event", event}, {"payload", payload}});
      });
  RpcWorkers workers;
  std::string line;
  while (std::getline(in, line)) {
    if (trim(line).empty()) {
      continue;
    }
    json request;
    try {
      request = json::parse(line);
    } catch (const json::parse_error& err) {
      writer.write({{"id", nullptr}, {"ok", false}, {"error", err.what()}});
      continue;
    }
    const json* id = jsget(request, "id");
    const json reqid = id ? *id : json(nullptr);
    const json* method = jsget(request, "method");
    const std::string name =
        method && method->is_string() ? method->get<std::string>() : "";
    const json* rawargs = jsget(request, "args");
    const json args =
        rawargs && !rawargs->is_null() ? *rawargs : json::object();

    const auto& syncmethods = downloadsyncmethods();
    const auto syncit = syncmethods.find(name);
    if (syncit != syncmethods.end()) {
      try {
        writer.write(okresponse(reqid, syncit->second(downloads, args)));
      } catch (const std::exception& err) {
        writer.write(errorresponse(reqid, err.what()));
      }
      continue;
    }
    const auto& asyncmethods = downloadasyncmethods();
    const auto asyncit = asyncmethods.find(name);
    if (asyncit != asyncmethods.end()) {
      const DownloadAsyncMethod handler = asyncit->second;
      workers.spawn([&writer, &downloads, handler, reqid, args] {
        bool responded = false;
        const auto respond = [&](const json& result) {
          responded = true;
          writer.write(okresponse(reqid, result));
        };
        try {
          handler(downloads, args, respond);
        } catch (const std::exception& err) {
          if (!responded) {
            writer.write(errorresponse(reqid, err.what()));
          }
        }
      });
      continue;
    }
    writer.write(rpchandle(ctx, request));
  }
  downloads.shutdown();
  workers.wait();
}

} // namespace mediapipe

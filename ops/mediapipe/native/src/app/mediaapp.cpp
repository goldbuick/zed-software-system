#include "app/capturegolive.h"
#include "app/mediaapp.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <regex>
#include <thread>

#include <ada.h>

#include "egress/egressplan.h"
#include "egress/ffmpegtools.h"
#include "egress/pcmsocket.h"
#include "egress/rtmpargs.h"
#include "egress/twitchingest.h"
#include "egress/twitchv3.h"
#include "paths.h"
#include "statuslog.h"
#include "store/destinations.h"
#include "store/jsvalue.h"
#include "store/queue.h"
#include "store/settings.h"
#include "store/urlnormalize.h"

using json = nlohmann::json;

namespace mediapipe {

namespace {

const char* const PEER_HOST = "terminal.zed.cafe";
const char* const PROTOCOL = "mediapipe/v1";
const size_t PLAYBACK_STATUS_LABEL_MAX = 120;
const int DOWNLOAD_TIMEOUT_MS = 600000;
const int DOWNLOAD_POLL_MS = 200;
const int PREP_POLL_MS = 500;
const int EXTRACT_PULSE_MS = 1000;
const int TRANSCODE_PULSE_MS = 1500;

// The download generation a DownloadManager emit belongs to: emits for the
// playback job run on the worker thread that called startdownload.
thread_local uint64_t TL_DOWNLOAD_GEN = 0;

// String(obj.key || '')
std::string jsstr(const json& obj, const char* key) {
  const json* value = jsget(obj, key);
  return jstruthy(value) ? jsstring(*value) : "";
}

double jsnum(const json& obj, const char* key) {
  return jsnumber(jsget(obj, key));
}

int64_t nowms() {
  return std::chrono::duration_cast<std::chrono::milliseconds>(
             std::chrono::system_clock::now().time_since_epoch())
      .count();
}

// JS Math.round.
double jsround(double value) { return std::floor(value + 0.5); }

BpValue tobp(const json& value) { return BpValue::parse(value.dump()); }

struct EgressStartResult {
  std::unique_ptr<EgressJob> job;
  std::string error;
  bool dualaudio = false;
};

// index.ts startegressinternal from the ffmpeg probe on; runs on a worker
// (probe, Twitch POST and PCM connects all block).
EgressStartResult runegressstart(const EgressPlan& plan,
                                 const std::string& resourceroot,
                                 EgressJobOpts opts) {
  EgressStartResult out;
  opts.ffmpeg = resolveegressffmpeg(resourceroot);
  const bool probeok = plan.wantdual && probedualaudioflv(opts.ffmpeg);
  if (plan.wantdual && !probeok) {
    out.error = "enhanced needs ffmpeg dual-AAC FLV (probe failed). Turn "
                "enhanced off for classic, or install vendor ffmpeg 8 / set "
                "MP_FFMPEG";
    return out;
  }
  const bool dualaudio = plan.wantdual && probeok;
  try {
    std::string dest = plan.dest;
    bool usedual = false;
    if (plan.twitch) {
      TwitchNegotiateOpts negotiate;
      negotiate.streamkey = plan.streamkey;
      negotiate.width = plan.width;
      negotiate.height = plan.height;
      negotiate.fps = plan.fps;
      negotiate.bitratek = plan.bitratek;
      negotiate.vodtrackaudio = plan.wantdual && dualaudio;
      negotiate.gpu = readgpuinfo();
      const TwitchNegotiated negotiated = fetchtwitchingest(negotiate);
      const TwitchPick picked = picktwitchpublishurl(plan.streamkey, negotiated,
                                                     dualaudio, plan.wantdual);
      if (!picked.error.empty()) {
        throw std::runtime_error(
            picked.error +
            (negotiated.error.empty() ? "" : " (" + negotiated.error + ")"));
      }
      tracejson({{"event", "egress:twitch"},
                 {"ingest", maskingesturl(picked.url)},
                 {"dual", picked.usedual}});
      dest = picked.url;
      usedual = picked.usedual;
    }
    // ffmpeg errors echo the publish URL; keep keys out of the status text.
    std::vector<std::string> secrets = {trim(plan.streamkey)};
    if (const size_t app = dest.find("/app/");
        plan.twitch && app != std::string::npos) {
      const size_t start = app + 5;
      secrets.push_back(dest.substr(start, dest.find('?', start) - start));
    }
    // The minted Twitch auth embeds the stream key: redact longest first.
    std::sort(secrets.begin(), secrets.end(),
              [](const std::string& a, const std::string& b) {
                return a.size() > b.size();
              });
    opts.onstderr = [forward = std::move(opts.onstderr),
                     secrets](const std::string& chunk) {
      std::string text = chunk;
      for (const std::string& secret : secrets) {
        for (size_t at = secret.empty() ? std::string::npos : text.find(secret);
             at != std::string::npos; at = text.find(secret, at + 3)) {
          text.replace(at, secret.size(), "***");
        }
      }
      forward(text);
    };
    opts.liveport = getfreeport();
    opts.vodport = usedual ? getfreeport() : 0;
    RtmpArgOpts args;
    args.width = plan.width;
    args.height = plan.height;
    args.fps = plan.fps;
    args.bitratek = plan.bitratek;
    args.livepcmurl = tcplistenurl(opts.liveport);
    args.vodpcmurl = usedual ? tcplistenurl(opts.vodport) : "";
    args.dest = dest;
    opts.args = buildrtmpegressargs(args);
    out.job = EgressJob::start(std::move(opts));
    out.dualaudio = usedual;
  } catch (const std::exception& err) {
    out.job.reset();
    out.error = plan.destid + ": " + err.what();
  }
  return out;
}

json capabilities() { return {{"queue", true}, {"stream", true}}; }

void writetextfile(const std::string& filepath, const std::string& text) {
  std::error_code ec;
  std::filesystem::create_directories(
      std::filesystem::path(filepath).parent_path(), ec);
  std::ofstream out(filepath, std::ios::binary | std::ios::trunc);
  out << text;
}

void copytoclipboard(const std::string& text) {
#if defined(__APPLE__)
  FILE* pipe = popen("pbcopy", "w");
#elif defined(_WIN32)
  FILE* pipe = _popen("clip", "w");
#else
  FILE* pipe = nullptr;
#endif
  if (!pipe) {
    return;
  }
  std::fwrite(text.data(), 1, text.size(), pipe);
#if defined(_WIN32)
  _pclose(pipe);
#else
  pclose(pipe);
#endif
}

std::string mediabasename(const std::string& path) {
  if (path.empty()) {
    return "";
  }
  const auto slash = path.find_last_of("/\\");
  const std::string tail =
      slash == std::string::npos ? path : path.substr(slash + 1);
  return tail.empty() ? path : tail;
}

std::string urlfallbacklabel(const std::string& url) {
  const std::string trimmed = trim(url);
  if (trimmed.empty()) {
    return "";
  }
  auto parsed = ada::parse<ada::url_aggregator>(trimmed);
  if (!parsed) {
    return jslength(trimmed) > 80 ? jsslice(trimmed, 77) + "..." : trimmed;
  }
  ada::url_search_params params(parsed->get_search());
  const auto v = params.get("v");
  if (v && !v->empty()) {
    return "youtube:" + std::string(*v);
  }
  std::string host(parsed->get_hostname());
  if (host.size() >= 4 && jsasciilower(host.substr(0, 4)) == "www.") {
    host = host.substr(4);
  }
  std::string path(parsed->get_pathname());
  while (!path.empty() && path.back() == '/') {
    path.pop_back();
  }
  std::string tail;
  size_t start = 0;
  while (start <= path.size()) {
    const size_t slash = path.find('/', start);
    const std::string part = path.substr(start, slash - start);
    if (!part.empty()) {
      tail = part;
    }
    if (slash == std::string::npos) {
      break;
    }
    start = slash + 1;
  }
  return tail.empty() ? host : host + "/" + tail;
}

std::string playbacklabel(const std::string& title, const std::string& url,
                          const std::string& path) {
  const std::string trimmed = trim(title);
  if (!trimmed.empty()) {
    return trimmed;
  }
  const std::string fromurl = urlfallbacklabel(url);
  return fromurl.empty() ? mediabasename(path) : fromurl;
}

std::string sanitizeextractstep(const std::string& raw) {
  static const std::regex BAD("[^a-zA-Z0-9 ._\\-:/]");
  static const std::regex SPACES("\\s+");
  std::string cleaned = std::regex_replace(raw, BAD, " ");
  cleaned = trim(std::regex_replace(cleaned, SPACES, " "));
  if (cleaned.empty()) {
    return "starting";
  }
  return cleaned.substr(0, 24);
}

std::string formatbytes(double bytes) {
  if (!(bytes >= 1)) {
    return "0 B";
  }
  const char* units[] = {"B", "KB", "MB", "GB"};
  double value = bytes;
  int unit = 0;
  while (value >= 1024 && unit < 3) {
    value /= 1024;
    unit += 1;
  }
  char buf[64];
  std::snprintf(buf, sizeof(buf), unit == 0 ? "%.0f %s" : "%.1f %s", value,
                units[unit]);
  return buf;
}

json probefailed() {
  return {{"title", ""},
          {"durationsec", 0},
          {"failed", true},
          {"error", "probe failed"},
          {"audioonly", false}};
}

// app.ts normalizecafemessage: legacy mediaqueue:* names.
json normalizecafemessage(const json& raw) {
  if (!raw.is_object()) {
    return raw;
  }
  const std::string type = jsstr(raw, "type");
  json out = raw;
  if (type == "mediaqueue:hello") {
    out["type"] = "mediapipe:hello";
    out["role"] = "cafe";
    return out;
  }
  const std::string prefix = "mediaqueue:";
  if (type.rfind(prefix, 0) == 0) {
    std::string mapped = "mediapipe:queue:" + type.substr(prefix.size());
    if (mapped == "mediapipe:queue:queuesnapshot") {
      mapped = "mediapipe:queue:snapshot";
    }
    out["type"] = mapped;
  }
  return out;
}

} // namespace

struct MediaApp::PlaylistScan {
  std::string url;
  std::string player;
  std::string name;
  HudSnap before;
  json wanted = json::array();
  size_t total = 0;
  std::map<std::string, json> listedbykey;
  std::set<std::string> resolvedkeys;
  std::set<std::string> takenkeys;
  int added = 0;
  int pending = 0;
  int skipped = 0;
  int unplayable = 0;
  int duplicate = 0;
  std::string firstreason;
  bool autostartkicked = false;
};

void AppWorkers::spawn(std::function<void()> work) {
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

void AppWorkers::wait() {
  std::unique_lock<std::mutex> lock(mu_);
  cv_.wait_for(lock, std::chrono::seconds(10), [&] { return active_ == 0; });
}

MediaApp::MediaApp(Loop& loop, MediaAppConfig config)
    : loop_(loop), config_(std::move(config)),
      dm_(config_.ctx.resourceroot, config_.ctx.cachedir,
          [this](const std::string& event, const json& payload) {
            const uint64_t gen = TL_DOWNLOAD_GEN;
            loop_.post([this, gen, event, payload]() {
              ondmevent(gen, event, payload);
            });
          }),
      engine_(config_.fontpath, config_.presetsdir,
              TvEngineEvents{[this](uint64_t token, const std::string& error) {
                               loop_.post([this, token, error]() {
                                 onplaybackended(token, error);
                               });
                             },
                             [this](const std::string& error) {
                               loop_.post([this, error]() {
                                 setlink("error", error);
                                 statusline("mediapipe: " + error);
                                 exitcode_ = 1;
                                 shutdown();
                                 loop_.stop();
                               });
                             }}),
      capture_([this](const std::string& connectionid) {
        loop_.post([this, connectionid]() {
          if (host_) {
            host_->requestbroadcastkeyframe(connectionid);
          }
        });
      }) {}

MediaApp::~MediaApp() { shutdown(); }

// --- boot / shutdown -------------------------------------------------------

void MediaApp::boot() {
  setlink("starting", PEER_HOST);
  dm_.warmejscache();
  // Boot cookies: MQ_COOKIES_BROWSER (not persisted), else settings.json.
  const std::string bootcookies =
      !config_.envcookies.empty()
          ? config_.envcookies
          : jsstr(readsettings(config_.ctx.platform, config_.ctx.settingsfile),
                  "cookiesbrowser");
  dm_.setcookiesbrowser(bootcookies);
  engine_.start();

  try {
    queue_.applydisk(readmediaqueue(config_.ctx.queuefile));
    reconcileprep();
  } catch (const std::exception& err) {
    setlink("error", std::string("queue load failed: ") + err.what());
  }
  try {
    ensurestreamdisk();
  } catch (const std::exception&) {
    // destinations optional until stream bind
  }
  refreshcachebytes();

  json resolved = rpchandle(
      config_.ctx, {{"id", 0},
                    {"method", "resolve_mp_peer_id"},
                    {"args", {{"overridepeerid", config_.ctx.envpeerid}}}});
  if (!resolved.value("ok", false)) {
    throw std::runtime_error("resolve peer id failed: " +
                             resolved.value("error", std::string("unknown")));
  }
  const std::string peerid = jsstr(resolved["result"], "peerid");
  host_ = std::make_unique<PeerHost>(loop_, peerid, engine_, capture_, *this);
  host_->start();
}

void MediaApp::shutdown() {
  if (stopping_) {
    return;
  }
  stopping_ = true;
  for (uint64_t* timer : {&downloadtimeout_, &downloadpoll_, &transcodepulse_,
                          &extractpulse_, &preppoll_}) {
    if (*timer) {
      loop_.cancel(*timer);
      *timer = 0;
    }
  }
  ++golivegen_;
  stopegress();
  engine_.stop();
  if (host_) {
    host_->shutdown();
  }
  engine_.shutdown();
  dm_.shutdown();
  workers_.wait();
  host_.reset();
}

// --- HUD / status ----------------------------------------------------------

void MediaApp::setlink(const std::string& phase, const std::string& detail) {
  hudphase_ = phase;
  huddetail_ = detail;
  engine_.sethud(phase, detail);
  writestatusfile(phase + "|" + detail);
  const bool chatty = phase == "extracting" || phase == "download-progress" ||
                      phase == "transcoding" || phase == "queue-probe";
  const std::string line = phase + (detail.empty() ? "" : " " + detail);
  if (!chatty && line != printedlink_) {
    printedlink_ = line;
    statusline("mediapipe: " + line);
  }
}

void MediaApp::writestatusfile(const std::string& text) {
  if (!config_.statusfile.empty()) {
    writetextfile(config_.statusfile, text);
  }
}

void MediaApp::send(const json& msg) {
  if (dataconn_.empty() || !host_) {
    return;
  }
  host_->senddata(dataconn_, tobp(msg));
}

void MediaApp::sendstatus(const std::string& status,
                          const std::optional<std::string>& detail,
                          const std::string& player) {
  json payload = {{"type", "mediapipe:queue:status"}, {"status", status}};
  if (detail) {
    payload["detail"] = *detail;
  }
  if (!player.empty()) {
    payload["player"] = player;
  }
  send(payload);
}

void MediaApp::syncplayerlinkstatus() {
  std::string phase = hudphase_;
  std::string secondary;
  if (!playercalls_.empty()) {
    secondary = std::to_string(playercalls_.size()) + " player(s)";
    if (phase.empty() || phase == "waiting") {
      phase = "playing";
    }
  } else if (playbackstarted_) {
    secondary = "0 player(s)";
    if (phase.empty()) {
      phase = "playing";
    }
  }
  hudphase_ = phase;
  engine_.sethud(phase, huddetail_);
  writestatusfile(phase + "|" + huddetail_ +
                  (secondary.empty() ? "" : "|" + secondary));
  // syncaudiencehold: pause decode while no answered board TV call.
  engine_.sethold(playbackstarted_ && playercalls_.empty());
}

std::string MediaApp::syncplaybackoverlaymeta(const std::string& url,
                                              const std::string& path) {
  // formatplaybackoverlaylines
  const std::string titlepart = playbacklabel(currenttitle_, url, path);
  std::vector<std::string> parts;
  if (!currentartist_.empty()) {
    parts.push_back(currentartist_);
  } else if (!currentaudioonly_ && !currentchannel_.empty()) {
    parts.push_back(currentchannel_);
  }
  if (!currentalbum_.empty()) {
    parts.push_back(currentalbum_);
  }
  if (!titlepart.empty()) {
    parts.push_back(titlepart);
  }
  std::vector<std::string> lines;
  if (!parts.empty()) {
    std::string joined;
    for (size_t i = 0; i < parts.size(); ++i) {
      joined += (i ? " - " : "") + parts[i];
    }
    lines.push_back(joined);
  }
  engine_.setmetalines(lines);
  // formatplaybackstatuslabel
  std::string label;
  for (size_t i = 0; i < lines.size(); ++i) {
    label += (i ? " | " : "") + lines[i];
  }
  if (jslength(label) <= PLAYBACK_STATUS_LABEL_MAX) {
    return label;
  }
  return jsslice(label, PLAYBACK_STATUS_LABEL_MAX - 3) + "...";
}

void MediaApp::clearplaybackmeta() {
  currentplaybackurl_.clear();
  currenttitle_.clear();
  currentartist_.clear();
  currentalbum_.clear();
  currentchannel_.clear();
  currentaudioonly_ = false;
  engine_.setmetalines({});
}

void MediaApp::applyreadyplaybackmeta(const json& ready) {
  currenttitle_ = trim(jsstr(ready, "title"));
  currentartist_ = trim(jsstr(ready, "artist"));
  currentalbum_ = trim(jsstr(ready, "album"));
  currentchannel_ = trim(jsstr(ready, "channel"));
  currentaudioonly_ = jstruthy(jsget(ready, "audioOnly"));
}

std::string MediaApp::shortenerr(const std::string& message) const {
  const std::string lower = jsasciilower(message);
  if (lower.find("sign in") != std::string::npos ||
      lower.find("cookies-from-browser") != std::string::npos) {
    if (config_.ctx.platform == CookiesPlatform::WIN) {
      return "youtube needs firefox login -- use #media cookies firefox";
    }
    return "youtube needs browser login -- use #media cookies <browser>";
  }
  if (jslength(message) > 140) {
    return jsslice(message, 137) + "...";
  }
  return message;
}

// --- queue -----------------------------------------------------------------

void MediaApp::sendqueuesnapshot() {
  json snap = queue_.readsnapshot();
  json msg = {{"type", "mediapipe:queue:snapshot"}};
  for (auto it = snap.begin(); it != snap.end(); ++it) {
    msg[it.key()] = it.value();
  }
  send(msg);
}

void MediaApp::persistqueue() {
  try {
    writemediaqueue(config_.ctx.queuefile, queue_.readdisk());
  } catch (const std::exception& err) {
    setlink("error", std::string("queue save failed: ") + err.what());
  }
}

void MediaApp::afterqueuemutate() {
  sendqueuesnapshot();
  persistqueue();
  prunequeuecache();
  reconcileprep();
}

void MediaApp::prunequeuecache() {
  if (!config_.devplaybackpath.empty()) {
    return;
  }
  try {
    dm_.prunequeuecache(queue_.urls(), currentplaybackurl_);
    refreshcachebytes();
  } catch (const std::exception& err) {
    tracejson({{"event", "prune:error"}, {"error", err.what()}});
  }
}

void MediaApp::refreshcachebytes() {
  try {
    const json state = dm_.readstate();
    cachebytes_ = jsnum(state, "cacheBytes");
    if (!std::isfinite(cachebytes_)) {
      cachebytes_ = 0;
    }
  } catch (const std::exception&) {
    cachebytes_ = 0;
  }
}

void MediaApp::clearpreppoll() {
  if (preppoll_) {
    loop_.cancel(preppoll_);
    preppoll_ = 0;
  }
}

void MediaApp::startpreppoll() {
  clearpreppoll();
  preppoll_ = loop_.after(PREP_POLL_MS, [this]() {
    preppoll_ = 0;
    json jobs;
    try {
      jobs = dm_.listprepstates();
    } catch (const std::exception&) {
      startpreppoll();
      return;
    }
    const std::vector<std::string> lead = queue_.prepleadurls();
    const std::set<std::string> leadset(lead.begin(), lead.end());
    bool anydownloading = false;
    bool becameready = false;
    prepdownloading_.clear();
    if (jobs.is_array()) {
      for (const json& job : jobs) {
        const std::string url = trim(jsstr(job, "url"));
        if (url.empty() || !leadset.count(url)) {
          continue;
        }
        const std::string phase = jsstr(job, "phase");
        if (phase == "downloading") {
          anydownloading = true;
          prepdownloading_[url] = jsnum(job, "percent");
        } else if (phase == "ready" && !prepreadurls_.count(url)) {
          prepreadurls_.insert(url);
          becameready = true;
        }
      }
    }
    if (becameready || !anydownloading) {
      reconcileprep();
      return;
    }
    startpreppoll();
  });
}

void MediaApp::reconcileprep() {
  if (!config_.devplaybackpath.empty()) {
    return;
  }
  const std::vector<std::string> leadurls = queue_.prepleadurls();
  if (leadurls.empty()) {
    prepreadurls_.clear();
    prepdownloading_.clear();
    clearpreppoll();
    dm_.cancelprep();
    return;
  }
  const std::set<std::string> leadset(leadurls.begin(), leadurls.end());
  for (auto it = prepreadurls_.begin(); it != prepreadurls_.end();) {
    it = leadset.count(*it) ? std::next(it) : prepreadurls_.erase(it);
  }
  try {
    bool anydownloading = false;
    prepdownloading_.clear();
    for (const std::string& url : leadurls) {
      if (prepreadurls_.count(url)) {
        continue;
      }
      const json next = dm_.startprep(url, queue_.allowlongforurl(url),
                                      queue_.audioonlyforurl(url));
      const std::string phase = jsstr(next, "phase");
      if (phase == "ready") {
        prepreadurls_.insert(url);
      } else if (phase == "downloading") {
        anydownloading = true;
        prepdownloading_[url] = jsnum(next, "percent");
      }
      // idle/queued: at concurrency cap -- keep polling in-flight jobs
    }
    if (anydownloading) {
      startpreppoll();
    } else {
      clearpreppoll();
    }
  } catch (const std::exception& err) {
    tracejson({{"event", "prep:error"}, {"error", err.what()}});
  }
}

void MediaApp::helloandresume(const std::string& detail) {
  json ack = {{"type", "mediapipe:bindack"},
              {"ok", true},
              {"peerid", localpeerid_},
              {"capabilities", capabilities()}};
  const std::string linkdetail = trim(detail);
  if (!linkdetail.empty()) {
    ack["detail"] = linkdetail;
  }
  send(ack);
  send({{"type", "mediapipe:hello"},
        {"protocol", PROTOCOL},
        {"role", "app"},
        {"peerid", localpeerid_},
        {"capabilities", capabilities()}});
  sendqueuesnapshot();
  reconcileprep();
  if (playbackstarted_) {
    syncplayerlinkstatus();
    sendstatus("playing", syncplaybackoverlaymeta(currentplaybackurl_, ""));
  }
}

void MediaApp::advancenextitem() {
  queue_.shift();
  afterqueuemutate();
  const auto next = queue_.currenturl();
  if (next) {
    maybeautostartaftergoto(*next);
    return;
  }
  endcall(true, true);
  setlink("connected", "queue empty");
}

// --- playback --------------------------------------------------------------

void MediaApp::maybeautostartaftergoto(const std::string& url) {
  if (url.empty()) {
    return;
  }
  pendinggotourl_ = url;
  if (gotodraining_) {
    // Abort in-flight start/download so skip / type-switch can take over.
    generation_ += 1;
    dm_.canceldownload();
    return;
  }
  gotodraining_ = true;
  drainnext();
}

void MediaApp::drainnext() {
  if (stopping_) {
    return;
  }
  if (pendinggotourl_.empty()) {
    gotodraining_ = false;
    return;
  }
  const std::string next = pendinggotourl_;
  pendinggotourl_.clear();
  startplayback(next, [this]() { loop_.post([this]() { drainnext(); }); });
}

void MediaApp::maybeautostartdevfixture() {
  if (config_.devplaybackpath.empty() || playbackstarted_ || gotodraining_ ||
      dataconn_.empty()) {
    return;
  }
  startplayback("dev://fixture", []() {});
}

void MediaApp::startplayback(const std::string& url, Done done) {
  const uint64_t gen = ++generation_;
  if (!host_ || !signalopen_) {
    setlink("error", "peer not ready");
    done();
    return;
  }
  // Prep the following item while this one downloads / buffers.
  reconcileprep();
  if (playbackstarted_) {
    endcall(false, true);
  }
  if (!config_.devplaybackpath.empty()) {
    currenttitle_ = "dev fixture";
    currentartist_.clear();
    currentalbum_.clear();
    currentchannel_.clear();
    currentaudioonly_ = false;
    currentplaybackurl_ = url.empty() ? "dev://fixture" : url;
    const std::string label =
        syncplaybackoverlaymeta(currentplaybackurl_, config_.devplaybackpath);
    setlink("buffering", label);
    sendstatus("buffering", label);
    playfile(gen, url, config_.devplaybackpath, false, "", std::move(done));
    return;
  }

  json ready;
  try {
    ready = dm_.takeprepready(url);
  } catch (const std::exception& err) {
    tracejson({{"event", "takeprepready:error"}, {"error", err.what()}});
  }
  const std::string readypath =
      ready.is_object() ? jsstr(ready, "path") : std::string();
  if (!readypath.empty()) {
    tracejson(
        {{"event", "playback:prephit"}, {"url", url}, {"path", readypath}});
    applyreadyplaybackmeta(ready);
    const std::string label = syncplaybackoverlaymeta(url, readypath);
    setlink("buffering", label);
    sendstatus("buffering", label);
    playfile(gen, url, readypath, jstruthy(jsget(ready, "audioOnly")),
             trim(jsstr(ready, "artwork")), std::move(done));
    return;
  }

  downloadinflight_ = true;
  lastdownloadpct_ = -1;
  lastdownloadlabel_.clear();
  clearextractphase();
  beginextractphase("starting");
  tracejson({{"event", "playback:download"},
             {"url", url},
             {"cookies", dm_.readcookiesbrowser()},
             {"allowlong", queue_.allowlongforurl(url)},
             {"audioonly", queue_.audioonlyforurl(url)}});
  const std::string extractdetail = extractdetaillabel();
  setlink("extracting", extractdetail);
  sendstatus("extracting", extractdetail);
  ensureextractpulse();
  startdownloadpoll();

  dm_.canceldownload();
  downloadgen_ = gen;
  downloadurl_ = url;
  downloadready_.reset();
  downloaderror_.clear();
  downloaddone_ = std::move(done);
  downloadtimeout_ = loop_.after(DOWNLOAD_TIMEOUT_MS, [this, gen]() {
    downloadtimeout_ = 0;
    if (downloadgen_ == gen && downloadinflight_) {
      downloaderror_ = "download timed out";
      dm_.canceldownload();
    }
  });
  const bool allowlong = queue_.allowlongforurl(url);
  const bool audioonly = queue_.audioonlyforurl(url);
  workers_.spawn([this, url, allowlong, audioonly, gen]() {
    TL_DOWNLOAD_GEN = gen;
    try {
      dm_.startdownload(url, allowlong, audioonly, [](const json&) {});
    } catch (const std::exception& err) {
      const std::string message = err.what();
      loop_.post([this, gen, message]() {
        if (downloadgen_ == gen && downloaderror_.empty()) {
          downloaderror_ = message;
        }
      });
    }
    TL_DOWNLOAD_GEN = 0;
    loop_.post([this, gen]() { ondownloadfinished(gen); });
  });
}

void MediaApp::ondownloadfinished(uint64_t gen) {
  if (gen != downloadgen_) {
    return;
  }
  Done done = std::move(downloaddone_);
  downloaddone_ = nullptr;
  downloadgen_ = 0;
  const std::string url = downloadurl_;
  const auto ready = downloadready_;
  const std::string error = downloaderror_;
  const auto finish = [this]() {
    downloadinflight_ = false;
    lastdownloadpct_ = -1;
    clearextractphase();
    cleardownloadpulse();
    cleardownloadpoll();
    if (downloadtimeout_) {
      loop_.cancel(downloadtimeout_);
      downloadtimeout_ = 0;
    }
  };
  if (gen != generation_ || stopping_) {
    finish();
    done();
    return;
  }
  if (!ready || !error.empty()) {
    finish();
    failplayback("", error.empty() ? "download cancelled" : error,
                 std::move(done));
    return;
  }
  const std::string path = jsstr(*ready, "path");
  applyreadyplaybackmeta(*ready);
  handledownloadprogress({{"percent", 100}, {"status", "downloading"}});
  sendstatus("download-progress", std::string("100|"));
  const std::string label = syncplaybackoverlaymeta(url, path);
  setlink("buffering", label);
  sendstatus("buffering", label);
  finish();
  playfile(gen, url, path, jstruthy(jsget(*ready, "audioOnly")),
           trim(jsstr(*ready, "artwork")), std::move(done));
}

void MediaApp::playfile(uint64_t gen, const std::string& url,
                        const std::string& path, bool audioonly,
                        const std::string& artwork, Done done) {
  uint64_t token = 0;
  try {
    if (trim(path).empty()) {
      throw std::runtime_error("missing download path");
    }
    token = engine_.play({path, audioonly, artwork});
  } catch (const std::exception& err) {
    failplayback(path, err.what(), std::move(done));
    return;
  }
  if (gen != generation_) {
    engine_.stop();
    done();
    return;
  }
  playbackstarted_ = true;
  currentplaybackurl_ = url;
  activetoken_ = token;
  refreshcachebytes();
  syncplayerlinkstatus();
  sendstatus("playing", syncplaybackoverlaymeta(url, path));
  reconcileprep();
  done();
}

void MediaApp::failplayback(const std::string& path, const std::string& error,
                            Done done) {
  const std::string phase =
      path.empty() ? "download-failed" : "playback-failed";
  const std::string message = shortenerr(error);
  setlink("error", phase + ": " + message);
  sendstatus(phase, message);
  // Keep board TV calls open so the next item plays into them.
  endcall(false, true);
  advancenextitem();
  done();
}

void MediaApp::onplaybackended(uint64_t token, const std::string& error) {
  if (stopping_ || token != activetoken_ || !playbackstarted_) {
    return;
  }
  activetoken_ = 0;
  if (!error.empty()) {
    const std::string message = shortenerr(error);
    setlink("error", "playback-failed: " + message);
    sendstatus("playback-failed", message);
    endcall(false, true);
    advancenextitem();
    return;
  }
  sendstatus("playback-ended", std::string(""));
  endcall(true, true);
  setlink("connected", "playback ended");
  advancenextitem();
}

void MediaApp::endcall(bool natural, bool keepplayers) {
  activetoken_ = 0;
  const bool hadcall = !playercalls_.empty() || playbackstarted_;
  if (!keepplayers && host_) {
    const auto calls = playercalls_;
    playercalls_.clear();
    for (const auto& entry : calls) {
      host_->closesession(entry.second, "endcall");
    }
  }
  engine_.stop();
  playbackstarted_ = false;
  clearplaybackmeta();
  if (hadcall && !natural) {
    sendstatus("call-stopped");
  }
}

// --- download progress HUD -------------------------------------------------

void MediaApp::beginextractphase(const std::string& step) {
  if (!extractstartedat_) {
    extractstartedat_ = nowms();
  }
  extractstep_ = sanitizeextractstep(step);
}

void MediaApp::clearextractphase() {
  extractstartedat_ = 0;
  extractstep_ = "starting";
}

std::string MediaApp::extractdetaillabel() const {
  const int64_t secs =
      extractstartedat_
          ? std::max<int64_t>(0, (nowms() - extractstartedat_) / 1000)
          : 0;
  return std::to_string(secs) + "s|" + sanitizeextractstep(extractstep_);
}

void MediaApp::cleardownloadpulse() {
  if (transcodepulse_) {
    loop_.cancel(transcodepulse_);
    transcodepulse_ = 0;
  }
  if (extractpulse_) {
    loop_.cancel(extractpulse_);
    extractpulse_ = 0;
  }
}

void MediaApp::ensureextractpulse() {
  if (extractpulse_) {
    return;
  }
  extractpulse_ = loop_.after(EXTRACT_PULSE_MS, [this]() {
    extractpulse_ = 0;
    if (!downloadinflight_) {
      cleardownloadpulse();
      return;
    }
    const std::string detail = extractdetaillabel();
    setlink("extracting", detail);
    sendstatus("extracting", detail);
    ensureextractpulse();
  });
}

void MediaApp::ensuretranscodepulse() {
  if (transcodepulse_) {
    return;
  }
  clearextractphase();
  if (extractpulse_) {
    loop_.cancel(extractpulse_);
    extractpulse_ = 0;
  }
  transcodepulse_ = loop_.after(TRANSCODE_PULSE_MS, [this]() {
    transcodepulse_ = 0;
    if (!downloadinflight_) {
      cleardownloadpulse();
      return;
    }
    const double pct = lastdownloadpct_ >= 0 ? lastdownloadpct_ : 99;
    sendstatus("transcoding", jsnumbertostring(pct));
    ensuretranscodepulse();
  });
}

void MediaApp::startdownloadpoll() {
  cleardownloadpoll();
  downloadpoll_ = loop_.after(DOWNLOAD_POLL_MS, [this]() {
    downloadpoll_ = 0;
    if (!downloadinflight_) {
      return;
    }
    const json state = dm_.readstate();
    handledownloadprogress(
        {{"percent", jsnum(state, "percent")},
         {"eta", jsstr(state, "detail")},
         {"status", jstruthy(jsget(state, "status")) ? jsstr(state, "status")
                                                     : "downloading"}});
    startdownloadpoll();
  });
}

void MediaApp::cleardownloadpoll() {
  if (downloadpoll_) {
    loop_.cancel(downloadpoll_);
    downloadpoll_ = 0;
  }
}

void MediaApp::handledownloadprogress(const json& payload) {
  if (!downloadinflight_) {
    return;
  }
  const json* nested = jsget(payload, "payload");
  const json& raw = jstruthy(nested) ? *nested : payload;
  const json* rawpercent = jsget(raw, "percent");
  const double percent =
      rawpercent && !rawpercent->is_null() ? jsnumber(rawpercent) : 0;
  const std::string eta = jsstr(raw, "eta");
  const std::string rawstatus =
      jstruthy(jsget(raw, "status")) ? jsstr(raw, "status") : "downloading";
  std::string phase;
  if (rawstatus == "extracting") {
    phase = "extracting";
  } else if (percent >= 99.5 || rawstatus == "processing" ||
             rawstatus == "transcoding") {
    phase = "transcoding";
  } else {
    phase = rawstatus;
  }
  const double pct = jsround(std::isfinite(percent) ? percent : 0);
  const std::string pcttext = jsnumbertostring(pct);
  if (phase == "transcoding") {
    clearextractphase();
    const std::string key = "transcoding|" + pcttext;
    if (key != lastdownloadlabel_) {
      lastdownloadlabel_ = key;
      lastdownloadpct_ = pct;
      setlink("transcoding", pcttext);
      sendstatus("transcoding", pcttext);
    }
    ensuretranscodepulse();
    return;
  }
  if (phase == "extracting") {
    beginextractphase(eta.empty() ? "starting" : eta);
    const std::string detail = extractdetaillabel();
    const std::string key = "extracting|" + detail;
    if (key != lastdownloadlabel_) {
      lastdownloadlabel_ = key;
      lastdownloadpct_ = pct;
      setlink("extracting", detail);
      sendstatus("extracting", detail);
    }
    ensureextractpulse();
    return;
  }
  clearextractphase();
  cleardownloadpulse();
  const std::string detail = pcttext + (eta.empty() ? "" : "|" + eta);
  const std::string key = phase + "|" + detail;
  if (key == lastdownloadlabel_) {
    return;
  }
  lastdownloadlabel_ = key;
  lastdownloadpct_ = pct;
  setlink("download-progress", detail);
  sendstatus("download-progress", detail);
}

void MediaApp::ondmevent(uint64_t downloadgen, const std::string& event,
                         const json& payload) {
  if (stopping_) {
    return;
  }
  if (event == "mq-download-progress") {
    handledownloadprogress(payload);
    refreshcachebytes();
  } else if (event == "mq-download-ready") {
    if (downloadgen != 0 && downloadgen == downloadgen_) {
      downloadready_ = payload;
    }
  } else if (event == "mq-download-error") {
    if (downloadgen != 0 && downloadgen == downloadgen_) {
      const std::string message = jsstr(payload, "message");
      downloaderror_ = message.empty() ? "download failed" : message;
    }
  } else if (event == "mq-prep-ready") {
    clearpreppoll();
    refreshcachebytes();
  } else if (event == "mq-probe-progress") {
    if (activescan_ && payload.is_object()) {
      takeentry(activescan_, payload.value("entry", json::object()),
                int(jsnum(payload, "index")));
    }
  }
}

// --- PeerHost events -------------------------------------------------------

void MediaApp::onsignalopen(const std::string& peerid) {
  signalopen_ = true;
  localpeerid_ = peerid;
  const std::string cliline = "#media " + peerid;
  statusline(cliline);
  copytoclipboard(cliline);
  setlink("ready", "#media <peerid> in cafe");
  if (!config_.peeridfile.empty()) {
    writetextfile(config_.peeridfile, peerid);
  }
  writestatusfile("ready|peer open");
}

void MediaApp::onsignallost(const std::string& reason) {
  signalopen_ = false;
  setlink("disconnected", reason);
}

void MediaApp::onsignalfatal(const std::string& reason) {
  signalopen_ = false;
  setlink("error", reason);
  exitcode_ = 1;
  shutdown();
  loop_.stop();
}

void MediaApp::ondataopen(const PeerCallInfo& info) {
  if (!dataconn_.empty() && dataconn_ != info.connectionid && host_) {
    replacingdataconn_ = true;
    host_->closesession(dataconn_, "replaced");
    replacingdataconn_ = false;
  }
  dataconn_ = info.connectionid;
  setlink("connected", "data open");
  writestatusfile("connected|data open");
  helloandresume("data open");
  maybeautostartdevfixture();
}

void MediaApp::ondatamessage(const PeerCallInfo& info, const BpValue& msg) {
  if (info.connectionid != dataconn_) {
    return;
  }
  handlecafemessage(json::parse(msg.dump()));
}

void MediaApp::ondataclosed(const PeerCallInfo& info) {
  if (dataconn_ == info.connectionid) {
    dataconn_.clear();
  }
  // Cafe owns start/stop. A dropped control channel cannot deliver
  // #broadcast stop, so egress must not keep publishing to Twitch.
  if (!replacingdataconn_) {
    stopgolive();
  }
  setlink("waiting", "waiting for cafe");
}

void MediaApp::onboardtvconnected(const PeerCallInfo& info) {
  auto it = playercalls_.find(info.peer);
  if (it != playercalls_.end() && it->second != info.connectionid && host_) {
    const std::string previous = it->second;
    playercalls_.erase(it);
    host_->closesession(previous, "replaced");
  }
  playercalls_[info.peer] = info.connectionid;
  syncplayerlinkstatus();
}

void MediaApp::attachbroadcastcapture(const PeerCallInfo& info, int audiotracks,
                                      std::string& error) {
  if (!broadcastconn_.empty() && broadcastconn_ != info.connectionid && host_) {
    const std::string previous = broadcastconn_;
    capture_.detach(previous);
    broadcastconn_.clear();
    host_->closesession(previous, "replaced");
  }
  if (capturelosstimer_) {
    loop_.cancel(capturelosstimer_);
    capturelosstimer_ = 0;
  }
  broadcastconn_ = info.connectionid;
  // app.ts wirecafecaptureaudio: on a mismatch video still captures.
  const json* tracks = jsget(info.metadata, "audiotracks");
  std::vector<std::string> roles;
  error.clear();
  if (!tracks || !tracks->is_array()) {
    error = "broadcast call missing audiotracks metadata (update cafe)";
  } else if (tracks->size() != size_t(audiotracks)) {
    error = "broadcast audiotracks lists " + std::to_string(tracks->size()) +
            " tracks, stream has " + std::to_string(audiotracks);
  } else {
    for (size_t i = 0; i < tracks->size(); ++i) {
      const json& role = (*tracks)[i];
      if (role == AUDIO_TRACK_SYNTH || role == AUDIO_TRACK_BOARDTV) {
        roles.push_back(role.get<std::string>());
      } else {
        error = "broadcast audiotracks[" + std::to_string(i) +
                "] unknown role " + jsstring(role);
        break;
      }
    }
  }
  if (!error.empty()) {
    roles.clear();
  }
  capture_.attach(info.connectionid, roles);
}

void MediaApp::onbroadcastoffered(const PeerCallInfo& info, int audiotracks) {
  std::string error;
  attachbroadcastcapture(info, audiotracks, error);
  if (!error.empty()) {
    setlink("error", error);
  }
}

void MediaApp::onbroadcastconnected(const PeerCallInfo& info, int audiotracks) {
  std::string error;
  attachbroadcastcapture(info, audiotracks, error);
  if (!error.empty()) {
    setlink("error", error);
    return;
  }
  setlink("connected", "cafe broadcast capture");
}

void MediaApp::oncallclosed(const PeerCallInfo& info, const std::string&) {
  if (info.purpose == CALL_PURPOSE_BROADCAST) {
    if (info.connectionid == broadcastconn_) {
      capture_.detach(broadcastconn_);
      broadcastconn_.clear();
      armcapturelosstimer();
    }
    return;
  }
  if (info.purpose != CALL_PURPOSE_BOARDTV) {
    return;
  }
  auto it = playercalls_.find(info.peer);
  if (it != playercalls_.end() && it->second == info.connectionid) {
    playercalls_.erase(it);
  }
  syncplayerlinkstatus();
}

// --- cafe messages ---------------------------------------------------------

void MediaApp::handlecafemessage(const json& raw) {
  const json msg = normalizecafemessage(raw);
  if (!msg.is_object()) {
    return;
  }
  const json* typevalue = jsget(msg, "type");
  if (!typevalue || !typevalue->is_string()) {
    return;
  }
  const std::string type = typevalue->get<std::string>();
  if (type.rfind("mediapipe:", 0) != 0) {
    return;
  }

  if (type == "mediapipe:hello") {
    setlink("connected", "cafe hello");
    helloandresume("cafe hello");
    maybeautostartdevfixture();
  } else if (type == "mediapipe:queue:add") {
    queueadd(trim(jsstr(msg, "url")), jsstr(msg, "player"), jsstr(msg, "name"));
  } else if (type == "mediapipe:queue:approve") {
    const auto entry = queue_.approve(jsnum(msg, "index"));
    if (!entry) {
      sendstatus("queue-error", std::string("approve"));
      sendqueuesnapshot();
      return;
    }
    sendstatus("queue-approved", entry->url);
    afterqueuemutate();
    if (!playbackstarted_) {
      if (const auto current = queue_.currenturl()) {
        maybeautostartaftergoto(*current);
      }
    }
  } else if (type == "mediapipe:queue:reject") {
    const auto entry = queue_.reject(jsnum(msg, "index"));
    if (!entry) {
      sendstatus("queue-error", std::string("reject"));
      sendqueuesnapshot();
      return;
    }
    sendstatus("queue-rejected", entry->url);
    afterqueuemutate();
  } else if (type == "mediapipe:queue:skip") {
    queue_.skip();
    sendstatus("queue-skipped");
    afterqueuemutate();
    if (const auto next = queue_.currenturl()) {
      maybeautostartaftergoto(*next);
    } else {
      endcall(false, true);
      setlink("connected", "queue empty");
    }
  } else if (type == "mediapipe:queue:clear") {
    queue_.clear();
    sendstatus("queue-cleared");
    afterqueuemutate();
    endcall(false, false);
    setlink("connected", "queue empty");
  } else if (type == "mediapipe:queue:setlimit") {
    const double limit = queue_.setlimit(jsnum(msg, "limit"));
    sendstatus("queue-limit", jsnumbertostring(limit));
    afterqueuemutate();
  } else if (type == "mediapipe:queue:requestcall") {
    if (playbackstarted_) {
      syncplayerlinkstatus();
    } else if (const auto current = queue_.currenturl()) {
      maybeautostartaftergoto(*current);
    } else {
      sendstatus("waiting-for-url", std::string("queue a URL in cafe first"));
      maybeautostartdevfixture();
    }
  } else if (type == "mediapipe:stream:destset") {
    const json* dest = jsget(msg, "dest");
    if (jstruthy(dest) && dest->is_object()) {
      try {
        mergestreamdest(*dest);
      } catch (const std::exception& err) {
        statusline(std::string("mediapipe: destset failed: ") + err.what());
      }
    }
  } else if (type == "mediapipe:stream:destenable") {
    try {
      json& disk = ensurestreamdisk();
      const std::string id = jsstr(msg, "id");
      const json* enabled = jsget(msg, "enabled");
      for (json& row : disk["destinations"]) {
        if (jsstr(row, "id") == id) {
          row["enabled"] =
              enabled && enabled->is_boolean() && enabled->get<bool>();
          writestreamdisk();
          break;
        }
      }
    } catch (const std::exception& err) {
      statusline(std::string("mediapipe: destenable failed: ") + err.what());
    }
  } else if (type == "mediapipe:stream:destlist") {
    try {
      ensurestreamdisk();
      streamstatusmessage(rtmpstreaming_,
                          rtmpstreaming_ ? "streaming" : "idle");
    } catch (const std::exception& err) {
      statusline(std::string("mediapipe: destlist failed: ") + err.what());
    }
  } else if (type == "mediapipe:stream:encode") {
    try {
      json& disk = ensurestreamdisk();
      json& encode = disk["encode"];
      const json* enhanced = jsget(msg, "enhanced");
      if (enhanced && enhanced->is_boolean()) {
        encode["enhanced"] = enhanced->get<bool>();
      }
      const json* dualformat = jsget(msg, "dualformat");
      if (dualformat && dualformat->is_boolean()) {
        encode["dualformat"] = dualformat->get<bool>();
      }
      const json* crop = jsget(msg, "cropoffsetx");
      if (crop && crop->is_number() && std::isfinite(crop->get<double>())) {
        encode["cropoffsetx"] =
            std::min(1.0, std::max(0.0, crop->get<double>()));
      }
      const json* fps = jsget(msg, "fps");
      if (fps && fps->is_number() && std::isfinite(fps->get<double>())) {
        encode["fps"] =
            std::min(60.0, std::max(15.0, jsround(fps->get<double>())));
      }
      const json* bitratek = jsget(msg, "bitratek");
      if (bitratek && bitratek->is_number() &&
          std::isfinite(bitratek->get<double>())) {
        encode["bitratek"] =
            std::min(8000.0, std::max(500.0, jsround(bitratek->get<double>())));
      }
      writestreamdisk();
      streamstatusmessage(rtmpstreaming_, "encode updated");
    } catch (const std::exception& err) {
      statusline(std::string("mediapipe: encode failed: ") + err.what());
    }
  } else if (type == "mediapipe:stream:golive") {
    startgolive();
  } else if (type == "mediapipe:stream:stop") {
    stopgolive();
  } else if (type == "mediapipe:settings:cookies") {
    const std::string rawbrowser = trim(jsstr(msg, "browser"));
    const std::string browser =
        jsasciilower(rawbrowser) == "off" ? "" : rawbrowser;
    if (!cookiesbrowserallowed(config_.ctx.platform, browser)) {
      sendsettingsstatus(
          "unsupported cookies browser: " +
          (rawbrowser.empty() ? std::string("off") : rawbrowser));
      return;
    }
    try {
      const json saved =
          writesettings(config_.ctx.platform, config_.ctx.settingsfile,
                        {{"cookiesbrowser", jsasciilower(trim(browser))}});
      dm_.setcookiesbrowser(jsstr(saved, "cookiesbrowser"));
      sendsettingsstatus();
    } catch (const std::exception& err) {
      sendsettingsstatus(err.what());
    }
  } else if (type == "mediapipe:settings:cleardownloads") {
    cleardownloadcache();
    sendsettingsstatus();
  } else if (type == "mediapipe:settings:get") {
    sendsettingsstatus();
  } else if (type == "mediapipe:viz:random") {
    std::string presetid;
    std::string error;
    if (!engine_.switchviz(presetid, error)) {
      send({{"type", "mediapipe:viz:status"},
            {"ok", false},
            {"detail",
             error.empty() ? "no audio-only visualizer playing" : error}});
      return;
    }
    send({{"type", "mediapipe:viz:status"},
          {"ok", true},
          {"preset", presetid},
          {"label", formatpresetlabel(presetid)}});
  }
}

void MediaApp::restorehud(const HudSnap& before) {
  if (downloadinflight_) {
    return;
  }
  if (playbackstarted_) {
    setlink("playing", syncplaybackoverlaymeta(currentplaybackurl_, ""));
    return;
  }
  const std::string phase =
      !before.phase.empty() && before.phase != "queue-probe" ? before.phase
                                                             : "connected";
  setlink(phase, before.detail);
}

std::string MediaApp::enqueueone(const std::string& player,
                                 const std::string& name,
                                 const std::string& url,
                                 const std::string& fallback, const json& meta,
                                 std::string& reason) {
  if (queue_.countplayer(player) >= queue_.limit()) {
    return "limit";
  }
  if (jstruthy(jsget(meta, "failed"))) {
    reason = jsstr(meta, "error");
    return "unplayable";
  }
  std::string title = trim(jsstr(meta, "title"));
  if (title.empty() && !fallback.empty()) {
    title = fallback;
  }
  double durationsec = jsnum(meta, "durationsec");
  if (!std::isfinite(durationsec) || durationsec <= 0) {
    const double known = queue_.durationforurl(url);
    if (known > 0) {
      durationsec = known;
    }
  }
  MqQueueMeta payload;
  payload.title = title;
  payload.durationsec = std::isfinite(durationsec) ? durationsec : 0;
  payload.submittedat = double(nowms());
  const json* audioonly = jsget(meta, "audioonly");
  payload.audioonly =
      audioonly && audioonly->is_boolean() && audioonly->get<bool>();
  const bool pend = mqqueueneedspending(*payload.durationsec);
  const MqQueueAddResult result = pend ? queue_.pend(player, name, url, payload)
                                       : queue_.add(player, name, url, payload);
  if (!result.ok) {
    if (result.reason == "limit") {
      return "limit";
    }
    reason = result.reason;
    return "error";
  }
  return pend ? "pending" : "added";
}

void MediaApp::finishsingle(const std::string& outcome,
                            const std::string& reason, const std::string& url,
                            const std::string& player, const HudSnap& before) {
  if (outcome == "added") {
    sendstatus("queue-added", url, player);
    restorehud(before);
    afterqueuemutate();
    if (!playbackstarted_) {
      if (const auto current = queue_.currenturl()) {
        maybeautostartaftergoto(*current);
      }
    }
    return;
  }
  if (outcome == "pending") {
    sendstatus("queue-pending", url, player);
    restorehud(before);
    afterqueuemutate();
    return;
  }
  if (outcome == "limit") {
    sendstatus("queue-error", std::string("limit"), player);
    restorehud(before);
    sendqueuesnapshot();
    return;
  }
  if (outcome == "unplayable") {
    sendstatus("queue-unplayable", reason.empty() ? url : reason, player);
    restorehud(before);
    sendqueuesnapshot();
    return;
  }
  sendstatus("queue-error", reason, player);
  restorehud(before);
  sendqueuesnapshot();
}

void MediaApp::queueadd(const std::string& url, const std::string& player,
                        const std::string& name) {
  const HudSnap before{hudphase_, huddetail_};
  setlink("queue-probe", url);
  sendstatus("queue-probe", url);
  const bool playlist = mqurlisplaylistcontainer(url);
  workers_.spawn([this, url, player, name, before, playlist]() {
    const auto probe = [this](const std::string& entryurl) {
      try {
        return dm_.probeduration(entryurl);
      } catch (const std::exception&) {
        return probefailed();
      }
    };
    const auto single = [this, probe, url, player, name, before]() {
      const json meta = probe(url);
      loop_.post([this, meta, url, player, name, before]() {
        std::string reason;
        const std::string outcome =
            enqueueone(player, name, url, "", meta, reason);
        finishsingle(outcome, reason, url, player, before);
      });
    };
    if (!playlist) {
      single();
      return;
    }
    json expanded = {{"kind", "single"}};
    try {
      expanded = dm_.expandplaylist(url);
    } catch (const std::exception&) {
      expanded = {{"kind", "single"}};
    }
    const json entries = expanded.value("entries", json::array());
    if (jsstr(expanded, "kind") != "playlist" || !entries.is_array() ||
        entries.size() < 2) {
      single();
      return;
    }
    loop_.post([this, url, player, name, before, entries]() {
      beginplaylistscan(url, player, name, before, entries);
    });
  });
}

void MediaApp::beginplaylistscan(const std::string& url,
                                 const std::string& player,
                                 const std::string& name, const HudSnap& before,
                                 const json& entries) {
  // Only read metadata for entries the limit can still accept.
  const double slots = queue_.limit() - queue_.countplayer(player);
  if (slots <= 0) {
    sendstatus("queue-error", std::string("limit"));
    sendstatus("queue-playlist",
               "added=0 pending=0 skipped=" + std::to_string(entries.size()));
    restorehud(before);
    sendqueuesnapshot();
    return;
  }
  auto scan = std::make_shared<PlaylistScan>();
  scan->url = url;
  scan->player = player;
  scan->name = name;
  scan->before = before;
  scan->total = entries.size();
  const size_t wanted = std::min(entries.size(), size_t(slots));
  for (size_t i = 0; i < wanted; ++i) {
    scan->wanted.push_back(entries[i]);
  }
  scan->skipped += int(entries.size() - wanted);
  setlink("queue-probe", "0/" + std::to_string(wanted));
  for (const json& entry : scan->wanted) {
    const std::string id = jsstr(entry, "id");
    if (!id.empty()) {
      scan->listedbykey["id:" + id] = entry;
    }
    const std::string entryurl = jsstr(entry, "url");
    if (!entryurl.empty()) {
      scan->listedbykey[mqqueuenormalizeurl(entryurl)] = entry;
    }
  }
  activescan_ = scan;
  workers_.spawn([this, scan, wanted]() {
    json batch;
    try {
      batch = dm_.probebatch(scan->url, double(wanted));
    } catch (const std::exception&) {
      batch = {{"entries", json::array()}, {"error", "probe failed"}};
    }
    loop_.post([this, scan, batch]() { finishplaylistscan(scan, batch); });
  });
}

void MediaApp::takeentry(const std::shared_ptr<PlaylistScan>& scan,
                         const json& found, int index) {
  const std::string foundid = jsstr(found, "id");
  const std::string foundurl = jsstr(found, "url");
  const std::string batchkey =
      !foundid.empty() ? "id:" + foundid : mqqueuenormalizeurl(foundurl);
  if (scan->takenkeys.count(batchkey)) {
    return;
  }
  scan->takenkeys.insert(batchkey);
  const json* listed = nullptr;
  auto byid = scan->listedbykey.find("id:" + foundid);
  if (byid != scan->listedbykey.end()) {
    listed = &byid->second;
  } else {
    auto byurl = scan->listedbykey.find(mqqueuenormalizeurl(foundurl));
    if (byurl != scan->listedbykey.end()) {
      listed = &byurl->second;
    }
  }
  if (listed) {
    scan->resolvedkeys.insert(mqqueuenormalizeurl(jsstr(*listed, "url")));
  }
  const std::string label =
      trim(std::to_string(index) + "/" + std::to_string(scan->wanted.size()) +
           " " + jsstr(found, "title"));
  if (!downloadinflight_ && !playbackstarted_) {
    setlink("queue-probe", label);
  }
  sendstatus("queue-probe", label);
  // The listing owns the queue url (music.youtube.com keeps its audio ladder).
  const json meta = {{"title", found.value("title", json(""))},
                     {"durationsec", found.value("durationsec", json(0))},
                     {"failed", false},
                     {"error", ""},
                     {"audioonly", found.value("audioonly", json(false))}};
  std::string reason;
  const std::string outcome = enqueueone(
      scan->player, scan->name, listed ? jsstr(*listed, "url") : foundurl,
      listed ? jsstr(*listed, "title") : "", meta, reason);
  if (outcome == "added") {
    scan->added += 1;
  } else if (outcome == "pending") {
    scan->pending += 1;
  } else if (outcome == "unplayable") {
    scan->unplayable += 1;
    if (scan->firstreason.empty()) {
      scan->firstreason = reason;
    }
    return;
  } else {
    if (outcome == "error" && reason == "duplicate") {
      scan->duplicate += 1;
    }
    scan->skipped += 1;
    return;
  }
  // Publish as each track lands so the set fills while the scan runs.
  afterqueuemutate();
  if (!playbackstarted_ && !scan->autostartkicked) {
    if (const auto current = queue_.currenturl()) {
      scan->autostartkicked = true;
      maybeautostartaftergoto(*current);
    }
  }
}

void MediaApp::finishplaylistscan(const std::shared_ptr<PlaylistScan>& scan,
                                  const json& batch) {
  if (activescan_ == scan) {
    activescan_.reset();
  }
  const json entries = batch.value("entries", json::array());
  if (entries.is_array()) {
    for (size_t i = 0; i < entries.size(); ++i) {
      takeentry(scan, entries[i], int(i + 1));
    }
  }
  // yt-dlp prints nothing for an entry it cannot extract.
  const std::string batcherror = jsstr(batch, "error");
  for (const json& entry : scan->wanted) {
    if (scan->resolvedkeys.count(mqqueuenormalizeurl(jsstr(entry, "url")))) {
      continue;
    }
    scan->unplayable += 1;
    if (scan->firstreason.empty()) {
      scan->firstreason =
          batcherror.empty() ? "could not read this track" : batcherror;
    }
  }
  const std::string wanted = std::to_string(scan->wanted.size());
  const std::string total = std::to_string(scan->total);
  if (scan->unplayable > 0) {
    sendstatus("queue-unplayable", std::to_string(scan->unplayable) + " of " +
                                       wanted +
                                       " unplayable: " + scan->firstreason);
  } else if (scan->added + scan->pending == 0) {
    sendstatus("queue-unplayable",
               scan->duplicate > 0
                   ? "all " + total + " already in queue"
                   : "nothing queued from " + total + " tracks");
  }
  sendstatus("queue-playlist",
             "added=" + std::to_string(scan->added) +
                 " pending=" + std::to_string(scan->pending) + " skipped=" +
                 std::to_string(scan->skipped + scan->unplayable));
  restorehud(scan->before);
  afterqueuemutate();
  if (!playbackstarted_ && !scan->autostartkicked &&
      scan->added + scan->pending > 0) {
    if (const auto current = queue_.currenturl()) {
      maybeautostartaftergoto(*current);
    }
  }
}

// --- stream / settings -----------------------------------------------------

json& MediaApp::ensurestreamdisk() {
  if (!streamdisk_) {
    streamdisk_ = readdestinations(config_.ctx.destinationsfile);
  }
  return *streamdisk_;
}

void MediaApp::writestreamdisk() {
  writedestinations(config_.ctx.destinationsfile, *streamdisk_);
}

void MediaApp::streamstatusmessage(bool streaming, const std::string& status) {
  ensurestreamdisk();
  const json& disk = *streamdisk_;
  const std::string trimmed = trim(status);
  if (!trimmed.empty()) {
    statusline("mediapipe: " + trimmed);
  }
  const json encode = disk.value("encode", json::object());
  json destinations = json::array();
  for (const json& d : disk.value("destinations", json::array())) {
    destinations.push_back({{"id", jsstr(d, "id")},
                            {"label", jsstr(d, "label")},
                            {"kind", jsstr(d, "kind")},
                            {"enabled", d.value("enabled", false)},
                            {"keyset", !trim(jsstr(d, "streamkey")).empty()},
                            {"rtmpurl", jsstr(d, "rtmpurl")}});
  }
  json msg = {{"type", "mediapipe:stream:status"},
              {"status", status},
              {"streaming", streaming},
              {"enhanced", encode.value("enhanced", json())},
              {"dualformat", encode.value("dualformat", json())},
              {"cropoffsetx", encode.value("cropoffsetx", json())},
              {"fps", encode.value("fps", json())},
              {"bitratek", encode.value("bitratek", json())},
              {"destinations", destinations}};
  if (streamjobwidth_ > 0) {
    msg["width"] = streamjobwidth_;
  }
  if (streamjobheight_ > 0) {
    msg["height"] = streamjobheight_;
  }
  send(msg);
}

void MediaApp::cancelcapturetimers() {
  if (capturewaittimer_) {
    loop_.cancel(capturewaittimer_);
    capturewaittimer_ = 0;
  }
  if (capturelosstimer_) {
    loop_.cancel(capturelosstimer_);
    capturelosstimer_ = 0;
  }
}

void MediaApp::armcapturelosstimer() {
  if (capturelosstimer_) {
    loop_.cancel(capturelosstimer_);
    capturelosstimer_ = 0;
  }
  if (!broadcastcapturelossshouldstop(false, golivewaiting_, rtmpstreaming_)) {
    return;
  }
  capturelosstimer_ = loop_.after(BROADCAST_CAPTURE_LOSS_MS, [this]() {
    capturelosstimer_ = 0;
    if (!broadcastconn_.empty()) {
      return;
    }
    if (broadcastcapturelossshouldstop(!broadcastconn_.empty(), golivewaiting_,
                                       rtmpstreaming_)) {
      stopgolivewithstatus("capture lost");
    }
  });
}

void MediaApp::startgolive() {
  const uint64_t gen = ++golivegen_;
  cancelcapturetimers();
  golivewaiting_ = true;
  try {
    ensurestreamdisk();
    streamjobwidth_ = BROADCAST_WIDTH;
    streamjobheight_ = BROADCAST_HEIGHT;
    rtmpstreaming_ = false;
    stopegress();
    capturewaitstarted_ = std::chrono::steady_clock::now();
    pollcaptureforgolive(gen);
  } catch (const std::exception& err) {
    golivewaiting_ = false;
    streamjobwidth_ = 0;
    streamjobheight_ = 0;
    rtmpstreaming_ = false;
    streamstatusmessage(
        false,
        std::string("golive read destinations failed: Error: ") + err.what());
  }
}

void MediaApp::pollcaptureforgolive(uint64_t gen) {
  capturewaittimer_ = 0;
  if (gen != golivegen_ || !golivewaiting_ || stopping_) {
    return;
  }
  const bool attached = !broadcastconn_.empty();
  if (broadcastcapturereadytogolive(attached, capture_.hasframe())) {
    golivewaiting_ = false;
    startgoliveegress(gen);
    return;
  }
  const int elapsed =
      int(std::chrono::duration_cast<std::chrono::milliseconds>(
              std::chrono::steady_clock::now() - capturewaitstarted_)
              .count());
  if (broadcastcapturewaittimedout(elapsed)) {
    golivewaiting_ = false;
    streamjobwidth_ = 0;
    streamjobheight_ = 0;
    streamstatusmessage(false, "capture frame timed out");
    return;
  }
  if (attached && host_) {
    host_->requestbroadcastkeyframe(broadcastconn_);
  }
  capturewaittimer_ = loop_.after(BROADCAST_CAPTURE_POLL_MS,
                                  [this, gen]() { pollcaptureforgolive(gen); });
}

void MediaApp::startgoliveegress(uint64_t gen) {
  std::string stage = "read destinations";
  try {
    ensurestreamdisk();
    stage = "start egress";
    streamjobwidth_ = BROADCAST_WIDTH;
    streamjobheight_ = BROADCAST_HEIGHT;
    rtmpstreaming_ = false;
    stopegress();
    const EgressPlan plan =
        planegress(readdestinations(config_.ctx.destinationsfile),
                   BROADCAST_WIDTH, BROADCAST_HEIGHT, true);
    if (!plan.error.empty()) {
      streamjobwidth_ = 0;
      streamjobheight_ = 0;
      streamstatusmessage(false, plan.error);
      return;
    }
    const std::string label = plan.twitch ? "twitch" : plan.destid;
    auto result = std::make_shared<EgressStartResult>();
    EgressJobOpts opts;
    opts.fps = int(plan.fps);
    opts.composeframe = [this]() { return capture_.composeframe(); };
    opts.mixaudio = [this](int16_t* live, int16_t* vod, size_t frames) {
      capture_.mixaudio(live, vod, frames);
    };
    opts.onstderr = [this, gen, label](const std::string& chunk) {
      const std::string text = trim(chunk);
      if (text.empty()) {
        return;
      }
      loop_.post([this, gen, label, text]() {
        if (gen == golivegen_ && rtmpstreaming_) {
          writestatusfile("streaming|" +
                          (label + ": " + text.substr(0, 120)).substr(0, 120));
        }
      });
    };
    opts.onexit = [this, gen, plan](int code) {
      loop_.post([this, gen, plan, code]() {
        if (gen != golivegen_) {
          return;
        }
        const std::string coded = code < 0 ? "?" : std::to_string(code);
        stopegress();
        streamjobwidth_ = 0;
        streamjobheight_ = 0;
        streamstatusmessage(
            false,
            (plan.twitch ? "twitch egress exited " : "egress exited ") + coded);
      });
    };
    workers_.spawn([this, gen, plan, opts, result]() mutable {
      *result = runegressstart(plan, config_.ctx.resourceroot, std::move(opts));
      loop_.post([this, gen, result]() {
        if (gen != golivegen_ || stopping_) {
          return;
        }
        if (!result->error.empty()) {
          streamjobwidth_ = 0;
          streamjobheight_ = 0;
          streamstatusmessage(false, result->error);
          return;
        }
        egress_ = std::move(result->job);
        rtmpstreaming_ = true;
        std::string detail = "streaming " + jsnumbertostring(streamjobwidth_) +
                             "x" + jsnumbertostring(streamjobheight_);
        if (result->dualaudio) {
          detail += "; dual audio live+vod";
        }
        streamstatusmessage(true, detail);
      });
    });
  } catch (const std::exception& err) {
    streamjobwidth_ = 0;
    streamjobheight_ = 0;
    rtmpstreaming_ = false;
    streamstatusmessage(false,
                        "golive " + stage + " failed: Error: " + err.what());
  }
}

void MediaApp::stopgolive() { stopgolivewithstatus("stopped"); }

void MediaApp::stopgolivewithstatus(const std::string& status) {
  cancelcapturetimers();
  golivewaiting_ = false;
  ++golivegen_;
  rtmpstreaming_ = false;
  stopegress();
  streamjobwidth_ = 0;
  streamjobheight_ = 0;
  streamstatusmessage(false, status);
}

void MediaApp::stopegress() {
  if (egress_) {
    egress_->stop();
    egress_.reset();
  }
  rtmpstreaming_ = false;
}

void MediaApp::mergestreamdest(const json& dest) {
  json& disk = ensurestreamdisk();
  json& list = disk["destinations"];
  const std::string id = jsstr(dest, "id");
  const json* enabled = jsget(dest, "enabled");
  json row = {
      {"id", id},
      {"kind", jsstr(dest, "kind")},
      {"label", jsstr(dest, "label")},
      {"rtmpurl", jsstr(dest, "rtmpurl")},
      {"streamkey", trim(jsstr(dest, "streamkey"))},
      {"enabled", enabled && enabled->is_boolean() && enabled->get<bool>()}};
  bool found = false;
  for (json& existing : list) {
    if (jsstr(existing, "id") != id) {
      continue;
    }
    found = true;
    if (!jstruthy(jsget(dest, "streamkey"))) {
      row["streamkey"] = existing.value("streamkey", json(""));
    }
    for (auto it = row.begin(); it != row.end(); ++it) {
      existing[it.key()] = it.value();
    }
    break;
  }
  if (!found) {
    list.push_back(row);
  }
  // Single broadcast path: enabling one dest disables all others.
  if (row["enabled"].get<bool>()) {
    for (json& other : list) {
      if (jsstr(other, "id") != id) {
        other["enabled"] = false;
      }
    }
  }
  writestreamdisk();
}

void MediaApp::sendsettingsstatus(const std::string& detail) {
  try {
    cachebytes_ = jsnum(dm_.readstate(), "cacheBytes");
    if (!std::isfinite(cachebytes_)) {
      cachebytes_ = 0;
    }
  } catch (const std::exception&) {
    // keep last cachebytes
  }
  json payload = {{"type", "mediapipe:settings:status"},
                  {"cookiesbrowser", dm_.readcookiesbrowser()},
                  {"cachebytes", cachebytes_}};
  const std::string trimmed = trim(detail);
  if (!trimmed.empty()) {
    payload["detail"] = trimmed;
  }
  send(payload);
}

void MediaApp::cleardownloadcache() {
  try {
    const json result =
        dm_.clearunuseddownloads(queue_.urls(), currentplaybackurl_);
    const double count = jsnum(result, "deletedCount");
    const double freed = jsnum(result, "freedBytes");
    refreshcachebytes();
    setlink("ready", "cleared " +
                         jsnumbertostring(std::isfinite(count) ? count : 0) +
                         " unused file(s), freed " +
                         formatbytes(std::isfinite(freed) ? freed : 0));
  } catch (const std::exception& err) {
    setlink("error", err.what());
  }
}

} // namespace mediapipe

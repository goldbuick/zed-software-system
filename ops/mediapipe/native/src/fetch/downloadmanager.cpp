#include "fetch/downloadmanager.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <mutex>
#include <set>
#include <stdexcept>
#include <thread>

#include "fetch/mediafiles.h"
#include "fetch/subprocess.h"
#include "fetch/ytdlpargs.h"
#include "fetch/ytdlpoutput.h"
#include "statuslog.h"
#include "store/jsvalue.h"
#include "store/urlnormalize.h"

namespace mediapipe {

namespace fs = std::filesystem;
using json = nlohmann::json;

namespace {

const int MQ_PREP_CONCURRENCY = 4;
const int MQ_PROBE_TIMEOUT_MS = 45000;
const int MQ_PLAYLIST_EXPAND_TIMEOUT_MS = 90000;
// Per yt-dlp try; under MediaApp DOWNLOAD_TIMEOUT_MS (600s).
const int MQ_DOWNLOAD_TIMEOUT_MS = 180000;
const int PREP_RETRY_DELAYS_MS[] = {5000, 15000, 45000};
const auto SHUTDOWN_WAIT = std::chrono::seconds(10);

const char* const COOKIE_BROWSERS[] = {"safari", "chrome",   "firefox",
                                       "brave",  "chromium", "edge"};
const auto COOKIE_JAR_MAX_AGE = std::chrono::seconds(60);

bool isnetscapecookiefile(const fs::path& path) {
  std::ifstream in(path);
  std::string line;
  std::getline(in, line);
  return line.find("Netscape HTTP Cookie File") != std::string::npos;
}

json readjobstate(const DownloadJob& job) {
  return {{"url", job.url},         {"phase", job.phase},
          {"percent", job.percent}, {"status", job.status},
          {"detail", job.detail},   {"path", job.filepath},
          {"error", job.error}};
}

json idleprepstate(const std::string& url = "") {
  return {{"url", url},   {"phase", "idle"}, {"percent", 0}, {"status", "idle"},
          {"detail", ""}, {"path", ""},      {"error", ""}};
}

json readystate(const std::string& url, const RegistryEntry& entry) {
  return {{"url", url},        {"phase", "ready"}, {"percent", 100},
          {"status", "ready"}, {"detail", ""},     {"path", entry.path},
          {"error", ""}};
}

json readypayload(const RegistryEntry& entry) {
  return {{"path", entry.path},       {"title", entry.title},
          {"artist", entry.artist},   {"album", entry.album},
          {"channel", entry.channel}, {"audioOnly", entry.audioonly},
          {"artwork", entry.artwork}, {"duration", 0}};
}

RegistryEntry entryfrompayload(const json& payload) {
  RegistryEntry entry;
  entry.path = payload.at("path").get<std::string>();
  entry.title = payload.at("title").get<std::string>();
  entry.artist = payload.at("artist").get<std::string>();
  entry.album = payload.at("album").get<std::string>();
  entry.channel = payload.at("channel").get<std::string>();
  entry.audioonly = payload.at("audioOnly").get<bool>();
  entry.artwork = payload.at("artwork").get<std::string>();
  return entry;
}

json progress(double percent, const std::string& eta,
              const std::string& status) {
  return {{"percent", percent}, {"eta", eta}, {"status", status}};
}

json probefailure(const std::string& error) {
  return {{"title", ""},
          {"durationsec", 0},
          {"failed", true},
          {"error", error},
          {"audioonly", false}};
}

json probebatchentries(const std::string& text) {
  json entries = json::array();
  for (const auto& line : mqparseprobebatchstdout(text)) {
    entries.push_back({{"id", line.id},
                       {"url", line.url},
                       {"title", line.title},
                       {"durationsec", line.durationsec},
                       {"audioonly", isstaticframevideo(line.width, line.height,
                                                        line.vbrkbps)}});
  }
  return entries;
}

double linenumber(const std::vector<std::string>& lines, size_t index) {
  if (index >= lines.size()) {
    return jsnumber(nullptr);
  }
  const json value = lines[index];
  return jsnumber(&value);
}

void resetjob(DownloadJob& job) {
  job.phase = "idle";
  job.percent = 0;
  job.status = "idle";
  job.detail.clear();
  job.filepath.clear();
  job.title.clear();
  job.error.clear();
  job.cancelled = false;
  job.activestop.reset();
}

bool jobcancelled(const DownloadJob& job) {
  return job.cancelled || job.phase == "idle";
}

} // namespace

DownloadManager::DownloadManager(std::string resourceroot, std::string cachedir,
                                 DownloadEmit emit)
    : resourceroot_(std::move(resourceroot)), cachedir_(std::move(cachedir)),
      ytdlphome_((fs::path(cachedir_) / "ytdlp-home").string()),
      emit_(std::move(emit)), playback_(std::make_shared<DownloadJob>()) {
  if (cachedir_.empty()) {
    throw std::runtime_error("download cache dir required");
  }
  fs::create_directories(cachedir_);
  fs::create_directories(ytdlphome_);
}

DownloadManager::~DownloadManager() { shutdown(); }

void DownloadManager::shutdown() {
  std::vector<std::thread> threads;
  {
    Lock lock(mu_);
    shuttingdown_ = true;
    canceljob(*playback_);
    for (auto& [url, job] : prepjobs_) {
      canceljob(*job);
    }
    retrygen_ += 1;
    cv_.notify_all();
    cv_.wait_for(lock, SHUTDOWN_WAIT, [&] { return workers_ == 0; });
    threads.swap(threads_);
  }
  for (std::thread& thread : threads) {
    if (thread.joinable()) {
      thread.join();
    }
  }
}

void DownloadManager::spawnworker(std::function<void()> work) {
  Lock lock(mu_);
  if (shuttingdown_) {
    return;
  }
  workers_ += 1;
  try {
    // Capacity first so creating the thread cannot fail inside push_back
    // and destroy a still-joinable std::thread.
    threads_.reserve(threads_.size() + 1);
    threads_.push_back(std::thread([this, work = std::move(work)] {
      work();
      Lock done(mu_);
      workers_ -= 1;
      cv_.notify_all();
    }));
  } catch (...) {
    workers_ -= 1;
    cv_.notify_all();
    throw;
  }
}

std::map<std::string, std::string> DownloadManager::ytdlpenv() const {
  return {{"XDG_CACHE_HOME", ytdlphome_}};
}

void DownloadManager::bindcookiejar(YtdlpCtx& ctx) {
  if (ctx.cookiesbrowser.empty() || !mqurlwantscookies(ctx.url)) {
    ctx.cookiesfile.clear();
    return;
  }
  const std::string browser = ctx.cookiesbrowser;
  ctx.cookiesfile = ensurecookiejar(browser, ctx.ytdlp, ctx.jspath);
  ctx.cookiesbrowser.clear();
}

std::string DownloadManager::ensurecookiejar(const std::string& browser,
                                             const std::string& ytdlp,
                                             const std::string& jspath) {
  const fs::path live = fs::path(ytdlphome_) / "cookies.txt";
  const fs::path part = fs::path(ytdlphome_) / "cookies.txt.part";
  std::lock_guard<std::mutex> lock(cookiemu_);
  for (int attempt = 0; attempt < 2; ++attempt) {
    const uint64_t gen = cookiegen_.load();
    std::error_code exists;
    const bool fresh =
        cookiejarbrowser_ == browser && cookiegenseen_ == gen &&
        fs::is_regular_file(live, exists) &&
        std::chrono::steady_clock::now() - cookiejartime_ < COOKIE_JAR_MAX_AGE;
    if (fresh) {
      return live.string();
    }
    if (shuttingdown_.load()) {
      throw std::runtime_error("shutting down");
    }
    std::error_code ec;
    fs::remove(part, ec);
    SubprocessOpts opts;
    opts.argv = buildytdlpcookieexportargs(jspath, browser, part.string());
    opts.argv.insert(opts.argv.begin(), ytdlp);
    opts.cwd = cachedir_;
    opts.env = ytdlpenv();
    opts.timeoutms = MQ_PROBE_TIMEOUT_MS;
    opts.shouldstop = [this] { return shuttingdown_.load(); };
    const SubprocessResult result = runsubprocess(std::move(opts));
    if (cookiegen_.load() != gen) {
      fs::remove(part, ec);
      continue;
    }
    if (!result.spawnerror.empty()) {
      throw std::runtime_error(result.spawnerror);
    }
    if (result.stopped) {
      throw std::runtime_error("cookie export stopped");
    }
    if (result.timedout) {
      throw std::runtime_error("cookie export timed out");
    }
    if (result.code != 0 || !isnetscapecookiefile(part)) {
      fs::remove(part, ec);
      const std::string detail =
          probeerrormessage(result.stderrtext, result.code);
      throw std::runtime_error("cookie export failed: " + detail);
    }
    fs::rename(part, live);
    fs::permissions(live, fs::perms::owner_read | fs::perms::owner_write,
                    fs::perm_options::replace, ec);
    cookiejarbrowser_ = browser;
    cookiegenseen_ = gen;
    cookiejartime_ = std::chrono::steady_clock::now();
    return live.string();
  }
  throw std::runtime_error("cookie export failed: cookies browser changed");
}

DownloadManager::JobPtr
DownloadManager::findprep(const std::string& url) const {
  for (const auto& [key, job] : prepjobs_) {
    if (key == url) {
      return job;
    }
  }
  return nullptr;
}

void DownloadManager::setprep(const std::string& url, const JobPtr& job) {
  for (auto& entry : prepjobs_) {
    if (entry.first == url) {
      entry.second = job;
      return;
    }
  }
  prepjobs_.emplace_back(url, job);
}

void DownloadManager::eraseprep(const std::string& url) {
  prepjobs_.erase(std::remove_if(prepjobs_.begin(), prepjobs_.end(),
                                 [&](const auto& e) { return e.first == url; }),
                  prepjobs_.end());
}

void DownloadManager::claimplayingmedia(const std::string& filepath,
                                        const std::string& artwork) {
  const std::string media = jstrim(filepath);
  playingpath_ = media;
  const std::string art = jstrim(artwork);
  playingartwork_ =
      !art.empty() ? art : (!media.empty() ? resolveartworkpath(media) : "");
}

void DownloadManager::clearplayingmedia() {
  playingpath_.clear();
  playingartwork_.clear();
}

void DownloadManager::setcookiesbrowser(const std::string& browser) {
  Lock lock(mu_);
  const std::string trimmed = jsasciilower(jstrim(browser));
  const bool known =
      std::find(std::begin(COOKIE_BROWSERS), std::end(COOKIE_BROWSERS),
                trimmed) != std::end(COOKIE_BROWSERS);
  cookiesbrowser_ = trimmed.empty() || known ? trimmed : "";
  cookiegen_.fetch_add(1);
  std::error_code ec;
  fs::remove(fs::path(ytdlphome_) / "cookies.txt", ec);
  fs::remove(fs::path(ytdlphome_) / "cookies.txt.part", ec);
}

std::string DownloadManager::readcookiesbrowser() {
  Lock lock(mu_);
  return cookiesbrowser_;
}

json DownloadManager::readstate() {
  Lock lock(mu_);
  return {{"phase", playback_->phase},
          {"percent", playback_->percent},
          {"status", playback_->status},
          {"detail", playback_->detail},
          {"path", playback_->filepath},
          {"error", playback_->error},
          {"cacheBytes", mediafilebytes(cachedir_)}};
}

json DownloadManager::readprepstate() {
  Lock lock(mu_);
  for (const auto& [url, job] : prepjobs_) {
    if (job->phase == "downloading") {
      return readjobstate(*job);
    }
  }
  for (const auto& [url, job] : prepjobs_) {
    const auto it = registry_.find(url);
    if (it != registry_.end()) {
      return readystate(url, it->second);
    }
    if (job->phase == "ready") {
      return readjobstate(*job);
    }
  }
  return idleprepstate();
}

json DownloadManager::listprepstates() {
  Lock lock(mu_);
  json out = json::array();
  for (const auto& [url, job] : prepjobs_) {
    const auto it = registry_.find(url);
    if (it != registry_.end()) {
      out.push_back(readystate(url, it->second));
      continue;
    }
    out.push_back(readjobstate(*job));
  }
  return out;
}

int DownloadManager::countprepdownloading() const {
  int count = 0;
  for (const auto& [url, job] : prepjobs_) {
    if (job->phase == "downloading") {
      count += 1;
    }
  }
  return count;
}

std::vector<std::string> DownloadManager::protectedpaths() const {
  std::vector<std::string> paths;
  for (const auto& [url, entry] : registry_) {
    if (!entry.path.empty()) {
      paths.push_back(entry.path);
    }
    if (!entry.artwork.empty()) {
      paths.push_back(entry.artwork);
    }
  }
  if (!playingpath_.empty()) {
    paths.push_back(playingpath_);
  }
  if (!playingartwork_.empty()) {
    paths.push_back(playingartwork_);
  }
  const auto withart = [&](const std::string& filepath) {
    if (filepath.empty()) {
      return;
    }
    paths.push_back(filepath);
    const std::string art = resolveartworkpath(filepath);
    if (!art.empty()) {
      paths.push_back(art);
    }
  };
  withart(playback_->filepath);
  for (const auto& [url, job] : prepjobs_) {
    withart(job->filepath);
  }
  return paths;
}

void DownloadManager::seedregistryready(const std::string& url,
                                        const RegistryEntry& entry) {
  Lock lock(mu_);
  registry_[url] = entry;
}

const RegistryEntry*
DownloadManager::readregistryready(const std::string& url) {
  const std::string trimmed = jstrim(url);
  if (trimmed.empty()) {
    return nullptr;
  }
  const auto it = registry_.find(trimmed);
  if (it == registry_.end() || it->second.path.empty()) {
    return nullptr;
  }
  if (!fs::exists(it->second.path)) {
    if (!it->second.artwork.empty()) {
      removefilepath(it->second.artwork);
    }
    registry_.erase(it);
    return nullptr;
  }
  return &it->second;
}

json DownloadManager::takeprepready(const std::string& url) {
  Lock lock(mu_);
  const std::string trimmed = jstrim(url);
  if (trimmed.empty()) {
    return nullptr;
  }
  const RegistryEntry* entry = readregistryready(trimmed);
  if (!entry) {
    return nullptr;
  }
  // Claim the playing path so cancelprep / download retries cannot remove
  // the file while the renderer is still opening it. The registry row stays
  // so a duplicate queue slot can reuse it; prunequeuecache drops it.
  claimplayingmedia(entry->path, entry->artwork);
  if (const JobPtr prepjob = findprep(trimmed)) {
    resetjob(*prepjob);
    eraseprep(trimmed);
  }
  return readypayload(*entry);
}

json DownloadManager::prunequeuecache(const std::vector<std::string>& keepurls,
                                      const std::string& playingurl) {
  Lock lock(mu_);
  std::set<std::string> keep;
  for (const std::string& raw : keepurls) {
    const std::string trimmed = jstrim(raw);
    if (!trimmed.empty()) {
      keep.insert(trimmed);
    }
  }
  const std::string playing = jstrim(playingurl);
  if (!playing.empty()) {
    keep.insert(playing);
  }
  int deleted = 0;
  for (auto it = registry_.begin(); it != registry_.end();) {
    if (keep.count(it->first)) {
      ++it;
      continue;
    }
    if (!it->second.path.empty() && removefilepath(it->second.path)) {
      deleted += 1;
    }
    if (!it->second.artwork.empty() && removefilepath(it->second.artwork)) {
      deleted += 1;
    }
    it = registry_.erase(it);
  }
  return {{"deletedCount", deleted}};
}

void DownloadManager::clearprepretry() {
  retrygen_ += 1;
  cv_.notify_all();
  prepretryattempt_ = 0;
}

void DownloadManager::scheduleprepretry(const std::string& url) {
  clearprepretry();
  const int last = static_cast<int>(std::size(PREP_RETRY_DELAYS_MS)) - 1;
  const int delay = PREP_RETRY_DELAYS_MS[std::min(prepretryattempt_, last)];
  prepretryattempt_ += 1;
  const uint64_t gen = retrygen_;
  spawnworker([this, url, delay, gen] {
    Lock lock(mu_);
    const bool fired =
        !cv_.wait_for(lock, std::chrono::milliseconds(delay),
                      [&] { return retrygen_ != gen || shuttingdown_; });
    if (!fired) {
      return;
    }
    const JobPtr job = findprep(url);
    if (job && job->phase == "ready") {
      return;
    }
    if (readregistryready(url)) {
      return;
    }
    const bool allowlong = prepallowlong_;
    const bool audioonly = prepaudioonly_;
    lock.unlock();
    startprep(url, allowlong, audioonly);
  });
}

void DownloadManager::warmejscache() {
  const std::string ytdlp = resolveytdlp(resourceroot_);
  const std::string deno = resolvedeno(resourceroot_);
  if (!fs::exists(ytdlp) || !fs::exists(deno)) {
    return;
  }
  SubprocessOpts opts;
  opts.argv = buildytdlpwarmargs("deno:" + fs::canonical(deno).string());
  opts.argv.insert(opts.argv.begin(), ytdlp);
  opts.env = ytdlpenv();
  opts.shouldstop = [this] { return shuttingdown_.load(); };
  spawnworker([opts] { runsubprocess(opts); });
}

void DownloadManager::canceljob(DownloadJob& job) {
  job.cancelled = true;
  if (job.activestop) {
    job.activestop->store(true);
    job.activestop.reset();
  }
}

void DownloadManager::canceljobpartials(DownloadJob& job) {
  removepartialfiles(cachedir_, protectedpaths());
  if (job.phase == "downloading") {
    resetjob(job);
  } else {
    job.cancelled = false;
  }
}

void DownloadManager::canceldownload() {
  Lock lock(mu_);
  canceljob(*playback_);
  canceljobpartials(*playback_);
  playback_->url.clear();
  if (adoptedprep_) {
    canceljob(*adoptedprep_);
    adoptedprep_.reset();
  }
  cv_.notify_all();
}

void DownloadManager::cancelprep() {
  Lock lock(mu_);
  clearprepretry();
  prepemitarmed_ = false;
  for (auto& [url, job] : prepjobs_) {
    canceljob(*job);
    if (job->phase == "downloading") {
      resetjob(*job);
    } else {
      job->cancelled = false;
    }
  }
  prepjobs_.clear();
  removepartialfiles(cachedir_, protectedpaths());
}

json DownloadManager::clearunuseddownloads(
    const std::vector<std::string>& keepurls, const std::string& playingurl) {
  Lock lock(mu_);
  const uint64_t before = mediafilebytes(cachedir_);
  const json pruned = prunequeuecache(keepurls, playingurl);
  const int deleted = pruned.value("deletedCount", 0) +
                      removepartialfiles(cachedir_, protectedpaths());
  const uint64_t after = mediafilebytes(cachedir_);
  return {{"deletedCount", deleted},
          {"freedBytes", before > after ? before - after : 0}};
}

json DownloadManager::cleardownloads() {
  Lock lock(mu_);
  canceldownload();
  cancelprep();
  registry_.clear();
  clearplayingmedia();
  playback_->filepath.clear();
  playback_->error.clear();
  const uint64_t before = mediafilebytes(cachedir_);
  const int deleted = removemqmediafiles(cachedir_, false);
  fs::create_directories(cachedir_);
  fs::create_directories(ytdlphome_);
  const uint64_t after = mediafilebytes(cachedir_);
  return {{"deletedCount", deleted},
          {"freedBytes", before > after ? before - after : 0}};
}

DownloadManager::Bins DownloadManager::resolvebinaries() const {
  const std::string ytdlp = resolveytdlp(resourceroot_);
  const std::string ffmpeg = resolveffmpeg(resourceroot_);
  const std::string deno = resolvedeno(resourceroot_);
  const auto missing = [](const char* what, const std::string& path) {
    return std::runtime_error(std::string(what) + " binary missing: " + path +
                              ". Run yarn fetch-binaries in ops/mediapipe.");
  };
  if (!fs::exists(ytdlp)) {
    throw missing("yt-dlp", ytdlp);
  }
  if (!fs::exists(ffmpeg)) {
    throw missing("ffmpeg", ffmpeg);
  }
  if (!fs::exists(deno)) {
    throw missing("deno", deno);
  }
  return {ytdlp, "deno:" + fs::canonical(deno).string(),
          fs::path(ffmpeg).parent_path().string(), resolveffprobe(ffmpeg)};
}

void DownloadManager::emitline(DownloadJob& job, const std::string& line) {
  if (line.empty()) {
    return;
  }
  if (line.find('%') != std::string::npos) {
    const auto pct = parsepercent(line);
    if (!pct) {
      return;
    }
    const std::string status = ytdlpprogressstatus(line);
    const std::string eta = parseeta(line);
    // Trace first tick, every 10%, and status changes (stall detection).
    const bool jump = job.percent < 0 || *pct >= job.percent + 10 ||
                      *pct <= 0.05 || status != job.status;
    job.percent = *pct;
    job.status = status;
    job.detail = eta;
    if (jump) {
      tracejson({{"event", "download:progress"},
                 {"url", job.url},
                 {"percent", *pct},
                 {"status", status},
                 {"eta", eta},
                 {"kind", job.progressevent}});
    }
    emit_(job.progressevent, progress(*pct, eta, status));
    return;
  }
  const std::string phase = ytdlplogphase(line);
  if (phase.empty()) {
    return;
  }
  const std::string detail = ytdlplogdetail(line);
  job.status = phase;
  job.detail = detail;
  tracejson({{"event", "download:phase"},
             {"url", job.url},
             {"phase", phase},
             {"detail", detail.substr(0, 120)},
             {"kind", job.progressevent}});
  emit_(job.progressevent, progress(job.percent, detail, phase));
}

std::optional<json> DownloadManager::runjobdownload(const JobPtr& job,
                                                    const std::string& url,
                                                    bool allowlong,
                                                    bool audioonly) {
  Lock lock(mu_);
  const std::string trimmed = jstrim(url);
  if (trimmed.empty()) {
    throw std::runtime_error("url required");
  }
  job->url = trimmed;
  job->error.clear();
  job->filepath.clear();
  job->title.clear();
  job->percent = 0;
  job->status = "extracting";
  job->detail = "starting";
  job->phase = "downloading";
  job->cancelled = false;
  emit_(job->progressevent, progress(0, "starting", "extracting"));
  tracejson({{"event", "download:start"},
             {"url", trimmed},
             {"audioonly", audioonly},
             {"allowlong", allowlong},
             {"cookies", cookiesbrowser_},
             {"kind", job == playback_ ? "playback" : "prep"}});

  const Bins bins = resolvebinaries();
  if (job->cancelled) {
    job->phase = "idle";
    return std::nullopt;
  }
  // One token per run: a cancel stops this run for good, even after
  // resetjob clears `cancelled` for the next start on the same job.
  const auto stop = std::make_shared<std::atomic<bool>>(false);
  job->activestop = stop;

  YtdlpCtx ctx;
  ctx.ytdlp = bins.ytdlp;
  ctx.jspath = bins.jspath;
  ctx.ytdlphome = ytdlphome_;
  ctx.ffdir = bins.ffdir;
  ctx.cachedir = cachedir_;
  ctx.attempt = 1;
  ctx.cookiesbrowser = cookiesbrowser_;
  ctx.url = trimmed;
  ctx.allowlong = allowlong;
  lock.unlock();
  bindcookiejar(ctx);
  lock.lock();
  const auto halted = [&] { return job->cancelled || stop->load(); };

  std::string profile = "video";
  bool success = false;
  std::string outpath;
  YtdlpMeta meta;
  std::string message;
  const auto tries = ytdlpformattriesforurl(trimmed, audioonly);
  for (size_t ti = 0; ti < tries.size(); ++ti) {
    if (halted()) {
      break;
    }
    const YtdlpFormatTry& formattry = tries[ti];
    if (ti > 0) {
      removepartialfiles(cachedir_, protectedpaths());
    }
    job->status = "extracting";
    job->detail = formattry.label;
    emit_(job->progressevent, progress(0, formattry.label, "extracting"));
    profile = formattry.profile;
    const auto trystart = std::chrono::steady_clock::now();
    tracejson({{"event", "download:try"},
               {"url", trimmed},
               {"label", formattry.label},
               {"attempt", int(ti) + 1},
               {"cookies", cookiesbrowser_}});

    outpath.clear();
    meta = YtdlpMeta{};
    std::vector<std::string> errlines;
    SubprocessOpts opts;
    opts.argv = buildytdlpargs(ctx, formattry);
    opts.argv.insert(opts.argv.begin(), ctx.ytdlp);
    opts.cwd = ctx.cachedir;
    opts.env = ytdlpenv();
    opts.timeoutms = MQ_DOWNLOAD_TIMEOUT_MS;
    opts.shouldstop = [&] { return stop->load() || shuttingdown_.load(); };
    opts.onstdoutline = [&](const std::string& line) {
      Lock linelock(mu_);
      if (halted()) {
        return;
      }
      emitline(*job, line);
      meta = captureytdlpmeta(meta, line);
      outpath = captureytdlpoutpath(outpath, line);
    };
    opts.onstderrline = [&](const std::string& line) {
      Lock linelock(mu_);
      if (halted()) {
        return;
      }
      emitline(*job, line);
      if (!jstrim(line).empty()) {
        errlines.push_back(line);
      }
    };
    lock.unlock();
    const SubprocessResult result = runsubprocess(std::move(opts));
    lock.lock();
    const double tryms = std::chrono::duration<double, std::milli>(
                             std::chrono::steady_clock::now() - trystart)
                             .count();
    if (!result.spawnerror.empty()) {
      tracejson({{"event", "download:tryend"},
                 {"url", trimmed},
                 {"label", formattry.label},
                 {"ms", tryms},
                 {"spawnerror", result.spawnerror}});
      throw std::runtime_error(result.spawnerror);
    }
    success = result.code == 0;
    if (result.timedout) {
      message = "yt-dlp timed out after " +
                std::to_string(MQ_DOWNLOAD_TIMEOUT_MS / 1000) + "s";
    } else {
      message = !errlines.empty() ? formatytdlperror(errlines, result.code)
                                  : "yt-dlp exited with status " +
                                        std::to_string(result.code);
    }
    std::string errtail;
    for (size_t i = errlines.size() > 3 ? errlines.size() - 3 : 0;
         i < errlines.size(); ++i) {
      if (!errtail.empty()) {
        errtail += " | ";
      }
      errtail += errlines[i].substr(0, 160);
    }
    tracejson({{"event", "download:tryend"},
               {"url", trimmed},
               {"label", formattry.label},
               {"ms", tryms},
               {"code", result.code},
               {"success", success},
               {"timedout", result.timedout},
               {"errtail", errtail}});
    if (success) {
      break;
    }
  }

  const bool owned = job->activestop == stop;
  if (owned) {
    job->activestop.reset();
  }
  if (!owned || halted()) {
    if (owned) {
      job->phase = "idle";
    }
    return std::nullopt;
  }

  if (success && !outpath.empty() && fs::exists(outpath)) {
    lock.unlock();
    const MediaProbe probe = probemediafile(bins.ffprobe, outpath);
    const bool valid = validatemediafile(outpath, probe);
    const bool audio = mediaisaudioonly(outpath, probe, profile);
    const std::string artwork = resolveartworkpath(outpath);
    lock.lock();
    if (halted()) {
      job->phase = "idle";
      return std::nullopt;
    }
    if (valid) {
      job->filepath = outpath;
      job->title = meta.title;
      job->percent = 100;
      job->status = "downloading";
      job->detail.clear();
      emit_(job->progressevent, progress(100, "", "downloading"));
      job->phase = "ready";
      RegistryEntry entry;
      entry.path = outpath;
      entry.title = meta.title;
      entry.artist = meta.artist;
      entry.album = meta.album;
      entry.channel = meta.channel;
      entry.audioonly = audio;
      entry.artwork = artwork;
      const json payload = readypayload(entry);
      if (job == playback_) {
        claimplayingmedia(entry.path, entry.artwork);
      }
      emit_(job->readyevent, payload);
      return std::optional<json>(std::in_place, payload);
    }
    message = "downloaded file failed media validation";
  }

  job->error = message;
  job->phase = "error";
  emit_(job->errorevent, {{"message", message}});
  return std::nullopt;
}

void DownloadManager::startdownload(
    const std::string& url, bool allowlong, bool audioonly,
    const std::function<void(const json&)>& respond) {
  Lock lock(mu_);
  const std::string trimmed = jstrim(url);
  // Adopt an in-flight prep for this URL instead of canceling it -- short
  // clips otherwise thrash when the playhead catches the lead download.
  const JobPtr prepjob = findprep(trimmed);
  bool adoptfailed = false;
  if (prepjob && prepjob->phase == "downloading" && prepjob->running) {
    // Drive the playback HUD from the prep job; canceldownload can stop it.
    prepjob->progressevent = "mq-download-progress";
    prepjob->readyevent = "mq-download-ready";
    prepjob->errorevent = "mq-download-error";
    adoptedprep_ = prepjob;
    emit_(prepjob->progressevent,
          progress(prepjob->percent, prepjob->detail, prepjob->status));
    const auto deadline = std::chrono::steady_clock::now() +
                          std::chrono::milliseconds(MQ_DOWNLOAD_TIMEOUT_MS);
    const bool finished = cv_.wait_until(
        lock, deadline, [&] { return !prepjob->running || shuttingdown_; });
    adoptedprep_.reset();
    if (!finished && prepjob->running) {
      canceljob(*prepjob);
      cv_.notify_all();
      cv_.wait_for(lock, std::chrono::seconds(5),
                   [&] { return !prepjob->running || shuttingdown_; });
      adoptfailed = true;
    }
  }
  canceljob(*playback_);
  canceljobpartials(*playback_);
  playback_->url.clear();
  resetjob(*playback_);
  playback_->progressevent = "mq-download-progress";
  playback_->readyevent = "mq-download-ready";
  playback_->errorevent = "mq-download-error";
  const json state = readstate();
  lock.unlock();
  // The response goes out before any ready / error event for this start.
  respond(state);

  try {
    lock.lock();
    if (adoptfailed && !readregistryready(trimmed)) {
      playback_->url = trimmed;
      playback_->error = "download timed out";
      playback_->phase = "error";
      emit_("mq-download-error", {{"message", playback_->error}});
      return;
    }
    if (const RegistryEntry* cached = readregistryready(trimmed)) {
      playback_->url = trimmed;
      playback_->filepath = cached->path;
      playback_->title = cached->title;
      playback_->percent = 100;
      playback_->status = "downloading";
      playback_->detail.clear();
      playback_->phase = "ready";
      claimplayingmedia(cached->path, cached->artwork);
      emit_(playback_->readyevent, readypayload(*cached));
      return;
    }
    lock.unlock();
    runjobdownload(playback_, url, allowlong, audioonly);
  } catch (const std::exception& err) {
    if (!lock.owns_lock()) {
      lock.lock();
    }
    playback_->error = err.what();
    playback_->phase = "error";
    emit_("mq-download-error", {{"message", playback_->error}});
  }
}

json DownloadManager::startprep(const std::string& url, bool allowlong,
                                bool audioonly) {
  Lock lock(mu_);
  const std::string trimmed = jstrim(url);
  if (trimmed.empty() || shuttingdown_) {
    return readprepstate();
  }

  if (const RegistryEntry* ready = readregistryready(trimmed)) {
    JobPtr job = findprep(trimmed);
    if (!job) {
      job = std::make_shared<DownloadJob>();
    }
    job->url = trimmed;
    job->phase = "ready";
    job->percent = 100;
    job->status = "ready";
    job->filepath = ready->path;
    job->title = ready->title;
    setprep(trimmed, job);
    return readjobstate(*job);
  }

  const JobPtr existing = findprep(trimmed);
  if (existing && existing->phase == "downloading") {
    return readjobstate(*existing);
  }

  if (countprepdownloading() >= MQ_PREP_CONCURRENCY) {
    json queued = idleprepstate(trimmed);
    queued["status"] = "queued";
    return queued;
  }

  const JobPtr job = std::make_shared<DownloadJob>();
  job->url = trimmed;
  job->phase = "downloading";
  job->progressevent = "mq-prep-progress";
  job->readyevent = "mq-prep-ready";
  job->errorevent = "mq-prep-error";
  job->running = true;
  setprep(trimmed, job);
  prepemitarmed_ = true;
  prepallowlong_ = allowlong;
  prepaudioonly_ = audioonly;
  clearprepretry();

  spawnworker([this, job, trimmed, allowlong, audioonly] {
    std::optional<json> payload;
    bool failed = false;
    try {
      payload = runjobdownload(job, trimmed, allowlong, audioonly);
    } catch (const std::exception&) {
      failed = true;
    }
    Lock done(mu_);
    job->running = false;
    cv_.notify_all();
    if (!failed && jobcancelled(*job)) {
      return;
    }
    if (payload) {
      registry_[trimmed] = entryfrompayload(*payload);
      prepretryattempt_ = 0;
      return;
    }
    if (findprep(trimmed) == job && prepemitarmed_ && !shuttingdown_) {
      scheduleprepretry(trimmed);
    }
  });

  return readjobstate(*job);
}

json DownloadManager::probeduration(const std::string& url) {
  const std::string trimmed = jstrim(url);
  if (trimmed.empty()) {
    return probefailure("url required");
  }
  YtdlpCtx ctx;
  {
    Lock lock(mu_);
    const Bins bins = resolvebinaries();
    ctx.ytdlp = bins.ytdlp;
    ctx.jspath = bins.jspath;
    ctx.ffdir = bins.ffdir;
    ctx.cookiesbrowser = cookiesbrowser_;
  }
  ctx.ytdlphome = ytdlphome_;
  ctx.cachedir = cachedir_;
  ctx.url = trimmed;
  const std::string cookies = ctx.cookiesbrowser;
  try {
    bindcookiejar(ctx);
  } catch (const std::exception& err) {
    return probefailure(err.what());
  }
  SubprocessOpts opts;
  opts.argv = buildytdlpprobeargs(ctx);
  opts.argv.insert(opts.argv.begin(), ctx.ytdlp);
  opts.cwd = cachedir_;
  opts.env = ytdlpenv();
  opts.timeoutms = MQ_PROBE_TIMEOUT_MS;
  opts.shouldstop = [this] { return shuttingdown_.load(); };
  const auto t0 = std::chrono::steady_clock::now();
  tracejson(
      {{"event", "playlist:probe"}, {"url", trimmed}, {"cookies", cookies}});
  const SubprocessResult result = runsubprocess(std::move(opts));
  tracejson({{"event", "playlist:probeend"},
             {"url", trimmed},
             {"ms", std::chrono::duration<double, std::milli>(
                        std::chrono::steady_clock::now() - t0)
                        .count()},
             {"code", result.code},
             {"timedout", result.timedout}});
  if (!result.spawnerror.empty()) {
    return probefailure(result.spawnerror);
  }
  if (result.timedout) {
    return probefailure("probe timed out");
  }
  if (result.code != 0) {
    return probefailure(probeerrormessage(result.stderrtext, result.code));
  }
  std::vector<std::string> lines;
  LineSplitter splitter([&](const std::string& line) {
    const std::string trimmedline = jstrim(line);
    if (!trimmedline.empty()) {
      lines.push_back(trimmedline);
    }
  });
  splitter.feed(result.stdouttext.data(), result.stdouttext.size());
  splitter.flush();
  const double durationsec = linenumber(lines, 1);
  return {{"title", lines.empty() ? "" : lines[0]},
          {"durationsec", std::isfinite(durationsec) ? durationsec : 0},
          {"failed", false},
          {"error", ""},
          {"audioonly",
           isstaticframevideo(linenumber(lines, 2), linenumber(lines, 3),
                              linenumber(lines, 4))}};
}

json DownloadManager::probebatch(const std::string& url, double count) {
  const std::string trimmed = jstrim(url);
  if (trimmed.empty() || count < 1) {
    return {{"entries", json::array()}, {"error", "url required"}};
  }
  YtdlpCtx ctx;
  {
    Lock lock(mu_);
    const Bins bins = resolvebinaries();
    ctx.ytdlp = bins.ytdlp;
    ctx.jspath = bins.jspath;
    ctx.ffdir = bins.ffdir;
    ctx.cookiesbrowser = cookiesbrowser_;
  }
  ctx.ytdlphome = ytdlphome_;
  ctx.cachedir = cachedir_;
  ctx.url = trimmed;
  const std::string cookies = ctx.cookiesbrowser;
  try {
    bindcookiejar(ctx);
  } catch (const std::exception& err) {
    return {{"entries", json::array()}, {"error", err.what()}};
  }
  int resolved = 0;
  const auto total = static_cast<int64_t>(count);
  SubprocessOpts opts;
  opts.argv = buildytdlpprobebatchargs(ctx, count);
  opts.argv.insert(opts.argv.begin(), ctx.ytdlp);
  opts.cwd = cachedir_;
  opts.env = ytdlpenv();
  opts.timeoutms = static_cast<int>(probebatchtimeoutms(count));
  opts.shouldstop = [this] { return shuttingdown_.load(); };
  // yt-dlp prints a line the moment it resolves an entry; report each one.
  opts.onstdoutline = [&](const std::string& line) {
    for (const json& entry : probebatchentries(line)) {
      resolved += 1;
      emit_("mq-probe-progress",
            {{"index", resolved}, {"total", total}, {"entry", entry}});
    }
  };
  const auto t0 = std::chrono::steady_clock::now();
  tracejson({{"event", "playlist:batch"},
             {"url", trimmed},
             {"count", count},
             {"cookies", cookies}});
  const SubprocessResult result = runsubprocess(std::move(opts));
  tracejson({{"event", "playlist:batchend"},
             {"url", trimmed},
             {"ms", std::chrono::duration<double, std::milli>(
                        std::chrono::steady_clock::now() - t0)
                        .count()},
             {"code", result.code},
             {"timedout", result.timedout},
             {"resolved", resolved}});
  if (!result.spawnerror.empty()) {
    return {{"entries", json::array()}, {"error", result.spawnerror}};
  }
  const json entries = probebatchentries(result.stdouttext);
  if (result.timedout) {
    return {{"entries", entries}, {"error", "metadata scan timed out"}};
  }
  // --ignore-errors exits non-zero when any entry failed, so a bad code
  // describes the missing entries rather than the run as a whole.
  const std::string error =
      result.stderrtext.find("ERROR:") != std::string::npos
          ? probeerrormessage(result.stderrtext, result.code)
          : "";
  return {{"entries", entries}, {"error", error}};
}

json DownloadManager::expandplaylist(const std::string& url) {
  const json single = {{"kind", "single"}};
  const std::string trimmed = jstrim(url);
  if (trimmed.empty()) {
    return single;
  }
  YtdlpCtx ctx;
  {
    Lock lock(mu_);
    const Bins bins = resolvebinaries();
    ctx.ytdlp = bins.ytdlp;
    ctx.jspath = bins.jspath;
    ctx.ffdir = bins.ffdir;
    ctx.cookiesbrowser = cookiesbrowser_;
  }
  ctx.ytdlphome = ytdlphome_;
  ctx.cachedir = cachedir_;
  ctx.url = trimmed;
  const std::string cookies = ctx.cookiesbrowser;
  bindcookiejar(ctx);
  SubprocessOpts opts;
  opts.argv = buildytdlpplaylistargs(ctx);
  opts.argv.insert(opts.argv.begin(), ctx.ytdlp);
  opts.cwd = cachedir_;
  opts.env = ytdlpenv();
  opts.timeoutms = MQ_PLAYLIST_EXPAND_TIMEOUT_MS;
  opts.shouldstop = [this] { return shuttingdown_.load(); };
  const auto t0 = std::chrono::steady_clock::now();
  tracejson(
      {{"event", "playlist:expand"}, {"url", trimmed}, {"cookies", cookies}});
  const SubprocessResult result = runsubprocess(std::move(opts));
  tracejson({{"event", "playlist:expandend"},
             {"url", trimmed},
             {"ms", std::chrono::duration<double, std::milli>(
                        std::chrono::steady_clock::now() - t0)
                        .count()},
             {"code", result.code},
             {"timedout", result.timedout}});
  if (!result.spawnerror.empty() || result.timedout || result.stopped) {
    return single;
  }
  const auto entries = mqparseplaylistflatstdout(result.stdouttext, trimmed);
  if (entries.size() < 2) {
    return single;
  }
  json out = {{"kind", "playlist"}, {"entries", json::array()}};
  for (const auto& entry : entries) {
    out["entries"].push_back({{"id", entry.id},
                              {"url", entry.url},
                              {"title", entry.title},
                              {"durationsec", entry.durationsec}});
  }
  return out;
}

} // namespace mediapipe

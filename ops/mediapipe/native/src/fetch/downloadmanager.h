#pragma once

#include <atomic>
#include <chrono>
#include <condition_variable>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include <nlohmann/json.hpp>

#include "fetch/ytdlpargs.h"

namespace mediapipe {

// Event names / payloads match the cafe mediapipe protocol.
using DownloadEmit =
    std::function<void(const std::string& event, const nlohmann::json&)>;

struct DownloadJob {
  std::string url;
  std::string phase = "idle";
  double percent = 0;
  std::string status = "idle";
  std::string detail;
  std::string filepath;
  std::string title;
  std::string error;
  bool cancelled = false;
  // Stop token for the yt-dlp run that currently owns this job.
  std::shared_ptr<std::atomic<bool>> activestop;
  // A worker thread is still running this job (TS `activethread`).
  bool running = false;
  std::string progressevent = "mq-download-progress";
  std::string readyevent = "mq-download-ready";
  std::string errorevent = "mq-download-error";
};

struct RegistryEntry {
  std::string path;
  std::string title;
  std::string artist;
  std::string album;
  std::string channel;
  bool audioonly = false;
  std::string artwork;
};

// Port of ops/mediapipe/src/main/lib/download.ts DownloadManager. Public
// methods are thread-safe; start/probe/expand block and belong on a worker.
class DownloadManager {
public:
  DownloadManager(std::string resourceroot, std::string cachedir,
                  DownloadEmit emit);
  ~DownloadManager();
  DownloadManager(const DownloadManager&) = delete;
  DownloadManager& operator=(const DownloadManager&) = delete;

  // Cancels every job + retry timer and waits (bounded) for worker threads.
  void shutdown();

  void setcookiesbrowser(const std::string& browser);
  std::string readcookiesbrowser();
  nlohmann::json readstate();
  nlohmann::json readprepstate();
  nlohmann::json listprepstates();
  nlohmann::json takeprepready(const std::string& url);
  nlohmann::json prunequeuecache(const std::vector<std::string>& keepurls,
                                 const std::string& playingurl);
  nlohmann::json clearunuseddownloads(const std::vector<std::string>& keepurls,
                                      const std::string& playingurl);
  nlohmann::json cleardownloads();
  void canceldownload();
  void cancelprep();
  void warmejscache();
  void seedregistryready(const std::string& url, const RegistryEntry& entry);

  // Calls respond(readstate()) once playback is reset, then runs the job.
  void startdownload(const std::string& url, bool allowlong, bool audioonly,
                     const std::function<void(const nlohmann::json&)>& respond);
  nlohmann::json startprep(const std::string& url, bool allowlong,
                           bool audioonly);
  nlohmann::json probeduration(const std::string& url);
  nlohmann::json probebatch(const std::string& url, double count);
  nlohmann::json expandplaylist(const std::string& url);

private:
  using JobPtr = std::shared_ptr<DownloadJob>;
  using Lock = std::unique_lock<std::recursive_mutex>;

  struct Bins {
    std::string ytdlp;
    std::string jspath;
    std::string ffdir;
    std::string ffprobe;
  };

  Bins resolvebinaries() const;
  JobPtr findprep(const std::string& url) const;
  void setprep(const std::string& url, const JobPtr& job);
  void eraseprep(const std::string& url);
  void claimplayingmedia(const std::string& filepath,
                         const std::string& artwork);
  void clearplayingmedia();
  std::vector<std::string> protectedpaths() const;
  const RegistryEntry* readregistryready(const std::string& url);
  int countprepdownloading() const;
  void canceljob(DownloadJob& job);
  void canceljobpartials(DownloadJob& job);
  void clearprepretry();
  void scheduleprepretry(const std::string& url);
  void emitline(DownloadJob& job, const std::string& line);
  std::optional<nlohmann::json> runjobdownload(const JobPtr& job,
                                               const std::string& url,
                                               bool allowlong, bool audioonly);
  void spawnworker(std::function<void()> work);
  std::map<std::string, std::string> ytdlpenv() const;
  // One browser read, then yt-dlp jobs share the Netscape file.
  void bindcookiejar(YtdlpCtx& ctx);
  std::string ensurecookiejar(const std::string& browser,
                              const std::string& ytdlp,
                              const std::string& jspath);

  const std::string resourceroot_;
  const std::string cachedir_;
  const std::string ytdlphome_;
  const DownloadEmit emit_;

  mutable std::recursive_mutex mu_;
  std::condition_variable_any cv_;
  std::atomic<bool> shuttingdown_{false};
  int workers_ = 0;
  // Joined by shutdown. Detach would let a worker touch this after destroy.
  std::vector<std::thread> threads_;

  std::string cookiesbrowser_;
  // Export-only. Download / probe / playlist jobs do not take this.
  std::mutex cookiemu_;
  std::string cookiejarbrowser_;
  std::chrono::steady_clock::time_point cookiejartime_{};
  uint64_t cookiegenseen_ = 0;
  std::atomic<uint64_t> cookiegen_{0};
  JobPtr playback_;
  // Prep job startdownload is waiting on (promoted to mq-download-*).
  JobPtr adoptedprep_;
  // Insertion-ordered like the TS Map.
  std::vector<std::pair<std::string, JobPtr>> prepjobs_;
  std::map<std::string, RegistryEntry> registry_;
  std::string playingpath_;
  std::string playingartwork_;
  uint64_t retrygen_ = 0;
  int prepretryattempt_ = 0;
  bool prepemitarmed_ = false;
  bool prepallowlong_ = false;
  bool prepaudioonly_ = false;
};

} // namespace mediapipe

#pragma once

#include <condition_variable>
#include <cstdint>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <set>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

#include "egress/egressjob.h"
#include "fetch/downloadmanager.h"
#include "media/broadcastcapture.h"
#include "media/tvengine.h"
#include "peer/loop.h"
#include "peer/peerhost.h"
#include "rpc/rpc.h"
#include "store/queuestate.h"

namespace mediapipe {

struct MediaAppConfig {
  RpcContext ctx;
  std::string fontpath;
  std::string presetsdir;
  // MP_PEER_ID_FILE / MQ_PEER_ID_FILE, MQ_STATUS_TEXT_FILE,
  // MQ_DEV_PLAYBACK_PATH, MQ_COOKIES_BROWSER (dev harness hooks).
  std::string peeridfile;
  std::string statusfile;
  std::string devplaybackpath;
  std::string envcookies;
};

// Blocking DownloadManager calls run here; results hop back with Loop::post.
class AppWorkers {
public:
  void spawn(std::function<void()> work);
  // Bounded: DownloadManager::shutdown already stopped every child process.
  void wait();

private:
  std::mutex mu_;
  std::condition_variable cv_;
  int active_ = 0;
};

// Headless control plane: port of ops/mediapipe/ui/app.ts on the Loop
// thread, driving PeerHost (signaling / calls / data) and TvEngine (board TV).
class MediaApp : public PeerHostEvents {
public:
  MediaApp(Loop& loop, MediaAppConfig config);
  ~MediaApp() override;
  MediaApp(const MediaApp&) = delete;
  MediaApp& operator=(const MediaApp&) = delete;

  // Loop thread.
  void boot();
  void shutdown();
  int exitcode() const { return exitcode_; }

  void onsignalopen(const std::string& peerid) override;
  void onsignallost(const std::string& reason) override;
  void onsignalfatal(const std::string& reason) override;
  void ondataopen(const PeerCallInfo& info) override;
  void ondatamessage(const PeerCallInfo& info, const BpValue& msg) override;
  void ondataclosed(const PeerCallInfo& info) override;
  void onboardtvconnected(const PeerCallInfo& info) override;
  void onbroadcastoffered(const PeerCallInfo& info, int audiotracks) override;
  void onbroadcastconnected(const PeerCallInfo& info, int audiotracks) override;
  void oncallclosed(const PeerCallInfo& info,
                    const std::string& reason) override;

private:
  using Done = std::function<void()>;
  struct PlaylistScan;
  struct HudSnap {
    std::string phase;
    std::string detail;
  };

  // HUD / status
  void setlink(const std::string& phase, const std::string& detail = "");
  void writestatusfile(const std::string& text);
  void sendstatus(const std::string& status,
                  const std::optional<std::string>& detail = std::nullopt,
                  const std::string& player = "");
  void send(const nlohmann::json& msg);
  void syncplayerlinkstatus();
  std::string syncplaybackoverlaymeta(const std::string& url,
                                      const std::string& path);
  void clearplaybackmeta();
  void applyreadyplaybackmeta(const nlohmann::json& ready);
  std::string shortenerr(const std::string& message) const;

  // queue
  void sendqueuesnapshot();
  void persistqueue();
  void afterqueuemutate();
  void prunequeuecache();
  void reconcileprep();
  void startpreppoll();
  void clearpreppoll();
  void refreshcachebytes();
  void helloandresume(const std::string& detail);
  void advancenextitem();

  // playback
  void maybeautostartaftergoto(const std::string& url);
  void drainnext();
  void maybeautostartdevfixture();
  void startplayback(const std::string& url, Done done);
  void ondownloadfinished(uint64_t gen);
  void playfile(uint64_t gen, const std::string& url, const std::string& path,
                bool audioonly, const std::string& artwork, Done done);
  void failplayback(const std::string& path, const std::string& error,
                    Done done);
  void onplaybackended(uint64_t token, const std::string& error);
  void endcall(bool natural, bool keepplayers);

  // download progress HUD
  void handledownloadprogress(const nlohmann::json& payload);
  void startdownloadpoll();
  void cleardownloadpoll();
  void cleardownloadpulse();
  void ensureextractpulse();
  void ensuretranscodepulse();
  void beginextractphase(const std::string& step);
  void clearextractphase();
  std::string extractdetaillabel() const;

  // DownloadManager events (posted from worker threads)
  void ondmevent(uint64_t downloadgen, const std::string& event,
                 const nlohmann::json& payload);

  // cafe messages
  void handlecafemessage(const nlohmann::json& raw);
  void queueadd(const std::string& url, const std::string& player,
                const std::string& name);
  void restorehud(const HudSnap& before);
  std::string enqueueone(const std::string& player, const std::string& name,
                         const std::string& url, const std::string& fallback,
                         const nlohmann::json& meta, std::string& reason);
  void finishsingle(const std::string& outcome, const std::string& reason,
                    const std::string& url, const std::string& player,
                    const HudSnap& before);
  void beginplaylistscan(const std::string& url, const std::string& player,
                         const std::string& name, const HudSnap& before,
                         const nlohmann::json& entries);
  void takeentry(const std::shared_ptr<PlaylistScan>& scan,
                 const nlohmann::json& found, int index);
  void finishplaylistscan(const std::shared_ptr<PlaylistScan>& scan,
                          const nlohmann::json& batch);

  // stream / settings
  nlohmann::json& ensurestreamdisk();
  void writestreamdisk();
  void streamstatusmessage(bool streaming, const std::string& status);
  void attachbroadcastcapture(const PeerCallInfo& info, int audiotracks,
                              std::string& error);
  void startgolive();
  void startgoliveegress(uint64_t gen);
  void pollcaptureforgolive(uint64_t gen);
  void cancelcapturetimers();
  void armcapturelosstimer();
  void stopgolive();
  void stopgolivewithstatus(const std::string& status);
  // index.ts stopegressinternal.
  void stopegress();
  void mergestreamdest(const nlohmann::json& dest);
  void sendsettingsstatus(const std::string& detail = "");
  void cleardownloadcache();

  Loop& loop_;
  MediaAppConfig config_;
  AppWorkers workers_;
  DownloadManager dm_;
  TvEngine engine_;
  // Outlives host_ (track callbacks) and egress_ (pump threads).
  BroadcastCapture capture_;
  std::unique_ptr<EgressJob> egress_;
  std::unique_ptr<PeerHost> host_;
  MqQueue queue_;
  int exitcode_ = 0;
  bool stopping_ = false;

  std::string localpeerid_;
  bool signalopen_ = false;
  std::string dataconn_;
  // Board TV calls by peer id -> connection id (app.ts playercalls).
  std::map<std::string, std::string> playercalls_;

  std::string hudphase_;
  std::string huddetail_;
  std::string printedlink_;

  bool playbackstarted_ = false;
  std::string pendinggotourl_;
  bool gotodraining_ = false;
  uint64_t generation_ = 0;
  uint64_t activetoken_ = 0;
  std::string currentplaybackurl_;
  std::string currenttitle_;
  std::string currentartist_;
  std::string currentalbum_;
  std::string currentchannel_;
  bool currentaudioonly_ = false;
  double cachebytes_ = 0;

  bool downloadinflight_ = false;
  double lastdownloadpct_ = -1;
  std::string lastdownloadlabel_;
  uint64_t downloadgen_ = 0;
  std::string downloadurl_;
  std::optional<nlohmann::json> downloadready_;
  std::string downloaderror_;
  Done downloaddone_;
  uint64_t downloadtimeout_ = 0;
  uint64_t downloadpoll_ = 0;
  uint64_t transcodepulse_ = 0;
  uint64_t extractpulse_ = 0;
  int64_t extractstartedat_ = 0;
  std::string extractstep_ = "starting";

  uint64_t preppoll_ = 0;
  std::set<std::string> prepreadurls_;
  std::map<std::string, double> prepdownloading_;

  std::shared_ptr<PlaylistScan> activescan_;
  std::optional<nlohmann::json> streamdisk_;
  std::string broadcastconn_;
  bool replacingdataconn_ = false;
  // app.ts rtmpstreaming / streamjobwidth / streamjobheight.
  bool rtmpstreaming_ = false;
  bool golivewaiting_ = false;
  double streamjobwidth_ = 0;
  double streamjobheight_ = 0;
  // Bumped by every golive/stop; stale egress starts are discarded.
  uint64_t golivegen_ = 0;
  uint64_t capturewaittimer_ = 0;
  uint64_t capturelosstimer_ = 0;
  std::chrono::steady_clock::time_point capturewaitstarted_{};
};

} // namespace mediapipe

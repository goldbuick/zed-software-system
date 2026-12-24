#pragma once

#include <map>
#include <memory>
#include <string>

#include <nlohmann/json.hpp>

#include "media/mediatypes.h"
#include "peer/binarypack.h"
#include "peer/callpurpose.h"
#include "peer/loop.h"

namespace mediapipe {

class PeerJsSignal;
struct PeerSession;

// Matches ops/mediapipe/ui/playercallice.ts PLAYER_CALL_DISCONNECT_MS.
const int PLAYER_CALL_DISCONNECT_MS = 3000;

struct PeerCallInfo {
  std::string connectionid;
  std::string peer;
  // "boardtv" / "broadcast" for media calls, "data" for DataConnections.
  std::string purpose;
  nlohmann::json metadata;
};

// All callbacks run on the Loop thread.
class PeerHostEvents {
public:
  virtual ~PeerHostEvents() = default;
  virtual void onsignalopen(const std::string& peerid) = 0;
  // Signaling dropped; PeerHost reconnects on its own. Calls stay up.
  // LEAVE/EXPIRE from PeerServer are signaling-plane only and do not close
  // established DataConnections or MediaConnections.
  virtual void onsignallost(const std::string& reason) = 0;
  // The id cannot be claimed (ID-TAKEN on first open, INVALID-KEY).
  virtual void onsignalfatal(const std::string& reason) = 0;
  virtual void ondataopen(const PeerCallInfo& info) = 0;
  virtual void ondatamessage(const PeerCallInfo& info, const BpValue& msg) = 0;
  virtual void ondataclosed(const PeerCallInfo& info) = 0;
  virtual void onboardtvconnected(const PeerCallInfo& info) = 0;
  // Broadcast offer accepted; attach capture before ICE media can arrive.
  virtual void onbroadcastoffered(const PeerCallInfo& info,
                                  int audiotracks) = 0;
  // Media now flows to the BroadcastSink; audiotracks is the number of
  // audio m-lines answered (metadata.audiotracks must match it).
  virtual void onbroadcastconnected(const PeerCallInfo& info,
                                    int audiotracks) = 0;
  virtual void oncallclosed(const PeerCallInfo& info,
                            const std::string& reason) = 0;
};

// PeerJS 1.5.5 answerer on one sticky id: signaling socket + reconnect,
// DataConnections (BinaryPack + chunker), board TV calls fed from a shared
// BoardTvSource, and receive-only H264 + opus broadcast calls.
class PeerHost {
public:
  PeerHost(Loop& loop, std::string peerid, BoardTvSource& boardtv,
           BroadcastSink& broadcast, PeerHostEvents& events);
  ~PeerHost();
  PeerHost(const PeerHost&) = delete;
  PeerHost& operator=(const PeerHost&) = delete;

  void start();
  void shutdown();

  const std::string& peerid() const { return peerid_; }
  bool senddata(const std::string& connectionid, const BpValue& value);
  void closesession(const std::string& connectionid, const std::string& why);
  size_t boardtvcount() const;
  // PLI on the broadcast call's video track (decoder start / corruption).
  void requestbroadcastkeyframe(const std::string& connectionid);

private:
  void opensignal();
  void handlesignal(const nlohmann::json& message);
  void handlesignalclosed();
  void handleoffer(const std::string& src, const nlohmann::json& payload);
  void handlecandidate(const nlohmann::json& payload);
  void wirepc(const std::shared_ptr<PeerSession>& session);
  void onstate(const std::shared_ptr<PeerSession>& s, int state);
  bool addboardtvtracks(const std::shared_ptr<PeerSession>& s,
                        const std::string& offersdp);
  bool addbroadcasttracks(const std::shared_ptr<PeerSession>& s,
                          const std::string& offersdp);
  void subscribeboardtv(const std::shared_ptr<PeerSession>& s);
  void schedulenacktick(const std::shared_ptr<PeerSession>& s);
  void attachdatachannel(const std::shared_ptr<PeerSession>& s);
  void ondata(const std::shared_ptr<PeerSession>& s, const uint8_t* data,
              size_t size);
  void closesession(const std::shared_ptr<PeerSession>& s,
                    const std::string& why);
  void prune();

  Loop& loop_;
  const std::string peerid_;
  BoardTvSource& boardtv_;
  BroadcastSink& broadcast_;
  PeerHostEvents& events_;
  std::unique_ptr<PeerJsSignal> signal_;
  std::map<std::string, std::shared_ptr<PeerSession>> sessions_;
  bool everopened_ = false;
  bool stopping_ = false;
  int reconnectattempt_ = 0;
};

} // namespace mediapipe

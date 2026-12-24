#include "peer/peerhost.h"

#include <algorithm>
#include <random>
#include <variant>
#include <vector>

#include <rtc/rtc.hpp>

#include "peer/chunker.h"
#include "peer/peerjs.h"
#include "peer/rtcpnackrequester.h"
#include "peer/rtcppacketnackrequester.h"
#include "statuslog.h"

using json = nlohmann::json;

namespace mediapipe {

namespace {

const int SIGNAL_RECONNECT_MIN_MS = 2000;
const int SIGNAL_RECONNECT_MAX_MS = 15000;

rtc::binary tortc(const BpBytes& bytes) {
  rtc::binary out(bytes.size());
  for (size_t i = 0; i < bytes.size(); ++i) {
    out[i] = static_cast<std::byte>(bytes[i]);
  }
  return out;
}

uint32_t randomssrc() {
  static std::mt19937 gen{std::random_device{}()};
  return std::uniform_int_distribution<uint32_t>(1, 0x7fffffff)(gen);
}

std::string statename(rtc::PeerConnection::State state) {
  switch (state) {
  case rtc::PeerConnection::State::New:
    return "new";
  case rtc::PeerConnection::State::Connecting:
    return "connecting";
  case rtc::PeerConnection::State::Connected:
    return "connected";
  case rtc::PeerConnection::State::Disconnected:
    return "disconnected";
  case rtc::PeerConnection::State::Failed:
    return "failed";
  case rtc::PeerConnection::State::Closed:
    return "closed";
  }
  return "unknown";
}

} // namespace

struct PeerSession {
  PeerCallInfo info;
  std::string type;
  std::shared_ptr<rtc::PeerConnection> pc;
  std::shared_ptr<rtc::DataChannel> dc;
  std::vector<std::shared_ptr<rtc::Track>> tracks;
  std::vector<std::string> localmids;
  PeerFramer framer;
  PeerReassembler reassembler;
  int subscription = 0;
  std::shared_ptr<rtc::Track> broadcastvideo;
  std::shared_ptr<RtcpNackRequester> broadcastnack;
  std::vector<std::shared_ptr<RtcpPacketNackRequester>> broadcastaudionack;
  uint64_t nacktimer = 0;
  int broadcastaudio = 0;
  bool broadcastconnected = false;
  bool dataopen = false;
  bool disconnected = false;
  bool closed = false;
};

PeerHost::PeerHost(Loop& loop, std::string peerid, BoardTvSource& boardtv,
                   BroadcastSink& broadcast, PeerHostEvents& events)
    : loop_(loop), peerid_(std::move(peerid)), boardtv_(boardtv),
      broadcast_(broadcast), events_(events) {}

PeerHost::~PeerHost() { shutdown(); }

void PeerHost::start() { opensignal(); }

void PeerHost::shutdown() {
  stopping_ = true;
  for (auto& entry : sessions_) {
    closesession(entry.second, "shutdown");
  }
  sessions_.clear();
  if (signal_) {
    signal_->close();
    signal_.reset();
  }
}

void PeerHost::opensignal() {
  if (stopping_) {
    return;
  }
  if (signal_) {
    signal_->close();
  }
  signal_ = std::make_unique<PeerJsSignal>(
      [this](const json& message) {
        loop_.post([this, message]() { handlesignal(message); });
      },
      [this]() { loop_.post([this]() { handlesignalclosed(); }); });
  tracejson({{"event", "signal:connecting"}, {"peerid", peerid_}});
  signal_->open(
      peerjssocketurl(PEERJS_HOST, PEERJS_PORT, peerid_, peerjstoken()));
}

void PeerHost::handlesignalclosed() {
  if (stopping_) {
    return;
  }
  const int wait =
      std::min(SIGNAL_RECONNECT_MAX_MS,
               SIGNAL_RECONNECT_MIN_MS << std::min(reconnectattempt_, 3));
  reconnectattempt_ += 1;
  events_.onsignallost("signaling lost -- reconnecting");
  loop_.after(wait, [this]() { opensignal(); });
}

void PeerHost::handlesignal(const json& message) {
  const std::string type = message.value("type", "");
  if (type == "OPEN") {
    everopened_ = true;
    reconnectattempt_ = 0;
    events_.onsignalopen(peerid_);
    return;
  }
  if (type == "HEARTBEAT") {
    return;
  }
  if (type == "ID-TAKEN" || type == "INVALID-KEY") {
    if (type == "ID-TAKEN" && everopened_) {
      // Server still holds our previous socket; retry until it expires.
      signal_->close();
      handlesignalclosed();
      return;
    }
    stopping_ = true;
    signal_->close();
    events_.onsignalfatal(type == "ID-TAKEN"
                              ? "peer id " + peerid_ +
                                    " is taken (another mediapipe running?)"
                              : "peerjs server rejected key");
    return;
  }
  if (type == "ERROR") {
    tracejson({{"event", "signal:error"},
               {"payload", message.value("payload", json::object())}});
    return;
  }
  const std::string src = message.value("src", "");
  const json payload = message.value("payload", json::object());
  if (type == "OFFER") {
    handleoffer(src, payload);
    return;
  }
  if (type == "CANDIDATE") {
    handlecandidate(payload);
    return;
  }
  if (type == "LEAVE" || type == "EXPIRE") {
    // Signaling loss on cafe or this helper makes PeerServer emit LEAVE.
    // Established DataConnections and MediaConnections stay up; a real hangup
    // still arrives as datachannel close or ICE failed/closed.
    tracejson({{"event", "signal:keepalive"}, {"type", type}, {"peer", src}});
    return;
  }
  tracejson({{"event", "signal:unhandled"}, {"type", type}});
}

void PeerHost::handleoffer(const std::string& src, const json& payload) {
  auto session = std::make_shared<PeerSession>();
  session->info.connectionid = payload.value("connectionId", "");
  session->info.peer = src;
  session->info.metadata = payload.value("metadata", json());
  session->type = payload.value("type", "");
  const json sdp = payload.value("sdp", json::object());
  const std::string offersdp = sdp.value("sdp", "");
  if (session->info.connectionid.empty() || offersdp.empty()) {
    tracejson({{"event", "offer:invalid"}, {"peer", src}});
    return;
  }
  if (session->type == "data") {
    session->info.purpose = "data";
  } else if (session->type == "media") {
    session->info.purpose = callpurpose(session->info.metadata);
  }
  tracejson({{"event", "offer"},
             {"peer", src},
             {"connectionId", session->info.connectionid},
             {"type", session->type},
             {"purpose", session->info.purpose},
             {"metadata", session->info.metadata}});
  if (session->info.purpose.empty()) {
    return;
  }
  {
    const rtc::Description offer(offersdp, "offer");
    session->localmids.clear();
    for (int i = 0; i < offer.mediaCount(); ++i) {
      const auto entry = offer.media(i);
      if (std::holds_alternative<const rtc::Description::Media*>(entry)) {
        session->localmids.push_back(
            std::get<const rtc::Description::Media*>(entry)->mid());
      } else {
        session->localmids.push_back(
            std::get<const rtc::Description::Application*>(entry)->mid());
      }
    }
  }
  rtc::Configuration config;
  config.iceServers.emplace_back(PEERJS_STUN);
  session->pc = std::make_shared<rtc::PeerConnection>(config);
  wirepc(session);
  const bool tracked = session->info.purpose == CALL_PURPOSE_BOARDTV
                           ? addboardtvtracks(session, offersdp)
                       : session->info.purpose == CALL_PURPOSE_BROADCAST
                           ? addbroadcasttracks(session, offersdp)
                           : true;
  if (!tracked) {
    session->pc->resetCallbacks();
    session->pc->close();
    return;
  }
  const auto existing = sessions_.find(session->info.connectionid);
  if (existing != sessions_.end()) {
    closesession(existing->second, "replaced");
    prune();
  }
  sessions_[session->info.connectionid] = session;
  if (session->info.purpose == CALL_PURPOSE_BROADCAST) {
    events_.onbroadcastoffered(session->info, session->broadcastaudio);
    schedulenacktick(session);
  }
  session->pc->setRemoteDescription(rtc::Description(offersdp, "offer"));
}

void PeerHost::wirepc(const std::shared_ptr<PeerSession>& session) {
  std::weak_ptr<PeerSession> weak = session;
  session->pc->onLocalDescription([this, weak](rtc::Description desc) {
    loop_.post([this, weak, desc]() {
      auto s = weak.lock();
      if (!s || s->closed) {
        return;
      }
      s->localmids.clear();
      for (int i = 0; i < desc.mediaCount(); ++i) {
        const auto entry = desc.media(i);
        if (std::holds_alternative<const rtc::Description::Media*>(entry)) {
          s->localmids.push_back(
              std::get<const rtc::Description::Media*>(entry)->mid());
        } else {
          s->localmids.push_back(
              std::get<const rtc::Description::Application*>(entry)->mid());
        }
      }
      signal_->send(
          {{"type", "ANSWER"},
           {"dst", s->info.peer},
           {"payload",
            {{"sdp", {{"type", "answer"}, {"sdp", std::string(desc)}}},
             {"type", s->type},
             {"connectionId", s->info.connectionid},
             {"browser", "mediapipe-native"}}}});
    });
  });
  session->pc->onLocalCandidate([this, weak](rtc::Candidate candidate) {
    loop_.post([this, weak, candidate]() {
      auto s = weak.lock();
      if (!s || s->closed) {
        return;
      }
      const std::string mid = candidate.mid();
      int index = -1;
      if (!mid.empty()) {
        for (size_t i = 0; i < s->localmids.size(); ++i) {
          if (s->localmids[i] == mid) {
            index = static_cast<int>(i);
            break;
          }
        }
      }
      if (index < 0) {
        tracejson({{"event", "candidate:skip"},
                   {"connectionId", s->info.connectionid},
                   {"mid", mid}});
        return;
      }
      signal_->send({{"type", "CANDIDATE"},
                     {"dst", s->info.peer},
                     {"payload",
                      {{"candidate",
                        {{"candidate", candidate.candidate()},
                         {"sdpMid", mid},
                         {"sdpMLineIndex", index}}},
                       {"type", s->type},
                       {"connectionId", s->info.connectionid}}}});
    });
  });
  session->pc->onStateChange([this, weak](rtc::PeerConnection::State state) {
    loop_.post([this, weak, state]() {
      auto s = weak.lock();
      if (!s || s->closed) {
        return;
      }
      onstate(s, static_cast<int>(state));
    });
  });
  session->pc->onDataChannel(
      [this, weak](std::shared_ptr<rtc::DataChannel> dc) {
        loop_.post([this, weak, dc]() {
          auto s = weak.lock();
          if (!s || s->closed) {
            return;
          }
          // PeerJS 1.5 media calls carry their own close-signal channel.
          s->dc = dc;
          attachdatachannel(s);
        });
      });
}

void PeerHost::onstate(const std::shared_ptr<PeerSession>& s, int raw) {
  const auto state = static_cast<rtc::PeerConnection::State>(raw);
  tracejson({{"event", "pc:state"},
             {"connectionId", s->info.connectionid},
             {"purpose", s->info.purpose},
             {"state", statename(state)}});
  if (state == rtc::PeerConnection::State::Connected) {
    s->disconnected = false;
    if (s->info.purpose == CALL_PURPOSE_BOARDTV && s->subscription == 0) {
      subscribeboardtv(s);
      events_.onboardtvconnected(s->info);
    }
    if (s->info.purpose == CALL_PURPOSE_BROADCAST && !s->broadcastconnected) {
      s->broadcastconnected = true;
      events_.onbroadcastconnected(s->info, s->broadcastaudio);
    }
    return;
  }
  if (state == rtc::PeerConnection::State::Disconnected) {
    s->disconnected = true;
    std::weak_ptr<PeerSession> weak = s;
    loop_.after(PLAYER_CALL_DISCONNECT_MS, [this, weak]() {
      auto live = weak.lock();
      if (!live || live->closed || !live->disconnected) {
        return;
      }
      closesession(live, "disconnected");
      prune();
    });
    return;
  }
  if (state == rtc::PeerConnection::State::Failed ||
      state == rtc::PeerConnection::State::Closed) {
    closesession(s, statename(state));
    prune();
  }
}

bool PeerHost::addboardtvtracks(const std::shared_ptr<PeerSession>& s,
                                const std::string& offersdp) {
  const rtc::Description offer(offersdp, "offer");
  bool video = false;
  for (int i = 0; i < offer.mediaCount(); ++i) {
    const auto entry = offer.media(i);
    if (!std::holds_alternative<const rtc::Description::Media*>(entry)) {
      continue;
    }
    const auto* media = std::get<const rtc::Description::Media*>(entry);
    if (media->type() == "video") {
      int pt = -1;
      std::string fmtp;
      for (int candidate : media->payloadTypes()) {
        const auto* map = media->rtpMap(candidate);
        if (!map || map->format != "H264") {
          continue;
        }
        std::string params;
        for (const auto& f : map->fmtps) {
          params += (params.empty() ? "" : ";") + f;
        }
        if (params.find("packetization-mode=1") == std::string::npos) {
          continue;
        }
        const bool baseline =
            params.find("profile-level-id=42e01f") != std::string::npos;
        if (pt < 0 || baseline) {
          pt = candidate;
          fmtp = params;
        }
        if (baseline) {
          break;
        }
      }
      if (pt < 0) {
        statusline("board TV call " + s->info.connectionid +
                   ": offer has no H264 packetization-mode=1 codec");
        return false;
      }
      const uint32_t ssrc = randomssrc();
      rtc::Description::Video desc(media->mid(),
                                   rtc::Description::Direction::SendOnly);
      desc.addH264Codec(pt, fmtp);
      // msid lets PeerJS surface the tracks as streams[0].
      desc.addSSRC(ssrc, "mediapipe", "mpboardtv", "mpvideo");
      auto track = s->pc->addTrack(desc);
      auto config = std::make_shared<rtc::RtpPacketizationConfig>(
          ssrc, "mediapipe", static_cast<uint8_t>(pt),
          rtc::H264RtpPacketizer::ClockRate);
      auto packetizer = std::make_shared<rtc::H264RtpPacketizer>(
          rtc::NalUnit::Separator::StartSequence, config);
      packetizer->addToChain(std::make_shared<rtc::RtcpSrReporter>(config));
      packetizer->addToChain(std::make_shared<rtc::RtcpNackResponder>());
      packetizer->addToChain(std::make_shared<rtc::PliHandler>(
          [this]() { boardtv_.requestkeyframe(); }));
      track->setMediaHandler(packetizer);
      s->tracks.push_back(track);
      video = true;
    } else if (media->type() == "audio") {
      int pt = -1;
      for (int candidate : media->payloadTypes()) {
        const auto* map = media->rtpMap(candidate);
        if (map && map->format == "opus") {
          pt = candidate;
          break;
        }
      }
      if (pt < 0) {
        continue;
      }
      const uint32_t ssrc = randomssrc();
      rtc::Description::Audio desc(media->mid(),
                                   rtc::Description::Direction::SendOnly);
      desc.addOpusCodec(pt);
      desc.addSSRC(ssrc, "mediapipe", "mpboardtv", "mpaudio");
      auto track = s->pc->addTrack(desc);
      auto config = std::make_shared<rtc::RtpPacketizationConfig>(
          ssrc, "mediapipe", static_cast<uint8_t>(pt),
          rtc::OpusRtpPacketizer::DefaultClockRate);
      auto packetizer = std::make_shared<rtc::OpusRtpPacketizer>(config);
      packetizer->addToChain(std::make_shared<rtc::RtcpSrReporter>(config));
      track->setMediaHandler(packetizer);
      s->tracks.push_back(track);
    }
  }
  if (!video) {
    statusline("board TV call " + s->info.connectionid +
               ": offer has no video m-line");
  }
  return video;
}

bool PeerHost::addbroadcasttracks(const std::shared_ptr<PeerSession>& s,
                                  const std::string& offersdp) {
  const rtc::Description offer(offersdp, "offer");
  const std::string connectionid = s->info.connectionid;
  BroadcastSink* sink = &broadcast_;
  bool video = false;
  for (int i = 0; i < offer.mediaCount(); ++i) {
    const auto entry = offer.media(i);
    if (!std::holds_alternative<const rtc::Description::Media*>(entry)) {
      continue;
    }
    const auto* media = std::get<const rtc::Description::Media*>(entry);
    if (media->type() == "video" && !video) {
      int pt = -1;
      std::string fmtp;
      for (int candidate : media->payloadTypes()) {
        const auto* map = media->rtpMap(candidate);
        if (!map || map->format != "H264") {
          continue;
        }
        std::string params;
        for (const auto& f : map->fmtps) {
          params += (params.empty() ? "" : ";") + f;
        }
        if (params.find("packetization-mode=1") == std::string::npos) {
          continue;
        }
        const bool baseline =
            params.find("profile-level-id=42e01f") != std::string::npos;
        if (pt < 0 || baseline) {
          pt = candidate;
          fmtp = params;
        }
        if (baseline) {
          break;
        }
      }
      if (pt < 0) {
        statusline("broadcast call " + connectionid +
                   ": offer has no H264 packetization-mode=1 codec");
        return false;
      }
      rtc::Description::Video desc(media->mid(),
                                   rtc::Description::Direction::RecvOnly);
      desc.addH264Codec(pt, fmtp);
      auto track = s->pc->addTrack(desc);
      track->setMediaHandler(std::make_shared<rtc::H264RtpDepacketizer>(
          rtc::NalUnit::Separator::StartSequence));
      auto nack =
          std::make_shared<RtcpNackRequester>([this, sink, connectionid]() {
            sink->onbroadcastvideoloss(connectionid);
            loop_.post([this, connectionid]() {
              requestbroadcastkeyframe(connectionid);
            });
          });
      track->chainMediaHandler(nack);
      s->broadcastnack = nack;
      track->chainMediaHandler(std::make_shared<rtc::RtcpReceivingSession>());
      track->onFrame([sink, connectionid](rtc::binary data, rtc::FrameInfo) {
        sink->onbroadcastvideo(connectionid,
                               reinterpret_cast<const uint8_t*>(data.data()),
                               data.size());
      });
      s->tracks.push_back(track);
      s->broadcastvideo = track;
      video = true;
    } else if (media->type() == "audio") {
      int pt = -1;
      for (int candidate : media->payloadTypes()) {
        const auto* map = media->rtpMap(candidate);
        if (map && map->format == "opus") {
          pt = candidate;
          break;
        }
      }
      if (pt < 0) {
        statusline("broadcast call " + connectionid + ": audio m-line " +
                   media->mid() + " has no opus codec");
        return false;
      }
      const int index = s->broadcastaudio++;
      rtc::Description::Audio desc(media->mid(),
                                   rtc::Description::Direction::RecvOnly);
      desc.addOpusCodec(pt);
      if (auto* map = desc.rtpMap(pt)) {
        bool hasnack = false;
        for (const auto& fb : map->rtcpFbs) {
          if (fb == "nack") {
            hasnack = true;
            break;
          }
        }
        if (!hasnack) {
          map->addFeedback("nack");
        }
      }
      auto track = s->pc->addTrack(desc);
      track->setMediaHandler(std::make_shared<rtc::OpusRtpDepacketizer>());
      auto nack = std::make_shared<RtcpPacketNackRequester>();
      track->chainMediaHandler(nack);
      s->broadcastaudionack.push_back(nack);
      track->chainMediaHandler(std::make_shared<rtc::RtcpReceivingSession>());
      track->onFrame([sink, connectionid, index](rtc::binary data,
                                                 rtc::FrameInfo) {
        sink->onbroadcastaudio(connectionid, index,
                               reinterpret_cast<const uint8_t*>(data.data()),
                               data.size());
      });
      s->tracks.push_back(track);
    }
  }
  if (!video) {
    statusline("broadcast call " + connectionid +
               ": offer has no video m-line");
  }
  return video;
}

void PeerHost::schedulenacktick(const std::shared_ptr<PeerSession>& s) {
  if (!s || s->closed || (!s->broadcastnack && s->broadcastaudionack.empty())) {
    return;
  }
  if (s->nacktimer) {
    loop_.cancel(s->nacktimer);
    s->nacktimer = 0;
  }
  std::weak_ptr<PeerSession> weak = s;
  s->nacktimer = loop_.after(NACK_RETRY_MS, [this, weak]() {
    auto live = weak.lock();
    if (!live || live->closed ||
        (!live->broadcastnack && live->broadcastaudionack.empty())) {
      return;
    }
    live->nacktimer = 0;
    if (live->broadcastnack) {
      live->broadcastnack->tick();
    }
    for (const auto& nack : live->broadcastaudionack) {
      nack->tick();
    }
    schedulenacktick(live);
  });
}

void PeerHost::requestbroadcastkeyframe(const std::string& connectionid) {
  const auto it = sessions_.find(connectionid);
  if (it == sessions_.end() || it->second->closed ||
      !it->second->broadcastvideo || !it->second->broadcastvideo->isOpen()) {
    return;
  }
  it->second->broadcastvideo->requestKeyframe();
}

void PeerHost::subscribeboardtv(const std::shared_ptr<PeerSession>& s) {
  std::vector<std::shared_ptr<rtc::Track>> videos;
  std::vector<std::shared_ptr<rtc::Track>> audios;
  for (const auto& track : s->tracks) {
    (track->description().type() == "video" ? videos : audios).push_back(track);
  }
  auto sendframe = [](const std::vector<std::shared_ptr<rtc::Track>>& tracks,
                      const MediaBytes& bytes, MediaClock at) {
    for (const auto& track : tracks) {
      if (!track->isOpen()) {
        continue;
      }
      try {
        track->sendFrame(reinterpret_cast<const rtc::byte*>(bytes.data()),
                         bytes.size(), rtc::FrameInfo(at));
      } catch (const std::exception&) {
        // Track closed between isOpen and send; session teardown follows.
      }
    }
  };
  s->subscription = boardtv_.subscribe(
      [videos, sendframe](const MediaBytes& au, MediaClock at) {
        sendframe(videos, au, at);
      },
      [audios, sendframe](const MediaBytes& packet, MediaClock at) {
        sendframe(audios, packet, at);
      });
}

void PeerHost::attachdatachannel(const std::shared_ptr<PeerSession>& s) {
  std::weak_ptr<PeerSession> weak = s;
  const bool isdata = s->info.purpose == "data";
  s->dc->onOpen([this, weak, isdata]() {
    loop_.post([this, weak, isdata]() {
      auto live = weak.lock();
      if (!live || live->closed || !isdata) {
        return;
      }
      live->dataopen = true;
      events_.ondataopen(live->info);
    });
  });
  s->dc->onMessage(
      [this, weak, isdata](rtc::binary data) {
        if (!isdata) {
          return;
        }
        loop_.post([this, weak, data]() {
          auto live = weak.lock();
          if (!live || live->closed) {
            return;
          }
          ondata(live, reinterpret_cast<const uint8_t*>(data.data()),
                 data.size());
        });
      },
      [](std::string) {});
  s->dc->onClosed([this, weak]() {
    loop_.post([this, weak]() {
      auto live = weak.lock();
      if (!live || live->closed) {
        return;
      }
      // A closed control channel ends the PeerJS connection (media calls
      // use it as their close signal too).
      closesession(live, "channel closed");
      prune();
    });
  });
}

void PeerHost::ondata(const std::shared_ptr<PeerSession>& s,
                      const uint8_t* data, size_t size) {
  PeerReceived received;
  try {
    received = s->reassembler.feed(data, size);
  } catch (const std::exception& err) {
    statusline("data " + s->info.connectionid +
               ": bad frame: " + std::string(err.what()));
    return;
  }
  if (received.close) {
    closesession(s, "peer close");
    prune();
    return;
  }
  if (received.message) {
    events_.ondatamessage(s->info, *received.message);
  }
}

bool PeerHost::senddata(const std::string& connectionid, const BpValue& value) {
  auto it = sessions_.find(connectionid);
  if (it == sessions_.end() || it->second->closed || !it->second->dc ||
      !it->second->dc->isOpen()) {
    return false;
  }
  for (const auto& frame : it->second->framer.frame(value)) {
    it->second->dc->send(tortc(frame));
  }
  return true;
}

void PeerHost::closesession(const std::string& connectionid,
                            const std::string& why) {
  auto it = sessions_.find(connectionid);
  if (it == sessions_.end()) {
    return;
  }
  closesession(it->second, why);
  prune();
}

size_t PeerHost::boardtvcount() const {
  size_t count = 0;
  for (const auto& entry : sessions_) {
    if (!entry.second->closed && entry.second->subscription != 0) {
      count += 1;
    }
  }
  return count;
}

void PeerHost::handlecandidate(const json& payload) {
  const std::string id = payload.value("connectionId", "");
  auto it = sessions_.find(id);
  if (it == sessions_.end() || it->second->closed) {
    return;
  }
  const json candidate = payload.value("candidate", json::object());
  const std::string line = candidate.value("candidate", "");
  if (line.empty()) {
    return;
  }
  std::string mid;
  if (candidate.contains("sdpMid") && candidate["sdpMid"].is_string()) {
    mid = candidate["sdpMid"].get<std::string>();
  }
  if (mid.empty() && candidate.contains("sdpMLineIndex") &&
      candidate["sdpMLineIndex"].is_number_integer()) {
    const int index = candidate["sdpMLineIndex"].get<int>();
    if (index >= 0 &&
        static_cast<size_t>(index) < it->second->localmids.size()) {
      mid = it->second->localmids[static_cast<size_t>(index)];
    }
  }
  if (mid.empty()) {
    tracejson({{"event", "candidate:skip"},
               {"connectionId", id},
               {"reason", "missing mid"}});
    return;
  }
  try {
    it->second->pc->addRemoteCandidate(rtc::Candidate(line, mid));
  } catch (const std::exception& err) {
    tracejson({{"event", "candidate:error"}, {"error", err.what()}});
  }
}

void PeerHost::closesession(const std::shared_ptr<PeerSession>& s,
                            const std::string& why) {
  if (s->closed) {
    return;
  }
  s->closed = true;
  if (s->nacktimer) {
    loop_.cancel(s->nacktimer);
    s->nacktimer = 0;
  }
  s->broadcastnack.reset();
  s->broadcastaudionack.clear();
  if (s->subscription) {
    boardtv_.unsubscribe(s->subscription);
    s->subscription = 0;
  }
  for (const auto& track : s->tracks) {
    track->resetCallbacks();
  }
  s->broadcastvideo.reset();
  if (s->dc) {
    s->dc->resetCallbacks();
  }
  s->pc->resetCallbacks();
  s->pc->close();
  tracejson({{"event", "session:closed"},
             {"connectionId", s->info.connectionid},
             {"purpose", s->info.purpose},
             {"reason", why}});
  if (stopping_) {
    return;
  }
  if (s->info.purpose == "data") {
    if (s->dataopen) {
      events_.ondataclosed(s->info);
    }
    return;
  }
  events_.oncallclosed(s->info, why);
}

void PeerHost::prune() {
  for (auto it = sessions_.begin(); it != sessions_.end();) {
    if (it->second->closed) {
      it = sessions_.erase(it);
    } else {
      ++it;
    }
  }
}

} // namespace mediapipe

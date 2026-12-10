// Phase 2a spike: headless PeerJS peer on the sticky mp_ id. Answers cafe's
// JSON-control DataConnection (BinaryPack + chunker), board TV calls with a
// 640x420 H264 test pattern + opus tone, and broadcast calls (receive-only,
// per-track RTP + decoded opus levels). Reports JSON lines on stdout.

#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdio>
#include <deque>
#include <iostream>
#include <map>
#include <memory>
#include <mutex>
#include <random>
#include <set>
#include <string>
#include <thread>
#include <vector>

#include <CLI/CLI.hpp>
#include <nlohmann/json.hpp>
#include <opus/opus.h>
#include <rtc/rtc.hpp>

#include "media/testpattern.h"
#include "paths.h"
#include "peer/binarypack.h"
#include "peer/chunker.h"
#include "peer/peerjs.h"
#include "store/peerid.h"

using json = nlohmann::json;

namespace mediapipe {
namespace {

// Matches ops/mediapipe/ui/playercallice.ts PLAYER_CALL_DISCONNECT_MS.
const int PLAYER_CALL_DISCONNECT_MS = 3000;
const int BROADCAST_STATS_MS = 2000;
const int SPIKE_SNAPSHOT_ENTRIES = 160;

std::mutex OUT_MU;

void emit(const json& line) {
  std::lock_guard<std::mutex> lock(OUT_MU);
  std::cout << line.dump() << std::endl;
}

// Single-threaded task loop; every session mutation runs here so libdatachannel
// callbacks never tear down a PeerConnection from inside its own callback.
class Loop {
public:
  using Task = std::function<void()>;

  void post(Task task) {
    at(std::chrono::steady_clock::now(), std::move(task));
  }

  void after(int ms, Task task) {
    at(std::chrono::steady_clock::now() + std::chrono::milliseconds(ms),
       std::move(task));
  }

  void run() {
    std::unique_lock<std::mutex> lock(mu_);
    while (!stop_) {
      if (tasks_.empty()) {
        cv_.wait(lock);
        continue;
      }
      auto next = tasks_.begin();
      if (next->first > std::chrono::steady_clock::now()) {
        cv_.wait_until(lock, next->first);
        continue;
      }
      Task task = std::move(next->second);
      tasks_.erase(next);
      lock.unlock();
      task();
      lock.lock();
    }
  }

  void stop() {
    {
      std::lock_guard<std::mutex> lock(mu_);
      stop_ = true;
    }
    cv_.notify_all();
  }

private:
  void at(std::chrono::steady_clock::time_point due, Task task) {
    {
      std::lock_guard<std::mutex> lock(mu_);
      tasks_.emplace(due, std::move(task));
    }
    cv_.notify_all();
  }

  std::mutex mu_;
  std::condition_variable cv_;
  std::multimap<std::chrono::steady_clock::time_point, Task> tasks_;
  bool stop_ = false;
};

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

struct RtpView {
  bool rtcp = false;
  uint32_t ssrc = 0;
  int payloadtype = -1;
  const uint8_t* payload = nullptr;
  size_t payloadsize = 0;
};

bool parsertp(const uint8_t* data, size_t size, RtpView& out) {
  if (size < 12 || (data[0] >> 6) != 2) {
    return false;
  }
  if (data[1] >= 192 && data[1] <= 223) {
    out.rtcp = true;
    return true;
  }
  const int csrc = data[0] & 0x0f;
  size_t header = 12 + 4 * static_cast<size_t>(csrc);
  if (data[0] & 0x10) {
    if (size < header + 4) {
      return false;
    }
    const size_t words =
        (static_cast<size_t>(data[header + 2]) << 8) | data[header + 3];
    header += 4 + words * 4;
  }
  size_t padding = 0;
  if ((data[0] & 0x20) && size > 0) {
    padding = data[size - 1];
  }
  if (size < header + padding) {
    return false;
  }
  out.payloadtype = data[1] & 0x7f;
  out.ssrc = (static_cast<uint32_t>(data[8]) << 24) |
             (static_cast<uint32_t>(data[9]) << 16) |
             (static_cast<uint32_t>(data[10]) << 8) | data[11];
  out.payload = data + header;
  out.payloadsize = size - header - padding;
  return true;
}

struct TrackStats {
  std::string mid;
  std::string kind;
  uint64_t packets = 0;
  uint64_t bytes = 0;
  uint64_t decoded = 0;
  std::set<uint32_t> ssrcs;
  double sumsquares = 0;
  uint64_t samples = 0;
  OpusDecoder* decoder = nullptr;
};

struct Session {
  std::string connectionid;
  std::string peer;
  std::string type;
  std::string purpose;
  json metadata;
  std::shared_ptr<rtc::PeerConnection> pc;
  std::shared_ptr<rtc::DataChannel> dc;
  std::vector<std::shared_ptr<rtc::Track>> tracks;
  std::vector<std::string> localmids;
  PeerFramer framer;
  PeerReassembler reassembler;
  int subscription = 0;
  bool disconnected = false;
  bool closed = false;
  std::chrono::steady_clock::time_point openedat =
      std::chrono::steady_clock::now();
  std::mutex statsmu;
  std::map<std::string, TrackStats> stats;
};

class Spike {
public:
  Spike(Loop& loop, std::string peerid) : loop_(loop), peerid_(peerid) {}

  void start() {
    signal_ = std::make_unique<PeerJsSignal>(
        [this](const json& message) {
          loop_.post([this, message]() { handlesignal(message); });
        },
        [this]() {
          loop_.post([this]() {
            emit({{"event", "signal:closed"}});
            failed_ = true;
            loop_.stop();
          });
        });
    const std::string url =
        peerjssocketurl(PEERJS_HOST, PEERJS_PORT, peerid_, peerjstoken());
    emit({{"event", "signal:connecting"}, {"peerid", peerid_}});
    signal_->open(url);
    loop_.after(BROADCAST_STATS_MS, [this]() { reportstats(); });
  }

  void shutdown() {
    for (auto& entry : sessions_) {
      closesession(entry.second, "shutdown");
    }
    sessions_.clear();
    if (signal_) {
      signal_->close();
    }
  }

  bool failed() const { return failed_; }

private:
  void handlesignal(const json& message) {
    const std::string type = message.value("type", "");
    if (type == "OPEN") {
      emit({{"event", "signal:open"}, {"peerid", peerid_}});
      std::cerr << "#media " << peerid_ << std::endl;
      return;
    }
    if (type == "HEARTBEAT") {
      return;
    }
    if (type == "ID-TAKEN" || type == "INVALID-KEY" || type == "ERROR") {
      emit({{"event", "signal:error"},
            {"type", type},
            {"payload", message.value("payload", json::object())}});
      if (type != "ERROR") {
        failed_ = true;
        loop_.stop();
      }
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
      for (auto& entry : sessions_) {
        if (entry.second->peer == src) {
          closesession(entry.second, type);
        }
      }
      prune();
      return;
    }
    emit({{"event", "signal:unhandled"}, {"type", type}});
  }

  rtc::Configuration rtcconfig() {
    rtc::Configuration config;
    config.iceServers.emplace_back(PEERJS_STUN);
    return config;
  }

  void handleoffer(const std::string& src, const json& payload) {
    auto session = std::make_shared<Session>();
    session->connectionid = payload.value("connectionId", "");
    session->peer = src;
    session->type = payload.value("type", "");
    session->metadata = payload.value("metadata", json());
    if (session->metadata.is_object()) {
      session->purpose = session->metadata.value("purpose", "");
    }
    const json sdp = payload.value("sdp", json::object());
    const std::string offersdp = sdp.value("sdp", "");
    emit({{"event", "offer"},
          {"peer", src},
          {"connectionId", session->connectionid},
          {"type", session->type},
          {"purpose", session->purpose},
          {"serialization", payload.value("serialization", "")},
          {"metadata", session->metadata}});
    if (session->connectionid.empty() || offersdp.empty()) {
      emit({{"event", "offer:invalid"}, {"peer", src}});
      return;
    }
    if (session->type == "media" && session->purpose != "boardtv" &&
        session->purpose != "broadcast") {
      emit({{"event", "offer:ignored"},
            {"connectionId", session->connectionid},
            {"purpose", session->purpose}});
      return;
    }
    session->pc = std::make_shared<rtc::PeerConnection>(rtcconfig());
    wirepc(session);
    const rtc::Description offer(offersdp, "offer");
    if (session->type == "media" && session->purpose == "boardtv") {
      if (!addboardtvtracks(session, offer)) {
        session->pc->close();
        return;
      }
    }
    sessions_[session->connectionid] = session;
    session->pc->setRemoteDescription(offer);
  }

  void wirepc(const std::shared_ptr<Session>& session) {
    std::weak_ptr<Session> weak = session;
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
             {"dst", s->peer},
             {"payload",
              {{"sdp", {{"type", "answer"}, {"sdp", std::string(desc)}}},
               {"type", s->type},
               {"connectionId", s->connectionid},
               {"browser", "mediapipe-native"}}}});
        emit({{"event", "answer"}, {"connectionId", s->connectionid}});
      });
    });
    session->pc->onLocalCandidate([this, weak](rtc::Candidate candidate) {
      loop_.post([this, weak, candidate]() {
        auto s = weak.lock();
        if (!s || s->closed) {
          return;
        }
        const std::string mid = candidate.mid();
        int index = 0;
        for (size_t i = 0; i < s->localmids.size(); ++i) {
          if (s->localmids[i] == mid) {
            index = static_cast<int>(i);
          }
        }
        signal_->send({{"type", "CANDIDATE"},
                       {"dst", s->peer},
                       {"payload",
                        {{"candidate",
                          {{"candidate", candidate.candidate()},
                           {"sdpMid", mid},
                           {"sdpMLineIndex", index}}},
                         {"type", s->type},
                         {"connectionId", s->connectionid}}}});
      });
    });
    session->pc->onStateChange([this, weak](rtc::PeerConnection::State state) {
      loop_.post([this, weak, state]() {
        auto s = weak.lock();
        if (!s || s->closed) {
          return;
        }
        onstate(s, state);
      });
    });
    session->pc->onDataChannel(
        [this, weak](std::shared_ptr<rtc::DataChannel> dc) {
          loop_.post([this, weak, dc]() {
            auto s = weak.lock();
            if (!s || s->closed) {
              return;
            }
            attachdatachannel(s, dc);
          });
        });
    session->pc->onTrack([this, weak](std::shared_ptr<rtc::Track> track) {
      loop_.post([this, weak, track]() {
        auto s = weak.lock();
        if (!s || s->closed || s->purpose != "broadcast") {
          return;
        }
        attachbroadcasttrack(s, track);
      });
    });
  }

  void onstate(const std::shared_ptr<Session>& s,
               rtc::PeerConnection::State state) {
    const auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                        std::chrono::steady_clock::now() - s->openedat)
                        .count();
    emit({{"event", "pc:state"},
          {"connectionId", s->connectionid},
          {"purpose", s->purpose.empty() ? s->type : s->purpose},
          {"state", statename(state)},
          {"ms", ms}});
    if (state == rtc::PeerConnection::State::Connected) {
      s->disconnected = false;
      if (s->purpose == "boardtv" && s->subscription == 0) {
        subscribeboardtv(s);
      }
      return;
    }
    if (state == rtc::PeerConnection::State::Disconnected) {
      s->disconnected = true;
      const auto disconnectedat = std::chrono::steady_clock::now();
      std::weak_ptr<Session> weak = s;
      loop_.after(PLAYER_CALL_DISCONNECT_MS, [this, weak, disconnectedat]() {
        auto live = weak.lock();
        if (!live || live->closed || !live->disconnected) {
          return;
        }
        const auto waited =
            std::chrono::duration_cast<std::chrono::milliseconds>(
                std::chrono::steady_clock::now() - disconnectedat)
                .count();
        emit({{"event", "teardown"},
              {"connectionId", live->connectionid},
              {"afterms", waited}});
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

  bool addboardtvtracks(const std::shared_ptr<Session>& s,
                        const rtc::Description& offer) {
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
          emit({{"event", "boardtv:error"},
                {"connectionId", s->connectionid},
                {"error", "offer has no H264 packetization-mode=1 codec"}});
          return false;
        }
        const uint32_t ssrc = randomssrc();
        rtc::Description::Video desc(media->mid(),
                                     rtc::Description::Direction::SendOnly);
        desc.addH264Codec(pt, fmtp);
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
            [this]() { pattern_.requestkeyframe(); }));
        track->setMediaHandler(packetizer);
        s->tracks.push_back(track);
        video = true;
        emit({{"event", "boardtv:track"},
              {"connectionId", s->connectionid},
              {"kind", "video"},
              {"mid", media->mid()},
              {"payloadType", pt},
              {"fmtp", fmtp}});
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
        emit({{"event", "boardtv:track"},
              {"connectionId", s->connectionid},
              {"kind", "audio"},
              {"mid", media->mid()},
              {"payloadType", pt}});
      }
    }
    if (!video) {
      emit({{"event", "boardtv:error"},
            {"connectionId", s->connectionid},
            {"error", "offer has no video m-line"}});
    }
    return video;
  }

  void subscribeboardtv(const std::shared_ptr<Session>& s) {
    std::vector<std::shared_ptr<rtc::Track>> videos;
    std::vector<std::shared_ptr<rtc::Track>> audios;
    for (const auto& track : s->tracks) {
      (track->description().type() == "video" ? videos : audios)
          .push_back(track);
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
    s->subscription = pattern_.subscribe(
        [videos, sendframe](const MediaBytes& au, MediaClock at) {
          sendframe(videos, au, at);
        },
        [audios, sendframe](const MediaBytes& packet, MediaClock at) {
          sendframe(audios, packet, at);
        });
    emit({{"event", "boardtv:streaming"},
          {"connectionId", s->connectionid},
          {"width", BOARDTV_WIDTH},
          {"height", BOARDTV_HEIGHT},
          {"fps", BOARDTV_FPS}});
  }

  void attachbroadcasttrack(const std::shared_ptr<Session>& s,
                            const std::shared_ptr<rtc::Track>& track) {
    const auto desc = track->description();
    const std::string mid = track->mid();
    {
      std::lock_guard<std::mutex> lock(s->statsmu);
      TrackStats& stats = s->stats[mid];
      stats.mid = mid;
      stats.kind = desc.type();
      if (stats.kind == "audio" && !stats.decoder) {
        int error = 0;
        stats.decoder = opus_decoder_create(OPUS_RATE, OPUS_CHANNELS, &error);
      }
    }
    s->tracks.push_back(track);
    std::weak_ptr<Session> weak = s;
    track->onMessage(
        [weak, mid](rtc::binary data) {
          auto live = weak.lock();
          if (!live) {
            return;
          }
          RtpView rtp;
          const auto* bytes = reinterpret_cast<const uint8_t*>(data.data());
          if (!parsertp(bytes, data.size(), rtp) || rtp.rtcp) {
            return;
          }
          std::lock_guard<std::mutex> lock(live->statsmu);
          TrackStats& stats = live->stats[mid];
          stats.packets += 1;
          stats.bytes += data.size();
          stats.ssrcs.insert(rtp.ssrc);
          if (stats.decoder && rtp.payloadsize > 0) {
            std::vector<opus_int16> pcm(5760 * OPUS_CHANNELS);
            const int n = opus_decode(stats.decoder, rtp.payload,
                                      static_cast<opus_int32>(rtp.payloadsize),
                                      pcm.data(), 5760, 0);
            if (n > 0) {
              stats.decoded += 1;
              for (int i = 0; i < n * OPUS_CHANNELS; ++i) {
                const double v = pcm[i] / 32768.0;
                stats.sumsquares += v * v;
              }
              stats.samples += static_cast<uint64_t>(n * OPUS_CHANNELS);
            }
          }
        },
        [](std::string) {});
    emit({{"event", "broadcast:track"},
          {"connectionId", s->connectionid},
          {"mid", mid},
          {"kind", desc.type()}});
  }

  void reportstats() {
    for (auto& entry : sessions_) {
      auto& s = entry.second;
      if (s->purpose != "broadcast" || s->closed) {
        continue;
      }
      json tracks = json::array();
      int audiotracks = 0;
      std::lock_guard<std::mutex> lock(s->statsmu);
      for (auto& pair : s->stats) {
        TrackStats& t = pair.second;
        json row = {{"mid", t.mid},
                    {"kind", t.kind},
                    {"packets", t.packets},
                    {"bytes", t.bytes},
                    {"ssrcs", t.ssrcs.size()}};
        if (t.kind == "audio") {
          audiotracks += 1;
          const double rms =
              t.samples > 0 ? std::sqrt(t.sumsquares / t.samples) : 0.0;
          row["decoded"] = t.decoded;
          row["rmsdb"] = rms > 0 ? 20.0 * std::log10(rms) : -120.0;
          t.sumsquares = 0;
          t.samples = 0;
        }
        tracks.push_back(row);
      }
      json declared = s->metadata.is_object()
                          ? s->metadata.value("audiotracks", json())
                          : json();
      emit({{"event", "broadcast:stats"},
            {"connectionId", s->connectionid},
            {"audiotracks", declared},
            {"audiotrackcount", audiotracks},
            {"tracks", tracks}});
    }
    loop_.after(BROADCAST_STATS_MS, [this]() { reportstats(); });
  }

  void attachdatachannel(const std::shared_ptr<Session>& s,
                         const std::shared_ptr<rtc::DataChannel>& dc) {
    s->dc = dc;
    std::weak_ptr<Session> weak = s;
    dc->onOpen([this, weak]() {
      loop_.post([this, weak]() {
        auto live = weak.lock();
        if (!live || live->closed) {
          return;
        }
        emit({{"event", "data:open"},
              {"connectionId", live->connectionid},
              {"label", live->dc->label()}});
        // PeerJS 1.5 media calls carry their own close-signal channel.
        if (live->type == "data") {
          sendhello(live, "data open");
        }
      });
    });
    dc->onMessage(
        [this, weak](rtc::binary data) {
          loop_.post([this, weak, data]() {
            auto live = weak.lock();
            if (!live || live->closed) {
              return;
            }
            ondata(live, data);
          });
        },
        [this](std::string text) {
          loop_.post([text]() {
            emit({{"event", "data:text"}, {"bytes", text.size()}});
          });
        });
    dc->onClosed([this, weak]() {
      loop_.post([weak]() {
        auto live = weak.lock();
        if (live) {
          emit(
              {{"event", "data:closed"}, {"connectionId", live->connectionid}});
        }
      });
    });
  }

  void senddata(const std::shared_ptr<Session>& s, const BpValue& value) {
    if (!s->dc || !s->dc->isOpen()) {
      return;
    }
    const auto frames = s->framer.frame(value);
    for (const auto& frame : frames) {
      s->dc->send(tortc(frame));
    }
  }

  BpValue spikesnapshot() {
    BpValue urls = BpValue::array();
    BpValue names = BpValue::array();
    BpValue titles = BpValue::array();
    BpValue submittedats = BpValue::array();
    for (int i = 0; i < SPIKE_SNAPSHOT_ENTRIES; ++i) {
      char id[16];
      snprintf(id, sizeof(id), "%03d", i);
      urls.push_back(std::string("https://www.youtube.com/watch?v=spike") + id +
                     "&list=PLnativepeerspikechunkerroundtrip");
      names.push_back(std::string("spike") + id);
      titles.push_back(std::string("native peer spike entry ") + id +
                       " -- chunked BinaryPack over 16300 bytes");
      submittedats.push_back(1765260000000.0 + i);
    }
    BpValue snap = BpValue::object();
    snap["type"] = "mediapipe:queue:snapshot";
    snap["urls"] = urls;
    snap["names"] = names;
    snap["titles"] = titles;
    snap["submittedats"] = submittedats;
    snap["index"] = 0;
    snap["limit"] = 50;
    return snap;
  }

  void sendhello(const std::shared_ptr<Session>& s, const std::string& detail) {
    BpValue capabilities = BpValue::object();
    capabilities["queue"] = true;
    capabilities["stream"] = true;
    BpValue ack = BpValue::object();
    ack["type"] = "mediapipe:bindack";
    ack["ok"] = true;
    ack["peerid"] = peerid_;
    ack["capabilities"] = capabilities;
    ack["detail"] = detail + " (native spike)";
    senddata(s, ack);
    BpValue hello = BpValue::object();
    hello["type"] = "mediapipe:hello";
    hello["protocol"] = "mediapipe/v1";
    hello["role"] = "app";
    hello["peerid"] = peerid_;
    hello["capabilities"] = capabilities;
    senddata(s, hello);
    const BpValue snap = spikesnapshot();
    const size_t packed = bppack(snap).size();
    senddata(s, snap);
    emit({{"event", "data:snapshot"},
          {"connectionId", s->connectionid},
          {"entries", SPIKE_SNAPSHOT_ENTRIES},
          {"packedbytes", packed},
          {"chunked", packed > PEER_CHUNKED_MTU}});
    // Cafe places the board TV player call once the helper reports playing.
    BpValue status = BpValue::object();
    status["type"] = "mediapipe:queue:status";
    status["status"] = "playing";
    status["detail"] = "native spike test pattern";
    senddata(s, status);
  }

  void ondata(const std::shared_ptr<Session>& s, const rtc::binary& data) {
    PeerReceived received;
    try {
      received = s->reassembler.feed(
          reinterpret_cast<const uint8_t*>(data.data()), data.size());
    } catch (const std::exception& err) {
      emit({{"event", "data:error"}, {"error", err.what()}});
      return;
    }
    if (received.close) {
      emit({{"event", "data:peerclose"}, {"connectionId", s->connectionid}});
      return;
    }
    if (!received.message) {
      return;
    }
    const BpValue& msg = *received.message;
    const std::string type =
        msg.is_object() && msg.contains("type") && msg["type"].is_string()
            ? msg["type"].get<std::string>()
            : "";
    emit({{"event", "data:message"},
          {"type", type},
          {"packedbytes", bppack(msg).size()}});
    if (type == "mediapipe:hello") {
      sendhello(s, "cafe hello");
    } else if (type == "mediapipe:spike:echo") {
      senddata(s, msg);
    }
  }

  void handlecandidate(const json& payload) {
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
    try {
      it->second->pc->addRemoteCandidate(rtc::Candidate(line, mid));
    } catch (const std::exception& err) {
      emit({{"event", "candidate:error"}, {"error", err.what()}});
    }
  }

  void closesession(const std::shared_ptr<Session>& s, const std::string& why) {
    if (s->closed) {
      return;
    }
    s->closed = true;
    if (s->subscription) {
      pattern_.unsubscribe(s->subscription);
      s->subscription = 0;
    }
    {
      std::lock_guard<std::mutex> lock(s->statsmu);
      for (auto& pair : s->stats) {
        if (pair.second.decoder) {
          opus_decoder_destroy(pair.second.decoder);
          pair.second.decoder = nullptr;
        }
      }
    }
    for (const auto& track : s->tracks) {
      track->resetCallbacks();
    }
    if (s->dc) {
      s->dc->resetCallbacks();
    }
    s->pc->resetCallbacks();
    s->pc->close();
    emit({{"event", "session:closed"},
          {"connectionId", s->connectionid},
          {"purpose", s->purpose.empty() ? s->type : s->purpose},
          {"reason", why}});
  }

  void prune() {
    for (auto it = sessions_.begin(); it != sessions_.end();) {
      if (it->second->closed) {
        it = sessions_.erase(it);
      } else {
        ++it;
      }
    }
  }

  Loop& loop_;
  std::string peerid_;
  std::unique_ptr<PeerJsSignal> signal_;
  std::map<std::string, std::shared_ptr<Session>> sessions_;
  TestPatternSource pattern_;
  bool failed_ = false;
};

} // namespace
} // namespace mediapipe

int main(int argc, char** argv) {
  CLI::App app{"Zed Cafe Mediapipe phase 2a peer spike"};
  std::string userdata;
  std::string peerid;
  int seconds = 0;
  app.add_option("--userdata", userdata,
                 "State dir holding mp-netid (default: platform userData)");
  app.add_option("--peerid", peerid, "Override peer id (mp_ prefix added)");
  app.add_option("--seconds", seconds,
                 "Exit after N seconds (0: run until stdin EOF)");
  CLI11_PARSE(app, argc, argv);

  rtc::InitLogger(rtc::LogLevel::Warning);
  if (userdata.empty()) {
    userdata = mediapipe::defaultuserdatadir();
  }
  const auto resolved =
      mediapipe::resolvemediapipepeerid(userdata + "/mp-netid", peerid);

  mediapipe::Loop loop;
  mediapipe::Spike spike(loop, resolved.peerid);
  std::thread runner([&loop]() { loop.run(); });
  loop.post([&spike]() { spike.start(); });

  std::thread waiter([&loop, seconds]() {
    if (seconds > 0) {
      std::this_thread::sleep_for(std::chrono::seconds(seconds));
    } else {
      std::string line;
      while (std::getline(std::cin, line)) {
      }
    }
    loop.stop();
  });
  waiter.detach();
  runner.join();
  spike.shutdown();
  return spike.failed() ? 1 : 0;
}

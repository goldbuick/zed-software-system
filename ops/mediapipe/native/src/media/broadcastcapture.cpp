#include "media/broadcastcapture.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <stdexcept>

extern "C" {
#include <libavcodec/avcodec.h>
#include <libswscale/swscale.h>
}

#include <opus.h>

#include "statuslog.h"

namespace mediapipe {

namespace {

using Clock = std::chrono::steady_clock;

const size_t VIDEO_QUEUE_CAP = 30;
// Per-track jitter cushion before a track feeds the mix again after an
// underrun, and the ceiling that keeps capture latency bounded.
const size_t AUDIO_PRIME_SAMPLES = OPUS_RATE * 60 / 1000 * OPUS_CHANNELS;
const size_t AUDIO_CAP_SAMPLES = OPUS_RATE * 300 / 1000 * OPUS_CHANNELS;
const int OPUS_MAX_FRAME = 5760;
const auto KEYFRAME_REQUEST_GAP = std::chrono::milliseconds(1000);

// Annex-B access unit carries an IDR slice (NAL type 5).
bool hasidr(const MediaBytes& au) {
  for (size_t i = 0; i + 3 < au.size(); ++i) {
    if (au[i] == 0 && au[i + 1] == 0 && au[i + 2] == 1) {
      if ((au[i + 3] & 0x1f) == 5) {
        return true;
      }
      i += 2;
    }
  }
  return false;
}

std::shared_ptr<const MediaBytes> blackframe() {
  auto rgba = std::make_shared<MediaBytes>(
      size_t(BROADCAST_WIDTH) * BROADCAST_HEIGHT * 4, uint8_t(0));
  for (size_t i = 3; i < rgba->size(); i += 4) {
    (*rgba)[i] = 255;
  }
  return rgba;
}

} // namespace

int16_t pcmfloattos16(float sample) {
  const double s = std::clamp(double(sample), -1.0, 1.0);
  return int16_t(std::floor(s * (s < 0 ? 32768.0 : 32767.0) + 0.5));
}

struct BroadcastCapture::AudioTrack {
  std::string role;
  OpusDecoder* decoder = nullptr;
  std::deque<float> fifo;
  bool primed = false;
  // MP_TRACE broadcast:audiolevels counters, reset each report.
  uint64_t packets = 0;
  double sumsq = 0;
  size_t mixed = 0;

  ~AudioTrack() {
    if (decoder) {
      opus_decoder_destroy(decoder);
    }
  }
};

struct BroadcastCapture::Video {
  std::mutex mu;
  std::condition_variable cv;
  bool stopping = false;
  std::string connectionid;
  uint64_t gen = 0;
  std::deque<std::pair<uint64_t, MediaBytes>> queue;
  bool waitidr = true;
  AVFrame* latest = nullptr;
  uint64_t latestseq = 0;

  std::mutex composemu;
  uint64_t composedseq = 0;
  std::shared_ptr<const MediaBytes> composed;
  std::shared_ptr<const MediaBytes> black = blackframe();
  SwsContext* sws = nullptr;

  ~Video() {
    av_frame_free(&latest);
    sws_freeContext(sws);
  }
};

BroadcastCapture::BroadcastCapture(KeyframeRequest onkeyframe)
    : onkeyframe_(std::move(onkeyframe)), video_(std::make_unique<Video>()) {
  if (!avcodec_find_decoder(AV_CODEC_ID_H264)) {
    throw std::runtime_error("libavcodec has no H264 decoder");
  }
  decode_ = std::thread([this]() { decodeloop(); });
}

BroadcastCapture::~BroadcastCapture() {
  {
    std::lock_guard<std::mutex> lock(video_->mu);
    video_->stopping = true;
  }
  video_->cv.notify_all();
  decode_.join();
}

void BroadcastCapture::attach(const std::string& connectionid,
                              const std::vector<std::string>& roles) {
  {
    std::lock_guard<std::mutex> lock(audiomu_);
    audioconn_ = connectionid;
    audio_.clear();
    for (const std::string& role : roles) {
      auto track = std::make_unique<AudioTrack>();
      track->role = role;
      int error = 0;
      track->decoder = opus_decoder_create(OPUS_RATE, OPUS_CHANNELS, &error);
      if (error != OPUS_OK || !track->decoder) {
        throw std::runtime_error("opus_decoder_create failed");
      }
      audio_.push_back(std::move(track));
    }
  }
  {
    std::lock_guard<std::mutex> lock(video_->mu);
    video_->connectionid = connectionid;
    video_->gen += 1;
    video_->queue.clear();
    video_->waitidr = true;
    av_frame_free(&video_->latest);
    video_->latestseq += 1;
  }
  onkeyframe_(connectionid);
}

void BroadcastCapture::detach(const std::string& connectionid) {
  {
    std::lock_guard<std::mutex> lock(audiomu_);
    if (audioconn_ == connectionid) {
      audioconn_.clear();
      audio_.clear();
    }
  }
  std::lock_guard<std::mutex> lock(video_->mu);
  if (video_->connectionid == connectionid) {
    video_->connectionid.clear();
    video_->gen += 1;
    video_->queue.clear();
    av_frame_free(&video_->latest);
    video_->latestseq += 1;
  }
}

void BroadcastCapture::onbroadcastvideo(const std::string& connectionid,
                                        const uint8_t* data, size_t size) {
  bool overflow = false;
  {
    std::lock_guard<std::mutex> lock(video_->mu);
    if (connectionid != video_->connectionid) {
      return;
    }
    if (video_->queue.size() >= VIDEO_QUEUE_CAP) {
      video_->queue.clear();
      video_->waitidr = true;
      overflow = true;
    }
    video_->queue.emplace_back(video_->gen, MediaBytes(data, data + size));
  }
  video_->cv.notify_one();
  if (overflow) {
    tracejson(
        {{"event", "broadcast:videooverflow"}, {"connectionId", connectionid}});
    onkeyframe_(connectionid);
  }
}

void BroadcastCapture::onbroadcastaudio(const std::string& connectionid,
                                        int index, const uint8_t* data,
                                        size_t size) {
  std::lock_guard<std::mutex> lock(audiomu_);
  if (connectionid != audioconn_ || index < 0 ||
      size_t(index) >= audio_.size()) {
    return;
  }
  AudioTrack& track = *audio_[size_t(index)];
  float pcm[OPUS_MAX_FRAME * OPUS_CHANNELS];
  const int frames = opus_decode_float(track.decoder, data, opus_int32(size),
                                       pcm, OPUS_MAX_FRAME, 0);
  if (frames <= 0) {
    return;
  }
  track.packets += 1;
  track.fifo.insert(track.fifo.end(), pcm, pcm + frames * OPUS_CHANNELS);
  while (track.fifo.size() > AUDIO_CAP_SAMPLES) {
    track.fifo.pop_front();
  }
}

void BroadcastCapture::mixaudio(int16_t* live, int16_t* vod, size_t frames) {
  const size_t samples = frames * OPUS_CHANNELS;
  std::vector<float> livemix(samples, 0.0f);
  std::vector<float> vodmix(samples, 0.0f);
  {
    std::lock_guard<std::mutex> lock(audiomu_);
    for (auto& entry : audio_) {
      AudioTrack& track = *entry;
      if (!track.primed && track.fifo.size() >= AUDIO_PRIME_SAMPLES) {
        track.primed = true;
      }
      if (!track.primed) {
        continue;
      }
      const size_t take = std::min(samples, track.fifo.size());
      const bool synth = track.role == AUDIO_TRACK_SYNTH;
      for (size_t i = 0; i < take; ++i) {
        const float v = track.fifo[i];
        track.sumsq += double(v) * v;
        livemix[i] += v;
        if (synth) {
          vodmix[i] += v;
        }
      }
      track.mixed += take;
      track.fifo.erase(track.fifo.begin(),
                       track.fifo.begin() + std::ptrdiff_t(take));
      if (take < samples) {
        track.primed = false;
      }
    }
  }
  for (size_t i = 0; i < samples; ++i) {
    live[i] = pcmfloattos16(livemix[i]);
    if (vod) {
      vod[i] = pcmfloattos16(vodmix[i]);
    }
  }
  tracelevels(livemix, vod ? &vodmix : nullptr);
}

void BroadcastCapture::tracelevels(const std::vector<float>& livemix,
                                   const std::vector<float>* vodmix) {
  if (!traceenabled()) {
    return;
  }
  for (float v : livemix) {
    livesumsq_ += double(v) * v;
  }
  if (vodmix) {
    for (float v : *vodmix) {
      vodsumsq_ += double(v) * v;
    }
  }
  busmixed_ += livemix.size();
  // 100 mix calls = 2 s at the 20 ms egress audio pump.
  if (++levelcalls_ < 100) {
    return;
  }
  auto rms = [](double sumsq, size_t count) {
    return count ? std::sqrt(sumsq / double(count)) : 0.0;
  };
  nlohmann::json tracks = nlohmann::json::array();
  {
    std::lock_guard<std::mutex> lock(audiomu_);
    for (size_t i = 0; i < audio_.size(); ++i) {
      AudioTrack& track = *audio_[i];
      tracks.push_back({{"index", i},
                        {"role", track.role},
                        {"packets", track.packets},
                        {"fifo", track.fifo.size()},
                        {"primed", track.primed},
                        {"rms", rms(track.sumsq, track.mixed)}});
      track.packets = 0;
      track.sumsq = 0;
      track.mixed = 0;
    }
  }
  tracejson({{"event", "broadcast:audiolevels"},
             {"tracks", tracks},
             {"livebusrms", rms(livesumsq_, busmixed_)},
             {"vodbus", vodmix != nullptr},
             {"vodbusrms", rms(vodsumsq_, busmixed_)}});
  levelcalls_ = 0;
  livesumsq_ = 0;
  vodsumsq_ = 0;
  busmixed_ = 0;
}

std::shared_ptr<const MediaBytes> BroadcastCapture::composeframe() {
  Video& v = *video_;
  AVFrame* frame = nullptr;
  uint64_t seq = 0;
  {
    std::lock_guard<std::mutex> lock(v.mu);
    if (!v.latest) {
      return v.black;
    }
    seq = v.latestseq;
    std::lock_guard<std::mutex> composelock(v.composemu);
    if (seq == v.composedseq && v.composed) {
      return v.composed;
    }
    frame = av_frame_clone(v.latest);
  }
  if (!frame) {
    throw std::runtime_error("av_frame_clone failed");
  }
  std::lock_guard<std::mutex> composelock(v.composemu);
  // compositor.ts draw: black fill, contain-fit drawImage.
  const double scale = std::min(double(BROADCAST_WIDTH) / frame->width,
                                double(BROADCAST_HEIGHT) / frame->height);
  const int dw =
      std::clamp(int(std::lround(frame->width * scale)), 2, BROADCAST_WIDTH);
  const int dh =
      std::clamp(int(std::lround(frame->height * scale)), 2, BROADCAST_HEIGHT);
  const int dx = (BROADCAST_WIDTH - dw) / 2;
  const int dy = (BROADCAST_HEIGHT - dh) / 2;
  v.sws = sws_getCachedContext(
      v.sws, frame->width, frame->height, AVPixelFormat(frame->format), dw, dh,
      AV_PIX_FMT_RGBA, SWS_BILINEAR, nullptr, nullptr, nullptr);
  if (!v.sws) {
    av_frame_free(&frame);
    throw std::runtime_error("broadcast sws_getCachedContext failed");
  }
  const int* coeffs = sws_getCoefficients(
      frame->colorspace == AVCOL_SPC_BT709 ? SWS_CS_ITU709 : SWS_CS_ITU601);
  const int* rgbcoeffs = sws_getCoefficients(SWS_CS_DEFAULT);
  sws_setColorspaceDetails(v.sws, coeffs,
                           frame->color_range == AVCOL_RANGE_JPEG ? 1 : 0,
                           rgbcoeffs, 1, 0, 1 << 16, 1 << 16);
  auto out = std::make_shared<MediaBytes>(*v.black);
  uint8_t* dst[4] = {out->data() + (size_t(dy) * BROADCAST_WIDTH + dx) * 4,
                     nullptr, nullptr, nullptr};
  const int dststride[4] = {BROADCAST_WIDTH * 4, 0, 0, 0};
  sws_scale(v.sws, frame->data, frame->linesize, 0, frame->height, dst,
            dststride);
  av_frame_free(&frame);
  v.composed = out;
  v.composedseq = seq;
  return out;
}

void BroadcastCapture::decodeloop() {
  Video& v = *video_;
  const AVCodec* codec = avcodec_find_decoder(AV_CODEC_ID_H264);
  AVCodecContext* ctx = nullptr;
  AVPacket* packet = av_packet_alloc();
  AVFrame* frame = av_frame_alloc();
  uint64_t ctxgen = 0;
  Clock::time_point lastrequest{};
  auto requestkeyframe = [&](const std::string& connectionid) {
    const auto now = Clock::now();
    if (now - lastrequest >= KEYFRAME_REQUEST_GAP) {
      lastrequest = now;
      onkeyframe_(connectionid);
    }
  };
  while (true) {
    std::pair<uint64_t, MediaBytes> item;
    std::string connectionid;
    bool waitidr = false;
    {
      std::unique_lock<std::mutex> lock(v.mu);
      v.cv.wait(lock, [&v]() { return v.stopping || !v.queue.empty(); });
      if (v.stopping) {
        break;
      }
      item = std::move(v.queue.front());
      v.queue.pop_front();
      if (item.first != v.gen) {
        continue;
      }
      connectionid = v.connectionid;
      waitidr = v.waitidr;
      if (waitidr && hasidr(item.second)) {
        v.waitidr = false;
        waitidr = false;
      }
    }
    if (waitidr) {
      requestkeyframe(connectionid);
      continue;
    }
    if (!ctx || ctxgen != item.first) {
      avcodec_free_context(&ctx);
      ctx = avcodec_alloc_context3(codec);
      ctx->flags |= AV_CODEC_FLAG_LOW_DELAY;
      ctx->thread_type = FF_THREAD_SLICE;
      if (avcodec_open2(ctx, codec, nullptr) < 0) {
        avcodec_free_context(&ctx);
        statusline("mediapipe: broadcast H264 decoder open failed");
        continue;
      }
      ctxgen = item.first;
    }
    packet->data = item.second.data();
    packet->size = int(item.second.size());
    const int sent = avcodec_send_packet(ctx, packet);
    av_packet_unref(packet);
    if (sent < 0 && sent != AVERROR(EAGAIN)) {
      avcodec_flush_buffers(ctx);
      {
        std::lock_guard<std::mutex> lock(v.mu);
        v.waitidr = true;
      }
      tracejson({{"event", "broadcast:decodeerror"}, {"code", sent}});
      requestkeyframe(connectionid);
      continue;
    }
    while (avcodec_receive_frame(ctx, frame) == 0) {
      std::lock_guard<std::mutex> lock(v.mu);
      if (item.first == v.gen) {
        av_frame_free(&v.latest);
        v.latest = av_frame_clone(frame);
        v.latestseq += 1;
      }
      av_frame_unref(frame);
    }
  }
  av_frame_free(&frame);
  av_packet_free(&packet);
  avcodec_free_context(&ctx);
}

} // namespace mediapipe

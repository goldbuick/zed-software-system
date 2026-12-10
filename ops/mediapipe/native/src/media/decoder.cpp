#include "media/decoder.h"

#include <algorithm>
#include <cmath>
#include <stdexcept>

extern "C" {
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/channel_layout.h>
#include <libavutil/imgutils.h>
#include <libswresample/swresample.h>
#include <libswscale/swscale.h>
}

#include "media/mediatypes.h"

namespace mediapipe {

namespace {

// Decode-ahead caps. Decoding continues while either queue is below its cap
// so a coarse mux interleave cannot stall the audio clock.
const size_t VIDEO_QUEUE_CAP = 40;
const size_t AUDIO_QUEUE_CAP_FRAMES = OPUS_RATE * 2;

std::string averror(int code) {
  char buf[AV_ERROR_MAX_STRING_SIZE] = {0};
  av_strerror(code, buf, sizeof(buf));
  return buf;
}

struct FormatCloser {
  void operator()(AVFormatContext* ctx) const { avformat_close_input(&ctx); }
};
struct CodecCloser {
  void operator()(AVCodecContext* ctx) const { avcodec_free_context(&ctx); }
};
struct FrameCloser {
  void operator()(AVFrame* frame) const { av_frame_free(&frame); }
};
struct PacketCloser {
  void operator()(AVPacket* packet) const { av_packet_free(&packet); }
};
struct SwsCloser {
  void operator()(SwsContext* ctx) const { sws_freeContext(ctx); }
};
struct SwrCloser {
  void operator()(SwrContext* ctx) const { swr_free(&ctx); }
};

using FormatPtr = std::unique_ptr<AVFormatContext, FormatCloser>;
using CodecPtr = std::unique_ptr<AVCodecContext, CodecCloser>;
using FramePtr = std::unique_ptr<AVFrame, FrameCloser>;
using PacketPtr = std::unique_ptr<AVPacket, PacketCloser>;

FormatPtr openformat(const std::string& path) {
  AVFormatContext* raw = nullptr;
  const int rc = avformat_open_input(&raw, path.c_str(), nullptr, nullptr);
  if (rc < 0) {
    throw std::runtime_error("media open failed: " + averror(rc));
  }
  FormatPtr ctx(raw);
  const int info = avformat_find_stream_info(ctx.get(), nullptr);
  if (info < 0) {
    throw std::runtime_error("media probe failed: " + averror(info));
  }
  return ctx;
}

CodecPtr opencodec(AVStream* stream) {
  const AVCodec* codec = avcodec_find_decoder(stream->codecpar->codec_id);
  if (!codec) {
    throw std::runtime_error(std::string("no decoder for ") +
                             avcodec_get_name(stream->codecpar->codec_id));
  }
  CodecPtr ctx(avcodec_alloc_context3(codec));
  if (!ctx) {
    throw std::runtime_error("avcodec_alloc_context3 failed");
  }
  avcodec_parameters_to_context(ctx.get(), stream->codecpar);
  ctx->pkt_timebase = stream->time_base;
  ctx->thread_count = 0;
  const int rc = avcodec_open2(ctx.get(), codec, nullptr);
  if (rc < 0) {
    throw std::runtime_error("decoder open failed: " + averror(rc));
  }
  return ctx;
}

int findvideostream(AVFormatContext* ctx) {
  for (unsigned i = 0; i < ctx->nb_streams; ++i) {
    AVStream* stream = ctx->streams[i];
    if (stream->codecpar->codec_type == AVMEDIA_TYPE_VIDEO &&
        !(stream->disposition & AV_DISPOSITION_ATTACHED_PIC)) {
      return int(i);
    }
  }
  return -1;
}

RgbaImage torgba(AVFrame* frame, int width, int height, int flags) {
  RgbaImage image;
  image.width = width;
  image.height = height;
  image.rgba.resize(size_t(width) * size_t(height) * 4);
  std::unique_ptr<SwsContext, SwsCloser> sws(sws_getContext(
      frame->width, frame->height, AVPixelFormat(frame->format), width, height,
      AV_PIX_FMT_RGBA, flags, nullptr, nullptr, nullptr));
  if (!sws) {
    throw std::runtime_error("sws_getContext failed");
  }
  uint8_t* dst[4] = {image.rgba.data(), nullptr, nullptr, nullptr};
  int dststride[4] = {width * 4, 0, 0, 0};
  sws_scale(sws.get(), frame->data, frame->linesize, 0, frame->height, dst,
            dststride);
  return image;
}

} // namespace

struct MediaDecoder::State {
  FormatPtr format;
  CodecPtr video;
  CodecPtr audio;
  std::unique_ptr<SwsContext, SwsCloser> sws;
  std::unique_ptr<SwrContext, SwrCloser> swr;
  int srcwidth = 0;
  int srcheight = 0;
  int srcformat = -1;
  int dstwidth = 0;
  int dstheight = 0;
  double starttime = 0;
};

RgbaImage decodeimage(const std::string& path) {
  FormatPtr format = openformat(path);
  const int index =
      av_find_best_stream(format.get(), AVMEDIA_TYPE_VIDEO, -1, -1, nullptr, 0);
  if (index < 0) {
    throw std::runtime_error("artwork has no image stream");
  }
  CodecPtr codec = opencodec(format->streams[index]);
  PacketPtr packet(av_packet_alloc());
  FramePtr frame(av_frame_alloc());
  while (av_read_frame(format.get(), packet.get()) >= 0) {
    const bool mine = packet->stream_index == index;
    if (mine) {
      avcodec_send_packet(codec.get(), packet.get());
    }
    av_packet_unref(packet.get());
    if (mine && avcodec_receive_frame(codec.get(), frame.get()) == 0) {
      return torgba(frame.get(), frame->width, frame->height, SWS_BILINEAR);
    }
  }
  avcodec_send_packet(codec.get(), nullptr);
  if (avcodec_receive_frame(codec.get(), frame.get()) == 0) {
    return torgba(frame.get(), frame->width, frame->height, SWS_BILINEAR);
  }
  throw std::runtime_error("artwork decode produced no frame");
}

MediaDecoder::MediaDecoder(const std::string& path, bool wantvideo,
                           int fitwidth, int fitheight)
    : state_(std::make_unique<State>()), fitwidth_(fitwidth),
      fitheight_(fitheight) {
  state_->format = openformat(path);
  AVFormatContext* format = state_->format.get();
  if (format->start_time != AV_NOPTS_VALUE) {
    state_->starttime = double(format->start_time) / AV_TIME_BASE;
  }
  if (format->duration != AV_NOPTS_VALUE && format->duration > 0) {
    duration_ = double(format->duration) / AV_TIME_BASE;
  }
  if (wantvideo) {
    videostream_ = findvideostream(format);
    if (videostream_ < 0) {
      throw std::runtime_error("video load failed: no video stream");
    }
    state_->video = opencodec(format->streams[videostream_]);
  }
  audiostream_ =
      av_find_best_stream(format, AVMEDIA_TYPE_AUDIO, -1, -1, nullptr, 0);
  if (audiostream_ >= 0) {
    state_->audio = opencodec(format->streams[audiostream_]);
    AVChannelLayout out = AV_CHANNEL_LAYOUT_STEREO;
    SwrContext* swr = nullptr;
    const int rc = swr_alloc_set_opts2(
        &swr, &out, AV_SAMPLE_FMT_FLT, OPUS_RATE, &state_->audio->ch_layout,
        state_->audio->sample_fmt, state_->audio->sample_rate, 0, nullptr);
    if (rc < 0 || swr_init(swr) < 0) {
      swr_free(&swr);
      throw std::runtime_error("audio resampler init failed");
    }
    state_->swr.reset(swr);
  } else {
    audiostream_ = -1;
  }
  if (!hasvideo() && !hasaudio()) {
    throw std::runtime_error("media has no playable audio or video");
  }
  thread_ = std::thread([this]() { decodeloop(); });
}

MediaDecoder::~MediaDecoder() {
  stop_ = true;
  cv_.notify_all();
  if (thread_.joinable()) {
    thread_.join();
  }
}

bool MediaDecoder::wantmore() {
  const bool audiofull =
      !hasaudio() || audio_.size() / 2 >= AUDIO_QUEUE_CAP_FRAMES;
  const bool videofull = !hasvideo() || video_.size() >= VIDEO_QUEUE_CAP;
  return !(audiofull && videofull);
}

void MediaDecoder::decodeloop() {
  AVFormatContext* format = state_->format.get();
  PacketPtr packet(av_packet_alloc());
  FramePtr frame(av_frame_alloc());
  std::vector<float> pcm;

  const auto pushvideo = [&](AVFrame* decoded) {
    AVStream* stream = format->streams[videostream_];
    const int64_t ts = decoded->best_effort_timestamp;
    const double pts =
        ts == AV_NOPTS_VALUE
            ? 0
            : double(ts) * av_q2d(stream->time_base) - state_->starttime;
    if (decoded->width != state_->srcwidth ||
        decoded->height != state_->srcheight ||
        decoded->format != state_->srcformat) {
      AVRational sar = av_guess_sample_aspect_ratio(format, stream, decoded);
      const double aspect = (sar.num > 0 && sar.den > 0 ? av_q2d(sar) : 1.0) *
                            decoded->width / std::max(1, decoded->height);
      // drawcontainvideo: scale = min(cw / vw, ch / vh), up or down.
      state_->dstwidth = fitwidth_;
      state_->dstheight = std::max(2, int(std::lround(fitwidth_ / aspect)));
      if (state_->dstheight > fitheight_) {
        state_->dstheight = fitheight_;
        state_->dstwidth = std::max(2, int(std::lround(fitheight_ * aspect)));
      }
      state_->srcwidth = decoded->width;
      state_->srcheight = decoded->height;
      state_->srcformat = decoded->format;
      state_->sws.reset(sws_getContext(
          decoded->width, decoded->height, AVPixelFormat(decoded->format),
          state_->dstwidth, state_->dstheight, AV_PIX_FMT_RGBA, SWS_POINT,
          nullptr, nullptr, nullptr));
      if (!state_->sws) {
        throw std::runtime_error("sws_getContext failed");
      }
    }
    auto out = std::make_shared<DecodedVideoFrame>();
    out->pts = pts;
    out->image.width = state_->dstwidth;
    out->image.height = state_->dstheight;
    out->image.rgba.resize(size_t(state_->dstwidth) * state_->dstheight * 4);
    uint8_t* dst[4] = {out->image.rgba.data(), nullptr, nullptr, nullptr};
    int dststride[4] = {state_->dstwidth * 4, 0, 0, 0};
    sws_scale(state_->sws.get(), decoded->data, decoded->linesize, 0,
              decoded->height, dst, dststride);
    std::lock_guard<std::mutex> lock(mu_);
    video_.push_back(std::move(out));
    while (video_.size() > VIDEO_QUEUE_CAP + VIDEO_QUEUE_CAP / 2) {
      video_.pop_front();
    }
  };

  const auto pushaudio = [&](AVFrame* decoded) {
    const int capacity = swr_get_out_samples(state_->swr.get(),
                                             decoded ? decoded->nb_samples : 0);
    if (capacity <= 0) {
      return;
    }
    pcm.resize(size_t(capacity) * 2);
    uint8_t* out[1] = {reinterpret_cast<uint8_t*>(pcm.data())};
    const int got = swr_convert(
        state_->swr.get(), out, capacity,
        decoded ? const_cast<const uint8_t**>(decoded->extended_data) : nullptr,
        decoded ? decoded->nb_samples : 0);
    if (got <= 0) {
      return;
    }
    std::lock_guard<std::mutex> lock(mu_);
    audio_.insert(audio_.end(), pcm.begin(), pcm.begin() + size_t(got) * 2);
  };

  const auto drain = [&](AVCodecContext* codec, bool video) {
    while (avcodec_receive_frame(codec, frame.get()) == 0) {
      if (video) {
        pushvideo(frame.get());
      } else {
        pushaudio(frame.get());
      }
      av_frame_unref(frame.get());
    }
  };

  try {
    while (!stop_) {
      {
        std::unique_lock<std::mutex> lock(mu_);
        cv_.wait(lock, [this]() { return stop_ || wantmore(); });
      }
      if (stop_) {
        break;
      }
      const int rc = av_read_frame(format, packet.get());
      if (rc == AVERROR_EOF) {
        break;
      }
      if (rc < 0) {
        throw std::runtime_error("media read failed: " + averror(rc));
      }
      if (packet->stream_index == videostream_) {
        avcodec_send_packet(state_->video.get(), packet.get());
        drain(state_->video.get(), true);
      } else if (packet->stream_index == audiostream_) {
        avcodec_send_packet(state_->audio.get(), packet.get());
        drain(state_->audio.get(), false);
      }
      av_packet_unref(packet.get());
    }
    if (!stop_) {
      if (state_->video) {
        avcodec_send_packet(state_->video.get(), nullptr);
        drain(state_->video.get(), true);
      }
      if (state_->audio) {
        avcodec_send_packet(state_->audio.get(), nullptr);
        drain(state_->audio.get(), false);
        pushaudio(nullptr);
      }
    }
  } catch (const std::exception& err) {
    std::lock_guard<std::mutex> lock(mu_);
    error_ = err.what();
  }
  std::lock_guard<std::mutex> lock(mu_);
  eof_ = true;
}

size_t MediaDecoder::readaudio(float* out, size_t frames) {
  std::lock_guard<std::mutex> lock(mu_);
  const size_t available = std::min(frames, audio_.size() / 2);
  std::copy(audio_.begin(), audio_.begin() + std::ptrdiff_t(available * 2),
            out);
  audio_.erase(audio_.begin(), audio_.begin() + std::ptrdiff_t(available * 2));
  cv_.notify_all();
  return available;
}

std::shared_ptr<DecodedVideoFrame> MediaDecoder::videoat(double clock) {
  std::lock_guard<std::mutex> lock(mu_);
  std::shared_ptr<DecodedVideoFrame> picked;
  while (!video_.empty() && video_.front()->pts <= clock) {
    picked = video_.front();
    video_.pop_front();
  }
  if (picked) {
    cv_.notify_all();
  }
  return picked;
}

bool MediaDecoder::drained() {
  std::lock_guard<std::mutex> lock(mu_);
  return eof_ && audio_.empty() && video_.empty();
}

std::string MediaDecoder::error() {
  std::lock_guard<std::mutex> lock(mu_);
  return error_;
}

} // namespace mediapipe

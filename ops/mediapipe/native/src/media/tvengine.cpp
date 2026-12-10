#include "media/tvengine.h"

#include <algorithm>
#include <cctype>
#include <cmath>

#include "media/glcontext.h"
#include "media/milkdrop.h"
#include "media/visualizer.h"
#include "statuslog.h"

namespace mediapipe {

namespace {

const auto VIDEO_FRAME = std::chrono::microseconds(1000000 / BOARDTV_FPS);
const auto AUDIO_FRAME =
    std::chrono::microseconds(1000000LL * OPUS_FRAME_SAMPLES / OPUS_RATE);

// playback.ts startplayback audioext.
bool audioextension(const std::string& path) {
  const auto dot = path.rfind('.');
  if (dot == std::string::npos) {
    return false;
  }
  std::string ext = path.substr(dot);
  std::transform(ext.begin(), ext.end(), ext.begin(),
                 [](unsigned char c) { return char(std::tolower(c)); });
  return ext == ".m4a" || ext == ".mp3" || ext == ".opus" || ext == ".ogg" ||
         ext == ".aac";
}

} // namespace

TvEngine::TvEngine(std::string fontpath, std::string presetsdir,
                   TvEngineEvents events)
    : fontpath_(std::move(fontpath)), presetsdir_(std::move(presetsdir)),
      vizpool_(vizpresetpool(listmilkdroppresets(presetsdir_))),
      events_(std::move(events)), epoch_(std::chrono::steady_clock::now()) {}

TvEngine::~TvEngine() { shutdown(); }

void TvEngine::start() {
  render_ = std::thread([this]() { renderloop(); });
  audio_ = std::thread([this]() { audioloop(); });
}

void TvEngine::shutdown() {
  if (stopping_.exchange(true)) {
    return;
  }
  {
    std::lock_guard<std::mutex> lock(mu_);
  }
  wake_.notify_all();
  if (render_.joinable()) {
    render_.join();
  }
  if (audio_.joinable()) {
    audio_.join();
  }
  std::lock_guard<std::mutex> lock(mu_);
  decoder_.reset();
}

double TvEngine::seconds() const {
  return std::chrono::duration<double>(std::chrono::steady_clock::now() -
                                       epoch_)
      .count();
}

bool TvEngine::active() { return stopping_ || fanout_.count() > 0; }

int TvEngine::subscribe(MediaSink onvideo, MediaSink onaudio) {
  const int id = fanout_.subscribe(std::move(onvideo), std::move(onaudio));
  {
    std::lock_guard<std::mutex> lock(mu_);
  }
  wake_.notify_all();
  return id;
}

void TvEngine::unsubscribe(int id) { fanout_.unsubscribe(id); }

void TvEngine::requestkeyframe() { fanout_.requestkeyframe(); }

uint64_t TvEngine::play(const TvPlayback& playback) {
  const bool audioonly = playback.audioonly || audioextension(playback.path);
  auto decoder = std::make_shared<MediaDecoder>(playback.path, !audioonly,
                                                BOARDTV_WIDTH, BOARDTV_HEIGHT);
  std::shared_ptr<RgbaImage> artwork;
  if (audioonly && !playback.artwork.empty()) {
    // visualizer.ts start: artwork is optional decoration; a bad cover
    // plays without an underlay.
    try {
      artwork = std::make_shared<RgbaImage>(decodeimage(playback.artwork));
    } catch (const std::exception& err) {
      tracejson({{"event", "artwork:error"}, {"error", err.what()}});
    }
  }
  analyser_.reset();
  std::lock_guard<std::mutex> lock(mu_);
  decoder_ = std::move(decoder);
  token_ += 1;
  endedsent_ = false;
  clock_ = 0;
  scene_.mode = audioonly ? CompositorMode::Audio : CompositorMode::Video;
  scene_.vizpreset = audioonly ? pickrandompreset(vizpool_) : "";
  if (audioonly) {
    statusline("visualizer preset " + scene_.vizpreset);
  }
  artwork_ = artwork;
  artworkdirty_ = true;
  videoreset_ = true;
  vizreset_ = true;
  return token_;
}

void TvEngine::stop() {
  std::shared_ptr<MediaDecoder> old;
  {
    std::lock_guard<std::mutex> lock(mu_);
    old = std::move(decoder_);
    decoder_.reset();
    token_ += 1;
    held_ = false;
    clock_ = 0;
    scene_.mode = CompositorMode::Placard;
    scene_.vizpreset.clear();
    scene_.progress = -1;
    artwork_.reset();
    artworkdirty_ = true;
    videoreset_ = true;
  }
  analyser_.reset();
}

bool TvEngine::playing() {
  std::lock_guard<std::mutex> lock(mu_);
  return decoder_ != nullptr;
}

void TvEngine::sethold(bool hold) {
  std::lock_guard<std::mutex> lock(mu_);
  held_ = hold;
}

void TvEngine::sethud(const std::string& phase, const std::string& detail) {
  std::lock_guard<std::mutex> lock(mu_);
  scene_.hud.phase = phase;
  scene_.hud.detail = detail;
}

void TvEngine::setmetalines(const std::vector<std::string>& lines) {
  std::vector<std::string> next;
  for (const auto& line : lines) {
    const auto first = line.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) {
      continue;
    }
    const auto last = line.find_last_not_of(" \t\r\n");
    next.push_back(line.substr(first, last - first + 1));
  }
  std::lock_guard<std::mutex> lock(mu_);
  scene_.hud.metalines = next;
}

bool TvEngine::switchviz(std::string& presetid, std::string& error) {
  std::lock_guard<std::mutex> lock(mu_);
  if (!decoder_ || scene_.mode != CompositorMode::Audio) {
    error = "no audio-only visualizer playing";
    return false;
  }
  scene_.vizpreset = pickotherrandompreset(vizpool_, scene_.vizpreset);
  vizreset_ = true;
  statusline("visualizer preset " + scene_.vizpreset);
  presetid = scene_.vizpreset;
  return true;
}

void TvEngine::renderloop() {
  std::unique_ptr<GlContext> gl;
  std::unique_ptr<Compositor> compositor;
  std::unique_ptr<H264Encoder> encoder;
  std::vector<uint8_t> rgba;
  std::vector<uint8_t> i420(size_t(BOARDTV_WIDTH) * BOARDTV_HEIGHT * 3 / 2);
  auto next = std::chrono::steady_clock::now();
  while (!stopping_) {
    {
      std::unique_lock<std::mutex> lock(mu_);
      if (fanout_.count() == 0) {
        wake_.wait(lock, [this]() { return active(); });
        next = std::chrono::steady_clock::now();
      }
    }
    if (stopping_) {
      break;
    }
    if (!compositor) {
      try {
        gl = std::make_unique<GlContext>();
        gl->makecurrent();
        compositor = std::make_unique<Compositor>(fontpath_, presetsdir_);
        encoder = std::make_unique<H264Encoder>();
      } catch (const std::exception& err) {
        events_.onfatal(std::string("board TV renderer: ") + err.what());
        return;
      }
    }

    CompositorScene scene;
    std::shared_ptr<MediaDecoder> decoder;
    std::shared_ptr<RgbaImage> artwork;
    bool artworkdirty = false;
    bool videoreset = false;
    bool vizreset = false;
    double clock = 0;
    {
      std::lock_guard<std::mutex> lock(mu_);
      scene = scene_;
      decoder = decoder_;
      clock = clock_;
      artworkdirty = artworkdirty_;
      artwork = artwork_;
      videoreset = videoreset_;
      vizreset = vizreset_;
      artworkdirty_ = false;
      videoreset_ = false;
      vizreset_ = false;
    }
    if (artworkdirty) {
      compositor->setartwork(artwork.get());
    }
    if (videoreset) {
      compositor->clearvideo();
    }
    if (vizreset) {
      compositor->resetviz();
    }
    if (decoder) {
      if (scene.mode == CompositorMode::Video) {
        auto frame = decoder->videoat(clock);
        if (frame) {
          compositor->setvideo(frame->image);
        }
      }
      const double duration = decoder->duration();
      scene.progress =
          duration > 0 ? std::clamp(clock / duration, 0.0, 1.0) : -1;
    } else {
      scene.progress = -1;
    }
    try {
      compositor->render(scene, analyser_, rgba);
    } catch (const std::exception& err) {
      events_.onfatal(std::string("board TV readback: ") + err.what());
      return;
    }
    rgbatoi420(rgba.data(), BOARDTV_WIDTH, BOARDTV_HEIGHT, i420.data());
    const MediaClock at(seconds());
    const MediaBytes au =
        encoder->encode(i420.data(), at, fanout_.takekeyframe());
    if (!au.empty()) {
      fanout_.sendvideo(au, at);
    }
    next += VIDEO_FRAME;
    const auto now = std::chrono::steady_clock::now();
    if (next < now - VIDEO_FRAME * 4) {
      next = now;
    }
    std::this_thread::sleep_until(next);
  }
  compositor.reset();
  encoder.reset();
  if (gl) {
    gl->release();
  }
}

void TvEngine::audioloop() {
  std::unique_ptr<OpusFrameEncoder> encoder;
  std::vector<float> pcm(size_t(OPUS_FRAME_SAMPLES) * OPUS_CHANNELS);
  std::vector<int16_t> s16(pcm.size());
  auto next = std::chrono::steady_clock::now();
  // RTP audio time must advance exactly one frame per packet; wall-clock
  // stamps make the receiver conceal the gaps. Re-anchor only on resume.
  int64_t sample = std::llround(seconds() * OPUS_RATE);
  while (!stopping_) {
    {
      std::unique_lock<std::mutex> lock(mu_);
      if (fanout_.count() == 0) {
        wake_.wait(lock, [this]() { return active(); });
        next = std::chrono::steady_clock::now();
        sample = std::llround(seconds() * OPUS_RATE);
      }
    }
    if (stopping_) {
      break;
    }
    if (!encoder) {
      encoder = std::make_unique<OpusFrameEncoder>();
    }

    std::shared_ptr<MediaDecoder> decoder;
    uint64_t token = 0;
    bool held = false;
    {
      std::lock_guard<std::mutex> lock(mu_);
      decoder = decoder_;
      token = token_;
      held = held_ || endedsent_;
    }
    std::fill(pcm.begin(), pcm.end(), 0.0f);
    if (decoder && !held) {
      const size_t got =
          decoder->hasaudio()
              ? decoder->readaudio(pcm.data(), OPUS_FRAME_SAMPLES)
              : 0;
      const size_t advance = decoder->hasaudio() ? got : OPUS_FRAME_SAMPLES;
      bool ended = false;
      std::string error;
      if (decoder->drained()) {
        ended = true;
        error = decoder->error();
      }
      {
        std::lock_guard<std::mutex> lock(mu_);
        if (token == token_) {
          clock_ += double(advance) / OPUS_RATE;
          if (ended) {
            endedsent_ = true;
          }
        } else {
          ended = false;
        }
      }
      if (ended) {
        events_.onended(token, error);
      }
    }
    analyser_.push(pcm.data(), OPUS_FRAME_SAMPLES);
    for (size_t i = 0; i < pcm.size(); ++i) {
      s16[i] = int16_t(std::lround(std::clamp(pcm[i], -1.0f, 1.0f) * 32767.0f));
    }
    const MediaClock at(double(sample) / OPUS_RATE);
    sample += OPUS_FRAME_SAMPLES;
    const MediaBytes packet = encoder->encode(s16.data());
    if (!packet.empty()) {
      fanout_.sendaudio(packet, at);
    }
    next += AUDIO_FRAME;
    const auto now = std::chrono::steady_clock::now();
    if (next < now - AUDIO_FRAME * 4) {
      next = now;
      sample = std::llround(seconds() * OPUS_RATE);
    }
    std::this_thread::sleep_until(next);
  }
}

} // namespace mediapipe

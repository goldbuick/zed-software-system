#pragma once

#include <chrono>
#include <memory>
#include <string>
#include <vector>

#include "media/decoder.h"
#include "media/milkdrop.h"
#include "media/visualizer.h"

struct NVGcontext;

namespace mediapipe {

class Analyser;

enum class CompositorMode { Placard, Video, Audio };

// statushud.ts MQ_HUD_STATE (secondary is never drawn, so it is not kept).
struct HudState {
  std::string phase;
  std::string detail;
  std::vector<std::string> metalines;
};

struct CompositorScene {
  CompositorMode mode = CompositorMode::Placard;
  HudState hud;
  // 0..1 playback fraction, or -1 when unknown / not playing.
  double progress = -1;
  std::string vizpreset;
};

// statushud.ts hudphaselabel.
std::string hudphaselabel(const std::string& phase, const std::string& detail);

// BT.601 limited-range RGBA (top-down) to tightly packed I420.
void rgbatoi420(const uint8_t* rgba, int width, int height, uint8_t* i420);

// streamcompositor.ts + statushud.ts + vhspass.ts at BOARDTV_WIDTH x
// BOARDTV_HEIGHT. Owns GL objects: construct, render, destroy on the thread
// that holds the current GL context.
class Compositor {
public:
  Compositor(const std::string& fontpath, std::string presetsdir);
  ~Compositor();
  Compositor(const Compositor&) = delete;
  Compositor& operator=(const Compositor&) = delete;

  void setvideo(const RgbaImage& image);
  void clearvideo();
  void setartwork(const RgbaImage* image);
  void resetviz();
  // Draw one frame; rgba receives BOARDTV_WIDTH x BOARDTV_HEIGHT top-down.
  // The first call returns that frame. Later calls return the previous frame
  // so the pixel read can stay on the GPU while the caller encodes.
  void render(const CompositorScene& scene, Analyser& analyser,
              std::vector<uint8_t>& rgba);

private:
  void drawhud(const CompositorScene& scene, double now);
  void drawmarqueeline(const std::string& text, float y, float size,
                       float lineh, double now);
  void vhspass(double now);
  void readback(std::vector<uint8_t>& rgba);
  // Render the scene's milkdrop preset; returns its NanoVG image.
  int rendermilkdrop(const std::string& name, Analyser& analyser);

  NVGcontext* vg_ = nullptr;
  int font_ = -1;
  float fontscale_ = 1.0f;
  int video_ = 0;
  int videowidth_ = 0;
  int videoheight_ = 0;
  int artwork_ = 0;
  int artworkwidth_ = 0;
  int artworkheight_ = 0;
  ClassicVisualizer viz_;
  std::string presetsdir_;
  std::unique_ptr<MilkdropRenderer> milkdrop_;
  int milkdropimage_ = 0;
  std::string milkdroploaded_;

  unsigned scenefbo_ = 0;
  unsigned scenetex_ = 0;
  unsigned scenestencil_ = 0;
  unsigned outfbo_ = 0;
  unsigned outtex_ = 0;
  unsigned noisetex_ = 0;
  unsigned program_ = 0;
  unsigned vao_ = 0;
  unsigned vbo_ = 0;
  int utime_ = -1;
  // Double-buffered GL_PIXEL_PACK_BUFFER. pbofence_ is a GLsync.
  unsigned pbo_[2] = {};
  void* pbofence_[2] = {};
  bool pbofilled_[2] = {};
  int pbowrite_ = 0;
  std::chrono::steady_clock::time_point start_;
};

} // namespace mediapipe

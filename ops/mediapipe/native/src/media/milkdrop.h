#pragma once

#include <string>
#include <vector>

struct projectm;

namespace mediapipe {

class Analyser;

// Preset ids (`milkdrop:<name>`) for every `<name>.milk` in presetsdir,
// sorted. Throws when the directory is missing or holds no presets.
std::vector<std::string> listmilkdroppresets(const std::string& presetsdir);

// libprojectM 4 into its own BOARDTV_WIDTH x BOARDTV_HEIGHT RGBA texture.
// Preset textures load from `<presetsdir>/textures` (throws when missing).
// Construct, use, and destroy on the thread that holds the GL context.
class MilkdropRenderer {
public:
  explicit MilkdropRenderer(std::string presetsdir);
  ~MilkdropRenderer();
  MilkdropRenderer(const MilkdropRenderer&) = delete;
  MilkdropRenderer& operator=(const MilkdropRenderer&) = delete;

  // Hard-cut to `<presetsdir>/<name>.milk`; throws with projectM's message
  // when the preset fails to load or compile.
  void load(const std::string& name);
  // Feed new playback PCM, render one frame; returns the GL texture id
  // (bottom-up rows). Leaves the draw framebuffer unbound.
  unsigned render(Analyser& analyser);

private:
  static void onswitchfailed(const char* filename, const char* message,
                             void* self);

  std::string presetsdir_;
  projectm* projectm_ = nullptr;
  unsigned fbo_ = 0;
  unsigned tex_ = 0;
  std::vector<float> pcm_;
  std::string failure_;
};

} // namespace mediapipe

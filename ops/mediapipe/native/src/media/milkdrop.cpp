#include "media/milkdrop.h"

#include <algorithm>
#include <filesystem>
#include <stdexcept>

#include <glad/glad.h>

#include <projectM-4/projectM.h>

#include "media/analyser.h"
#include "media/mediatypes.h"
#include "media/visualizer.h"

namespace mediapipe {

namespace fs = std::filesystem;

namespace {

const char* const MILK_EXT = ".milk";

} // namespace

std::vector<std::string> listmilkdroppresets(const std::string& presetsdir) {
  std::error_code ec;
  if (!fs::is_directory(presetsdir, ec)) {
    throw std::runtime_error("milkdrop presets dir missing: " + presetsdir);
  }
  std::vector<std::string> ids;
  for (const auto& entry : fs::directory_iterator(presetsdir)) {
    if (entry.is_regular_file() && entry.path().extension() == MILK_EXT) {
      ids.push_back(std::string(VIZ_PRESET_MILKDROP_PREFIX) +
                    entry.path().stem().string());
    }
  }
  if (ids.empty()) {
    throw std::runtime_error("no .milk presets in " + presetsdir);
  }
  std::sort(ids.begin(), ids.end());
  return ids;
}

MilkdropRenderer::MilkdropRenderer(std::string presetsdir)
    : presetsdir_(std::move(presetsdir)) {
  projectm_ = projectm_create();
  if (!projectm_) {
    throw std::runtime_error("projectm_create failed (needs GL 3.3 core)");
  }
  projectm_set_window_size(projectm_, BOARDTV_WIDTH, BOARDTV_HEIGHT);
  projectm_set_fps(projectm_, BOARDTV_FPS);
  // #media viz / play pick presets; projectM must never switch on its own.
  projectm_set_preset_locked(projectm_, true);
  projectm_set_hard_cut_enabled(projectm_, false);
  projectm_set_preset_switch_failed_event_callback(projectm_, &onswitchfailed,
                                                   this);
  const std::string textures = (fs::path(presetsdir_) / "textures").string();
  std::error_code ec;
  if (!fs::is_directory(textures, ec)) {
    throw std::runtime_error("milkdrop textures dir missing: " + textures);
  }
  const char* texturepaths[] = {textures.c_str()};
  projectm_set_texture_search_paths(projectm_, texturepaths, 1);

  glGenTextures(1, &tex_);
  glBindTexture(GL_TEXTURE_2D, tex_);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, BOARDTV_WIDTH, BOARDTV_HEIGHT, 0,
               GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glBindTexture(GL_TEXTURE_2D, 0);
  glGenFramebuffers(1, &fbo_);
  glBindFramebuffer(GL_FRAMEBUFFER, fbo_);
  glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D,
                         tex_, 0);
  const GLenum status = glCheckFramebufferStatus(GL_FRAMEBUFFER);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  if (status != GL_FRAMEBUFFER_COMPLETE) {
    throw std::runtime_error("milkdrop framebuffer incomplete");
  }
}

MilkdropRenderer::~MilkdropRenderer() {
  projectm_destroy(projectm_);
  glDeleteFramebuffers(1, &fbo_);
  glDeleteTextures(1, &tex_);
}

void MilkdropRenderer::onswitchfailed(const char* filename, const char* message,
                                      void* self) {
  static_cast<MilkdropRenderer*>(self)->failure_ =
      std::string(filename ? filename : "") + ": " + (message ? message : "");
}

void MilkdropRenderer::load(const std::string& name) {
  const std::string filepath =
      (fs::path(presetsdir_) / (name + MILK_EXT)).string();
  failure_.clear();
  projectm_load_preset_file(projectm_, filepath.c_str(), false);
  if (!failure_.empty()) {
    throw std::runtime_error("milkdrop preset failed " + failure_);
  }
}

unsigned MilkdropRenderer::render(Analyser& analyser) {
  analyser.drainmono(pcm_);
  const unsigned maxsamples = projectm_pcm_get_max_samples();
  for (size_t at = 0; at < pcm_.size(); at += maxsamples) {
    const auto count = unsigned(std::min<size_t>(maxsamples, pcm_.size() - at));
    projectm_pcm_add_float(projectm_, pcm_.data() + at, count, PROJECTM_MONO);
  }
  glBindFramebuffer(GL_FRAMEBUFFER, fbo_);
  glViewport(0, 0, BOARDTV_WIDTH, BOARDTV_HEIGHT);
  glClearColor(0, 0, 0, 1);
  glClear(GL_COLOR_BUFFER_BIT);
  // ports/projectm caller-framebuffer.patch: draws into the bound fbo_.
  projectm_opengl_render_frame(projectm_);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  return tex_;
}

} // namespace mediapipe

#pragma once

#include <memory>

namespace mediapipe {

// Windowless OpenGL 3.3 core context (CGL on macOS, hidden-window WGL on
// Windows) with glad loaded. Bind it on the one thread that renders.
class GlContext {
public:
  // Throws std::runtime_error when no accelerated 3.3 core context exists.
  GlContext();
  ~GlContext();
  GlContext(const GlContext&) = delete;
  GlContext& operator=(const GlContext&) = delete;

  void makecurrent();
  void release();

private:
  struct Impl;
  std::unique_ptr<Impl> impl_;
};

} // namespace mediapipe

#include "media/glcontext.h"

#include <stdexcept>
#include <string>

#include <glad/glad.h>

#if defined(__APPLE__)
#include <OpenGL/OpenGL.h>
#include <dlfcn.h>
#elif defined(_WIN32)
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#elif defined(__linux__)
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <dlfcn.h>
#endif

namespace mediapipe {

#if defined(__APPLE__)

namespace {

void* glproc(const char* name) {
  static void* lib = dlopen(
      "/System/Library/Frameworks/OpenGL.framework/Versions/Current/OpenGL",
      RTLD_LAZY | RTLD_LOCAL);
  return lib ? dlsym(lib, name) : nullptr;
}

} // namespace

struct GlContext::Impl {
  CGLContextObj context = nullptr;
};

GlContext::GlContext() : impl_(std::make_unique<Impl>()) {
  const CGLPixelFormatAttribute attrs[] = {
      kCGLPFAOpenGLProfile,
      static_cast<CGLPixelFormatAttribute>(kCGLOGLPVersion_3_2_Core),
      kCGLPFAAccelerated,
      kCGLPFAAllowOfflineRenderers,
      kCGLPFAColorSize,
      static_cast<CGLPixelFormatAttribute>(24),
      kCGLPFAAlphaSize,
      static_cast<CGLPixelFormatAttribute>(8),
      static_cast<CGLPixelFormatAttribute>(0),
  };
  CGLPixelFormatObj format = nullptr;
  GLint count = 0;
  CGLError err = CGLChoosePixelFormat(attrs, &format, &count);
  if (err != kCGLNoError || !format) {
    throw std::runtime_error(std::string("CGLChoosePixelFormat failed: ") +
                             CGLErrorString(err));
  }
  err = CGLCreateContext(format, nullptr, &impl_->context);
  CGLDestroyPixelFormat(format);
  if (err != kCGLNoError) {
    throw std::runtime_error(std::string("CGLCreateContext failed: ") +
                             CGLErrorString(err));
  }
  makecurrent();
  if (!gladLoadGLLoader(reinterpret_cast<GLADloadproc>(glproc))) {
    throw std::runtime_error("glad could not load OpenGL entry points");
  }
  release();
}

GlContext::~GlContext() {
  if (impl_->context) {
    if (CGLGetCurrentContext() == impl_->context) {
      CGLSetCurrentContext(nullptr);
    }
    CGLDestroyContext(impl_->context);
  }
}

void GlContext::makecurrent() { CGLSetCurrentContext(impl_->context); }

void GlContext::release() { CGLSetCurrentContext(nullptr); }

#elif defined(_WIN32)

namespace {

const wchar_t* const WINDOW_CLASS = L"mediapipegl";

typedef HGLRC(WINAPI* CREATECONTEXTATTRIBS)(HDC, HGLRC, const int*);
const int WGL_CONTEXT_MAJOR_VERSION_ARB = 0x2091;
const int WGL_CONTEXT_MINOR_VERSION_ARB = 0x2092;
const int WGL_CONTEXT_PROFILE_MASK_ARB = 0x9126;
const int WGL_CONTEXT_CORE_PROFILE_BIT_ARB = 0x00000001;

void* glproc(const char* name) {
  void* proc = reinterpret_cast<void*>(wglGetProcAddress(name));
  if (proc == nullptr || proc == reinterpret_cast<void*>(1) ||
      proc == reinterpret_cast<void*>(2) ||
      proc == reinterpret_cast<void*>(3) ||
      proc == reinterpret_cast<void*>(-1)) {
    static HMODULE lib = LoadLibraryA("opengl32.dll");
    proc = reinterpret_cast<void*>(GetProcAddress(lib, name));
  }
  return proc;
}

} // namespace

struct GlContext::Impl {
  HWND window = nullptr;
  HDC dc = nullptr;
  HGLRC context = nullptr;
};

GlContext::GlContext() : impl_(std::make_unique<Impl>()) {
  WNDCLASSW wc = {};
  wc.lpfnWndProc = DefWindowProcW;
  wc.hInstance = GetModuleHandleW(nullptr);
  wc.lpszClassName = WINDOW_CLASS;
  RegisterClassW(&wc);
  impl_->window = CreateWindowW(WINDOW_CLASS, L"mediapipe", WS_POPUP, 0, 0, 1,
                                1, nullptr, nullptr, wc.hInstance, nullptr);
  if (!impl_->window) {
    throw std::runtime_error("hidden GL window create failed");
  }
  impl_->dc = GetDC(impl_->window);
  PIXELFORMATDESCRIPTOR pfd = {};
  pfd.nSize = sizeof(pfd);
  pfd.nVersion = 1;
  pfd.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL;
  pfd.iPixelType = PFD_TYPE_RGBA;
  pfd.cColorBits = 24;
  pfd.cAlphaBits = 8;
  const int format = ChoosePixelFormat(impl_->dc, &pfd);
  if (!format || !SetPixelFormat(impl_->dc, format, &pfd)) {
    throw std::runtime_error("GL pixel format setup failed");
  }
  HGLRC legacy = wglCreateContext(impl_->dc);
  if (!legacy) {
    throw std::runtime_error("wglCreateContext failed");
  }
  wglMakeCurrent(impl_->dc, legacy);
  auto create = reinterpret_cast<CREATECONTEXTATTRIBS>(
      wglGetProcAddress("wglCreateContextAttribsARB"));
  if (!create) {
    wglMakeCurrent(nullptr, nullptr);
    wglDeleteContext(legacy);
    throw std::runtime_error("wglCreateContextAttribsARB unavailable");
  }
  const int attrs[] = {WGL_CONTEXT_MAJOR_VERSION_ARB,
                       3,
                       WGL_CONTEXT_MINOR_VERSION_ARB,
                       3,
                       WGL_CONTEXT_PROFILE_MASK_ARB,
                       WGL_CONTEXT_CORE_PROFILE_BIT_ARB,
                       0};
  impl_->context = create(impl_->dc, nullptr, attrs);
  wglMakeCurrent(nullptr, nullptr);
  wglDeleteContext(legacy);
  if (!impl_->context) {
    throw std::runtime_error("OpenGL 3.3 core context unavailable");
  }
  makecurrent();
  if (!gladLoadGLLoader(reinterpret_cast<GLADloadproc>(glproc))) {
    throw std::runtime_error("glad could not load OpenGL entry points");
  }
  release();
}

GlContext::~GlContext() {
  if (impl_->context) {
    wglMakeCurrent(nullptr, nullptr);
    wglDeleteContext(impl_->context);
  }
  if (impl_->window) {
    ReleaseDC(impl_->window, impl_->dc);
    DestroyWindow(impl_->window);
  }
}

void GlContext::makecurrent() { wglMakeCurrent(impl_->dc, impl_->context); }

void GlContext::release() { wglMakeCurrent(nullptr, nullptr); }

#elif defined(__linux__)

namespace {

#ifndef EGL_PLATFORM_SURFACELESS_MESA
#define EGL_PLATFORM_SURFACELESS_MESA 0x31D8
#endif

void* glproc(const char* name) {
  void* proc = reinterpret_cast<void*>(eglGetProcAddress(name));
  if (proc) {
    return proc;
  }
  static void* lib = dlopen("libGL.so.1", RTLD_LAZY | RTLD_LOCAL);
  return lib ? dlsym(lib, name) : nullptr;
}

EGLDisplay opendisplay() {
  using GetPlatformDisplay = EGLDisplay (*)(EGLenum, void*, const EGLint*);
  auto getplatform = reinterpret_cast<GetPlatformDisplay>(
      eglGetProcAddress("eglGetPlatformDisplay"));
  if (!getplatform) {
    getplatform = reinterpret_cast<GetPlatformDisplay>(
        eglGetProcAddress("eglGetPlatformDisplayEXT"));
  }
  if (getplatform) {
    EGLDisplay display = getplatform(EGL_PLATFORM_SURFACELESS_MESA,
                                     EGL_DEFAULT_DISPLAY, nullptr);
    if (display != EGL_NO_DISPLAY) {
      return display;
    }
  }
  return eglGetDisplay(EGL_DEFAULT_DISPLAY);
}

} // namespace

struct GlContext::Impl {
  EGLDisplay display = EGL_NO_DISPLAY;
  EGLContext context = EGL_NO_CONTEXT;
};

GlContext::GlContext() : impl_(std::make_unique<Impl>()) {
  impl_->display = opendisplay();
  if (impl_->display == EGL_NO_DISPLAY) {
    throw std::runtime_error("eglGetDisplay failed");
  }
  EGLint major = 0;
  EGLint minor = 0;
  if (!eglInitialize(impl_->display, &major, &minor)) {
    throw std::runtime_error("eglInitialize failed");
  }
  if (!eglBindAPI(EGL_OPENGL_API)) {
    throw std::runtime_error("eglBindAPI(EGL_OPENGL_API) failed");
  }
  const EGLint config_attribs[] = {EGL_SURFACE_TYPE,
                                   EGL_PBUFFER_BIT,
                                   EGL_RENDERABLE_TYPE,
                                   EGL_OPENGL_BIT,
                                   EGL_RED_SIZE,
                                   8,
                                   EGL_GREEN_SIZE,
                                   8,
                                   EGL_BLUE_SIZE,
                                   8,
                                   EGL_ALPHA_SIZE,
                                   8,
                                   EGL_NONE};
  EGLConfig config = nullptr;
  EGLint count = 0;
  if (!eglChooseConfig(impl_->display, config_attribs, &config, 1, &count) ||
      count < 1) {
    // Surfaceless Mesa often has no PBUFFER configs; retry without surface.
    const EGLint surfaceless_attribs[] = {EGL_RENDERABLE_TYPE, EGL_OPENGL_BIT,
                                          EGL_NONE};
    if (!eglChooseConfig(impl_->display, surfaceless_attribs, &config, 1,
                         &count) ||
        count < 1) {
      throw std::runtime_error("eglChooseConfig failed");
    }
  }
  const EGLint context_attribs[] = {EGL_CONTEXT_MAJOR_VERSION,
                                    3,
                                    EGL_CONTEXT_MINOR_VERSION,
                                    3,
                                    EGL_CONTEXT_OPENGL_PROFILE_MASK,
                                    EGL_CONTEXT_OPENGL_CORE_PROFILE_BIT,
                                    EGL_NONE};
  impl_->context =
      eglCreateContext(impl_->display, config, EGL_NO_CONTEXT, context_attribs);
  if (impl_->context == EGL_NO_CONTEXT) {
    throw std::runtime_error("eglCreateContext OpenGL 3.3 core failed");
  }
  makecurrent();
  if (!gladLoadGLLoader(reinterpret_cast<GLADloadproc>(glproc))) {
    throw std::runtime_error("glad could not load OpenGL entry points");
  }
  release();
}

GlContext::~GlContext() {
  if (impl_->display != EGL_NO_DISPLAY) {
    if (eglGetCurrentContext() == impl_->context) {
      eglMakeCurrent(impl_->display, EGL_NO_SURFACE, EGL_NO_SURFACE,
                     EGL_NO_CONTEXT);
    }
    if (impl_->context != EGL_NO_CONTEXT) {
      eglDestroyContext(impl_->display, impl_->context);
    }
    eglTerminate(impl_->display);
  }
}

void GlContext::makecurrent() {
  if (!eglMakeCurrent(impl_->display, EGL_NO_SURFACE, EGL_NO_SURFACE,
                      impl_->context)) {
    throw std::runtime_error("eglMakeCurrent surfaceless failed");
  }
}

void GlContext::release() {
  eglMakeCurrent(impl_->display, EGL_NO_SURFACE, EGL_NO_SURFACE,
                 EGL_NO_CONTEXT);
}

#else
#error "mediapipe GL context: unsupported platform"
#endif

} // namespace mediapipe

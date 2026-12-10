# Built-in x64-windows (dynamic CRT) with static deps, plus dynamic LGPL ports
# (libav, projectM) installed next to mediapipe.exe.
set(VCPKG_TARGET_ARCHITECTURE x64)
set(VCPKG_CRT_LINKAGE dynamic)
set(VCPKG_LIBRARY_LINKAGE static)
set(VCPKG_BUILD_TYPE release)

if(PORT MATCHES "^(ffmpeg|projectm)$")
  set(VCPKG_LIBRARY_LINKAGE dynamic)
endif()

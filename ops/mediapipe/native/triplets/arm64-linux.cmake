# Built-in arm64-linux with static deps, plus dynamic LGPL ports (libav,
# projectM) installed next to the mediapipe binary.
set(VCPKG_TARGET_ARCHITECTURE arm64)
set(VCPKG_CRT_LINKAGE dynamic)
set(VCPKG_LIBRARY_LINKAGE static)
set(VCPKG_CMAKE_SYSTEM_NAME Linux)
set(VCPKG_BUILD_TYPE release)

if(PORT MATCHES "^(ffmpeg|projectm)$")
  set(VCPKG_LIBRARY_LINKAGE dynamic)
endif()

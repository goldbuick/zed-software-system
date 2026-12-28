cmake_minimum_required(VERSION 3.21)

project(mediapipe LANGUAGES CXX)

# Release version: Twitch v3 client.version and the CPack package.
set(MEDIAPIPE_VERSION "1.12.19")

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

find_package(ada CONFIG REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)
find_package(reproc++ CONFIG REQUIRED)
find_package(Threads REQUIRED)
find_package(CLI11 CONFIG REQUIRED)
find_package(doctest CONFIG REQUIRED)

add_library(mediapipecore STATIC
  src/paths.cpp
  src/store/destinations.cpp
  src/store/diskfile.cpp
  src/store/jsvalue.cpp
  src/store/peerid.cpp
  src/store/queue.cpp
  src/store/queuestate.cpp
  src/store/settings.cpp
  src/store/userdatalock.cpp
  src/store/urlnormalize.cpp
  src/fetch/downloadmanager.cpp
  src/statuslog.cpp
  src/fetch/mediafiles.cpp
  src/fetch/subprocess.cpp
  src/fetch/ytdlpargs.cpp
  src/fetch/ytdlpoutput.cpp
  src/egress/egressjob.cpp
  src/egress/egressplan.cpp
  src/egress/ffmpegtools.cpp
  src/egress/pcmsocket.cpp
  src/egress/rtmpargs.cpp
  src/egress/twitchv3.cpp
  src/peer/binarypack.cpp
  src/peer/callpurpose.cpp
  src/peer/chunker.cpp
  src/rpc/rpc.cpp
)
target_include_directories(mediapipecore PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/src)
target_compile_definitions(mediapipecore PRIVATE
  MEDIAPIPE_VERSION="${MEDIAPIPE_VERSION}")
target_link_libraries(mediapipecore PUBLIC nlohmann_json::nlohmann_json ada::ada
  reproc++ Threads::Threads)
if(WIN32)
  target_link_libraries(mediapipecore PUBLIC ws2_32)
endif()
if(MSVC)
  target_compile_options(mediapipecore PRIVATE /W4)
else()
  target_compile_options(mediapipecore PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_executable(mediapipe src/main.cpp)
target_link_libraries(mediapipe PRIVATE mediapipecore CLI11::CLI11)

option(MEDIAPIPE_PEER "Build the headless media plane (vcpkg feature media)" OFF)
if(MEDIAPIPE_PEER)
  find_package(LibDataChannel CONFIG REQUIRED)
  find_package(Opus CONFIG REQUIRED)
  find_package(FFMPEG REQUIRED)
  find_package(glad CONFIG REQUIRED)
  find_package(nanovg CONFIG REQUIRED)
  find_package(CURL CONFIG REQUIRED)
  # LGPL: shared library installed beside the binary (triplets keep it dynamic).
  find_package(projectM4 CONFIG REQUIRED)
  # vcpkg openh264 ships no CMake config; Windows runners have no pkg-config.
  find_path(OPENH264_INCLUDE_DIR wels/codec_api.h REQUIRED)
  find_library(OPENH264_LIBRARY NAMES openh264 REQUIRED)
  add_library(mediapipemedia STATIC
    src/app/mediaapp.cpp
    src/egress/twitchingest.cpp
    src/media/analyser.cpp
    src/media/broadcastcapture.cpp
    src/media/compositor.cpp
    src/media/decoder.cpp
    src/media/swsframe.cpp
    src/media/encoders.cpp
    src/media/glcontext.cpp
    src/media/milkdrop.cpp
    src/media/tvengine.cpp
    src/media/visualizer.cpp
    src/peer/loop.cpp
    src/peer/peerhost.cpp
    src/peer/peerjs.cpp
    src/peer/rtcpnackrequester.cpp
    src/peer/rtcppacketnackrequester.cpp
  )
  target_include_directories(mediapipemedia PUBLIC ${FFMPEG_INCLUDE_DIRS}
    ${OPENH264_INCLUDE_DIR})
  target_link_directories(mediapipemedia PUBLIC ${FFMPEG_LIBRARY_DIRS})
  target_link_libraries(mediapipemedia PUBLIC mediapipecore
    LibDataChannel::LibDataChannel Opus::opus ${OPENH264_LIBRARY}
    ${FFMPEG_LIBRARIES} glad::glad nanovg::nanovg CURL::libcurl
    libprojectM::projectM)
  if(APPLE)
    target_link_libraries(mediapipemedia PUBLIC "-framework OpenGL")
    target_compile_definitions(mediapipemedia PRIVATE GL_SILENCE_DEPRECATION)
  elseif(WIN32)
    target_link_libraries(mediapipemedia PUBLIC opengl32 dxgi advapi32)
  elseif(UNIX)
    target_link_libraries(mediapipemedia PUBLIC EGL GL ${CMAKE_DL_LIBS})
  endif()
  target_compile_definitions(mediapipe PRIVATE MEDIAPIPE_MEDIA=1)
  target_link_libraries(mediapipe PRIVATE mediapipemedia)
  add_custom_command(TARGET mediapipe POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_directory
      ${CMAKE_CURRENT_SOURCE_DIR}/fonts $<TARGET_FILE_DIR:mediapipe>/fonts
    COMMAND ${CMAKE_COMMAND} -E copy_directory
      ${CMAKE_CURRENT_SOURCE_DIR}/presets $<TARGET_FILE_DIR:mediapipe>/presets)

  if(MSVC)
    target_compile_options(mediapipemedia PRIVATE /W4)
  else()
    target_compile_options(mediapipemedia PRIVATE -Wall -Wextra -Wpedantic)
  endif()

  # Packaged layout = --resources default (executable dir): the binary, its
  # shared libav libraries, fonts/ and the fetched sidecars under bin/.
  if(CMAKE_SYSTEM_PROCESSOR MATCHES "^(arm64|aarch64)$")
    set(MEDIAPIPE_SIDECAR_ARCH arm64)
  else()
    set(MEDIAPIPE_SIDECAR_ARCH x64)
  endif()
  if(APPLE)
    set(MEDIAPIPE_SIDECAR_KEY "darwin-${MEDIAPIPE_SIDECAR_ARCH}")
    set_target_properties(mediapipe PROPERTIES INSTALL_RPATH "@executable_path")
  elseif(WIN32)
    set(MEDIAPIPE_SIDECAR_KEY "win32-x64")
  else()
    set(MEDIAPIPE_SIDECAR_KEY "linux-${MEDIAPIPE_SIDECAR_ARCH}")
    set_target_properties(mediapipe PROPERTIES INSTALL_RPATH "$ORIGIN")
  endif()
  set(MEDIAPIPE_SIDECAR_DIR
    "${CMAKE_CURRENT_SOURCE_DIR}/../vendor/${MEDIAPIPE_SIDECAR_KEY}")
  install(TARGETS mediapipe
    RUNTIME_DEPENDENCY_SET mediapipedeps
    RUNTIME DESTINATION .)
  install(RUNTIME_DEPENDENCY_SET mediapipedeps
    DESTINATION .
    DIRECTORIES
      "${VCPKG_INSTALLED_DIR}/${VCPKG_TARGET_TRIPLET}/bin"
      "${VCPKG_INSTALLED_DIR}/${VCPKG_TARGET_TRIPLET}/lib"
    PRE_EXCLUDE_REGEXES "^api-ms-" "^ext-ms-"
    POST_EXCLUDE_REGEXES "^/usr/lib/" "^/System/" ".*[Ss]ystem32.*")
  install(DIRECTORY fonts/ DESTINATION fonts)
  install(DIRECTORY presets/ DESTINATION presets)
  foreach(sidecar yt-dlp ffmpeg ffprobe deno)
    install(PROGRAMS
      "${MEDIAPIPE_SIDECAR_DIR}/${sidecar}${CMAKE_EXECUTABLE_SUFFIX}"
      DESTINATION bin)
  endforeach()

  set(CPACK_PACKAGE_NAME "Zed Cafe Mediapipe")
  set(CPACK_PACKAGE_VENDOR "zed.cafe")
  set(CPACK_PACKAGE_VERSION "${MEDIAPIPE_VERSION}")
  set(CPACK_PACKAGE_FILE_NAME
    "zed-cafe-mediapipe-${MEDIAPIPE_VERSION}-${MEDIAPIPE_SIDECAR_KEY}")
  set(CPACK_PACKAGE_INSTALL_DIRECTORY "Zed Cafe Mediapipe")
  set(CPACK_PACKAGE_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/../dist")
  set(CPACK_PACKAGE_EXECUTABLES "mediapipe" "Zed Cafe Mediapipe")
  if(WIN32)
    set(CPACK_GENERATOR "NSIS")
    set(CPACK_PACKAGE_FILE_NAME
      "Zed Cafe Mediapipe_${MEDIAPIPE_VERSION}_x64-setup")
    set(CPACK_NSIS_DISPLAY_NAME "Zed Cafe Mediapipe")
    set(CPACK_NSIS_PACKAGE_NAME "Zed Cafe Mediapipe")
    set(CPACK_NSIS_ENABLE_UNINSTALL_BEFORE_INSTALL ON)
  else()
    set(CPACK_GENERATOR "ZIP")
  endif()
  include(CPack)
endif()

enable_testing()
add_executable(mediapipetests
  tests/testmain.cpp
  tests/test_binarypack.cpp
  tests/test_callpurpose.cpp
  tests/test_capturegolive.cpp
  tests/test_download.cpp
  tests/test_peerid.cpp
  tests/test_egress.cpp
  tests/test_store.cpp
  tests/test_queuestate.cpp
  tests/test_rpc.cpp
  tests/test_urlnormalize.cpp
  tests/test_ytdlpargs.cpp
)
target_link_libraries(mediapipetests PRIVATE mediapipecore doctest::doctest)
if(MEDIAPIPE_PEER)
  target_sources(mediapipetests PRIVATE tests/test_media.cpp
                                       tests/test_nack.cpp
                                       tests/test_packetnack.cpp)
  target_link_libraries(mediapipetests PRIVATE mediapipemedia)
endif()
target_compile_definitions(mediapipetests PRIVATE
  MEDIAPIPE_FIXTURES_DIR="${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures"
  MEDIAPIPE_PRESETS_DIR="${CMAKE_CURRENT_SOURCE_DIR}/presets"
  MEDIAPIPE_FONTS_DIR="${CMAKE_CURRENT_SOURCE_DIR}/fonts")
target_sources(mediapipetests PRIVATE tests/test_fonts.cpp)
add_test(NAME mediapipetests COMMAND mediapipetests)

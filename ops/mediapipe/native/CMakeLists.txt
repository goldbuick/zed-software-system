cmake_minimum_required(VERSION 3.21)

project(mediapipe LANGUAGES CXX)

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
  src/store/urlnormalize.cpp
  src/fetch/downloadmanager.cpp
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
  src/peer/chunker.cpp
  src/rpc/rpc.cpp
)
target_include_directories(mediapipecore PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/src)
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
  find_package(PkgConfig REQUIRED)
  pkg_check_modules(OPENH264 REQUIRED IMPORTED_TARGET openh264)
  add_library(mediapipemedia STATIC
    src/statuslog.cpp
    src/app/mediaapp.cpp
    src/egress/twitchingest.cpp
    src/media/analyser.cpp
    src/media/broadcastcapture.cpp
    src/media/compositor.cpp
    src/media/decoder.cpp
    src/media/encoders.cpp
    src/media/glcontext.cpp
    src/media/tvengine.cpp
    src/media/visualizer.cpp
    src/peer/loop.cpp
    src/peer/peerhost.cpp
    src/peer/peerjs.cpp
  )
  target_include_directories(mediapipemedia PUBLIC ${FFMPEG_INCLUDE_DIRS})
  target_link_directories(mediapipemedia PUBLIC ${FFMPEG_LIBRARY_DIRS})
  target_link_libraries(mediapipemedia PUBLIC mediapipecore
    LibDataChannel::LibDataChannel Opus::opus PkgConfig::OPENH264
    ${FFMPEG_LIBRARIES} glad::glad nanovg::nanovg CURL::libcurl)
  if(APPLE)
    target_link_libraries(mediapipemedia PUBLIC "-framework OpenGL")
    target_compile_definitions(mediapipemedia PRIVATE GL_SILENCE_DEPRECATION)
  elseif(WIN32)
    target_link_libraries(mediapipemedia PUBLIC opengl32 dxgi advapi32)
  endif()
  target_compile_definitions(mediapipe PRIVATE MEDIAPIPE_MEDIA=1)
  target_link_libraries(mediapipe PRIVATE mediapipemedia)
  add_custom_command(TARGET mediapipe POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_directory
      ${CMAKE_CURRENT_SOURCE_DIR}/fonts $<TARGET_FILE_DIR:mediapipe>/fonts)

  add_executable(mediapipepeer
    src/peer/peerspike.cpp
    src/media/testpattern.cpp
  )
  target_link_libraries(mediapipepeer PRIVATE mediapipemedia CLI11::CLI11)
  foreach(target mediapipemedia mediapipepeer)
    if(MSVC)
      target_compile_options(${target} PRIVATE /W4)
    else()
      target_compile_options(${target} PRIVATE -Wall -Wextra -Wpedantic)
    endif()
  endforeach()
endif()

enable_testing()
add_executable(mediapipetests
  tests/testmain.cpp
  tests/test_binarypack.cpp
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
  target_sources(mediapipetests PRIVATE tests/test_media.cpp)
  target_link_libraries(mediapipetests PRIVATE mediapipemedia)
endif()
target_compile_definitions(mediapipetests PRIVATE
  MEDIAPIPE_FIXTURES_DIR="${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures")
add_test(NAME mediapipetests COMMAND mediapipetests)

# verbatim-diarize (feature 007): built by scripts/diarize-build.mjs against sherpa-onnx's pinned prebuilt shared
# libraries (which carry ONNX Runtime). SHERPA_DIR holds include/sherpa-onnx/c-api/c-api.h and lib/.
cmake_minimum_required(VERSION 3.16)
project(verbatim-diarize CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(NOT SHERPA_DIR)
  message(FATAL_ERROR "set SHERPA_DIR")
endif()

add_executable(verbatim-diarize main.cpp)
target_include_directories(verbatim-diarize PRIVATE ${SHERPA_DIR}/include)
if(WIN32)
  target_link_libraries(verbatim-diarize PRIVATE ${SHERPA_DIR}/lib/sherpa-onnx-c-api.lib)
  # the C++ runtime inside the program, like whisper-server: nothing to install on the clinician's computer
  set_property(TARGET verbatim-diarize PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded")
else()
  find_library(SHERPA_C_API sherpa-onnx-c-api PATHS ${SHERPA_DIR}/lib NO_DEFAULT_PATH REQUIRED)
  target_link_libraries(verbatim-diarize PRIVATE ${SHERPA_C_API})
  # the libraries sit next to the program in resources/bin
  if(APPLE)
    set_target_properties(verbatim-diarize PROPERTIES BUILD_WITH_INSTALL_RPATH ON INSTALL_RPATH "@loader_path")
  else()
    set_target_properties(verbatim-diarize PROPERTIES BUILD_WITH_INSTALL_RPATH ON INSTALL_RPATH "$ORIGIN")
  endif()
endif()

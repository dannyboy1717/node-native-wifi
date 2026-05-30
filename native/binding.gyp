{
  "targets": [{
    "target_name": "node-corewlan",
    "conditions": [
      ["OS==\"mac\"", {
        "sources": [
          "src/mac_wifi_addon.mm",
          "src/MacWifiBridge.m"
        ],
        "include_dirs": [
          "<!@(node -p \"require('node-addon-api').include\")",
          "include",
          "build_swift"
        ],
        "dependencies": [
          "<!(node -p \"require('node-addon-api').gyp\")"
        ],
        "libraries": [
          "<(PRODUCT_DIR)/libMacWifi.dylib",
          "-framework CoreWLAN"
        ],
        "cflags!": ["-fno-exceptions"],
        "cflags_cc!": ["-fno-exceptions"],
        "xcode_settings": {
          "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
          "CLANG_ENABLE_OBJC_ARC": "YES",
          "SWIFT_OBJC_BRIDGING_HEADER": "include/MacWifiBridge.h",
          "SWIFT_VERSION": "5.0",
          "SWIFT_OBJC_INTERFACE_HEADER_NAME": "mac_wifi-Swift.h",
          "MACOSX_DEPLOYMENT_TARGET": "11.0",
          "OTHER_CFLAGS": ["-ObjC++", "-fobjc-arc"],
          "OTHER_LDFLAGS": [
            "-Wl,-rpath,@loader_path",
            "-Wl,-install_name,@rpath/libMacWifi.dylib"
          ],
          "HEADER_SEARCH_PATHS": [
            "$(SRCROOT)/include",
            "$(CONFIGURATION_BUILD_DIR)",
            "$(SRCROOT)/build/Release",
            "$(SRCROOT)/build_swift"
          ]
        },
        "actions": [
          {
            "action_name": "build_swift",
            "inputs": ["src/MacWifi.swift"],
            "outputs": [
              "build_swift/libMacWifi.dylib",
              "build_swift/mac_wifi-Swift.h"
            ],
            "action": [
              "sh", "-c",
              "mkdir -p ./build_swift && swiftc src/MacWifi.swift -emit-objc-header-path ./build_swift/mac_wifi-Swift.h -emit-library -o ./build_swift/libMacWifi.dylib -emit-module -module-name mac_wifi -module-link-name MacWifi"
            ]
          },
          {
            "action_name": "copy_swift_lib",
            "inputs": ["<(module_root_dir)/build_swift/libMacWifi.dylib"],
            "outputs": ["<(PRODUCT_DIR)/libMacWifi.dylib"],
            "action": [
              "sh", "-c",
              "cp -f <(module_root_dir)/build_swift/libMacWifi.dylib <(PRODUCT_DIR)/libMacWifi.dylib && install_name_tool -id @rpath/libMacWifi.dylib <(PRODUCT_DIR)/libMacWifi.dylib"
            ]
          }
        ]
      }]
    ]
  }]
}

{
  "targets": [{
    "target_name": "node-corewlan",
    "conditions": [
      ["OS==\"mac\"", {
        "sources": ["src/mac_wifi_addon.mm"],
        "include_dirs": [
          "<!@(node -p \"require('node-addon-api').include\")"
        ],
        "dependencies": [
          "<!(node -p \"require('node-addon-api').gyp\")"
        ],
        "defines": ["NAPI_CPP_EXCEPTIONS"],
        "link_settings": {
          "libraries": [
            "-framework Foundation",
            "-framework CoreWLAN",
            "-framework CoreLocation"
          ]
        },
        "xcode_settings": {
          "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
          "CLANG_ENABLE_OBJC_ARC": "YES",
          "MACOSX_DEPLOYMENT_TARGET": "11.0"
        }
      }]
    ]
  }]
}

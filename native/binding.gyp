{
  "conditions": [
    ["OS==\"mac\"", {
      "targets": [{
        "target_name": "node-corewlan",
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
    }],
    ["OS==\"win\"", {
      "targets": [{
        "target_name": "node-wlanapi",
        "sources": [
          "src/windows/addon.cc",
          "src/windows/location.cc",
          "src/windows/text.cc",
          "src/windows/wlan.cc"
        ],
        "dependencies": [
          "<!(node -p \"require('node-addon-api').targets\"):node_addon_api_except"
        ],
        "libraries": [
          "iphlpapi.lib",
          "runtimeobject.lib",
          "wlanapi.lib"
        ],
        "defines": [
          "UNICODE",
          "_UNICODE",
          "WIN32_LEAN_AND_MEAN",
          "NOMINMAX"
        ],
        "msvs_settings": {
          "VCCLCompilerTool": {
            # The Windows Runtime headers need C++20 on current Visual Studio.
            "AdditionalOptions": ["/utf-8", "/std:c++20"]
          },
          "VCLinkerTool": {
            "DelayLoadDLLs": ["wlanapi.dll"]
          }
        }
      }]
    }]
  ]
}

#include <windows.h>
#include <objbase.h>

#include <winrt/Windows.Devices.WiFi.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Security.Authorization.AppCapabilityAccess.h>

#include "location.h"

#include <chrono>

namespace location {
namespace {

using winrt::Windows::Devices::WiFi::WiFiAccessStatus;
using winrt::Windows::Devices::WiFi::WiFiAdapter;
using winrt::Windows::Foundation::AsyncStatus;
using winrt::Windows::Security::Authorization::AppCapabilityAccess::AppCapability;
using winrt::Windows::Security::Authorization::AppCapabilityAccess::AppCapabilityAccessStatus;

constexpr auto kAnswerTimeout = std::chrono::seconds(60);

class ComApartment {
public:
    ComApartment() : initialized_(SUCCEEDED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) {}
    ~ComApartment() {
        if (initialized_) CoUninitialize();
    }
    ComApartment(const ComApartment&) = delete;
    ComApartment& operator=(const ComApartment&) = delete;

private:
    bool initialized_;
};

}  // namespace

std::string WifiAccess() {
    ComApartment apartment;
    try {
        switch (AppCapability::Create(L"wiFiControl").CheckAccess()) {
            case AppCapabilityAccessStatus::Allowed: return "allowed";
            case AppCapabilityAccessStatus::DeniedByUser: return "deniedByUser";
            case AppCapabilityAccessStatus::DeniedBySystem: return "deniedBySystem";
            case AppCapabilityAccessStatus::UserPromptRequired: return "promptRequired";
            default: return "unknown";
        }
    } catch (...) {
        // Older Windows versions do not have this class.
        return "unknown";
    }
}

std::string RequestWifiAccess() {
    ComApartment apartment;
    try {
        auto request = WiFiAdapter::RequestAccessAsync();
        if (request.wait_for(kAnswerTimeout) != AsyncStatus::Completed) {
            request.Cancel();
            return "promptRequired";
        }
        switch (request.GetResults()) {
            case WiFiAccessStatus::Allowed: return "allowed";
            case WiFiAccessStatus::DeniedByUser: return "deniedByUser";
            case WiFiAccessStatus::DeniedBySystem: return "deniedBySystem";
            default: return "unknown";
        }
    } catch (...) {
        return "unknown";
    }
}

}  // namespace location

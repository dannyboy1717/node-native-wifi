// Native macOS Wi-Fi bindings built directly on CoreWLAN.
//
// Exports:
//   scan(iface?: string): Promise<NativeNetwork[]>
//   currentConnections(iface?: string): Promise<NativeConnection[]>
//   disconnect(iface?: string): void
//   defaultInterfaceName(): string | null
//   isPoweredOn(iface?: string): boolean | null (null without that interface)
//   locationAuthorization(): Promise<{ status: string, servicesEnabled: boolean }>
//   requestLocationPermission(timeoutSeconds?: number):
//     Promise<{ status: string, servicesEnabled: boolean }>
//
// Since macOS 14, CoreWLAN returns nil for SSID and BSSID unless the
// responsible process has Location Services permission. Those fields are
// returned as null here and the JS layer decides how to report it.
//
// Errors carry one of the codes in src/utils/errors.js when there is a specific
// one for them.

#import <CoreLocation/CoreLocation.h>
#import <CoreWLAN/CoreWLAN.h>
#import <Foundation/Foundation.h>

#include <napi.h>

#include <optional>
#include <string>
#include <utility>
#include <vector>

// Objective-C classes cannot be declared inside a C++ namespace.
@interface NodeWifiLocationDelegate : NSObject <CLLocationManagerDelegate>
@end

@implementation NodeWifiLocationDelegate
- (void)locationManagerDidChangeAuthorization:(CLLocationManager *)manager {
}
// Only the permission matters here: the location itself is never read.
- (void)locationManager:(CLLocationManager *)manager
     didUpdateLocations:(NSArray<CLLocation *> *)locations {
}
- (void)locationManager:(CLLocationManager *)manager didFailWithError:(NSError *)error {
}
@end

namespace {

struct SecurityName {
    CWSecurity security;
    const char *name;
};

// Names consumed by readSecurity() in src/macOS/native-transform.js.
const SecurityName kSecurityNames[] = {
    {kCWSecurityNone, "none"},
    {kCWSecurityWEP, "WEP"},
    {kCWSecurityWPAPersonal, "WPA"},
    {kCWSecurityWPAPersonalMixed, "WPA/WPA2"},
    {kCWSecurityWPA2Personal, "WPA2"},
    {kCWSecurityWPA3Personal, "WPA3"},
    {kCWSecurityWPA3Transition, "WPA3-Transition"},
    {kCWSecurityDynamicWEP, "Dynamic-WEP"},
    {kCWSecurityWPAEnterprise, "WPA-Enterprise"},
    {kCWSecurityWPAEnterpriseMixed, "WPA/WPA2-Enterprise"},
    {kCWSecurityWPA2Enterprise, "WPA2-Enterprise"},
    {kCWSecurityWPA3Enterprise, "WPA3-Enterprise"},
    {kCWSecurityOWE, "OWE"},
    {kCWSecurityOWETransition, "OWE-Transition"},
};

// Plain C++ copy of the CoreWLAN data, so the worker thread can hand it to
// the JS thread without keeping Objective-C objects alive across threads.
struct Network {
    std::optional<std::string> ssid;
    std::optional<std::string> bssid;
    double rssi = 0;
    double noise = 0;
    std::optional<int> channel;
    std::string band = "unknown";
    std::optional<int> channelWidth;
    std::vector<std::string> security;

    std::string mode;

    // Current connections only.
    std::string iface;
    double transmitRate = 0;
};

std::optional<std::string> toStd(NSString *value) {
    if (value == nil) return std::nullopt;
    return std::string([value UTF8String]);
}

const char *bandName(CWChannelBand band) {
    switch (band) {
        case kCWChannelBand2GHz: return "2GHz";
        case kCWChannelBand5GHz: return "5GHz";
        case kCWChannelBand6GHz: return "6GHz";
        default: return "unknown";
    }
}

std::optional<int> widthMHz(CWChannelWidth width) {
    switch (width) {
        case kCWChannelWidth20MHz: return 20;
        case kCWChannelWidth40MHz: return 40;
        case kCWChannelWidth80MHz: return 80;
        case kCWChannelWidth160MHz: return 160;
        default: return std::nullopt;
    }
}

const char *modeName(CWInterfaceMode mode) {
    switch (mode) {
        case kCWInterfaceModeStation: return "station";
        case kCWInterfaceModeIBSS: return "ibss";
        case kCWInterfaceModeHostAP: return "hostap";
        default: return "none";
    }
}

void fillChannel(Network &net, CWChannel *channel) {
    if (channel == nil) return;
    net.channel = (int)channel.channelNumber;
    net.band = bandName(channel.channelBand);
    net.channelWidth = widthMHz(channel.channelWidth);
}

// Null without a name means that this Mac has no Wi-Fi.
CWInterface *findInterface(const std::string &name) {
    CWWiFiClient *client = [CWWiFiClient sharedWiFiClient];
    return name.empty() ? [client interface]
                        : [client interfaceWithName:[NSString stringWithUTF8String:name.c_str()]];
}

const char kNotAvailable[] = "WIFI_NOT_AVAILABLE";
const char kOff[] = "WIFI_OFF";
// Not for apps: scan.js tries again
const char kBusy[] = "EBUSY";

std::string noInterfaceMessage(const std::string &name) {
    return name.empty() ? "No Wi-Fi adapter was found"
                        : "No Wi-Fi interface is called \"" + name + "\"";
}

std::string errorMessage(NSError *error) {
    NSString *description = error.localizedDescription;
    return description ? std::string([description UTF8String]) : "Unknown CoreWLAN error";
}

Napi::Value optionalString(Napi::Env env, const std::optional<std::string> &value) {
    return value ? (Napi::Value)Napi::String::New(env, *value) : env.Null();
}

Napi::Value optionalInt(Napi::Env env, const std::optional<int> &value) {
    return value ? (Napi::Value)Napi::Number::New(env, *value) : env.Null();
}

Napi::Object toJS(Napi::Env env, const Network &net, bool isConnection) {
    Napi::Object obj = Napi::Object::New(env);
    obj.Set("ssid", optionalString(env, net.ssid));
    obj.Set("bssid", optionalString(env, net.bssid));
    obj.Set("rssi", Napi::Number::New(env, net.rssi));
    obj.Set("noise", Napi::Number::New(env, net.noise));
    obj.Set("channelNumber", optionalInt(env, net.channel));
    obj.Set("channelBand", Napi::String::New(env, net.band));
    obj.Set("channelWidth", optionalInt(env, net.channelWidth));

    Napi::Array security = Napi::Array::New(env, net.security.size());
    for (size_t i = 0; i < net.security.size(); i++) {
        security[i] = Napi::String::New(env, net.security[i]);
    }
    obj.Set("security", security);

    obj.Set("mode", Napi::String::New(env, net.mode));
    if (isConnection) {
        obj.Set("iface", Napi::String::New(env, net.iface));
        obj.Set("transmitRate", Napi::Number::New(env, net.transmitRate));
    }
    return obj;
}

std::string ifaceArg(const Napi::CallbackInfo &info) {
    if (info.Length() > 0 && info[0].IsString()) {
        return info[0].As<Napi::String>().Utf8Value();
    }
    return "";
}

class WifiWorker : public Napi::AsyncWorker {
public:
    WifiWorker(Napi::Env env, std::string iface, bool isConnection)
        : Napi::AsyncWorker(env),
          deferred_(Napi::Promise::Deferred::New(env)),
          iface_(std::move(iface)),
          isConnection_(isConnection) {}

    Napi::Promise Promise() { return deferred_.Promise(); }

protected:
    void OnOK() override {
        Napi::Env env = Env();
        Napi::Array result = Napi::Array::New(env, results_.size());
        for (size_t i = 0; i < results_.size(); i++) {
            result[i] = toJS(env, results_[i], isConnection_);
        }
        deferred_.Resolve(result);
    }

    void OnError(const Napi::Error &e) override {
        if (!code_.empty()) e.Value().Set("code", Napi::String::New(Env(), code_));
        deferred_.Reject(e.Value());
    }

    void Fail(const std::string &code, const std::string &message) {
        code_ = code;
        SetError(message);
    }

    Napi::Promise::Deferred deferred_;
    std::string code_;
    std::string iface_;
    bool isConnection_;
    std::vector<Network> results_;
};

class ScanWorker : public WifiWorker {
public:
    ScanWorker(Napi::Env env, std::string iface) : WifiWorker(env, std::move(iface), false) {}

    void Execute() override {
        @autoreleasepool {
            CWInterface *iface = findInterface(iface_);
            if (iface == nil) {
                Fail(kNotAvailable, noInterfaceMessage(iface_));
                return;
            }
            if (!iface.powerOn) {
                Fail(kOff, "Wi-Fi is switched off");
                return;
            }

            NSError *error = nil;
            NSSet<CWNetwork *> *networks = [iface scanForNetworksWithSSID:nil error:&error];
            if (error != nil) {
                bool isBusy = error.code == EBUSY && [error.domain isEqualToString:NSPOSIXErrorDomain];
                Fail(isBusy ? kBusy : "", errorMessage(error));
                return;
            }

            for (CWNetwork *network in networks) {
                Network net;
                net.ssid = toStd(network.ssid);
                net.bssid = toStd(network.bssid);
                net.rssi = (double)network.rssiValue;
                net.noise = (double)network.noiseMeasurement;
                net.mode = modeName(network.ibss ? kCWInterfaceModeIBSS : kCWInterfaceModeStation);
                fillChannel(net, network.wlanChannel);
                for (const auto &entry : kSecurityNames) {
                    if ([network supportsSecurity:entry.security]) {
                        net.security.emplace_back(entry.name);
                    }
                }
                results_.push_back(std::move(net));
            }
        }
    }
};

class CurrentConnectionsWorker : public WifiWorker {
public:
    CurrentConnectionsWorker(Napi::Env env, std::string iface)
        : WifiWorker(env, std::move(iface), true) {}

    void Execute() override {
        @autoreleasepool {
            NSArray<CWInterface *> *interfaces;
            if (iface_.empty()) {
                interfaces = [[CWWiFiClient sharedWiFiClient] interfaces] ?: @[];
            } else {
                CWInterface *iface = findInterface(iface_);
                if (iface == nil) {
                    Fail(kNotAvailable, noInterfaceMessage(iface_));
                    return;
                }
                interfaces = @[iface];
            }

            for (CWInterface *iface in interfaces) {
                // Not associated: powered off, or on but not joined to a network.
                if (!iface.powerOn || iface.interfaceMode == kCWInterfaceModeNone) {
                    continue;
                }

                Network net;
                net.iface = toStd(iface.interfaceName).value_or("");
                net.mode = modeName(iface.interfaceMode);
                net.ssid = toStd(iface.ssid);
                net.bssid = toStd(iface.bssid);
                net.rssi = (double)iface.rssiValue;
                net.noise = (double)iface.noiseMeasurement;
                net.transmitRate = iface.transmitRate;
                fillChannel(net, iface.wlanChannel);

                CWSecurity security = iface.security;
                for (const auto &entry : kSecurityNames) {
                    if (entry.security == security) {
                        net.security.emplace_back(entry.name);
                        break;
                    }
                }
                results_.push_back(std::move(net));
            }
        }
    }
};

Napi::Value Scan(const Napi::CallbackInfo &info) {
    auto *worker = new ScanWorker(info.Env(), ifaceArg(info));
    Napi::Promise promise = worker->Promise();
    worker->Queue();
    return promise;
}

Napi::Value CurrentConnections(const Napi::CallbackInfo &info) {
    auto *worker = new CurrentConnectionsWorker(info.Env(), ifaceArg(info));
    Napi::Promise promise = worker->Promise();
    worker->Queue();
    return promise;
}

// Leaves the current network, which stays saved. macOS takes this as the user
// choosing to leave, so it stops rejoining that network by itself for now, but
// it may join another saved one.
Napi::Value Disconnect(const Napi::CallbackInfo &info) {
    Napi::Env env = info.Env();
    @autoreleasepool {
        const std::string name = ifaceArg(info);
        CWInterface *iface = findInterface(name);
        if (iface == nil) {
            Napi::Error error = Napi::Error::New(env, noInterfaceMessage(name));
            error.Set("code", Napi::String::New(env, kNotAvailable));
            throw error;
        }
        [iface disassociate];
    }
    return env.Undefined();
}

// BSD name of the default Wi-Fi interface (en0 on most Macs, but not all).
Napi::Value DefaultInterfaceName(const Napi::CallbackInfo &info) {
    Napi::Env env = info.Env();
    @autoreleasepool {
        CWInterface *iface = [[CWWiFiClient sharedWiFiClient] interface];
        return optionalString(env, iface ? toStd(iface.interfaceName) : std::nullopt);
    }
}

Napi::Value IsPoweredOn(const Napi::CallbackInfo &info) {
    Napi::Env env = info.Env();
    @autoreleasepool {
        CWInterface *iface = findInterface(ifaceArg(info));
        return iface ? (Napi::Value)Napi::Boolean::New(env, iface.powerOn) : env.Null();
    }
}

const char *authorizationName(CLAuthorizationStatus status) {
    // Raw values: some of the named constants are unavailable on macOS.
    switch ((int)status) {
        case 0: return "notDetermined";
        case 1: return "restricted";
        case 2: return "denied";
        case 3:
        case 4: return "authorized";
        default: return "unknown";
    }
}

// Reads, and optionally requests, the Location permission of the responsible
// process: the app that launched Node, or the Electron app itself. macOS only
// shows its dialog for an app that declares NSLocationUsageDescription and,
// with the hardened runtime or the App Sandbox, has the
// com.apple.security.personal-information.location entitlement.
//
// Core Location delivers its answers through the run loop of the thread that
// created the manager. Node never runs one, so this runs its own on the worker
// thread.
class LocationWorker : public Napi::AsyncWorker {
public:
    // Without a timeout the permission is only read, and no dialog can appear.
    LocationWorker(Napi::Env env, std::optional<double> requestTimeoutSeconds)
        : Napi::AsyncWorker(env),
          deferred_(Napi::Promise::Deferred::New(env)),
          requestTimeoutSeconds_(requestTimeoutSeconds) {}

    Napi::Promise Promise() { return deferred_.Promise(); }

    void Execute() override {
        @autoreleasepool {
            servicesEnabled_ = [CLLocationManager locationServicesEnabled];

            NodeWifiLocationDelegate *delegate = [[NodeWifiLocationDelegate alloc] init];
            CLLocationManager *manager = [[CLLocationManager alloc] init];
            manager.delegate = delegate;

            // A run loop with nothing attached returns at once, which would
            // turn the waits below into busy loops.
            NSPort *port = [NSPort port];
            [[NSRunLoop currentRunLoop] addPort:port forMode:NSDefaultRunLoopMode];

            // A new manager reads "not determined" until macOS has answered,
            // even for an app that already has permission.
            waitForAnswer(manager, kSettleSeconds);

            if (requestTimeoutSeconds_ && servicesEnabled_ && isUndetermined(manager)) {
                [manager requestWhenInUseAuthorization];
                [manager startUpdatingLocation];
                waitForAnswer(manager, *requestTimeoutSeconds_);
                [manager stopUpdatingLocation];
            }

            [[NSRunLoop currentRunLoop] removePort:port forMode:NSDefaultRunLoopMode];
            status_ = authorizationName(manager.authorizationStatus);
            manager.delegate = nil;
        }
    }

    void OnOK() override {
        Napi::Env env = Env();
        Napi::Object result = Napi::Object::New(env);
        result.Set("status", Napi::String::New(env, status_));
        result.Set("servicesEnabled", Napi::Boolean::New(env, servicesEnabled_));
        deferred_.Resolve(result);
    }

    void OnError(const Napi::Error &e) override { deferred_.Reject(e.Value()); }

private:
    static constexpr double kSettleSeconds = 1;

    static bool isUndetermined(CLLocationManager *manager) {
        return manager.authorizationStatus == kCLAuthorizationStatusNotDetermined;
    }

    static void waitForAnswer(CLLocationManager *manager, double seconds) {
        NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:seconds];
        while (isUndetermined(manager) && deadline.timeIntervalSinceNow > 0) {
            @autoreleasepool {
                [[NSRunLoop currentRunLoop] runMode:NSDefaultRunLoopMode
                                         beforeDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
            }
        }
    }

    Napi::Promise::Deferred deferred_;
    std::optional<double> requestTimeoutSeconds_;
    bool servicesEnabled_ = false;
    std::string status_ = "unknown";
};

Napi::Value LocationAuthorization(const Napi::CallbackInfo &info) {
    auto *worker = new LocationWorker(info.Env(), std::nullopt);
    Napi::Promise promise = worker->Promise();
    worker->Queue();
    return promise;
}

Napi::Value RequestLocationPermission(const Napi::CallbackInfo &info) {
    double timeout = 60;
    if (info.Length() > 0 && info[0].IsNumber()) {
        timeout = info[0].As<Napi::Number>().DoubleValue();
    }
    auto *worker = new LocationWorker(info.Env(), timeout);
    Napi::Promise promise = worker->Promise();
    worker->Queue();
    return promise;
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set("scan", Napi::Function::New(env, Scan));
    exports.Set("currentConnections", Napi::Function::New(env, CurrentConnections));
    exports.Set("disconnect", Napi::Function::New(env, Disconnect));
    exports.Set("defaultInterfaceName", Napi::Function::New(env, DefaultInterfaceName));
    exports.Set("isPoweredOn", Napi::Function::New(env, IsPoweredOn));
    exports.Set("locationAuthorization", Napi::Function::New(env, LocationAuthorization));
    exports.Set("requestLocationPermission",
                Napi::Function::New(env, RequestLocationPermission));
    return exports;
}

}  // namespace

NODE_API_MODULE(node_corewlan, Init)

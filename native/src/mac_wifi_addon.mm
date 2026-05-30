#import <Foundation/Foundation.h>
#import "MacWifiBridge.h"
#include <napi.h>

static Napi::String nsStr(Napi::Env env, id val) {
    if ([val isKindOfClass:[NSString class]]) {
        return Napi::String::New(env, [(NSString *)val UTF8String]);
    }
    return Napi::String::New(env, "");
}

class ScanWorker : public Napi::AsyncWorker {
public:
    ScanWorker(Napi::Env env, Napi::Promise::Deferred deferred, std::string iface)
        : Napi::AsyncWorker(env), deferred_(deferred), iface_(std::move(iface)) {}

    void Execute() override {
        @autoreleasepool {
            NSString *ifaceStr = iface_.empty()
                ? nil
                : [NSString stringWithUTF8String:iface_.c_str()];
            NSError *error = nil;
            networks_ = [MacWifiBridge scanWithIface:ifaceStr error:&error];
            if (error) {
                SetError(std::string([[error localizedDescription] UTF8String]));
            }
        }
    }

    void OnOK() override {
        Napi::Env env = Env();
        Napi::Array result = Napi::Array::New(env);

        NSUInteger i = 0;
        for (NSDictionary *net in networks_) {
            Napi::Object obj = Napi::Object::New(env);

            obj.Set("ssid",          nsStr(env, net[@"ssid"]));
            obj.Set("bssid",         nsStr(env, net[@"bssid"]));
            obj.Set("channelBand",   nsStr(env, net[@"channelBand"]));

            id rssi = net[@"rssi"];
            obj.Set("rssi", Napi::Number::New(env, [rssi doubleValue]));

            id noise = net[@"noise"];
            obj.Set("noise", Napi::Number::New(env, [noise doubleValue]));

            id ch = net[@"channelNumber"];
            obj.Set("channelNumber", [ch isKindOfClass:[NSNumber class]]
                ? Napi::Number::New(env, [ch doubleValue])
                : (Napi::Value)env.Null());

            NSArray *security = net[@"security"];
            Napi::Array secArr = Napi::Array::New(env, security.count);
            for (NSUInteger j = 0; j < security.count; j++) {
                secArr[j] = Napi::String::New(env, [security[j] UTF8String]);
            }
            obj.Set("security", secArr);

            result[i++] = obj;
        }

        deferred_.Resolve(result);
    }

    void OnError(const Napi::Error &e) override {
        deferred_.Reject(e.Value());
    }

private:
    Napi::Promise::Deferred deferred_;
    std::string iface_;
    NSArray *networks_ = nil;
};

Napi::Value Scan(const Napi::CallbackInfo &info) {
    Napi::Env env = info.Env();
    Napi::Promise::Deferred deferred = Napi::Promise::Deferred::New(env);

    std::string iface;
    if (info.Length() > 0 && info[0].IsString()) {
        iface = info[0].As<Napi::String>().Utf8Value();
    }

    auto *worker = new ScanWorker(env, deferred, std::move(iface));
    worker->Queue();

    return deferred.Promise();
}

static Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set("scan", Napi::Function::New(env, Scan));
    return exports;
}

NODE_API_MODULE(node_corewlan, Init)

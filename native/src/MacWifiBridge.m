#import "MacWifiBridge.h"
#import "mac_wifi-Swift.h"
#import <Foundation/Foundation.h>

@implementation MacWifiBridge

+ (NSArray * _Nullable)scanWithIface:(NSString * _Nullable)iface
                               error:(NSError * _Nullable * _Nullable)error {
    return [MacWifi scanWithIface:iface error:error];
}

@end

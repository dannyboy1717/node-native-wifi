#ifndef MacWifiBridge_h
#define MacWifiBridge_h

#import <Foundation/Foundation.h>

@interface MacWifiBridge : NSObject
+ (NSArray * _Nullable)scanWithIface:(NSString * _Nullable)iface
                               error:(NSError * _Nullable * _Nullable)error;
@end

#endif

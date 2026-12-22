#import <Foundation/Foundation.h>
#import <objc/message.h>

@interface NsIosImageCacheAutoRegister : NSObject
@end

@implementation NsIosImageCacheAutoRegister

+ (void)load {
    Class cls = NSClassFromString(@"NsIosImageCacheRegistration");
    SEL sel = NSSelectorFromString(@"registerAll");
    if (cls != Nil && [cls respondsToSelector:sel]) {
        ((void (*)(Class, SEL))objc_msgSend)(cls, sel);
    }
}

@end

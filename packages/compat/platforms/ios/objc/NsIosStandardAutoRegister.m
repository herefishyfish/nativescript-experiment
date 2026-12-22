#import <Foundation/Foundation.h>
#import <objc/message.h>

@interface NsIosStandardAutoRegister : NSObject
@end

@implementation NsIosStandardAutoRegister

+ (void)load {
    Class cls = NSClassFromString(@"NsIosStandardRegistration");
    SEL sel = NSSelectorFromString(@"registerAll");
    if (cls != Nil && [cls respondsToSelector:sel]) {
        ((void (*)(Class, SEL))objc_msgSend)(cls, sel);
    }
}

@end

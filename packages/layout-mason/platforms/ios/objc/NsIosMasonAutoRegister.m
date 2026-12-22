#import <Foundation/Foundation.h>
#import <objc/message.h>

@interface NsIosMasonAutoRegister : NSObject
@end

@implementation NsIosMasonAutoRegister

+ (void)load {
    Class cls = NSClassFromString(@"NsIosMasonRegistration");
    SEL sel = NSSelectorFromString(@"registerAll");
    if (cls != Nil && [cls respondsToSelector:sel]) {
        ((void (*)(Class, SEL))objc_msgSend)(cls, sel);
    }
}

@end

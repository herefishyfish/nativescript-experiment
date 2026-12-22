#import <Foundation/Foundation.h>
#import <objc/message.h>

@interface NsIosCollectionViewAutoRegister : NSObject
@end

@implementation NsIosCollectionViewAutoRegister

+ (void)load {
    Class cls = NSClassFromString(@"NsIosCollectionViewRegistration");
    SEL sel = NSSelectorFromString(@"registerAll");
    if (cls != Nil && [cls respondsToSelector:sel]) {
        ((void (*)(Class, SEL))objc_msgSend)(cls, sel);
    }
}

@end

#import <Foundation/Foundation.h>
#import <objc/message.h>

@interface NsIosCoreWidgetsAutoRegister : NSObject
@end

@implementation NsIosCoreWidgetsAutoRegister

+ (void)load {
    Class runtimeCls = NSClassFromString(@"NsIosRuntime");
    SEL sharedSel = NSSelectorFromString(@"shared");
    SEL regSel = NSSelectorFromString(@"registerWidgetPluginClassName:");
    if (runtimeCls != Nil && [runtimeCls respondsToSelector:sharedSel]) {
        id runtime = ((id (*)(Class, SEL))objc_msgSend)(runtimeCls, sharedSel);
        if (runtime != nil && [runtime respondsToSelector:regSel]) {
            ((BOOL (*)(id, SEL, NSString *))objc_msgSend)(runtime, regSel, @"NsIosCoreWidgetsPlugin");
        }
    }
}

@end

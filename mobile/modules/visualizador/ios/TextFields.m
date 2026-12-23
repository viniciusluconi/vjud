#import <Foundation/Foundation.h>
#import <objc/runtime.h>

/// React Native gives the text fields of a screen that closed to the next ones. The iPhone keeps in them the wish to have
/// the keyboard: after the sign-in, the first touch on a tab opened it on that tab's search. So every field is a new one.
@interface VjudTextFields : NSObject
@end

@implementation VjudTextFields

+ (void)load
{
  Class fields = NSClassFromString(@"RCTTextInputComponentView");
  if (!fields) return;
  // The whole register is zero, because React Native reads the answer as an object.
  IMP no = imp_implementationWithBlock(^NSInteger(__unused id field) {
    return 0;
  });
  class_addMethod(object_getClass(fields), NSSelectorFromString(@"shouldBeRecycled"), no, "q@:");
}

@end

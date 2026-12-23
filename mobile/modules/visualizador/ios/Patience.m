#import <Foundation/Foundation.h>

/// What Expo offers to change its `fetch`. It is only declared here: importing its module would bring all of React with
/// it.
@interface EXFetchCustomExtension : NSObject
+ (void)setCustomURLSessionConfigurationProvider:(NSURLSessionConfiguration * (^)(void))provider;
@end

/// By itself iOS gives up on an answer after a minute, and a court may take several. How long the app waits for each
/// one is in src/api; this is only longer than all of them.
@interface VisualizadorPatience : NSObject
@end

@implementation VisualizadorPatience

+ (void)load
{
  [EXFetchCustomExtension setCustomURLSessionConfigurationProvider:^{
    // It keeps nothing on the disk: neither answers nor cookies.
    NSURLSessionConfiguration *configuration = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    configuration.URLCache = nil;
    configuration.HTTPShouldSetCookies = NO;
    configuration.timeoutIntervalForRequest = 15 * 60;
    return configuration;
  }];
}

@end

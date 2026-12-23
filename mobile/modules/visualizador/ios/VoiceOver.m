#import <React/RCTLocalizationProvider.h>

/// What React Native says to VoiceOver about the links inside a text, which it only has in English.
@interface VisualizadorVoiceOver : NSObject
@end

@implementation VisualizadorVoiceOver

+ (void)load
{
  setLocalizationLanguagePack(@{
    @"Link %ld of %ld." : @"Link %ld de %ld.",
    @"Button %ld of %ld." : @"Botão %ld de %ld.",
    @"One link found, swipe to move to the link." : @"Tem um link. Deslize para chegar a ele.",
    @"%ld links found, swipe to move to the first link." : @"Tem %ld links. Deslize para chegar ao primeiro.",
    @"One button found, swipe to move to the button." : @"Tem um botão. Deslize para chegar a ele.",
    @"%ld buttons found, swipe to move to the first button." :
        @"Tem %ld botões. Deslize para chegar ao primeiro.",
    @"Links and buttons are found, swipe to move to them." : @"Tem links e botões. Deslize para chegar a eles.",
  });
}

@end

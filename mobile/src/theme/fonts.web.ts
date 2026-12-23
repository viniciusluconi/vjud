import * as Font from 'expo-font'

/** The browser version only serves the preview used while developing: there Inter is loaded when it opens. */
export async function loadFonts() {
  const style = document.createElement('style')
  // The field already shows the focus around it.
  style.textContent = 'input, textarea { outline: none }'
  document.head.append(style)
  await Font.loadAsync({
    'Inter-Regular': require('../../assets/fonts/Inter-Regular.ttf'),
    'Inter-Medium': require('../../assets/fonts/Inter-Medium.ttf'),
    'Inter-SemiBold': require('../../assets/fonts/Inter-SemiBold.ttf'),
    'Inter-Bold': require('../../assets/fonts/Inter-Bold.ttf'),
    'Inter-Italic': require('../../assets/fonts/Inter-Italic.ttf'),
    'Inter-BoldItalic': require('../../assets/fonts/Inter-BoldItalic.ttf')
  })
}

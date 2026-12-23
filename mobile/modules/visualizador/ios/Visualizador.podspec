Pod::Spec.new do |s|
  s.name           = 'Visualizador'
  s.version        = '1.0.0'
  s.summary        = 'PDF, outros arquivos, e-mails, privacidade e VoiceOver do app do Vjud'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Vjud'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{swift,m}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

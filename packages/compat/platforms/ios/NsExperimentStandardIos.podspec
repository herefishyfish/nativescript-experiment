Pod::Spec.new do |s|
  s.name             = 'NsExperimentStandardIos'
  s.version          = '0.1.0'
  s.summary          = 'Zero-Mason pure UIKit standard layout backend and built-in widget plugins for @ns-experiment/compat.'
  s.homepage         = 'https://nativescript.org'
  s.license          = { :type => 'Apache-2.0' }
  s.author           = { 'NativeScript' => 'info@nativescript.org' }
  s.source           = { :path => '.' }
  s.ios.deployment_target = '13.0'
  s.swift_versions   = ['5.9']
  s.static_framework = true

  s.source_files = [
    'src/**/*.swift',
    'objc/**/*.{h,m}'
  ]

  s.frameworks = 'UIKit', 'Foundation', 'QuartzCore'
  s.dependency 'NsExperimentIosRuntime'
end

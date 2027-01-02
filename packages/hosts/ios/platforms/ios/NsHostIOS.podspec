Pod::Spec.new do |s|
  s.name             = 'NsHostIOS'
  s.version          = '0.1.0'
  s.summary          = 'NativeScript Next UIKit host runtime and SAB command dispatcher for iOS.'
  s.homepage         = 'https://nativescript.org'
  s.license          = { :type => 'Apache-2.0' }
  s.author           = 'NativeScript'
  s.source           = { :path => '.' }

  s.ios.deployment_target = '14.0'
  s.swift_version         = '5.9'
  s.source_files          = 'src/**/*.swift'
  s.frameworks            = 'UIKit', 'QuartzCore', 'Foundation'
end

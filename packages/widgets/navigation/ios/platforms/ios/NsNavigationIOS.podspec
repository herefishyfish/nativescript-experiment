Pod::Spec.new do |s|
  s.name             = 'NsNavigationIOS'
  s.version          = '0.1.0'
  s.summary          = 'NativeScript Next UIKit stack navigation host and ActionBar widgets for iOS.'
  s.homepage         = 'https://nativescript.org'
  s.license          = { :type => 'Apache-2.0' }
  s.author           = 'NativeScript'
  s.source           = { :path => '.' }

  s.ios.deployment_target = '14.0'
  s.swift_version         = '5.9'
  s.source_files          = 'src/**/*.swift'
  s.frameworks            = 'UIKit', 'Foundation'
  s.dependency            'NsHostIOS'
end

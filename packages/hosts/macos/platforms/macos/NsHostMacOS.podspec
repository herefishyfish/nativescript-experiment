Pod::Spec.new do |s|
  s.name             = 'NsHostMacOS'
  s.version          = '0.1.0'
  s.summary          = 'NativeScript Next AppKit desktop host runtime for macOS.'
  s.homepage         = 'https://nativescript.org'
  s.license          = { :type => 'Apache-2.0' }
  s.author           = 'NativeScript'
  s.source           = { :path => '.' }

  s.osx.deployment_target = '13.0'
  s.swift_version         = '5.9'
  s.source_files          = 'src/**/*.swift'
  s.frameworks            = 'AppKit', 'QuartzCore', 'Foundation'
end

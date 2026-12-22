Pod::Spec.new do |s|
  s.name             = 'NsExperimentIosRuntime'
  s.version          = '0.1.0'
  s.summary          = 'Engine-agnostic iOS Swift runtime for the @ns-experiment micro-kernel.'
  s.homepage         = 'https://github.com/NativeScript/next'
  s.license          = { :type => 'Apache-2.0' }
  s.author           = 'NativeScript'
  s.source           = { :path => '.' }

  s.ios.deployment_target = '15.0'
  s.swift_version         = '5.9'

  s.source_files    = 'Sources/NsExperimentIosRuntime/**/*.swift'
  s.frameworks      = 'UIKit', 'Foundation'
  s.weak_frameworks = 'Network'

  # Native C11 kernel (CNsKernel) and ObjC++ N-API v8 batch bridge (CNsIosBridge)
  # are consumed from the root Package.swift or linked by the host Xcode project.
  s.requires_arc = true
end

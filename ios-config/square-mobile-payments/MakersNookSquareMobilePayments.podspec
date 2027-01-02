# Square Mobile Payments SDK add-on for the iPhone app (Square Reader tap/chip; Tap to Pay on iPhone once Apple allows it).
# Swift source of the MIT plugin @capawesome/capacitor-square-mobile-payments 0.2.0 (see LICENSE), used as a local pod
# because the npm package needs Capacitor 8+ and the app is on Capacitor 7. The iPhone workflow adds it to the Podfile.
Pod::Spec.new do |s|
  s.name = 'MakersNookSquareMobilePayments'
  s.version = '0.2.0'
  s.summary = 'Square Mobile Payments SDK for The Makers Nook (Capacitor plugin)'
  s.license = { :type => 'MIT', :file => 'LICENSE' }
  s.homepage = 'https://github.com/capawesome-team/capacitor-plugins'
  s.author = 'Robin Genz'
  s.source = { :path => '.' }
  s.source_files = 'Sources/**/*.swift'
  s.ios.deployment_target = '16.0'
  s.dependency 'Capacitor'
  s.dependency 'SquareMobilePaymentsSDK', '~> 2.6.0'
  s.swift_version = '5.1'
end

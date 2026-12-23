Pod::Spec.new do |s|
  s.name           = 'BackupExclusion'
  s.version        = '1.0.0'
  s.summary        = 'A directory of the app that is left out of the iOS device backups'
  s.description    = 'Local Expo module of the Uzu app (ADR 0076).'
  s.license        = { type: 'Proprietary' }
  s.author         = 'Uzu'
  s.homepage       = 'https://github.com/victorsauter/uzu'
  s.platforms      = { ios: '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end

module.exports = {
  // Player configuration
  player: 'vlc', // 'vlc' or 'mpv'
  hardwareAcceleration: true,
  vlcWithHardwareAcceleration: true,

  // Server configuration
  port: process.env.PORT || 3000,

  // Storage paths
  storagePath: '/home/pi/storage',
  allowedPathPrefix: '/home/pi/',

  // VLC HTTP interface settings
  vlc: {
    httpPort: 8080,
    httpHost: 'localhost',
    httpPassword: 'vlcremote',
    audioDevice: 'plughw:CARD=vc4hdmi0,DEV=0'
  },

  // MPV settings
  mpv: {
    socketPath: '/tmp/mpvsocket',
    audioDevice: 'alsa/plughw:1,0'
  }
};

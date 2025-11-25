module.exports = {
  apps: [{
    name: 'media-server',
    script: 'server.js',
    env: {
      DISPLAY: ':0',
      NODE_ENV: 'production'
    },
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G'
  }]
};
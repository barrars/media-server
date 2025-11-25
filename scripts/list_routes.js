const filesRouter = require('../src/routes/files');
const playbackRouter = require('../src/routes/playback');
const subtitlesRouter = require('../src/routes/subtitles');
function printRoutes(router, prefix = '') {
  router.stack.forEach(layer => {
    if (layer.route && layer.route.path) {
      const methods = Object.keys(layer.route.methods).join(', ');
      console.log(`${prefix}${layer.route.path} [${methods}]`);
    } else if (layer.name === 'router' && layer.handle.stack) {
      printRoutes(layer.handle, prefix + (layer.regexp ? layer.regexp.source.replace('^\\/', '').replace('\\/?(?=\/|$)', '') : ''));
    }
  });
}

console.log('Files router routes:');
printRoutes(filesRouter);
console.log('Playback router routes:');
printRoutes(playbackRouter);
console.log('Subtitles router routes:');
printRoutes(subtitlesRouter);

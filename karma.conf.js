// Angular's defaults, plus one flag: the player specs play real audio clips, and
// without a click the browser would refuse to start them.
const AUTOPLAY = '--autoplay-policy=no-user-gesture-required';

module.exports = (config) => {
  config.set({
    frameworks: ['jasmine'],
    plugins: [
      require('karma-jasmine'),
      require('karma-chrome-launcher'),
      require('karma-jasmine-html-reporter'),
      require('karma-coverage'),
    ],
    client: { clearContext: false },
    jasmineHtmlReporter: { suppressAll: true },
    reporters: ['progress', 'kjhtml'],
    browsers: ['ChromeWithAudio'],
    customLaunchers: {
      ChromeWithAudio: { base: 'Chrome', flags: [AUTOPLAY] },
      // Replaces the built-in one, so `--browsers=ChromeHeadless` works as usual.
      ChromeHeadless: { base: 'Chrome', flags: ['--headless=new', '--remote-debugging-port=9222', AUTOPLAY] },
    },
    restartOnFileChange: true,
  });
};

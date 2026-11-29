// Google Fonts can't be reached from the build machine: answer the app's font request with local copies (same fonts, OFL).
const B = 'http://localhost:8765/tools/store/fonts/';
const CSS = `@font-face{font-family:'Calistoga';src:url(${B}Calistoga-Regular.ttf)}
@font-face{font-family:'Nunito';src:url(${B}Nunito.ttf);font-weight:200 1000}
@font-face{font-family:'Sour Gummy';src:url(${B}SourGummy.ttf);font-weight:100 900}`;
module.exports = ctx => ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: CSS }));

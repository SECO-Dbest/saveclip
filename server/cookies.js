const fs = require('fs');
const path = require('path');

function getCookiesFilePath() {
  // Allows overriding via environment variable or defaults to project root cookies.txt
  const configuredPath = process.env.COOKIES_FILE
    ? path.resolve(process.env.COOKIES_FILE)
    : path.join(__dirname, '../cookies.txt');

  return fs.existsSync(configuredPath) ? configuredPath : null;
}

module.exports = { getCookiesFilePath };
const { create } = require('youtube-dl-exec');
const fs = require('fs');
const path = require('path');
const { getCookiesFilePath } = require('../cookies');

function resolveYtDlpBinary() {
  if (process.env.YTDLP_PATH && fs.existsSync(process.env.YTDLP_PATH)) {
    return process.env.YTDLP_PATH;
  }

  const renderBinary = '/opt/render/project/bin/yt-dlp';
  const winBinary = path.join(__dirname, '../../node_modules/youtube-dl-exec/bin/yt-dlp.exe');
  const unixBinary = path.join(__dirname, '../../node_modules/youtube-dl-exec/bin/yt-dlp');

  if (fs.existsSync(renderBinary)) return renderBinary;
  if (fs.existsSync(winBinary)) return winBinary;
  if (fs.existsSync(unixBinary)) return unixBinary;
  return 'yt-dlp';
}

const youtubedl = create(resolveYtDlpBinary());

function formatDuration(seconds) {
  if (!seconds) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

async function extractYouTube(url) {
  try {
    const cookiesPath = getCookiesFilePath();

    const ytOptions = {
      dumpSingleJson: true,
      noCheckCertificates: true,
      noWarnings: true,
      noPlaylist: true,
      preferFreeFormats: true
    };

    if (cookiesPath) {
      ytOptions.cookies = cookiesPath;
    }

    const info = await youtubedl(url, ytOptions);

    const links = [];
    const formats = info.formats || [];
    const seenHeights = new Set();

    // 1. Direct combined video + audio MP4 streams
    formats
      .filter(f => f.ext === 'mp4' && f.url && f.vcodec !== 'none' && f.acodec !== 'none' && f.height)
      .sort((a, b) => b.height - a.height)
      .forEach(f => {
        if (!seenHeights.has(f.height)) {
          seenHeights.add(f.height);
          links.push({
            quality: `${f.height}p (HD)`,
            height: f.height,
            format: 'mp4',
            url: f.url
          });
        }
      });

    // 2. Fallback to video-only MP4 streams if no combined stream is returned
    if (links.length === 0) {
      formats
        .filter(f => f.ext === 'mp4' && f.url && f.vcodec !== 'none' && f.height >= 360)
        .sort((a, b) => b.height - a.height)
        .forEach(f => {
          if (!seenHeights.has(f.height)) {
            seenHeights.add(f.height);
            links.push({
              quality: `${f.height}p (Video)`,
              height: f.height,
              format: 'mp4',
              url: f.url
            });
          }
        });
    }

    // 3. Audio-only stream
    const audioFormat = formats.find(f => f.acodec !== 'none' && f.vcodec === 'none' && f.url);
    if (audioFormat) {
      links.push({
        quality: 'Audio Only',
        height: null,
        format: 'mp3',
        url: audioFormat.url
      });
    }

    return {
      success: true,
      title: info.title || 'YouTube Video',
      thumbnail: info.thumbnail || '',
      duration: formatDuration(info.duration),
      links
    };
  } catch (err) {
    console.error('[YouTube Engine Error]:', err.stderr || err.shortMessage || err.message || err);
    throw new Error('Failed to extract YouTube stream. Please verify the URL is correct and public.');
  }
}

module.exports = { extractYouTube };
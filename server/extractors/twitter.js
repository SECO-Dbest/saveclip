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

async function extractTwitter(url) {
  try {
    const cookiesPath = getCookiesFilePath();

    const ytOptions = {
      dumpSingleJson: true,
      noCheckCertificates: true,
      noWarnings: true,
      addHeader: [
        'referer:https://x.com/',
        'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
      ]
    };

    if (cookiesPath) {
      ytOptions.cookies = cookiesPath;
    }

    const info = await youtubedl(url, ytOptions);

    const links = [];
    const formats = info.formats || [];
    const seenHeights = new Set();

    // Filter direct MP4 streams sorted from highest to lowest resolution
    formats
      .filter(f => f.ext === 'mp4' && f.url && f.vcodec !== 'none')
      .sort((a, b) => (b.height || 0) - (a.height || 0))
      .forEach(f => {
        const resolutionKey = f.height || 'HD';
        if (!seenHeights.has(resolutionKey)) {
          seenHeights.add(resolutionKey);
          links.push({
            quality: f.height ? `${f.height}p (HD)` : 'HD Video',
            height: f.height || null,
            format: 'mp4',
            url: f.url
          });
        }
      });

    // Fallback to top-level URL if formats list is empty
    if (links.length === 0 && info.url) {
      links.push({
        quality: 'HD Video',
        height: null,
        format: 'mp4',
        url: info.url
      });
    }

    // Audio-only stream
    const audioFormat = formats.find(f => f.acodec !== 'none' && f.vcodec === 'none' && f.url);
    if (audioFormat) {
      links.push({
        quality: 'Audio Only',
        height: null,
        format: 'mp3',
        url: audioFormat.url
      });
    }

    const cleanTitle = (info.title || info.description || 'X_Twitter_Video')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 80);

    return {
      success: true,
      title: cleanTitle || 'X_Twitter_Video',
      thumbnail: info.thumbnail || '',
      duration: formatDuration(info.duration),
      links
    };
  } catch (err) {
    console.error('[Twitter/X Engine Error]:', err.stderr || err.shortMessage || err.message || err);
    throw new Error('Failed to extract Twitter/X video. Ensure the post is public and contains a video or GIF.');
  }
}

module.exports = { extractTwitter };
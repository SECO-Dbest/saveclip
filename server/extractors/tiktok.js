const { create } = require('youtube-dl-exec');
const youtubedl = create(process.env.YTDLP_PATH || 'yt-dlp');
const { getCookiesFilePath } = require('../cookies');

function formatDuration(seconds) {
  if (!seconds) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

async function extractTikTok(url) {
  try {
    const cookiesPath = getCookiesFilePath();

    const ytOptions = {
      dumpSingleJson: true,
      noCheckCertificates: true,
      noWarnings: true,
      addHeader: [
        'referer:https://www.tiktok.com/',
        'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
      ]
    };

    if (cookiesPath) {
      ytOptions.cookies = cookiesPath;
    }

    const info = await youtubedl(url, ytOptions);

    const links = [];
    const formats = info.formats || [];
    const seenQualities = new Set();

    // Filter MP4 video streams and prioritize non-watermarked formats
    const videoFormats = formats
      .filter(f => f.ext === 'mp4' && f.url && f.vcodec !== 'none')
      .sort((a, b) => {
        const aWatermarked = (a.format_id || '').toLowerCase().includes('watermark') ? 1 : 0;
        const bWatermarked = (b.format_id || '').toLowerCase().includes('watermark') ? 1 : 0;
        if (aWatermarked !== bWatermarked) return aWatermarked - bWatermarked;
        return (b.height || 0) - (a.height || 0);
      });

    videoFormats.forEach(f => {
      const isWatermarked = (f.format_id || '').toLowerCase().includes('watermark');
      const label = isWatermarked
        ? `${f.height ? f.height + 'p' : 'Standard'} (With Watermark)`
        : `${f.height ? f.height + 'p' : 'HD'} (No Watermark)`;

      if (!seenQualities.has(label)) {
        seenQualities.add(label);
        links.push({
          quality: label,
          height: f.height || null,
          format: 'mp4',
          url: f.url
        });
      }
    });

    // Fallback to top-level URL if formats array is empty
    if (links.length === 0 && info.url) {
      links.push({
        quality: 'HD (No Watermark)',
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

    return {
      success: true,
      title: info.title || info.description || 'TikTok Video',
      thumbnail: info.thumbnail || '',
      duration: formatDuration(info.duration),
      links
    };
  } catch (err) {
    console.error('[TikTok Engine Error]:', err.stderr || err.shortMessage || err.message || err);
    throw new Error('Failed to extract TikTok video. Ensure the link is public and valid.');
  }
}

module.exports = { extractTikTok };
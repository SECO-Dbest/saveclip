const { create } = require('youtube-dl-exec');

require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const rateLimit = require('express-rate-limit');
const { getCookiesFilePath } = require('./cookies');
const { extractTikTok } = require('./extractors/tiktok');
const { extractInstagram } = require('./extractors/instagram');
const { extractTwitter } = require('./extractors/twitter');
const { extractPinterest } = require('./extractors/pinterest');
const { extractFacebook } = require('./extractors/facebook');

const app = express();

// Environment Configuration with Safe Defaults
const PORT = parseInt(process.env.PORT, 10) || 3000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_REQUESTS = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 60;
const PUBLIC_DIR = path.join(__dirname, '../public');

// Security Headers (Configured for Tailwind CDN, Font Awesome, Inline Script, Remote Thumbnails, Adsterra, and Monetag)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://5gvci.com',
          'https://nap5k.com',
          'https://cdn.tailwindcss.com',
          'https://bicea.org',
          'https:'
        ],
        workerSrc: ["'self'", 'blob:'],
        frameSrc: [
          "'self'",
          'https://5gvci.com',
          'https://nap5k.com',
          'https:'
        ],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
        fontSrc: ["'self'", 'https://cdnjs.cloudflare.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: [
          "'self'",
          'https://5gvci.com',
          'https://nap5k.com',
          'https:'
        ],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"]
      }
    }
  })
);

// Support single origin, wildcard (*), or comma-separated list of allowed origins
const corsOptions = {
  origin: CORS_ORIGIN === '*'
    ? '*'
    : CORS_ORIGIN.split(',').map(origin => origin.trim())
};

// Middleware
app.use(cors(corsOptions));
app.use(express.json());

// Serve Service Worker (e.g. Monetag Push Notifications sw.js) cleanly from /sw.js
app.get('/sw.js', (req, res) => {
  const swPath = path.join(PUBLIC_DIR, 'sw.js');
  if (!fs.existsSync(swPath)) {
    return res.status(404).type('text/plain').send('Service worker not found');
  }
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache');
  return res.sendFile(swPath);
});

// Dedicated SEO Landing Page for TikTok
app.get('/tiktok-downloader', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'tiktok-downloader.html'));
});

// Dedicated SEO Landing Page for Instagram
app.get('/instagram-downloader', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'instagram-downloader.html'));
});

// Dedicated SEO Landing Page for X / Twitter
app.get('/twitter-downloader', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'twitter-downloader.html'));
});

// Dedicated SEO Landing Page for Pinterest
app.get('/pinterest-downloader', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'pinterest-downloader.html'));
});

// Dedicated SEO Landing Page for Facebook
app.get('/facebook-downloader', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'facebook-downloader.html'));
});


app.use(express.static(PUBLIC_DIR));

// Rate limiter for extraction endpoint
const extractLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' }
});

// Locate yt-dlp binary across Render env/path, bundled binaries, and system PATH
function getYtDlpPath() {
  if (process.env.YTDLP_PATH && fs.existsSync(process.env.YTDLP_PATH)) {
    return process.env.YTDLP_PATH;
  }

  const renderBinary = '/opt/render/project/bin/yt-dlp';
  const winBinary = path.join(__dirname, '../node_modules/youtube-dl-exec/bin/yt-dlp.exe');
  const unixBinary = path.join(__dirname, '../node_modules/youtube-dl-exec/bin/yt-dlp');

  if (fs.existsSync(renderBinary)) return renderBinary;
  if (fs.existsSync(winBinary)) return winBinary;
  if (fs.existsSync(unixBinary)) return unixBinary;
  return 'yt-dlp';
}

const youtubedl = create(getYtDlpPath());

// Validate URL to ensure it is a valid http/https link
function isValidHttpUrl(input) {
  try {
    const parsed = new URL(input);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// Health Check Endpoint (Used by Docker HEALTHCHECK, Render, Railway, or load balancers)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    cookiesLoaded: Boolean(getCookiesFilePath()),
    ytDlpPath: getYtDlpPath()
  });
});

// Extraction Route
app.post('/api/extract', extractLimiter, async (req, res) => {
  const { url } = req.body;

  if (!url || typeof url !== 'string' || !isValidHttpUrl(url)) {
    return res.status(400).json({ success: false, error: 'Please provide a valid URL.' });
  }

  try {
    const lowerUrl = url.toLowerCase();
    let data;

    if (lowerUrl.includes('tiktok.com')) {
      data = await extractTikTok(url);
    } else if (lowerUrl.includes('instagram.com')) {
      data = await extractInstagram(url);
    } else if (lowerUrl.includes('twitter.com') || lowerUrl.includes('x.com')) {
      data = await extractTwitter(url);
    } else if (lowerUrl.includes('pinterest.com') || lowerUrl.includes('pin.it')) {
      data = await extractPinterest(url);
    } else if (lowerUrl.includes('facebook.com') || lowerUrl.includes('fb.watch')) {
      data = await extractFacebook(url);
    } else {
      return res.status(400).json({
        success: false,
        error: 'Unsupported platform URL. Supported platforms: TikTok, Instagram, X/Twitter, Pinterest, and Facebook.'
      });
    }

    return res.json(data);
  } catch (error) {
    console.error('[Extract Error]:', error.message);
    return res.status(500).json({
      success: false,
      error: error.message || 'An error occurred while extracting the video.'
    });
  }
});

// Streaming Proxy Route (Pipes exact resolution via yt-dlp stdout)
app.get('/api/download', (req, res) => {
  const { url, title, format, height } = req.query;

  if (!url || typeof url !== 'string' || !isValidHttpUrl(url)) {
    return res.status(400).send('Invalid or missing stream URL');
  }

  const parsedHeight = parseInt(height, 10);
  const hasValidHeight = !Number.isNaN(parsedHeight) && parsedHeight > 0 && parsedHeight <= 4320;

  const safeTitle = (title || 'Socials_Video_Downloader')
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .trim()
    .substring(0, 60) || 'Socials_Video_Downloader';

  const ext = format === 'mp3' ? 'mp3' : 'mp4';
  const qualityTag = ext === 'mp4' && hasValidHeight ? `_${parsedHeight}p` : '';
  const filename = `${safeTitle}${qualityTag}.${ext}`;

  let formatSelector = 'best*/best';
  if (ext === 'mp3') {
    formatSelector = 'bestaudio/best';
  } else if (hasValidHeight) {
    formatSelector = `best*[height<=${parsedHeight}]/best[height<=${parsedHeight}]/best*/best`;
  }

  const ytDlpPath = getYtDlpPath();
  const cookiesPath = getCookiesFilePath();
  const args = ['-f', formatSelector, '--no-playlist', '--no-warnings'];

  if (cookiesPath) {
    args.push('--cookies', cookiesPath);
  }

  args.push('-o', '-', '--', url);

  const ytProcess = spawn(ytDlpPath, args, {
    windowsHide: true
  });

  let headersSent = false;

  ytProcess.stdout.once('data', (firstChunk) => {
    headersSent = true;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', ext === 'mp3' ? 'audio/mpeg' : 'video/mp4');
    res.write(firstChunk);
    ytProcess.stdout.pipe(res);
  });

  ytProcess.stdout.on('error', (err) => {
    console.error('[yt-dlp stdout error]:', err.message);
  });

  ytProcess.stderr.on('data', (errData) => {
    const msg = errData.toString().trim();
    if (msg) {
      console.error('[yt-dlp stream stderr]:', msg);
    }
  });

  ytProcess.on('error', (err) => {
    console.error('[yt-dlp spawn error]:', err.message);
    if (!headersSent && !res.headersSent) {
      res.status(500).send('Failed to start download stream.');
    }
  });

  ytProcess.on('close', (code) => {
    if (code !== 0 && !headersSent && !res.headersSent) {
      res.status(500).send(`Download failed with exit code ${code}.`);
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableEnded && !ytProcess.killed) {
      ytProcess.kill();
    }
  });
});

// Start Server
const server = app.listen(PORT, () => {
  const activeCookies = getCookiesFilePath();
  console.log(`[Socials Video Downloader] Running on http://localhost:${PORT} (${process.env.NODE_ENV || 'development'})`);
  console.log(`[Socials Video Downloader] CORS Origin: ${CORS_ORIGIN} | Rate Limit: ${RATE_LIMIT_MAX_REQUESTS} req / ${RATE_LIMIT_WINDOW_MS / 1000}s`);
  console.log(`[Socials Video Downloader] Cookies file: ${activeCookies ? 'Loaded' : 'Not configured (public mode)'}`);
  console.log(`[Socials Video Downloader] yt-dlp binary: ${getYtDlpPath()}`);
});

// Clean Shutdown (closes active connections safely when stopping or redeploying)
let isShuttingDown = false;

function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n[Socials Video Downloader] ${signal} received. Closing server...`);

  server.close((err) => {
    if (err) {
      console.error('[Socials Video Downloader] Error during shutdown:', err);
      process.exit(1);
    }
    console.log('[Socials Video Downloader] Closed cleanly.');
    process.exit(0);
  });

  // Safety timer: force exit after 10 seconds if a download stream stays open
  setTimeout(() => {
    console.error('[Socials Video Downloader] Force closing remaining connections.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

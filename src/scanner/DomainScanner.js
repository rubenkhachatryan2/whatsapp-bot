const axios = require('axios');
const cheerio = require('cheerio');
const https = require('https');
const dns = require('dns').promises;
const { URL } = require('url');

class DomainScanner {
  constructor(domain) {
    this.rawDomain = domain;
    this.domain = this.normalizeDomain(domain);
    this.url = `https://${this.domain}`;
    this.results = {
      domain: this.domain,
      timestamp: new Date().toISOString(),
      seo: {},
      security: {},
      performance: {},
      technology: {},
      issues: [],
      recommendations: [],
      score: 0,
    };
  }

  normalizeDomain(input) {
    let d = input.trim().toLowerCase();
    d = d.replace(/^(https?:\/\/)/, '');
    d = d.replace(/\/.*$/, '');
    d = d.replace(/^www\./, '');
    return d;
  }

  async scan() {
    console.log(`🔍 Starting scan for: ${this.domain}`);

    const checks = [
      this.checkDNS(),
      this.checkSSL(),
      this.fetchAndAnalyzePage(),
      this.checkHeaders(),
      this.checkPerformance(),
    ];

    await Promise.allSettled(checks);
    this.calculateScore();
    this.generateRecommendations();

    console.log(`✅ Scan complete for: ${this.domain} | Score: ${this.results.score}/100`);
    return this.results;
  }

  // ── DNS Check ──
  async checkDNS() {
    try {
      const addresses = await dns.resolve4(this.domain);
      this.results.security.dnsResolves = true;
      this.results.security.ipAddresses = addresses;

      // Check for MX records (email configured)
      try {
        const mx = await dns.resolveMx(this.domain);
        this.results.technology.hasEmailSetup = mx.length > 0;
        this.results.technology.mxRecords = mx.map(r => r.exchange);
      } catch {
        this.results.technology.hasEmailSetup = false;
      }

      // Check for TXT records (SPF, DMARC etc)
      try {
        const txt = await dns.resolveTxt(this.domain);
        const flat = txt.map(r => r.join(''));
        this.results.security.hasSPF = flat.some(t => t.includes('v=spf1'));
        this.results.security.hasDMARC = false;
        try {
          const dmarc = await dns.resolveTxt(`_dmarc.${this.domain}`);
          this.results.security.hasDMARC = dmarc.some(r => r.join('').includes('v=DMARC1'));
        } catch {}
      } catch {}
    } catch (err) {
      this.results.security.dnsResolves = false;
      this.results.issues.push({ severity: 'critical', area: 'dns', message: 'Domain DNS does not resolve' });
    }
  }

  // ── SSL Check ──
  async checkSSL() {
    return new Promise((resolve) => {
      const options = {
        hostname: this.domain,
        port: 443,
        method: 'HEAD',
        rejectUnauthorized: true,
        timeout: 10000,
      };

      const req = https.request(options, (res) => {
        const cert = res.socket.getPeerCertificate();
        if (cert && cert.valid_to) {
          const expiryDate = new Date(cert.valid_to);
          const daysUntilExpiry = Math.floor((expiryDate - new Date()) / (1000 * 60 * 60 * 24));

          this.results.security.ssl = {
            valid: true,
            issuer: cert.issuer?.O || 'Unknown',
            expiresAt: cert.valid_to,
            daysUntilExpiry,
            protocol: res.socket.getProtocol?.() || 'TLS',
          };

          if (daysUntilExpiry < 30) {
            this.results.issues.push({
              severity: 'warning',
              area: 'ssl',
              message: `SSL certificate expires in ${daysUntilExpiry} days`,
            });
          }
        }
        resolve();
      });

      req.on('error', () => {
        this.results.security.ssl = { valid: false };
        this.results.issues.push({ severity: 'critical', area: 'ssl', message: 'No valid SSL certificate found' });
        resolve();
      });

      req.on('timeout', () => { req.destroy(); resolve(); });
      req.end();
    });
  }

  // ── Fetch & Analyze HTML ──
  async fetchAndAnalyzePage() {
    try {
      const startTime = Date.now();
      const response = await axios.get(this.url, {
        timeout: 15000,
        maxRedirects: 5,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; DomainScanBot/1.0)',
          'Accept': 'text/html',
        },
        validateStatus: () => true,
      });
      const loadTime = Date.now() - startTime;

      this.results.performance.initialLoadMs = loadTime;
      this.results.performance.statusCode = response.status;
      this.results.performance.contentLength = response.headers['content-length']
        ? parseInt(response.headers['content-length'])
        : Buffer.byteLength(response.data?.toString() || '', 'utf8');

      if (response.status >= 400) {
        this.results.issues.push({
          severity: 'critical',
          area: 'availability',
          message: `Site returned HTTP ${response.status}`,
        });
        return;
      }

      const html = response.data?.toString() || '';
      const $ = cheerio.load(html);

      // ── SEO Analysis ──
      this.results.seo.title = $('title').first().text().trim() || null;
      this.results.seo.titleLength = this.results.seo.title?.length || 0;
      this.results.seo.metaDescription = $('meta[name="description"]').attr('content')?.trim() || null;
      this.results.seo.metaDescriptionLength = this.results.seo.metaDescription?.length || 0;
      this.results.seo.h1Count = $('h1').length;
      this.results.seo.h1Text = $('h1').first().text().trim().substring(0, 100) || null;
      this.results.seo.h2Count = $('h2').length;
      this.results.seo.hasCanonical = $('link[rel="canonical"]').length > 0;
      this.results.seo.canonicalUrl = $('link[rel="canonical"]').attr('href') || null;
      this.results.seo.hasRobotsMeta = $('meta[name="robots"]').length > 0;
      this.results.seo.ogTags = {
        title: $('meta[property="og:title"]').attr('content') || null,
        description: $('meta[property="og:description"]').attr('content') || null,
        image: $('meta[property="og:image"]').attr('content') || null,
      };
      this.results.seo.hasTwitterCard = $('meta[name="twitter:card"]').length > 0;
      this.results.seo.hasStructuredData = html.includes('application/ld+json');

      // Image analysis
      const images = $('img');
      let imagesWithoutAlt = 0;
      images.each((_, el) => { if (!$(el).attr('alt')) imagesWithoutAlt++; });
      this.results.seo.totalImages = images.length;
      this.results.seo.imagesWithoutAlt = imagesWithoutAlt;

      // Links
      const internalLinks = new Set();
      const externalLinks = new Set();
      $('a[href]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
        try {
          const linkUrl = new URL(href, this.url);
          if (linkUrl.hostname === this.domain || linkUrl.hostname === `www.${this.domain}`) {
            internalLinks.add(linkUrl.pathname);
          } else {
            externalLinks.add(linkUrl.hostname);
          }
        } catch {}
      });
      this.results.seo.internalLinks = internalLinks.size;
      this.results.seo.externalLinks = externalLinks.size;

      // ── Technology Detection ──
      this.results.technology.viewport = $('meta[name="viewport"]').attr('content') || null;
      this.results.technology.isMobileResponsive = !!$('meta[name="viewport"]').length;
      this.results.technology.charset = $('meta[charset]').attr('charset') || null;
      this.results.technology.language = $('html').attr('lang') || null;
      this.results.technology.favicon = !!$('link[rel*="icon"]').length;
      this.results.technology.generator = $('meta[name="generator"]').attr('content') || null;

      // CMS / Framework detection
      const techSignals = [];
      if (html.includes('wp-content') || html.includes('wp-includes')) techSignals.push('WordPress');
      if (html.includes('Shopify')) techSignals.push('Shopify');
      if (html.includes('Squarespace')) techSignals.push('Squarespace');
      if (html.includes('Wix')) techSignals.push('Wix');
      if (html.includes('__next')) techSignals.push('Next.js');
      if (html.includes('__nuxt')) techSignals.push('Nuxt.js');
      if (html.includes('gatsby')) techSignals.push('Gatsby');
      if (html.includes('react')) techSignals.push('React');
      if (html.includes('angular')) techSignals.push('Angular');
      if (html.includes('vue')) techSignals.push('Vue.js');
      if (this.results.technology.generator) techSignals.push(this.results.technology.generator);
      this.results.technology.detected = [...new Set(techSignals)];

      // Analytics detection
      const analytics = [];
      if (html.includes('google-analytics') || html.includes('gtag') || html.includes('GA_MEASUREMENT_ID') || html.includes('G-'))
        analytics.push('Google Analytics');
      if (html.includes('gtm.js') || html.includes('googletagmanager')) analytics.push('Google Tag Manager');
      if (html.includes('facebook.com/tr') || html.includes('fbq(')) analytics.push('Facebook Pixel');
      if (html.includes('hotjar')) analytics.push('Hotjar');
      if (html.includes('clarity.ms')) analytics.push('Microsoft Clarity');
      if (html.includes('segment.com') || html.includes('analytics.js')) analytics.push('Segment');
      this.results.technology.analytics = analytics;

      // SEO Issues
      if (!this.results.seo.title) {
        this.results.issues.push({ severity: 'critical', area: 'seo', message: 'Missing page title' });
      } else if (this.results.seo.titleLength > 60) {
        this.results.issues.push({ severity: 'warning', area: 'seo', message: `Title too long (${this.results.seo.titleLength} chars, recommended: 50-60)` });
      }

      if (!this.results.seo.metaDescription) {
        this.results.issues.push({ severity: 'critical', area: 'seo', message: 'Missing meta description' });
      } else if (this.results.seo.metaDescriptionLength > 160) {
        this.results.issues.push({ severity: 'warning', area: 'seo', message: `Meta description too long (${this.results.seo.metaDescriptionLength} chars, recommended: 120-160)` });
      }

      if (this.results.seo.h1Count === 0) {
        this.results.issues.push({ severity: 'warning', area: 'seo', message: 'No H1 heading found' });
      } else if (this.results.seo.h1Count > 1) {
        this.results.issues.push({ severity: 'info', area: 'seo', message: `Multiple H1 tags found (${this.results.seo.h1Count})` });
      }

      if (imagesWithoutAlt > 0) {
        this.results.issues.push({ severity: 'warning', area: 'seo', message: `${imagesWithoutAlt} image(s) missing alt text` });
      }

      if (!this.results.seo.ogTags.title) {
        this.results.issues.push({ severity: 'info', area: 'seo', message: 'Missing Open Graph tags (affects social sharing)' });
      }

      if (!this.results.seo.hasCanonical) {
        this.results.issues.push({ severity: 'warning', area: 'seo', message: 'No canonical URL set' });
      }

      if (!this.results.seo.hasStructuredData) {
        this.results.issues.push({ severity: 'info', area: 'seo', message: 'No structured data (JSON-LD) found' });
      }

      if (!this.results.technology.isMobileResponsive) {
        this.results.issues.push({ severity: 'critical', area: 'mobile', message: 'No viewport meta tag — site may not be mobile-friendly' });
      }

      if (!this.results.technology.language) {
        this.results.issues.push({ severity: 'info', area: 'seo', message: 'No lang attribute on <html> tag' });
      }

    } catch (err) {
      this.results.issues.push({
        severity: 'critical',
        area: 'availability',
        message: `Could not fetch site: ${err.message}`,
      });
    }
  }

  // ── Security Headers ──
  async checkHeaders() {
    try {
      const response = await axios.head(this.url, {
        timeout: 10000,
        maxRedirects: 5,
        validateStatus: () => true,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DomainScanBot/1.0)' },
      });

      const headers = response.headers;
      const securityHeaders = {
        'strict-transport-security': { present: false, label: 'HSTS' },
        'x-content-type-options': { present: false, label: 'X-Content-Type-Options' },
        'x-frame-options': { present: false, label: 'X-Frame-Options' },
        'content-security-policy': { present: false, label: 'Content Security Policy' },
        'x-xss-protection': { present: false, label: 'XSS Protection' },
        'referrer-policy': { present: false, label: 'Referrer Policy' },
        'permissions-policy': { present: false, label: 'Permissions Policy' },
      };

      for (const [header, info] of Object.entries(securityHeaders)) {
        if (headers[header]) {
          info.present = true;
          info.value = headers[header];
        }
      }

      this.results.security.headers = securityHeaders;
      const missingCritical = ['strict-transport-security', 'content-security-policy', 'x-content-type-options']
        .filter(h => !securityHeaders[h].present);

      if (missingCritical.length > 0) {
        this.results.issues.push({
          severity: 'warning',
          area: 'security',
          message: `Missing security headers: ${missingCritical.map(h => securityHeaders[h].label).join(', ')}`,
        });
      }

      // Check for server header leaking info
      if (headers.server) {
        this.results.technology.server = headers.server;
      }
      if (headers['x-powered-by']) {
        this.results.technology.poweredBy = headers['x-powered-by'];
        this.results.issues.push({
          severity: 'info',
          area: 'security',
          message: `Server exposes X-Powered-By: ${headers['x-powered-by']}`,
        });
      }
    } catch {}
  }

  // ── Performance ──
  async checkPerformance() {
    const loadMs = this.results.performance.initialLoadMs;
    if (loadMs) {
      if (loadMs > 5000) {
        this.results.issues.push({ severity: 'critical', area: 'performance', message: `Very slow load time: ${(loadMs / 1000).toFixed(1)}s` });
      } else if (loadMs > 3000) {
        this.results.issues.push({ severity: 'warning', area: 'performance', message: `Slow load time: ${(loadMs / 1000).toFixed(1)}s` });
      }
    }

    const sizeKB = this.results.performance.contentLength ? this.results.performance.contentLength / 1024 : 0;
    if (sizeKB > 500) {
      this.results.issues.push({
        severity: 'warning',
        area: 'performance',
        message: `Large HTML page size: ${Math.round(sizeKB)}KB`,
      });
    }
    this.results.performance.pageSizeKB = Math.round(sizeKB);

    // Check Google PageSpeed API if key available
    if (process.env.PAGESPEED_API_KEY) {
      try {
        const psUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(this.url)}&key=${process.env.PAGESPEED_API_KEY}&strategy=mobile`;
        const psResponse = await axios.get(psUrl, { timeout: 30000 });
        const lh = psResponse.data.lighthouseResult;
        if (lh?.categories) {
          this.results.performance.lighthouse = {
            performance: Math.round((lh.categories.performance?.score || 0) * 100),
            seo: Math.round((lh.categories.seo?.score || 0) * 100),
            accessibility: Math.round((lh.categories.accessibility?.score || 0) * 100),
            bestPractices: Math.round((lh.categories['best-practices']?.score || 0) * 100),
          };
        }
      } catch {}
    }
  }

  // ── Score Calculation ──
  calculateScore() {
    let score = 100;

    for (const issue of this.results.issues) {
      switch (issue.severity) {
        case 'critical': score -= 15; break;
        case 'warning': score -= 7; break;
        case 'info': score -= 2; break;
      }
    }

    // Bonus points
    if (this.results.security.ssl?.valid) score += 5;
    if (this.results.seo.hasStructuredData) score += 3;
    if (this.results.technology.isMobileResponsive) score += 5;
    if (this.results.security.hasSPF) score += 2;
    if (this.results.security.hasDMARC) score += 2;
    if (this.results.technology.analytics?.length > 0) score += 3;

    this.results.score = Math.max(0, Math.min(100, score));
  }

  // ── Recommendations ──
  generateRecommendations() {
    const r = this.results;
    const recs = [];

    // Critical first
    if (!r.security.ssl?.valid) {
      recs.push({
        priority: 'high',
        category: 'Security',
        title: 'Install SSL Certificate',
        detail: 'Your site lacks HTTPS. This affects trust, SEO rankings, and browser warnings. Get a free certificate from Let\'s Encrypt.',
      });
    }

    if (!r.seo.title) {
      recs.push({
        priority: 'high',
        category: 'SEO',
        title: 'Add a Page Title',
        detail: 'Your homepage has no <title> tag. This is critical for search rankings and click-through rates from Google.',
      });
    }

    if (!r.seo.metaDescription) {
      recs.push({
        priority: 'high',
        category: 'SEO',
        title: 'Add Meta Description',
        detail: 'A compelling meta description (120-160 chars) dramatically improves your click-through rate from search results.',
      });
    }

    if (!r.technology.isMobileResponsive) {
      recs.push({
        priority: 'high',
        category: 'Mobile',
        title: 'Make Site Mobile-Responsive',
        detail: 'Google uses mobile-first indexing. Without a viewport tag, your site likely ranks lower and provides poor mobile UX.',
      });
    }

    // Medium priority
    if (!r.seo.hasCanonical) {
      recs.push({
        priority: 'medium',
        category: 'SEO',
        title: 'Set Canonical URLs',
        detail: 'Canonical tags prevent duplicate content issues and consolidate SEO value to your preferred URL.',
      });
    }

    if (!r.seo.ogTags?.title) {
      recs.push({
        priority: 'medium',
        category: 'Social',
        title: 'Add Open Graph Tags',
        detail: 'OG tags control how your site appears when shared on social media. Missing them means ugly link previews.',
      });
    }

    if (r.seo.imagesWithoutAlt > 0) {
      recs.push({
        priority: 'medium',
        category: 'SEO',
        title: `Add Alt Text to ${r.seo.imagesWithoutAlt} Images`,
        detail: 'Alt text improves accessibility and helps your images rank in Google Image search.',
      });
    }

    if (!r.seo.hasStructuredData) {
      recs.push({
        priority: 'medium',
        category: 'SEO',
        title: 'Add Structured Data (Schema.org)',
        detail: 'JSON-LD structured data enables rich snippets in search results — star ratings, FAQs, product info, etc.',
      });
    }

    if (r.performance.initialLoadMs > 3000) {
      recs.push({
        priority: 'high',
        category: 'Performance',
        title: 'Improve Page Speed',
        detail: `Your page takes ${(r.performance.initialLoadMs / 1000).toFixed(1)}s to load. Compress images, enable caching, and minimize CSS/JS.`,
      });
    }

    if (!r.security.hasSPF) {
      recs.push({
        priority: 'medium',
        category: 'Email Security',
        title: 'Add SPF Record',
        detail: 'SPF records prevent email spoofing and improve email deliverability for your domain.',
      });
    }

    if (!r.security.hasDMARC) {
      recs.push({
        priority: 'medium',
        category: 'Email Security',
        title: 'Add DMARC Policy',
        detail: 'DMARC protects your domain from being used in phishing attacks and improves email trust.',
      });
    }

    if (!r.technology.analytics || r.technology.analytics.length === 0) {
      recs.push({
        priority: 'low',
        category: 'Analytics',
        title: 'Set Up Analytics Tracking',
        detail: 'No analytics detected. Install Google Analytics or similar to track visitors and conversions.',
      });
    }

    if (!r.technology.favicon) {
      recs.push({
        priority: 'low',
        category: 'Branding',
        title: 'Add a Favicon',
        detail: 'A favicon makes your site recognizable in browser tabs and bookmarks.',
      });
    }

    this.results.recommendations = recs;
  }
}

module.exports = DomainScanner;

const COMPANY = process.env.COMPANY_NAME || 'ScanBot';

function scoreEmoji(score) {
  if (score >= 80) return '🟢';
  if (score >= 60) return '🟡';
  if (score >= 40) return '🟠';
  return '🔴';
}

function severityIcon(severity) {
  switch (severity) {
    case 'critical': return '🔴';
    case 'warning': return '⚠️';
    case 'info': return 'ℹ️';
    default: return '•';
  }
}

function priorityIcon(priority) {
  switch (priority) {
    case 'high': return '🔥';
    case 'medium': return '⚡';
    case 'low': return '💡';
    default: return '•';
  }
}

// ── Welcome Message ──
function welcomeMessage() {
  return (
    `👋 Welcome to *${COMPANY} Domain Scanner*!\n\n` +
    `I'll scan your website and give you a full report on:\n` +
    `✅ SEO Health\n` +
    `✅ Security\n` +
    `✅ Performance\n` +
    `✅ Tech Stack\n` +
    `✅ Actionable Recommendations\n\n` +
    `Let's start! First, *what's your email address?*\n` +
    `_(We'll send a detailed PDF report there too)_`
  );
}

// ── Email Confirmation ──
function emailConfirmed(email) {
  return (
    `✅ Got it! Email saved: *${email}*\n\n` +
    `Now, *send me the domain you'd like to scan*\n` +
    `_(e.g. example.com or https://example.com)_`
  );
}

// ── Skip Email ──
function emailSkipped() {
  return (
    `No worries! You can share your email anytime.\n\n` +
    `Let's get to scanning! 🔍\n` +
    `*Send me the domain you'd like to scan*\n` +
    `_(e.g. example.com or https://example.com)_`
  );
}

// ── Scanning In Progress ──
function scanningMessage(domain) {
  return (
    `🔍 *Scanning ${domain}...*\n\n` +
    `Checking:\n` +
    `⏳ DNS & SSL\n` +
    `⏳ SEO (title, meta, headings, links)\n` +
    `⏳ Security headers\n` +
    `⏳ Performance\n` +
    `⏳ Technology stack\n\n` +
    `_This usually takes 10-20 seconds..._`
  );
}

// ── Main Scan Results ──
function scanResults(data) {
  const s = data;
  let msg = '';

  // Header
  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `${scoreEmoji(s.score)} *SCAN REPORT: ${s.domain}*\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

  // Overall Score
  msg += `📊 *Overall Score: ${s.score}/100* ${scoreEmoji(s.score)}\n\n`;

  // ── SEO Summary ──
  msg += `📝 *SEO*\n`;
  if (s.seo.title) {
    msg += `• Title: "${s.seo.title.substring(0, 50)}${s.seo.title.length > 50 ? '...' : ''}" (${s.seo.titleLength} chars)\n`;
  } else {
    msg += `• Title: ❌ Missing!\n`;
  }
  if (s.seo.metaDescription) {
    msg += `• Meta Desc: ✅ (${s.seo.metaDescriptionLength} chars)\n`;
  } else {
    msg += `• Meta Desc: ❌ Missing!\n`;
  }
  msg += `• H1 Tags: ${s.seo.h1Count || 0}\n`;
  msg += `• Images without alt: ${s.seo.imagesWithoutAlt || 0}/${s.seo.totalImages || 0}\n`;
  msg += `• Internal Links: ${s.seo.internalLinks || 0}\n`;
  msg += `• Structured Data: ${s.seo.hasStructuredData ? '✅' : '❌'}\n`;
  msg += `• Open Graph: ${s.seo.ogTags?.title ? '✅' : '❌'}\n\n`;

  // ── Security Summary ──
  msg += `🔒 *Security*\n`;
  msg += `• SSL: ${s.security.ssl?.valid ? '✅ Valid' : '❌ Invalid/Missing'}\n`;
  if (s.security.ssl?.valid) {
    msg += `  ↳ Expires in ${s.security.ssl.daysUntilExpiry} days\n`;
  }
  msg += `• SPF Record: ${s.security.hasSPF ? '✅' : '❌'}\n`;
  msg += `• DMARC: ${s.security.hasDMARC ? '✅' : '❌'}\n`;

  if (s.security.headers) {
    const present = Object.values(s.security.headers).filter(h => h.present).length;
    const total = Object.keys(s.security.headers).length;
    msg += `• Security Headers: ${present}/${total}\n`;
  }
  msg += `\n`;

  // ── Performance Summary ──
  msg += `⚡ *Performance*\n`;
  if (s.performance.initialLoadMs) {
    const loadSec = (s.performance.initialLoadMs / 1000).toFixed(1);
    const loadIcon = s.performance.initialLoadMs < 2000 ? '✅' : s.performance.initialLoadMs < 4000 ? '⚠️' : '❌';
    msg += `• Load Time: ${loadIcon} ${loadSec}s\n`;
  }
  if (s.performance.pageSizeKB) {
    msg += `• Page Size: ${s.performance.pageSizeKB}KB\n`;
  }
  if (s.performance.lighthouse) {
    const lh = s.performance.lighthouse;
    msg += `• Lighthouse: Perf ${lh.performance} | SEO ${lh.seo} | A11y ${lh.accessibility}\n`;
  }
  msg += `\n`;

  // ── Tech Stack ──
  msg += `🛠 *Technology*\n`;
  msg += `• Mobile Responsive: ${s.technology.isMobileResponsive ? '✅' : '❌'}\n`;
  if (s.technology.detected?.length > 0) {
    msg += `• Stack: ${s.technology.detected.join(', ')}\n`;
  }
  if (s.technology.analytics?.length > 0) {
    msg += `• Analytics: ${s.technology.analytics.join(', ')}\n`;
  } else {
    msg += `• Analytics: ❌ None detected\n`;
  }
  msg += `• Email Setup: ${s.technology.hasEmailSetup ? '✅' : '❌'}\n`;

  msg += `\n━━━━━━━━━━━━━━━━━━━━━\n`;

  return msg;
}

// ── Issues Message ──
function issuesMessage(issues) {
  if (!issues || issues.length === 0) return '';

  let msg = `\n🚨 *Issues Found (${issues.length})*\n\n`;

  const critical = issues.filter(i => i.severity === 'critical');
  const warnings = issues.filter(i => i.severity === 'warning');
  const infos = issues.filter(i => i.severity === 'info');

  if (critical.length > 0) {
    msg += `*Critical:*\n`;
    critical.forEach(i => { msg += `${severityIcon(i.severity)} ${i.message}\n`; });
    msg += `\n`;
  }
  if (warnings.length > 0) {
    msg += `*Warnings:*\n`;
    warnings.forEach(i => { msg += `${severityIcon(i.severity)} ${i.message}\n`; });
    msg += `\n`;
  }
  if (infos.length > 0) {
    msg += `*Info:*\n`;
    infos.slice(0, 5).forEach(i => { msg += `${severityIcon(i.severity)} ${i.message}\n`; });
    if (infos.length > 5) msg += `  _...and ${infos.length - 5} more_\n`;
    msg += `\n`;
  }

  return msg;
}

// ── Recommendations Message ──
function recommendationsMessage(recommendations) {
  if (!recommendations || recommendations.length === 0) return '';

  let msg = `\n💡 *Top Recommendations*\n\n`;

  // Show top 5 recommendations
  const top = recommendations.slice(0, 5);
  top.forEach((rec, i) => {
    msg += `${priorityIcon(rec.priority)} *${i + 1}. ${rec.title}* [${rec.category}]\n`;
    msg += `   ${rec.detail}\n\n`;
  });

  if (recommendations.length > 5) {
    msg += `_...${recommendations.length - 5} more recommendations in the full report._\n\n`;
  }

  return msg;
}

// ── Call to Action ──
function ctaMessage() {
  return (
    `━━━━━━━━━━━━━━━━━━━━━\n` +
    `🎯 *Want help fixing these issues?*\n\n` +
    `Our team can help you:\n` +
    `✅ Boost your SEO rankings\n` +
    `✅ Secure your website\n` +
    `✅ Improve load speed\n` +
    `✅ Get more organic traffic\n\n` +
    `👉 Reply *"HELP"* to speak with our team\n` +
    `👉 Reply *"SCAN"* to scan another domain\n` +
    `👉 Reply *"FULL"* for a detailed PDF report\n\n` +
    `_Powered by ${COMPANY} 🚀_`
  );
}

// ── Full Report Combined ──
function fullReport(scanData) {
  return [
    scanResults(scanData),
    issuesMessage(scanData.issues),
    recommendationsMessage(scanData.recommendations),
    ctaMessage(),
  ].join('');
}

// ── Error Messages ──
function invalidDomain() {
  return (
    `❌ That doesn't look like a valid domain.\n\n` +
    `Please send a domain like:\n` +
    `• example.com\n` +
    `• https://example.com\n` +
    `• mysite.co.uk`
  );
}

function scanError(domain) {
  return (
    `❌ Sorry, I couldn't scan *${domain}*.\n\n` +
    `This could be because:\n` +
    `• The domain doesn't exist\n` +
    `• The server is blocking our scanner\n` +
    `• The site is temporarily down\n\n` +
    `Please double-check the domain and try again.`
  );
}

function invalidEmail() {
  return (
    `That doesn't look like a valid email address. 🤔\n\n` +
    `Please send a valid email (e.g. name@company.com)\n` +
    `Or reply *"skip"* to continue without email.`
  );
}

function helpResponse() {
  return (
    `🙌 *Great! Our team will reach out to you shortly.*\n\n` +
    `In the meantime, you can:\n` +
    `• Reply *"SCAN"* to scan another domain\n` +
    `• Visit our site: ${process.env.COMPANY_WEBSITE || 'our website'}\n\n` +
    `_A team member will contact you within 24 hours._`
  );
}

function menuMessage() {
  return (
    `📋 *What would you like to do?*\n\n` +
    `Reply with:\n` +
    `• *SCAN* — Scan a new domain\n` +
    `• *HELP* — Talk to our team\n` +
    `• *MENU* — See this menu\n`
  );
}

module.exports = {
  welcomeMessage,
  emailConfirmed,
  emailSkipped,
  scanningMessage,
  scanResults,
  issuesMessage,
  recommendationsMessage,
  ctaMessage,
  fullReport,
  invalidDomain,
  scanError,
  invalidEmail,
  helpResponse,
  menuMessage,
};

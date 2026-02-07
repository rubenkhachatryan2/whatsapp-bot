const db = require('../db/database');
const DomainScanner = require('../scanner/DomainScanner');
const msg = require('./messages');

// Conversation steps
const STEPS = {
  WELCOME: 'welcome',
  WAITING_EMAIL: 'waiting_email',
  WAITING_DOMAIN: 'waiting_domain',
  SCANNING: 'scanning',
  RESULTS_SENT: 'results_sent',
  IDLE: 'idle',
};

class ConversationHandler {
  constructor(twilioClient) {
    this.twilio = twilioClient;
  }

  async handleIncoming(from, body, to) {
    const phone = from.replace('whatsapp:', '');
    const text = body.trim();
    const textLower = text.toLowerCase();

    // Get or create lead
    const lead = db.findOrCreateLead(phone);

    // Get conversation state
    let convo = db.getConversation(phone);
    let step = convo?.step || STEPS.WELCOME;
    let context = {};
    try { context = JSON.parse(convo?.context || '{}'); } catch { context = {}; }

    console.log(`📩 [${phone}] Step: ${step} | Message: "${text.substring(0, 50)}"`);

    // ── Global Commands (work from any step) ──
    if (textLower === 'menu' || textLower === 'help me' || textLower === '/menu') {
      return this.reply(to, from, msg.menuMessage(), phone, STEPS.IDLE, context);
    }

    if (textLower === 'scan' || textLower === 'new scan' || textLower === '/scan') {
      return this.reply(to, from, `🔍 Sure! *Send me the domain you want to scan:*`, phone, STEPS.WAITING_DOMAIN, context);
    }

    if (textLower === 'help' || textLower === 'contact' || textLower === 'talk') {
      db.updateLead(lead.id, { status: 'hot_lead' });
      return this.reply(to, from, msg.helpResponse(), phone, STEPS.IDLE, context);
    }

    // ── Step-based flow ──
    switch (step) {
      case STEPS.WELCOME:
        return this.handleWelcome(to, from, phone, lead, context);

      case STEPS.WAITING_EMAIL:
        return this.handleEmail(to, from, text, textLower, phone, lead, context);

      case STEPS.WAITING_DOMAIN:
        return this.handleDomain(to, from, text, phone, lead, context);

      case STEPS.RESULTS_SENT:
      case STEPS.IDLE:
        return this.handleIdle(to, from, text, textLower, phone, lead, context);

      default:
        return this.handleWelcome(to, from, phone, lead, context);
    }
  }

  // ── Welcome ──
  async handleWelcome(to, from, phone, lead, context) {
    const message = msg.welcomeMessage();
    return this.reply(to, from, message, phone, STEPS.WAITING_EMAIL, context);
  }

  // ── Email Collection ──
  async handleEmail(to, from, text, textLower, phone, lead, context) {
    // Allow skipping
    if (textLower === 'skip' || textLower === 'no' || textLower === 'later') {
      return this.reply(to, from, msg.emailSkipped(), phone, STEPS.WAITING_DOMAIN, context);
    }

    // Validate email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(text)) {
      // Maybe they sent a domain directly instead of email
      if (this.looksLikeDomain(text)) {
        return this.handleDomain(to, from, text, phone, lead, context);
      }
      return this.reply(to, from, msg.invalidEmail(), phone, STEPS.WAITING_EMAIL, context);
    }

    // Save email
    db.updateLead(lead.id, { email: text.toLowerCase() });
    return this.reply(to, from, msg.emailConfirmed(text.toLowerCase()), phone, STEPS.WAITING_DOMAIN, context);
  }

  // ── Domain Scanning ──
  async handleDomain(to, from, text, phone, lead, context) {
    if (!this.looksLikeDomain(text)) {
      return this.reply(to, from, msg.invalidDomain(), phone, STEPS.WAITING_DOMAIN, context);
    }

    const domain = this.extractDomain(text);

    // Send "scanning..." message
    await this.sendMessage(to, from, msg.scanningMessage(domain));
    db.upsertConversation(phone, STEPS.SCANNING, { ...context, currentDomain: domain });

    try {
      // Run the actual scan
      const scanner = new DomainScanner(domain);
      const results = await scanner.scan();

      // Store scan in database
      const scan = db.createScan(lead.id, domain);
      db.updateScan(scan.id, { scanData: results, score: results.score, status: 'completed' });
      db.updateLead(lead.id, { status: 'scanned' });

      // Send results (split into multiple messages to avoid WhatsApp limits)
      const reportParts = [
        msg.scanResults(results),
        msg.issuesMessage(results.issues) + msg.recommendationsMessage(results.recommendations),
        msg.ctaMessage(),
      ];

      for (const part of reportParts) {
        if (part.trim()) {
          await this.sendMessage(to, from, part);
          await this.delay(500); // Small delay between messages
        }
      }

      db.upsertConversation(phone, STEPS.RESULTS_SENT, { ...context, lastDomain: domain, lastScore: results.score });

    } catch (error) {
      console.error(`❌ Scan error for ${domain}:`, error.message);
      return this.reply(to, from, msg.scanError(domain), phone, STEPS.WAITING_DOMAIN, context);
    }
  }

  // ── Idle / Post-Results ──
  async handleIdle(to, from, text, textLower, phone, lead, context) {
    // Check if they're sending a domain to scan
    if (this.looksLikeDomain(text)) {
      return this.handleDomain(to, from, text, phone, lead, context);
    }

    // Check if they're sending an email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (emailRegex.test(text) && !lead.email) {
      db.updateLead(lead.id, { email: text.toLowerCase() });
      return this.reply(
        to, from,
        `✅ Email saved: *${text.toLowerCase()}*\n\nReply *SCAN* to scan a domain or *MENU* for options.`,
        phone, STEPS.IDLE, context
      );
    }

    if (textLower === 'full' || textLower === 'report' || textLower === 'pdf') {
      return this.reply(
        to, from,
        `📄 We'll send a detailed PDF report to ${lead.email || 'your email'}.\n\n` +
        (!lead.email ? `Please share your email first so we can send it:\n` : `_Check your inbox in a few minutes!_\n\n`) +
        `Reply *SCAN* to scan another domain.`,
        phone,
        !lead.email ? STEPS.WAITING_EMAIL : STEPS.IDLE,
        { ...context, wantsPdf: true }
      );
    }

    // Default: show menu
    return this.reply(to, from, msg.menuMessage(), phone, STEPS.IDLE, context);
  }

  // ── Helpers ──

  looksLikeDomain(text) {
    const cleaned = text.trim().toLowerCase()
      .replace(/^(https?:\/\/)/, '')
      .replace(/\/.*$/, '');
    return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z]{2,})+$/.test(cleaned);
  }

  extractDomain(text) {
    return text.trim().toLowerCase()
      .replace(/^(https?:\/\/)/, '')
      .replace(/^www\./, '')
      .replace(/\/.*$/, '');
  }

  async reply(to, from, message, phone, nextStep, context) {
    db.upsertConversation(phone, nextStep, context);
    return this.sendMessage(to, from, message);
  }

  async sendMessage(to, from, body) {
    if (this.twilio) {
      try {
        await this.twilio.messages.create({
          from: to,
          to: from,
          body: body,
        });
      } catch (err) {
        console.error('Twilio send error:', err.message);
      }
    }
    return body; // Return for webhook response fallback
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = ConversationHandler;
